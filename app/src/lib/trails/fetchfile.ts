// Fetch one trail-data file from the server.
// The lists (XX-index.json) and squares (cells/*.json) are stored compressed as .json.gz;
// states.json is plain. A server may unpack .gz files on the way (Content-Encoding), so
// look at the bytes rather than trusting the name. Older data without .gz still works.

import { gunzipSync, gzipSync, strFromU8, strToU8 } from 'fflate'
import { TRAILS_BASE_URL } from '../config'

export interface TrailFile {
  text: string
  /** The same content gzip-compressed, the way the phone keeps it. */
  gz: Uint8Array
}

function isGzip(b: Uint8Array): boolean {
  return b.length > 2 && b[0] === 0x1f && b[1] === 0x8b
}

export async function fetchTrailFile(path: string, signal?: AbortSignal): Promise<TrailFile> {
  let res: Response | null = null
  if (path !== 'states.json') {
    res = await fetch(TRAILS_BASE_URL + path + '.gz', { signal })
    if (res.status === 404) res = null
  }
  if (!res) res = await fetch(TRAILS_BASE_URL + path, { signal })
  if (!res.ok) {
    throw new Error(res.status === 404 ? 'The trail data has not been published yet.' : `Server answered ${res.status} for ${path}.`)
  }
  const bytes = new Uint8Array(await res.arrayBuffer())
  if (isGzip(bytes)) return { text: strFromU8(gunzipSync(bytes)), gz: bytes }
  const text = strFromU8(bytes)
  return { text, get gz() { return gzipSync(strToU8(text), { level: 6 }) } }
}
