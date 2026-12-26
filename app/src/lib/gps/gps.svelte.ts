// Position, recording and waypoint averaging.
// Two position sources feed the same functions:
//  - the GPS SIMULATOR, which replays a saved track as if you were walking it (website and apps);
//  - the phone's own GPS (phone apps only). The website never asks for your location.

import { settings } from '../settings.svelte'
import { platform } from '../platform'
import { registerPlugin } from '@capacitor/core'
import { averageReadings, distance, headingFromRecent, type AverageResult, type Reading } from '../geo/geo'
import { blankWaypoint, blankTrack, saveTrack } from '../data/store.svelte'
import type { TrackPoint, Waypoint } from '../data/types'

export interface Fix {
  lat: number
  lon: number
  ele: number | null
  accuracy: number // metres
  time: number
}

export const gps = $state({
  source: 'none' as 'none' | 'simulator' | 'device',
  /** Phone GPS: waiting for the first fix, or a problem to show. */
  deviceStatus: '' as string,
  /** iPhone: where readings come from, for finding GPS problems (shown under the GPS line). */
  deviceDebug: '' as string,
  fix: null as Fix | null,
  /** Current time on the GPS clock (simulated time while simulating). */
  now: Date.now(),
  simTrackName: '',
  simDone: false,
})

// ---------------------------------------------------------------- simulator

let simPath: TrackPoint[] = []
let simTimes: number[] = [] // seconds from start for each point
let simElapsed = 0 // simulated seconds since start
let simStart = 0 // simulated epoch ms at start
let simTimer: ReturnType<typeof setInterval> | undefined
let lastPoll = -Infinity
let driftLat = 0
let driftLon = 0

const WALK_SPEED = 1.3 // m/s, used when the replayed track has no times

function gauss() {
  let u = 0
  let v = 0
  while (!u) u = Math.random()
  while (!v) v = Math.random()
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
}

/** The true simulated position at simElapsed seconds, before GPS error is added. */
function truePosition(t: number): { lat: number; lon: number; ele: number | null } {
  const last = simPath.length - 1
  if (t >= simTimes[last]) return simPath[last]
  let i = 1
  while (i < last && simTimes[i] < t) i++
  const t0 = simTimes[i - 1]
  const t1 = simTimes[i]
  const f = t1 > t0 ? (t - t0) / (t1 - t0) : 0
  const a = simPath[i - 1]
  const b = simPath[i]
  return {
    lat: a.lat + (b.lat - a.lat) * f,
    lon: a.lon + (b.lon - a.lon) * f,
    ele: a.ele != null && b.ele != null ? a.ele + (b.ele - a.ele) * f : a.ele ?? b.ele,
  }
}

/** One noisy reading, like a real phone GPS: error between about 3 and 15 m that drifts slowly. */
function sample(): Fix | null {
  if (gps.source !== 'simulator' || !simPath.length) return null
  const p = truePosition(simElapsed)
  const accuracy = Math.round((4 + Math.abs(gauss()) * 4) * 10) / 10
  // Slow random walk (correlated error) plus a little fresh jitter.
  driftLat = driftLat * 0.95 + gauss() * 0.6
  driftLon = driftLon * 0.95 + gauss() * 0.6
  const eM = driftLat + gauss() * accuracy * 0.3
  const nM = driftLon + gauss() * accuracy * 0.3
  return {
    lat: p.lat + nM / 111320,
    lon: p.lon + eM / (111320 * Math.cos((p.lat * Math.PI) / 180)),
    ele: p.ele != null ? p.ele + gauss() * 3 : null,
    accuracy,
    time: simStart + simElapsed * 1000,
  }
}

const TICK_MS = 250

export function startSimulator(points: TrackPoint[], name: string): void {
  stopSimulator()
  void stopDeviceGps()
  if (points.length < 2) return
  simPath = points
  const haveTimes = points.every((p) => p.time != null) && points[points.length - 1].time! > points[0].time!
  simTimes = [0]
  for (let i = 1; i < points.length; i++) {
    const dt = haveTimes
      ? (points[i].time! - points[0].time!) / 1000
      : simTimes[i - 1] + distance(points[i - 1].lat, points[i - 1].lon, points[i].lat, points[i].lon) / WALK_SPEED
    simTimes.push(Math.max(dt, simTimes[i - 1]))
  }
  simElapsed = 0
  simStart = Date.now()
  lastPoll = -Infinity
  driftLat = driftLon = 0
  gps.source = 'simulator'
  gps.simTrackName = name
  gps.simDone = false
  tick()
  simTimer = setInterval(tick, TICK_MS)
}

export function stopSimulator(): void {
  clearInterval(simTimer)
  simTimer = undefined
  if (gps.source !== 'simulator') return
  if (recorder.active) stopRecording()
  cancelAveraging()
  gps.source = 'none'
  gps.fix = null
}

function tick(): void {
  simElapsed += (TICK_MS / 1000) * Math.max(1, settings.simSpeed)
  gps.now = simStart + simElapsed * 1000
  if (simElapsed >= simTimes[simTimes.length - 1]) gps.simDone = true
  // Polling interval: 0 = GPS off. Otherwise take a reading every N seconds (sim time).
  const poll = settings.pollSeconds
  if (poll > 0 && simElapsed - lastPoll >= poll) {
    lastPoll = simElapsed
    const f = sample()
    if (f) onFix(f)
  }
  if (poll === 0) gps.fix = null
  averagingTick()
}

// ---------------------------------------------------------------- recording

export const recorder = $state({
  active: false,
  startedAt: 0,
  startCaption: '',
  points: [] as TrackPoint[],
  distance: 0, // metres, point to point
})

function onFix(f: Fix): void {
  gps.fix = f
  if (!recorder.active) return
  const prev = recorder.points[recorder.points.length - 1]
  recorder.points.push({ lat: f.lat, lon: f.lon, ele: f.ele, time: f.time, accuracy: f.accuracy })
  if (prev) recorder.distance += distance(prev.lat, prev.lon, f.lat, f.lon)
  keepRecordingSoon()
}

// The track being recorded is also kept in the device's storage, so that if Android or iOS
// closes the app in the background (it may, to free memory), the track carries on when it opens again.
const REC_KEY = 'lha.recording.v1'
let keepTimer: ReturnType<typeof setTimeout> | undefined
function keepRecordingSoon(): void {
  if (!keepTimer) keepTimer = setTimeout(keepRecording, 10_000)
}
function keepRecording(): void {
  clearTimeout(keepTimer)
  keepTimer = undefined
  try {
    if (!recorder.active) {
      localStorage.removeItem(REC_KEY)
      return
    }
    // Compact: [lat, lon, ele, time, accuracy] per point.
    const pts = recorder.points.map((p) => [+p.lat.toFixed(7), +p.lon.toFixed(7), p.ele == null ? null : +p.ele.toFixed(1), p.time ?? null, p.accuracy == null ? null : Math.round(p.accuracy)])
    localStorage.setItem(REC_KEY, JSON.stringify({ startedAt: recorder.startedAt, startCaption: recorder.startCaption, distance: recorder.distance, pts }))
  } catch {
    // Storage full or blocked: the track is still in memory.
  }
}
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && recorder.active) keepRecording()
  })
}

/** At start-up: carry on with a track that was being recorded when the app was closed. True if one was found. */
export function resumeRecording(): boolean {
  try {
    const raw = localStorage.getItem(REC_KEY)
    if (!raw) return false
    const r = JSON.parse(raw)
    recorder.points = (r.pts as [number, number, number | null, number | null, number | null][]).map(([lat, lon, ele, time, accuracy]) => ({ lat, lon, ele, time, accuracy }))
    recorder.startedAt = r.startedAt
    recorder.startCaption = r.startCaption ?? ''
    recorder.distance = r.distance ?? 0
    recorder.active = true
    return true
  } catch {
    return false
  }
}

export function startRecording(caption: string): void {
  recorder.active = true
  recorder.startedAt = gps.now
  recorder.startCaption = caption
  recorder.points = gps.fix ? [{ ...gps.fix }] : []
  recorder.distance = 0
  keepRecording()
}

/** Average speed over the last 2 minutes, in metres per second. */
export function currentSpeed(): number | null {
  const pts = recorder.points
  if (pts.length < 2) return null
  const end = pts[pts.length - 1]
  let i = pts.length - 1
  while (i > 0 && end.time! - pts[i - 1].time! <= 120_000) i--
  const window = pts.slice(i)
  if (window.length < 2) return null
  let d = 0
  for (let k = 1; k < window.length; k++) d += distance(window[k - 1].lat, window[k - 1].lon, window[k].lat, window[k].lon)
  const dt = (end.time! - window[0].time!) / 1000
  return dt > 0 ? d / dt : null
}

export function travelHeading(): number | null {
  return headingFromRecent(recorder.active ? recorder.points : [])
}

/** Stop and save. Returns the saved track id. */
/** Throw away the track being recorded, without saving it. */
export function abandonRecording(): void {
  recorder.active = false
  recorder.points = []
  recorder.distance = 0
  keepRecording()
}

export async function stopRecording(endCaption = '', startCaption?: string, name = ''): Promise<string | null> {
  if (!recorder.active) return null
  keepRecording() // stored once more until the save below is done
  recorder.active = false
  const points = $state.snapshot(recorder.points) as TrackPoint[]
  if (points.length < 2) {
    recorder.points = []
    keepRecording()
    return null
  }
  const t = await saveTrack(
    blankTrack({
      name,
      startCaption: startCaption ?? recorder.startCaption,
      endCaption,
      startedAt: recorder.startedAt,
      endedAt: gps.now,
      color: 'red',
    }),
    points,
  )
  recorder.points = []
  keepRecording() // saved as a track: forget the stored copy
  return t.id
}

// ---------------------------------------------------------------- waypoint averaging

export const AVERAGE_INTERVAL = 15 // seconds between readings, as David specified

export const averaging = $state({
  active: false,
  target: 24,
  readings: [] as Reading[],
  /** Result, ready to become a waypoint. */
  result: null as AverageResult | null,
})
let nextReadingAt = 0

export function startAveraging(count: number): void {
  averaging.active = true
  averaging.target = Math.max(2, Math.round(count))
  averaging.readings = []
  averaging.result = null
  nextReadingAt = clock()
}

export function cancelAveraging(): void {
  averaging.active = false
  averaging.readings = []
}

function averagingTick(): void {
  if (!averaging.active || clock() < nextReadingAt) return
  const f = latest()
  if (!f) return
  nextReadingAt = clock() + AVERAGE_INTERVAL
  averaging.readings.push({ lat: f.lat, lon: f.lon, ele: f.ele, accuracy: f.accuracy })
  if (averaging.readings.length >= averaging.target) {
    averaging.result = averageReadings($state.snapshot(averaging.readings) as Reading[])
    averaging.active = false
  }
}

/** Turn the finished average into a draft waypoint for the editor. */
export function averagedWaypoint(): Waypoint | null {
  const r = averaging.result
  if (!r) return null
  return blankWaypoint(r.lat, r.lon, {
    ele: r.ele,
    eleSource: r.ele != null ? 'gps' : 'none',
    accuracy: Math.round(r.accuracy * 10) / 10,
    readings: r.count,
    time: gps.now,
  })
}

/** A single reading as a draft waypoint ("mark here"). */
export function hereWaypoint(): Waypoint | null {
  const f = gps.fix
  if (!f) return null
  return blankWaypoint(f.lat, f.lon, { ele: f.ele, eleSource: 'gps', accuracy: f.accuracy, readings: 1, time: f.time })
}

// ---------------------------------------------------------------- the phone's GPS

/** Seconds on the GPS clock: simulated time while simulating, real time otherwise. */
function clock(): number {
  return gps.source === 'simulator' ? simElapsed : Date.now() / 1000
}

/** A fresh reading from whichever source is on. */
function latest(): Fix | null {
  if (gps.source === 'simulator') return sample()
  if (gps.source === 'device' && deviceFix && Date.now() - deviceFix.time < 60_000) return { ...deviceFix }
  return null
}

let deviceFix: Fix | null = null
let watcherId: string | null = null
const counts = { plugin: 0, web: 0, pluginErr: '', webErr: '' }
let lastPluginFix = 0
let webWatch: number | null = null

function showDebug(): void {
  if (platform !== 'ios') return
  if (counts.plugin > 0) {
    gps.deviceDebug = '' // all well: nothing to show
    return
  }
  gps.deviceDebug =
    `plugin ${watcherId ? 'on' : 'off'}: ${counts.plugin} readings${counts.pluginErr ? ` (${counts.pluginErr})` : ''}` +
    ` · web: ${webWatch == null ? 'off' : counts.web + ' readings'}${counts.webErr ? ` (${counts.webErr})` : ''}`
}

function takeFix(f: Fix): void {
  gps.deviceStatus = ''
  deviceFix = f
  gps.fix = { ...f } // the map shows every reading
  showDebug()
}

/**
 * iPhone backup: the web view's own location reading. Works while the app is open; used
 * when the background plugin delivers nothing (its readings win whenever they come).
 */
function startWebGps(): void {
  if (platform !== 'ios' || webWatch != null || !('geolocation' in navigator)) return
  webWatch = navigator.geolocation.watchPosition(
    (p) => {
      counts.web++
      if (Date.now() - lastPluginFix < 10_000) return showDebug()
      takeFix({
        lat: p.coords.latitude,
        lon: p.coords.longitude,
        ele: p.coords.altitude ?? null,
        accuracy: Math.round(p.coords.accuracy * 10) / 10,
        time: p.timestamp || Date.now(),
      })
    },
    (e) => {
      counts.webErr = e.message || `error ${e.code}`
      showDebug()
    },
    { enableHighAccuracy: true, maximumAge: 0 },
  )
  showDebug()
}

function stopWebGps(): void {
  if (webWatch != null) navigator.geolocation.clearWatch(webWatch)
  webWatch = null
}
let deviceTimer: ReturnType<typeof setInterval> | undefined
let lastDevicePoll = 0

interface BgLocation {
  latitude: number
  longitude: number
  accuracy: number
  altitude: number | null
  time: number | null
}
interface BgPlugin {
  addWatcher(
    o: { backgroundMessage?: string; backgroundTitle?: string; requestPermissions?: boolean; stale?: boolean; distanceFilter?: number },
    cb: (loc?: BgLocation, err?: { code?: string; message?: string }) => void,
  ): Promise<string>
  removeWatcher(o: { id: string }): Promise<void>
  openSettings(): Promise<void>
}

// Registered once, and handed out directly. Never return the plugin from an async function:
// Capacitor's plugin object answers to every name, including "then", so `await` would treat it
// as a promise, call a native "then" method that doesn't exist, and wait forever. That is
// exactly what kept the phone GPS from ever starting (found on the iPhone, December 2026).
let bgPlugin: BgPlugin | null = null
function plugin(): BgPlugin {
  bgPlugin ??= registerPlugin<BgPlugin>('BackgroundGeolocation')
  return bgPlugin
}

/**
 * Turn on the phone's GPS. Android shows a notification while it is on, so it keeps
 * working with the screen off. Readings go to the map at once; a track point is
 * recorded every settings.pollSeconds.
 */
export async function startDeviceGps(): Promise<void> {
  stopSimulator()
  if (watcherId) return
  gps.source = 'device'
  gps.deviceStatus = 'Waiting for the first GPS reading…'
  counts.plugin = counts.web = 0
  counts.pluginErr = counts.webErr = ''
  startWebGps()
  const bg = plugin()
  try {
    watcherId = await addDeviceWatcher(bg)
    showDebug()
  } catch (e) {
    gps.deviceStatus = `GPS could not start: ${e instanceof Error ? e.message : String(e)}`
    return
  }
  lastDevicePoll = 0
  deviceTimer = setInterval(deviceTick, 1000)
  // No reading at all after a minute: say so plainly (tablets without GPS never get one).
  clearTimeout(noFixTimer)
  noFixTimer = setTimeout(() => {
    if (gps.source === 'device' && !deviceFix && gps.deviceStatus.startsWith('Waiting')) {
      gps.deviceStatus = 'Still no GPS reading. Go outside with a clear view of the sky. If this device has no GPS (many tablets don\'t), it will never get one.'
    }
  }, 60_000)
  // Some phones never deliver a reading from the first start right after the permission
  // question. If nothing has arrived after 15 seconds, start the GPS once more.
  clearTimeout(retryTimer)
  retryTimer = setTimeout(async () => {
    if (gps.source !== 'device' || deviceFix || !watcherId) return
    const old = watcherId
    try {
      await bg.removeWatcher({ id: old })
      if (watcherId === old) watcherId = await addDeviceWatcher(bg)
    } catch { /* keep waiting on the first one */ }
  }, 15_000)
}

let retryTimer: ReturnType<typeof setTimeout> | undefined
let noFixTimer: ReturnType<typeof setTimeout> | undefined

function addDeviceWatcher(bg: BgPlugin): Promise<string> {
  return bg.addWatcher(
    {
      backgroundTitle: "Lola's Hiking App is using GPS",
      backgroundMessage: 'Turn GPS off in the app to stop.',
      requestPermissions: true,
      stale: false,
      distanceFilter: 0,
    },
    (loc, err) => {
      if (err) {
        counts.pluginErr = err.code ?? err.message ?? 'error'
        showDebug()
        gps.deviceStatus =
          err.code === 'NOT_AUTHORIZED'
            ? 'The app does not have permission to use your location. Allow it in the phone settings.'
            : `GPS problem: ${err.message ?? err.code}`
        return
      }
      if (!loc) return
      counts.plugin++
      lastPluginFix = Date.now()
      if (webWatch != null) stopWebGps() // the plugin works: the backup isn't needed
      takeFix({
        lat: loc.latitude,
        lon: loc.longitude,
        ele: loc.altitude ?? null,
        accuracy: Math.round(loc.accuracy * 10) / 10,
        time: loc.time ?? Date.now(),
      })
    },
  )
}

function deviceTick(): void {
  gps.now = Date.now()
  const poll = settings.pollSeconds
  if (recorder.active && poll > 0 && deviceFix && gps.now - lastDevicePoll >= poll * 1000) {
    lastDevicePoll = gps.now
    const f = latest()
    if (f) onFix(f)
  }
  averagingTick()
}

export async function stopDeviceGps(): Promise<void> {
  if (gps.source !== 'device' && !watcherId) return
  clearInterval(deviceTimer)
  clearTimeout(retryTimer)
  clearTimeout(noFixTimer)
  stopWebGps()
  gps.deviceDebug = ''
  deviceTimer = undefined
  if (recorder.active) await stopRecording()
  cancelAveraging()
  const id = watcherId
  watcherId = null
  deviceFix = null
  if (id) await plugin().removeWatcher({ id })
  if (gps.source === 'device') {
    gps.source = 'none'
    gps.fix = null
  }
  gps.deviceStatus = ''
}

export async function openLocationSettings(): Promise<void> {
  await plugin().openSettings()
}
