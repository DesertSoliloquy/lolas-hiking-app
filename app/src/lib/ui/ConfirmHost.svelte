<script lang="ts">
  import Modal from './Modal.svelte'
  import { dialogs } from './dialogs.svelte'

  function done(v: boolean | 'alt') {
    const c = dialogs.confirm
    dialogs.confirm = null
    c?.resolve(v)
  }
</script>

{#if dialogs.confirm}
  {@const c = dialogs.confirm}
  <Modal title={c.title} onclose={() => done(false)}>
    <p style="white-space: pre-line">{c.message}</p>
    {#snippet footer()}
      <button class="btn" onclick={() => done(false)}>{c.cancelLabel ?? 'Cancel'}</button>
      {#if c.altLabel}<button class="btn" onclick={() => done('alt')}>{c.altLabel}</button>{/if}
      <button class="btn" class:danger={c.danger} class:primary={!c.danger} onclick={() => done(true)} data-testid="confirm-ok">{c.confirmLabel ?? 'OK'}</button>
    {/snippet}
  </Modal>
{/if}
