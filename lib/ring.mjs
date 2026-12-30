// checks one private solana payment (helius privacy rings) from a note the worker opens. no viewing key is ever asked for,
// so the reader of a note learns this payment and nothing else. formula checked against real mainnet deposits.
import { Field } from '@noble/curves/abstract/modular.js'
import { grainGenConstants, poseidon as permutation } from '@noble/curves/abstract/poseidon.js'
import { base58 } from '@scure/base'
import { bytesToHex } from '@noble/hashes/utils.js'

export const RING = 'ring1GaLCuJnkUMVkX2JeZLTTX17wKsV4fZmPVzXANW'
const TRANSACT = 16, UTXO = 3n, TREE = 0n
const P = 21888242871839275222246405745257275088548364400416034343698204186575808495617n, Fp = Field(P)
const PARTIAL = [56, 57, 56, 60, 60, 63, 64, 63, 60, 66, 60, 65], made = new Map()
const poseidon = (...v) => {
  const t = v.length + 1
  if (!made.has(t)) { const o = { Fp, t, roundsFull: 8, roundsPartial: PARTIAL[t - 2], sboxPower: 5 }; made.set(t, permutation({ ...o, ...grainGenConstants(o) })) }
  return made.get(t)([0n, ...v])[0]
}
const num = b => BigInt('0x' + (bytesToHex(b) || '0'))
const field = h => { if (!/^[0-9a-f]{64}$/.test(h ?? '')) throw new Error('bad note'); const n = BigInt('0x' + h); if (n >= P) throw new Error('bad note'); return n }
const pack = b => { let r = num(b.subarray(0, 31)); for (let i = 31; i < b.length; i += 31) r = poseidon(r, num(b.subarray(i, i + 31))); return r }
const key = a => { const b = base58.decode(a); if (b.length !== 32) throw new Error('bad address'); return b }

export const ownerHash = (to, nullifierPk) => poseidon(pack(new Uint8Array([0x53, ...key(to)])), field(nullifierPk))
/** the fingerprint that sits on solana for this exact person, token and amount. */
export const seal = ({ owner, mint, amount, blinding }) => {
  if (typeof amount !== 'bigint' || amount <= 0n || amount >= 1n << 64n) throw new Error('bad amount')
  return poseidon(UTXO, TREE, pack(key(mint)), amount, 0n, poseidon(0n, 0n), poseidon(owner, field(blinding))).toString(16).padStart(64, '0')
}

/** reads the real outputs of a transfer. hashes placed in a message or a memo are not outputs and never count. */
export function outputs(data) {
  let p = 0
  const take = n => { if (p + n > data.length) throw new Error('cut short'); p += n; return data.subarray(p - n, p) }
  const u8 = () => take(1)[0], u16 = () => { const b = take(2); return b[0] | b[1] << 8 }
  const maybe = f => { const x = u8(); if (x > 1) throw new Error('bad flag'); return x ? f() : null }
  if (u8() !== TRANSACT) throw new Error('not a transfer')
  take(8 + 33 + 16)
  const legs = Array.from({ length: u8() }, () => { const k = u8(); if (k > 3) throw new Error('bad leg'); take(8); if (k > 1) take(1); return k })
  maybe(() => take(32)); maybe(() => take(32))
  const list = Array.from({ length: u8() }, () => { const h = bytesToHex(take(32)), k = u8(); if (k > 1) throw new Error('bad tag'); take(k ? 1 : 32); maybe(() => take(u16())); return h })
  for (let n = u8(); n; n--) { take(32); take(u16()) }
  take(32)
  return { list, legs, circuit: u16() }
}

/** who really paid, or null when the chain doesn't say so plainly. */
export function payerOf(tx, hash) {
  if (!tx || tx.meta?.err !== null) return null
  const m = tx.transaction.message, keys = [...m.accountKeys, ...(tx.meta.loadedAddresses?.writable ?? []), ...(tx.meta.loadedAddresses?.readonly ?? [])]
  const signs = i => i < m.header.numRequiredSignatures
  const found = [...m.instructions, ...(tx.meta.innerInstructions ?? []).flatMap(x => x.instructions)].filter(i => keys[i.programIdIndex] === RING).flatMap(i => {
    try {
      const o = outputs(base58.decode(i.data))
      // circuits 0 and 4: every spender signs in the open. a public deposit leg would add other signers, so we refuse it.
      if (!o.list.includes(hash) || ![0, 4].includes(o.circuit) || o.legs.some(k => k === 0 || k === 2)) return []
      const who = [...new Set(i.accounts.slice(5).filter(signs).map(a => keys[a]))]
      return who.length === 1 ? who : []
    } catch { return [] }
  })
  return found.length === 1 ? found[0] : null
}

/** true only when this note opens a real output of this transaction. */
export const opens = (tx, { to, mint, amount, note }) => {
  try { const hash = seal({ owner: ownerHash(to, note.nullifierPk), blinding: note.blinding, mint, amount }); return { from: payerOf(tx, hash) } } catch { return { from: null } }
}
