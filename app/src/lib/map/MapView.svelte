<script lang="ts">
  // The map. It stays loaded while other tabs are open, so switching tabs is instant.
  import { onMount, untrack } from 'svelte'
  import * as maplibregl from 'maplibre-gl'
  import type { Map as MLMap, ErrorEvent } from 'maplibre-gl'
  import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
  import 'maplibre-gl/dist/maplibre-gl.css'
  import { DEFAULT_CENTER, DEFAULT_ZOOM, offlineStyle } from '../config'
  import { loadAreas, offline } from '../offline/downloads.svelte'
  import { isNative } from '../platform'
  import { buildStyle, hasOfflineDem, registerMapProtocols } from '../offline/mapsource'
  import { BASE_MAPS } from '../offline/layers'
  import { land, keptLandFile, loadKeptLand, loadLandIndex, word } from '../land/land.svelte'
  import { landTapLayers, showLand, removeLand } from '../land/landLayer'
  import AreaPicker from '../offline/AreaPicker.svelte'
  import RoutePlanner from '../route/RoutePlanner.svelte'
  import { addStop, route } from '../route/route.svelte'
  import { canUseInternet, saveSettings, settings } from '../settings.svelte'
  import { addTerrain, setContoursVisible, setContourUnits, setHillshadeVisible } from './terrain'
  import { addOverlays, LAYER, setMeasure, setPosition, setRecording, setTarget, setTracks, setWaypoints } from './overlays'
  import MapTools from './MapTools.svelte'
  import { filterTrails, setDeviceTrails, showTrailsLayer, TRAIL_LAYER } from './trailsLayer'
  import { kept, loadKept } from '../trails/keep.svelte'
  import { cellLines, ensureIndexes, entryOf, USES } from '../trails/trails.svelte'
  import { data, getTrackPoints, blankWaypoint } from '../data/store.svelte'
  import { toast, ui } from '../ui/state.svelte'
  import { openNewWaypoint, openTrack, openWaypoint } from '../ui/editors.svelte'
  import { gps, recorder } from '../gps/gps.svelte'
  import { compass, trueHeading } from '../gps/compass.svelte'
  import { walk } from '../gps/walk.svelte'
  import { simplifyToLimit } from '../geo/geo'
  import { terrainElevation } from '../geo/elevation'
  import type { Track } from '../data/types'

  maplibregl.setWorkerUrl(workerUrl)

  let { visible = true }: { visible?: boolean } = $props()

  let container: HTMLDivElement
  let map: MLMap | undefined = $state()
  let ready = $state(false)
  /** Bumped each time the base map changes (our layers are added again), so they are redrawn. */
  let styleGen = $state(0)
  let terrainOk = false
  let startStep = $state('starting')
  /** Map centre, kept up to date, for the "nothing downloaded here" hint. */
  let center: [number, number] | null = $state(null)
  /** Offline only: '' (all fine), 'none' (nothing downloaded here) or the maps downloaded here when the shown one is not. */
  const offlineHint = $derived.by((): string => {
    if (!ready || canUseInternet() || !center) return ''
    const [lon, lat] = center
    const here = offline.areas.filter((a) => lon >= a.box[0] && lon <= a.box[2] && lat >= a.box[1] && lat <= a.box[3])
    if (!here.length) return settings.offlineHintHidden ? '' : 'none'
    const ids = new Set(here.flatMap((a) => a.layers.map((l) => l.id)))
    if (ids.has(settings.baseMap)) return ''
    const names = BASE_MAPS.filter((b) => ids.has(b.id)).map((b) => b.label)
    return names.length ? names.join(' or ') : 'none'
  })
  /** Close the offline note. The "nothing downloaded here" one stays closed (turn it back on in Settings). */
  let hintClosed = $state('')
  function hideOfflineHint() {
    if (offlineHint === 'none') {
      settings.offlineHintHidden = true
      saveSettings()
    } else hintClosed = offlineHint
  }
  function goOnline() {
    settings.online = true
    saveSettings()
    location.reload()
  } // hillshading and contours available (online, or heights downloaded)
  let loadError = $state('')
  let scale: maplibregl.ScaleControl | undefined
  let builtUnits = settings.units // the units the contours were last drawn in

  const VIEW_KEY = 'lha.mapView.v1'
  // Read now: the address bar is tidied up before the map finishes starting.
  const TEST_MODE = location.search.includes('test')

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
    registerMapProtocols()
    let m: MLMap | undefined
    let ro: ResizeObserver | undefined
    let gone = false
    // If the map has not started after 20 seconds, say so and where it stopped.
    const watchdog = setTimeout(() => {
      if (!ready && !loadError) loadError = `The map did not start (stopped at: ${startStep}).`
    }, 20_000)
    ;(async () => {
      try {
        startStep = 'checking downloaded heights'
        try {
          terrainOk = canUseInternet() || (await hasOfflineDem())
        } catch {
          terrainOk = canUseInternet()
        }
        // Offline (phone apps): only downloaded map areas are drawn; nothing is fetched.
        startStep = 'preparing the map style'
        let style: maplibregl.StyleSpecification
        try {
          style = await buildStyle(settings.baseMap)
        } catch (e) {
          console.warn('Map style failed, using the plain one:', e)
          style = offlineStyle()
        }
        if (gone) return
        startStep = 'starting the map (WebGL)'
        m = createMap(style)
        startStep = 'loading the map style'
        ro = new ResizeObserver(() => m?.resize())
        ro.observe(container)
      } catch (e) {
        loadError = `${startStep}: ${(e as Error)?.message ?? e}`
      }
    })()
    loadAreas().catch(() => {})
    loadKept().catch(() => {})
    loadKeptLand().catch(() => {})
    return () => {
      clearTimeout(watchdog)
      gone = true
      ro?.disconnect()
      m?.remove()
    }
  })

  // US trails on the map: from the server when online, from kept states when offline.
  const trailsMode = (): 'online' | 'device' | 'off' => (canUseInternet() ? 'online' : kept.states.length ? 'device' : 'off')
  let shownSquares = ''
  async function refreshDeviceTrails(m: MLMap) {
    if (m.getZoom() < 9) {
      if (shownSquares) setDeviceTrails(m, { type: 'FeatureCollection', features: [] })
      shownSquares = ''
      return
    }
    const b = m.getBounds()
    // The view's half-degree squares plus one ring (a trail sits in the square of its middle).
    const keys: string[] = []
    for (let x = Math.floor(b.getWest() * 2) - 1; x <= Math.floor(b.getEast() * 2) + 1; x++)
      for (let y = Math.floor(b.getSouth() * 2) - 1; y <= Math.floor(b.getNorth() * 2) + 1; y++) keys.push(`${x}_${y}`)
    const have = new Set(kept.states.flatMap((st) => st.squares))
    const want = keys.filter((k) => have.has(k)).slice(0, 30)
    const sig = want.join(',')
    if (sig === shownSquares) return
    shownSquares = sig
    await ensureIndexes()
    const features: GeoJSON.Feature[] = []
    for (const k of want) {
      const cell = await cellLines(k).catch(() => ({}) as Record<string, [number, number][][]>)
      for (const [id, lines] of Object.entries(cell)) {
        const e = entryOf(id)
        const props: Record<string, string | number> = { id, name: e?.n ?? '' }
        for (const u of USES) if (e && e.u & u.bit) props[u.letter] = 1
        features.push({ type: 'Feature', properties: props, geometry: { type: 'MultiLineString', coordinates: lines } })
      }
    }
    if (shownSquares === sig) setDeviceTrails(m, { type: 'FeatureCollection', features })
  }

  const placing = () => ui.mapMode === 'add' || ui.mapMode === 'route' || ui.mapMode === 'area'

  // USGS Topo has its own contours and shading, so ours are hidden on it.
  const ownTerrain = (on: boolean) => on && settings.baseMap !== 'usgs-topo'

  function addOurLayers(m: MLMap) {
    if (terrainOk) {
      addTerrain(m, settings.units)
      builtUnits = settings.units
      setContoursVisible(m, ownTerrain(settings.showContours))
      setHillshadeVisible(m, ownTerrain(settings.showHillshade))
    }
    addOverlays(m)
    showTrailsLayer(m, settings.showTrails && trailsMode() !== 'off', trailsMode() === 'device' ? 'device' : 'online')
    shownSquares = ''
    if (trailsMode() === 'device') refreshDeviceTrails(m)
  }

  // Switching between Map, Topo and Photo replaces the base map, then puts our layers back.
  let shownBase = settings.baseMap
  $effect(() => {
    const base = settings.baseMap
    if (!map || !ready || base === shownBase) return
    shownBase = base
    const m = map
    buildStyle(base).then((style) => m.setStyle(style, { diff: false }))
  })

  function createMap(style: maplibregl.StyleSpecification): MLMap {
    const view = savedView()
    const m = new maplibregl.Map({
      container,
      style,
      center: view.center,
      zoom: view.zoom,
      bearing: view.bearing ?? 0,
      attributionControl: { compact: true },
      maxZoom: 18,
    })
    map = m

    m.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right')
    m.addControl(meControl(), 'top-right')
    m.on('dragstart', () => (followMe = false)) // moving the map by hand stops following
    scale = new maplibregl.ScaleControl({ unit: settings.units, maxWidth: 120 })
    m.addControl(scale, 'bottom-left')

    // Fires when the map first loads and again after every base-map switch.
    m.on('style.load', () => {
      addOurLayers(m)
      ready = true
      styleGen++
    })

    m.on('click', (e) => onClick(m, e.point, e.lngLat))

    // Hook for the automated browser tests only (address ending in ?test).
    if (TEST_MODE) {
      ;(window as unknown as Record<string, unknown>).__lhaDots = () =>
        data.waypoints.slice(0, 2).map((w) => m.project([w.lon, w.lat]))
      ;(window as unknown as Record<string, unknown>).__lhaMap = m
    }
    for (const layer of [LAYER.waypoints, LAYER.tracks, TRAIL_LAYER.line]) {
      // While placing a waypoint or planning a route, the crosshair stays: a tap places, it never opens.
      m.on('mouseenter', layer, () => (m.getCanvas().style.cursor = placing() ? 'crosshair' : 'pointer'))
      m.on('mouseleave', layer, () => (m.getCanvas().style.cursor = placing() ? 'crosshair' : ''))
    }

    // On a computer, hovering over a waypoint, track or trail shows its name.
    // (On a phone, track names are written along the lines when zoomed in, and a tap opens it.)
    if (matchMedia('(hover: hover)').matches) {
      const tip = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 12, className: 'lha-tip' })
      m.on('mousemove', (e) => {
        if (placing()) return tip.remove() // no name pop-ups while placing a waypoint or a route point
        const layers = [LAYER.waypoints, LAYER.tracks, TRAIL_LAYER.line].filter((l) => m.getLayer(l))
        const r = 6
        const f = m.queryRenderedFeatures([[e.point.x - r, e.point.y - r], [e.point.x + r, e.point.y + r]], { layers })[0]
        const name = f ? String(f.properties.name || (f.layer.id === TRAIL_LAYER.line ? 'Unnamed trail' : '')) : ''
        if (name) tip.setLngLat(e.lngLat).setText(name).addTo(m)
        else tip.remove()
      })
      m.on('mouseout', () => tip.remove())
    }

    m.on('error', (e: ErrorEvent) => {
      // Show only the first problem, and only before the map has drawn.
      if (!ready && !loadError) loadError = e.error?.message ?? 'The map could not load.'
    })

    m.on('load', () => (ui.mapCenter = center = [m.getCenter().lng, m.getCenter().lat]))
    m.on('moveend', (e) => {
      if ((e as { lhaTurn?: boolean }).lhaTurn) return // the compass turning the map: nothing moved
      if (settings.showTrails && trailsMode() === 'device') refreshDeviceTrails(m)
      const c = m.getCenter()
      ui.mapCenter = center = [c.lng, c.lat]
      localStorage.setItem(
        VIEW_KEY,
        JSON.stringify({ center: [c.lng, c.lat], zoom: m.getZoom(), bearing: compass.turnMap ? 0 : m.getBearing() }),
      )
    })

    return m
  }

  // React to settings changes.
  $effect(() => {
    const units = settings.units
    void styleGen
    scale?.setUnit(units)
    if (!map || !ready || units === builtUnits || !terrainOk) return
    builtUnits = units
    setContourUnits(map, units)
    setContoursVisible(map, ownTerrain(settings.showContours))
  })
  $effect(() => {
    const on = ownTerrain(settings.showContours)
    void styleGen
    if (map && ready) setContoursVisible(map, on)
  })
  $effect(() => {
    const on = ownTerrain(settings.showHillshade)
    void styleGen
    if (map && ready) setHillshadeVisible(map, on)
  })

  // ---------- our overlays ----------

  function hit(m: MLMap, point: { x: number; y: number }, layer: string) {
    const r = 10
    return m.queryRenderedFeatures([[point.x - r, point.y - r], [point.x + r, point.y + r]], { layers: [layer] })[0]
  }

  async function onClick(m: MLMap, point: { x: number; y: number }, ll: { lng: number; lat: number }) {
    if (ui.mapMode === 'route') {
      addStop(ll.lng, ll.lat)
      return
    }
    const wf = hit(m, point, LAYER.waypoints)
    if (ui.mapMode === 'area') {
      // A tap on a waypoint uses the waypoint's exact position (survey corners, for example).
      const w = wf ? data.waypoints.find((x) => x.id === wf.properties.id) : undefined
      ui.areaDraft = [...ui.areaDraft, w ? { lat: w.lat, lon: w.lon } : { lat: ll.lat, lon: ll.lng }]
      return
    }
    if (ui.mapMode === 'measure') {
      if (!wf) return
      const id = wf.properties.id as string
      ui.measure = ui.measure.length >= 2 ? [id] : ui.measure[0] === id ? ui.measure : [...ui.measure, id]
      if (ui.measure.length === 2) ui.mapMode = 'browse'
      return
    }
    if (ui.mapMode === 'add') {
      ui.mapMode = 'browse'
      const draft = blankWaypoint(ll.lat, ll.lng, { eleSource: 'none' })
      openNewWaypoint(draft)
      const ele = await terrainElevation(ll.lat, ll.lng)
      // Fill in the ground height if the editor is still open on this draft.
      const { editors } = await import('../ui/editors.svelte')
      if (ele != null && editors.waypoint?.id === draft.id && editors.waypoint.ele == null) {
        editors.waypoint.ele = ele
        editors.waypoint.eleSource = 'terrain'
      }
      return
    }
    if (wf) return openWaypoint(wf.properties.id as string)
    const tf = hit(m, point, LAYER.tracks)
    if (tf) return openTrack(tf.properties.id as string)
    const trail = settings.showTrails && m.getLayer(TRAIL_LAYER.line) ? hit(m, point, TRAIL_LAYER.line) : undefined
    if (trail) {
      ui.openTrail = trail.properties.id as string
      return
    }
    if (settings.showLand) showLandInfo(m, point, ll)
  }

  // Tap on public land: who manages it and what it is, for every area under the tap.
  let landPopup: maplibregl.Popup | undefined
  function showLandInfo(m: MLMap, point: { x: number; y: number }, ll: { lng: number; lat: number }) {
    landPopup?.remove()
    const layers = landTapLayers(m)
    if (!layers.length) return
    const feats = m.queryRenderedFeatures([point.x, point.y], { layers })
    const seen = new Set<string>()
    const rows: string[] = []
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
    // Designations (wilderness...) first, then who owns or manages the ground.
    feats.sort((a, b) => (a.properties.cls === 'Designation' ? 0 : 1) - (b.properties.cls === 'Designation' ? 0 : 1))
    for (const f of feats) {
      const p = f.properties
      const key = `${p.name}|${p.cls}|${p.mgr}`
      if (seen.has(key)) continue
      seen.add(key)
      const kind = word('des', p.des)
      const mgr = word('mgr', p.mgr) || word('mtype', p.mtype)
      const acc = word('access', p.access)
      const acres = typeof p.acres === 'number' && p.acres > 0 ? `${Math.round(p.acres).toLocaleString()} acres` : ''
      rows.push(`<div class="lha-land-row"><strong>${esc(String(p.name || kind || 'Unnamed area'))}</strong><br>${esc([kind, mgr].filter(Boolean).join(' · '))}${acc ? `<br><span class="lha-land-acc">${esc(acc)}</span>` : ''}${acres ? `<br><span class="lha-land-small">${acres}</span>` : ''}</div>`)
      if (rows.length >= 5) break
    }
    const html = rows.length
      ? rows.join('') + '<div class="lha-land-small">Boundaries are approximate (USGS PAD-US). Check signs and the land manager.</div>'
      : '<div class="lha-land-row">No public land recorded here. It may be private: ask before you cross.</div><div class="lha-land-small">USGS PAD-US. Approximate.</div>'
    landPopup = new maplibregl.Popup({ maxWidth: '280px', className: 'lha-land-pop' }).setLngLat([ll.lng, ll.lat]).setHTML(html).addTo(m)
  }

  // Public land: from the server when online, from kept states when offline.
  $effect(() => {
    const on = settings.showLand
    void styleGen
    void land.gen
    void land.kept.length
    const m = map
    if (!m || !ready) return
    untrack(async () => {
      if (!on) {
        removeLand(m)
        landPopup?.remove()
        return
      }
      if (canUseInternet()) {
        showLand(m, 'online')
        if (!land.index) loadLandIndex().catch(() => {}) // the words for the codes
      }
      else {
        const files: { code: string; bytes: Uint8Array }[] = []
        for (const k of land.kept) {
          const b = await keptLandFile(k.code)
          if (b) files.push({ code: k.code, bytes: b })
        }
        showLand(m, 'device', files)
      }
    })
  })

  // US trails: add or remove the layer, and keep its filters in step.
  $effect(() => {
    const on = settings.showTrails
    void styleGen
    void kept.states.length
    if (map && ready) {
      const mode = trailsMode()
      showTrailsLayer(map, on && mode !== 'off', mode === 'device' ? 'device' : 'online')
      shownSquares = ''
      if (on && mode === 'device') refreshDeviceTrails(map)
    }
  })
  $effect(() => {
    const on = settings.showTrails
    const use = settings.trailUse
    const solo = ui.soloTrail
    const picked = ui.openTrail
    void styleGen
    if (map && ready && on) filterTrails(map, use, solo, picked)
  })

  $effect(() => {
    if (map) map.getCanvas().style.cursor = ui.mapMode === 'add' || ui.mapMode === 'route' ? 'crosshair' : ''
  })

  $effect(() => {
    const wpts = data.waypoints
    const picked = ui.measure
    void styleGen
    if (!map || !ready) return
    setWaypoints(map, wpts, picked)
    const a = wpts.find((w) => w.id === picked[0]) ?? null
    const b = wpts.find((w) => w.id === picked[1]) ?? null
    setMeasure(map, a, b)
  })

  // "Walk here": the line from you to the chosen waypoint.
  $effect(() => {
    const to = data.waypoints.find((w) => w.id === walk.id) ?? null
    const from = gps.fix
    void styleGen
    if (map && ready) setTarget(map, from, to)
  })

  // Tracks are drawn from simplified copies: every point is kept in storage,
  // but at most 5,000 per track are drawn, so huge files stay smooth.
  // A copy is remade whenever the stored points are read afresh (they arrive after the track
  // itself when syncing), which gives a new array.
  const drawCache = new Map<string, { raw: unknown; pts: { lat: number; lon: number }[] }>()
  let drawRun = 0
  $effect(() => {
    const tracks = data.tracks
    const solo = ui.soloTrack
    void data.pointsVersion
    void styleGen
    if (!map || !ready) return
    const m = map
    const shown = solo ? tracks.filter((t) => t.id === solo) : tracks
    const run = ++drawRun
    Promise.all(
      shown.map(async (t: Track) => {
        const raw = await getTrackPoints(t.id)
        const c = drawCache.get(t.id)
        if (c && c.raw === raw) return { track: t, points: c.pts }
        const pts = simplifyToLimit(raw, 5000)
        drawCache.set(t.id, { raw, pts })
        return { track: t, points: pts }
      }),
    ).then((list) => {
      if (run === drawRun) setTracks(m, list) // not if a newer redraw has started meanwhile
    })
  })

  // ----- "Go to my location": centre on the GPS position, then keep following it until
  // the map is dragged. Works with the phone GPS and with the simulator.
  let followMe = $state(false)
  let meBtn: HTMLButtonElement | null = null

  function goToMe() {
    const f = gps.fix
    if (!f || !map) {
      toast(gps.source === 'none' ? 'Turn on GPS first.' : 'No GPS reading yet.')
      return
    }
    followMe = true
    map.easeTo({ center: [f.lon, f.lat], zoom: Math.max(map.getZoom(), 15), duration: 600 })
  }

  function meControl(): maplibregl.IControl {
    let box: HTMLDivElement
    return {
      onAdd() {
        box = document.createElement('div')
        box.className = 'maplibregl-ctrl maplibregl-ctrl-group'
        const b = document.createElement('button')
        b.type = 'button'
        b.className = 'lha-me'
        b.title = 'Go to my location'
        b.setAttribute('aria-label', 'Go to my location')
        b.dataset.testid = 'go-me'
        b.innerHTML =
          '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="12" cy="12" r="4" fill="currentColor"/>' +
          '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2"/>' +
          '<path d="M12 1v4M12 19v4M1 12h4M19 12h4" stroke="currentColor" stroke-width="2"/></svg>'
        b.onclick = goToMe
        meBtn = b
        box.appendChild(b)
        return box
      },
      onRemove() {
        box.remove()
        meBtn = null
      },
    }
  }

  $effect(() => {
    const on = followMe // read first, so the effect always depends on it
    meBtn?.classList.toggle('on', on)
  })

  // Compass, "turn the map": the way the device points is at the top of the screen, so a waypoint
  // shown above your dot is straight ahead. Starts centred on you; dragging the map stops the centring.
  $effect(() => {
    const m = map
    if (!compass.turnMap || !m || !ready) return
    untrack(() => {
      const f = gps.fix
      if (!f) return
      followMe = true
      m.easeTo({ center: [f.lon, f.lat], duration: 500 })
    })
    // Never turn while a finger is on the map: it would cancel the pinch or drag.
    const box = m.getCanvasContainer()
    let touching = false
    const down = () => (touching = true)
    const up = (e: Event) => (touching = 'touches' in e && (e as TouchEvent).touches.length > 0)
    box.addEventListener('touchstart', down, { passive: true })
    box.addEventListener('mousedown', down)
    window.addEventListener('touchend', up)
    window.addEventListener('touchcancel', up)
    window.addEventListener('mouseup', up)
    // Every turn redraws the whole map, which is hard work for a slow phone. So: leave it alone
    // until the heading is well off, turn in a few steps (never more than ten a second), and not at
    // all while another tab or another app is showing.
    let turning = false
    const timer = setInterval(() => {
      if (touching || !visible || document.hidden || m.isMoving()) return
      const c = m.getCenter()
      const h = trueHeading(gps.fix?.lat ?? c.lat, gps.fix?.lon ?? c.lng)
      if (h == null) return
      const diff = ((((h - m.getBearing()) % 360) + 540) % 360) - 180 // the short way round
      if (Math.abs(diff) > 5) turning = true
      else if (Math.abs(diff) < 1.5) turning = false
      if (turning) m.setBearing(m.getBearing() + diff * 0.5, { lhaTurn: true })
    }, 100)
    return () => {
      clearInterval(timer)
      box.removeEventListener('touchstart', down)
      box.removeEventListener('mousedown', down)
      window.removeEventListener('touchend', up)
      window.removeEventListener('touchcancel', up)
      window.removeEventListener('mouseup', up)
      m.easeTo({ bearing: 0, duration: 500 }) // back to north up
    }
  })

  // Each new reading moves the map along, unless it is still flying there.
  $effect(() => {
    const f = gps.fix
    untrack(() => {
      if (!f) followMe = false
      else if (followMe && map && !map.isMoving()) map.easeTo({ center: [f.lon, f.lat], duration: 500 })
    })
  })

  // The wedge on your dot, in steps of 5 degrees: the map is only redrawn when it really moves.
  const arrowHeading = $derived.by(() => {
    const h = compass.on && gps.fix ? trueHeading(gps.fix.lat, gps.fix.lon) : null
    return h == null ? null : (Math.round(h / 5) * 5) % 360
  })
  $effect(() => {
    const f = gps.fix
    const h = arrowHeading
    void styleGen
    if (map && ready) setPosition(map, f, h)
  })

  // Phone GPS: move the map to you when the first reading arrives.
  let centeredOnGps = false
  $effect(() => {
    const f = gps.fix
    if (gps.source !== 'device') centeredOnGps = false
    else if (f && map && !centeredOnGps) {
      centeredOnGps = true
      map.flyTo({ center: [f.lon, f.lat], zoom: Math.max(map.getZoom(), 14) })
    }
  })

  $effect(() => {
    const pts = recorder.points
    void pts.length
    void styleGen
    if (map && ready) setRecording(map, pts.length > 5000 ? simplifyToLimit($state.snapshot(pts), 5000) : $state.snapshot(pts))
  })

  $effect(() => {
    const f = ui.flyTo
    if (!f || !map) return
    followMe = false // asked to look somewhere else
    if (f.bbox) {
      const [w, s, e, n] = f.bbox
      if (w === e && s === n) map.flyTo({ center: [w, s], zoom: 15 })
      else {
        // Keep the ends clear of the buttons at the top and the boxes at the bottom.
        const tall = map.getContainer().clientHeight
        const padding = walk.id ? { top: Math.min(180, tall * 0.25), bottom: Math.min(260, tall * 0.35), left: 50, right: 60 } : 50
        map.fitBounds([[w, s], [e, n]], { padding, maxZoom: 16, duration: 800 })
      }
    } else if (f.center) map.flyTo({ center: f.center, zoom: f.zoom ?? 15 })
  })

  // The area being drawn: its outline so far and its corners.
  $effect(() => {
    const pts = ui.areaDraft
    const drawing = ui.mapMode === 'area'
    void styleGen
    const m = map
    if (!m || !ready) return
    untrack(() => {
      const ID = 'lha-area-draft'
      const coords = pts.map((p) => [p.lon, p.lat])
      const fc: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features: !drawing ? [] : [
          ...(coords.length >= 3 ? [{ type: 'Feature' as const, properties: {}, geometry: { type: 'Polygon' as const, coordinates: [[...coords, coords[0]]] } }] : []),
          ...(coords.length === 2 ? [{ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: coords } }] : []),
          ...coords.map((c) => ({ type: 'Feature' as const, properties: {}, geometry: { type: 'Point' as const, coordinates: c } })),
        ],
      }
      const src = m.getSource(ID) as maplibregl.GeoJSONSource | undefined
      if (src) src.setData(fc)
      else {
        m.addSource(ID, { type: 'geojson', data: fc })
        m.addLayer({ id: ID + '-fill', type: 'fill', source: ID, filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': '#8a4fd1', 'fill-opacity': 0.15 } })
        m.addLayer({ id: ID + '-line', type: 'line', source: ID, filter: ['!=', ['geometry-type'], 'Point'], paint: { 'line-color': '#8a4fd1', 'line-width': 3, 'line-dasharray': [2, 1] } })
        m.addLayer({ id: ID + '-pts', type: 'circle', source: ID, filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 6, 'circle-color': '#fff', 'circle-stroke-color': '#8a4fd1', 'circle-stroke-width': 3 } })
      }
    })
  })

  // A typed position ("Go to coordinates"): a pin until you tap it.
  let goMarker: maplibregl.Marker | undefined
  $effect(() => {
    const p = ui.goToMark
    const m = map
    untrack(() => {
      goMarker?.remove()
      goMarker = undefined
      if (!p || !m) return
      const el = document.createElement('div')
      el.className = 'lha-goto-pin'
      el.dataset.testid = 'goto-pin'
      el.title = 'Tap to remove'
      el.addEventListener('click', (e) => {
        e.stopPropagation()
        ui.goToMark = null
      })
      goMarker = new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat(p).addTo(m)
    })
  })

  // When the map tab comes back into view, draw it again. Do NOT call resize() here: it rebuilds the
  // whole drawing surface, which flickers on weaker phones when tabs are tapped quickly. The hidden
  // map keeps its size, and real size changes are picked up by the ResizeObserver above.
  $effect(() => {
    if (visible && map) map.triggerRepaint()
  })
</script>

<div class="map" bind:this={container} data-testid="map"></div>
{#if ready}<MapTools />{/if}
{#if ready && map && ui.areaPick}<AreaPicker {map} {styleGen} />{/if}
{#if ready && map && route.active}<RoutePlanner {map} {styleGen} />{/if}
{#if loadError && !ready}
  <div class="map-error" role="alert" data-testid="map-error">
    The map could not load.{isNative ? '' : ' Check your internet connection and reload the page.'}
    <small>{loadError}</small>
    <small>Please send a screenshot of this message.</small>
    {#if isNative && !settings.online}<button class="btn small" onclick={goOnline}>Go online and try again</button>{/if}
  </div>
{/if}
{#if offlineHint && offlineHint !== hintClosed && !ui.areaPick && !route.active}
  <div class="offline-hint" data-testid="offline-hint">
    <button class="hint-close" aria-label="Close" title="Close" onclick={hideOfflineHint} data-testid="offline-hint-close">✕</button>
    {#if offlineHint === 'none'}
      Offline: no map downloaded here. Tap <strong>⨯ Offline</strong> to go online, or download areas in the Maps tab.
    {:else}
      Offline: this map was not downloaded here. Switch to <strong>{offlineHint}</strong> with the Map / Topo / Photo button.
    {/if}
  </div>
{/if}

<style>
  :global(.lha-me) { display: flex; align-items: center; justify-content: center; color: #333; }
  :global(.lha-me.on) { color: #2f6fd6; }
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
  .offline-hint {
    position: absolute;
    left: 50%;
    top: 40%;
    transform: translate(-50%, -50%);
    max-width: 20rem;
    padding: 0.6rem 0.9rem;
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 10px;
    text-align: center;
    font-size: 0.9rem;
    pointer-events: none;
    opacity: 0.92;
    padding-right: 2rem;
  }
  .hint-close {
    position: absolute;
    top: 2px;
    right: 2px;
    pointer-events: auto;
    background: none;
    border: none;
    color: inherit;
    font-size: 1.1rem;
    width: 2rem;
    height: 2rem;
    cursor: pointer;
  }
  .map-error small {
    display: block;
    margin-top: 0.5rem;
    color: var(--muted);
  }
  :global(.lha-land-pop .maplibregl-popup-content) { font-size: 0.85rem; line-height: 1.35; padding: 10px 30px 8px 14px; }
  :global(.lha-land-row) { margin-bottom: 6px; }
  :global(.lha-land-acc) { color: var(--accent); }
  :global(.lha-land-small) { color: var(--muted); font-size: 0.75rem; }
  :global(.lha-goto-pin) {
    width: 26px;
    height: 36px;
    cursor: pointer;
    background: no-repeat center / contain url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 26 36'%3E%3Cpath d='M13 35C13 35 2 21 2 13a11 11 0 0122 0c0 8-11 22-11 22z' fill='%238a4fd1' stroke='white' stroke-width='2'/%3E%3Ccircle cx='13' cy='13' r='4' fill='white'/%3E%3C/svg%3E");
  }
</style>
