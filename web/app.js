/* global PROOF_REGISTRY */
import { createRecord, share, rootOf, rootOfShared } from '../lib/record.mjs'
import { pub, abi, ZERO, SIGN, message, newSeed, keyFrom, askPrecompile, walletMessage, cleanDomain, websiteConfirms, DNS_NAME, dnsLine } from '../lib/pq.mjs'
import { payees, summary, sheet, LIMIT } from '../lib/year.mjs'
import { txLink } from '../lib/explorer.mjs'
import encodeQR from 'qr'
import { pack, unpack } from './link.js'
import { wallets } from './wallets.js'
import { el, h, p, badge, card, row, note, point, btn, quiet, field, val, show, oops, busy, plain, copy, day, cash, total, short, things, post } from './ui.js'

const REGISTRY = PROOF_REGISTRY, SAMPLE_CONTRACT = '0x000000000000000000000000000000000000bEEF', MAX = 24
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('proof:' + k)) ?? d } catch { return d } },
  set(k, v) { try { localStorage.setItem('proof:' + k, JSON.stringify(v)) } catch { throw plain("this browser isn't letting us save, turn off private mode and try again") } },
}
let timer
const go = f => (...a) => { clearInterval(timer); return f(...a) }
const paid = list => list.map(x => row(day(x.date), x.source?.chain && !x.source.tx.startsWith('sample') ? `on ${x.source.chain}` : null, cash(x.amount, x.token)))
// the company can open each payment and check it without trusting us
const checkable = list => list.map(x => { const url = txLink(x.source), amount = cash(x.amount, x.token)
  return url ? el('a', { class: 'row', href: url, target: '_blank', rel: 'noopener noreferrer' }, el('div', { class: 'grow' }, el('b', {}, day(x.date)), el('small', {}, `on ${x.source.chain}, see the transaction`)), el('b', { class: 'num' }, amount)) : row(day(x.date), x.source.chain === 'sample' ? 'sample payment' : `on ${x.source.chain}`, amount) })

// ---------- worker ----------
let draft = []
const home = go((from = '') => {
  const mine = store.get('mine', [])
  show('for you', false, [
    h('paid in crypto? prove it here'), p('paste a payment you received, we read the real amount for you'),
    field('link', 'payment link or your wallet address', { placeholder: 'paste it here', value: from, onkeydown: e => { if (e.key === 'Enter') document.querySelector('.main').click() } }),
    note(from ? 'this is your seedless address, press the button to see your payments' : 'we never ask for your keys, and we never move your money'),
    mine.length ? card(mine.map((m, i) => el('button', { class: 'row', type: 'button', onclick: () => open(i) }, el('div', { class: 'grow' }, el('b', {}, m.record.header.company), el('small', {}, things(m.record.payments.length, 'payment'))), el('b', {}, m.signed ? 'signed' : 'waiting')))) : null,
  ], [btn('find my payments', busy('looking…', lookup)), quiet('try it with a sample', trySample), el('a', { class: 'quiet', href: '/year' }, 'i run a company: 1099 check'), el('a', { class: 'quiet', href: '/plans' }, 'plans')])
})
async function lookup() {
  if (!val('link')) throw plain('paste a payment link or your wallet address first')
  const { kind, payments } = await post('/api/find', { text: val('link') })
  const groups = Object.values(payments.reduce((m, x) => { (m[x.from + x.to] ??= []).push(x); return m }, {}))
  if (groups.length === 1) return add(groups[0])
  show('for you', false, [h(kind === 'tx' ? 'which one is you?' : 'who paid you?'), p(kind === 'tx' ? 'this payment went to more than one person' : 'pick the company, one proof covers one payer'),
    card(groups.slice(0, 40).map(g => el('button', { class: 'row', type: 'button', onclick: () => { try { add(g) } catch (e) { oops(e.message) } } }, el('div', { class: 'grow' }, el('b', {}, kind === 'tx' ? short(g[0].to) : `from ${short(g[0].from)}`), el('small', {}, `${things(g.length, 'payment')}, last ${day(g[0].date)}`)), el('b', { class: 'num' }, total(g)))))], [quiet('back', () => home())])
}
function add(list) {
  const same = (a, b) => a.chain === b.chain && a.tx === b.tx && a.token === b.token
  if (draft.length && (draft[0].from !== list[0].from || draft[0].to !== list[0].to)) throw plain('that one has a different payer or wallet, finish this proof first')
  draft = [...draft, ...list.filter(x => !draft.some(d => same(d, x)))].sort((a, b) => a.date.localeCompare(b.date)).slice(-MAX)
  found()
}
const found = go(() => show('for you', false, [
  h(`we found ${things(draft.length, 'payment')}`), p('these came from the blockchain, so nobody can type a fake one'),
  card(draft.map((x, i) => row(day(x.date), `on ${x.chain}`, el('div', { class: 'side' }, el('b', { class: 'num' }, cash(x.amount, x.token)), draft.length > 1 && el('button', { class: 'quiet', type: 'button', 'aria-label': `remove ${day(x.date)}`, onclick: () => { draft.splice(i, 1); found() } }, 'remove'))))),
], [btn('these are mine', names), quiet('not all of them? add more', more)]))
const more = go(() => show('for you', false, [h('add another payment'), p('it must be from the same payer'), field('link', 'payment link', { placeholder: 'paste it here' })], [btn('add it', busy('looking…', lookup)), quiet('back', found)]))
const names = go(() => {
  show('for you', false, [h('who paid you?'), p('they will see this and check it before they sign'),
    field('company', 'company name', { maxlength: 60, placeholder: 'northwind labs' }), field('domain', 'their website', { maxlength: 253, placeholder: 'northwindlabs.com', inputmode: 'url' }), field('worker', 'your name', { maxlength: 60, placeholder: 'as it is on your passport or lease' })],
  [btn('next', busy('saving…', async () => {
    const [company, worker, site] = [val('company'), val('worker'), val('domain')], domain = cleanDomain(site)
    if (!company || !worker) throw plain('add the company name and your name')
    if (site && !domain) throw plain('that website looks wrong, it should be like northwindlabs.com')
    save(createRecord({ company, domain, worker, payments: draft.map(x => ({ ...x, for: '' })) })); draft = []
  })), quiet('back', found)])
})
function save(record) { const mine = store.get('mine', []); mine.unshift({ record, signed: false, on: [] }); store.set('mine', mine); open(0) }
const update = (i, o) => { const mine = store.get('mine', []); Object.assign(mine[i], o); store.set('mine', mine); return mine[i] }
const open = i => { const m = store.get('mine', [])[i]; return m.signed ? choose(i) : wait(i) }
const ask = async r => `${location.origin}/sign#${await pack({ header: r.header, payments: r.payments })}`
const wait = go(i => {
  const { record: r } = store.get('mine', [])[i], sample = r.header.sample
  show('for you', sample, [h('send this to your company'), p("they check the list and sign it, it's free for them"),
    card(paid(r.payments), row('total', things(r.payments.length, 'payment'), total(r.payments))), card(row(r.header.company, null, 'waiting to sign')), note('anyone with this link can see these payments, so send it only to them')],
  sample ? [btn('see it as the company', async () => { location.href = await ask(r) })] : [btn('copy link for my company', copy('copy link for my company', () => ask(r))), quiet('back to my proofs', () => home())])
  if (sample || !REGISTRY) return
  const look = async () => { const [k] = await pub.readContract({ address: REGISTRY, abi, functionName: 'companyFor', args: [r.root] }); if (k !== ZERO) { update(i, { signed: true }); choose(i) } }
  look().catch(() => {}); timer = setInterval(() => document.hidden || look().catch(() => {}), 8000)
})
const choose = go(i => {
  const m = store.get('mine', [])[i], r = m.record, n = r.payments.length
  const flip = k => { update(i, { on: m.on.includes(k) ? m.on.filter(x => x !== k) : [...m.on, k] }); choose(i); document.querySelectorAll('.card button')[k]?.focus() }
  show('for you', r.header.sample, [badge('good'), h(`${r.header.company} signed`), p('choose what to show, the rest stays hidden'),
    card(r.payments.map((x, k) => { const on = m.on.includes(k); return el('button', { class: 'row' + (on ? ' on' : ''), type: 'button', role: 'switch', 'aria-checked': String(on), onclick: () => flip(k) }, el('div', { class: 'grow' }, el('b', {}, day(x.date)), el('small', {}, on ? cash(x.amount, x.token) : 'hidden')), el('span', { class: 'sw' })) }))],
  [btn('make my proof link', () => m.on.length ? ready(i) : oops('turn on at least one payment')), n > 1 && m.on.length < n ? quiet('show all', () => { update(i, { on: r.payments.map((_, k) => k) }); choose(i) }) : quiet('back to my proofs', () => home())])
})
const ready = go(async i => {
  const m = store.get('mine', [])[i], r = m.record, shown = m.on.map(k => r.payments[k]), left = r.payments.length - shown.length
  const link = `${location.origin}/p#${await pack({ file: share(r, m.on), ...(m.sig && { sig: m.sig }) })}`
  show('for you', r.header.sample, [badge('good'), h('your proof is ready'), p('send it to a landlord, a visa office or a bank'),
    card(row(things(shown.length, 'payment'), `signed by ${r.header.company}`, total(shown))),
    note(left ? `${things(left, 'payment')} and your wallet address stay hidden, so nobody can look them up` : 'your wallet address stays hidden, so nobody can look up your other payments'),
    el('a', { class: 'card go', href: 'https://www.seedlesslabs.xyz/download', target: '_blank', rel: 'noopener' }, el('b', {}, 'need it in your bank?'), el('small', {}, 'seedless sends usdc to a nigerian bank account'))],
  [r.header.sample ? btn('see it as the landlord', () => { location.href = link }) : btn('copy my proof link', copy('copy my proof link', link)), quiet('make it a paper document', () => paper(i, link)), quiet('change what i show', () => choose(i))])
})
const code = text => {
  const q = encodeQR(text, 'raw', { ecc: 'low', border: 4 }), ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg'), d = document.createElementNS(ns, 'path')
  for (const [k, v] of Object.entries({ viewBox: `0 0 ${q.length} ${q.length}`, class: 'qr', role: 'img', 'aria-label': 'code that opens this proof', 'shape-rendering': 'crispEdges' })) s.setAttribute(k, v)
  d.setAttribute('d', q.flatMap((line, y) => line.map((on, x) => on ? `M${x} ${y}h1v1h-1z` : '')).join('')); d.setAttribute('fill', '#000'); s.append(d); return s
}
// formal paper keeps normal capitals, it goes to embassies and banks.
const paper = go((i, link) => {
  const m = store.get('mine', [])[i], r = m.record, H = r.header, shown = m.on.map(k => r.payments[k]).sort((a, b) => a.date.localeCompare(b.date)), date = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }), fits = link.length <= 2600
  show('for you', H.sample, [el('div', { class: 'off-paper' }, h('your paper copy'), p('print it, or save it as a pdf')),
    el('div', { class: 'paper' }, H.sample && el('p', { class: 'mark' }, 'SAMPLE: not a real person or company'), el('h2', {}, 'Record of pay'), el('p', {}, `Name: ${H.worker}`), el('p', {}, `Paid by: ${H.company}${H.domain ? ` (${H.domain})` : ''}`),
      el('table', {}, el('thead', {}, el('tr', {}, el('th', {}, 'Date paid'), el('th', {}, 'Amount'))), el('tbody', {}, shown.map(x => el('tr', {}, el('td', {}, date(x.date)), el('td', {}, cash(x.amount, x.token).toUpperCase()))), el('tr', { class: 'sum' }, el('td', {}, 'Total'), el('td', {}, total(shown).toUpperCase())))),
      el('p', {}, 'USDC and USDT are digital dollars. Each is designed to stay worth one US dollar.'),
      el('p', {}, fits ? 'Paper can be edited, so please check this record. Scan the code with a phone camera. It opens a page that checks the company signature and shows the true amounts. It is free and needs no account.' : 'Paper can be edited, so please check this record. Open the link sent with this document. It checks the company signature and shows the true amounts. It is free and needs no account.'),
      fits && code(link))],
  [btn('print or save as pdf', () => window.print()), quiet('back', () => ready(i))])
})
function trySample() {
  const src = { chain: 'sample', from: 'sample payer', to: 'sample worker' }
  try { save(createRecord({ company: 'northwind labs', domain: 'northwindlabs.example', worker: 'tunde', sample: true, payments: [['2026-08-31', '3900.00'], ['2026-09-30', '4050.00'], ['2026-10-31', '4200.00'], ['2026-11-30', '4200.00']].map(([date, amount], i) => ({ date, amount, token: 'USDC', for: '', tx: `sample ${i}`, ...src })) })) } catch (e) { oops(e.message) }
}

// ---------- company ----------
async function company(hash) {
  let r; try { r = await unpack(hash); r.root = rootOf(r.header, r.payments); if (!r.payments[0].source.from) throw 0 } catch { return broken('this link is damaged', 'ask for a new one, part of it may be missing') }
  look(r)
}
const look = go(r => show('for companies', r.header.sample, [h(`${r.header.worker} wants you to confirm their pay`), p(`${total(r.payments)} in ${things(r.payments.length, 'payment')} from ${r.header.company}. check it, then sign`),
  card(checkable(r.payments)), r.header.sample && p('on a real one, each payment shows its chain and opens the transaction'), card(row('from', null, r.header.company), r.header.domain && row('website', null, r.header.domain), row('total', null, total(r.payments)))],
[btn('yes, we paid this', () => prove(r)), quiet('something is wrong', () => wrong(r))]))
const wrong = go(r => { const note = `hi ${r.header.worker}, something is off in the pay record you sent us. please check the payments, names and website, then send a new link`
  show('for companies', r.header.sample, [h("don't sign it"), p('nothing is signed. send this note back and ask for a new link'), card(row(note))], [btn('copy the note', copy('copy the note', note)), quiet('back', () => look(r))]) })
const prove = go(r => {
  const chain = r.payments[0].source.chain, found = r.header.sample ? [] : wallets(chain)
  const nothing = !r.header.sample && !found.length
  show('for companies', r.header.sample, [h(nothing ? 'open this in your wallet' : 'show that it was you'), p(nothing ? `copy this link and open it in the browser inside the ${chain} wallet that paid ${r.header.worker}` : `connect the wallet that paid ${r.header.worker}`),
    card(point(true, 'no money moves', 'you only sign messages'), point(true, 'two signatures, one visit', 'your wallet shows you really paid, then a quantum-safe key signs the proof'), point(true, "it's free", 'we cover the network fee'), point(true, 'only the paying wallet works', 'so nobody can sign as you'))],
  r.header.sample ? [btn('connect the sample wallet', () => backup(r, null)), quiet('back', () => look(r))]
    : nothing ? [btn('copy this link', copy('copy this link', location.href)), quiet('back', () => look(r))]
    : [...found.map((w, i) => (i ? quiet : btn)(`connect ${w.name}`, busy('check your wallet…', async () => {
      const from = r.payments[0].source.from; let c; try { c = await w.connect() } catch { throw plain('the wallet was not connected') }
      if (!c.all.includes(from)) return notYou(r, c.all[0])
      backup(r, { address: from, sign: words => c.sign(from, words) })
    }))), quiet('back', () => look(r))])
})
const notYou = go((r, a) => show('for companies', false, [badge('bad'), h(`this wallet didn't pay ${r.header.worker}`), p('nothing was signed, connect the one that sent the money'), card(row('you connected', null, a ? short(a) : 'no wallet'), row('the payer is', null, short(r.payments[0].source.from)))], [btn('try another wallet', () => prove(r))]))
const backup = go((r, wallet) => {
  const slot = 'company:' + (wallet?.address ?? 'sample'), old = store.get(slot)
  if (old?.saved) return confirm(r, wallet, old)
  const seed = newSeed(), spare = newSeed(), spareId = keyFrom(spare).id, k = { seed, spareId, saved: true }; let done = false
  const save = () => {
    const file = { what: 'proof by seedless backup key', use: 'takes back a pay record, or stops your signing key if it is lost or stolen. it can never sign new pay records', company: r.header.company, stops: keyFrom(seed).id, secret: spare }
    const url = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' })); el('a', { href: url, download: 'proof-backup-key.json' }).click(); setTimeout(() => URL.revokeObjectURL(url), 5000)
    done = true; const b = document.querySelector('.main'); b.textContent = 'i saved it, continue'
  }
  show('for companies', r.header.sample, [h('save your backup key'), p('we made a second key in this browser to sign the proof. if it is ever lost or stolen, this file is how you stop it, so keep it somewhere else'),
    card(point(true, 'why a second key?', 'a quantum computer could one day fake a wallet signature. this key is built to stand up to that'), point(true, 'it can stop a stolen key', 'and take back what was signed'), point(true, "it can't sign for you", 'so it is safe to hand to a partner'), point(true, 'we never see it', "so we can't replace it either"))],
  [btn('save backup key', busy('saving…', async () => { if (!done) return save(); store.set(slot, k); confirm(r, wallet, k) })), quiet('back', () => prove(r))])
})
const confirm = go((r, wallet, k) => show('for companies', r.header.sample, [h('last step: sign'), p(wallet ? 'your wallet will show these words. it moves no money' : 'this signs with a real quantum-safe key and asks x layer to check it, for free'),
  card(row(r.header.worker, things(r.payments.length, 'payment'), total(r.payments)))],
[btn(`sign for ${r.header.worker}`, busy(wallet ? 'check your wallet…' : 'asking x layer…', async () => {
  const key = keyFrom(k.seed), contract = wallet ? REGISTRY : SAMPLE_CONTRACT
  if (!contract) throw plain('real signing opens soon, try the sample for now')
  const m = message(SIGN, contract, r.root, k.spareId), signature = key.sign(m)
  if (!wallet) {
    if (!await askPrecompile(key.publicKey, signature, m)) throw plain('x layer did not accept the signature')
    const mine = store.get('mine', []), i = mine.findIndex(x => x.record.root === r.root)
    if (i >= 0) update(i, { signed: true, on: [2, 3], sig: { publicKey: key.publicKey, signature, spareId: k.spareId } })
    return signed(r, null, i)
  }
  let approval; try { approval = await wallet.sign(walletMessage({ company: r.header.company, worker: r.header.worker, count: r.payments.length, root: r.root, companyKey: key.id })) } catch { throw plain('nothing was signed') }
  oops('')
  await post('/api/sign', { record: { header: r.header, payments: r.payments }, backupKey: k.spareId, publicKey: key.publicKey, signature, wallet: { address: wallet.address, signature: approval } })
  signed(r, key.id)
})), quiet('back', () => look(r))]))
const signed = go((r, id, i) => show('for companies', !id, [badge('good'), h('signed'), p(`${r.header.worker} can now prove their pay, x layer keeps a code and never the amounts`),
  card(row(r.header.worker, 'signed today', things(r.payments.length, 'payment'))),
  id && r.header.domain ? [p('one more thing makes this stronger: show that this key belongs to your website. in your domain settings add a txt record'), card(row('name', DNS_NAME(r.header.domain)), row('value', dnsLine(id)))] : null],
!id ? [btn(`back to ${r.header.worker}`, () => { history.replaceState(null, '', '/'); i >= 0 ? choose(i) : home() })] : r.header.domain ? [btn('copy the value', copy('copy the value', dnsLine(id)))] : []))

// ---------- landlord, visa office, bank ----------
const broken = (a, b) => show('', false, [badge('bad'), h(a), p(b)])
const fake = () => show('for the reader', false, [badge('bad'), h("don't accept this"), p('it does not match anything a company signed'), card(point(false, "the signature doesn't match", 'checked on x layer'), point(false, 'amounts are hidden', "so you don't rely on a wrong number"))], [btn('copy a note to the sender', copy('copy a note to the sender', "hi, your pay proof didn't pass the check. please send a new link"))])
async function reader(hash) {
  show('for the reader', false, [h('checking…'), p('this takes a few seconds')])
  let q, f, root; try { q = await unpack(hash); f = q.file; root = rootOfShared(f) } catch { return fake() }
  const s = f.header.sample === true, shown = f.shown.map(x => x.payment)
  let ok, at, gone = false, site = false
  try {
    if (s) { ok = !!q.sig && await askPrecompile(q.sig.publicKey, q.sig.signature, message(SIGN, SAMPLE_CONTRACT, root, q.sig.spareId)) }
    else {
      if (!REGISTRY) throw 0
      const read = (functionName, args) => pub.readContract({ address: REGISTRY, abi, functionName, args })
      const [k, t] = await read('companyFor', [root]); ok = k !== ZERO; at = t
      if (!ok) gone = await read('checkedKey', [root]) !== ZERO
      else if (f.header.domain) site = await websiteConfirms(f.header.domain, k).catch(() => false)
    }
  } catch { return show('for the reader', s, [badge('warn'), h("we couldn't check yet"), p('the network did not answer, so this is not a yes or a no')], [btn('try again', () => reader(hash))]) }
  if (gone) return show('for the reader', s, [badge('bad'), h('this was taken back'), p(`${f.header.company} signed this record, then cancelled it`)])
  if (!ok) return fake()
  answer({ f, s, shown, at, site })
}
const answer = v => {
  const { f, s, shown, site } = v, c = f.header.company, left = f.count - shown.length, sure = s || site
  show('for the reader', s, [badge(sure ? 'good' : 'warn'), h(sure ? 'this pay is real' : 'the payments are real'),
    p(sure ? `${c} paid ${f.header.worker} ${total(shown)}` : `${f.header.worker} received ${total(shown)}. we could not confirm that the payer is ${c}, so ask them`),
    card(shown.map(x => row(day(x.date), sure ? `from ${c}` : null, cash(x.amount, x.token)))),
    note(left ? `${things(left, 'more payment')} and the wallet address are private` : 'the wallet address is private')], [btn('see how we checked', () => how(v))])
}
const how = v => {
  const { f, s, at, site } = v, c = f.header.company, d = f.header.domain
  show('for the reader', s, [h('how we checked'), p('the signature is public, so anyone can check it again'),
    card(point(true, 'the money arrived', s ? 'sample payments, no real money' : 'we found each payment on the blockchain'), point(true, 'the payer signed it', s ? 'signed with a sample key' : `the wallet that paid confirmed the list${at ? ' on ' + day(new Date(Number(at) * 1000).toISOString().slice(0, 10)) : ''}`),
      point(true, 'nothing was changed', 'the quantum-safe signature was checked on x layer'),
      s ? null : site ? point(true, `${d} confirmed it`, "check that this is the company's real website") : point(null, `we don't know if the payer is ${c}`, d ? `${d} has not confirmed this yet` : 'no company website was given')),
    p(`we check payments, wallets and websites, not company papers. to be extra sure, call ${c}`)], [btn('back to the answer', () => answer(v))])
}

// ---------- company, end of year ----------
const KINDS = { us: 'us contractor', abroad: 'not in the us', other: 'not a contractor' }
const year = go(() => show('for companies', false, [h('who needs a 1099 for 2026?'), p('paste the wallet your company pays from, we add up what each person got'),
  field('from', 'company wallet address', { placeholder: 'paste it here', onkeydown: e => { if (e.key === 'Enter') document.querySelector('.main').click() } }), note('we only read what is already public, nothing is saved')],
[btn('check 2026', busy('adding it up…', async () => {
  if (!val('from')) throw plain('paste the wallet address first')
  const r = await post('/api/year', { text: val('from') }), list = payees(r.payments)
  if (!list.length) throw plain(r.missing.length ? `no payments found, but we could not fully read ${r.missing.join(', ')}` : 'this wallet sent no usdc or usdt in 2026')
  people({ ...r, list, kind: {} })
})), quiet('back', () => home())]))
const gap = r => r.missing.join() === 'x layer' ? note('payments on x layer are not counted yet, add those yourself') : r.missing.length ? card(point(null, 'this list is not complete', `we could not fully read ${r.missing.join(', ')}, check those yourself`)) : null
const people = go((r, all = false) => {
  const big = r.list.filter(x => x.over), rest = r.list.filter(x => !x.over), seen = all ? r.list : big
  show('for companies', false, [h(big.length ? `${big.length === 1 ? '1 wallet' : `${big.length} wallets`} got ${LIMIT} or more` : `nobody got ${LIMIT} or more`), p(big.length ? 'tell us who they are' : `you paid ${things(r.list.length, 'wallet')} in 2026`), gap(r),
    ...seen.slice(0, 200).map(x => el('div', { class: 'card who' }, row(short(x.to), `${things(x.count, 'payment')}, last ${day(x.last)}`, cash(x.total, 'usd')),
      x.over && el('div', { class: 'pick', role: 'group', 'aria-label': `who is ${short(x.to)}` }, Object.entries(KINDS).map(([k, t]) => el('button', { type: 'button', 'aria-pressed': String(r.kind[x.to] === k), onclick: e => { oops(''); r.kind[x.to] = k; for (const b of e.currentTarget.parentNode.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)) } }, t)))))],
  [big.length ? btn('show what to file', () => { const left = big.filter(x => !r.kind[x.to]).length; left ? oops(`${left} left to choose`) : result(r) }) : btn('check another wallet', year), !all && rest.length ? quiet(`show ${things(rest.length, 'smaller one')}`, () => people(r, true)) : quiet('back', year)])
})
const result = go(r => {
  const s = summary(r.list, r.kind)
  const save = () => { const url = URL.createObjectURL(new Blob([sheet(r)], { type: 'text/csv' })); el('a', { href: url, download: '1099-check-2026.csv' }).click(); setTimeout(() => URL.revokeObjectURL(url), 5000) }
  show('for companies', false, [badge(r.missing.some(m => m !== 'x layer') ? 'warn' : 'good'), h(s.us.length ? `${s.us.length} may need a 1099-nec` : 'no 1099-nec from this wallet'), p(s.us.length ? 'send it to them and the irs by 1 february 2027' : 'based on what you told us'), gap(r),
    s.us.length ? card(s.us.map(x => row(short(x.to), 'ask for their w-9 if you do not have it', cash(x.total, 'usd')))) : null,
    s.abroad.length ? card(point(true, `${s.abroad.length} outside the us`, 'usually no 1099, keep a w-8ben from each')) : null,
    p('usdc and usdt are counted as one dollar each. most corporations are exempt. add up pay from your other wallets and banks too, and ask your tax person before you file')],
  [btn('save the list', save), quiet('change my answers', () => people(r))])
})

const plans = go(() => show('plans', false, [h('free while we grow'), p('everything here is free today. the paid plans open later'),
  card(row('one proof', 'pick your months, share a link, print it', 'free')),
  card(row('visa or rental pack', 'a full year from every company that paid you, in one file', '$19'), row('coming soon', null, 'one time')),
  card(row('company', 'sign for up to 25 people, with the 1099 check', '$199'), row('coming soon', null, 'per year')),
  note('a landlord, bank or visa office never pays to check a proof')], [btn('make a proof', () => { location.href = '/' }), el('a', { class: 'quiet', href: '/year' }, 'i run a company: 1099 check')]))

const route = () => { clearInterval(timer); const t = location.hash.slice(1), at = location.pathname.replace(/\/$/, ''); at === '/sign' ? company(t) : at === '/p' ? reader(t) : at === '/year' ? year() : at === '/plans' ? plans() : home(/^w=[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(t) ? t.slice(2) : '') }
addEventListener('hashchange', route); route()
