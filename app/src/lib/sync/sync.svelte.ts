// Account and sync with the server at settings.syncUrl (milestone 4).
// The app talks to the server ONLY when you tap a button on the Sync tab:
// sign up, sign in, sync now, sign out, or delete account. Never on its own.

import { settings } from '../settings.svelte'
import { applyRemote, changedSince, data, getTrackPoints, getTrackRow, putRemotePoints, trackIdsWithPoints, type SyncKind } from '../data/store.svelte'
import type { TrackPoint } from '../data/types'

const KEY = 'lha.sync.v1'

interface Saved {
  email: string
  token: string
  /** Server change number we are up to. */
  since: number
  /** Local changes up to this time (ms) have been sent. */
  sentUpTo: number
  /** For each track, the pointsAt value whose points the server has. */
  pointsSent: Record<string, number>
  /** Tracks whose points are still to be fetched (with their pointsAt): kept until they arrive. */
  wanted?: Record<string, number>
  lastSync: number | null
  server: string
}

function load(): Saved | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    return s && s.token ? s : null
  } catch {
    return null
  }
}

export const account = $state({
  saved: load() as Saved | null,
  busy: '' as string,
})

function persist() {
  if (account.saved) localStorage.setItem(KEY, JSON.stringify($state.snapshot(account.saved)))
  else localStorage.removeItem(KEY)
}

export class ServerError extends Error {
  constructor(
    message: string,
    public status = 0,
    public unverified = false,
  ) {
    super(message)
  }
}

function url(action: string, extra = ''): string {
  const base = account.saved?.server ?? settings.syncUrl
  return `${base.endsWith('/') ? base : base + '/'}?a=${action}${extra}`
}

async function call<T>(action: string, body?: unknown, extra = '', raw?: BodyInit): Promise<T> {
  const headers: Record<string, string> = {}
  if (account.saved) headers.Authorization = `Bearer ${account.saved.token}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (raw) headers['Content-Type'] = 'application/octet-stream'
  let res: Response
  try {
    res = await fetch(url(action, extra), {
      method: body !== undefined || raw ? 'POST' : 'GET',
      headers,
      body: raw ?? (body !== undefined ? JSON.stringify(body) : undefined),
      signal: AbortSignal.timeout(120_000),
    })
  } catch {
    throw new ServerError('Could not reach the sync server. Check your internet connection.')
  }
  const isJson = res.headers.get('Content-Type')?.includes('json')
  const out = isJson ? await res.json() : null
  if (!res.ok) {
    if (res.status === 401 && account.saved && action !== 'delete') signOutHere()
    throw new ServerError(out?.error ?? `The server answered ${res.status}.`, res.status, !!out?.unverified)
  }
  return out as T
}

async function withBusy<T>(label: string, fn: () => Promise<T>): Promise<T> {
  account.busy = label
  try {
    return await fn()
  } finally {
    account.busy = ''
  }
}

/** Give the screen a moment to show the new status before a long step. */
const paint = () => new Promise((r) => setTimeout(r, 30))

// ---------- account ----------

export function register(email: string, password: string) {
  return withBusy('Signing up…', () => call<{ message: string }>('register', { email, password }))
}

export function resendEmail(email: string) {
  return withBusy('Sending…', () => call<{ message: string }>('resend', { email }))
}

export function forgotPassword(email: string) {
  return withBusy('Sending…', () => call<{ message: string }>('forgot', { email }))
}

export async function signIn(email: string, password: string): Promise<void> {
  await withBusy('Signing in…', async () => {
    const r = await call<{ token: string; email: string }>('login', { email, password })
    account.saved = { email: r.email, token: r.token, since: 0, sentUpTo: 0, pointsSent: {}, lastSync: null, server: settings.syncUrl }
    persist()
  })
}

/** Forget the sign-in on this device. Your waypoints and tracks stay here. */
function signOutHere() {
  account.saved = null
  persist()
}

export async function signOut(): Promise<void> {
  await withBusy('Signing out…', async () => {
    try {
      await call('logout', {})
    } catch {
      // No signal: forget the sign-in here anyway; it expires on the server in time.
    }
    signOutHere()
  })
}

/** After this device's data is wiped: the next sync downloads everything again. */
export function resetSyncPosition(): void {
  if (!account.saved) return
  account.saved.since = 0
  account.saved.sentUpTo = 0
  account.saved.pointsSent = {}
  account.saved.wanted = {}
  persist()
}

export async function deleteAccount(password: string): Promise<string> {
  return withBusy('Deleting…', async () => {
    const r = await call<{ message: string }>('delete', { password })
    signOutHere()
    return r.message
  })
}

export function accountInfo() {
  return call<{ email: string; counts: Record<string, number>; pointBytes: number }>('account')
}

// ---------- points travel gzip-compressed ----------

async function gzip(text: string): Promise<Blob> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))
  return new Response(stream).blob()
}

async function gunzip(buf: ArrayBuffer): Promise<string> {
  const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Response(stream).text()
}

// ---------- sync ----------

export interface SyncResult {
  sent: number
  received: number
  tracksUp: number
  tracksDown: number
  problems: string[]
}

export async function syncNow(): Promise<SyncResult> {
  return withBusy('Syncing…', async () => {
    const s = account.saved
    if (!s) throw new ServerError('Please sign in first.')
    const result: SyncResult = { sent: 0, received: 0, tracksUp: 0, tracksDown: 0, problems: [] }

    // 1. Send what changed here, and take what changed elsewhere (in batches).
    const local = await changedSince(s.sentUpTo)
    // Only times from this device move this mark, so another device's clock can't hide a change.
    let newest = s.sentUpTo
    let i = 0
    let more = true
    while (i < local.length || more) {
      const batch = local.slice(i, i + 2000)
      i += batch.length
      account.busy = `Syncing… ${Math.min(i, local.length)} of ${local.length} changes sent`
      const r = await call<{
        changes: { kind: SyncKind; data: never }[]
        points: { id: string; updatedAt: number }[]
        seq: number
        more: boolean
      }>('sync', {
        since: account.saved!.since,
        changes: batch.map(({ kind, row }) => ({ kind, id: row.id, updatedAt: row.updatedAt, deletedAt: row.deletedAt, data: row })),
      })
      for (const { row } of batch) newest = Math.max(newest, row.updatedAt)
      result.sent += batch.length
      result.received += await applyRemote(r.changes)
      // Note what is still to be fetched before moving the sync mark on, so that a download
      // that fails or is cut off is tried again next time.
      const wanted = (account.saved!.wanted ??= {})
      for (const p of r.points) wanted[p.id] = Math.max(wanted[p.id] ?? 0, p.updatedAt)
      account.saved!.since = r.seq
      more = r.more
      persist()
      if (!batch.length && !more) break
    }
    account.saved!.sentUpTo = newest
    persist()

    // 2. Send the points of tracks whose points changed here.
    const sent = account.saved!.pointsSent
    for (const t of data.tracks) {
      const at = t.pointsAt ?? t.createdAt
      if ((sent[t.id] ?? 0) >= at) continue
      const pts = await getTrackPoints(t.id)
      if (!pts.length) continue
      account.busy = `Uploading "${t.name}" (${pts.length.toLocaleString()} points)…`
      await paint()
      try {
        await call('putpoints', undefined, `&id=${t.id}&updated=${at}`, await gzip(JSON.stringify(pts)))
        sent[t.id] = at
        result.tracksUp++
        persist()
      } catch (e) {
        result.problems.push(`"${t.name}": ${(e as Error).message}`)
      }
    }

    // 3. Fetch the points of tracks whose points changed elsewhere, and of any track that
    // has none here although it should (lost by an earlier, interrupted sync).
    const wanted = (account.saved!.wanted ??= {})
    const have = await trackIdsWithPoints()
    for (const t of data.tracks) if (t.stats.pointCount > 0 && !have.has(t.id)) wanted[t.id] ??= t.pointsAt ?? t.createdAt
    persist()
    for (const [id, at] of Object.entries(wanted)) {
      const t = await getTrackRow(id)
      if (!t || t.deletedAt != null || (have.has(id) && (t.pointsAt ?? 0) >= at)) {
        delete wanted[id]
        persist()
        continue
      }
      account.busy = `Downloading "${t.name}"…`
      await paint()
      try {
        const res = await fetch(url('getpoints', `&id=${id}`), {
          headers: { Authorization: `Bearer ${account.saved!.token}` },
          signal: AbortSignal.timeout(300_000),
        })
        if (res.status === 404) continue // the other device has not sent them yet
        if (!res.ok) throw new Error(`The server answered ${res.status}.`)
        const pts = JSON.parse(await gunzip(await res.arrayBuffer())) as TrackPoint[]
        await putRemotePoints(id, pts, at)
        sent[id] = at
        delete wanted[id]
        result.tracksDown++
        persist()
      } catch (e) {
        result.problems.push(`"${t.name}": ${(e as Error).message}`)
      }
    }

    account.saved!.lastSync = Date.now()
    persist()
    return result
  })
}
