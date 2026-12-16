<script lang="ts">
  import Modal from './Modal.svelte'
  import ColorSelect from './ColorSelect.svelte'
  import { saveCategory } from '../data/store.svelte'
  import type { Category } from '../data/types'
  import { toast } from './state.svelte'

  let { category = $bindable() }: { category: Category | null } = $props()

  async function save() {
    if (!category) return
    if (!category.name.trim()) {
      toast('Give the category a name.')
      return
    }
    await saveCategory(category)
    category = null
  }
</script>

{#if category}
  <Modal title="Category" onclose={() => (category = null)}>
    <label class="field">Name <input bind:value={category.name} data-testid="cat-name" /></label>
    <ColorSelect bind:value={category.color} />
    <label class="field">Notes <textarea bind:value={category.notes} rows="2"></textarea></label>
    {#snippet footer()}
      <button class="btn" onclick={() => (category = null)}>Cancel</button>
      <button class="btn primary" onclick={save} data-testid="cat-save">Save</button>
    {/snippet}
  </Modal>
{/if}
