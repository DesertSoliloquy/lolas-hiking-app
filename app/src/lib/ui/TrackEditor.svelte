<script lang="ts">
  import Modal from './Modal.svelte'
  import ColorSelect from './ColorSelect.svelte'
  import ElevationProfile from './ElevationProfile.svelte'
  import { editors } from './editors.svelte'
  import { confirmDialog, openExport } from './dialogs.svelte'
  import { flyToBBox, toast, ui } from './state.svelte'
  import { data, deleteTrack, getTrackPoints, saveTrack } from '../data/store.svelte'
  import type { TrackPoint } from '../data/types'
  import { settings } from '../settings.svelte'
  import { fmtDateTime, fmtDistance, fmtDuration, fmtElevation } from '../geo/format'

  const t = $derived(editors.track)
  let points: TrackPoint[] = $state([])
  $effect(() => {
    const id = t?.id
    if (id) getTrackPoints(id).then((p) => (points = p))
  })

  function close() {
    editors.track = null
  }

  async function save() {
    if (!t) return
    await saveTrack(t)
    toast('Track saved.')
    close()
  }

  async function remove() {
    if (!t) return
    const ok = await confirmDialog({
      title: 'Delete track?',
      message: `"${t.name}" will be deleted. This cannot be undone.`,
      confirmLabel: 'Delete',
      danger: true,
    })
    if (ok !== true) return
    if (ui.soloTrack === t.id) ui.soloTrack = null
    await deleteTrack(t.id)
    toast('Track deleted.')
    close()
  }

  function show(solo: boolean) {
    if (!t?.stats.bbox) return
    ui.soloTrack = solo ? t.id : null
    flyToBBox(t.stats.bbox)
    close()
  }

  function exportOne() {
    if (!t) return
    const snap = $state.snapshot(t)
    openExport(t.name, async () => ({ title: snap.name, categories: data.categories, waypoints: [], tracks: [{ track: snap, points: await getTrackPoints(snap.id) }] }))
  }

  const avgSpeed = $derived(t && t.stats.duration ? t.stats.distance / (t.stats.duration / 1000) : null)
</script>

{#if t}
  <Modal title="Track" onclose={close} wide>
    <label class="field">Name <input bind:value={t.name} data-testid="trk-name" /></label>
    <div class="grid2">
      <label class="field">
        Category
        <select bind:value={t.categoryId}>
          <option value={null}>No category</option>
          {#each data.categories as c (c.id)}<option value={c.id}>{c.name}</option>{/each}
        </select>
      </label>
      <ColorSelect bind:value={t.color} label="Line color" />
    </div>
    <label class="field">Start caption <input bind:value={t.startCaption} /></label>
    <label class="field">End caption <input bind:value={t.endCaption} /></label>

    <dl class="stats">
      <div><dt>Distance</dt><dd>{fmtDistance(t.stats.distance, settings.units)}</dd></div>
      <div><dt>Time</dt><dd>{fmtDuration(t.stats.duration)}</dd></div>
      <div><dt>Avg speed</dt><dd>{avgSpeed ? (settings.units === 'imperial' ? `${(avgSpeed * 2.236936).toFixed(1)} mph` : `${(avgSpeed * 3.6).toFixed(1)} km/h`) : '—'}</dd></div>
      <div><dt>Climb</dt><dd>{fmtElevation(t.stats.gain, settings.units)}</dd></div>
      <div><dt>Descent</dt><dd>{fmtElevation(t.stats.loss, settings.units)}</dd></div>
      <div><dt>High / low</dt><dd>{fmtElevation(t.stats.maxEle, settings.units)} / {fmtElevation(t.stats.minEle, settings.units)}</dd></div>
    </dl>
    <ElevationProfile {points} />
    <p class="muted small">
      {#if t.startedAt}{fmtDateTime(t.startedAt)} to {fmtDateTime(t.endedAt)} · {/if}{t.stats.pointCount.toLocaleString()} points
    </p>
    <div class="row wrap">
      <button class="btn" onclick={() => show(false)}>Show on map</button>
      <button class="btn" onclick={() => show(true)}>Show only this track</button>
      <button class="btn" onclick={exportOne}>Export</button>
    </div>
    {#snippet footer()}
      <button class="btn danger" onclick={remove} style="margin-right:auto">Delete</button>
      <button class="btn" onclick={close}>Cancel</button>
      <button class="btn primary" onclick={save} data-testid="trk-save">Save</button>
    {/snippet}
  </Modal>
{/if}

<style>
  .stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.5rem; margin: 0.75rem 0; }
  .stats div { background: var(--bg); border-radius: 8px; padding: 0.4rem 0.6rem; }
  dt { font-size: 0.75rem; color: var(--muted); }
  dd { margin: 0; font-weight: 600; }
</style>
