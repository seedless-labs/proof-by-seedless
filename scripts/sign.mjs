// signs a clearly labelled sample pay record with a real post-quantum key and records it on X Layer mainnet.
import { createWalletClient, http, bytesToHex, keccak256 } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { createRecord, share } from '../lib/record.mjs'
import { xlayer, pub, abi, deployment, message, SIGN, newCompanyKey, signMessage } from '../lib/chain.mjs'

const account = privateKeyToAccount(readFileSync(`${homedir()}/.config/proof-by-seedless/relayer.key`, 'utf8').trim())
const wallet = createWalletClient({ account, chain: xlayer, transport: http() })
const { address } = deployment()
const record = createRecord({ company: 'northwind labs (sample)', worker: 'tunde (sample)', sample: true, payments: [['2026-08-31', '3900.00'], ['2026-09-30', '4050.00'], ['2026-10-31', '4200.00'], ['2026-11-30', '4200.00']].map(([date, amount]) => ({ date, amount, token: 'USDC', chain: 'sample', tx: 'sample', from: 'sample', to: 'sample', for: 'design contract' })) })
const key = newCompanyKey()
const publicKey = bytesToHex(key.publicKey)
const signature = bytesToHex(signMessage(key.secretKey, message(SIGN, address, record.root)))
const call = { address, abi, functionName: 'sign', account }

const bad = await pub.simulateContract({ ...call, args: ['0x' + 'ab'.repeat(32), publicKey, signature] }).then(() => 'accepted', e => e.message.includes('InvalidSignature') ? 'refused' : `error: ${e.shortMessage}`)
console.log(`edited record: ${bad}`)
if (bad !== 'refused') throw new Error('an edited record must be refused')
const { request } = await pub.simulateContract({ ...call, args: [record.root, publicKey, signature] })
const hash = await wallet.writeContract(request)
const receipt = await pub.waitForTransactionReceipt({ hash })
if (receipt.status !== 'success') throw new Error('transaction failed')
mkdirSync('examples', { recursive: true })
writeFileSync('examples/sample-proof.json', JSON.stringify({ contract: address, tx: hash, companyKey: keccak256(publicKey), file: share(record, [2, 3]) }, null, 2) + '\n')
console.log(`signed on X Layer: ${xlayer.blockExplorers.default.url}/tx/${hash}\ngas ${receipt.gasUsed}`)
