// Where anyone can look at a payment for themselves. Links arrive from strangers, so only known chains and real transaction ids become a link.
const EVM = { ethereum: 'https://etherscan.io/tx/', base: 'https://basescan.org/tx/', polygon: 'https://polygonscan.com/tx/', arbitrum: 'https://arbiscan.io/tx/', bnb: 'https://bscscan.com/tx/', 'x layer': 'https://web3.okx.com/explorer/x-layer/evm/tx/' }
export function txLink({ chain, tx } = {}) {
  if (typeof tx !== 'string') return null
  if (Object.hasOwn(EVM, chain)) return /^0x[0-9a-fA-F]{64}$/.test(tx) ? EVM[chain] + tx : null
  return chain === 'solana' && /^[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(tx) ? 'https://solscan.io/tx/' + tx : null
}
