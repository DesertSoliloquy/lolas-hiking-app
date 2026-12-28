<script lang="ts">
  import CategoryEditor from '../ui/CategoryEditor.svelte'
  import { data, blankCategory, deleteCategory, getTrackPoints, dumpAll } from '../data/store.svelte'
  import { colorHex, type Category } from '../data/types'
  import { openWaypoint } from '../ui/editors.svelte'
  import { confirmDialog, dialogs, openExport } from '../ui/dialogs.svelte'
  import { settings } from '../settings.svelte'
  import { fmtElevation, fmtPosition } from '../geo/format'
  import { toast } from '../ui/state.svelte'
  import { openGroups, setGroups, toggleGroup } from '../ui/fold.svelte'

  let search = $state('')
  let editingCat: Category | null = $state(null)

  const groups = $derived.by(() => {
    const q = search.trim().toLowerCase()
    const match = (s: string) => !q || s.toLowerCase().includes(q)
    const list = [...data.categories.map((c) => ({ cat: c as Category | null, key: c.id })), { cat: null, key: 'none' }]
    return list
      .map(({ cat, key }) => ({
        cat,
        key,
        waypoints: data.waypoints.filter((w) => (w.categoryId ?? null) === (cat?.id ?? null) && (match(w.name) || match(w.notes))),
        trackCount: data.tracks.filter((t) => (t.categoryId ?? null) === (cat?.id ?? null)).length,
      }))
      .filter((g) => (q ? g.waypoints.length : g.cat || g.waypoints.length))
  })
  // While searching, every group with a match is open, so the matches show at once.
  const isOpen = (key: string) => !!search.trim() || groups.length === 1 || !!openGroups['w:' + key]

  function exportCategory(cat: Category | null) {
    const id = cat?.id ?? null
    const title = cat?.name ?? 'Uncategorised'
    openExport(title, async () => ({
      title,
      categories: data.categories,
      waypoints: $state.snapshot(data.waypoints.filter((w) => (w.categoryId ?? null) === id)),
      tracks: await Promise.all(
        data.tracks.filter((t) => (t.categoryId ?? null) === id).map(async (t) => ({ track: $state.snapshot(t), points: await getTrackPoints(t.id) })),
      ),
    }))
  }

  function exportAll() {
    openExport('All waypoints and tracks', async () => ({
      title: 'All waypoints and tracks',
      categories: data.categories,
      waypoints: $state.snapshot(data.waypoints),
      tracks: await Promise.all(data.tracks.map(async (t) => ({ track: $state.snapshot(t), points: await getTrackPoints(t.id) }))),
    }))
  }

  async function removeCategory(cat: Category) {
    const wc = data.waypoints.filter((w) => w.categoryId === cat.id).length
    const tc = data.tracks.filter((t) => t.categoryId === cat.id).length
    const choice = await confirmDialog({
      title: `Delete "${cat.name}"?`,
      message:
        wc + tc
          ? `It holds ${wc} waypoints and ${tc} tracks.\n\nDelete everything in it too, or keep them without a category? Deleting cannot be undone.`
          : 'The category is empty. This cannot be undone.',
      confirmLabel: wc + tc ? 'Delete everything' : 'Delete',
      altLabel: wc + tc ? 'Keep the items' : undefined,
      danger: true,
    })
    if (choice === false) return
    await deleteCategory(cat.id, choice === true)
    toast('Category deleted.')
  }

  function pickFile(e: Event) {
    const input = e.target as HTMLInputElement
    if (input.files?.[0]) dialogs.importFile = input.files[0]
    input.value = ''
  }

  async function backup() {
    const all = await dumpAll()
    const { downloadFile } = await import('../ui/dialogs.svelte')
    void downloadFile(JSON.stringify({ app: "Lola's Hiking App", version: 1, exportedAt: new Date().toISOString(), ...all }), 'application/json', `lolas-hiking-backup-${new Date().toISOString().slice(0, 10)}.json`)
    toast('Backup saved.')
  }
</script>

<article class="page">
  <h1>Waypoints</h1>
  <div class="row wrap toolbar">
    <input type="search" placeholder="Search waypoints" bind:value={search} aria-label="Search waypoints" />
    <button class="btn" onclick={() => (editingCat = blankCategory())} data-testid="new-category">New category</button>
    <label class="btn">Import<input type="file" accept=".gpx,.kml,.kmz,.geojson,.json,.csv" onchange={pickFile} hidden data-testid="import-input" /></label>
    <button class="btn" onclick={exportAll}>Export all</button>
    <button class="btn" onclick={backup}>Backup</button>
  </div>

  {#if !data.waypoints.length && !data.categories.length}
    <p class="muted">No waypoints yet. On the Map tab, tap <strong>Add waypoint</strong> and then tap the map, or import a file.</p>
  {/if}

  {#if groups.length > 1 && !search.trim()}
    <div class="foldall">
      <button class="btn small" onclick={() => setGroups(groups.map((g) => 'w:' + g.key), true)} data-testid="wpt-open-all">Open all</button>
      <button class="btn small" onclick={() => setGroups(groups.map((g) => 'w:' + g.key), false)} data-testid="wpt-close-all">Close all</button>
    </div>
  {/if}
  {#if search.trim() && !groups.length}<p class="muted">No waypoints match.</p>{/if}

  {#each groups as g (g.key)}
    <section class="group">
      <header>
        <button class="grouphead" onclick={() => toggleGroup('w:' + g.key)} aria-expanded={isOpen(g.key)} data-testid="wpt-group">
          <span class="fold" class:open={isOpen(g.key)} aria-hidden="true">▸</span>
          <span class="dot" style:background={g.cat ? colorHex(g.cat.color) : 'var(--border)'}></span>
          <strong>{g.cat?.name ?? 'No category'}</strong>
          <span class="muted small">{g.waypoints.length} waypoints · {g.trackCount} tracks</span>
        </button>
        <span class="row">
          <button class="btn small" onclick={() => exportCategory(g.cat)}>Export</button>
          {#if g.cat}
            <button class="btn small" onclick={() => (editingCat = structuredClone($state.snapshot(g.cat!)))}>Edit</button>
            <button class="btn small danger" onclick={() => removeCategory(g.cat!)}>Delete</button>
          {/if}
        </span>
      </header>
      {#if isOpen(g.key)}
        <ul class="items">
          {#each g.waypoints as w (w.id)}
            <li>
              <button class="item" onclick={() => openWaypoint(w.id)} data-testid="wpt-row">
                <span class="dot" style:background={colorHex(w.color)}></span>
                <span class="grow">
                  <span class="name">{w.name}</span>
                  <span class="muted small">{fmtPosition(w.lat, w.lon, settings.coordFormat)} · {fmtElevation(w.ele, settings.units)}</span>
                </span>
              </button>
            </li>
          {:else}
            <li class="muted small empty">No waypoints here.</li>
          {/each}
        </ul>
      {/if}
    </section>
  {/each}
</article>

<CategoryEditor bind:category={editingCat} />
