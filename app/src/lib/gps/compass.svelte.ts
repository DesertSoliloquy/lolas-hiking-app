// The phone's compass. Phone apps only; the website never asks for sensors.
//
// Android gives a MAGNETIC heading; we add the magnetic declination from the World Magnetic Model
// (WMM2025, computed on the phone, no internet) to get TRUE north, which is what the map uses.
// The iPhone gives a true heading already.

import { CapgoCompass } from '@capgo/capacitor-compass'
import type { PluginListenerHandle } from '@capacitor/core'
import { magvar } from 'magvar'
import { isNative, platform, TEST_MODE } from '../platform'

export const compass = $state({
  on: false,
  /** The map turns so that the way the device points is at the top. */
  turnMap: false,
  /** Heading from the sensor, degrees: magnetic on Android, true on iPhone. */
  raw: null as number | null,
  /** 0 unreliable, 1 low, 2 medium, 3 high, -1 unknown (Android only). */
  accuracy: -1,
  /** The sensor says it needs calibrating. Stays set for a while, so the warning does not flicker. */
  unsure: false,
  error: '',
})

/** Whether the compass button is offered. */
export const compassAvailable = isNative || TEST_MODE

/** Magnetic declination in degrees at a place (east positive). Valid 2025 to 2030. */
export function declination(lat: number, lon: number, when = new Date()): number {
  return magvar(lat, lon, 0, when)
}

/** True heading (0 = true north) for a place, or null when there is no reading. */
export function trueHeading(lat: number | null, lon: number | null): number | null {
  if (compass.raw == null) return null
  if (platform === 'ios' || lat == null || lon == null) return compass.raw
  return norm(compass.raw + declination(lat, lon))
}

/** Magnetic heading, for people using a paper map and a hand compass. */
export function magneticHeading(lat: number | null, lon: number | null): number | null {
  if (compass.raw == null) return null
  if (platform !== 'ios' || lat == null || lon == null) return compass.raw
  return norm(compass.raw - declination(lat, lon))
}

export function norm(d: number): number {
  return ((d % 360) + 360) % 360
}

/**
 * A hand-held compass jumps about, above all on Android. Move only part of the way to each new
 * reading (the short way round), but follow a real turn (30 degrees or more) at once.
 */
export function smoothHeading(before: number | null, reading: number): number {
  if (before == null) return norm(reading)
  const diff = ((((reading - before) % 360) + 540) % 360) - 180
  return norm(before + (Math.abs(diff) >= 30 ? diff : diff * 0.2))
}

let calmTimer: ReturnType<typeof setTimeout> | undefined
function takeAccuracy(accuracy: number): void {
  compass.accuracy = accuracy
  if (accuracy >= 0 && accuracy < 2) { // below MEDIUM: more than 10 degrees of error
    clearTimeout(calmTimer)
    calmTimer = undefined
    compass.unsure = true
  } else if (compass.unsure && !calmTimer) {
    calmTimer = setTimeout(() => { compass.unsure = false; calmTimer = undefined }, 8000)
  }
}

/**
 * The iPhone reports the way the TOP OF THE PHONE points, even when the screen is sideways, so add
 * how far the screen is turned (window.orientation: 90, -90 or 180). Android has already done this.
 */
export function screenHeading(heading: number, turned: number): number {
  return norm(heading + turned)
}

function screenTurn(): number {
  return (window as { orientation?: number }).orientation ?? screen.orientation?.angle ?? 0
}

/** The Compass button: off, then the compass box, then the box and a turning map, then off. */
export function cycleCompass(): void {
  if (!compass.on) void startCompass()
  else if (!compass.turnMap && !compass.error) compass.turnMap = true
  else {
    compass.turnMap = false
    void stopCompass()
  }
}

let handles: PluginListenerHandle[] = []
let noReading: ReturnType<typeof setTimeout> | undefined

export async function startCompass(): Promise<void> {
  if (compass.on) return
  compass.on = true
  compass.error = ''
  compass.raw = null
  if (!isNative) return // browser tests feed readings through window.__lhaHeading
  try {
    handles.push(await CapgoCompass.addListener('headingChange', (e) => {
      compass.raw = smoothHeading(compass.raw, platform === 'ios' ? screenHeading(e.value, screenTurn()) : e.value)
    }))
    if (platform === 'android') {
      handles.push(await CapgoCompass.addListener('accuracyChange', (e) => takeAccuracy(e.accuracy)))
      await CapgoCompass.watchAccuracy()
    }
    await CapgoCompass.startListening({ minInterval: 200, minHeadingChange: 1 })
    clearTimeout(noReading)
    noReading = setTimeout(() => {
      if (compass.on && compass.raw == null) compass.error = 'No compass reading. This device may not have a compass sensor.'
    }, 4000)
  } catch (e) {
    compass.error = 'The compass could not start: ' + (e instanceof Error ? e.message : String(e))
  }
}

export async function stopCompass(): Promise<void> {
  if (!compass.on) return
  compass.on = false
  compass.raw = null
  compass.accuracy = -1
  compass.unsure = false
  clearTimeout(calmTimer)
  calmTimer = undefined
  clearTimeout(noReading)
  if (!isNative) return
  try {
    await CapgoCompass.stopListening()
    if (platform === 'android') await CapgoCompass.unwatchAccuracy()
  } catch { /* already stopped */ }
  for (const h of handles) await h.remove()
  handles = []
}

// Save battery: stop the sensor while the app is in the background, start it again on return.
if (typeof document !== 'undefined') {
  let paused = false
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && compass.on) { paused = true; void stopCompass() }
    else if (!document.hidden && paused) { paused = false; void startCompass() }
  })
}

if (TEST_MODE && typeof window !== 'undefined') {
  ;(window as unknown as { __lhaHeading: (d: number | null, acc?: number) => void }).__lhaHeading = (d, acc = 3) => {
    compass.raw = d == null ? null : norm(d)
    takeAccuracy(acc)
  }
}
