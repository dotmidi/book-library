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

    <ul class="list">
      {#each titleSearch.results as item (item.key)}
        {#if item.kind === 'series'}
          {@const have = ownedCount(item)}
          <li>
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
        <li>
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
      {#if titleSearch.busy}
        <li class="list-row muted" role="status"><Dots text={t.searching} /></li>
      {:else if !titleSearch.results.length}
        <li class="list-row muted">{t.noTitleResults}</li>
      {/if}
      {#if titleSearch.hasMore && !titleSearch.busy}
        <li><button class="list-row more" onclick={() => titleSearch.more()}><span class="grow">{t.moreResults}</span></button></li>
      {/if}
      {#if !titleSearch.busy}
        <li>
          <button class="list-row" onclick={() => titleSearch.addByHand()}>
            <span class="grow">{t.addByHand}</span><span class="end chev" aria-hidden="true"></span>
          </button>
        </li>
      {/if}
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
  .more {
    color: var(--primary);
    font-weight: 600;
  }
</style>
