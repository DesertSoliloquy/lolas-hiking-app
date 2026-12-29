<script lang="ts">
  import Modal from './Modal.svelte'
  import ColorSelect from './ColorSelect.svelte'
  import { editors } from './editors.svelte'
  import { confirmDialog, openExport } from './dialogs.svelte'
  import { flyToPoint, toast, ui } from './state.svelte'
  import { data, deleteWaypoint, saveWaypoint } from '../data/store.svelte'
  import { settings } from '../settings.svelte'
  import { startWalk } from '../gps/walk.svelte'
  import { gps } from '../gps/gps.svelte'
  import { compass } from '../gps/compass.svelte'
  import { isNative, TEST_MODE } from '../platform'
  import { flyToBBox } from './state.svelte'
  import { fmtDateTime, fmtElevation } from '../geo/format'
  import { terrainElevation } from '../geo/elevation'

  const w = $derived(editors.waypoint)

  // Elevation is edited in the user's units but stored in metres.
  const toUnit = (m: number | null) => (m == null ? '' : String(Math.round((settings.units === 'imperial' ? m * 3.28084 : m) * 10) / 10))
  let eleText = $state('')
  let latText = $state('')
  let lonText = $state('')
  let lastId = ''
  $effect(() => {
    if (w && w.id !== lastId) {
      lastId = w.id
      eleText = toUnit(w.ele)
      latText = w.lat.toFixed(6)
      lonText = w.lon.toFixed(6)
    }
  })

  function close() {
    editors.waypoint = null
    lastId = ''
  }

  async function save() {
    if (!w) return
    const lat = Number(latText)
    const lon = Number(lonText)
    if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lon) || Math.abs(lon) > 180) {
      toast('Latitude must be -90 to 90 and longitude -180 to 180.')
      return
    }
    if (lat !== Number(w.lat.toFixed(6)) || lon !== Number(w.lon.toFixed(6))) {
      w.lat = lat
      w.lon = lon
    }
    const e = eleText.trim() === '' ? null : Number(eleText)
    if (e != null && !Number.isFinite(e)) {
      toast('Elevation must be a number.')
      return
    }
    const metres = e == null ? null : settings.units === 'imperial' ? e / 3.28084 : e
    if ((metres == null) !== (w.ele == null) || (metres != null && Math.abs(metres - (w.ele ?? 0)) > 0.06)) {
      w.ele = metres
      w.eleSource = metres == null ? 'none' : 'manual'
    }
    await saveWaypoint(w)
    toast(editors.waypointIsNew ? 'Waypoint added.' : 'Waypoint saved.')
    close()
  }

  async function remove() {
    if (!w) return
    const ok = await confirmDialog({
      title: 'Delete waypoint?',
      message: `"${w.name || 'This waypoint'}" will be deleted. This cannot be undone.`,
      confirmLabel: 'Delete',
      danger: true,
    })
    if (ok !== true) return
    await deleteWaypoint(w.id)
    toast('Waypoint deleted.')
    close()
  }

  async function lookUpElevation() {
    if (!w) return
    const e = await terrainElevation(Number(latText), Number(lonText))
    if (e == null) toast('Could not reach the elevation data.')
    else {
      w.ele = e
      w.eleSource = 'terrain'
      eleText = toUnit(e)
    }
  }

  function measureFrom() {
    if (!w) return
    ui.measure = [w.id]
    ui.mapMode = 'measure'
    close()
    ui.tab = 'map'
    toast('Now tap a second waypoint.')
  }

  // The website has no GPS (it never asks for your location), so it offers this only with the simulator.
  const canWalk = $derived(isNative || TEST_MODE || gps.source !== 'none')

  function walkHere() {
    if (!w) return
    startWalk(w.id)
    const f = gps.fix
    ui.tab = 'map'
    // With the map turning, it stays centred on you. Otherwise show both ends of the line.
    if (!compass.turnMap) {
      if (f) flyToBBox([Math.min(f.lon, w.lon), Math.min(f.lat, w.lat), Math.max(f.lon, w.lon), Math.max(f.lat, w.lat)])
      else flyToPoint(w.lon, w.lat)
    }
    close()
  }

  function exportOne() {
    if (!w) return
    const snap = $state.snapshot(w)
    openExport(w.name || 'Waypoint', async () => ({ title: snap.name, categories: data.categories, waypoints: [snap], tracks: [] }))
  }
  const ELE_SOURCE: Record<string, string> = { gps: 'GPS', terrain: 'terrain map', file: 'imported file', manual: 'typed in' }
  const infoLine = $derived(
    [
      w?.time != null ? `Recorded ${fmtDateTime(w.time)}` : '',
      w?.accuracy != null ? `GPS error ±${fmtElevation(w.accuracy, settings.units)}` : '',
      w && w.readings > 1 ? `average of ${w.readings} readings` : '',
      w && w.eleSource !== 'none' ? `elevation from ${ELE_SOURCE[w.eleSource] ?? w.eleSource}` : '',
    ].filter(Boolean).join(' · '),
  )
</script>

{#if w}
  <Modal title={editors.waypointIsNew ? 'New waypoint' : 'Waypoint'} onclose={close}>
    <label class="field">Name <input bind:value={w.name} placeholder="Waypoint name" data-testid="wpt-name" /></label>
    <label class="field">
      Category
      <select bind:value={w.categoryId}>
        <option value={null}>No category</option>
        {#each data.categories as c (c.id)}<option value={c.id}>{c.name}</option>{/each}
      </select>
    </label>
    <ColorSelect bind:value={w.color} />
    <label class="field">Notes <textarea bind:value={w.notes} rows="3"></textarea></label>
    <div class="grid2">
      <label class="field">Latitude <input bind:value={latText} inputmode="decimal" /></label>
      <label class="field">Longitude <input bind:value={lonText} inputmode="decimal" /></label>
    </div>
    <label class="field">
      Elevation ({settings.units === 'imperial' ? 'feet' : 'metres'})
      <span class="row"><input bind:value={eleText} inputmode="decimal" /><button class="btn" type="button" onclick={lookUpElevation}>From terrain</button></span>
    </label>
    {#if infoLine}<p class="muted small">{infoLine}</p>{/if}
    {#if !editors.waypointIsNew}
      <div class="row wrap">
        {#if canWalk}<button class="btn primary" onclick={walkHere} data-testid="walk-here">🚶 Walk here</button>{/if}
        <button class="btn" onclick={() => { flyToPoint(w.lon, w.lat); close() }}>Show on map</button>
        <button class="btn" onclick={measureFrom}>Measure from here</button>
        <button class="btn" onclick={exportOne}>Export</button>
      </div>
    {/if}
    {#snippet footer()}
      {#if !editors.waypointIsNew}<button class="btn danger" onclick={remove} style="margin-right:auto">Delete</button>{/if}
      <button class="btn" onclick={close}>Cancel</button>
      <button class="btn primary" onclick={save} data-testid="wpt-save">Save</button>
    {/snippet}
  </Modal>
{/if}
