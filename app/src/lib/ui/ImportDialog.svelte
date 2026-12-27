<script lang="ts">
  import Modal from './Modal.svelte'
  import { dialogs } from './dialogs.svelte'
  import { flyToBBox, toast } from './state.svelte'
  import { parseFile, type ImportResult } from '../formats/formats'
  import { blankCategory, blankTrack, blankWaypoint, data, saveCategory, saveTrack, saveWaypoints } from '../data/store.svelte'
  import type { Waypoint } from '../data/types'

  let result: ImportResult | null = $state.raw(null)
  let error = $state('')
  let parsing = $state(false)
  let saving = $state(false)
  let progress = $state(0) // 0..1
  /** 'new' | 'file' | 'none' | <category id> */
  let target = $state('new')
  let newName = $state('')

  $effect(() => {
    const f = dialogs.importFile
    if (!f) return
    result = null
    error = ''
    parsing = true
    newName = f.name.replace(/\.[^.]+$/, '')
    // Let the spinner appear before the (possibly long) reading starts.
    new Promise((r) => setTimeout(r, 50))
      .then(() => parseFile(f))
      .then((r) => {
        result = r
        target = fileCategories(r).length ? 'file' : 'new'
      })
      .catch((e) => (error = (e as Error).message))
      .finally(() => (parsing = false))
  })

  function fileCategories(r: ImportResult): string[] {
    return [...new Set([...r.waypoints, ...r.tracks].map((x) => x.category).filter((c): c is string => !!c))]
  }

  function close() {
    if (saving) return
    dialogs.importFile = null
    result = null
  }

  async function doImport() {
    if (!result) return
    saving = true
    progress = 0
    await new Promise((r) => setTimeout(r, 30)) // show the spinner before the work starts
    try {
      // Work out the category for each item.
      const catIds = new Map<string, string>()
      const findOrMake = async (name: string) => {
        if (catIds.has(name)) return catIds.get(name)!
        const existing = data.categories.find((c) => c.name.toLowerCase() === name.toLowerCase())
        const id = existing ? existing.id : (await saveCategory(blankCategory(name, 'green'))).id
        catIds.set(name, id)
        return id
      }
      let fixed: string | null = null
      if (target === 'new') fixed = await findOrMake(newName.trim() || 'Imported')
      else if (target !== 'file' && target !== 'none') fixed = target
      const catFor = async (c: string | null) => (target === 'file' ? (c ? await findOrMake(c) : null) : fixed)

      const total = result.waypoints.length + result.tracks.reduce((s, t) => s + 1 + t.points.length / 5000, 0)
      let done = 0

      const wpts: Waypoint[] = []
      for (const w of result.waypoints) {
        wpts.push(
          blankWaypoint(w.lat, w.lon, {
            name: w.name,
            notes: w.notes,
            ele: w.ele,
            eleSource: w.ele != null ? 'file' : 'none',
            time: w.time,
            color: w.color ?? 'red',
            categoryId: await catFor(w.category),
          }),
        )
      }
      if (wpts.length) await saveWaypoints(wpts)
      done += wpts.length
      progress = done / total

      let bbox: [number, number, number, number] | null = null
      const grow = (b: [number, number, number, number] | null) => {
        if (!b) return
        bbox = bbox ? [Math.min(bbox[0], b[0]), Math.min(bbox[1], b[1]), Math.max(bbox[2], b[2]), Math.max(bbox[3], b[3])] : b
      }
      for (const w of wpts) grow([w.lon, w.lat, w.lon, w.lat])

      for (const t of result.tracks) {
        const saved = await saveTrack(
          blankTrack({ name: t.name, startCaption: t.notes, color: t.color ?? (t.area ? 'purple' : 'blue'), categoryId: await catFor(t.category), ...(t.area ? { area: true } : {}) }),
          t.points,
        )
        grow(saved.stats.bbox)
        done += 1 + t.points.length / 5000
        progress = done / total
        await new Promise((r) => setTimeout(r)) // let the screen update between big tracks
      }
      toast(`Imported ${wpts.length} waypoints and ${result.tracks.length} tracks.`)
      dialogs.importFile = null
      result = null
      if (bbox) flyToBBox(bbox)
    } catch (e) {
      error = `Import stopped: ${(e as Error).message}`
    } finally {
      saving = false
    }
  }
</script>

{#if dialogs.importFile}
  <Modal title="Import file" onclose={close}>
    <p class="muted">{dialogs.importFile.name}</p>
    {#if parsing}
      <p data-testid="busy"><span class="spin"></span>Reading the file… Big files can take a minute.</p>
    {:else if error}
      <p class="error" role="alert">{error}</p>
    {:else if result}
      <p data-testid="import-summary">
        <strong>{result.waypoints.length}</strong> waypoints and <strong>{result.tracks.length}</strong> tracks
        ({result.tracks.reduce((s, t) => s + t.points.length, 0).toLocaleString()} track points).
      </p>
      {#each result.warnings as w}<p class="muted">{w}</p>{/each}
      {#if result.waypoints.length + result.tracks.length}
        <label class="field">
          Put them in
          <select bind:value={target} disabled={saving}>
            {#if fileCategories(result).length}<option value="file">The file's own folders ({fileCategories(result).length})</option>{/if}
            <option value="new">A new category</option>
            {#each data.categories as c (c.id)}<option value={c.id}>{c.name}</option>{/each}
            <option value="none">No category</option>
          </select>
        </label>
        {#if target === 'new'}
          <label class="field">New category name <input bind:value={newName} disabled={saving} /></label>
        {/if}
      {/if}
      {#if saving}
        <progress value={progress} max="1" style="width: 100%"></progress>
      {/if}
    {/if}
    {#snippet footer()}
      <button class="btn" onclick={close} disabled={saving}>Cancel</button>
      <button
        class="btn primary"
        onclick={doImport}
        disabled={!result || saving || !(result.waypoints.length + result.tracks.length)}
        data-testid="import-go">{#if saving}<span class="spin"></span>Importing…{:else}Import{/if}</button
      >
    {/snippet}
  </Modal>
{/if}
