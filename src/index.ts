/* Reference Telegram control layer for a Moar protocol.
 * Focus: Telegram UX and wiring. Protocol calls live in src/protocol/*.
 */

import 'dotenv/config'
import { setTimeout as sleep } from 'node:timers/promises'
import { TOKEN, ALLOWED_CHAT, MONITOR_POLL_MS, POOL_ADDRESS, APTOS_WALLET_ADDRESS } from './config.js'
import logger, { setNotifier } from './utils/logger.js'
import { executeRebalance, isRebalanceStopped, setRebalanceStop } from './protocol/rebalance.js'
import { executeOpenPosition } from './protocol/open.js'
import { getMonitoringSnapshot } from './protocol/monitoring.js'
import { walletAccountPositionPnL } from './protocol/pnl.js'
import { getBybitPnl } from './protocol/bybit.js'

// --- Telegram helpers -------------------------------------------------------
function withTimeout<T>(p: Promise<T>, ms = 10000): Promise<T> {
  return new Promise((resolve, reject) => {
    const to = setTimeout(() => reject(new Error('timeout')), ms)
    p.then(v => { clearTimeout(to); resolve(v) }, e => { clearTimeout(to); reject(e) })
  })
}

// Pretty-print USD from 1e-8 bigint with two decimals
function fmtUsd2(x: bigint): string {
  const n = Number(formatUnits(x, 8))
  return Number.isFinite(n) ? n.toFixed(2) : formatUnits(x, 8)
}

 

async function tg(method: string, body: any): Promise<any> {
  const url = `https://api.telegram.org/bot${TOKEN}/${method}`
  try {
    const res = await withTimeout(fetch(url, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body)
    }), 12000)
    const json: any = await (res.json() as Promise<any>).catch(() => ({}))
    if (!json.ok) console.warn('[Telegram] API error:', method, json)
    return json
  } catch (e: any) {
    console.warn('[Telegram] network error:', method, e?.message || String(e))
    return { ok: false, error: e?.message || 'network error' }
  }
}
function inlineKeyboard(running: boolean) {
  return { inline_keyboard: [[
    running ? { text: '⏹ Stop monitor', callback_data: 'monitor_stop' }
            : { text: '▶️ Start monitor', callback_data: 'monitor_start' },
    { text: '🟢 Open', callback_data: 'open' },
    { text: '🔄 Rebalance', callback_data: 'rebalance' },
    { text: '🛑 Stop RB', callback_data: 'rb_stop_toggle' },
  ]]} 
}

async function sendMessage(text: string, reply_markup?: any) {
  if (!TOKEN || !ALLOWED_CHAT) return
  await tg('sendMessage', { chat_id: ALLOWED_CHAT, text, parse_mode: 'HTML', disable_web_page_preview: true, reply_markup })
}

// --- State ------------------------------------------------------------------
export type OpenDialog = { step: 'collateral' | 'leverage' | 'confirm'; data: { collateral?: number, leverage?: number } }
const openDialogs = new Map<string, OpenDialog>()

let monitoring = false
let tickRunning = false
let tickSessionId = 0
function isMonitoringRunning() { return monitoring }

// --- Utils ------------------------------------------------------------------
function nowTime() {
  const d = new Date(); const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

function formatUnits(raw: string | bigint, decimals: number): string {
  let bi = typeof raw === 'bigint' ? raw : BigInt(raw)
  const neg = bi < 0n; if (neg) bi = -bi
  const base = 10n ** BigInt(decimals)
  const int = bi / base; const frac = bi % base
  const s = frac.toString().padStart(decimals, '0').replace(/0+$/, '')
  const core = s ? `${int}.${s}` : int.toString()
  return neg ? `-${core}` : core
}

// --- Callback buttons -------------------------------------------------------
async function handleCallback(data: string, chatId: number) {
  if (String(chatId) !== ALLOWED_CHAT) return
  if (data === 'monitor_start') {
    const ok = await startMonitoring()
    await sendMessage(ok ? '✅ Monitor started' : '❌ Failed to start', inlineKeyboard(true))
    return
  }
  if (data === 'monitor_stop') {
    const ok = await stopMonitoring()
    await sendMessage(ok ? '🛑 Monitor stopped' : '❌ Failed to stop', inlineKeyboard(false))
    return
  }
  if (data === 'open') {
    openDialogs.set(String(chatId), { step: 'collateral', data: {} })
    await sendMessage('Enter USDC amount (e.g. 10.5)')
    return
  }
  if (data === 'open_confirm') {
    const dlg = openDialogs.get(String(chatId))
    if (!dlg || dlg.step !== 'confirm' || dlg.data.collateral == null || dlg.data.leverage == null) { await sendMessage('⚠️ Nothing to confirm — start with /open'); return }
    try {
      const h = await executeOpenPosition({ collateralUSDC: dlg.data.collateral!, leverage: dlg.data.leverage! })
      await sendMessage(`🟢 Open executed: ${h}`)
    } catch (e: any) {
      await sendMessage('❌ Open failed: ' + (e?.message || 'unknown'))
    } finally {
      openDialogs.delete(String(chatId))
    }
    return
  }
  if (data === 'open_cancel') { openDialogs.delete(String(chatId)); await sendMessage('Operation canceled'); return }
  if (data === 'rb_stop_toggle') { const s = !isRebalanceStopped(); setRebalanceStop(s); await sendMessage(s ? '🛑 Rebalance: STOPPED' : '▶️ Rebalance: ENABLED'); return }
  if (data === 'rebalance') {
    try { const h = await executeRebalance(); await sendMessage(`🔄 Rebalance executed (callback): ${h}`) }
    catch (e: any) { await sendMessage('❌ Rebalance failed (callback): ' + (e?.message || 'unknown')) }
    return
  }
}

// --- Entrypoint -------------------------------------------------------------
export async function startTelegramBot() {
  if (!TOKEN || !ALLOWED_CHAT) { console.error('[Telegram] Missing TELEGRAM_BOT_TOKEN/TELEGRAM_CHAT_ID'); return }

  // Forward WARN/ERROR to chat
  setNotifier(async (level, text) => {
    if (level === 'WARN' || level === 'ERROR') {
      const prefix = level === 'ERROR' ? '🚨' : '⚠️'
      await tg('sendMessage', { chat_id: ALLOWED_CHAT, text: `${prefix} ${level}: ${text}` })
    }
  })

  let offset = 0
  await sendMessage(`Sync: monitor is ${isMonitoringRunning() ? 'active' : 'stopped'}`, inlineKeyboard(isMonitoringRunning()))

  // Drain old updates to avoid acting on stale callbacks
  try {
    let dropped = 0
    while (true) {
      const res = await fetch(`https://api.telegram.org/bot${TOKEN}/getUpdates`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ offset, timeout: 0 }) })
      const json: any = await (res.json() as Promise<any>).catch(() => ({}))
      if (!json.ok || !Array.isArray(json.result) || json.result.length === 0) break
      for (const u of json.result) { offset = Math.max(offset, (u.update_id || 0) + 1); dropped++ }
    }
    if (dropped > 0) console.log('[Telegram] Dropped stale updates:', dropped)
  } catch {}

  // Long polling loop
  while (true) {
    try {
      const res = await fetch(`https://api.telegram.org/bot${TOKEN}/getUpdates`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ offset, timeout: 30 }) })
      const json: any = await (res.json() as Promise<any>).catch(() => ({}))
      if (json.ok && Array.isArray(json.result)) {
        for (const u of json.result) {
          offset = Math.max(offset, (u.update_id || 0) + 1)
          if (u.callback_query?.id && u.callback_query?.data && u.callback_query?.message?.chat?.id) {
            try { await tg('answerCallbackQuery', { callback_query_id: u.callback_query.id }) } catch {}
            await handleCallback(u.callback_query.data, u.callback_query.message.chat.id)
          } else {
            await handleUpdate(u)
          }
        }
      } else {
        await sleep(1000)
      }
    } catch (e: any) {
      await logger.warn('polling error: ' + (e?.message || String(e)))
      await sleep(2000)
    }
  }
}

// --- Monitoring -------------------------------------------------------------
async function monitoringTick() {
  const my = tickSessionId
  if (tickRunning) return
  tickRunning = true
  try {
    if (!monitoring || my !== tickSessionId) return
    const wallet = APTOS_WALLET_ADDRESS
    if (!wallet) return

    const pnl = await walletAccountPositionPnL(wallet, POOL_ADDRESS)
    const snap = await getMonitoringSnapshot(wallet)

    const title = `USD1/USDC • Monitoring • ${nowTime()}`
    // Credit = Asset - Debt (см. src/protocol/pnl.ts и SDK credit-manager)
    const credit = pnl.creditUSD1e8 ?? 0n
    const fees = pnl.feesUSD1e8 ?? 0n
    const rewards = pnl.rewardsUSD1e8 ?? 0n
    const position = pnl.positionUSD1e8 ?? 0n
    // Bybit строки — заглушка для узнаваемости CEX PnL; в стейбл-парах реальные вызовы биржи не используем
    const bybit = await getBybitPnl().catch(() => null as any)
    const unrealE8 = bybit?.unrealUSD != null ? BigInt(Math.round(bybit.unrealUSD * 1e8)) : 0n
    const realizedE8 = bybit?.realizedUSD != null ? BigInt(Math.round(bybit.realizedUSD * 1e8)) : 0n

    // PnL (header) = Credit + Fees + Rewards + Bybit(unreal+realized)
    const pnlHeader = credit + fees + rewards + unrealE8 + realizedE8
    // Total = Credit + Fees + Rewards + Bybit(unreal+realized)
    const totalCore = credit + fees + rewards + unrealE8 + realizedE8

    const body = [
      '---------------------------------',
      `PnL: ${fmtUsd2(pnlHeader)} USD`,
      '---------------------------------',
      'States:',
      `• Price: ${snap.priceHuman} (A/B)`,
      `• Credit: ${formatUnits(credit, 8)} USD`,
      `• Fees: ${formatUnits(fees, 8)} USD`,
      `• Pending rewards: ${formatUnits(rewards, 8)} USD`,
      `• Position: ${formatUnits(position, 8)} USD`,
      bybit ? `• Bybit PnL (unreal): ${bybit.unrealUSD != null ? bybit.unrealUSD.toFixed(2) : 'n/a'} USD` : null,
      bybit ? `• Bybit PnL (realized): ${bybit.realizedUSD != null ? bybit.realizedUSD.toFixed(2) : 'n/a'} USD` : null,
      `• Total: ${fmtUsd2(totalCore)} USD`,
      snap.apr ? `• APR: ${snap.apr.finalAPR.toFixed(2)}%` : null,
      snap.apr ? `• Leverage: ${snap.apr.leverage.toFixed(2)}×` : null,
      typeof snap.inRange === 'boolean' ? `• Range: ${snap.inRange ? 'In Range' : 'Out of Range'}` : null,
    ].filter(Boolean).join('\n')

    if (monitoring && my === tickSessionId)
      await sendMessage([title, body].join('\n'), inlineKeyboard(true))
  } catch (e) {
    console.warn('[Telegram] monitoringTick failed:', e)
  } finally {
    tickRunning = false
  }
}

async function monitoringLoop(my: number) {
  await monitoringTick()
  while (monitoring && my === tickSessionId) {
    await sleep(MONITOR_POLL_MS)
    if (!monitoring || my !== tickSessionId) break
    await monitoringTick()
  }
}

export async function startMonitoring() {
  if (monitoring) return true
  monitoring = true; tickSessionId++
  monitoringLoop(tickSessionId).catch(e => console.warn('[Telegram] loop error:', e))
  return true
}

export async function stopMonitoring() {
  if (!monitoring) return true
  monitoring = false; tickSessionId++
  return true
}

// --- Text updates -----------------------------------------------------------
async function handleUpdate(u: any) {
  const message = u?.message
  if (!message) return
  const chatId = message.chat?.id
  const text = String(message.text || '').trim()
  await logger.info(`incoming text from ${chatId}: "${text}" dlg=${openDialogs.has(String(chatId))}`)

  const dlg = openDialogs.get(String(chatId))
  if (dlg) {
    if (dlg.step === 'collateral') {
      const n = parseFloat(text.replace(',', '.'))
      if (!isFinite(n) || n <= 0) { await sendMessage('❌ Invalid amount. Example: 10.5'); return }
      dlg.data.collateral = n; dlg.step = 'leverage'; openDialogs.set(String(chatId), dlg)
      await sendMessage('Enter leverage (e.g. 7)')
      return
    }
    if (dlg.step === 'leverage') {
      const l = parseFloat(text.replace(',', '.'))
      if (!isFinite(l) || l <= 0) { await sendMessage('❌ Invalid leverage. Example: 7'); return }
      dlg.data.leverage = l; dlg.step = 'confirm'; openDialogs.set(String(chatId), dlg)
      const kb = { inline_keyboard: [[{ text: '✅ Confirm', callback_data: 'open_confirm' }, { text: '❌ Cancel', callback_data: 'open_cancel' }]] }
      await sendMessage(`Confirm open:\nAmount: ${dlg.data.collateral} USDC\nLeverage: ${dlg.data.leverage}x`, kb)
      return
    }
  }

  if (text === '/start') { await sendMessage('Control panel ready. Use buttons below.', inlineKeyboard(isMonitoringRunning())); return }
  if (text === '/open' || text === '🟢 Open') { openDialogs.set(String(chatId), { step: 'collateral', data: {} }); await sendMessage('Enter USDC amount (e.g. 10.5)'); return }
  if (text === '/rebalance' || text === '🔄 Rebalance') {
    try { const h = await executeRebalance(); await sendMessage(`🔄 Rebalance executed: ${h}`) }
    catch (e: any) { await sendMessage('❌ Rebalance failed: ' + (e?.message || 'unknown')) }
    return
  }
}

// --- Auto-start when executed directly --------------------------------------
try {
  const mainArg = process.argv[1]
  if (mainArg) {
    const called = new URL('file://' + mainArg).href
    if (called === import.meta.url) {
      startTelegramBot().catch(err => console.error(err))
    }
  }
} catch {}
