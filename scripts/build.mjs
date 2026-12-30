import { build } from 'esbuild'
import { readFileSync, existsSync, cpSync, rmSync } from 'node:fs'
const registry = process.env.REGISTRY ?? (existsSync('deployment.json') ? JSON.parse(readFileSync('deployment.json')).registry.address : null)
rmSync('web/dist', { recursive: true, force: true })
const r = await build({ entryPoints: ['web/app.js'], bundle: true, minify: true, format: 'esm', target: 'es2022', outfile: 'web/dist/app.js', metafile: true, define: { PROOF_REGISTRY: JSON.stringify(registry), ...(process.env.PROOF_RPC && { PROOF_RPC: JSON.stringify(process.env.PROOF_RPC) }) } })
for (const f of ['index.html', 'app.css', 'icon.png']) cpSync(`web/${f}`, `web/dist/${f}`)
console.log('app.js', Math.round(r.metafile.outputs['web/dist/app.js'].bytes / 1024) + ' KB', 'registry', registry ?? 'not live yet')
