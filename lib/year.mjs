// adds up a year of pay per wallet. the 2026 limit for form 1099-nec is 2,000 dollars.
export const LIMIT = '$2,000'
const E18 = 10n ** 18n, FLOOR = 2000n * E18
const units = a => { const [i, f = ''] = a.split('.'); return BigInt(i + f.padEnd(18, '0')) }
const text = v => `${v / E18}.${(v % E18).toString().padStart(18, '0').replace(/0+$/, '').padEnd(2, '0')}`
export function payees(payments) {
  const m = new Map()
  for (const p of payments) {
    const o = m.get(p.to) ?? { to: p.to, sum: 0n, count: 0, last: '' }
    o.sum += units(p.amount); o.count++; if (p.date > o.last) o.last = p.date; m.set(p.to, o)
  }
  return [...m.values()].sort((a, b) => (b.sum > a.sum ? 1 : b.sum < a.sum ? -1 : 0)).map(({ sum, ...o }) => ({ ...o, total: text(sum), over: sum >= FLOOR }))
}
export const summary = (list, kind) => { const over = list.filter(x => x.over), of = k => over.filter(x => kind[x.to] === k); return { us: of('us'), abroad: of('abroad'), other: of('other') } }
const SAY = { us: 'us contractor: may need a 1099-nec', abroad: 'not in the us: keep a w-8ben', other: 'not a contractor' }
export const sheet = r => [['wallet', 'total in usd', 'payments', 'last payment', 'result'], ...r.list.map(x => [x.to, x.total, x.count, x.last, x.over ? SAY[r.kind[x.to]] ?? 'not chosen' : 'under $2,000 from this wallet']), ...(r.missing.length ? [[`not complete: could not fully read ${r.missing.join(' and ')}`]] : [])].map(l => l.map(c => `"${c}"`).join(',')).join('\r\n')
