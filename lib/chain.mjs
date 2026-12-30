import { createPublicClient, http, defineChain, keccak256, encodeAbiParameters, concatHex, decodeFunctionData } from 'viem'
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js'
import { readFileSync } from 'node:fs'

export const xlayer = defineChain({ id: 196, name: 'X Layer', nativeCurrency: { name: 'OKB', symbol: 'OKB', decimals: 18 }, rpcUrls: { default: { http: ['https://rpc.xlayer.tech'] } }, blockExplorers: { default: { name: 'OKLink', url: 'https://www.oklink.com/xlayer' } } })
export const pub = createPublicClient({ chain: xlayer, transport: http(process.env.XLAYER_RPC) })
export const ML_DSA_65 = '0x786C617965720000000000000000000000000100'
const root = new URL('..', import.meta.url)
export const artifact = () => JSON.parse(readFileSync(new URL('out/ProofRegistry.sol/ProofRegistry.json', root)))
export const deployment = () => JSON.parse(readFileSync(new URL('deployment.json', root)))
export const abi = [
  { type: 'function', name: 'sign', stateMutability: 'nonpayable', inputs: [{ name: 'root', type: 'bytes32' }, { name: 'publicKey', type: 'bytes' }, { name: 'signature', type: 'bytes' }], outputs: [] },
  { type: 'function', name: 'revoke', stateMutability: 'nonpayable', inputs: [{ name: 'root', type: 'bytes32' }, { name: 'publicKey', type: 'bytes' }, { name: 'signature', type: 'bytes' }], outputs: [] },
  { type: 'function', name: 'records', stateMutability: 'view', inputs: [{ type: 'bytes32' }, { type: 'bytes32' }], outputs: [{ name: 'signedAt', type: 'uint64' }, { name: 'revokedAt', type: 'uint64' }] },
  { type: 'event', name: 'Signed', inputs: [{ name: 'root', type: 'bytes32', indexed: true }, { name: 'companyKey', type: 'bytes32', indexed: true }] },
  ...['WrongLength', 'InvalidSignature', 'AlreadySigned', 'NotSigned', 'AlreadyRevoked'].map(name => ({ type: 'error', name, inputs: [] })),
]
export const SIGN = keccak256(new TextEncoder().encode('proof by seedless: sign pay record v1'))
/** the exact 32 bytes a company signs. built here, never fetched, so a bad server cannot swap it. */
export const message = (action, contract, r) => keccak256(encodeAbiParameters([{ type: 'bytes32' }, { type: 'uint256' }, { type: 'address' }, { type: 'bytes32' }], [action, 196n, contract, r]))
export const newCompanyKey = () => ml_dsa65.keygen()
export const signMessage = (secretKey, m) => ml_dsa65.sign(Buffer.from(m.slice(2), 'hex'), secretKey)
export const askPrecompile = async (pk, sig, m) => (await pub.call({ to: ML_DSA_65, data: concatHex([pk, sig, m]) })).data === '0x' + '1'.padStart(64, '0')
export const readCall = data => decodeFunctionData({ abi, data })
