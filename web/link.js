// packs data into the part of a link after #, which browsers never send to a server.
const pipe = async (bytes, stream, max = Infinity) => {
  const out = [], r = new Blob([bytes]).stream().pipeThrough(stream).getReader(); let n = 0
  for (;;) { const { done, value } = await r.read(); if (done) break; n += value.length; if (n > max) throw new Error('too big'); out.push(value) }
  return new Uint8Array(await new Blob(out).arrayBuffer())
}
export async function pack(o) {
  const b = await pipe(new TextEncoder().encode(JSON.stringify(o)), new CompressionStream('deflate-raw')); let s = ''
  for (const x of b) s += String.fromCharCode(x)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
export async function unpack(t) {
  if (!t || t.length > 60_000) throw new Error('bad link')
  const b = Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
  return JSON.parse(new TextDecoder().decode(await pipe(b, new DecompressionStream('deflate-raw'), 300_000)))
}
