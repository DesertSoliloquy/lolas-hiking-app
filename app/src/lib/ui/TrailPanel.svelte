<script lang="ts">
  // Details of one US trail, opened by tapping it on the map or in the US trails list.
  import Modal from './Modal.svelte'
  import { flyToBBox, toast, ui } from './state.svelte'
  import { openTrack } from './editors.svelte'
  import { settings } from '../settings.svelte'
  import { fmtDistance } from '../geo/format'
  import { downloadedTrack, downloadTrail, getTrail, trailName, usesText, type TrailEntry } from '../trails/trails.svelte'

  let trail: TrailEntry | null = $state(null)
  let failed = $state(false)
  let busy = $state('')

  $effect(() => {
    const id = ui.openTrail
    trail = null
    failed = false
    if (!id) return
    getTrail(id).then((t) => {
      if (ui.openTrail !== id) return
      trail = t
      failed = !t
    })
  })

  const saved = $derived(ui.openTrail ? downloadedTrack(ui.openTrail) : null)

  function close() {
    if (!busy) ui.openTrail = null
  }

  function showOnly() {
    if (!trail) return
    ui.soloTrail = trail.id
    flyToBBox(trail.b)
    ui.openTrail = null
  }

  async function download() {
    if (!trail) return
    try {
      busy = 'Downloading…'
      await downloadTrail(trail, (m) => (busy = m))
      toast(`"${trailName(trail)}" is saved on this device. Find it in Tracks.`)
    } catch (e) {
      toast(`Could not download: ${(e as Error).message}`)
    } finally {
      busy = ''
    }
  }
</script>

{#if ui.openTrail}
  <Modal title="Trail" onclose={close}>
    {#if trail}
      <h3 class="tname" data-testid="trail-name">{trailName(trail)}</h3>
      <p class="muted">
        {fmtDistance(trail.mi * 1609.344, settings.units)}
        {#if trail.no}· Trail {trail.no}{/if}
      </p>
      <p>{usesText(trail.u)}</p>
      {#if trail.by}<p class="muted small">Maintained by {trail.by}</p>{/if}
      <p class="muted small">Source: USGS National Transportation Dataset. Trail data can be out of date; check with the land manager.</p>
    {:else if failed}
      <p>This trail's details could not be loaded. Check your internet connection.</p>
    {:else}
      <p class="muted">Loading…</p>
    {/if}
    {#snippet footer()}
      {#if trail}
        {#if ui.soloTrail === trail.id}
          <button class="btn" onclick={() => (ui.soloTrail = null)}>Show all trails</button>
        {:else}
          <button class="btn" onclick={showOnly} data-testid="trail-solo">Show only this trail</button>
        {/if}
        {#if saved}
          <button class="btn primary" onclick={() => { const id = saved.id; ui.openTrail = null; openTrack(id) }} data-testid="trail-open-track">Saved: open it</button>
        {:else}
          <button class="btn primary" onclick={download} disabled={!!busy} data-testid="trail-download">{#if busy}<span class="spin"></span>{busy}{:else}Save on this device{/if}</button>
        {/if}
      {/if}
    {/snippet}
  </Modal>
{/if}

<style>
  .tname {
    margin: 0 0 0.25rem;
    font-size: 1.15rem;
  }
  p {
    margin: 0.35rem 0;
  }
</style>
