<script lang="ts">
  // The Maps tab: which map to show, and map areas downloaded for use with no signal.
  import { onMount } from 'svelte'
  import { settings, saveSettings, canUseInternet } from '../settings.svelte'
  import { data } from '../data/store.svelte'
  import { flyToBBox, toast, ui } from '../ui/state.svelte'
  import { confirmDialog } from '../ui/dialogs.svelte'
  import { isNative, TEST_MODE } from '../platform'
  import { BASE_MAPS, LAYERS } from '../offline/layers'
  import { formatBytes } from '../offline/plan'
  import { deleteArea, downloadArea, loadAreas, offline } from '../offline/downloads.svelte'
  import type { OfflineArea } from '../offline/store'
  import { keepLandState, land, loadLandIndex, removeLandState, type LandIndex } from '../land/land.svelte'
  import { STATE_NAMES } from '../land/states'

  onMount(loadAreas)

  const LEGEND: [string, string][] = [
    ['#f2d46b', 'Bureau of Land Management'], ['#8fcf86', 'Forest Service'], ['#b79ae0', 'National Park Service'],
    ['#7fcbcb', 'Fish and Wildlife Service'], ['#e39a9a', 'Military'], ['#8fb8ea', 'State'], ['#d6b07f', 'Tribal'],
    ['#bfe0a8', 'City, county or district'], ['#e2e2e2', 'Private or nonprofit (open to the public in places)'],
  ]

  // Public land kept on this device (one file per state).
  let landList: LandIndex | null = $state(null)
  let landPick = $state('')
  async function openLandList() {
    try {
      landList = await loadLandIndex()
    } catch (e) {
      toast((e as Error).message, 6000)
    }
  }
  async function keepLand() {
    const code = landPick
    try {
      await keepLandState(code)
      landPick = ''
      toast(`${STATE_NAMES[code] ?? code} public land is kept on this device.`)
    } catch (e) {
      toast((e as Error).message, 6000)
    }
  }
  async function dropLand(code: string) {
    const ok = await confirmDialog({ title: 'Remove public land?', message: `${STATE_NAMES[code] ?? code} public land will be removed from this device.`, confirmLabel: 'Remove', danger: true })
    if (ok === true) await removeLandState(code)
  }

  let trackId = $state('')
  let findTrack = $state('')
  const trackMatches = $derived.by(() => {
    const q = findTrack.trim().toLowerCase()
    const all = q ? data.tracks.filter((t) => t.name.toLowerCase().includes(q)) : data.tracks
    return all.slice(0, 300)
  })
  // Typing a search picks the first match, so "Choose" works straight away.
  $effect(() => {
    const m = trackMatches
    if (findTrack.trim() && m.length && !m.some((t) => t.id === trackId)) trackId = m[0].id
  })
  let width = $state(1000)

  const BASE_TEXT: Record<string, string> = {
    ofm: 'Street and trail map from OpenFreeMap (worldwide).',
    'usgs-topo': 'USGS Topo: the classic topographic map (United States only).',
    'usgs-imagery': 'USGS aerial photos, USDA NAIP, sharp to about 2 m per pixel (United States only).',
  }

  function pickBox() {
    ui.areaPick = { kind: 'box' }
    ui.tab = 'map'
  }
  function pickTrack() {
    if (!trackId) {
      toast('Choose a track first.')
      return
    }
    ui.areaPick = { kind: 'track', trackId, halfWidthM: width }
    ui.tab = 'map'
  }

  function show(a: OfflineArea) {
    flyToBBox(a.box)
  }

  async function finish(a: OfflineArea) {
    try {
      const r = await downloadArea({ ...a })
      toast(r === 'done' ? `"${a.name}" is complete.` : r === 'cancelled' ? 'Download cancelled.' : 'Some tiles still could not be fetched. Try again later.')
    } catch (e) {
      toast((e as Error).message, 6000)
    }
  }

  async function remove(a: OfflineArea) {
    const ok = await confirmDialog({
      title: 'Delete map area?',
      message: `"${a.name}" will be removed from this device. Map tiles another area also uses are kept.`,
      confirmLabel: 'Delete',
      danger: true,
    })
    if (ok === true) {
      await deleteArea(a.id)
      toast('Map area deleted.')
    }
  }

  const layerNames = (a: OfflineArea) => a.layers.map((l) => LAYERS[l.id].name.replace(/ \(.*\)/, '')).join(', ')
  const totalBytes = $derived(offline.areas.reduce((n, a) => n + a.bytes, 0))
</script>

<article class="page">
  <h1>Maps</h1>

  <fieldset>
    <legend>Map shown</legend>
    {#each BASE_MAPS as b (b.id)}
      <label><input type="radio" name="base" value={b.id} bind:group={settings.baseMap} onchange={saveSettings} data-testid={`base-${b.id}`} /> {BASE_TEXT[b.id]}</label>
    {/each}
    <p class="muted small">You can also switch with the Map / Topo / Photo button on the map.</p>
  </fieldset>

  <fieldset>
    <legend>Download an area for use with no signal</legend>
    {#if !canUseInternet()}
      <p class="small warn">The app is offline. Turn on "Online" on the map to download.</p>
    {/if}
    <p class="muted small">You see the size before anything downloads. One download at a time.</p>
    <button class="btn primary" onclick={pickBox} disabled={!!offline.job} data-testid="maps-pick-box">Choose an area on the map</button>
    <div class="track-row">
      <input type="search" bind:value={findTrack} placeholder="Find a track by name" aria-label="Find a track" data-testid="maps-track-find" />
      <select bind:value={trackId} data-testid="maps-track">
        <option value="">{findTrack.trim() ? `${trackMatches.length}${trackMatches.length === 300 ? '+' : ''} matching tracks…` : 'Or a strip along a track…'}</option>
        {#each trackMatches as t (t.id)}<option value={t.id}>{t.name}</option>{/each}
      </select>
      <select bind:value={width} aria-label="Strip width">
        <option value={250}>250 m each side</option>
        <option value={500}>500 m each side</option>
        <option value={1000}>1 km each side</option>
        <option value={2000}>2 km each side</option>
        <option value={5000}>5 km each side</option>
      </select>
      <button class="btn" onclick={pickTrack} disabled={!!offline.job} data-testid="maps-pick-track">Choose</button>
    </div>
  </fieldset>

  <section>
    <h2>Downloaded areas</h2>
    {#if offline.job}
      <div class="job" data-testid="maps-job">
        Downloading "{offline.job.name}": {offline.job.done.toLocaleString()} of {offline.job.total.toLocaleString()} tiles
        <progress max={offline.job.total || 1} value={offline.job.done}></progress>
      </div>
    {/if}
    {#if !offline.loaded}
      <p class="muted">Loading…</p>
    {:else if !offline.areas.length}
      <p class="muted">None yet.</p>
    {:else}
      <p class="muted small">
        {offline.areas.length} area{offline.areas.length === 1 ? '' : 's'}, {formatBytes(totalBytes)} downloaded.
        {#if offline.quota}This app is using {formatBytes(offline.usage)} of the {formatBytes(offline.quota)} the {isNative ? 'phone' : 'browser'} allows it.{/if}
      </p>
      <ul class="areas">
        {#each offline.areas as a (a.id)}
          <li data-testid="maps-area">
            <div class="name">{a.name}</div>
            <div class="small muted">
              {formatBytes(a.bytes)} · {a.tilesStored.toLocaleString()} tiles · {layerNames(a)}
              {#if a.kind === 'track'} · strip {a.halfWidthM! >= 1000 ? `${a.halfWidthM! / 1000} km` : `${a.halfWidthM} m`} each side{/if}
              · {new Date(a.updatedAt).toLocaleDateString()}
            </div>
            {#if !a.complete}<div class="small warn">Not finished: {(a.tilesTotal - a.tilesStored).toLocaleString()} tiles missing.</div>{/if}
            <div class="row">
              <button class="btn small" onclick={() => show(a)}>Show on map</button>
              {#if !a.complete}<button class="btn small" onclick={() => finish(a)} disabled={!!offline.job}>Finish download</button>{/if}
              <button class="btn small danger" onclick={() => remove(a)} disabled={!!offline.job} data-testid="maps-delete">Delete</button>
            </div>
          </li>
        {/each}
      </ul>
    {/if}
  </section>

  <fieldset data-testid="land-keep">
    <legend>Public land</legend>
    <p class="muted small">
      Who manages the land (BLM, Forest Service, Park Service, state, tribal) and wilderness boundaries, from USGS PAD-US.
      Turn it on in Settings, then tap the map for details.{#if isNative} Keep a state here to see it with no signal.{/if}
    </p>
    <ul class="legend">
      {#each LEGEND as [c, t]}<li><span class="sw" style:background={c}></span>{t}</li>{/each}
      <li><span class="sw line" style:border-color="#1b5e20"></span>Wilderness (dashed: wilderness study area)</li>
      <li><span class="sw line" style:border-color="#6a3d9a"></span>National monument, conservation or recreation area, refuge</li>
    </ul>
    {#if isNative || TEST_MODE}
    {#if land.kept.length}
      <ul class="areas">
        {#each land.kept as k (k.code)}
          <li class="land-row">
            <span class="grow"><strong>{STATE_NAMES[k.code] ?? k.code}</strong> <span class="muted small">{formatBytes(k.bytes)}</span></span>
            <button class="btn small danger" onclick={() => dropLand(k.code)} data-testid="land-remove">Remove</button>
          </li>
        {/each}
      </ul>
    {/if}
    {#if landList}
      <div class="row">
        <select bind:value={landPick} data-testid="land-state">
          <option value="">Choose a state…</option>
          {#each landList.states.filter((x) => !land.kept.some((k) => k.code === x.code)) as st (st.code)}
            <option value={st.code}>{STATE_NAMES[st.code] ?? st.code} ({formatBytes(st.bytes)})</option>
          {/each}
        </select>
        <button class="btn primary" disabled={!landPick || !!land.busy} onclick={keepLand} data-testid="land-keep-go">Keep on this device</button>
      </div>
    {:else}
      <button class="btn" onclick={openLandList} disabled={!!land.busy} data-testid="land-list">Choose states to keep…</button>
    {/if}
    {#if land.busy}<p class="small"><span class="spin"></span> {land.busy}</p>{/if}
    {/if}
  </fieldset>

  <p class="muted small">
    Map data: OpenFreeMap / OpenMapTiles / OpenStreetMap contributors; USGS The National Map and USDA NAIP (public domain);
    terrain from Mapzen and others.
  </p>
</article>

<style>
  .track-row { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 8px; }
  .track-row input, .track-row select:first-of-type { flex: 1 1 12rem; min-width: 0; }
  .areas { list-style: none; padding: 0; display: flex; flex-direction: column; gap: 10px; }
  .areas li { border: 1px solid var(--border); border-radius: 8px; padding: 8px 10px; background: var(--panel); }
  .name { font-weight: 600; }
  .row { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 6px; }
  .small { font-size: 0.85rem; }
  .warn { color: #b26a00; }
  .job progress { width: 100%; }
  .land-row { display: flex; align-items: center; gap: 8px; }
  .legend { list-style: none; padding: 0; margin: 6px 0 10px; display: grid; grid-template-columns: repeat(auto-fill, minmax(13rem, 1fr)); gap: 3px 12px; font-size: 0.82rem; }
  .legend li { display: flex; align-items: center; gap: 6px; }
  .sw { width: 16px; height: 12px; border-radius: 3px; flex: none; opacity: 0.85; }
  .sw.line { background: none; border: 0 solid; border-top-width: 3px; height: 0; }
</style>
