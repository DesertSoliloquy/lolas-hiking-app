<script lang="ts">
  // The map. It stays loaded while other tabs are open, so switching tabs is instant.
  import { onMount } from 'svelte'
  import * as maplibregl from 'maplibre-gl'
  import type { Map as MLMap, ErrorEvent } from 'maplibre-gl'
  import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
  import 'maplibre-gl/dist/maplibre-gl.css'
  import { DEFAULT_CENTER, DEFAULT_ZOOM, MAP_STYLE_URL } from '../config'
  import { settings } from '../settings.svelte'
  import { addTerrain, setContoursVisible, setContourUnits, setHillshadeVisible } from './terrain'

  maplibregl.setWorkerUrl(workerUrl)

  let { visible = true }: { visible?: boolean } = $props()

  let container: HTMLDivElement
  let map: MLMap | undefined = $state()
  let ready = $state(false)
  let loadError = $state('')
  let scale: maplibregl.ScaleControl | undefined
  let builtUnits = settings.units // the units the contours were last drawn in

  const VIEW_KEY = 'lha.mapView.v1'

  function savedView(): { center: [number, number]; zoom: number; bearing: number } {
    try {
      const v = JSON.parse(localStorage.getItem(VIEW_KEY) ?? '')
      if (Array.isArray(v.center) && typeof v.zoom === 'number') return v
    } catch {
      /* first visit */
    }
    return { center: DEFAULT_CENTER, zoom: DEFAULT_ZOOM, bearing: 0 }
  }

  onMount(() => {
    const view = savedView()
    const m = new maplibregl.Map({
      container,
      style: MAP_STYLE_URL,
      center: view.center,
      zoom: view.zoom,
      bearing: view.bearing ?? 0,
      attributionControl: { compact: true },
      maxZoom: 18,
    })
    map = m

    m.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right')
    scale = new maplibregl.ScaleControl({ unit: settings.units, maxWidth: 120 })
    m.addControl(scale, 'bottom-left')

    m.on('load', () => {
      addTerrain(m, settings.units)
      setContoursVisible(m, settings.showContours)
      setHillshadeVisible(m, settings.showHillshade)
      ready = true
    })

    m.on('error', (e: ErrorEvent) => {
      // Show only the first problem, and only before the map has drawn.
      if (!ready && !loadError) loadError = e.error?.message ?? 'The map could not load.'
    })

    m.on('moveend', () => {
      const c = m.getCenter()
      localStorage.setItem(
        VIEW_KEY,
        JSON.stringify({ center: [c.lng, c.lat], zoom: m.getZoom(), bearing: m.getBearing() }),
      )
    })

    // Redraw within a frame when the screen rotates or the window changes size.
    const ro = new ResizeObserver(() => m.resize())
    ro.observe(container)

    return () => {
      ro.disconnect()
      m.remove()
    }
  })

  // React to settings changes.
  $effect(() => {
    const units = settings.units
    if (!map || !ready || units === builtUnits) return
    builtUnits = units
    setContourUnits(map, units)
    setContoursVisible(map, settings.showContours)
    scale?.setUnit(units)
  })
  $effect(() => {
    const on = settings.showContours
    if (map && ready) setContoursVisible(map, on)
  })
  $effect(() => {
    const on = settings.showHillshade
    if (map && ready) setHillshadeVisible(map, on)
  })

  // When the map tab comes back into view, make sure it fills the space.
  $effect(() => {
    if (visible && map) requestAnimationFrame(() => map?.resize())
  })
</script>

<div class="map" bind:this={container} data-testid="map"></div>
{#if loadError && !ready}
  <div class="map-error" role="alert">
    The map could not load. Check your internet connection and reload the page.
    <small>{loadError}</small>
  </div>
{/if}

<style>
  .map {
    position: absolute;
    inset: 0;
  }
  .map-error {
    position: absolute;
    left: 50%;
    top: 40%;
    transform: translate(-50%, -50%);
    max-width: 22rem;
    padding: 1rem 1.25rem;
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 10px;
    text-align: center;
  }
  .map-error small {
    display: block;
    margin-top: 0.5rem;
    color: var(--muted);
  }
</style>
