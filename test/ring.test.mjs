import test from 'node:test'
import assert from 'node:assert/strict'
import { base58 } from '@scure/base'
import { ed25519 } from '@noble/curves/ed25519.js'
import { RING, seal, ownerHash, outputs } from '../lib/ring.mjs'
import { readPrivate } from '../lib/payments.mjs'

const wallet = () => base58.encode(ed25519.getPublicKey(ed25519.utils.randomSecretKey()))
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', payer = wallet(), to = wallet()
const note = { nullifierPk: '01'.repeat(32), blinding: '02'.repeat(32) }, h = x => Buffer.from(x, 'hex')
const real = seal({ owner: ownerHash(to, note.nullifierPk), blinding: note.blinding, mint: USDC, amount: 4_200_000_000n })
// same byte order as a real transfer. out = outputs, msg = text anyone can attach.
const data = ({ out = [real], msg = [], legs = [], circuit = 0 } = {}) => Uint8Array.from(Buffer.concat([
  h('10'), Buffer.alloc(57), Buffer.from([legs.length, ...legs.flatMap(k => [k, ...Array(k > 1 ? 9 : 8).fill(0)]), 0, 0, out.length]),
  ...out.flatMap(o => [h(o), Buffer.alloc(33), h('00')]), Buffer.from([msg.length]), ...msg.flatMap(m => [Buffer.alloc(32), h('2000'), h(m)]), Buffer.alloc(32), Buffer.from([circuit, 0])]))
const tx = (d, { program = RING, err = null, signers = 1 } = {}) => ({ blockTime: 1766900000, meta: { err, innerInstructions: [] }, transaction: { message: {
  header: { numRequiredSignatures: signers }, accountKeys: [payer, 'other', 'tree', program], instructions: [{ programIdIndex: 3, accounts: [0, 2, 3, 3, 2, 0, ...(signers > 1 ? [1] : [])], data: base58.encode(d) }] } } })
const read = (t, claim = {}) => readPrivate('sig', { to, token: 'USDC', amount: '4200.00', note, ...claim }, async () => t)

test('a real private payment opens to the exact amount, worker and payer', async () => {
  const [p] = await read(tx(data())); assert.deepEqual([p.from, p.to, p.amount, p.chain], [payer, to, '4200.00', 'solana private'])
})
test('nothing else opens it', async () => {
  const fake = '03'.repeat(32), good = tx(data())
  const cases = {
    'one cent more': [good, { amount: '4200.01' }], 'another worker': [good, { to: wallet() }], 'another token': [good, { token: 'USDT' }],
    'no note': [good, { note: undefined }], 'wrong note': [good, { note: { ...note, blinding: '04'.repeat(32) } }], 'broken note': [good, { note: { nullifierPk: 'zz', blinding: 1 } }],
    'planted in a message': [tx(data({ out: [fake], msg: [real] }))], 'sent to another program': [tx(data(), { program: wallet() })],
    'failed transaction': [tx(data(), { err: {} })], 'two possible payers': [tx(data(), { signers: 2 })],
    'hidden payer': [tx(data({ circuit: 7 }))], 'mixed with a public deposit': [tx(data({ legs: [2] }))], 'cut short': [tx(data().slice(0, 80))], 'not found': [null],
  }
  for (const [name, [t, claim]] of Object.entries(cases)) assert.deepEqual(await read(t, claim), [], name)
})
test('several people in one payday stay separate', () => assert.deepEqual(outputs(data({ out: ['05'.repeat(32), real] })).list, ['05'.repeat(32), real]))
