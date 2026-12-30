// rechecks a proof from scratch. needs no account, no key and no money, and trusts nothing but X Layer.
import { readFileSync } from 'node:fs'
import { keccak256 } from 'viem'
import { rootOfShared } from '../lib/record.mjs'
import { pub, abi, deployment, message, SIGN, askPrecompile, readCall } from '../lib/chain.mjs'

const proof = JSON.parse(readFileSync(process.argv[2] ?? 'examples/sample-proof.json'))
const { address } = deployment()
let failed = false
const step = (name, ok) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); failed ||= !ok }

const root = rootOfShared(proof.file)
const tx = await pub.getTransaction({ hash: proof.tx })
const { functionName, args: [signedRoot, pk, sig] } = readCall(tx.input)
step('the transaction went to our contract', tx.to.toLowerCase() === address.toLowerCase() && functionName === 'sign')
step('the shared payments match what the company signed', signedRoot === root)
step('the company key is the one named in the proof', keccak256(pk) === proof.companyKey)
step("X Layer's post-quantum check accepts the signature", await askPrecompile(pk, sig, message(SIGN, address, root)))
const edited = structuredClone(proof.file); edited.shown[0].payment.amount = '99999.00'
step('the same check refuses an edited amount', !(await askPrecompile(pk, sig, message(SIGN, address, rootOfShared(edited)))))
const [signedAt, revokedAt] = await pub.readContract({ address, abi, functionName: 'records', args: [root, proof.companyKey] })
step('the record is signed and not taken back', signedAt > 0n && revokedAt === 0n)
if (proof.file.header.sample) console.log('NOTE  this is a sample record: sample people and amounts')
console.log(`shows ${proof.file.shown.length} of ${proof.file.count} payments, signed ${new Date(Number(signedAt) * 1000).toISOString()}`)
process.exit(failed ? 1 : 0)
