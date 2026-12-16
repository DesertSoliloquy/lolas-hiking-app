<script lang="ts">
  import { WAYPOINT_COLORS, colorHex, type ColorId } from '../data/types'
  let { value = $bindable(), label = 'Color' }: { value: ColorId; label?: string } = $props()
</script>

<label class="field">
  {label}
  <span class="color-row">
    <span class="swatch" style:background={colorHex(value)}></span>
    <select bind:value data-testid="color-select">
      {#each WAYPOINT_COLORS as c (c.id)}<option value={c.id}>{c.label}</option>{/each}
    </select>
  </span>
</label>

<style>
  .color-row { display: flex; gap: 0.5rem; align-items: center; }
  .color-row select { flex: 1; }
  .swatch { width: 1.4rem; height: 1.4rem; border-radius: 50%; border: 2px solid var(--border); flex: none; }
</style>
