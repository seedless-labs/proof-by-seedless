// puts both contracts on X Layer mainnet. run once.
import { createWalletClient, http, encodeDeployData } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { xlayer } from '../lib/xlayer.mjs'
import { pub, abi, keyFrom } from '../lib/pq.mjs'
const at = new URL('../deployment.json', import.meta.url), secret = n => readFileSync(`${homedir()}/.config/proof-by-seedless/${n}`, 'utf8').trim()
if (existsSync(at)) throw new Error('already deployed, see deployment.json')
const account = privateKeyToAccount(secret('relayer.key')), checker = keyFrom(secret('checker.seed')).id
const wallet = createWalletClient({ account, chain: xlayer, transport: http() })
const deploy = async (name, args) => {
  const art = JSON.parse(readFileSync(new URL(`../out/${name}.sol/${name}.json`, import.meta.url)))
  const tx = await wallet.sendTransaction({ data: encodeDeployData({ abi: art.abi, bytecode: art.bytecode.object, args }) })
  const r = await pub.waitForTransactionReceipt({ hash: tx })
  if (r.status !== 'success') throw new Error(`${name} failed`)
  console.log(name, r.contractAddress, tx, 'gas', r.gasUsed)
  return { address: r.contractAddress, tx }
}
const registry = await deploy('ProofRegistry', [checker]), payday = await deploy('Payday', [registry.address])
if (await pub.readContract({ address: registry.address, abi, functionName: 'checker' }) !== checker) throw new Error('wrong checker')
writeFileSync(at, JSON.stringify({ chainId: 196, registry, payday }, null, 2) + '\n')
