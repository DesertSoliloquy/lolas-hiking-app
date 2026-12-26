<script lang="ts">
  import MapView from './lib/map/MapView.svelte'
  import About from './lib/tabs/About.svelte'
  import Settings from './lib/tabs/Settings.svelte'
  import Maps from './lib/tabs/Maps.svelte'
  import Sync from './lib/tabs/Sync.svelte'
  import Waypoints from './lib/tabs/Waypoints.svelte'
  import Tracks from './lib/tabs/Tracks.svelte'
  import ConfirmHost from './lib/ui/ConfirmHost.svelte'
  import ExportDialog from './lib/ui/ExportDialog.svelte'
  import ImportDialog from './lib/ui/ImportDialog.svelte'
  import WaypointEditor from './lib/ui/WaypointEditor.svelte'
  import TrackEditor from './lib/ui/TrackEditor.svelte'
  import TrailPanel from './lib/ui/TrailPanel.svelte'
  import { toast, ui, type Tab } from './lib/ui/state.svelte'
  import { resumeRecording } from './lib/gps/gps.svelte'
  import { loadAll } from './lib/data/store.svelte'
  import { onMount } from 'svelte'

  onMount(() => {
    loadAll()
    if (resumeRecording()) toast('Your track is still recording. The app was closed in the background, and it carried on where it left off.', 7000)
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

  // The tab from the address, else the one open last (the phone may have closed the app in the background).
  const TAB_KEY = 'lha.lastTab.v1'
  function lastTab(): string {
    try {
      const t = JSON.parse(localStorage.getItem(TAB_KEY) ?? '')
      return Date.now() - t.at < 3 * 3600_000 ? t.tab : ''
    } catch {
      return ''
    }
  }
  const initial = ((location.hash.slice(1) || lastTab()) as Tab) || 'map'
  ui.tab = tabs.some((t) => t.id === initial) ? initial : 'map'
  const current = $derived(ui.tab)

  function select(id: Tab) {
    ui.tab = id
  }
  $effect(() => {
    const id = ui.tab
    history.replaceState(null, '', id === 'map' ? location.pathname : `#${id}`)
  })
  function keepTab() {
    try {
      localStorage.setItem(TAB_KEY, JSON.stringify({ tab: ui.tab, at: Date.now() }))
    } catch {
      /* storage blocked */
    }
  }
  $effect(() => {
    void ui.tab
    keepTab()
  })
  onMount(() => {
    const onHide = () => document.hidden && keepTab()
    document.addEventListener('visibilitychange', onHide)
    return () => document.removeEventListener('visibilitychange', onHide)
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
      <Maps />
    {:else if current === 'sync'}
      <Sync />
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
