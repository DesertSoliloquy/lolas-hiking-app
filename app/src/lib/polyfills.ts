// Small stand-ins for newer browser features, for older web views (e.g. Amazon Fire tablets,
// or Android phones whose system web view has not been updated). Each one is only added
// when the browser does not have it already.

/* eslint-disable @typescript-eslint/no-explicit-any */
const AS = AbortSignal as any
if (typeof AS.timeout !== 'function') {
  AS.timeout = (ms: number) => {
    const ac = new AbortController()
    setTimeout(() => ac.abort(new DOMException('The operation timed out.', 'TimeoutError')), ms)
    return ac.signal
  }
}

function at(this: any, i: number) {
  const n = Math.trunc(i) || 0
  const k = n < 0 ? this.length + n : n
  return k < 0 || k >= this.length ? undefined : this[k]
}
for (const proto of [Array.prototype, String.prototype] as any[]) {
  if (!proto.at) Object.defineProperty(proto, 'at', { value: at, writable: true, configurable: true })
}

if (typeof (globalThis as any).structuredClone !== 'function') {
  // Enough for this app: it only copies plain records (no dates, maps or files).
  ;(globalThis as any).structuredClone = (v: unknown) => (v === undefined ? v : JSON.parse(JSON.stringify(v)))
}

if (globalThis.crypto && typeof (crypto as any).randomUUID !== 'function') {
  ;(crypto as any).randomUUID = () => {
    const b = crypto.getRandomValues(new Uint8Array(16))
    b[6] = (b[6] & 0x0f) | 0x40
    b[8] = (b[8] & 0x3f) | 0x80
    const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
  }
}

export {}
