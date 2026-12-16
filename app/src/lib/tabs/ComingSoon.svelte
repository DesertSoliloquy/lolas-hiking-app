<script lang="ts">
  let { title, milestone, children }: { title: string; milestone: number; children?: import('svelte').Snippet } = $props()
</script>

<article class="page">
  <h1>{title}</h1>
  <p class="muted">Coming in milestone {milestone}.</p>
  {@render children?.()}
</article>
