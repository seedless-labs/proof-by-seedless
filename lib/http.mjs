// the two server routes. they keep nothing: no database, no logs of names, amounts or wallets.
import { findPayments, paidOut, Friendly } from './payments.mjs'
const seen = new Map()
const tooFast = (ip, max) => {
  const now = Date.now(), s = seen.get(ip)
  if (seen.size > 5000) seen.clear()
  if (!s || now - s.at > 60_000) { seen.set(ip, { at: now, n: 1 }); return false }
  return ++s.n > max
}
const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })
const route = (max, f) => async req => {
  try {
    if (tooFast((req.headers.get('x-real-ip') ?? 'local') + max, max)) return reply(429, { error: 'too many tries, wait a minute' })
    const t = await req.text(); if (t.length > 100_000) return reply(413, { error: 'this request is too big' })
    let body; try { body = JSON.parse(t) } catch { return reply(400, { error: 'this request is incomplete' }) }
    return reply(200, await f(body ?? {}))
  } catch (e) {
    if (e instanceof Friendly) return reply(400, { error: e.message })
    console.error(e.shortMessage ?? e.name); return reply(500, { error: 'something went wrong on our side, try again' })
  }
}
export const find = route(30, b => findPayments(b.text))
export const year = route(5, b => paidOut(b.text, 2026))
export const sign = getSigner => route(10, async b => (await getSigner())(b))
