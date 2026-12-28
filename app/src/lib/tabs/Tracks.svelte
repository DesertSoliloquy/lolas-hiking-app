<script lang="ts">
  import { data, deleteTracks } from '../data/store.svelte'
  import { confirmDialog } from '../ui/dialogs.svelte'
  import { toast } from '../ui/state.svelte'
  import { follow, stopFollowing } from '../route/follow.svelte'
  import { colorHex } from '../data/types'
  import { openTrack } from '../ui/editors.svelte'
  import { dialogs } from '../ui/dialogs.svelte'
  import { flyToBBox, ui } from '../ui/state.svelte'
  import { settings } from '../settings.svelte'
  import { fmtArea, fmtDistance, fmtDuration, fmtElevation } from '../geo/format'
  import TrailSearch from './TrailSearch.svelte'
  import { isNative } from '../platform'
  import { openGroups, setGroups, toggleGroup } from '../ui/fold.svelte'

  let search = $state('')

  const list = $derived(
    data.tracks.filter(
      (t) => !search.trim() || `${t.name} ${t.startCaption} ${t.endCaption}`.toLowerCase().includes(search.trim().toLowerCase()),
    ),
  )

  // Tracks grouped by category, each group folded or open like the Waypoints list.
  const groups = $derived.by(() => {
    const known = new Set(data.categories.map((c) => c.id))
    const out = data.categories.map((c) => ({ key: c.id, name: c.name, color: colorHex(c.color), tracks: list.filter((t) => t.categoryId === c.id) }))
    out.push({ key: 'none', name: 'No category', color: 'var(--border)', tracks: list.filter((t) => !t.categoryId || !known.has(t.categoryId)) })
    return out.filter((g) => g.tracks.length)
  })
  const isOpen = (key: string) => !!search.trim() || groups.length === 1 || !!openGroups['t:' + key]

  // Selecting many tracks, to delete them together.
  let selecting = $state(false)
  let picked: Set<string> = $state(new Set())
  let deleting = $state('')
  const pickedShown = $derived(list.filter((t) => picked.has(t.id)).length)

  function togglePick(id: string) {
    const s = new Set(picked)
    if (s.has(id)) s.delete(id)
    else s.add(id)
    picked = s
  }
  function pickAllShown() {
    picked = new Set([...picked, ...list.map((t) => t.id)])
  }
  function stopSelecting() {
    selecting = false
    picked = new Set()
  }
  async function deletePicked() {
    const ids = [...picked].filter((id) => data.tracks.some((t) => t.id === id))
    if (!ids.length) return
    const ok = await confirmDialog({
      title: `Delete ${ids.length} track${ids.length === 1 ? '' : 's'}?`,
      message: 'They are removed from this device (and from your other devices at the next sync). This cannot be undone, so export them first if you might want them again.',
      confirmLabel: 'Delete',
      danger: true,
    })
    if (ok !== true) return
    if (ui.soloTrack && ids.includes(ui.soloTrack)) ui.soloTrack = null
    if (follow.trackId && ids.includes(follow.trackId)) stopFollowing()
    await deleteTracks(ids, (n) => (deleting = `Deleting ${n} of ${ids.length}…`))
    deleting = ''
    toast(`Deleted ${ids.length} track${ids.length === 1 ? '' : 's'}.`)
    stopSelecting()
  }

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
    <label class="btn">Import<input type="file" accept=".gpx,.kml,.kmz,.geojson,.json,.csv" onchange={pickFile} hidden /></label>
    {#if data.tracks.length}
      <button class="btn" class:primary={selecting} onclick={() => (selecting ? stopSelecting() : (selecting = true))} data-testid="trk-select">{selecting ? 'Done' : 'Select'}</button>
    {/if}
  </div>
  {#if selecting}
    <div class="row wrap selbar" data-testid="trk-selbar">
      <span>{picked.size} selected</span>
      <button class="btn small" onclick={pickAllShown} data-testid="trk-select-all">Select all {list.length} shown</button>
      <button class="btn small" onclick={() => (picked = new Set())} disabled={!picked.size}>Clear</button>
      <button class="btn small danger" onclick={deletePicked} disabled={!picked.size || !!deleting} data-testid="trk-delete-selected">Delete selected</button>
      {#if deleting}<span class="spin" aria-hidden="true"></span><span class="small muted">{deleting}</span>{/if}
    </div>
    <p class="muted small">Tip: to delete a whole category's tracks, tap "Select all" beside that category. {#if pickedShown < picked.size}({picked.size - pickedShown} selected tracks are hidden by the search.){/if}</p>
  {/if}
  {#if ui.soloTrack}
    <p class="notice">Only one track is showing on the map. <button class="btn small" onclick={() => (ui.soloTrack = null)}>Show all tracks</button></p>
  {/if}

  {#if !data.tracks.length}
    <p class="muted">No tracks yet. Import a GPX, KML, KMZ or GeoJSON file, or record one with {isNative ? 'Start track on the Map tab' : 'the phone app'}.</p>
  {/if}

  {#if groups.length > 1 && !search.trim()}
    <div class="foldall">
      <button class="btn small" onclick={() => setGroups(groups.map((g) => 't:' + g.key), true)} data-testid="trk-open-all">Open all</button>
      <button class="btn small" onclick={() => setGroups(groups.map((g) => 't:' + g.key), false)} data-testid="trk-close-all">Close all</button>
    </div>
  {/if}
  {#if search.trim() && !list.length}<p class="muted">No tracks match.</p>{/if}

  {#each groups as g (g.key)}
    <section class="group">
      <header>
        <button class="grouphead" onclick={() => toggleGroup('t:' + g.key)} aria-expanded={isOpen(g.key)} data-testid="trk-group">
          <span class="fold" class:open={isOpen(g.key)} aria-hidden="true">▸</span>
          <span class="dot" style:background={g.color}></span>
          <strong>{g.name}</strong>
          <span class="muted small">{g.tracks.length} track{g.tracks.length === 1 ? '' : 's'}</span>
        </button>
        {#if selecting}
          <button class="btn small" onclick={() => (picked = new Set([...picked, ...g.tracks.map((t) => t.id)]))} data-testid="trk-select-group">Select all</button>
        {/if}
      </header>
      {#if isOpen(g.key)}
        <ul class="items">
          {#each g.tracks as t (t.id)}
            <li>
              <div class="item">
                {#if selecting}<input type="checkbox" class="pick" checked={picked.has(t.id)} onchange={() => togglePick(t.id)} aria-label={`Select ${t.name}`} data-testid="trk-pick" />{/if}
                <span class="dot" style:background={colorHex(t.color)}></span>
                <button class="grow linklike" onclick={() => (selecting ? togglePick(t.id) : openTrack(t.id))} data-testid="trk-row">
                  <span class="name">{t.name}</span>
                  <span class="muted small">
                    {#if t.area}
                      Area · {fmtArea(t.stats.areaM2 ?? 0, settings.units)} · {fmtDistance(t.stats.distance, settings.units)} around
                    {:else}
                      {fmtDistance(t.stats.distance, settings.units)} · {fmtDuration(t.stats.duration)} · ↑{fmtElevation(t.stats.gain, settings.units)}
                    {/if}
                    {#if t.startedAt}· {new Date(t.startedAt).toLocaleDateString()}{/if}
                  </span>
                </button>
                {#if t.stats.bbox}<button class="btn small" onclick={() => flyToBBox(t.stats.bbox!)}>Map</button>{/if}
              </div>
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  {/each}
  {/if}
</article>

<style>
  .selbar { align-items: center; gap: 6px; margin: 0.5rem 0; padding: 6px 8px; background: var(--accent-soft); border-radius: 8px; }
  .pick { width: 1.2rem; height: 1.2rem; flex: none; }
  .small { font-size: 0.85rem; }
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
