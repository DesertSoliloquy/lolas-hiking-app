<script lang="ts">
  import { settings, saveSettings } from '../settings.svelte'
  import { data, getTrackPoints, restoreAll, wipeAllLocal } from '../data/store.svelte'
  import { confirmDialog } from '../ui/dialogs.svelte'
  import { resetSyncPosition } from '../sync/sync.svelte'
  import { isNative } from '../platform'
  import { gps, startSimulator, stopSimulator } from '../gps/gps.svelte'
  import { toast, ui } from '../ui/state.svelte'

  const POLL_CHOICES = [0, ...Array.from({ length: 20 }, (_, i) => (i + 1) * 30)]
  const pollLabel = (s: number) => (s === 0 ? 'Off (0 seconds)' : s < 60 ? `${s} seconds` : s % 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s / 60} min`)

  let simTrack = $state('')

  async function startSim() {
    const t = data.tracks.find((x) => x.id === simTrack)
    if (!t) {
      toast('Choose a track to replay.')
      return
    }
    startSimulator(await getTrackPoints(t.id), t.name)
    ui.tab = 'map'
    toast(`Simulating GPS along "${t.name}".`)
  }

  async function restore(e: Event) {
    const input = e.target as HTMLInputElement
    const f = input.files?.[0]
    input.value = ''
    if (!f) return
    try {
      const b = JSON.parse(await f.text())
      if (!Array.isArray(b.waypoints) || !Array.isArray(b.tracks)) throw new Error('not a backup file')
      const n = await restoreAll(b)
      toast(`Restored ${n} items.`)
    } catch (err) {
      toast(`Could not restore: ${(err as Error).message}`)
    }
  }

  async function wipe() {
    const ok = await confirmDialog({
      title: 'Delete everything on this device?',
      message: `All ${data.waypoints.length} waypoints, ${data.tracks.length} tracks and ${data.categories.length} categories here will be deleted. Make a backup first if you may want them back. This cannot be undone.`,
      confirmLabel: 'Delete everything',
      danger: true,
    })
    if (ok !== true) return
    const n = await wipeAllLocal()
    resetSyncPosition() // if signed in, the next sync brings the server's copies back
    toast(`Deleted ${n} ${n === 1 ? 'item' : 'items'} from this device.`)
  }
</script>

<article class="page">
  <h1>Settings</h1>
  <p class="muted">Settings are kept in this browser only.</p>

  <fieldset>
    <legend>Units</legend>
    <label><input type="radio" name="units" value="imperial" bind:group={settings.units} onchange={saveSettings} /> Miles and feet</label>
    <label><input type="radio" name="units" value="metric" bind:group={settings.units} onchange={saveSettings} /> Kilometers and meters</label>
  </fieldset>

  <fieldset>
    <legend>Coordinates</legend>
    <label><input type="radio" name="coords" value="dd" bind:group={settings.coordFormat} onchange={saveSettings} /> Decimal degrees (40.00360° N, 105.29970° W)</label>
    <label><input type="radio" name="coords" value="dm" bind:group={settings.coordFormat} onchange={saveSettings} /> Degrees and minutes (40° 0.216′ N)</label>
    <label><input type="radio" name="coords" value="dms" bind:group={settings.coordFormat} onchange={saveSettings} /> Degrees, minutes, seconds (40° 0′ 13.0″ N)</label>
    <label><input type="radio" name="coords" value="utm" bind:group={settings.coordFormat} onchange={saveSettings} data-testid="coord-utm" /> UTM (13T 474,419 E 4,428,200 N), as on USGS maps</label>
  </fieldset>

  <fieldset>
    <legend>Map layers</legend>
    <label><input type="checkbox" bind:checked={settings.showContours} onchange={saveSettings} /> Contour lines (zoom in to see them; USGS Topo has its own)</label>
    <label><input type="checkbox" bind:checked={settings.showHillshade} onchange={saveSettings} /> Hillshading</label>
    <label><input type="checkbox" bind:checked={settings.showTrails} onchange={saveSettings} data-testid="trails-setting" /> US trails (fetched from the internet while shown; search them in Tracks)</label>
    <label><input type="checkbox" bind:checked={settings.showLand} onchange={saveSettings} data-testid="land-setting" /> Public land: who manages it, and wilderness (USGS; tap the map for details)</label>
    <label><input type="checkbox" bind:checked={settings.showGpsBox} onchange={saveSettings} data-testid="gps-box-setting" /> GPS box (accuracy and your coordinates)</label>
    <label><input type="checkbox" checked={!settings.offlineHintHidden} onchange={(e) => { settings.offlineHintHidden = !e.currentTarget.checked; saveSettings() }} data-testid="offline-hint-setting" /> When offline, say so where no map is downloaded</label>
  </fieldset>

  <fieldset>
    <legend>GPS</legend>
    <label class="field">
      Time between location readings
      <select bind:value={settings.pollSeconds} onchange={saveSettings} data-testid="poll">
        {#each POLL_CHOICES as s}<option value={s}>{pollLabel(s)}</option>{/each}
      </select>
    </label>
    <p class="muted small">How often a point is added to a track being recorded. "Off" adds none. In the phone apps GPS itself stays on until you tap GPS on the map, so turn it off there to save battery. Waypoint averaging always reads every 15 seconds while it runs.</p>
  </fieldset>

  <fieldset>
    <legend>GPS simulator (for testing)</legend>
    <p class="muted small">This website never asks for your location. The simulator replays one of your tracks as if you were walking it, so recording, live distance, averaging and error circles can be tested at a desk.</p>
    <label><input type="checkbox" bind:checked={settings.simulator} onchange={() => { saveSettings(); if (!settings.simulator) stopSimulator() }} data-testid="sim-enable" /> Show the simulator</label>
    {#if settings.simulator}
      <label class="field">
        Track to replay
        <select bind:value={simTrack} data-testid="sim-track">
          <option value="">Choose a track…</option>
          {#each data.tracks as t (t.id)}<option value={t.id}>{t.name}</option>{/each}
        </select>
      </label>
      <label class="field">
        Speed
        <select bind:value={settings.simSpeed} onchange={saveSettings}>
          <option value={1}>Real time</option>
          <option value={10}>10 × faster</option>
          <option value={60}>60 × faster</option>
          <option value={300}>300 × faster</option>
        </select>
      </label>
      <div class="row">
        {#if gps.source === 'simulator'}
          <button class="btn danger" onclick={stopSimulator}>Stop simulator</button>
          <span class="muted small">Replaying "{gps.simTrackName}"{gps.simDone ? ' (reached the end)' : ''}</span>
        {:else}
          <button class="btn primary" onclick={startSim} data-testid="sim-start">Start simulator</button>
        {/if}
      </div>
    {/if}
  </fieldset>

  <fieldset>
    <legend>Backup</legend>
    <p class="muted small">"Backup" on the Waypoints tab saves everything to one file. Restore it here, on this or another device.</p>
    <label class="btn">Restore a backup<input type="file" accept=".json" onchange={restore} hidden /></label>
  </fieldset>

  <fieldset>
    <legend>Delete from this device</legend>
    <p class="muted small">
      Deletes every waypoint, track and category kept {isNative ? 'in this app' : 'in this browser'}.
      Your sync account and anything on the server stay. Downloaded maps and kept US trail states stay too.
    </p>
    <button class="btn danger" onclick={wipe} disabled={!data.waypoints.length && !data.tracks.length && !data.categories.length} data-testid="wipe-local">
      Delete all my waypoints and tracks here…
    </button>
  </fieldset>

</article>
