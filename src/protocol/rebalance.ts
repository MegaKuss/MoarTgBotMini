/* Protocol stub: rebalance.
 * Replace with the actual rebalance transaction logic.
 */

let stopFlag = false

export function isRebalanceStopped() { return stopFlag }
export function setRebalanceStop(v: boolean) { stopFlag = v }

export async function executeRebalance(): Promise<string> {
  if (stopFlag) throw new Error('Rebalance is stopped by user toggle')
  await new Promise(r => setTimeout(r, 300))
  return '0xmock_rebalance'
}

