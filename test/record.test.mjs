import test from 'node:test'
import assert from 'node:assert/strict'
import { createRecord, share, rootOfShared, rootOf } from '../lib/record.mjs'
const make = n => createRecord({ company: 'northwind labs', worker: 'tunde', sample: true, payments: Array.from({ length: n }, (_, i) => ({ date: `2026-0${i + 1}-28`, amount: `${3000 + i}.00`, token: 'USDC', chain: 'solana', tx: `tx${i}`, from: 'payer-address', to: 'worker-address', for: 'design' })) })

test('every choice of payments, for 1 to 7 payments, gives back the same root', () => {
  for (let n = 1; n <= 7; n++) {
    const r = make(n)
    for (let mask = 1; mask < 1 << n; mask++) assert.equal(rootOfShared(share(r, [...Array(n).keys()].filter(i => mask >> i & 1))), r.root)
  }
})
test('hidden payments do not appear in the shared file', () => {
  const r = make(5), s = JSON.stringify(share(r, [1, 3]))
  for (const i of [0, 2, 4]) for (const v of [r.payments[i].amount, r.payments[i].source.tx, r.payments[i].salt, r.payments[i].date]) assert(!s.includes(v))
})
test('any edit changes the root or fails', () => {
  const r = make(5)
  const edits = [f => f.shown[0].payment.amount = '9000.00', f => f.shown[0].payment.date = '2026-01-01', f => f.header.worker = 'someone else', f => f.header.company = 'x', f => f.header.domain = 'evil.com', f => f.header.sample = false, f => f.count = 6, f => f.count = 2, f => f.shown[0].index = 0, f => f.shown[0].path[0] = '00'.repeat(32), f => f.shown[0].path.pop()]
  for (const e of edits) {
    const f = structuredClone(share(r, [1])); e(f)
    let got; try { got = rootOfShared(f) } catch { got = 'rejected' }
    assert.notEqual(got, r.root, e.toString())
  }
})
test('payments from two records cannot be mixed', () => {
  const a = share(make(4), [0]), b = share(make(4), [1])
  a.shown.push(b.shown[0]); assert.throws(() => rootOfShared(a))
})
test('unknown or missing fields are refused', () => {
  const r = make(2)
  assert.throws(() => rootOf(r.header, [{ ...r.payments[0], extra: 1 }]))
  const { amount, ...rest } = r.payments[0]; assert.throws(() => rootOf(r.header, [rest]))
})
test('a shared file never shows a wallet address or transaction, even for shown payments', () => {
  const r = make(3), s = JSON.stringify(share(r, [0, 1, 2]))
  for (const v of ['payer-address', 'worker-address', 'tx0', 'tx1', 'tx2', r.payments[0].source.salt]) assert(!s.includes(v), v)
})
