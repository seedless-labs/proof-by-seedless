// browser and node: company keys, the messages they sign, and the checks anyone can repeat.
import { createPublicClient, http, keccak256, encodeAbiParameters, concatHex, bytesToHex, hexToBytes, parseAbi, stringToHex } from 'viem'
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js'
import { randomBytes } from '@noble/hashes/utils.js'
import { xlayer } from './xlayer.mjs'

/* global PROOF_RPC */ // set at build time only for local tests
export const pub = createPublicClient({ chain: xlayer, transport: http(typeof PROOF_RPC === 'undefined' ? undefined : PROOF_RPC) })
export const ML_DSA_65 = '0x786C617965720000000000000000000000000100'
export const ZERO = '0x' + '0'.repeat(64)
export const abi = parseAbi([
  'function sign(bytes32 root, bytes32 backupKey, bytes publicKey, bytes signature)',
  'function check(bytes32 root, bytes32 companyKey, bytes publicKey, bytes signature)',
  'function revoke(bytes32 root, bytes32 companyKey, bytes publicKey, bytes signature)',
  'function retire(bytes32 companyKey, bytes publicKey, bytes signature)',
  'function records(bytes32, bytes32) view returns (uint64 signedAt, uint64 revokedAt)',
  'function backupOf(bytes32) view returns (bytes32)',
  'function retiredAt(bytes32) view returns (uint64)',
  'function checkedKey(bytes32) view returns (bytes32)',
  'function checker() view returns (bytes32)',
  'function companyFor(bytes32) view returns (bytes32 companyKey, uint64 signedAt)',
  'error WrongLength()', 'error InvalidSignature()', 'error AlreadySigned()', 'error NotSigned()', 'error AlreadyRevoked()',
  'error AlreadyChecked()', 'error KeyRetired()', 'error WrongBackup()', 'error NotAllowed()',
])
const action = s => keccak256(stringToHex(`proof by seedless: ${s} v1`))
export const SIGN = action('sign pay record'), REVOKE = action('revoke pay record'), RETIRE = action('retire company key'), CHECK = action('payments and payer checked')
/** the exact 32 bytes a key signs. built here, never fetched, so a bad server cannot swap it. */
export const message = (act, contract, a, b = ZERO) => keccak256(encodeAbiParameters([{ type: 'bytes32' }, { type: 'uint256' }, { type: 'address' }, { type: 'bytes32' }, { type: 'bytes32' }], [act, 196n, contract, a, b]))

export const newSeed = () => bytesToHex(randomBytes(32))
export function keyFrom(seed) {
  const k = ml_dsa65.keygen(hexToBytes(seed)), publicKey = bytesToHex(k.publicKey)
  return { publicKey, id: keccak256(publicKey), sign: m => bytesToHex(ml_dsa65.sign(hexToBytes(m), k.secretKey)) }
}
export const verifyLocal = (publicKey, signature, m) => { try { return ml_dsa65.verify(hexToBytes(signature), hexToBytes(m), hexToBytes(publicKey)) } catch { return false } }
/** asks X Layer's own quantum-safe check. free, needs no account. */
export const askPrecompile = async (pk, sig, m) => (await pub.call({ to: ML_DSA_65, data: concatHex([pk, sig, m]) })).data === '0x' + '1'.padStart(64, '0')

/** what the paying wallet signs, in words a person can read. */
export const walletMessage = ({ company, worker, count, root, companyKey }) =>
  `${company} confirms ${count} ${count === 1 ? 'payment' : 'payments'} to ${worker}\n\nthis moves no money and gives no access\n\npay record: ${root}\ncompany key: ${companyKey}`

/** the line a company adds to its website settings (dns) to show the key is theirs. */
export const DNS_NAME = domain => `_proof.${domain}`
export const dnsLine = companyKey => `proof-key=${companyKey}`
export const cleanDomain = s => { const d = String(s ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[/?#].*$/, '').replace(/\.$/, ''); return /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])$/.test(d) ? d : '' }
export async function websiteConfirms(domain, companyKey) {
  const d = cleanDomain(domain); if (!d || d !== domain) return false
  const r = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(DNS_NAME(d))}&type=TXT`, { headers: { accept: 'application/dns-json' } }).then(r => r.json())
  return (r.Answer ?? []).some(a => a.type === 16 && a.data.replace(/"\s*"|"/g, '') === dnsLine(companyKey))
}
