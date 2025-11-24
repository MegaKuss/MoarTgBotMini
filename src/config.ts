/* Centralized configuration: pulls values from process.env and provides sane defaults.
 * This keeps index.ts concise and makes the reference easier to adapt.
 */

export const TOKEN = process.env.TELEGRAM_BOT_TOKEN || ''
export const ALLOWED_CHAT = (process.env.TELEGRAM_CHAT_ID || '').trim()

export const RPC_URL = process.env.RPC_URL || ''
export const APTOS_PRIVATE_KEY = process.env.APTOS_PRIVATE_KEY || ''
export const APTOS_WALLET_ADDRESS = (process.env.APTOS_WALLET_ADDRESS || '').trim()

export const POOL_ADDRESS = (process.env.POOL_ADDRESS || '').trim()
export const USD1_ADDRESS = (process.env.USD1_ADDRESS || '').trim()
export const USDC_ADDRESS = (process.env.USDC_ADDRESS || '').trim()
export const APT_ADDRESS = (process.env.APT_ADDRESS || '').trim()

export const MONITOR_POLL_MS = Number(process.env.MONITOR_POLL_MS || 30000)
