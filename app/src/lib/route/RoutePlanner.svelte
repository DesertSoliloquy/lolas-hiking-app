<script lang="ts">
  // The route being planned, drawn on the map, with its panel (distance, Undo, Save).
  import type { Map as MLMap, GeoJSONSource } from 'maplibre-gl'
  import { onDestroy, untrack } from 'svelte'
  import { endRoute, route, routeLength, routeLine, saveRoute, undoStop } from './route.svelte'
  import { fmtDistanceBoth } from '../geo/format'
  import { toast } from '../ui/state.svelte'
  import { openTrack } from '../ui/editors.svelte'

  let { map, styleGen }: { map: MLMap; styleGen: number } = $props()

  const SRC = 'lha-route'
  const LINE = 'lha-route-line'
  const STOPS = 'lha-route-stops'
  let name = $state('')

  function geo(): GeoJSON.FeatureCollection {
    const line = routeLine()
    return {
      type: 'FeatureCollection',
      features: [
        ...(line.length > 1 ? [{ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: line } }] : []),
        ...route.stops.map((p, i) => ({ type: 'Feature' as const, properties: { i }, geometry: { type: 'Point' as const, coordinates: p } })),
      ],
    }
  }

  function draw() {
    const src = map.getSource(SRC) as GeoJSONSource | undefined
    if (src) return src.setData(geo())
    map.addSource(SRC, { type: 'geojson', data: geo() })
    map.addLayer({ id: LINE, type: 'line', source: SRC, filter: ['==', ['geometry-type'], 'LineString'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#8a4fd1', 'line-width': 4, 'line-dasharray': [2, 1] } })
    map.addLayer({ id: STOPS, type: 'circle', source: SRC, filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 6, 'circle-color': '#fff', 'circle-stroke-color': '#8a4fd1', 'circle-stroke-width': 3 } })
  }

  $effect(() => {
    void styleGen
    void route.stops
    void route.legs
    untrack(draw)
  })

  onDestroy(() => {
    for (const id of [STOPS, LINE]) if (map.getLayer(id)) map.removeLayer(id)
    if (map.getSource(SRC)) map.removeSource(SRC)
  })

  const length = $derived((void route.legs, routeLength()))

  async function save() {
    try {
      const id = await saveRoute(name)
      toast('Route saved in "Planned routes".')
      openTrack(id)
    } catch (e) {
      toast((e as Error).message)
    }
  }
</script>

<div class="planner" data-testid="route-planner">
  <div class="row">
    <strong>Plan a route</strong>
    <span data-testid="route-length">{route.stops.length > 1 ? fmtDistanceBoth(length) : ''}</span>
    {#if route.busy}<span class="spin" aria-label="Working"></span>{/if}
  </div>
  <label class="small"><input type="checkbox" bind:checked={route.followTrails} data-testid="route-follow" /> Follow US trails between points</label>
  {#if route.note}<div class="small muted" data-testid="route-note">{route.note}</div>{/if}
  {#if route.stops.length > 1}
    <input bind:value={name} placeholder="Route name" data-testid="route-name" />
  {/if}
  <div class="row">
    <button class="btn small" onclick={undoStop} disabled={!route.stops.length || route.busy} data-testid="route-undo">Undo</button>
    <button class="btn small primary" onclick={save} disabled={route.stops.length < 2 || route.busy} data-testid="route-save">Save</button>
    <button class="btn small" onclick={endRoute} data-testid="route-cancel">Cancel</button>
  </div>
</div>

<style>
  .planner {
    position: absolute;
    left: 10px;
    right: 10px;
    bottom: 46px;
    max-width: 26rem;
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 8px 12px;
    box-shadow: 0 1px 8px rgba(0, 0, 0, 0.25);
    z-index: 3;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .small { font-size: 0.85rem; }
</style>
