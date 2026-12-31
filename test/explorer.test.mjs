import test from 'node:test'
import assert from 'node:assert/strict'
import { txLink } from '../lib/explorer.mjs'
import { EVM } from '../lib/payments.mjs'

test('every chain we read has a link, on a site we also accept links from', () => {
  for (const [chain, c] of Object.entries(EVM)) assert.match(new URL(txLink({ chain, tx: '0x' + 'a'.repeat(64) })).hostname, c.host)
  assert.equal(txLink({ chain: 'solana', tx: '5'.repeat(88) }), 'https://solscan.io/tx/' + '5'.repeat(88))
})
test('anything odd gives no link', () => {
  for (const s of [undefined, {}, { chain: 'sample', tx: 'sample 0' }, { chain: 'constructor', tx: '0x' + 'a'.repeat(64) }, { chain: 'base', tx: '../evil' }, { chain: 'solana', tx: 'javascript:alert(1)' }, { chain: 'solana private', tx: '5'.repeat(88) }]) assert.equal(txLink(s), null)
})
