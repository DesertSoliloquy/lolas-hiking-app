// Turning numbers into words for the screen, in the user's chosen units.

import type { Units } from '../settings.svelte'

export function fmtDistance(metres: number, units: Units): string {
  if (units === 'imperial') {
    const miles = metres / 1609.344
    if (miles < 0.1) return `${Math.round(metres * 3.28084)} ft`
    return `${miles < 10 ? miles.toFixed(2) : miles.toFixed(1)} mi`
  }
  if (metres < 1000) return `${Math.round(metres)} m`
  const km = metres / 1000
  return `${km < 10 ? km.toFixed(2) : km.toFixed(1)} km`
}

/** Both systems at once, as the spec asks for live distance. */
export function fmtDistanceBoth(metres: number): string {
  return `${(metres / 1000).toFixed(2)} km · ${(metres / 1609.344).toFixed(2)} mi`
}

export function fmtElevation(metres: number | null, units: Units): string {
  if (metres == null) return '—'
  return units === 'imperial' ? `${Math.round(metres * 3.28084).toLocaleString()} ft` : `${Math.round(metres).toLocaleString()} m`
}

export function fmtSpeedBoth(metresPerSecond: number | null): string {
  if (metresPerSecond == null || !Number.isFinite(metresPerSecond)) return '—'
  return `${(metresPerSecond * 3.6).toFixed(1)} km/h · ${(metresPerSecond * 2.236936).toFixed(1)} mph`
}

export function fmtDuration(ms: number | null): string {
  if (ms == null) return '—'
  const s = Math.max(0, Math.round(ms / 1000))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`
}

export function fmtDateTime(t: number | null): string {
  if (t == null) return '—'
  return new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

export function fmtCoord(lat: number, lon: number): string {
  return `${lat.toFixed(5)}, ${lon.toFixed(5)}`
}
