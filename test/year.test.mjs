import test from 'node:test'
import assert from 'node:assert/strict'
import { payees, summary, sheet } from '../lib/year.mjs'
const pay = (to, amount, date = '2026-03-01') => ({ to, amount, date })
test('adds up each wallet exactly, and 2,000 is already over', () => {
  const l = payees([pay('a', '1999.99'), pay('b', '1000.10', '2026-01-02'), pay('b', '999.90', '2026-05-02'), pay('a', '0.009999')])
  assert.deepEqual(l.map(x => [x.to, x.total, x.over, x.count, x.last]), [['b', '2000.00', true, 2, '2026-05-02'], ['a', '1999.999999', false, 2, '2026-03-01']])
})
test('only us contractors over the limit are listed, and gaps are written down', () => {
  const list = payees([pay('a', '5000.00'), pay('b', '3000.00'), pay('c', '10.00')]), kind = { a: 'us', b: 'abroad', c: 'us' }
  const s = summary(list, kind); assert.deepEqual([s.us.map(x => x.to), s.abroad.map(x => x.to)], [['a'], ['b']])
  const t = sheet({ list, kind, missing: ['base'] }); assert.match(t, /"a","5000.00","1","2026-03-01","us contractor/); assert.match(t, /could not fully read base/)
})
