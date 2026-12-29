<script lang="ts">
  // Buttons and live panels floating over the map.
  import { flyToPoint, ui, toast } from '../ui/state.svelte'
  import { blankTrack, blankWaypoint, data, saveTrack } from '../data/store.svelte'
  import { settings, saveSettings } from '../settings.svelte'
  import { isNative } from '../platform'
  import { openNewWaypoint, openTrack } from '../ui/editors.svelte'
  import Modal from '../ui/Modal.svelte'
  import { confirmDialog } from '../ui/dialogs.svelte'
  import {
    AVERAGE_INTERVAL, averagedWaypoint, averaging, cancelAveraging, currentSpeed, gps, hereWaypoint,
    recorder, startAveraging, startRecording, stopRecording, travelHeading, abandonRecording,
    startDeviceGps, stopDeviceGps, openLocationSettings,
  } from '../gps/gps.svelte'
  import { compass, compassAvailable, cycleCompass, declination, magneticHeading, trueHeading } from '../gps/compass.svelte'
  import { bearing, compassPoint, distance, polygonArea } from '../geo/geo'
  import { fmtArea, fmtDistance, fmtDistanceBoth, fmtDuration, fmtElevation, fmtPosition, fmtSpeedBoth, parsePosition } from '../geo/format'
  import { BASE_MAPS } from '../offline/layers'
  import { stopWalk, turnWords, walk } from '../gps/walk.svelte'
  import { endRoute, route, startRoute } from '../route/route.svelte'
  import { follow, OFF_ROUTE_M, stopFollowing, update as updateFollow } from '../route/follow.svelte'

  // Following a route: recompute on every GPS reading.
  $effect(() => {
    void gps.fix
    void follow.trackId
    updateFollow()
  })

  // Map / Topo / Photo: each tap shows the next base map.
  function nextBase() {
    const i = BASE_MAPS.findIndex((b) => b.id === settings.baseMap)
    settings.baseMap = BASE_MAPS[(i + 1) % BASE_MAPS.length].id
    saveSettings()
  }
  const baseLabel = $derived(BASE_MAPS.find((b) => b.id === settings.baseMap)?.label ?? 'Map')

  // ----- phone apps: GPS and Online switches -----
  async function toggleGps() {
    if (gps.source === 'device') {
      if (recorder.active) {
        const ok = await confirmDialog({ title: 'Turn GPS off?', message: 'The track being recorded will be stopped and saved.', confirmLabel: 'Turn off' })
        if (ok !== true) return
      }
      await stopDeviceGps()
      settings.deviceGps = false
    } else {
      settings.deviceGps = true
      await startDeviceGps()
    }
    saveSettings()
  }

  async function toggleOnline() {
    const goingOnline = !settings.online
    const ok = await confirmDialog(
      goingOnline
        ? {
            title: 'Go online?',
            message: 'The app will download map pictures, terrain and trails from the internet as you move the map. This uses mobile data when you are not on Wi-Fi. Nothing about you is sent.',
            confirmLabel: 'Go online',
          }
        : { title: 'Go offline?', message: 'The app will stop using the internet. You will see your downloaded maps, waypoints and tracks. Where no map is downloaded, the background is plain.', confirmLabel: 'Go offline' },
    )
    if (ok !== true) return
    settings.online = goingOnline
    saveSettings()
    if (recorder.active) {
      toast(goingOnline ? 'Online. The map changes after this track is saved.' : 'Offline. The map changes after this track is saved.')
      return
    }
    location.reload() // the map is rebuilt with or without internet sources
  }

  // Turn the phone's GPS back on if it was on when the app was closed.
  $effect(() => {
    if (isNative && settings.deviceGps && gps.source === 'none') void startDeviceGps()
  })

  const measured = $derived.by(() => {
    if (ui.measure.length !== 2) return null
    const a = data.waypoints.find((w) => w.id === ui.measure[0])
    const b = data.waypoints.find((w) => w.id === ui.measure[1])
    if (!a || !b) return null
    const brg = bearing(a.lat, a.lon, b.lat, b.lon)
    return { a, b, d: distance(a.lat, a.lon, b.lat, b.lon), brg }
  })

  function setMode(m: typeof ui.mapMode) {
    if (route.active) endRoute()
    ui.mapMode = ui.mapMode === m ? 'browse' : m
    ui.measure = []
    if (ui.mapMode === 'add') toast('Tap the map where the waypoint goes.')
    if (ui.mapMode === 'measure') toast('Tap two waypoints.')
    ui.areaDraft = []
  }

  // Drawing an area: tap its corners, then save it (it opens so you can name it).
  const draftArea = $derived(ui.areaDraft.length >= 3 ? polygonArea(ui.areaDraft) : 0)
  async function finishArea() {
    const pts = ui.areaDraft.map((p) => ({ lat: p.lat, lon: p.lon, ele: null, time: null, accuracy: null }))
    if (pts.length < 3) return
    const t = await saveTrack(blankTrack({ area: true, color: 'purple' }), pts)
    ui.areaDraft = []
    ui.mapMode = 'browse'
    openTrack(t.id)
  }

  // Start / stop track dialogs (captions)
  let askStart = $state(false)
  let askStop = $state(false)
  let caption = $state('')
  let endCaption = $state('')
  let trackName = $state('')

  async function finish() {
    const id = await stopRecording(endCaption, caption, trackName)
    askStop = false
    toast(id ? 'Track saved.' : 'Too few points to save a track.')
    if (id) openTrack(id)
  }

  async function abandon() {
    const ok = await confirmDialog({
      title: 'Abandon this track?',
      message: `The ${recorder.points.length.toLocaleString()} points recorded so far will be thrown away. This cannot be undone.`,
      confirmLabel: 'Abandon track',
      danger: true,
    })
    if (ok !== true) return
    abandonRecording()
    askStop = false
    toast('Track abandoned.')
  }

  let askAverage = $state(false)

  // While recording, the red banner is at the top: move the map's zoom buttons below it.
  $effect(() => {
    document.body.classList.toggle('lha-recording', recorder.active)
    return () => document.body.classList.remove('lha-recording')
  })
  let avgCount = $state(24)

  // Use the averaged result as soon as it is ready.
  $effect(() => {
    if (averaging.result && !averaging.active) {
      const w = averagedWaypoint()
      averaging.result = null
      if (w) openNewWaypoint(w)
    }
  })

  const heading = $derived(recorder.points.length && travelHeading())

  // "Go to coordinates": type a position, go there and/or make a waypoint there.
  let askGoto = $state(false)
  let gotoText = $state('')
  const gotoParsed = $derived(gotoText.trim() ? parsePosition(gotoText) : null)
  function gotoThere(makeWaypoint: boolean) {
    const p = gotoParsed
    if (!p || typeof p === 'string') return
    askGoto = false
    ui.goToMark = [p.lon, p.lat]
    flyToPoint(p.lon, p.lat, 15)
    if (makeWaypoint) openNewWaypoint(blankWaypoint(p.lat, p.lon))
  }

  /** Copy the position as plain decimal degrees (what other apps understand), and show it in the chosen style. */
  async function copyPosition(f: { lat: number; lon: number }) {
    const text = `${f.lat.toFixed(6)}, ${f.lon.toFixed(6)}`
    try {
      await navigator.clipboard.writeText(text)
      toast(`Copied ${text}`)
    } catch {
      toast(text, 6000)
    }
  }

  /** Recording and averaging need a position first. False (with a message) when there is none. */
  function needFix(): boolean {
    if (gps.fix) return true
    toast(gps.source === 'device'
      ? 'No GPS reading yet. Wait for your position to show on the map. (Some tablets have no GPS at all.)'
      : 'No GPS reading yet.', 5000)
    return false
  }

  // Compass: true north, using the GPS position (or the map centre) for the declination.
  const here = $derived(gps.fix ? [gps.fix.lon, gps.fix.lat] : ui.mapCenter)
  const trueH = $derived(compass.on ? trueHeading(here?.[1] ?? null, here?.[0] ?? null) : null)
  const magH = $derived(compass.on ? magneticHeading(here?.[1] ?? null, here?.[0] ?? null) : null)
  const decl = $derived(compass.on && here ? declination(here[1], here[0]) : null)
  const fmtDecl = (d: number) => `${Math.abs(d).toFixed(1)}° ${d >= 0 ? 'E' : 'W'}`
  const speed = $derived(recorder.points.length ? currentSpeed() : null)

  // "Walk here": distance and direction to the chosen waypoint.
  const walkTo = $derived(data.waypoints.find((w) => w.id === walk.id) ?? null)
  const walkLeg = $derived(
    walkTo && gps.fix
      ? { d: distance(gps.fix.lat, gps.fix.lon, walkTo.lat, walkTo.lon), brg: bearing(gps.fix.lat, gps.fix.lon, walkTo.lat, walkTo.lon) }
      : null,
  )
  // Closer than the GPS can tell apart (and never less than 10 m) counts as there.
  const arrived = $derived(walkLeg != null && walkLeg.d <= Math.max(10, gps.fix?.accuracy ?? 0))
</script>

<div class="tools" class:recording={recorder.active}>
  <button class="tool fold" onclick={() => { settings.toolsHidden = !settings.toolsHidden; saveSettings() }}
    title={settings.toolsHidden ? 'Show the map tools' : 'Hide the map tools'} aria-expanded={!settings.toolsHidden} data-testid="tools-toggle">
    {settings.toolsHidden ? '☰ Tools' : '✕'}
  </button>
  {#if settings.toolsHidden}
    {#if recorder.active}
      <button class="tool stop" onclick={() => { endCaption = ''; trackName = ''; askStop = true }}>■ Stop track</button>
    {/if}
  {:else}
  <button class="tool" class:on={ui.mapMode === 'add'} onclick={() => setMode('add')} data-testid="add-waypoint">＋ Waypoint</button>
  <button class="tool" class:on={ui.mapMode === 'measure'} onclick={() => setMode('measure')} data-testid="measure">⇔ Measure</button>
  <button class="tool" class:on={ui.mapMode === 'area'} onclick={() => setMode('area')} data-testid="draw-area">⬠ Area</button>
  <button class="tool" class:on={route.active} onclick={() => (route.active ? endRoute() : startRoute())} data-testid="plan-route">✎ Route</button>
  <button class="tool" onclick={nextBase} title="Switch map: Map, Topo, Photo" data-testid="base-toggle">▦ {baseLabel}</button>
  {#if isNative}
    <button class="tool" class:on={gps.source === 'device'} onclick={toggleGps} data-testid="gps-toggle">◉ GPS {gps.source === 'device' ? 'on' : 'off'}</button>
    <button class="tool" class:on={settings.online} onclick={toggleOnline} data-testid="online-toggle">{settings.online ? '☁ Online' : '⨯ Offline'}</button>
  {/if}
  <button class="tool" onclick={() => { gotoText = ''; askGoto = true }} data-testid="goto-open">✛ Go to</button>
  {#if compassAvailable}
    <button class="tool" class:on={compass.on} onclick={cycleCompass} data-testid="compass-toggle">🧭 Compass</button>
  {/if}
  {#if ui.soloTrack}
    <button class="tool" onclick={() => (ui.soloTrack = null)}>Show all tracks</button>
  {/if}
  {#if ui.soloTrail}
    <button class="tool" onclick={() => (ui.soloTrail = null)} data-testid="show-all-trails">Show all trails</button>
  {/if}
  {#if gps.source === 'none' && recorder.active}
    <!-- A track carried over from before the app was closed, with the GPS now off: it can still be stopped and saved. -->
    <button class="tool stop" onclick={() => { endCaption = ''; trackName = ''; askStop = true }} data-testid="stop-track">■ Stop track</button>
  {/if}
  {#if gps.source !== 'none'}
    {#if recorder.active}
      <button class="tool stop" onclick={() => { endCaption = ''; trackName = ''; askStop = true }} data-testid="stop-track">■ Stop track</button>
    {:else}
      <button class="tool rec" onclick={() => { if (needFix()) { caption = ''; askStart = true } }} data-testid="start-track">● Start track</button>
    {/if}
    <button class="tool" onclick={() => { const w = hereWaypoint(); if (w) openNewWaypoint(w); else toast('No GPS reading yet.') }}>⌖ Mark here</button>
    <button class="tool" onclick={() => (averaging.active ? cancelAveraging() : needFix() && (askAverage = true))} data-testid="average">
      {averaging.active ? '✕ Stop averaging' : '◎ Average'}
    </button>
  {/if}
  {/if}
</div>

{#if recorder.active}
  <div class="banner" role="status" data-testid="recording-banner">● Recording{recorder.startCaption ? `: ${recorder.startCaption}` : ''}</div>
{/if}

<div class="panels">
  {#if walkTo}
    <!-- "Walk here", with the compass readings in the same box when the compass is on. -->
    <div class="panel walk nav" data-testid="walk-panel">
      <div class="walk-top">
        <span>To <strong>{walkTo.name || 'waypoint'}</strong></span>
        <button class="btn small primary" onclick={stopWalk} data-testid="walk-stop">Stop</button>
      </div>
      {#if !walkLeg}
        <div class="small muted">{gps.source === 'none' ? 'Turn on GPS to see the line and distance.' : 'Waiting for a GPS reading…'}</div>
      {:else}
        <div class="heading">
          <strong data-testid="walk-distance">{fmtDistance(walkLeg.d, settings.units)}</strong>
          {#if compass.on && trueH != null}
            <span class="turn" data-testid="walk-turn">{arrived ? 'You are there' : turnWords(trueH, walkLeg.brg)}</span>
          {/if}
        </div>
      {/if}
      {#if compass.on}
        {#if compass.error}
          <div class="small">{compass.error}</div>
        {:else if trueH == null}
          <div class="small muted">Waiting for the compass…</div>
        {:else}
          <div class="small muted" data-testid="walk-compass">
            Facing <strong data-testid="compass-true">{Math.round(trueH)}° {compassPoint(trueH)}</strong>{#if walkLeg}{' · '}waypoint {Math.round(walkLeg.brg)}° {compassPoint(walkLeg.brg)}{/if}
          </div>
          {@render magnetic()}
        {/if}
      {/if}
    </div>
  {:else if compass.on}
    <div class="panel nav" data-testid="compass-panel">
      {#if compass.error}
        <div class="small">{compass.error}</div>
      {:else if trueH == null}
        <div class="small muted">Waiting for the compass…</div>
      {:else}
        <div class="heading"><strong data-testid="compass-true">{Math.round(trueH)}° {compassPoint(trueH)}</strong> <span class="small muted">true north</span></div>
        {@render magnetic()}
        {#if !compass.turnMap}
          <div class="small" data-testid="compass-hint">Tap <strong>Compass</strong> again to turn the map.</div>
        {:else if !gps.fix}
          <div class="small" data-testid="compass-hint">Turn GPS on to see where you are.</div>
        {/if}
      {/if}
    </div>
  {/if}
  {#if follow.trackId}
    <div class="panel" class:off={follow.offM != null && follow.offM > OFF_ROUTE_M} data-testid="follow-panel">
      <strong>Following {follow.name}</strong>
      {#if follow.offM == null}
        <div class="small muted">{gps.source === 'none' ? 'Turn on GPS to see where you are on it.' : 'Waiting for a GPS reading…'}</div>
      {:else}
        {#if follow.offM > OFF_ROUTE_M}<div class="warn" data-testid="off-route">Off route by {fmtDistanceBoth(follow.offM)}</div>{/if}
        <div class="small">Done {fmtDistanceBoth(follow.doneM)} · left {fmtDistanceBoth(follow.leftM)} of {fmtDistanceBoth(follow.totalM)}</div>
      {/if}
      <button class="btn small primary" onclick={stopFollowing}>Stop following</button>
    </div>
  {/if}
  {#if measured}
    <div class="panel" data-testid="measure-result">
      <strong>{measured.a.name}</strong> to <strong>{measured.b.name}</strong><br />
      {fmtDistanceBoth(measured.d)} · bearing {Math.round(measured.brg)}° {compassPoint(measured.brg)}
      <button class="btn small primary" onclick={() => (ui.measure = [])}>Clear</button>
    </div>
  {/if}
  {#if averaging.active}
    <div class="panel" data-testid="averaging">
      Averaging: {averaging.readings.length} of {averaging.target} readings (every {AVERAGE_INTERVAL} s)
      <progress value={averaging.readings.length} max={averaging.target}></progress>
    </div>
  {/if}
  {#if recorder.active}
    <div class="panel live" data-testid="live-stats">
      <div><span>Distance</span><strong>{fmtDistanceBoth(recorder.distance)}</strong></div>
      <div><span>Speed</span><strong>{fmtSpeedBoth(speed)}</strong></div>
      <div><span>Elapsed</span><strong>{fmtDuration(gps.now - recorder.startedAt)}</strong></div>
      <div><span>Now</span><strong>{new Date(gps.now).toLocaleTimeString()}</strong></div>
      <div><span>Heading</span><strong>{heading == null || heading === 0 && recorder.points.length < 2 ? '—' : `${Math.round(heading)}° ${compassPoint(heading)}`}</strong></div>
    </div>
  {/if}
  {#if gps.source === 'device' && (settings.showGpsBox || gps.deviceStatus)}
    <div class="panel small muted" data-testid="device-gps">
      {#if gps.deviceStatus}
        {gps.deviceStatus}
        {#if gps.deviceStatus.includes('permission')}<button class="btn small primary" onclick={openLocationSettings}>Open settings</button>{/if}
      {:else}
        Phone GPS{#if gps.fix} · ±{fmtDistance(gps.fix.accuracy, settings.units)}{/if} · {settings.pollSeconds ? `track point every ${settings.pollSeconds} s` : 'track points off'}
      {/if}
      {#if gps.deviceDebug}<div class="small" data-testid="gps-debug">{gps.deviceDebug}</div>{/if}
      {#if gps.fix}{@render coords(gps.fix)}{/if}
    </div>
  {/if}
  {#if gps.source === 'simulator' && settings.showGpsBox}
    <div class="panel small muted">
      Simulated GPS · {settings.pollSeconds ? `reading every ${settings.pollSeconds} s` : 'readings off'}
      {#if gps.fix}· ±{fmtDistance(gps.fix.accuracy, settings.units)}{/if}
      {#if gps.fix}{@render coords(gps.fix)}{/if}
    </div>
  {/if}
</div>

{#if ui.mapMode === 'area'}
  <div class="area-panel" data-testid="area-draw">
    <div>
      {#if ui.areaDraft.length < 3}
        Tap the corners of the area ({ui.areaDraft.length} so far, 3 or more). Tap a waypoint to use its exact spot.
      {:else}
        {ui.areaDraft.length} corners · <strong>{fmtArea(draftArea, settings.units)}</strong>
      {/if}
    </div>
    <div class="row">
      <button class="btn small" disabled={!ui.areaDraft.length} onclick={() => (ui.areaDraft = ui.areaDraft.slice(0, -1))} data-testid="area-undo">↶ Undo</button>
      <button class="btn small" onclick={() => setMode('area')}>Cancel</button>
      <button class="btn small primary" disabled={ui.areaDraft.length < 3} onclick={finishArea} data-testid="area-finish">Save area</button>
    </div>
  </div>
{/if}

{#snippet magnetic()}
  {#if magH != null && decl != null}
    <div class="small muted" data-testid="compass-magnetic">Magnetic {Math.round(magH)}° · declination {fmtDecl(decl)}</div>
  {/if}
  {#if compass.unsure}
    <div class="warn small" data-testid="compass-calibrate">Compass is unsure: move the phone in a figure 8 a few times.</div>
  {/if}
{/snippet}

{#snippet coords(f: { lat: number; lon: number; ele: number | null })}
  <button class="coords" onclick={() => copyPosition(f)} title="Copy" data-testid="gps-coords">
    {fmtPosition(f.lat, f.lon, settings.coordFormat)}{#if f.ele != null}{' · '}{fmtElevation(f.ele, settings.units)}{/if}
  </button>
{/snippet}

{#if askGoto}
  <Modal title="Go to coordinates" onclose={() => (askGoto = false)}>
    <label class="field">Latitude and longitude, or UTM
      <input bind:value={gotoText} placeholder="40.0036, -105.2997" autocomplete="off" autocapitalize="characters" spellcheck="false" data-testid="goto-input"
        onkeydown={(e) => { if (e.key === 'Enter') gotoThere(false) }} />
    </label>
    <p class="small muted">Any of: 40.0036, -105.2997 · 40° 0.216′ N 105° 17.982′ W · 40°0'13"N 105°17'59"W · 13T 474419 4428200. West and south are negative, or use the letters.</p>
    {#if typeof gotoParsed === 'string'}
      <p class="small bad" data-testid="goto-error">{gotoParsed}</p>
    {:else if gotoParsed}
      <p class="small" data-testid="goto-preview">{fmtPosition(gotoParsed.lat, gotoParsed.lon, 'dd')}{settings.coordFormat !== 'dd' ? ` · ${fmtPosition(gotoParsed.lat, gotoParsed.lon, settings.coordFormat)}` : ''}</p>
    {/if}
    {#snippet footer()}
      <button class="btn" onclick={() => (askGoto = false)}>Cancel</button>
      <button class="btn" disabled={!gotoParsed || typeof gotoParsed === 'string'} onclick={() => gotoThere(true)} data-testid="goto-waypoint">Make a waypoint there</button>
      <button class="btn primary" disabled={!gotoParsed || typeof gotoParsed === 'string'} onclick={() => gotoThere(false)} data-testid="goto-go">Go there</button>
    {/snippet}
  </Modal>
{/if}

{#if askStart}
  <Modal title="Start track" onclose={() => (askStart = false)}>
    <label class="field">Caption (optional) <input bind:value={caption} placeholder="e.g. Clear skies, leaving the trailhead" /></label>
    {#snippet footer()}
      <button class="btn" onclick={() => (askStart = false)}>Cancel</button>
      <button class="btn primary" onclick={() => { startRecording(caption); askStart = false }} data-testid="start-go">Start recording</button>
    {/snippet}
  </Modal>
{/if}

{#if askStop}
  <Modal title="Stop track" onclose={() => (askStop = false)}>
    <label class="field">Track name <input bind:value={trackName} placeholder="Leave empty for today's date" /></label>
    <label class="field">Start caption <input bind:value={caption} /></label>
    <label class="field">End caption <input bind:value={endCaption} placeholder="e.g. Back at the car" /></label>
    {#snippet footer()}
      <button class="btn danger" onclick={abandon} style="margin-right:auto" data-testid="abandon-track">Abandon track</button>
      <button class="btn" onclick={() => (askStop = false)}>Keep recording</button>
      <button class="btn primary" onclick={finish} data-testid="stop-go">Stop and save</button>
    {/snippet}
  </Modal>
{/if}

{#if askAverage}
  <Modal title="Average a waypoint" onclose={() => (askAverage = false)}>
    <p>Stay still. The app takes a reading every {AVERAGE_INTERVAL} seconds and averages them, giving more weight to readings with smaller error circles.</p>
    <label class="field">
      Number of readings
      <select bind:value={avgCount}>
        {#each [4, 8, 12, 24, 40, 60] as n}<option value={n}>{n} ({fmtDuration(n * AVERAGE_INTERVAL * 1000)})</option>{/each}
      </select>
    </label>
    {#snippet footer()}
      <button class="btn" onclick={() => (askAverage = false)}>Cancel</button>
      <button class="btn primary" onclick={() => { startAveraging(avgCount); askAverage = false }} data-testid="average-go">Start</button>
    {/snippet}
  </Modal>
{/if}

<style>
  .tools {
    position: absolute;
    top: 10px;
    left: 10px;
    right: 60px;
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    pointer-events: none;
  }
  .tool {
    pointer-events: auto;
    border: 1px solid var(--border);
    background: var(--panel);
    color: var(--ink);
    border-radius: 18px;
    padding: 7px 12px;
    font: inherit;
    font-size: 0.85rem;
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.15);
    cursor: pointer;
  }
  .tool.fold { font-weight: 600; }
  .tool.on { background: var(--accent); color: var(--on-accent); border-color: var(--accent); }
  .tool.rec { color: #c62828; font-weight: 600; }
  .tool.stop { background: #c62828; color: #fff; border-color: #c62828; font-weight: 600; }
  .banner {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    background: #c62828;
    color: #fff;
    font-weight: 700;
    text-align: center;
    padding: 5px;
    pointer-events: none;
    z-index: 2;
  }
  .tools.recording { top: 38px; }
  .panels {
    position: absolute;
    left: 10px;
    right: 10px;
    bottom: 46px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    align-items: flex-start;
    pointer-events: none;
  }
  .panel {
    pointer-events: auto;
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 8px 12px;
    box-shadow: 0 1px 6px rgba(0, 0, 0, 0.18);
    max-width: 100%;
  }
  .panel progress { width: 100%; }
  .heading strong { font-size: 1.25rem; }
  /* One width, so the box does not jump about as the numbers in it change. */
  .nav { width: 18rem; }
  .walk { border-color: #e8590c; }
  .walk-top { display: flex; justify-content: space-between; align-items: center; gap: 16px; }
  .turn { font-weight: 700; margin-left: 8px; }
  .panel.off { border-color: #c62828; box-shadow: 0 0 0 2px #c62828; }
  .warn { color: #c62828; font-weight: 700; }
  .small { font-size: 0.85rem; }
  .live { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px 16px; }
  .live span { display: block; font-size: 0.72rem; color: var(--muted); }
  .live strong { font-size: 0.95rem; }
  .coords {
    display: block;
    background: none;
    border: none;
    padding: 2px 0 0;
    font: inherit;
    color: var(--text, inherit);
    font-variant-numeric: tabular-nums;
    text-align: left;
    cursor: pointer;
  }
  .bad { color: var(--danger, #c62828); }
  .area-panel {
    position: fixed;
    left: 10px;
    right: 10px;
    bottom: calc(70px + env(safe-area-inset-bottom));
    max-width: 30rem;
    margin: 0 auto;
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 8px 12px;
    box-shadow: 0 1px 8px rgba(0, 0, 0, 0.25);
    z-index: 4;
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-size: 0.9rem;
  }
  .area-panel .row { display: flex; gap: 8px; justify-content: flex-end; }
</style>
