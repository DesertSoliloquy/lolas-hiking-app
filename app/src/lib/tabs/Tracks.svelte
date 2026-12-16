<script lang="ts">
  import { data } from '../data/store.svelte'
  import { colorHex } from '../data/types'
  import { openTrack } from '../ui/editors.svelte'
  import { dialogs } from '../ui/dialogs.svelte'
  import { flyToBBox, ui } from '../ui/state.svelte'
  import { settings } from '../settings.svelte'
  import { fmtDistance, fmtDuration, fmtElevation } from '../geo/format'
  import TrailSearch from './TrailSearch.svelte'

  let search = $state('')
  let catFilter = $state('all')

  const list = $derived(
    data.tracks.filter(
      (t) =>
        (!search.trim() || `${t.name} ${t.startCaption} ${t.endCaption}`.toLowerCase().includes(search.trim().toLowerCase())) &&
        (catFilter === 'all' || (t.categoryId ?? 'none') === catFilter),
    ),
  )

  function pickFile(e: Event) {
    const input = e.target as HTMLInputElement
    if (input.files?.[0]) dialogs.importFile = input.files[0]
    input.value = ''
  }
</script>

<article class="page">
  <h1>Tracks</h1>
  <div class="seg" role="tablist">
    <button role="tab" aria-selected={ui.tracksView === 'mine'} class:on={ui.tracksView === 'mine'} onclick={() => (ui.tracksView = 'mine')}>My tracks</button>
    <button role="tab" aria-selected={ui.tracksView === 'us'} class:on={ui.tracksView === 'us'} onclick={() => (ui.tracksView = 'us')} data-testid="us-trails">US trails</button>
  </div>
  {#if ui.tracksView === 'us'}
    <TrailSearch />
  {:else}
  <div class="row wrap toolbar">
    <input type="search" placeholder="Search tracks" bind:value={search} aria-label="Search tracks" />
    <select bind:value={catFilter} aria-label="Category">
      <option value="all">All categories</option>
      {#each data.categories as c (c.id)}<option value={c.id}>{c.name}</option>{/each}
      <option value="none">No category</option>
    </select>
    <label class="btn">Import<input type="file" accept=".gpx,.kml,.kmz,.geojson,.json,.csv" onchange={pickFile} hidden /></label>
  </div>
  {#if ui.soloTrack}
    <p class="notice">Only one track is showing on the map. <button class="btn small" onclick={() => (ui.soloTrack = null)}>Show all tracks</button></p>
  {/if}

  {#if !data.tracks.length}
    <p class="muted">No tracks yet. Import a GPX, KML, KMZ or GeoJSON file, or record one with the GPS simulator (Settings).</p>
  {/if}

  <ul class="items">
    {#each list as t (t.id)}
      <li>
        <div class="item">
          <span class="dot" style:background={colorHex(t.color)}></span>
          <button class="grow linklike" onclick={() => openTrack(t.id)} data-testid="trk-row">
            <span class="name">{t.name}</span>
            <span class="muted small">
              {fmtDistance(t.stats.distance, settings.units)} · {fmtDuration(t.stats.duration)} · ↑{fmtElevation(t.stats.gain, settings.units)}
              {#if t.startedAt}· {new Date(t.startedAt).toLocaleDateString()}{/if}
            </span>
          </button>
          {#if t.stats.bbox}<button class="btn small" onclick={() => flyToBBox(t.stats.bbox!)}>Map</button>{/if}
        </div>
      </li>
    {/each}
  </ul>
  {/if}
</article>

<style>
  .seg {
    display: flex;
    border: 1px solid var(--border);
    border-radius: 8px;
    overflow: hidden;
    margin-bottom: 0.75rem;
  }
  .seg button {
    flex: 1;
    padding: 0.5rem;
    border: 0;
    background: var(--panel);
    color: var(--ink);
    font: inherit;
    cursor: pointer;
  }
  .seg button.on {
    background: var(--accent, #2f5d3a);
    color: #fff;
    font-weight: 600;
  }
</style>
