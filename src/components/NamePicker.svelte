<script lang="ts">
  /**
   * Tappable names under a name box (issue #12): your friends and everyone you've lent to or
   * borrowed from before, most recent first. Typing in the box narrows them; a new name works too.
   */
  import { onMount } from 'svelte';
  import { library } from '../lib/store/library.svelte';
  import { friends } from '../lib/friends/store.svelte';
  import { knownNames } from '../lib/names';
  import { t } from '../lib/strings';

  let { value = $bindable('') }: { value?: string } = $props();

  onMount(() => void friends.load());

  const names = $derived(knownNames(library.books, friends.friends.map((f) => f.name), value));
</script>

{#if names.length}
  <div class="names" role="group" aria-label={t.namesLabel}>
    {#each names as n (n)}
      <button type="button" class="name" onclick={() => (value = n)}>{n}</button>
    {/each}
  </div>
{/if}

<style>
  .names {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
    margin-top: var(--s3);
  }
  .name {
    min-height: 2.25rem;
    padding: 0 var(--s4);
    border-radius: 999px;
    font-size: 0.9rem;
  }
</style>
