// server only: reads real stablecoin payments from the chain. nobody types an amount.
import { createPublicClient, http, parseAbiItem, decodeEventLog, formatUnits, getAddress, isAddress, defineChain } from 'viem'
import { mainnet, base, polygon, arbitrum, bsc } from 'viem/chains'
import { xlayer } from './xlayer.mjs'
import { opens } from './ring.mjs'

const rpc = n => { if (!process.env.ALCHEMY_KEY) throw new Error('ALCHEMY_KEY is not set'); return `https://${n}.g.alchemy.com/v2/${process.env.ALCHEMY_KEY}` }
export const EVM = {
  ethereum: { chain: mainnet, net: 'eth-mainnet', host: /(^|\.)etherscan\.io$/, tokens: { '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48': ['USDC', 6], '0xdAC17F958D2ee523a2206206994597C13D831ec7': ['USDT', 6] } },
  base: { chain: base, net: 'base-mainnet', host: /(^|\.)basescan\.org$/, tokens: { '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913': ['USDC', 6] } },
  polygon: { chain: polygon, net: 'polygon-mainnet', host: /(^|\.)polygonscan\.com$/, tokens: { '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359': ['USDC', 6], '0xc2132D05D31c914a87C6611C10748AEb04B58e8F': ['USDT', 6] } },
  arbitrum: { chain: arbitrum, net: 'arb-mainnet', host: /(^|\.)arbiscan\.io$/, tokens: { '0xaf88d065e77c8cC2239327C5EDb3A432268e5831': ['USDC', 6], '0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9': ['USDT', 6] } },
  bnb: { chain: bsc, net: 'bnb-mainnet', host: /(^|\.)bscscan\.com$/, tokens: { '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d': ['USDC', 18], '0x55d398326f99059fF775485246999027B3197955': ['USDT', 18] } },
  'x layer': { chain: xlayer, net: 'xlayer-mainnet', host: /(^|\.)(oklink\.com|okx\.com)$/, tokens: { '0x74b7F16337b8972027F6196A17a631aC6dE26d22': ['USDC', 6], '0x1E4a5963aBFD975d8c9021ce480b42188849D41d': ['USDT', 6], '0x779Ded0c9e1022225f8E0630b35a9b54bE713736': ['USDT', 6] } },
}
const SOLANA = { EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: 'USDC', Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: 'USDT' }
const TRANSFER = parseAbiItem('event Transfer(address indexed from, address indexed to, uint256 value)')
const B58 = '[1-9A-HJ-NP-Za-km-z]'
const clients = {}
export const client = name => clients[name] ??= createPublicClient({ chain: defineChain(EVM[name].chain), transport: http(rpc(EVM[name].net), { timeout: 9000 }) })
const sol = async (method, params) => {
  const r = await fetch(rpc('solana-mainnet'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(9000) }).then(r => r.json())
  if (r.error) throw new Error('solana did not answer')
  return r.result
}
const day = seconds => new Date(Number(seconds) * 1000).toISOString().slice(0, 10)
const money = (raw, decimals) => { const [a, b = ''] = formatUnits(raw, decimals).split('.'); return `${a}.${b.replace(/0+$/, '').padEnd(2, '0')}` }

/** what did the person paste? */
export function parseInput(text) {
  const t = String(text ?? '').trim()
  if (t.length > 400) return null
  let host = '', body = t
  if (/^[a-z]+:\/\//i.test(t) || /^[\w-]+(\.[\w-]+)+\//.test(t)) {
    try { const u = new URL(/^[a-z]+:\/\//i.test(t) ? t : 'https://' + t); host = u.hostname; body = u.pathname } catch { return null }
  }
  const hash = body.match(/0x[0-9a-fA-F]{64}(?![0-9a-fA-F])/)?.[0]
  const named = Object.keys(EVM).find(k => EVM[k].host.test(host))
  if (hash) return { kind: 'tx', tx: hash.toLowerCase(), chains: named ? [named] : Object.keys(EVM) }
  const evm = body.match(/0x[0-9a-fA-F]{40}(?![0-9a-fA-F])/)?.[0]
  if (evm && isAddress(evm, { strict: false })) return { kind: 'address', address: getAddress(evm), chains: named ? [named] : Object.keys(EVM) }
  const s = body.match(new RegExp(`(?<!${B58})${B58}{80,90}(?!${B58})`))?.[0]
  if (s) return { kind: 'tx', tx: s, chains: ['solana'] }
  const a = body.match(new RegExp(`(?<!${B58})${B58}{32,44}(?!${B58})`))?.[0]
  if (a) return { kind: 'address', address: a, chains: ['solana'] }
  return null
}

/** one private payment. the chain hides the amount, so the worker's note must open to exactly what the record says. */
export async function readPrivate(tx, { to, token, amount, note }, get = t => sol('getTransaction', [t, { maxSupportedTransactionVersion: 1, encoding: 'json', commitment: 'finalized' }])) {
  const mint = Object.keys(SOLANA).find(k => SOLANA[k] === token), found = mint && note && await get(tx)
  if (!found?.blockTime || !/^\d{1,12}\.\d{2,6}$/.test(amount)) return []
  const [a, b] = amount.split('.'), { from } = opens(found, { to, mint, amount: BigInt(a + b.padEnd(6, '0')), note })
  return from ? [{ date: day(found.blockTime), amount, token, chain: PRIVATE, tx, from, to }] : []
}
export const PRIVATE = 'solana private'
/** every stablecoin payment inside one transaction. */
export async function readTx(chain, tx, claim) { return chain === PRIVATE ? readPrivate(tx, claim) : chain === 'solana' ? readSolana(tx) : readEvm(chain, tx) }

async function readEvm(chain, tx) {
  const c = client(chain), receipt = await c.getTransactionReceipt({ hash: tx }).catch(e => { if (e.name === 'TransactionReceiptNotFoundError') return null; throw e })
  if (!receipt || receipt.status !== 'success') return []
  const [block, head] = await Promise.all([c.getBlock({ blockNumber: receipt.blockNumber }), c.getBlockNumber({ cacheTime: 0 })])
  if (head - receipt.blockNumber < 12n) throw new Friendly('this payment is still settling, try again in a few minutes')
  const sums = new Map()
  for (const log of receipt.logs) {
    const t = EVM[chain].tokens[getAddress(log.address)]
    if (!t || log.topics.length !== 3) continue
    let e; try { e = decodeEventLog({ abi: [TRANSFER], data: log.data, topics: log.topics }) } catch { continue }
    add(sums, t[0], t[1], e.args.from, e.args.to, e.args.value)
  }
  return list(sums, chain, tx, day(block.timestamp))
}
async function readSolana(tx) {
  const r = await sol('getTransaction', [tx, { encoding: 'jsonParsed', commitment: 'finalized', maxSupportedTransactionVersion: 1 }])
  if (!r || r.meta?.err || !r.blockTime) return []
  const keys = r.transaction.message.accountKeys.map(k => k.pubkey)
  const accounts = {}
  for (const b of [...(r.meta.preTokenBalances ?? []), ...(r.meta.postTokenBalances ?? [])]) if (SOLANA[b.mint]) accounts[keys[b.accountIndex]] = { owner: b.owner, mint: b.mint }
  const sums = new Map()
  for (const i of [...r.transaction.message.instructions, ...(r.meta.innerInstructions ?? []).flatMap(x => x.instructions)]) {
    if (i.program !== 'spl-token' || !['transfer', 'transferChecked'].includes(i.parsed?.type)) continue
    const { source, destination, amount, tokenAmount } = i.parsed.info, a = accounts[source], b = accounts[destination]
    if (a && b && a.mint === b.mint) add(sums, SOLANA[a.mint], 6, a.owner, b.owner, BigInt(amount ?? tokenAmount.amount))
  }
  return list(sums, 'solana', tx, day(r.blockTime))
}
const add = (m, token, decimals, from, to, value) => {
  if (from === to || value === 0n) return
  const k = [token, from, to].join(' '), o = m.get(k) ?? { token, decimals, from, to, value: 0n }
  o.value += value; m.set(k, o)
}
const list = (m, chain, tx, date) => [...m.values()].map(o => ({ date, amount: money(o.value, o.decimals), token: o.token, chain, tx, from: o.from, to: o.to }))

/** the latest stablecoin payments into one wallet. */
async function readAddress(chain, address) {
  let txs
  if (chain === 'solana') {
    const accounts = (await Promise.all(Object.keys(SOLANA).map(mint => sol('getTokenAccountsByOwner', [address, { mint }, { encoding: 'jsonParsed' }]).catch(() => ({ value: [] }))))).flatMap(r => r.value.map(v => v.pubkey))
    const sigs = (await Promise.all(accounts.map(a => sol('getSignaturesForAddress', [a, { limit: 25, commitment: 'finalized' }])))).flat()
    txs = sigs.filter(s => !s.err).sort((a, b) => b.blockTime - a.blockTime).map(s => s.signature)
  } else {
    const r = await client(chain).request({ method: 'alchemy_getAssetTransfers', params: [{ toAddress: address, contractAddresses: Object.keys(EVM[chain].tokens), category: ['erc20'], order: 'desc', maxCount: '0x19', excludeZeroValue: true }] })
    txs = r.transfers.map(t => t.hash)
  }
  const out = await Promise.all([...new Set(txs)].slice(0, 25).map(tx => readTx(chain, tx).catch(() => [])))
  return out.flat().filter(p => p.to === address)
}
export class Friendly extends Error {}

export async function findPayments(text) {
  const q = parseInput(text)
  if (!q) throw new Friendly("that doesn't look like a payment link or a wallet address")
  const results = await Promise.allSettled(q.chains.map(c => q.kind === 'tx' ? readTx(c, q.tx) : readAddress(c, q.address)))
  const found = results.flatMap(r => r.status === 'fulfilled' ? r.value : [])
  if (!found.length) {
    const told = results.find(r => r.reason instanceof Friendly)
    if (told) throw told.reason
    if (results.some(r => r.status === 'rejected')) throw new Friendly('a network did not answer, try again in a moment')
    throw new Friendly(q.kind === 'tx' ? "we didn't find a usdc or usdt payment in that link" : "we didn't find usdc or usdt payments to that address")
  }
  return { kind: q.kind, payments: found.filter(p => Number(p.amount) >= 1 || q.kind === 'tx').sort((a, b) => b.date.localeCompare(a.date)) }
}

const PAGES = 5, SOLANA_TXS = 300
/** everything one wallet paid out in a year. `missing` names each network we could not read to the end. */
export async function paidOut(text, year) {
  const q = parseInput(text)
  if (q?.kind !== 'address') throw new Friendly('paste the wallet address your company pays from')
  const start = `${year}-01-01`, end = `${year}-12-31`
  const parts = await Promise.all(q.chains.filter(c => c !== 'x layer').map(async chain => {
    try { return { chain, ...await (chain === 'solana' ? outSolana(q.address, start, end) : outEvm(chain, q.address, start, end)) } } catch { return { chain, payments: [], whole: false } }
  }))
  return { address: q.address, year, payments: parts.flatMap(p => p.payments), missing: [...parts.filter(p => !p.whole).map(p => p.chain), ...(q.chains.includes('x layer') ? ['x layer'] : [])] }
}
async function outEvm(chain, address, start, end) {
  const payments = []; let pageKey
  for (let i = 0; i < PAGES; i++) {
    const r = await client(chain).request({ method: 'alchemy_getAssetTransfers', params: [{ fromAddress: address, contractAddresses: Object.keys(EVM[chain].tokens), category: ['erc20'], order: 'desc', maxCount: '0x3e8', excludeZeroValue: true, withMetadata: true, ...(pageKey && { pageKey }) }] })
    for (const t of r.transfers) {
      const date = t.metadata.blockTimestamp.slice(0, 10), token = EVM[chain].tokens[getAddress(t.rawContract.address)]
      if (date < start) return { payments, whole: true }
      if (date > end || !token || !t.to) continue
      payments.push({ date, amount: money(BigInt(t.rawContract.value), token[1]), token: token[0], chain, tx: t.hash, from: address, to: getAddress(t.to) })
    }
    if (!(pageKey = r.pageKey)) return { payments, whole: true }
  }
  return { payments, whole: false }
}
async function outSolana(address, start, end) {
  const accounts = (await Promise.all(Object.keys(SOLANA).map(mint => sol('getTokenAccountsByOwner', [address, { mint }, { encoding: 'jsonParsed' }])))).flatMap(r => r.value.map(v => v.pubkey))
  let whole = true; const txs = new Set()
  await Promise.all(accounts.map(async a => {
    let before
    for (;;) {
      const page = await sol('getSignaturesForAddress', [a, { limit: 1000, commitment: 'finalized', ...(before && { before }) }])
      for (const s of page) if (!s.err && day(s.blockTime) >= start && day(s.blockTime) <= end) txs.add(s.signature)
      if (page.length < 1000 || day(page.at(-1).blockTime) < start) return
      if (txs.size > SOLANA_TXS) { whole = false; return }
      before = page.at(-1).signature
    }
  }))
  const all = [...txs], payments = []
  if (all.length > SOLANA_TXS) whole = false
  for (let i = 0; i < Math.min(all.length, SOLANA_TXS); i += 25) {
    const got = await Promise.all(all.slice(i, i + 25).map(tx => readSolana(tx).catch(() => { whole = false; return [] })))
    payments.push(...got.flat().filter(p => p.from === address))
  }
  return { payments, whole }
}
