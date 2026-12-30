import test from 'node:test'
import assert from 'node:assert/strict'
import { privateKeyToAccount, generatePrivateKey } from 'viem/accounts'
import { ed25519 } from '@noble/curves/ed25519.js'
import { base58 } from '@scure/base'
import { bytesToHex } from 'viem'
import { createRecord } from '../lib/record.mjs'
import { keyFrom, newSeed, message, SIGN, walletMessage, cleanDomain } from '../lib/pq.mjs'
import { checkRequest } from '../lib/service.mjs'
import { parseInput } from '../lib/payments.mjs'

const contract = '0x000000000000000000000000000000000000bEEF', to = '0x000000000000000000000000000000000000dEaD'
const main = keyFrom(newSeed()), backup = keyFrom(newSeed()), payer = privateKeyToAccount(generatePrivateKey())
const raw = (n, from = payer.address, chain = 'base') => Array.from({ length: n }, (_, i) => ({ date: `2026-0${i + 1}-28`, amount: `${4000 + i}.00`, token: 'USDC', chain, tx: `0x${i}`, from, to }))
// stands in for the blockchain
const chainOf = list => async (chain, tx) => list.filter(p => p.chain === chain && p.tx === tx)
async function build({ list = raw(3), key = main, sign = m => payer.signMessage({ message: m }), address = payer.address, head = {}, edit } = {}) {
  const record = createRecord({ company: 'northwind labs', domain: 'northwindlabs.com', worker: 'tunde', ...head, payments: list.map(p => ({ ...p, for: '' })) })
  edit?.(record)
  const words = walletMessage({ company: record.header.company, worker: record.header.worker, count: record.payments.length, root: record.root, companyKey: key.id })
  return { record: { header: record.header, payments: record.payments }, backupKey: backup.id, publicKey: key.publicKey, signature: key.sign(message(SIGN, contract, record.root, backup.id)), wallet: { address, signature: await sign(words) } }
}
const run = (b, list = raw(3)) => checkRequest(b, { contract, read: chainOf(list) })

test('a real request passes', async () => assert.equal((await run(await build())).companyKey, main.id))
test('a solana payer passes, a different solana key does not', async () => {
  const sk = ed25519.utils.randomSecretKey(), from = base58.encode(ed25519.getPublicKey(sk)), list = raw(2, from, 'solana')
  const by = k => m => bytesToHex(ed25519.sign(new TextEncoder().encode(m), k))
  await run(await build({ list, address: from, sign: by(sk) }), list)
  await assert.rejects(run(await build({ list, address: from, sign: by(ed25519.utils.randomSecretKey()) }), list), /did not approve/)
})
test('attacks are refused', async () => {
  const thief = privateKeyToAccount(generatePrivateKey()), real = raw(3)
  const fakeAmount = structuredClone(real); fakeAmount[0].amount = '9000.00'
  const wrongDay = structuredClone(real); wrongDay[0].date = '2026-12-25'
  const twoPayers = structuredClone(real); twoPayers[1].from = thief.address
  const self = real.map(p => ({ ...p, from: payer.address, to: payer.address }))
  const cases = [
    [{ list: fakeAmount }, /not what the blockchain shows/],
    [{ list: wrongDay }, /not what the blockchain shows/],
    [{ list: twoPayers }, /different wallets/],
    [{ list: self }, /same wallet/],
    [{ list: [real[0], real[0]] }, /listed twice/],
    [{ sign: m => thief.signMessage({ message: m }) }, /did not approve/],
    [{ address: thief.address, sign: m => thief.signMessage({ message: m }) }, /did not pay the worker/],
    [{ head: { sample: true } }, /sample/],
    [{ head: { company: 'north\u202ewind' } }, /names/],
    [{ head: { domain: 'https://northwindlabs.com' } }, /website/],
    [{ list: raw(3, payer.address, 'made up') }, /network/],
  ]
  for (const [o, want] of cases) await assert.rejects(run(await build(o), real), want)
})
test('changing the record, company key or backup after signing is refused', async () => {
  const b = await build(), c = structuredClone(b), d = structuredClone(b), e = structuredClone(b)
  c.record.header.company = 'other labs'; await assert.rejects(run(c), /doesn't match/)
  d.backupKey = keyFrom(newSeed()).id; await assert.rejects(run(d), /doesn't match/)
  const k = keyFrom(newSeed()); e.publicKey = k.publicKey; await assert.rejects(run(e), /doesn't match/)
  // own key and own signature, but the wallet approved a different key
  e.signature = k.sign(message(SIGN, contract, (await run(b)).root, backup.id)); await assert.rejects(run(e), /did not approve/)
})
test('junk is refused, not crashed on', async () => {
  for (const b of [{}, { record: null }, { record: { header: {}, payments: [] }, publicKey: '0x', signature: '0x', backupKey: '0x' }]) await assert.rejects(checkRequest(b, { contract }))
})
test('pasted text', () => {
  const h = '0x' + 'a'.repeat(64), a = '0x' + 'b'.repeat(40), s = '5'.repeat(88)
  assert.deepEqual(parseInput(`https://basescan.org/tx/${h}?x=1`), { kind: 'tx', tx: h, chains: ['base'] })
  assert.deepEqual(parseInput(`https://www.oklink.com/xlayer/tx/${h}`).chains, ['x layer'])
  assert.deepEqual(parseInput(` solscan.io/tx/${s} `), { kind: 'tx', tx: s, chains: ['solana'] })
  assert.equal(parseInput(a).kind, 'address'); assert.equal(parseInput(h).chains.length, 6)
  for (const x of ['', null, 'hello', 'https://solscan.io', 'x'.repeat(500), '0x' + 'a'.repeat(65)]) assert.equal(parseInput(x), null)
})
test('websites', () => {
  for (const [a, b] of [['https://www.Northwind.com/about', 'northwind.com'], ['seedlesslabs.xyz', 'seedlesslabs.xyz'], ['localhost', ''], ['a b.com', ''], ['nоrthwind.com', ''], ['', '']]) assert.equal(cleanDomain(a), b)
})
