<script lang="ts">
  // Elevation against distance, drawn as a simple filled line.
  import type { TrackPoint } from '../data/types'
  import { distance, pathLength, simplifyToLimit } from '../geo/geo'
  import { fmtDistance, fmtElevation } from '../geo/format'
  import { settings } from '../settings.svelte'

  let { points }: { points: TrackPoint[] } = $props()

  const W = 600
  const H = 160
  const PAD = { l: 52, r: 10, t: 10, b: 24 }

  const series = $derived.by(() => {
    const pts = simplifyToLimit(points, 800)
    let d = 0
    const out: { d: number; e: number }[] = []
    for (let i = 0; i < pts.length; i++) {
      if (i && !pts[i].seg) d += distance(pts[i - 1].lat, pts[i - 1].lon, pts[i].lat, pts[i].lon)
      if (pts[i].ele != null) out.push({ d, e: pts[i].ele! })
    }
    // Simplifying cuts corners, so stretch the distances to the real length of the track.
    const real = pathLength(points)
    const scale = d > 0 && real > 0 ? real / d : 1
    for (const o of out) o.d *= scale
    return out
  })

  const geom = $derived.by(() => {
    if (series.length < 2) return null
    const maxD = series[series.length - 1].d || 1
    let lo = Infinity
    let hi = -Infinity
    for (const s of series) {
      lo = Math.min(lo, s.e)
      hi = Math.max(hi, s.e)
    }
    if (hi - lo < 20) {
      lo -= 10
      hi += 10
    }
    const x = (d: number) => PAD.l + (d / maxD) * (W - PAD.l - PAD.r)
    const y = (e: number) => PAD.t + (1 - (e - lo) / (hi - lo)) * (H - PAD.t - PAD.b)
    const line = series.map((s, i) => `${i ? 'L' : 'M'}${x(s.d).toFixed(1)} ${y(s.e).toFixed(1)}`).join('')
    const area = `${line}L${x(maxD).toFixed(1)} ${H - PAD.b}L${PAD.l} ${H - PAD.b}Z`
    return { line, area, lo, hi, maxD }
  })
</script>

{#if geom}
  <svg viewBox="0 0 {W} {H}" class="profile" role="img" aria-label="Elevation profile">
    <path d={geom.area} class="area" />
    <path d={geom.line} class="line" />
    <line x1={PAD.l} x2={W - PAD.r} y1={H - PAD.b} y2={H - PAD.b} class="axis" />
    <text x={PAD.l - 6} y={PAD.t + 10} text-anchor="end">{fmtElevation(geom.hi, settings.units)}</text>
    <text x={PAD.l - 6} y={H - PAD.b} text-anchor="end">{fmtElevation(geom.lo, settings.units)}</text>
    <text x={PAD.l} y={H - 6}>0</text>
    <text x={W - PAD.r} y={H - 6} text-anchor="end">{fmtDistance(geom.maxD, settings.units)}</text>
  </svg>
{:else}
  <p class="muted small">No elevation in this track.</p>
{/if}

<style>
  .profile { width: 100%; height: auto; display: block; }
  .area { fill: var(--accent); opacity: 0.15; }
  .line { fill: none; stroke: var(--accent); stroke-width: 2; }
  .axis { stroke: var(--border); }
  text { font-size: 12px; fill: var(--muted); }
</style>
