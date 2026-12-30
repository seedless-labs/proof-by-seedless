// server only: checks everything itself, then pays the fee for a real signing. stores nothing.
import { createWalletClient, http, verifyMessage, isAddress, isHex, getAddress, keccak256 } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { ed25519 } from '@noble/curves/ed25519.js'
import { base58 } from '@scure/base'
import { utf8ToBytes, hexToBytes } from '@noble/hashes/utils.js'
import { rootOf } from './record.mjs'
import { readTx, client, EVM, Friendly, PRIVATE } from './payments.mjs'
import { xlayer } from './xlayer.mjs'
import { pub, abi, SIGN, CHECK, message, keyFrom, verifyLocal, walletMessage, cleanDomain } from './pq.mjs'

export const MAX_PAYMENTS = 24
const no = m => { throw new Friendly(m) }
const text = (s, max) => typeof s === 'string' && s.length > 0 && s.length <= max && s === s.trim() && !/[\p{C}\u202a-\u202e\u2066-\u2069]/u.test(s)
export const cleanName = s => text(s, 60)

/** every check that does not need a transaction. throws a plain sentence when something is wrong. */
export async function checkRequest({ record, backupKey, publicKey, signature, wallet, notes }, { contract, read = readTx } = {}) {
  if (!record?.header || !Array.isArray(record.payments) || !isHex(publicKey) || !isHex(signature) || !/^0x[0-9a-f]{64}$/.test(backupKey ?? '')) no('this request is incomplete')
  const { header, payments } = record
  if (header.sample !== false) no('this is a sample record, it cannot be signed for real')
  if (!cleanName(header.company) || !cleanName(header.worker)) no('check the names')
  if (header.domain && cleanDomain(header.domain) !== header.domain) no('check the company website')
  if (!payments.length || payments.length > MAX_PAYMENTS) no(`a record holds 1 to ${MAX_PAYMENTS} payments`)
  let root; try { root = rootOf(header, payments) } catch { no('this record is damaged') }
  const companyKey = keccak256(publicKey)
  if (backupKey === companyKey) no('the backup key must be a different key')
  const { from, to } = payments[0].source, seen = new Set()
  if (from === to) no('the payer and the worker are the same wallet')
  for (const p of payments) {
    if (p.source.from !== from) no('these payments came from different wallets, make one record for each')
    if (p.source.to !== to) no('these payments went to different people')
    const k = [p.source.chain, p.source.tx, p.token].join(); if (seen.has(k)) no('the same payment is listed twice'); seen.add(k)
    if (![PRIVATE, 'solana'].includes(p.source.chain) && !EVM[p.source.chain]) no('we do not support that network yet')
  }
  if (!verifyLocal(publicKey, signature, message(SIGN, contract, root, backupKey))) no("the company's signature doesn't match this record")
  if (wallet?.address !== from) no('this wallet did not pay the worker')
  const words = walletMessage({ company: header.company, worker: header.worker, count: payments.length, root, companyKey })
  if (!await walletSigned(payments[0].source.chain, wallet, words)) no('the paying wallet did not approve this')
  await Promise.all(payments.map(async p => {
    const real = (await read(p.source.chain, p.source.tx, { to, token: p.token, amount: p.amount, note: notes?.[p.source.tx] })).find(r => r.from === from && r.to === to && r.token === p.token)
    if (!real || real.amount !== p.amount || real.date !== p.date) no('one of these payments is not what the blockchain shows')
  }))
  return { root, companyKey }
}
async function walletSigned(chain, { address, signature }, words) {
  try {
    if (chain === 'solana' || chain === PRIVATE) return ed25519.verify(hexToBytes(signature.slice(2)), utf8ToBytes(words), base58.decode(address), { zip215: false })
    if (!isAddress(address) || getAddress(address) !== address) return false
    // plain wallets first, then smart wallets such as a safe, which answer on their own chain
    return await verifyMessage({ address, message: words, signature }).catch(() => false) || await client(chain).verifyMessage({ address, message: words, signature })
  } catch { return false }
}

export function makeSigner({ contract, relayerKey, checkerSeed, rpc, pubClient = pub, read: readChain }) {
  const account = privateKeyToAccount(relayerKey), checker = keyFrom(checkerSeed)
  const wallet = createWalletClient({ account, chain: xlayer, transport: http(rpc) })
  const send = async (functionName, args) => {
    const { request } = await pubClient.simulateContract({ address: contract, abi, functionName, args, account })
    const hash = await wallet.writeContract(request)
    const r = await pubClient.waitForTransactionReceipt({ hash, timeout: 40_000 })
    if (r.status !== 'success') throw new Error(`${functionName} failed`)
    return hash
  }
  return async body => {
    const { root, companyKey } = await checkRequest(body, { contract, read: readChain })
    const read = (functionName, args) => pubClient.readContract({ address: contract, abi, functionName, args })
    const [signedAt, revokedAt] = await read('records', [root, companyKey])
    if (revokedAt) no('this record was taken back, make a new one')
    let tx = null
    if (!signedAt) tx = await send('sign', [root, body.backupKey, body.publicKey, body.signature])
    // a retry after a dropped connection picks up where it stopped
    if (await read('checkedKey', [root]) !== companyKey) await send('check', [root, companyKey, checker.publicKey, checker.sign(message(CHECK, contract, root, companyKey))])
    return { root, companyKey, tx }
  }
}
export { Friendly }
