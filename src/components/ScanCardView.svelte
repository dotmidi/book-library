<script lang="ts">
  import Dots from './Dots.svelte';
  import Cover from './Cover.svelte';
  import BookForm from './BookForm.svelte';
  import { scanSession, type ScanCard } from '../lib/scan/session.svelte';
  import { library } from '../lib/store/library.svelte';
  import { t } from '../lib/strings';
  import { formatIsbn13 } from '../lib/isbn';
  import type { Book } from '../lib/types';
  import { groupSeries } from '../lib/series';
  import { firstMissing } from '../lib/scan/guessVolume';

  let { card }: { card: ScanCard } = $props();
  const existing = $derived(card.bookId ? library.get(card.bookId) : undefined);
  const shown = $derived<Book>(['duplicate', 'copyAdded', 'onWishlist', 'bought', 'saved'].includes(card.state) ? (existing ?? card.draft) : card.draft);
  const codeLabel = $derived(card.kind === 'isbn' ? formatIsbn13(card.isbn13) : card.code);
  let prevState = $state<ScanCard['state']>('found');

  // "Volume of…": for ISBNs nothing knows, e.g. a Turkish volume of a series you have.
  const seriesChoices = $derived(
    card.state === 'notfound' && card.kind === 'isbn'
      ? [...groupSeries(library.books).values()].filter((g) => g.confirmed).sort((a, b) => a.name.localeCompare(b.name))
      : [],
  );
  /** Filled in with the likely volume; what you choose yourself stays. */
  const guess = $derived(card.state === 'notfound' ? scanSession.guess(card.key) : null);
  let chosen = $state<{ key: string; vol: number } | null>(null);
  const pickKey = $derived(chosen?.key ?? guess?.key ?? '');
  const pickVol = $derived(chosen?.vol ?? guess?.volume ?? 1);
  let addingVol = $state(false);
  const picked = $derived(seriesChoices.find((g) => g.key === pickKey));

  function choose(key: string) {
    const g = seriesChoices.find((x) => x.key === key);
    chosen = { key, vol: g ? firstMissing(g) : 1 };
  }

  async function addAsVolume() {
    if (!picked || pickVol < 1) return;
    addingVol = true;
    try {
      await scanSession.saveAsVolume(card.key, picked, Math.round(pickVol));
    } finally {
      addingVol = false;
    }
  }

  function edit() {
    prevState = card.state;
    card.state = 'editing';
  }
  async function saveEdited(b: Book) {
    await scanSession.save(card.key, b);
  }
</script>

<article class="card scan-card" class:done={['saved', 'copyAdded', 'bought'].includes(card.state)}>
  {#if card.state === 'editing'}
    <h3>{card.draft.title || codeLabel}</h3>
    <BookForm book={card.draft} compact onsave={saveEdited} oncancel={() => (card.state = prevState)} />
  {:else}
    <div class="top">
      {#if card.state !== 'notbook'}<Cover book={shown} size="sm" />{/if}
      <div class="info">
        {#if card.state === 'looking'}
          <strong><Dots text={t.lookingUp} /></strong>
          <span class="muted small">{codeLabel}</span>
        {:else if card.state === 'notbook'}
          <strong>{codeLabel}</strong>
          <span class="small">{t.notABook}</span>
        {:else}
          <strong class="title">{shown.title || codeLabel}</strong>
          {#if shown.authors.length}<span class="muted small">{shown.authors.join(', ')}</span>{/if}
          {#if shown.category && card.kind === 'barcode'}<span class="chip">{shown.category}</span>{/if}
          {#if card.state === 'notfound'}<span class="small">{t.notFound}</span>{/if}
          {#if card.state === 'error'}<span class="small error-text">{t.lookupFailed}</span>{/if}
          {#if card.state === 'duplicate'}<span class="chip lent">{existing?.wishlist ? t.alreadyOnWishlist : t.alreadyOwned(existing?.copies ?? 1)}</span>{/if}
          {#if card.state === 'onWishlist'}<span class="chip warn">{t.onYourWishlist}</span>{/if}
          {#if card.state === 'saved'}<span class="ok">{scanSession.wishlistMode || card.draft.wishlist ? t.savedToWishlist : t.saved}</span>{/if}
          {#if card.state === 'copyAdded'}<span class="ok">{t.copyAdded} ({existing?.copies})</span>{/if}
          {#if card.state === 'bought'}<span class="ok">{t.movedToLibrary}</span>{/if}
          {#if card.state === 'found' && card.sources.length}<span class="muted small">{t.foundVia(card.sources.join(' + '))}</span>{/if}
        {/if}
      </div>
      {#if card.state !== 'looking'}
        <button class="ghost small close" aria-label={t.skip} onclick={() => scanSession.dismiss(card.key)}>✕</button>
      {/if}
    </div>

    <div class="row actions">
      {#if card.state === 'found'}
        <button class="primary" onclick={() => scanSession.save(card.key)}>{scanSession.wishlistMode ? t.saveToWishlist : t.save}</button>
        <button onclick={edit}>{t.edit}</button>
      {:else if card.state === 'notfound' || card.state === 'error'}
        <button class:primary={!picked} onclick={edit}>{t.fillInDetails}</button>
        <button onclick={() => scanSession.save(card.key)}>{card.kind === 'barcode' ? t.saveBarcodeOnly : t.saveIsbnOnly}</button>
        {#if card.state === 'error'}<button class="ghost" onclick={() => scanSession.lookup(card.key, true)}>{t.retryLookup}</button>{/if}
        {#if seriesChoices.length}
          <div class="row volof">
            <select aria-label={t.volumeOf} value={pickKey} onchange={(e) => choose(e.currentTarget.value)}>
              <option value="">{t.volumeOf}</option>
              {#each seriesChoices as g (g.key)}<option value={g.key}>{g.name}</option>{/each}
            </select>
            {#if picked}
              <input type="number" min="1" step="1" aria-label={t.volumeNumber} value={pickVol} oninput={(e) => (chosen = { key: pickKey, vol: e.currentTarget.valueAsNumber || 0 })} />
              <button class="primary" disabled={addingVol} onclick={addAsVolume}>{t.save}</button>
            {/if}
          </div>
        {/if}
      {:else if card.state === 'duplicate'}
        {#if !existing?.wishlist}<button class="primary" onclick={() => scanSession.addCopy(card.key)}>{t.addAnotherCopy}</button>{/if}
        <a class="button" href="#/book/{card.bookId}">{t.view}</a>
      {:else if card.state === 'onWishlist'}
        <button class="primary" onclick={() => scanSession.markBought(card.key)}>{t.boughtIt}</button>
        <a class="button" href="#/book/{card.bookId}">{t.view}</a>
      {:else if card.state === 'saved' || card.state === 'copyAdded' || card.state === 'bought'}
        <button class="small" onclick={() => scanSession.undo(card.key)}>{t.undo}</button>
        {#if card.bookId}<a class="button small" href="#/book/{card.bookId}/edit">{t.edit}</a>{/if}
      {/if}
    </div>
  {/if}
</article>

<style>
  .scan-card {
    padding: 0.85rem;
    animation: slide-in 0.2s ease-out;
  }
  .scan-card.done {
    background: color-mix(in srgb, var(--ok-soft) 50%, var(--surface));
  }
  @keyframes slide-in {
    from {
      transform: translateY(-8px);
      opacity: 0;
    }
  }
  .top {
    display: flex;
    gap: 0.75rem;
    align-items: flex-start;
  }
  .info {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    flex: 1;
    min-width: 0;
  }
  .title {
    overflow-wrap: anywhere;
  }
  .ok {
    color: var(--ok);
    font-weight: 700;
  }
  .close {
    min-height: 36px;
    width: 36px;
    padding: 0;
  }
  .actions {
    margin-top: 0.6rem;
  }
  .volof {
    width: 100%;
    flex-wrap: nowrap;
  }
  .volof select {
    flex: 1;
    min-width: 0;
  }
  .volof input {
    width: 4.5rem;
  }
  .actions:empty {
    display: none;
  }
  .chip {
    align-self: flex-start;
  }
</style>
