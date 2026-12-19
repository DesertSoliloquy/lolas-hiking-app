<script lang="ts">
  // The Maps tab: which map to show, and map areas downloaded for use with no signal.
  import { onMount } from 'svelte'
  import { settings, saveSettings, canUseInternet } from '../settings.svelte'
  import { data } from '../data/store.svelte'
  import { flyToBBox, toast, ui } from '../ui/state.svelte'
  import { confirmDialog } from '../ui/dialogs.svelte'
  import { isNative } from '../platform'
  import { BASE_MAPS, LAYERS } from '../offline/layers'
  import { formatBytes } from '../offline/plan'
  import { deleteArea, downloadArea, loadAreas, offline } from '../offline/downloads.svelte'
  import type { OfflineArea } from '../offline/store'

  onMount(loadAreas)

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
</style>
