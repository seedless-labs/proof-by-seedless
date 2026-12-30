import { createWalletClient, http } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { xlayer, pub, artifact } from '../lib/chain.mjs'
if (existsSync('deployment.json')) throw new Error('already deployed, see deployment.json')
const account = privateKeyToAccount(readFileSync(`${homedir()}/.config/proof-by-seedless/relayer.key`, 'utf8').trim())
const hash = await createWalletClient({ account, chain: xlayer, transport: http() }).sendTransaction({ data: artifact().bytecode.object })
const r = await pub.waitForTransactionReceipt({ hash })
if (r.status !== 'success') throw new Error('deploy failed')
writeFileSync('deployment.json', JSON.stringify({ chainId: 196, address: r.contractAddress, tx: hash, block: Number(r.blockNumber) }, null, 2) + '\n')
console.log(r.contractAddress, hash, 'gas', r.gasUsed)
