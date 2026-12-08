<!-- Title search results on the Add page (#1): list rows, best match first. -->
<script lang="ts">
  import Cover from './Cover.svelte';
  import { titleSearch } from '../lib/scan/titleSearch.svelte';
  import { library } from '../lib/store/library.svelte';
  import { t } from '../lib/strings';
  import { emptyBook, type Book } from '../lib/types';
  import type { TitleResult } from '../lib/lookup/findByTitle';

  function asBook(r: TitleResult): Book {
    return { ...emptyBook(), id: r.key, title: r.title, authors: r.authors, cover_url: r.cover_url, isbn13: r.isbn13, isbn10: r.isbn10, barcode: r.barcode, category: r.category };
  }

  /** Already yours: by ISBN or barcode. */
  function owned(r: TitleResult): Book | undefined {
    return (r.isbn13 && library.findByIsbn(r.isbn13)) || (r.barcode && library.findByBarcode(r.barcode)) || undefined;
  }

  const details = (r: TitleResult) => [r.authors[0], r.year, r.language].filter(Boolean).join(' · ');
</script>

{#if titleSearch.open}
  <section class="results" aria-label={t.titleResultsFor(titleSearch.query)} aria-busy={titleSearch.busy}>
    <div class="head">
      <h2>{t.titleResultsFor(titleSearch.query)}</h2>
      <button class="ghost small close" aria-label={t.closeResults} onclick={() => titleSearch.close()}>✕</button>
    </div>

    {#if titleSearch.results.length}
      <ul>
        {#each titleSearch.results as r (r.key)}
          {@const mine = owned(r)}
          <li>
            <button class="row-btn" onclick={() => titleSearch.pick(r)}>
              <Cover book={asBook(r)} size="sm" />
              <span class="text">
                <strong>{r.title}</strong>
                {#if details(r)}<span class="muted small">{details(r)}</span>{/if}
                {#if titleSearch.picked.includes(r.key)}
                  <span class="chip ok">{t.addedBelow}</span>
                {:else if mine}
                  <span class="chip" class:warn={mine.wishlist}>{mine.wishlist ? t.onYourWishlist : t.inYourCollection}</span>
                {/if}
              </span>
            </button>
          </li>
        {/each}
      </ul>
    {:else if !titleSearch.busy}
      <p class="muted">{t.noTitleResults}</p>
    {/if}

    {#if titleSearch.busy}
      <p class="muted small" role="status">{t.searching}</p>
    {/if}

    <div class="row foot">
      {#if titleSearch.hasMore && !titleSearch.busy}<button class="small" onclick={() => titleSearch.more()}>{t.moreResults}</button>{/if}
      {#if !titleSearch.busy}<button class="small ghost" onclick={() => titleSearch.addByHand()}>{t.addByHand}</button>{/if}
    </div>
  </section>
{/if}

<style>
  .results {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }
  .head h2 {
    margin: 0;
    font-size: 1.05rem;
    overflow-wrap: anywhere;
  }
  .close {
    min-height: 36px;
    width: 36px;
    padding: 0;
    flex-shrink: 0;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }
  .row-btn {
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: 0.75rem;
    text-align: left;
    padding: 0.45rem 0.6rem;
    min-height: 0;
    border-radius: 10px;
    font-weight: 400;
  }
  .text {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    min-width: 0;
  }
  .text strong {
    overflow-wrap: anywhere;
  }
  .text .chip {
    align-self: flex-start;
  }
  .chip.ok {
    background: var(--ok-soft);
    color: var(--ok);
  }
  .foot {
    gap: 0.5rem;
  }
  p {
    margin: 0;
  }
</style>
