<script lang="ts">
  // "Keep on this device": choose which states' trail data the phone keeps for use with no signal.
  import { onMount } from 'svelte'
  import { canUseInternet } from '../settings.svelte'
  import { confirmDialog } from '../ui/dialogs.svelte'
  import { toast } from '../ui/state.svelte'
  import { formatBytes } from '../offline/plan'
  import { cancelKeep, isKept, keepState, kept, loadKept, removeState } from './keep.svelte'
  import { loadStates, trails, type TrailState } from './trails.svelte'

  onMount(() => {
    loadKept()
    if (canUseInternet()) loadStates()
  })

  // The server's list when online; offline, just the kept states.
  const list = $derived<(TrailState & { bytes?: number })[]>(
    trails.states?.length
      ? (trails.states as (TrailState & { bytes?: number })[])
      : kept.states.map((k) => ({ code: k.code, name: k.name, trails: k.trails, bytes: k.bytes })),
  )

  async function keep(st: TrailState & { bytes?: number }) {
    try {
      await keepState(st)
      toast(`${st.name} trails are now kept on this device.`)
    } catch (e) {
      toast((e as Error).message, 6000)
    }
  }

  async function remove(code: string, name: string) {
    const ok = await confirmDialog({
      title: `Remove ${name} trails from this device?`,
      message: 'Trail search, the trails on the map and "follow trails" will need the internet for this state again. Trails you saved as tracks are not affected.',
      confirmLabel: 'Remove',
      danger: true,
    })
    if (ok !== true) return
    await removeState(code)
    toast(`${name} trails removed from this device.`)
  }
</script>

<section class="keep" data-testid="keep-states">
  <h2>Keep on this device</h2>
  <p class="muted small">
    Kept states work with no signal: trail search, the trails on the map, and "follow trails" when planning a route.
  </p>
  {#if !list.length}
    <p class="muted small">{canUseInternet() ? (trails.loadingStates ? 'Loading the list of states…' : trails.error || 'No states available.') : 'None kept. Turn on "Online" to choose states.'}</p>
  {/if}
  <ul>
    {#each list as st (st.code)}
      {@const k = kept.states.find((x) => x.code === st.code)}
      <li data-testid={`keep-${st.code}`}>
        <div class="grow">
          <strong>{st.name}</strong>
          <span class="muted small">
            {st.trails.toLocaleString()} trails ·
            {#if k}kept, {formatBytes(k.bytes)}{:else if st.bytes}about {formatBytes(st.bytes)}{:else}size shown after saving{/if}
          </span>
          {#if kept.job?.code === st.code}
            <progress max={kept.job.total} value={kept.job.done}></progress>
            <span class="muted small">{kept.job.done} of {kept.job.total} files, {formatBytes(kept.job.bytes)}</span>
          {/if}
        </div>
        {#if kept.job?.code === st.code}
          <button class="btn small" onclick={cancelKeep}>Cancel</button>
        {:else if isKept(st.code)}
          <button class="btn small danger" onclick={() => remove(st.code, st.name)} disabled={!!kept.job} data-testid={`remove-${st.code}`}>Remove</button>
        {:else}
          <button class="btn small" onclick={() => keep(st)} disabled={!!kept.job || !canUseInternet()} data-testid={`keep-btn-${st.code}`}>Keep</button>
        {/if}
      </li>
    {/each}
  </ul>
</section>

<style>
  .keep { margin-top: 1.25rem; border-top: 1px solid var(--border); padding-top: 0.75rem; }
  .keep h2 { font-size: 1.05rem; margin: 0 0 0.25rem; }
  ul { list-style: none; padding: 0; margin: 0.5rem 0 0; display: flex; flex-direction: column; gap: 8px; }
  li { display: flex; gap: 8px; align-items: center; border: 1px solid var(--border); border-radius: 8px; padding: 8px 10px; background: var(--panel); }
  .grow { flex: 1; display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .small { font-size: 0.85rem; }
  progress { width: 100%; }
</style>
