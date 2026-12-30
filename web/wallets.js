// finds the wallets in this browser. we only ever ask for an address and one signed message, never a transaction.
import { bytesToHex, getAddress, stringToHex } from 'viem'
const evm = new Map()
addEventListener('eip6963:announceProvider', e => { const { info, provider } = e.detail ?? {}; if (info?.uuid && provider) evm.set(info.uuid, { name: String(info.name).slice(0, 24).toLowerCase(), provider }) })
dispatchEvent(new Event('eip6963:requestProvider'))
export function wallets(chain) {
  if (chain !== 'solana') {
    const l = [...evm.values()]; if (!l.length && window.ethereum) l.push({ name: 'your wallet', provider: window.ethereum })
    return l.map(({ name, provider }) => ({ name, connect: async () => {
      const all = (await provider.request({ method: 'eth_requestAccounts' })).map(a => getAddress(a))
      return { all, sign: (address, words) => provider.request({ method: 'personal_sign', params: [stringToHex(words), address] }) }
    } }))
  }
  const seen = new Set()
  return [['phantom', window.phantom?.solana], ['solflare', window.solflare], ['backpack', window.backpack], ['okx wallet', window.okxwallet?.solana], ['your wallet', window.solana]]
    .filter(([, p]) => p?.connect && p.signMessage && !seen.has(p) && seen.add(p)).map(([name, p]) => ({ name, connect: async () => {
      const r = await p.connect(), address = (r?.publicKey ?? p.publicKey).toString()
      return { all: [address], sign: async (_, words) => { const s = await p.signMessage(new TextEncoder().encode(words), 'utf8'); return bytesToHex(Uint8Array.from(s.signature ?? s)) } }
    } }))
}
