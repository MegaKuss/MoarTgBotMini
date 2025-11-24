/* Protocol stub: PnL values.
 * Keep numbers as strings/integers that can be formatted later.
 */

export type PnL = {
  creditUSD1e8?: bigint
  positionUSD1e8?: bigint
  feesUSD1e8?: bigint
  rewardsUSD1e8?: bigint

}

export async function walletAccountPositionPnL(_wallet: string, _pool: string): Promise<PnL> {
  await new Promise(r => setTimeout(r, 150))
  return {
    creditUSD1e8: 100_00000000n,   // 100 USD
    positionUSD1e8: 800_00000000n, // 800 USD
    feesUSD1e8: 30_00000000n,      // 30 USD
    rewardsUSD1e8: 20_00000000n,   // 20 USD
  }
}
