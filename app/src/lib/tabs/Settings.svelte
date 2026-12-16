<script lang="ts">
  import { settings, saveSettings } from '../settings.svelte'
</script>

<article class="page">
  <h1>Settings</h1>
  <p class="muted">Settings are kept in this browser only.</p>

  <fieldset>
    <legend>Units</legend>
    <label><input type="radio" name="units" value="imperial" bind:group={settings.units} onchange={saveSettings} /> Miles and feet</label>
    <label><input type="radio" name="units" value="metric" bind:group={settings.units} onchange={saveSettings} /> Kilometres and metres</label>
  </fieldset>

  <fieldset>
    <legend>Map layers</legend>
    <label><input type="checkbox" bind:checked={settings.showContours} onchange={saveSettings} /> Contour lines (zoom in to see them)</label>
    <label><input type="checkbox" bind:checked={settings.showHillshade} onchange={saveSettings} /> Hillshading</label>
  </fieldset>

  <p class="muted">More settings (GPS polling, orientation lock, coordinate formats) arrive with the phone apps.</p>
</article>
