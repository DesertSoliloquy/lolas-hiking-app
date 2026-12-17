<script lang="ts">
  import Modal from './Modal.svelte'
  import { dialogs, downloadFile } from './dialogs.svelte'
  import { EXPORT_FORMATS, exportBundle, fileName, type ExportFormat } from '../formats/formats'
  import { toast } from './state.svelte'

  let format: ExportFormat = $state('gpx')
  let busy = $state(false)

  async function go() {
    const req = dialogs.exportReq
    if (!req) return
    busy = true
    try {
      const bundle = await req.build()
      if (format === 'csv' && !bundle.waypoints.length) {
        toast('CSV holds waypoints only, and there are none here.')
        return
      }
      const out = exportBundle(bundle, format)
      await downloadFile(out.data, out.mime, fileName(req.title, out.ext))
      toast(`Saved ${fileName(req.title, out.ext)}`)
      dialogs.exportReq = null
    } catch (e) {
      toast(`Export failed: ${(e as Error).message}`)
    } finally {
      busy = false
    }
  }
</script>

{#if dialogs.exportReq}
  <Modal title={`Export: ${dialogs.exportReq.title}`} onclose={() => (dialogs.exportReq = null)}>
    <fieldset>
      <legend>Format</legend>
      {#each EXPORT_FORMATS as f (f.id)}
        <label><input type="radio" name="fmt" value={f.id} bind:group={format} /> <strong>{f.label}</strong> <span class="muted">— {f.note}</span></label>
      {/each}
    </fieldset>
    {#snippet footer()}
      <button class="btn" onclick={() => (dialogs.exportReq = null)}>Cancel</button>
      <button class="btn primary" onclick={go} disabled={busy} data-testid="export-go">{#if busy}<span class="spin"></span>Saving…{:else}Save file{/if}</button>
    {/snippet}
  </Modal>
{/if}
