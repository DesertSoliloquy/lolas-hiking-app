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

export type CoordFormat = 'dd' | 'dm' | 'dms' | 'utm'

/** A position in the chosen style: decimal degrees, degrees and minutes, degrees minutes seconds, or UTM (WGS 84). */
export function fmtPosition(lat: number, lon: number, f: CoordFormat = 'dd'): string {
  if (f === 'utm') {
    const u = toUtm(lat, lon)
    if (!u) return fmtPosition(lat, lon, 'dd')
    return `${u.zone}${u.band} ${Math.round(u.easting).toLocaleString('en-US')} E ${Math.round(u.northing).toLocaleString('en-US')} N`
  }
  const part = (v: number, pos: string, neg: string) => {
    const h = v < 0 ? neg : pos
    const a = Math.abs(v)
    if (f === 'dd') return `${a.toFixed(5)}° ${h}`
    let d = Math.floor(a)
    let m = (a - d) * 60
    if (f === 'dm') {
      if (+m.toFixed(3) >= 60) { d++; m = 0 }
      return `${d}° ${m.toFixed(3)}′ ${h}`
    }
    let mi = Math.floor(m)
    let s = (m - mi) * 60
    if (+s.toFixed(1) >= 60) { s = 0; mi++ }
    if (mi >= 60) { mi = 0; d++ }
    return `${d}° ${mi}′ ${s.toFixed(1)}″ ${h}`
  }
  return `${part(lat, 'N', 'S')}, ${part(lon, 'E', 'W')}`
}

/** Latitude and longitude to UTM on WGS 84 (Snyder's formulas; good to well under a metre). */
export function toUtm(lat: number, lon: number): { zone: number; band: string; easting: number; northing: number } | null {
  if (lat < -80 || lat > 84) return null
  let zone = Math.floor((lon + 180) / 6) + 1
  if (zone > 60) zone = 60
  // Norway and Svalbard exceptions.
  if (lat >= 56 && lat < 64 && lon >= 3 && lon < 12) zone = 32
  if (lat >= 72) {
    if (lon >= 0 && lon < 9) zone = 31
    else if (lon >= 9 && lon < 21) zone = 33
    else if (lon >= 21 && lon < 33) zone = 35
    else if (lon >= 33 && lon < 42) zone = 37
  }
  const band = 'CDEFGHJKLMNPQRSTUVWXX'[Math.floor((lat + 80) / 8)]
  const a = 6378137
  const f = 1 / 298.257223563
  const e2 = f * (2 - f)
  const ep2 = e2 / (1 - e2)
  const k0 = 0.9996
  const rad = Math.PI / 180
  const phi = lat * rad
  const lam0 = ((zone - 1) * 6 - 180 + 3) * rad
  const N = a / Math.sqrt(1 - e2 * Math.sin(phi) ** 2)
  const T = Math.tan(phi) ** 2
  const C = ep2 * Math.cos(phi) ** 2
  const A = Math.cos(phi) * (lon * rad - lam0)
  const M =
    a *
    ((1 - e2 / 4 - (3 * e2 ** 2) / 64 - (5 * e2 ** 3) / 256) * phi -
      ((3 * e2) / 8 + (3 * e2 ** 2) / 32 + (45 * e2 ** 3) / 1024) * Math.sin(2 * phi) +
      ((15 * e2 ** 2) / 256 + (45 * e2 ** 3) / 1024) * Math.sin(4 * phi) -
      ((35 * e2 ** 3) / 3072) * Math.sin(6 * phi))
  const easting = k0 * N * (A + ((1 - T + C) * A ** 3) / 6 + ((5 - 18 * T + T ** 2 + 72 * C - 58 * ep2) * A ** 5) / 120) + 500000
  let northing =
    k0 *
    (M + N * Math.tan(phi) * (A ** 2 / 2 + ((5 - T + 9 * C + 4 * C ** 2) * A ** 4) / 24 + ((61 - 58 * T + T ** 2 + 600 * C - 330 * ep2) * A ** 6) / 720))
  if (lat < 0) northing += 10000000
  return { zone, band, easting, northing }
}
