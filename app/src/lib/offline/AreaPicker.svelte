<script lang="ts">
  // Choosing an area to download: a box with corners you drag, or a strip along a track.
  // Shows the size before anything is fetched.
  import * as maplibregl from 'maplibre-gl'
  import type { Map as MLMap, GeoJSONSource } from 'maplibre-gl'
  import { onDestroy, untrack } from 'svelte'
  import { ui, toast } from '../ui/state.svelte'
  import { data, getTrackPoints } from '../data/store.svelte'
  import { simplifyToLimit } from '../geo/geo'
  import { canUseInternet } from '../settings.svelte'
  import { LAYERS, LAYER_ORDER, type LayerId } from './layers'
  import { estimate, formatBytes, type AreaShape, type LayerEstimate } from './plan'
  import { boxAreaKm2, pointsBox, type Box } from './tilemath'
  import { cancelDownload, downloadArea, newArea, offline, refreshStorage } from './downloads.svelte'
  import type { AreaLayer } from './store'

  let { map, styleGen }: { map: MLMap; styleGen: number } = $props()

  const SRC = 'lha-area'
  const FILL = 'lha-area-fill'
  const LINE = 'lha-area-line'

  const pick = ui.areaPick!
  /** The panel, and whether its options are folded away to show more of the map. */
  let panel: HTMLDivElement | undefined = $state()
  let folded = $state(false)

  let box: Box = $state(initialBox())
  let line: { lat: number; lon: number }[] = $state.raw([])
  let halfWidthM = $state(pick.kind === 'track' ? pick.halfWidthM : 1000)
  let trackName = $state('')
  let name = $state('')

  // Which maps to download, and how much detail.
  const choose: Record<LayerId, { on: boolean; zoom: number }> = $state(
    Object.fromEntries(
      LAYER_ORDER.map((id) => [id, { on: id === 'ofm' || id === 'dem', zoom: LAYERS[id].defaultDetail }]),
    ) as Record<LayerId, { on: boolean; zoom: number }>,
  )

  function initialBox(): Box {
    const c = map.getContainer()
    const w = c.clientWidth
    const h = c.clientHeight
    // In the part of the map the panel does not cover.
    const bottom = panel ? Math.max(h * 0.3, panel.offsetTop - 40) : h * 0.45
    const a = map.unproject([w * 0.15, Math.min(h * 0.12, bottom * 0.25)])
    const b = map.unproject([w * 0.85, bottom])
    return [a.lng, b.lat, b.lng, a.lat]
  }

  // Once the panel is on screen, fit the first box above it.
  let fitted = false
  $effect(() => {
    if (panel && !fitted && pick.kind === 'box') {
      fitted = true
      box = initialBox()
    }
  })

  function fold(on: boolean) {
    folded = on
  }

  if (pick.kind === 'track') {
    const t = data.tracks.find((x) => x.id === pick.trackId)
    const tn = t?.name ?? 'Track'
    trackName = tn
    name = `Along ${tn}`
    getTrackPoints(pick.trackId).then((pts) => {
      line = simplifyToLimit(pts, 3000).map((p) => ({ lat: p.lat, lon: p.lon }))
      box = pointsBox(line, halfWidthM)
      map.fitBounds([[box[0], box[1]], [box[2], box[3]]], { padding: { top: 60, left: 30, right: 60, bottom: 400 }, duration: 600 })
    })
  } else {
    const c = untrack(() => map).getCenter()
    name = `Area near ${c.lat.toFixed(3)}, ${c.lng.toFixed(3)}`
  }

  const shape = $derived<AreaShape>(
    pick.kind === 'track' ? { kind: 'track', box, line, halfWidthM } : { kind: 'box', box },
  )
  const layers = $derived<AreaLayer[]>(
    LAYER_ORDER.filter((id) => choose[id].on).map((id) => ({ id, maxZoom: choose[id].zoom })),
  )

  // Size estimate, worked out a moment after the box stops moving.
  let est: LayerEstimate[] = $state([])
  let estTimer: ReturnType<typeof setTimeout> | undefined
  $effect(() => {
    const s = $state.snapshot(shape) as AreaShape
    const l = $state.snapshot(layers) as AreaLayer[]
    clearTimeout(estTimer)
    estTimer = setTimeout(() => (est = s.kind === 'track' && !s.line?.length ? [] : estimate(s, l)), 150)
  })
  const totalBytes = $derived(est.reduce((n, e) => n + e.bytes, 0))
  const totalTiles = $derived(est.reduce((n, e) => n + e.tiles, 0))
  const tooBig = $derived(est.some((e) => e.tooBig))
  const freeBytes = $derived(offline.quota ? Math.max(0, offline.quota - offline.usage) : 0)
  const outsideUS = $derived(box[2] < -170 || box[0] > -60 || box[3] < 17 || box[1] > 72)
  refreshStorage()

  // ---------- drawing on the map ----------

  let corners: maplibregl.Marker[] = []

  function geo(): GeoJSON.FeatureCollection {
    if (pick.kind === 'track') {
      return {
        type: 'FeatureCollection',
        features: [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: line.map((p) => [p.lon, p.lat]) } }],
      }
    }
    const [w, s, e, n] = box
    return {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] } }],
    }
  }

  /** Line width in pixels that covers the strip's real width at each zoom. */
  function stripWidth(): maplibregl.ExpressionSpecification {
    const lat = (box[1] + box[3]) / 2
    const mPerPx0 = (156543.03 * Math.cos((lat * Math.PI) / 180)) / 2 // 512-px tiles
    const px = (z: number) => Math.max(2, (2 * halfWidthM) / (mPerPx0 / 2 ** z))
    return ['interpolate', ['exponential', 2], ['zoom'], 0, px(0), 22, px(22)]
  }

  function draw() {
    const src = map.getSource(SRC) as GeoJSONSource | undefined
    if (src) src.setData(geo())
    else {
      map.addSource(SRC, { type: 'geojson', data: geo() })
      if (pick.kind === 'box') {
        map.addLayer({ id: FILL, type: 'fill', source: SRC, paint: { 'fill-color': '#2f5d3a', 'fill-opacity': 0.12 } })
        map.addLayer({ id: LINE, type: 'line', source: SRC, paint: { 'line-color': '#2f5d3a', 'line-width': 2, 'line-dasharray': [2, 1] } })
      } else {
        map.addLayer({ id: LINE, type: 'line', source: SRC, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#2f5d3a', 'line-opacity': 0.25, 'line-width': stripWidth() } })
      }
    }
    if (pick.kind === 'track' && map.getLayer(LINE)) map.setPaintProperty(LINE, 'line-width', stripWidth())
    placeCorners()
  }

  function placeCorners() {
    if (pick.kind !== 'box') return
    const [w, s, e, n] = box
    const pts: [number, number][] = [[w, n], [e, n], [e, s], [w, s]]
    if (!corners.length) {
      corners = pts.map((p, i) => {
        const el = document.createElement('div')
        el.className = 'lha-corner'
        el.dataset.testid = `area-corner-${i}`
        const mk = new maplibregl.Marker({ element: el, draggable: true }).setLngLat(p).addTo(map)
        mk.on('drag', () => moveCorner(i, mk.getLngLat()))
        return mk
      })
    } else corners.forEach((mk, i) => mk.setLngLat(pts[i]))
  }

  function moveCorner(i: number, ll: maplibregl.LngLat) {
    let [w, s, e, n] = box
    if (i === 0 || i === 3) w = ll.lng
    else e = ll.lng
    if (i === 0 || i === 1) n = ll.lat
    else s = ll.lat
    box = [Math.min(w, e), Math.min(s, n), Math.max(w, e), Math.max(s, n)]
  }

  $effect(() => {
    void styleGen // base map switched: draw again
    void box
    void line
    void halfWidthM
    untrack(draw)
  })

  $effect(() => {
    if (pick.kind === 'track' && line.length) box = pointsBox(line, halfWidthM)
  })

  function cleanup() {
    corners.forEach((m) => m.remove())
    corners = []
    for (const id of [FILL, LINE]) if (map.getLayer(id)) map.removeLayer(id)
    if (map.getSource(SRC)) map.removeSource(SRC)
  }
  onDestroy(cleanup)

  function useScreen() {
    box = initialBox()
  }

  function close() {
    ui.areaPick = null
  }

  async function start() {
    if (!canUseInternet()) {
      toast('The app is offline. Turn on "Online" on the map first.')
      return
    }
    const area = newArea(name.trim() || 'Map area', $state.snapshot(shape) as AreaShape, $state.snapshot(layers) as AreaLayer[], trackName || undefined)
    try {
      const r = await downloadArea(area)
      if (r === 'done') toast(`Downloaded "${area.name}" (${formatBytes(area.bytes)}).`)
      else if (r === 'cancelled') toast('Download cancelled. Finish it later from the Maps tab.')
      else toast('Some tiles could not be fetched. Finish the download later from the Maps tab.', 6000)
      close()
    } catch (e) {
      toast((e as Error).message, 6000)
    }
  }

  const SHORT: Record<LayerId, string> = {
    ofm: 'Street and trail map',
    dem: 'Hillshading and contours',
    'usgs-topo': 'USGS Topo (US only)',
    'usgs-imagery': 'USGS aerial photos (US only)',
  }
  const unitsKm = (km2: number) => (km2 < 10 ? km2.toFixed(1) : Math.round(km2).toLocaleString())
</script>

<div class="picker" class:folded bind:this={panel} data-testid="area-picker">
  {#if offline.job}
    <div class="row"><strong>Downloading "{offline.job.name}"</strong></div>
    <progress max={offline.job.total || 1} value={offline.job.done}></progress>
    <div class="small muted" data-testid="area-progress">
      {offline.job.phase === 'preparing' ? 'Getting ready…' : `${offline.job.done.toLocaleString()} of ${offline.job.total.toLocaleString()} tiles, ${formatBytes(offline.job.bytes)}`}
      {#if offline.job.failed}, {offline.job.failed} failed{/if}
    </div>
    <button class="btn small" onclick={cancelDownload} data-testid="area-cancel-download">Cancel download</button>
  {:else if folded}
    <div class="row">
      <span class="total" data-testid="area-estimate">About <strong>{formatBytes(totalBytes)}</strong></span>
      <button class="btn primary small" disabled={!layers.length || tooBig || !est.length} onclick={start} data-testid="area-download">Download</button>
      <button class="btn small" onclick={() => fold(false)} data-testid="area-unfold">▴ Options</button>
      <button class="btn small" onclick={close} data-testid="area-close">Cancel</button>
    </div>
    {#if tooBig}<p class="small bad">Too big for one download.</p>{/if}
  {:else}
    <div class="row head">
      <strong>Download an area</strong>
      <button class="btn small" onclick={() => fold(true)} data-testid="area-fold">▾ Hide options</button>
    </div>
    <label class="field">Name <input bind:value={name} data-testid="area-name" /></label>
    {#if pick.kind === 'box'}
      <p class="small muted">Drag the corners to change the area ({unitsKm(boxAreaKm2(box))} km²). <button class="link" onclick={useScreen}>Use the screen</button></p>
    {:else}
      <label class="field small">Strip width along "{trackName}"
        <select bind:value={halfWidthM} data-testid="area-width">
          <option value={250}>250 m each side</option>
          <option value={500}>500 m each side</option>
          <option value={1000}>1 km each side</option>
          <option value={2000}>2 km each side</option>
          <option value={5000}>5 km each side</option>
        </select>
      </label>
    {/if}

    <div class="layers">
      {#each LAYER_ORDER as id (id)}
        {@const def = LAYERS[id]}
        {@const e = est.find((x) => x.id === id)}
        <div class="layer">
          <label title={def.blurb}><input type="checkbox" bind:checked={choose[id].on} data-testid={`area-layer-${id}`} /> {SHORT[id]}</label>
          {#if def.detailChoices.length > 1 && choose[id].on}
            <select bind:value={choose[id].zoom} class="detail" aria-label="Detail">
              {#each def.detailChoices as d}<option value={d.zoom}>{d.label}</option>{/each}
            </select>
          {/if}
          {#if choose[id].on && e}
            <span class="size" class:bad={e.tooBig}>about {formatBytes(e.bytes)}{e.tooBig ? ' — too big' : ''}</span>
          {/if}
        </div>
      {/each}
    </div>

    <div class="total" data-testid="area-estimate">
      About <strong>{formatBytes(totalBytes)}</strong> ({totalTiles.toLocaleString()} tiles, an estimate)
      {#if freeBytes}<span class="muted small">· {formatBytes(freeBytes)} free</span>{/if}
    </div>
    {#if outsideUS && (choose['usgs-topo'].on || choose['usgs-imagery'].on)}<p class="small bad">USGS maps cover the United States only.</p>{/if}
    {#if tooBig}<p class="small bad">Too big for one download. Make the area smaller, choose less detail, or download it in parts.</p>{/if}
    {#if freeBytes && totalBytes > freeBytes}<p class="small bad">Not enough free space on this device.</p>{/if}
    <div class="row">
      <button class="btn primary" disabled={!layers.length || tooBig || !est.length} onclick={start} data-testid="area-download">Download</button>
      <button class="btn" onclick={close} data-testid="area-close">Cancel</button>
    </div>
  {/if}
</div>

<style>
  .picker {
    position: absolute;
    left: 10px;
    right: 10px;
    bottom: 46px;
    max-width: 30rem;
    max-height: 55%;
    overflow-y: auto;
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 10px 12px;
    box-shadow: 0 1px 8px rgba(0, 0, 0, 0.25);
    z-index: 3;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .head { justify-content: space-between; }
  .picker progress { width: 100%; }
  .row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
  .layers { display: flex; flex-direction: column; gap: 4px; }
  .layer { display: flex; align-items: center; flex-wrap: wrap; gap: 2px 6px; }
  .layer label { font-weight: 500; }
  .detail { margin-left: 6px; font-size: 0.85rem; }
  .size { margin-left: 6px; font-size: 0.85rem; }
  .bad { color: #c62828; }
  .small { font-size: 0.82rem; margin: 0; }
  .total { font-size: 0.95rem; }
  .link { background: none; border: none; color: var(--accent); text-decoration: underline; padding: 0; cursor: pointer; font: inherit; }
  :global(.lha-corner) {
    width: 28px;
    height: 28px;
    border-radius: 50%;
    background: #fff;
    border: 3px solid #2f5d3a;
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35);
    cursor: grab;
  }
</style>
