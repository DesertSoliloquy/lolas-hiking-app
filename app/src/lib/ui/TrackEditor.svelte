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
  import { fmtArea, fmtDateTime, fmtDistance, fmtDuration, fmtElevation } from '../geo/format'
  import { fillElevations, tilesNeeded } from '../geo/elevation'
  import { startFollowing } from '../route/follow.svelte'

  const t = $derived(editors.track)
  let points: TrackPoint[] = $state.raw([]) // raw: a track can have millions of points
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

  async function followIt() {
    if (!t) return
    const name = t.name
    await startFollowing(t.id)
    show(false)
    toast(`Following "${name}". You will be warned if you stray more than 60 m from it.`, 5000)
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

  // 2D to 3D: fill in missing heights from the terrain tiles (uses the internet, so ask first).
  const missing = $derived(points.reduce((n, p) => n + (p.ele == null ? 1 : 0), 0))
  let eleBusy = $state('')
  let eleStop: AbortController | null = null
  async function addElevations() {
    if (!t) return
    const tiles = tilesNeeded(points)
    const ok = await confirmDialog({
      title: 'Add elevations?',
      message: `${missing.toLocaleString()} points have no elevation. The app will download about ${tiles.toLocaleString()} terrain tiles (about ${Math.max(1, Math.round(tiles * 0.1))} MB) from the internet to look them up. Heights are accurate to about 10 to 30 m.`,
      confirmLabel: 'Download and add',
    })
    if (ok !== true) return
    const id = t.id
    const copy = points.map((p) => ({ ...p }))
    eleStop = new AbortController()
    try {
      eleBusy = 'Starting…'
      const n = await fillElevations(copy, (d, total) => (eleBusy = `${Math.round((d / Math.max(1, total)) * 100)}% done`), eleStop.signal)
      eleBusy = 'Saving…'
      const track = data.tracks.find((x) => x.id === id)
      const saved = track ? await saveTrack(track, copy) : null
      if (editors.track?.id === id) {
        points = copy
        if (saved) editors.track.stats = saved.stats
      }
      toast(`Added elevations to ${n.toLocaleString()} points.`)
    } catch (e) {
      toast((e as Error).message)
    } finally {
      eleBusy = ''
      eleStop = null
    }
  }

  const avgSpeed = $derived(t && t.stats.duration ? t.stats.distance / (t.stats.duration / 1000) : null)
</script>

{#if t}
  <Modal title={t.area ? 'Area' : 'Track'} onclose={close} wide>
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
    {#if t.area}
    <label class="field">Notes <input bind:value={t.startCaption} /></label>
    <dl class="stats" data-testid="area-stats">
      <div><dt>Area</dt><dd>{fmtArea(t.stats.areaM2 ?? 0, settings.units)}</dd></div>
      <div><dt>Distance around</dt><dd>{fmtDistance(t.stats.distance, settings.units)}</dd></div>
      <div><dt>Corners</dt><dd>{t.stats.pointCount.toLocaleString()}</dd></div>
    </dl>
    {:else}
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
    {#if missing > 0}
      <p class="muted small">
        {missing === points.length ? 'This track has no elevations (2D).' : `${missing.toLocaleString()} points have no elevation.`}
        {#if eleBusy}
          <span class="spin"></span>{eleBusy} <button class="btn small" onclick={() => eleStop?.abort()}>Stop</button>
        {:else}
          <button class="btn small" onclick={addElevations} data-testid="add-elevations">Add elevations from terrain</button>
        {/if}
      </p>
    {/if}
    {/if}
    <p class="muted small">
      {#if t.startedAt}{fmtDateTime(t.startedAt)} to {fmtDateTime(t.endedAt)} · {/if}{t.stats.pointCount.toLocaleString()} {t.area ? 'corners' : 'points'}
    </p>
    <div class="row wrap">
      <button class="btn" onclick={() => show(false)}>Show on map</button>
      <button class="btn" onclick={() => show(true)}>Show only this {t.area ? 'area' : 'track'}</button>
      {#if !t.area}<button class="btn" onclick={followIt} data-testid="trk-follow">Follow</button>{/if}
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
