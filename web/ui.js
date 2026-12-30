// small helpers. text always goes in as text, never as html.
export const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'class') e.className = v; else if (k === 'value') e.value = v; else e.setAttribute(k, v === true ? '' : v)
  }
  e.append(...kids.flat(9).filter(k => k != null && k !== false)); return e
}
const ICON = { tick: 'M5 12.5l4.5 4.5L19 7.5', x: 'M6 6l12 12M18 6L6 18', lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3', ask: 'M12 7v6M12 17h.01' }
export const icon = (n, size = 22) => {
  const ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg'), p = document.createElementNS(ns, 'path')
  for (const [k, v] of Object.entries({ width: size, height: size, viewBox: '0 0 24 24', 'aria-hidden': 'true', class: 'i' })) s.setAttribute(k, v)
  p.setAttribute('d', ICON[n]); s.append(p); return s
}
export const h = t => el('h1', { tabindex: '-1' }, t)
export const p = t => el('p', { class: 'sub' }, t)
export const badge = kind => el('div', { class: `badge ${kind}` }, icon({ good: 'tick', bad: 'x', warn: 'ask' }[kind], 28))
export const card = (...k) => el('div', { class: 'card' }, k)
export const row = (a, b, right) => el('div', { class: 'row' }, el('div', { class: 'grow' }, el('b', {}, a), b && el('small', {}, b)), typeof right === 'string' ? el('b', { class: 'num' }, right) : right)
export const note = t => el('div', { class: 'note' }, icon('lock', 20), el('span', {}, t))
export const point = (ok, a, b) => el('div', { class: 'row left' }, el('span', { class: ok === true ? 'good' : ok === false ? 'bad' : 'warn' }, icon(ok === true ? 'tick' : ok === false ? 'x' : 'ask', 20)), el('div', { class: 'grow' }, el('b', {}, a), el('small', {}, b)))
export const btn = (t, f) => el('button', { class: 'main', type: 'button', onclick: f }, t)
export const quiet = (t, f) => el('button', { class: 'quiet', type: 'button', onclick: f }, t)
export const field = (id, label, props) => el('div', { class: 'field' }, el('label', { for: id }, label), el('input', { id, autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', ...props }))
export const val = id => document.getElementById(id)?.value.trim() ?? ''
let first = true
export function show(who, sample, body, foot = []) {
  const app = document.getElementById('app')
  app.replaceChildren(
    el('header', {}, el('a', { href: '/', class: 'logo' }, el('b', {}, 'proof'), ' by seedless'), el('span', {}, who)),
    ...(sample ? [el('div', { class: 'sample' }, 'sample: not a real person or company')] : []),
    el('main', {}, body), el('p', { id: 'err', role: 'alert' }), el('footer', {}, foot))
  scrollTo(0, 0); if (!first) app.querySelector('h1')?.focus({ preventScroll: true }); first = false
}
export const oops = t => { const e = document.getElementById('err'); if (e) e.textContent = t ?? '' }
/** runs one slow job at a time and shows it on the button. */
export const busy = (label, f) => async ev => {
  const b = ev.currentTarget; if (b.disabled) return
  const was = b.textContent; b.disabled = true; b.textContent = label; oops('')
  try { await f() } catch (e) { oops(e?.plain ? e.message : 'something went wrong, try again'); if (!e?.plain) console.error(e) }
  if (b.isConnected) { b.disabled = false; if (b.textContent === label) b.textContent = was }
}
export const plain = m => Object.assign(new Error(m), { plain: true })
export const copy = (t, text) => async ev => { const b = ev.currentTarget; try { await navigator.clipboard.writeText(typeof text === 'function' ? await text() : text); b.textContent = 'copied' } catch { b.textContent = 'press again to copy' } setTimeout(() => { b.textContent = t }, 1800) }
export const day = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).toLowerCase()
// shows two decimals and always rounds down, so a proof never claims more than was paid. the signed record keeps the exact amount.
export const cash = (a, t) => { const [i, f] = String(a).split('.'); const c = (f ?? '').slice(0, 2).padEnd(2, '0'); return `${i.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${+c ? '.' + c : ''} ${t.toLowerCase()}` }
export const total = list => {
  const m = {}
  for (const p of list) { const [i, f = ''] = p.amount.split('.'); m[p.token] = (m[p.token] ?? 0n) + BigInt(i + f.padEnd(18, '0')) }
  return Object.entries(m).map(([t, v]) => { const s = v.toString().padStart(19, '0'); return cash(`${s.slice(0, -18)}.${s.slice(-18).replace(/0+$/, '').padEnd(2, '0')}`, t) }).join(' + ')
}
export const short = a => `${a.slice(0, 5)}…${a.slice(-4)}`
export const things = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`
export async function post(path, body) {
  let r; try { r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) } catch { throw plain('you seem to be offline, try again') }
  const j = await r.json().catch(() => ({})); if (!r.ok) throw plain(j.error ?? 'something went wrong, try again'); return j
}
