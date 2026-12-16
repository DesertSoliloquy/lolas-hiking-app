<script lang="ts">
  import type { Snippet } from 'svelte'
  let { title, onclose, children, footer, wide = false }: { title: string; onclose: () => void; children: Snippet; footer?: Snippet; wide?: boolean } = $props()

  function key(e: KeyboardEvent) {
    if (e.key === 'Escape') onclose()
  }
</script>

<svelte:window onkeydown={key} />
<div class="backdrop" role="presentation" onclick={(e) => e.target === e.currentTarget && onclose()}>
  <div class="sheet" class:wide role="dialog" aria-modal="true" aria-label={title}>
    <header>
      <h2>{title}</h2>
      <button class="icon" onclick={onclose} aria-label="Close">✕</button>
    </header>
    <div class="body">{@render children()}</div>
    {#if footer}<footer>{@render footer()}</footer>{/if}
  </div>
</div>

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.4);
    display: flex;
    align-items: flex-end;
    justify-content: center;
    z-index: 50;
  }
  .sheet {
    background: var(--panel);
    color: var(--ink);
    width: 100%;
    max-width: 30rem;
    max-height: 92dvh;
    display: flex;
    flex-direction: column;
    border-radius: 14px 14px 0 0;
    box-shadow: 0 -4px 24px rgba(0, 0, 0, 0.25);
    padding-bottom: env(safe-area-inset-bottom);
  }
  .sheet.wide { max-width: 40rem; }
  @media (min-width: 700px) {
    .backdrop { align-items: center; }
    .sheet { border-radius: 14px; }
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.75rem 1rem 0.25rem;
  }
  h2 { margin: 0; font-size: 1.1rem; }
  .body { padding: 0.5rem 1rem 1rem; overflow: auto; }
  footer {
    display: flex;
    gap: 0.5rem;
    justify-content: flex-end;
    flex-wrap: wrap;
    padding: 0.75rem 1rem;
    border-top: 1px solid var(--border);
  }
  .icon { border: 0; background: none; font-size: 1.1rem; color: var(--muted); cursor: pointer; padding: 0.5rem; }
</style>
