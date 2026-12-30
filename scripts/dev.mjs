// runs the site and its two routes on this computer, with the same security rules as the live one.
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { POST as find } from '../api/find.js'
import { POST as sign } from '../api/sign.js'
import { POST as year } from '../api/year.js'
const rules = JSON.parse(readFileSync('vercel.json')).headers[0].headers.map(h => [h.key, process.env.PROOF_RPC ? h.value.replace('https://rpc.xlayer.tech', '$& ' + process.env.PROOF_RPC) : h.value]).filter(([k]) => k !== 'strict-transport-security')
const type = { js: 'text/javascript', css: 'text/css', png: 'image/png', html: 'text/html; charset=utf-8' }, port = +(process.env.PORT ?? 8792)
createServer(async (q, s) => {
  const path = new URL(q.url, 'http://x').pathname, api = { '/api/find': find, '/api/sign': sign, '/api/year': year }[path]
  if (api) { if (q.method !== 'POST') return s.writeHead(405).end(); const c = []; for await (const x of q) c.push(x); const r = await api(new Request('http://x' + path, { method: 'POST', body: Buffer.concat(c) })); return s.writeHead(r.status, Object.fromEntries([...r.headers, ...rules])).end(await r.text()) }
  const f = { '/': 'index.html', '/sign': 'index.html', '/p': 'index.html', '/year': 'index.html', '/plans': 'index.html', '/app.js': 'app.js', '/app.css': 'app.css', '/icon.png': 'icon.png' }[path]
  if (!f) return s.writeHead(404).end('not found')
  s.writeHead(200, { ...Object.fromEntries(rules), 'content-type': type[f.split('.').pop()] }).end(readFileSync('web/dist/' + f))
}).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}`))
