/* Protocol stub: open position.
 * Replace this with real integration (e.g., Moar SDK calls).
 */

export type OpenParams = { collateralUSDC: number; leverage: number }

export async function executeOpenPosition(params: OpenParams): Promise<string> {
  // TODO: call your real SDK here
  // This stub just simulates a successful tx hash after a short delay.
  await new Promise(r => setTimeout(r, 300))
  return `0xmock_open_${params.collateralUSDC}_${params.leverage}`
}
