/* Protocol stub: monitoring snapshot.
 * Shape is intentionally simple to keep the UI predictable.
 */

export type MonitoringSnapshot = {
  priceHuman: string
  inRange?: boolean
  apr?: { finalAPR: number; leverage: number }
}

export async function getMonitoringSnapshot(_wallet: string): Promise<MonitoringSnapshot> {
  // TODO: replace with a real view
  await new Promise(r => setTimeout(r, 100))
  return {
    priceHuman: '1.0000',
    inRange: true,
    apr: { finalAPR: 12.34, leverage: 7.0 },
  }
}
