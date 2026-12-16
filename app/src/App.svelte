<script lang="ts">
  import MapView from './lib/map/MapView.svelte'
  import About from './lib/tabs/About.svelte'
  import Settings from './lib/tabs/Settings.svelte'
  import ComingSoon from './lib/tabs/ComingSoon.svelte'
  import Waypoints from './lib/tabs/Waypoints.svelte'
  import Tracks from './lib/tabs/Tracks.svelte'
  import ConfirmHost from './lib/ui/ConfirmHost.svelte'
  import ExportDialog from './lib/ui/ExportDialog.svelte'
  import ImportDialog from './lib/ui/ImportDialog.svelte'
  import WaypointEditor from './lib/ui/WaypointEditor.svelte'
  import TrackEditor from './lib/ui/TrackEditor.svelte'
  import TrailPanel from './lib/ui/TrailPanel.svelte'
  import { ui, type Tab } from './lib/ui/state.svelte'
  import { loadAll } from './lib/data/store.svelte'
  import { onMount } from 'svelte'

  onMount(() => {
    loadAll()
  })

  const tabs: { id: Tab; label: string; icon: string }[] = [
    { id: 'map', label: 'Map', icon: 'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z M9 3v15 M15 6v15' },
    { id: 'waypoints', label: 'Waypoints', icon: 'M12 21s-6-5.5-6-11a6 6 0 0112 0c0 5.5-6 11-6 11z M12 10h.01' },
    { id: 'tracks', label: 'Tracks', icon: 'M4 19c3-6 5 2 8-4s5-8 8-10' },
    { id: 'maps', label: 'Maps', icon: 'M12 3v12 M7 10l5 5 5-5 M5 21h14' },
    { id: 'sync', label: 'Sync', icon: 'M4 12a8 8 0 0114-5l2 2 M20 12a8 8 0 01-14 5l-2-2 M20 4v5h-5 M4 20v-5h5' },
    { id: 'settings', label: 'Settings', icon: 'M12 15a3 3 0 100-6 3 3 0 000 6z M19 12l2-1-2-4-2 1-2-2V4h-4v2l-2 2-2-1-2 4 2 1v0l-2 1 2 4 2-1 2 2v2h4v-2l2-2 2 1 2-4z' },
    { id: 'about', label: 'About', icon: 'M12 21a9 9 0 100-18 9 9 0 000 18z M12 11v5 M12 8h.01' },
  ]

  const initial = (location.hash.slice(1) as Tab) || 'map'
  ui.tab = tabs.some((t) => t.id === initial) ? initial : 'map'
  const current = $derived(ui.tab)

  function select(id: Tab) {
    ui.tab = id
  }
  $effect(() => {
    const id = ui.tab
    history.replaceState(null, '', id === 'map' ? location.pathname : `#${id}`)
  })
</script>

<div class="shell">
  <main>
    <!-- The map stays mounted (hidden) so it does not reload when you switch tabs. -->
    <section class="map-wrap" class:hidden={current !== 'map'} aria-hidden={current !== 'map'}>
      <MapView visible={current === 'map'} />
    </section>

    {#if current === 'waypoints'}
      <Waypoints />
    {:else if current === 'tracks'}
      <Tracks />
    {:else if current === 'maps'}
      <ComingSoon title="Offline maps" milestone={5}>
        <p>On the phone apps: download an area for use with no signal, and delete it when done.</p>
      </ComingSoon>
    {:else if current === 'sync'}
      <ComingSoon title="Sync" milestone={4}>
        <p>Optional. Create an account only if you want to copy waypoints and tracks between your phone and this website.</p>
      </ComingSoon>
    {:else if current === 'settings'}
      <Settings />
    {:else if current === 'about'}
      <About />
    {/if}
  </main>

  <nav class="tabbar" aria-label="Main">
    {#each tabs as t (t.id)}
      <button
        class:active={current === t.id}
        aria-current={current === t.id ? 'page' : undefined}
        onclick={() => select(t.id)}
        data-testid={`tab-${t.id}`}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={t.icon} /></svg>
        <span>{t.label}</span>
      </button>
    {/each}
  </nav>
</div>

<WaypointEditor />
<TrackEditor />
<TrailPanel />
<ImportDialog />
<ExportDialog />
<ConfirmHost />
{#if ui.toast}<div class="toast" role="status" data-testid="toast">{ui.toast}</div>{/if}
