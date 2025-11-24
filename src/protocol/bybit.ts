/* Protocol stub: Bybit PnL summary.
 * Hard-coded demo for frontend wiring.
 * We name "Bybit" for recognizability, so users don't guess what "CEX realized" means.
 * For stable pairs we do NOT call a CEX API; such data is relevant for pseudo delta-neutral strategies.
 * Replace with a real API call later if needed.
 */

export type BybitPnl = { unrealUSD: number | null; realizedUSD: number | null }

export async function getBybitPnl(): Promise<BybitPnl> {
  // Fixed demo numbers for UI:
  // unreal = 10.00 USD, realized = -20.00 USD
  return { unrealUSD: 10, realizedUSD: -20 }
}
