// pay record <-> one 32 byte root. works in the browser and in node.
import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex, hexToBytes, concatBytes, utf8ToBytes, randomBytes } from '@noble/hashes/utils.js'

const FIELDS = ['date', 'amount', 'token', 'for', 'salt', 'source']
// where the money moved. kept as a salted hash in shared files: an address would let the reader look up the hidden months.
const SOURCE = ['chain', 'tx', 'from', 'to', 'salt']
const HEADER = ['v', 'company', 'domain', 'worker', 'sample', 'salt']
const tag = (n, ...b) => sha256(concatBytes(new Uint8Array([n]), ...b))
const encode = (fields, o) => {
  for (const k of Object.keys(o)) if (!fields.includes(k)) throw new Error(`unknown field ${k}`)
  return utf8ToBytes(JSON.stringify(fields.map(k => {
    if (o[k] === undefined) throw new Error(`missing field ${k}`)
    return o[k]
  })))
}
const sourceHash = s => bytesToHex(tag(4, encode(SOURCE, s)))
// company and worker see the source in full, a reader sees only its hash. both give the same leaf.
const closed = p => typeof p.source === 'string' ? p : { ...p, source: sourceHash(p.source) }
const leaf = p => tag(0, encode(FIELDS, closed(p)))
const node = (a, b) => tag(1, a, b)
// largest power of two below n, so no payment is ever counted twice
const split = n => { let k = 1; while (k * 2 < n) k *= 2; return k }
const tree = l => l.length === 1 ? l[0] : node(tree(l.slice(0, split(l.length))), tree(l.slice(split(l.length))))
const path = (l, i) => {
  if (l.length === 1) return []
  const k = split(l.length)
  return i < k ? [...path(l.slice(0, k), i), tree(l.slice(k))] : [...path(l.slice(k), i - k), tree(l.slice(0, k))]
}
const climb = (h, i, n, p) => {
  if (n === 1) { if (p.length) throw new Error('path too long'); return h }
  if (!p.length) throw new Error('path too short')
  const k = split(n), side = p[p.length - 1], rest = p.slice(0, -1)
  return i < k ? node(climb(h, i, k, rest), side) : node(side, climb(h, i - k, n - k, rest))
}
const seal = (header, count, top) => {
  const n = new Uint8Array(4); new DataView(n.buffer).setUint32(0, count)
  return tag(2, tag(3, encode(HEADER, header)), n, top)
}
const salt = () => bytesToHex(randomBytes(16))

export function createRecord({ company, domain = '', worker, sample = false, payments }) {
  if (!payments?.length) throw new Error('add at least one payment')
  const header = { v: 1, company, domain, worker, sample, salt: salt() }
  const full = payments.map(({ chain, tx, from, to, ...p }) => ({ ...p, salt: salt(), source: { chain, tx, from, to, salt: salt() } }))
  return { header, payments: full, root: rootOf(header, full) }
}
export const rootOf = (header, payments) => '0x' + bytesToHex(seal(header, payments.length, tree(payments.map(leaf))))

/** the file a worker shares: chosen payments in full, the rest only as hashes. */
export function share(record, indexes) {
  const leaves = record.payments.map(leaf)
  return {
    header: record.header,
    count: leaves.length,
    shown: [...new Set(indexes)].sort((a, b) => a - b).map(i => {
      if (!record.payments[i]) throw new Error(`no payment ${i}`)
      return { index: i, payment: closed(record.payments[i]), path: path(leaves, i).map(bytesToHex) }
    }),
  }
}
/** rebuilds the root from a shared file. throws if any part does not fit the others. */
export function rootOfShared(f) {
  if (!Number.isInteger(f.count) || f.count < 1 || !f.shown?.length) throw new Error('empty file')
  if (new Set(f.shown.map(s => s.index)).size !== f.shown.length) throw new Error('same payment shown twice')
  const roots = f.shown.map(({ index, payment, path }) => {
    if (!Number.isInteger(index) || index < 0 || index >= f.count) throw new Error('bad position')
    return bytesToHex(seal(f.header, f.count, climb(leaf(payment), index, f.count, path.map(hexToBytes))))
  })
  if (new Set(roots).size !== 1) throw new Error('payments are not from the same record')
  return '0x' + roots[0]
}
