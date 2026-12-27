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

/** An area's size: acres (and square miles when big), or hectares (and km²). */
export function fmtArea(m2: number, units: Units): string {
  if (units === 'imperial') {
    const acres = m2 / 4046.8564224
    if (acres >= 640) return `${(acres / 640).toFixed(2)} sq mi (${Math.round(acres).toLocaleString()} acres)`
    return `${acres < 10 ? acres.toFixed(2) : acres.toFixed(1)} acres`
  }
  const ha = m2 / 10000
  if (ha >= 100) return `${(ha / 100).toFixed(2)} km² (${Math.round(ha).toLocaleString()} ha)`
  return `${ha < 10 ? ha.toFixed(2) : ha.toFixed(1)} ha`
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

/** UTM (WGS 84) back to latitude and longitude. `south` for the southern hemisphere. */
export function fromUtm(zone: number, easting: number, northing: number, south: boolean): { lat: number; lon: number } {
  const a = 6378137
  const f = 1 / 298.257223563
  const e2 = f * (2 - f)
  const ep2 = e2 / (1 - e2)
  const k0 = 0.9996
  const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2))
  const x = easting - 500000
  const y = south ? northing - 10000000 : northing
  const M = y / k0
  const mu = M / (a * (1 - e2 / 4 - (3 * e2 ** 2) / 64 - (5 * e2 ** 3) / 256))
  const phi1 =
    mu +
    ((3 * e1) / 2 - (27 * e1 ** 3) / 32) * Math.sin(2 * mu) +
    ((21 * e1 ** 2) / 16 - (55 * e1 ** 4) / 32) * Math.sin(4 * mu) +
    ((151 * e1 ** 3) / 96) * Math.sin(6 * mu) +
    ((1097 * e1 ** 4) / 512) * Math.sin(8 * mu)
  const N1 = a / Math.sqrt(1 - e2 * Math.sin(phi1) ** 2)
  const T1 = Math.tan(phi1) ** 2
  const C1 = ep2 * Math.cos(phi1) ** 2
  const R1 = (a * (1 - e2)) / (1 - e2 * Math.sin(phi1) ** 2) ** 1.5
  const D = x / (N1 * k0)
  const lat =
    phi1 -
    ((N1 * Math.tan(phi1)) / R1) *
      (D ** 2 / 2 - ((5 + 3 * T1 + 10 * C1 - 4 * C1 ** 2 - 9 * ep2) * D ** 4) / 24 + ((61 + 90 * T1 + 298 * C1 + 45 * T1 ** 2 - 252 * ep2 - 3 * C1 ** 2) * D ** 6) / 720)
  const lon0 = (zone - 1) * 6 - 180 + 3
  const lon = lon0 + ((D - ((1 + 2 * T1 + C1) * D ** 3) / 6 + ((5 - 2 * C1 + 28 * T1 - 3 * C1 ** 2 + 8 * ep2 + 24 * T1 ** 2) * D ** 5) / 120) / Math.cos(phi1)) * (180 / Math.PI)
  return { lat: lat * (180 / Math.PI), lon }
}

/**
 * Read a typed position: decimal degrees ("40.0036, -105.2997", "N40.0036 W105.2997"),
 * degrees and minutes ("40 0.216 N 105 17.982 W"), degrees minutes seconds
 * (40°0'13.0"N 105°17'58.9"W) or UTM ("13T 474419 4428200", "13S 474,419 E 4,428,200 N").
 * Returns an error message instead when it can't be read.
 */
export function parsePosition(input: string): { lat: number; lon: number } | string {
  let s = input.trim().toUpperCase()
  if (!s) return 'Type a position.'
  // UTM: zone (1-60), latitude band letter, easting, northing.
  const utm = /^(\d{1,2})\s*([C-HJ-NP-X])\s+([\d,.]+)\s*(?:M?\s*E)?[\s,]+([\d,.]+)\s*(?:M?\s*N)?$/.exec(s)
  if (utm) {
    const zone = +utm[1]
    const e = +utm[3].replace(/,/g, '')
    const n = +utm[4].replace(/,/g, '')
    if (zone < 1 || zone > 60) return 'A UTM zone is 1 to 60.'
    if (!(e > 100000 && e < 900000)) return 'A UTM easting is a 6-digit number (100,000 to 900,000).'
    if (!(n >= 0 && n <= 10000000)) return 'A UTM northing is up to 8 digits.'
    return fromUtm(zone, e, n, utm[2] < 'N')
  }
  // Degrees: unify symbols, then split into the two halves.
  s = s.replace(/[°º˚]/g, ' ').replace(/[′'’]/g, ' ').replace(/[″"”]|''/g, ' ').replace(/\s+/g, ' ')
  const nums = '(-?\\d+(?:\\.\\d+)?)'
  const half = `([NSEW])?\\s*${nums}(?:\\s+${nums})?(?:\\s+${nums})?\\s*([NSEW])?`
  const m = new RegExp(`^${half}\\s*[,;/ ]\\s*${half}$`).exec(s)
  if (!m) return 'Could not read that. Try 40.0036, -105.2997 or 13T 474419 4428200.'
  const read = (pre?: string, d?: string, mi?: string, se?: string, post?: string) => {
    const h = pre || post || ''
    let v = Math.abs(+d!) + (mi ? +mi / 60 : 0) + (se ? +se / 3600 : 0)
    if (mi && +mi >= 60) return null
    if (se && +se >= 60) return null
    if (d!.startsWith('-') || h === 'S' || h === 'W') v = -v
    return { v, h }
  }
  const a = read(m[1], m[2], m[3], m[4], m[5])
  const b = read(m[6], m[7], m[8], m[9], m[10])
  if (!a || !b) return 'Minutes and seconds must be under 60.'
  // Usually latitude first; "W105 N40" style is swapped by its letters.
  let lat = a.v, lon = b.v
  if ((a.h === 'E' || a.h === 'W') && (b.h === 'N' || b.h === 'S' || !b.h)) [lat, lon] = [b.v, a.v]
  if (Math.abs(lat) > 90) return 'Latitude must be between -90 and 90.'
  if (Math.abs(lon) > 180) return 'Longitude must be between -180 and 180.'
  return { lat, lon }
}
