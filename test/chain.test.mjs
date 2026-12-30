// the full server path on a local chain: deploy, sign, check, retry, and refuse a fake. the precompile is a stand-in here.
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { createPublicClient, createWalletClient, http, encodeDeployData } from 'viem'
import { privateKeyToAccount, generatePrivateKey } from 'viem/accounts'
import { createRecord } from '../lib/record.mjs'
import { xlayer } from '../lib/xlayer.mjs'
import { keyFrom, newSeed, message, SIGN, walletMessage, ML_DSA_65, abi, ZERO } from '../lib/pq.mjs'
import { makeSigner } from '../lib/service.mjs'

test('signs a real request once, and only once', async t => {
  const port = 8599, rpc = `http://127.0.0.1:${port}`
  const node = spawn(process.env.ANVIL ?? `${homedir()}/.foundry/bin/anvil`, ['--chain-id', '196', '--port', String(port), '--silent'])
  t.after(() => node.kill())
  const pubClient = createPublicClient({ chain: xlayer, transport: http(rpc), pollingInterval: 100 })
  for (let i = 0; ; i++) { try { await pubClient.getChainId(); break } catch (e) { if (i > 50) throw e; await new Promise(r => setTimeout(r, 100)) } }
  const relayerKey = generatePrivateKey(), account = privateKeyToAccount(relayerKey), checkerSeed = newSeed()
  await pubClient.request({ method: 'anvil_setBalance', params: [account.address, '0xde0b6b3a7640000'] })
  await pubClient.request({ method: 'anvil_setCode', params: [ML_DSA_65, '0x600160005260206000f3'] })
  const art = JSON.parse(readFileSync(new URL('../out/ProofRegistry.sol/ProofRegistry.json', import.meta.url)))
  const hash = await createWalletClient({ account, chain: xlayer, transport: http(rpc) }).sendTransaction({ data: encodeDeployData({ abi: art.abi, bytecode: art.bytecode.object, args: [keyFrom(checkerSeed).id] }) })
  const contract = (await pubClient.waitForTransactionReceipt({ hash })).contractAddress
  const payer = privateKeyToAccount(generatePrivateKey()), k = keyFrom(newSeed()), spare = keyFrom(newSeed())
  const paid = { date: '2026-11-30', amount: '4200.00', token: 'USDC', chain: 'base', tx: '0xaa', from: payer.address, to: account.address }
  const sign = makeSigner({ contract, relayerKey, checkerSeed, rpc, pubClient, read: async () => [paid] })
  const request = async amount => {
    const r = createRecord({ company: 'northwind labs', worker: 'tunde', payments: [{ ...paid, amount, for: '' }] })
    return { root: r.root, body: { record: { header: r.header, payments: r.payments }, backupKey: spare.id, publicKey: k.publicKey, signature: k.sign(message(SIGN, contract, r.root, spare.id)), wallet: { address: payer.address, signature: await payer.signMessage({ message: walletMessage({ company: 'northwind labs', worker: 'tunde', count: 1, root: r.root, companyKey: k.id }) }) } } }
  }
  const company = async root => (await pubClient.readContract({ address: contract, abi, functionName: 'companyFor', args: [root] }))[0]
  const good = await request('4200.00'), bad = await request('9999.00')
  assert.ok((await sign(good.body)).tx); assert.equal(await company(good.root), k.id)
  assert.equal((await sign(good.body)).tx, null)
  assert.equal(await pubClient.getTransactionCount({ address: account.address }), 3)
  await assert.rejects(sign(bad.body), /blockchain shows/); assert.equal(await company(bad.root), ZERO)
})
