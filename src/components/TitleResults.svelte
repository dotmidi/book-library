<!-- Title search results on the Add page (#1): list rows, best match first; one row per series. -->
<script lang="ts">
  import { langAttr } from '../lib/languages';
  import Dots from './Dots.svelte';
  import Cover from './Cover.svelte';
  import { titleSearch } from '../lib/scan/titleSearch.svelte';
  import { library } from '../lib/store/library.svelte';
  import { t } from '../lib/strings';
  import { emptyBook, type Book } from '../lib/types';
  import type { TitleResult } from '../lib/lookup/findByTitle';
  import type { SeriesResult } from '../lib/lookup/seriesResults';
  import { groupSeries, seriesKey } from '../lib/series';
  import { defaultCategory } from '../lib/categories';
  import { tick } from 'svelte';

  const KINDS = ['all', 'books', 'cds', 'vinyl'] as const;
  let listEl = $state<HTMLUListElement>();

  // The button stays put while the next rows load (so the page doesn't jump to the search
  // field), then the first new row gets the focus.
  async function loadMore() {
    const before = titleSearch.results.length;
    await titleSearch.more();
    await tick();
    const rows = listEl?.querySelectorAll<HTMLButtonElement>(':scope > li.result > button');
    rows?.[before]?.focus({ preventScroll: true });
  }

  function asBook(r: TitleResult): Book {
    return { ...emptyBook(), id: r.key, title: r.title, authors: r.authors, cover_url: r.cover_url, isbn13: r.isbn13, isbn10: r.isbn10, barcode: r.barcode, category: r.category };
  }

  /** Already yours: by ISBN or barcode. */
  function owned(r: TitleResult): Book | undefined {
    return (r.isbn13 && library.findByIsbn(r.isbn13)) || (r.barcode && library.findByBarcode(r.barcode)) || undefined;
  }

  const details = (r: TitleResult) => [r.authors[0], r.year, r.language].filter(Boolean).join(' · ');

  const mySeries = $derived(groupSeries(library.books));

  /** How many volumes of this series you have (any edition). */
  function ownedCount(s: SeriesResult): number {
    if (s.olKey) return s.found.filter((f) => owned(f.result) && !owned(f.result)?.wishlist).length;
    const g = mySeries.get(seriesKey(s.name));
    return g ? [...g.volumes.values()].filter((list) => list.some((b) => !b.wishlist)).length : 0;
  }

  function seriesCover(s: SeriesResult): Book {
    return { ...emptyBook(), id: s.key, title: s.name, authors: s.authors, cover_url: s.cover };
  }
</script>

{#if titleSearch.open}
  <section class="results" aria-labelledby="results-title" aria-busy={titleSearch.busy}>
    <div class="head">
      <h2 class="group-title" id="results-title">{t.titleResultsFor(titleSearch.query)}</h2>
      <button class="ghost small close" aria-label={t.closeResults} onclick={() => titleSearch.close()}>✕</button>
    </div>

    <div class="kinds" role="group" aria-label={t.searchKindsLabel}>
      {#each KINDS as k}
        <button aria-pressed={titleSearch.kind === k} class:active={titleSearch.kind === k} onclick={() => titleSearch.setKind(k)}>{t.searchKinds[k]}</button>
      {/each}
    </div>

    <ul class="list" bind:this={listEl}>
      {#each titleSearch.results as item (item.key)}
        {#if item.kind === 'series'}
          {@const have = ownedCount(item)}
          <li class="result">
            <button class="list-row" onclick={() => titleSearch.openSeries(item)}>
              <Cover book={seriesCover(item)} size="sm" />
              <span class="grow">
                <span class="title" lang={langAttr(item.language)}>{item.name}</span>
                <span class="sub">{[item.authors[0], item.language].filter(Boolean).join(' · ')}</span>
                <span class="chips">
                  <span class="chip">{defaultCategory(item.found[0]?.result ?? {})}</span>
                  {#if have}<span class="chip">{t.inCollectionCount(have)}</span>{/if}
                </span>
              </span>
              <span class="end chev" aria-hidden="true"></span>
            </button>
          </li>
        {:else}
        {@const r = item.result}
        {@const mine = owned(r)}
        <li class="result">
          <button class="list-row" onclick={() => titleSearch.pick(r)}>
            <Cover book={asBook(r)} size="sm" />
            <span class="grow">
              <span class="title" lang={langAttr(r.language)}>{r.title}</span>
              {#if details(r)}<span class="sub">{details(r)}</span>{/if}
              <span class="chips">
                <span class="chip">{defaultCategory(r)}</span>
                {#if titleSearch.picked.includes(r.key)}
                  <span class="chip ok">{t.addedBelow}</span>
                {:else if mine}
                  <span class="chip" class:warn={mine.wishlist}>{mine.wishlist ? t.onYourWishlist : t.inYourCollection}</span>
                {/if}
              </span>
            </span>
          </button>
        </li>
        {/if}
      {/each}
      {#if !titleSearch.results.length}
        {#if titleSearch.busy}
          <li class="list-row muted" role="status"><Dots text={t.searching} /></li>
        {:else}
          <li class="list-row muted">{t.noTitleResults}</li>
        {/if}
      {:else if titleSearch.hasMore || titleSearch.busy}
        <li>
          <button class="list-row more" aria-disabled={titleSearch.busy} onclick={loadMore}>
            <span class="grow">{#if titleSearch.busy}<Dots text={t.searching} />{:else}{t.moreResults}{/if}</span>
          </button>
        </li>
      {/if}
      <li>
        <button class="list-row" onclick={() => titleSearch.addByHand()}>
          <span class="grow">{t.addByHand}</span><span class="end chev" aria-hidden="true"></span>
        </button>
      </li>
    </ul>
  </section>
{/if}

<style>
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--s2);
    margin-bottom: var(--s2);
  }
  .head h2 {
    margin: 0;
    text-transform: none;
    letter-spacing: 0;
    overflow-wrap: anywhere;
  }
  .close {
    min-height: 36px;
    width: 36px;
    padding: 0;
    flex-shrink: 0;
  }
  .title {
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s1);
    margin-top: 2px;
  }
  .chip.ok {
    background: var(--ok-soft);
    color: var(--ok);
  }
  .kinds {
    display: inline-flex;
    flex-wrap: wrap;
    margin-bottom: var(--s3);
    background: var(--surface-2);
    border-radius: 22px;
    padding: 3px;
  }
  .kinds button {
    border: 0;
    background: transparent;
    min-height: 36px;
    padding: 0.25rem 1rem;
    font-size: 0.92rem;
  }
  .kinds button.active {
    background: var(--surface);
    box-shadow: var(--shadow);
  }
  .more {
    color: var(--primary);
    font-weight: 600;
  }
</style>
