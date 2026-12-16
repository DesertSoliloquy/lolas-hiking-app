// Position, recording and waypoint averaging.
// On the website the only position source is the GPS SIMULATOR, which replays a saved
// track as if you were walking it. The website never asks the browser for your location.
// The phone apps (milestones 5 and 6) plug real GPS into the same functions.

import { settings } from '../settings.svelte'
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
  source: 'none' as 'none' | 'simulator',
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
}

export function startRecording(caption: string): void {
  recorder.active = true
  recorder.startedAt = gps.now
  recorder.startCaption = caption
  recorder.points = gps.fix ? [{ ...gps.fix }] : []
  recorder.distance = 0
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
}

export async function stopRecording(endCaption = '', startCaption?: string, name = ''): Promise<string | null> {
  if (!recorder.active) return null
  recorder.active = false
  const points = $state.snapshot(recorder.points) as TrackPoint[]
  if (points.length < 2) {
    recorder.points = []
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
  nextReadingAt = simElapsed
}

export function cancelAveraging(): void {
  averaging.active = false
  averaging.readings = []
}

function averagingTick(): void {
  if (!averaging.active || simElapsed < nextReadingAt) return
  const f = sample()
  if (!f) return
  nextReadingAt = simElapsed + AVERAGE_INTERVAL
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
