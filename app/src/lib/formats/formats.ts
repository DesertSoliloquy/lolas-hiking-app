// Reading and writing GPS files: GPX 1.1, KML/KMZ, GeoJSON, CSV.
// Everything happens on the device; no file is ever uploaded.

import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { colorHex, WAYPOINT_COLORS, type Category, type ColorId, type Track, type TrackPoint, type Waypoint } from '../data/types'
import { splitSegments } from '../geo/geo'

export type ExportFormat = 'gpx' | 'kml' | 'kmz' | 'geojson' | 'csv'

export const EXPORT_FORMATS: { id: ExportFormat; label: string; note: string }[] = [
  { id: 'gpx', label: 'GPX', note: 'Garmin, most GPS devices and apps' },
  { id: 'kml', label: 'KML', note: 'Google Earth' },
  { id: 'kmz', label: 'KMZ', note: 'Google Earth, compressed' },
  { id: 'geojson', label: 'GeoJSON', note: 'QGIS, CalTopo, mapping websites' },
  { id: 'csv', label: 'CSV', note: 'Spreadsheets (waypoints only)' },
]

export interface ImportedWaypoint {
  name: string
  notes: string
  lat: number
  lon: number
  ele: number | null
  time: number | null
  color: ColorId | null
  category: string | null
}

export interface ImportedTrack {
  name: string
  notes: string
  /** An area (polygon outline), not a path. */
  area?: boolean
  points: TrackPoint[]
  color: ColorId | null
  category: string | null
}

export interface ImportResult {
  waypoints: ImportedWaypoint[]
  tracks: ImportedTrack[]
  warnings: string[]
}

export interface ExportBundle {
  title: string
  categories: Category[]
  waypoints: Waypoint[]
  tracks: { track: Track; points: TrackPoint[] }[]
}

// ---------------------------------------------------------------- helpers

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const iso = (t: number | null) => (t == null ? null : new Date(t).toISOString())

function parseTime(s: string | null | undefined): number | null {
  if (!s) return null
  const t = Date.parse(s.trim())
  return Number.isFinite(t) ? t : null
}

function num(s: string | null | undefined): number | null {
  if (s == null || s.trim() === '') return null
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

const validLatLon = (lat: number | null, lon: number | null): lat is number =>
  lat != null && lon != null && Math.abs(lat) <= 90 && Math.abs(lon) <= 180

/** Text of the first direct-or-nested child with this tag name. */
function childText(el: Element, tag: string): string | null {
  for (const c of Array.from(el.children)) {
    if (c.localName === tag) return c.textContent
  }
  return null
}

function byTag(root: Document | Element, tag: string): Element[] {
  // localName match, so namespaced files (gpx, kml, gx:) all work.
  return Array.from(root.getElementsByTagName('*')).filter((e) => e.localName === tag)
}

function parseXml(text: string): Document {
  const doc = new DOMParser().parseFromString(text, 'application/xml')
  if (doc.getElementsByTagName('parsererror').length) throw new Error('This file is not valid XML.')
  return doc
}

/** Nearest of our colors to any hex color (#rrggbb). */
export function nearestColor(hex: string): ColorId {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return 'red'
  const v = parseInt(m[1], 16)
  const [r, g, b] = [(v >> 16) & 255, (v >> 8) & 255, v & 255]
  let best: ColorId = 'red'
  let bestD = Infinity
  for (const c of WAYPOINT_COLORS) {
    const w = parseInt(c.hex.slice(1), 16)
    const d = (((w >> 16) & 255) - r) ** 2 + (((w >> 8) & 255) - g) ** 2 + ((w & 255) - b) ** 2
    if (d < bestD) {
      bestD = d
      best = c.id
    }
  }
  return best
}

function categoryName(cats: Category[], id: string | null): string | null {
  return id ? cats.find((c) => c.id === id)?.name ?? null : null
}

// ---------------------------------------------------------------- GPX

// Garmin devices only know a few flag colors by name.
const GARMIN_FLAG: Partial<Record<ColorId, string>> = { red: 'Flag, Red', blue: 'Flag, Blue', green: 'Flag, Green' }
const GARMIN_TRACK_COLORS = ['Black', 'DarkRed', 'DarkGreen', 'DarkYellow', 'DarkBlue', 'DarkMagenta', 'DarkCyan', 'LightGray', 'DarkGray', 'Red', 'Green', 'Yellow', 'Blue', 'Magenta', 'Cyan', 'White']
const GARMIN_FROM_OURS: Record<ColorId, string> = {
  red: 'Red', orange: 'DarkYellow', yellow: 'Yellow', green: 'Green', teal: 'Cyan', blue: 'Blue',
  purple: 'Magenta', pink: 'Magenta', brown: 'DarkRed', black: 'Black', white: 'White',
}

export function toGPX(b: ExportBundle): string {
  const out: string[] = []
  out.push('<?xml version="1.0" encoding="UTF-8"?>')
  out.push(
    '<gpx version="1.1" creator="Lola\'s Hiking App" xmlns="http://www.topografix.com/GPX/1/1" ' +
      'xmlns:gpxx="http://www.garmin.com/xmlschemas/GpxExtensions/v3" ' +
      'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" ' +
      'xsi:schemaLocation="http://www.topografix.com/GPX/1/1 http://www.topografix.com/GPX/1/1/gpx.xsd">',
  )
  out.push(`  <metadata><name>${esc(b.title)}</name><time>${new Date().toISOString()}</time></metadata>`)
  for (const w of b.waypoints) {
    out.push(`  <wpt lat="${w.lat.toFixed(7)}" lon="${w.lon.toFixed(7)}">`)
    if (w.ele != null) out.push(`    <ele>${w.ele.toFixed(1)}</ele>`)
    if (w.time != null) out.push(`    <time>${iso(w.time)}</time>`)
    out.push(`    <name>${esc(w.name)}</name>`)
    if (w.notes) out.push(`    <desc>${esc(w.notes)}</desc>`)
    out.push(`    <sym>${GARMIN_FLAG[w.color] ?? 'Waypoint'}</sym>`)
    const cat = categoryName(b.categories, w.categoryId)
    if (cat) out.push(`    <type>${esc(cat)}</type>`)
    out.push(`    <extensions><color>${colorHex(w.color)}</color></extensions>`)
    out.push('  </wpt>')
  }
  for (const { track: t, points } of b.tracks) {
    out.push('  <trk>')
    out.push(`    <name>${esc(t.name)}</name>`)
    const desc = [t.startCaption, t.endCaption].filter(Boolean).join(' / ')
    if (desc) out.push(`    <desc>${esc(desc)}</desc>`)
    const cat = categoryName(b.categories, t.categoryId)
    if (cat) out.push(`    <type>${esc(cat)}</type>`)
    out.push(
      `    <extensions><gpxx:TrackExtension><gpxx:DisplayColor>${GARMIN_FROM_OURS[t.color]}</gpxx:DisplayColor></gpxx:TrackExtension></extensions>`,
    )
    out.push('    <trkseg>')
    for (const [i, p] of points.entries()) {
      if (p.seg && i > 0) out.push('    </trkseg>', '    <trkseg>')
      let s = `      <trkpt lat="${p.lat.toFixed(7)}" lon="${p.lon.toFixed(7)}">`
      if (p.ele != null) s += `<ele>${p.ele.toFixed(1)}</ele>`
      if (p.time != null) s += `<time>${iso(p.time)}</time>`
      out.push(s + '</trkpt>')
    }
    out.push('    </trkseg>')
    out.push('  </trk>')
  }
  out.push('</gpx>')
  return out.join('\n')
}

function gpxPoint(el: Element): TrackPoint | null {
  const lat = num(el.getAttribute('lat'))
  const lon = num(el.getAttribute('lon'))
  if (!validLatLon(lat, lon)) return null
  return { lat, lon: lon!, ele: num(childText(el, 'ele')), time: parseTime(childText(el, 'time')), accuracy: null }
}

function gpxColor(el: Element): ColorId | null {
  const ours = byTag(el, 'color')[0]?.textContent
  if (ours) return nearestColor(ours)
  const garmin = byTag(el, 'DisplayColor')[0]?.textContent?.trim()
  if (garmin && GARMIN_TRACK_COLORS.includes(garmin)) {
    const hit = (Object.entries(GARMIN_FROM_OURS) as [ColorId, string][]).find(([, g]) => g === garmin)
    if (hit) return hit[0]
  }
  const sym = childText(el, 'sym')?.toLowerCase() ?? ''
  if (sym.includes('red')) return 'red'
  if (sym.includes('blue')) return 'blue'
  if (sym.includes('green')) return 'green'
  return null
}

export function parseGPX(text: string): ImportResult {
  const doc = parseXml(text)
  const res: ImportResult = { waypoints: [], tracks: [], warnings: [] }
  let skipped = 0
  for (const w of byTag(doc, 'wpt')) {
    const p = gpxPoint(w)
    if (!p) {
      skipped++
      continue
    }
    res.waypoints.push({
      name: childText(w, 'name')?.trim() ?? '',
      notes: (childText(w, 'desc') ?? childText(w, 'cmt') ?? '').trim(),
      lat: p.lat,
      lon: p.lon,
      ele: p.ele,
      time: p.time,
      color: gpxColor(w),
      category: childText(w, 'type')?.trim() || null,
    })
  }
  const lines: [Element, string][] = [
    ...byTag(doc, 'trk').map((t) => [t, 'trkpt'] as [Element, string]),
    ...byTag(doc, 'rte').map((r) => [r, 'rtept'] as [Element, string]),
  ]
  for (const [t, ptTag] of lines) {
    const points: TrackPoint[] = []
    const pieces = ptTag === 'trkpt' ? byTag(t, 'trkseg') : []
    for (const piece of pieces.length ? pieces : [t]) {
      let first = points.length > 0
      for (const el of byTag(piece, ptTag)) {
        const p = gpxPoint(el)
        if (!p) {
          skipped++
          continue
        }
        if (first) {
          p.seg = true
          first = false
        }
        points.push(p)
      }
    }
    if (points.length < 2) continue
    res.tracks.push({
      name: childText(t, 'name')?.trim() ?? '',
      notes: (childText(t, 'desc') ?? childText(t, 'cmt') ?? '').trim(),
      points,
      color: gpxColor(t),
      category: childText(t, 'type')?.trim() || null,
    })
  }
  if (skipped) res.warnings.push(`${skipped} points had no valid position and were skipped.`)
  return res
}

// ---------------------------------------------------------------- KML / KMZ

/** KML colors are aabbggrr. */
function kmlColor(hex: string, alpha = 'ff'): string {
  const h = hex.replace('#', '')
  return `${alpha}${h.slice(4, 6)}${h.slice(2, 4)}${h.slice(0, 2)}`
}
function fromKmlColor(s: string): ColorId | null {
  const m = /^([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(s.trim())
  return m ? nearestColor(`#${m[4]}${m[3]}${m[2]}`) : null
}

export function toKML(b: ExportBundle): string {
  const out: string[] = []
  out.push('<?xml version="1.0" encoding="UTF-8"?>')
  out.push('<kml xmlns="http://www.opengis.net/kml/2.2">')
  out.push(`<Document><name>${esc(b.title)}</name>`)
  for (const c of WAYPOINT_COLORS) {
    out.push(
      `<Style id="wpt-${c.id}"><IconStyle><color>${kmlColor(c.hex)}</color><scale>1.0</scale>` +
        '<Icon><href>http://maps.google.com/mapfiles/kml/paddle/wht-blank.png</href></Icon></IconStyle></Style>',
    )
    out.push(`<Style id="trk-${c.id}"><LineStyle><color>${kmlColor(c.hex)}</color><width>3</width></LineStyle><PolyStyle><color>${'40' + kmlColor(c.hex).slice(2)}</color></PolyStyle></Style>`)
  }
  // One Google Earth folder per category; uncategorised items at the top level.
  const groups = new Map<string | null, { w: Waypoint[]; t: ExportBundle['tracks'] }>()
  const group = (id: string | null) => {
    if (!groups.has(id)) groups.set(id, { w: [], t: [] })
    return groups.get(id)!
  }
  for (const w of b.waypoints) group(w.categoryId).w.push(w)
  for (const t of b.tracks) group(t.track.categoryId).t.push(t)
  for (const [catId, g] of groups) {
    const name = categoryName(b.categories, catId)
    if (name) out.push(`<Folder><name>${esc(name)}</name>`)
    for (const w of g.w) {
      out.push('<Placemark>')
      out.push(`<name>${esc(w.name)}</name>`)
      if (w.notes) out.push(`<description>${esc(w.notes)}</description>`)
      if (w.time != null) out.push(`<TimeStamp><when>${iso(w.time)}</when></TimeStamp>`)
      out.push(`<styleUrl>#wpt-${w.color}</styleUrl>`)
      out.push(`<Point><coordinates>${w.lon.toFixed(7)},${w.lat.toFixed(7)}${w.ele != null ? ',' + w.ele.toFixed(1) : ''}</coordinates></Point>`)
      out.push('</Placemark>')
    }
    for (const { track: t, points } of g.t) {
      out.push('<Placemark>')
      out.push(`<name>${esc(t.name)}</name>`)
      const desc = [t.startCaption, t.endCaption].filter(Boolean).join(' / ')
      if (desc) out.push(`<description>${esc(desc)}</description>`)
      out.push(`<styleUrl>#trk-${t.color}</styleUrl>`)
      const pieces = splitSegments(points)
      if (pieces.length > 1) out.push('<MultiGeometry>')
      for (const piece of pieces) {
        if (t.area) {
          const ring = [...piece, piece[0]]
          out.push('<Polygon><tessellate>1</tessellate><altitudeMode>clampToGround</altitudeMode><outerBoundaryIs><LinearRing><coordinates>')
          out.push(ring.map((p) => `${p.lon.toFixed(7)},${p.lat.toFixed(7)}`).join(' '))
          out.push('</coordinates></LinearRing></outerBoundaryIs></Polygon>')
          continue
        }
        out.push('<LineString><tessellate>1</tessellate><altitudeMode>clampToGround</altitudeMode><coordinates>')
        out.push(piece.map((p) => `${p.lon.toFixed(7)},${p.lat.toFixed(7)}${p.ele != null ? ',' + p.ele.toFixed(1) : ''}`).join(' '))
        out.push('</coordinates></LineString>')
      }
      if (pieces.length > 1) out.push('</MultiGeometry>')
      out.push('</Placemark>')
    }
    if (name) out.push('</Folder>')
  }
  out.push('</Document></kml>')
  return out.join('\n')
}

export function toKMZ(b: ExportBundle): Uint8Array {
  return zipSync({ 'doc.kml': strToU8(toKML(b)) }, { level: 6 })
}

function parseCoords(s: string): TrackPoint[] {
  const pts: TrackPoint[] = []
  for (const tuple of s.trim().split(/\s+/)) {
    const [lon, lat, ele] = tuple.split(',').map(Number)
    if (validLatLon(lat, lon)) pts.push({ lat, lon, ele: Number.isFinite(ele) ? ele : null, time: null, accuracy: null })
  }
  return pts
}

export function parseKML(text: string): ImportResult {
  const doc = parseXml(text)
  const res: ImportResult = { waypoints: [], tracks: [], warnings: [] }
  // Style id -> color, to honour icon and line colors.
  const styles = new Map<string, ColorId>()
  for (const st of byTag(doc, 'Style')) {
    const c = byTag(st, 'color')[0]?.textContent
    const id = st.getAttribute('id')
    const col = c ? fromKmlColor(c) : null
    if (id && col) styles.set(id, col)
  }
  for (const pm of byTag(doc, 'Placemark')) {
    const name = childText(pm, 'name')?.trim() ?? ''
    const notes = (childText(pm, 'description') ?? '').replace(/<[^>]+>/g, ' ').trim()
    const folder = pm.parentElement?.localName === 'Folder' ? childText(pm.parentElement, 'name')?.trim() ?? null : null
    const styleRef = childText(pm, 'styleUrl')?.trim().replace(/^#/, '') ?? ''
    const inline = byTag(pm, 'color')[0]?.textContent
    const color = (inline ? fromKmlColor(inline) : null) ?? styles.get(styleRef) ?? null
    const time = parseTime(byTag(pm, 'when')[0]?.textContent)

    const point = byTag(pm, 'Point')[0]
    if (point) {
      const [p] = parseCoords(byTag(point, 'coordinates')[0]?.textContent ?? '')
      if (p) res.waypoints.push({ name, notes, lat: p.lat, lon: p.lon, ele: p.ele, time, color, category: folder })
      continue
    }
    // Google Earth's own recorded tracks (gx:Track) carry times.
    const gxTrack = byTag(pm, 'Track')[0]
    if (gxTrack) {
      const whens = byTag(gxTrack, 'when').map((w) => parseTime(w.textContent))
      const coords = byTag(gxTrack, 'coord').map((c) => c.textContent?.trim().split(/\s+/).map(Number) ?? [])
      const points: TrackPoint[] = []
      coords.forEach(([lon, lat, ele], i) => {
        if (validLatLon(lat, lon)) points.push({ lat, lon, ele: Number.isFinite(ele) ? ele : null, time: whens[i] ?? null, accuracy: null })
      })
      if (points.length >= 2) res.tracks.push({ name, notes, points, color, category: folder })
      continue
    }
    // Polygons (outer edges only; holes are left out) become an area, one ring per part.
    const polys = byTag(pm, 'Polygon')
    if (polys.length) {
      const ring: TrackPoint[] = []
      for (const pg of polys) {
        const outer = byTag(pg, 'outerBoundaryIs')[0] ?? pg
        const piece = openRing(parseCoords(byTag(outer, 'coordinates')[0]?.textContent ?? ''))
        if (piece.length < 3) continue
        if (ring.length) piece[0].seg = true
        for (const p of piece) ring.push(p)
      }
      if (ring.length >= 3) res.tracks.push({ name, notes, points: ring, color, category: folder, area: true })
      continue
    }
    // Several lines in one placemark (MultiGeometry) are one track in pieces.
    const points: TrackPoint[] = []
    for (const ls of byTag(pm, 'LineString')) {
      const piece = parseCoords(byTag(ls, 'coordinates')[0]?.textContent ?? '')
      if (piece.length < 2) continue
      if (points.length) piece[0].seg = true
      for (const p of piece) points.push(p) // not push(...piece): huge tracks overflow the call stack
    }
    if (points.length >= 2) res.tracks.push({ name, notes, points, color, category: folder })
  }
  return zeroHeightsToNone(res)
}

export function parseKMZ(bytes: Uint8Array): ImportResult {
  const files = unzipSync(bytes)
  const kmlName = Object.keys(files).find((n) => n.toLowerCase().endsWith('.kml'))
  if (!kmlName) throw new Error('This KMZ file has no KML inside it.')
  return parseKML(strFromU8(files[kmlName]))
}

// ---------------------------------------------------------------- GeoJSON

export function toGeoJSON(b: ExportBundle): string {
  const features: unknown[] = []
  for (const w of b.waypoints) {
    features.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: w.ele != null ? [w.lon, w.lat, w.ele] : [w.lon, w.lat] },
      properties: {
        name: w.name,
        notes: w.notes,
        color: colorHex(w.color),
        category: categoryName(b.categories, w.categoryId),
        time: iso(w.time),
        accuracy_m: w.accuracy,
      },
    })
  }
  for (const { track: t, points } of b.tracks) {
    features.push({
      type: 'Feature',
      geometry: t.area ? geoPolygon(points) : geoLine(points),
      properties: {
        name: t.name,
        ...(t.area ? { area_m2: Math.round(t.stats.areaM2 ?? 0) } : {}),
        start_caption: t.startCaption,
        end_caption: t.endCaption,
        color: colorHex(t.color),
        category: categoryName(b.categories, t.categoryId),
        started: iso(t.startedAt),
        ended: iso(t.endedAt),
        distance_m: Math.round(t.stats.distance),
        times: points.some((p) => p.time != null) ? points.map((p) => iso(p.time)) : undefined,
      },
    })
  }
  return JSON.stringify({ type: 'FeatureCollection', features }, null, 1)
}

export function parseGeoJSON(text: string): ImportResult {
  let gj: any
  try {
    gj = JSON.parse(text)
  } catch {
    throw new Error('This file is not valid GeoJSON.')
  }
  const res: ImportResult = { waypoints: [], tracks: [], warnings: [] }
  const feats: any[] = gj?.type === 'FeatureCollection' ? gj.features ?? [] : gj?.type === 'Feature' ? [gj] : []
  const toPts = (coords: number[][], times?: (string | null)[]): TrackPoint[] =>
    coords
      .filter((c) => validLatLon(c[1], c[0]))
      .map((c, i) => ({ lat: c[1], lon: c[0], ele: Number.isFinite(c[2]) ? c[2] : null, time: parseTime(times?.[i]), accuracy: null }))
  for (const f of feats) {
    const g = f?.geometry
    const p = f?.properties ?? {}
    const name = String(p.name ?? p.title ?? '').trim()
    const notes = String(p.notes ?? p.description ?? p.desc ?? '').trim()
    const color = typeof p.color === 'string' ? nearestColor(p.color) : typeof p['marker-color'] === 'string' ? nearestColor(p['marker-color']) : null
    const category = p.category ? String(p.category) : null
    if (!g) continue
    if (g.type === 'Point' && validLatLon(g.coordinates?.[1], g.coordinates?.[0])) {
      res.waypoints.push({
        name, notes, lat: g.coordinates[1], lon: g.coordinates[0],
        ele: Number.isFinite(g.coordinates[2]) ? g.coordinates[2] : null,
        time: parseTime(p.time), color, category,
      })
    } else if (g.type === 'LineString') {
      const points = toPts(g.coordinates ?? [], p.times ?? p.coordTimes)
      if (points.length >= 2) res.tracks.push({ name, notes, points, color, category })
    } else if (g.type === 'Polygon' || g.type === 'MultiPolygon') {
      const polys = (g.type === 'Polygon' ? [g.coordinates ?? []] : g.coordinates ?? []) as number[][][][]
      const ring: TrackPoint[] = []
      for (const poly of polys) {
        const piece = openRing(toPts(poly[0] ?? [])) // outer edge; holes are left out
        if (piece.length < 3) continue
        if (ring.length) piece[0].seg = true
        for (const p of piece) ring.push(p)
      }
      if (ring.length >= 3) res.tracks.push({ name, notes, points: ring, color, category, area: true })
    } else if (g.type === 'MultiLineString') {
      const points: TrackPoint[] = []
      for (const line of (g.coordinates ?? []) as number[][][]) {
        const piece = toPts(line)
        if (piece.length < 2) continue
        if (points.length) piece[0].seg = true
        for (const p of piece) points.push(p) // not push(...piece): huge tracks overflow the call stack
      }
      if (points.length >= 2) res.tracks.push({ name, notes, points, color, category })
    }
  }
  return zeroHeightsToNone(res)
}

// ---------------------------------------------------------------- CSV (waypoints)

const CSV_HEADER = ['name', 'latitude', 'longitude', 'elevation_m', 'time', 'category', 'color', 'notes']

function csvCell(v: unknown): string {
  const s = v == null ? '' : String(v)
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function toCSV(b: ExportBundle): string {
  const rows = [CSV_HEADER.join(',')]
  for (const w of b.waypoints) {
    rows.push(
      [w.name, w.lat.toFixed(7), w.lon.toFixed(7), w.ele?.toFixed(1) ?? '', iso(w.time) ?? '', categoryName(b.categories, w.categoryId) ?? '', w.color, w.notes]
        .map(csvCell)
        .join(','),
    )
  }
  return rows.join('\r\n') + '\r\n'
}

/** Split CSV text into rows of cells, honouring quotes. */
function csvRows(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let q = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (q) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"'
        i++
      } else if (ch === '"') q = false
      else cell += ch
    } else if (ch === '"') q = true
    else if (ch === ',') {
      row.push(cell)
      cell = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else cell += ch
  }
  if (cell || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''))
}

export function parseCSV(text: string): ImportResult {
  const rows = csvRows(text.replace(/^﻿/, ''))
  const res: ImportResult = { waypoints: [], tracks: [], warnings: [] }
  if (!rows.length) return res
  const head = rows[0].map((h) => h.trim().toLowerCase())
  const col = (...names: string[]) => head.findIndex((h) => names.includes(h))
  const iLat = col('latitude', 'lat', 'y')
  const iLon = col('longitude', 'lon', 'lng', 'long', 'x')
  if (iLat < 0 || iLon < 0) throw new Error('The CSV needs "latitude" and "longitude" columns.')
  const iName = col('name', 'title')
  const iEle = col('elevation_m', 'elevation', 'ele', 'altitude')
  const iTime = col('time', 'date', 'timestamp')
  const iCat = col('category', 'folder')
  const iColor = col('color', 'colour')
  const iNotes = col('notes', 'description', 'desc', 'comment')
  let bad = 0
  for (const r of rows.slice(1)) {
    const lat = num(r[iLat])
    const lon = num(r[iLon])
    if (!validLatLon(lat, lon)) {
      bad++
      continue
    }
    const colorRaw = iColor >= 0 ? r[iColor]?.trim() ?? '' : ''
    const color = WAYPOINT_COLORS.some((c) => c.id === colorRaw) ? (colorRaw as ColorId) : colorRaw.startsWith('#') ? nearestColor(colorRaw) : null
    res.waypoints.push({
      name: iName >= 0 ? r[iName]?.trim() ?? '' : '',
      notes: iNotes >= 0 ? r[iNotes]?.trim() ?? '' : '',
      lat,
      lon: lon!,
      ele: iEle >= 0 ? num(r[iEle]) : null,
      time: iTime >= 0 ? parseTime(r[iTime]) : null,
      color,
      category: iCat >= 0 ? r[iCat]?.trim() || null : null,
    })
  }
  if (bad) res.warnings.push(`${bad} rows had no valid latitude and longitude and were skipped.`)
  return res
}

// ---------------------------------------------------------------- dispatch

export async function parseFile(file: File): Promise<ImportResult> {
  const name = file.name.toLowerCase()
  if (name.endsWith('.kmz')) return parseKMZ(new Uint8Array(await file.arrayBuffer()))
  const text = await file.text()
  if (name.endsWith('.gpx')) return parseGPX(text)
  if (name.endsWith('.kml')) return parseKML(text)
  if (name.endsWith('.geojson') || name.endsWith('.json')) return parseGeoJSON(text)
  if (name.endsWith('.csv')) return parseCSV(text)
  // Unknown extension: guess from the content.
  const head = text.slice(0, 500).toLowerCase()
  if (head.includes('<gpx')) return parseGPX(text)
  if (head.includes('<kml')) return parseKML(text)
  if (head.trimStart().startsWith('{')) return parseGeoJSON(text)
  throw new Error('Unknown file type. Use GPX, KML, KMZ, GeoJSON or CSV.')
}

export function exportBundle(b: ExportBundle, format: ExportFormat): { data: string | Uint8Array; mime: string; ext: string } {
  switch (format) {
    case 'gpx':
      return { data: toGPX(b), mime: 'application/gpx+xml', ext: 'gpx' }
    case 'kml':
      return { data: toKML(b), mime: 'application/vnd.google-earth.kml+xml', ext: 'kml' }
    case 'kmz':
      return { data: toKMZ(b), mime: 'application/vnd.google-earth.kmz', ext: 'kmz' }
    case 'geojson':
      return { data: toGeoJSON(b), mime: 'application/geo+json', ext: 'geojson' }
    case 'csv':
      return { data: toCSV(b), mime: 'text/csv', ext: 'csv' }
  }
}

/** A safe file name from any title. */
export function fileName(title: string, ext: string): string {
  const base = title.replace(/[^\p{L}\p{N} _-]+/gu, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'export'
  return `${base}.${ext}`
}

/** Rings closed again (first point repeated), as GeoJSON and KML expect. */
function geoPolygon(points: TrackPoint[]) {
  const rings = splitSegments(points).map((r) => [...r, r[0]].map((p) => [p.lon, p.lat]))
  return rings.length > 1
    ? { type: 'MultiPolygon' as const, coordinates: rings.map((r) => [r]) }
    : { type: 'Polygon' as const, coordinates: [rings[0] ?? []] }
}

/** A ring as stored: without the repeated closing point. */
function openRing(pts: TrackPoint[]): TrackPoint[] {
  if (pts.length > 1) {
    const f = pts[0], l = pts[pts.length - 1]
    if (f.lat === l.lat && f.lon === l.lon) return pts.slice(0, -1)
  }
  return pts
}

function geoLine(points: TrackPoint[]) {
  const coord = (p: TrackPoint) => (p.ele != null ? [p.lon, p.lat, p.ele] : [p.lon, p.lat])
  const pieces = splitSegments(points)
  return pieces.length > 1
    ? { type: 'MultiLineString' as const, coordinates: pieces.map((piece) => piece.map(coord)) }
    : { type: 'LineString' as const, coordinates: points.map(coord) }
}

/**
 * Google Earth writes an altitude of 0 on lines drawn "clamped to ground". A track whose
 * heights are all 0 really has no heights (2D), so mark them as missing; the track
 * editor then offers "Add elevations from terrain".
 */
function zeroHeightsToNone(res: ImportResult): ImportResult {
  for (const t of res.tracks) {
    if (t.points.every((p) => p.ele == null || p.ele === 0)) for (const p of t.points) p.ele = null
  }
  for (const w of res.waypoints) if (w.ele === 0) w.ele = null
  return res
}
