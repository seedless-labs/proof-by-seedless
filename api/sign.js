import { readFileSync, existsSync } from 'node:fs'
import { sign } from '../lib/http.mjs'
import { makeSigner, Friendly } from '../lib/service.mjs'
let signer
export const POST = sign(() => {
  const at = new URL('../deployment.json', import.meta.url), contract = process.env.REGISTRY ?? (existsSync(at) ? JSON.parse(readFileSync(at)).registry.address : null)
  if (!contract || !process.env.RELAYER_KEY || !process.env.CHECKER_SEED) throw new Friendly('real signing opens soon, try the sample for now')
  return signer ??= makeSigner({ contract, relayerKey: process.env.RELAYER_KEY, checkerSeed: process.env.CHECKER_SEED, rpc: process.env.XLAYER_RPC })
})
