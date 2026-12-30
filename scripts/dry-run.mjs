// runs our compiled contracts against X Layer's real precompile without deploying or paying (eth_call with a code override).
import { readFileSync } from 'node:fs'
import { encodeFunctionData, decodeFunctionResult, getContractAddress, keccak256, encodeAbiParameters, stringToHex, maxUint256 } from 'viem'
import { newSeed, keyFrom, message, SIGN, CHECK, REVOKE } from '../lib/pq.mjs'
const art = JSON.parse(readFileSync(new URL('../out/Rehearsal.sol/Rehearsal.json', import.meta.url))), me = '0x000000000000000000000000000000000000bEEF'
const [company, backup, checker] = [newSeed(), newSeed(), newSeed()].map(keyFrom)
const root = '0x' + '22'.repeat(32), workers = ['0x00000000000000000000000000000000000000A1'], amounts = [300n]
const call = async nonce => {
  const reg = getContractAddress({ from: me, nonce }), payday = getContractAddress({ from: me, nonce: nonce + 1n })
  const list = keccak256(encodeAbiParameters(['address', 'address[]', 'uint256[]', 'uint256', 'uint256'].map(type => ({ type })), [me, workers, amounts, maxUint256, 0n]))
  const sigs = [company.sign(message(SIGN, reg, root, backup.id)), checker.sign(message(CHECK, reg, root, company.id)), company.sign(message(keccak256(stringToHex('proof by seedless: payday v1')), payday, company.id, list)), backup.sign(message(REVOKE, reg, root, company.id))]
  const data = encodeFunctionData({ abi: art.abi, functionName: 'run', args: [root, [company, backup, checker].map(k => k.publicKey), sigs, workers, amounts] })
  const r = await fetch('https://rpc.xlayer.tech', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: me, data, gas: '0x1c9c380' }, 'latest', { [me]: { code: art.deployedBytecode.object, nonce: '0x1' } }] }) }).then(r => r.json())
  if (r.error) throw new Error(JSON.stringify(r.error).slice(0, 300))
  return decodeFunctionResult({ abi: art.abi, functionName: 'run', data: r.result })
}
const got = await call(1n)
for (const [i, [name, want]] of [['edited pay record', 'refused'], ['real company signature', 'accepted'], ['payments checked', 'accepted'], ['payday with the signed list', 'accepted'], ['same payday sent twice', 'refused'], ['backup key takes the record back', 'accepted']].entries()) { console.log(got[i] === want ? 'PASS' : 'FAIL', name, '->', got[i]); if (got[i] !== want) process.exitCode = 1 }
