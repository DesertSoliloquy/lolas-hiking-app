<script lang="ts">
  // The "US trails" half of the Tracks tab: turn the layer on, filter by use, search by name.
  import { settings, saveSettings } from '../settings.svelte'
  import { isNative, TEST_MODE } from '../platform'
  import KeepStates from '../trails/KeepStates.svelte'
  import { fmtDistance } from '../geo/format'
  import { flyToBBox, ui } from '../ui/state.svelte'
  import { loadStates, searchTrails, stateOf, trails, USES, type TrailEntry } from '../trails/trails.svelte'

  let query = $state('')
  let results: TrailEntry[] = $state.raw([])
  let searching = $state(false)
  let searchError = $state('')
  let timer: ReturnType<typeof setTimeout> | undefined

  $effect(() => {
    if (settings.showTrails) loadStates()
  })

  $effect(() => {
    const q = query.trim()
    const use = settings.trailUse
    clearTimeout(timer)
    if (!settings.showTrails || q.length < 2) {
      results = []
      return
    }
    timer = setTimeout(async () => {
      searching = true
      searchError = ''
      try {
        const bit = USES.find((u) => u.letter === use)?.bit ?? 0
        const r = await searchTrails(q, bit)
        if (query.trim() === q) results = r
      } catch (e) {
        searchError = (e as Error).message.includes('fetch') ? 'No internet connection.' : (e as Error).message
      } finally {
        searching = false
      }
    }, 300)
  })

  function turnOn() {
    settings.showTrails = true
    saveSettings()
  }

  function open(t: TrailEntry) {
    flyToBBox(t.b)
    ui.openTrail = t.id
  }
</script>

{#if !settings.showTrails}
  <div class="notice">
    <p>
      Show trails from the US Geological Survey on the map. This uses the internet to fetch trail lines as you
      move the map. Trails you save on this device work with no signal.
    </p>
    <button class="btn primary" onclick={turnOn} data-testid="trails-on">Turn on US trails</button>
  </div>
{:else}
  <div class="row wrap toolbar">
    <input type="search" placeholder="Search trail names" bind:value={query} aria-label="Search trail names" data-testid="trail-search" />
    <select bind:value={settings.trailUse} onchange={saveSettings} aria-label="Show trails for" data-testid="trail-use">
      <option value="">All uses</option>
      {#each USES as u}<option value={u.letter}>{u.label}</option>{/each}
    </select>
  </div>
  {#if ui.soloTrail}
    <p class="notice">Only one trail is showing on the map. <button class="btn small" onclick={() => (ui.soloTrail = null)}>Show all trails</button></p>
  {/if}
  {#if trails.error}<p class="notice">{trails.error}</p>{/if}
  {#if searchError}<p class="notice">{searchError}</p>{/if}
  {#if searching}<p class="muted"><span class="spin"></span>Searching…</p>{/if}
  {#if query.trim().length >= 2 && !searching && !results.length && !searchError}<p class="muted">No trails found.</p>{/if}
  <ul class="items">
    {#each results as t (t.id)}
      <li>
        <div class="item">
          <button class="grow linklike" onclick={() => open(t)} data-testid="trail-row">
            <span class="name">{t.n}</span>
            <span class="muted small">{stateOf(t.id)} · {fmtDistance(t.mi * 1609.344, settings.units)}{#if t.no} · Trail {t.no}{/if}</span>
          </button>
        </div>
      </li>
    {/each}
  </ul>
  {#if results.length === 100}<p class="muted small">Showing the first 100. Type more of the name to narrow it down.</p>{/if}
  <p class="muted small">
    {#if trails.states?.length}
      Trails available for: {trails.states.map((s) => s.name).join(', ')}.{#if trails.built} Built {trails.built}.{/if}
    {/if}
    {#if settings.trailUse}Trails whose uses are not recorded are always shown.{/if}
    Tap a trail on the map to see it. Zoom in to about city level to see trails. Data: USGS National Transportation Dataset.
  </p>
{/if}

{#if isNative || TEST_MODE}
  <!-- Phone apps (and the automated tests): keep states' trail data for use with no signal. -->
  <KeepStates />
{/if}
