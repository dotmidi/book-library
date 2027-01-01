<!-- Title search results on the Add page (#1): list rows, best match first; one row per series. -->
<script lang="ts">
  import { langAttr } from '../lib/languages';
  import Dots from './Dots.svelte';
  import Cover from './Cover.svelte';
  import { titleSearch } from '../lib/scan/titleSearch.svelte';
  import { library } from '../lib/store/library.svelte';
  import { t } from '../lib/strings';
  import { emptyBook, type Book } from '../lib/types';
  import { LANGUAGE_ORDER, type TitleResult } from '../lib/lookup/findByTitle';
  import type { SeriesResult } from '../lib/lookup/seriesResults';
  import { editionOf, groupSeries, seriesKey } from '../lib/series';
  import { kindsOf, learnKinds } from '../lib/lookup/bookKind.svelte';
  import { defaultCategory } from '../lib/categories';
  import { tick } from 'svelte';

  const KINDS = ['all', 'books', 'cds', 'vinyl'] as const;
  const LANGUAGES = [...LANGUAGE_ORDER, 'Other'];
  const languageLabel = (l: string) => (l === 'Other' ? t.otherLanguages : l || t.anyLanguage);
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

  function kindLabel(r: TitleResult): string {
    const edition = r.category || r.barcode ? '' : editionOf(r);
    return edition ? t.editionKinds[edition] : defaultCategory(r);
  }

  const mySeries = $derived(groupSeries(library.books));

  /** How many volumes of this series you have (any edition). */
  function ownedCount(s: SeriesResult): number {
    if (s.olKey) return s.found.filter((f) => owned(f.result) && !owned(f.result)?.wishlist).length;
    const g = mySeries.get(seriesKey(s.name));
    if (!g) return 0;
    const kindOf = kindsOf([...g.volumes.values()].flat());
    const counts = (b: Book) => !b.wishlist && (!s.edition || (kindOf(b) === 'novel') === (s.edition === 'novel'));
    return [...g.volumes.values()].filter((list) => list.some(counts)).length;
  }

  // Your books of a series with a manga and a light novel row: which of the two they are.
  $effect(() => {
    const yours = titleSearch.results.flatMap((x) => (x.kind === 'series' && x.edition ? [...(mySeries.get(seriesKey(x.name))?.volumes.values() ?? [])].flat() : []));
    if (yours.length) void learnKinds(yours);
  });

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

    <div class="filters">
      <div class="kinds" role="group" aria-label={t.searchKindsLabel}>
        {#each KINDS as k}
          <button aria-pressed={titleSearch.kind === k} class:active={titleSearch.kind === k} onclick={() => titleSearch.setKind(k)}>{t.searchKinds[k]}</button>
        {/each}
      </div>
      <!-- A globe (any language) or the chosen one on a pill, with the phone's own picker (an invisible select) on top. -->
      <span class="langpick pill" class:on={!!titleSearch.language}>
        {#if titleSearch.language}{titleSearch.language}{:else}<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2" fill="none" /><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z" stroke="currentColor" stroke-width="2" stroke-linejoin="round" fill="none" /></svg>{/if}
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M6 9l6 6 6-6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none" /></svg>
        <select aria-label={t.searchLanguage} value={titleSearch.language} onchange={(e) => titleSearch.setLanguage(e.currentTarget.value)}>
          <option value="">{t.anyLanguage}</option>
          {#each LANGUAGES as l}<option value={l}>{languageLabel(l)}</option>{/each}
        </select>
      </span>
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
                  <span class="chip">{item.edition ? t.editionKinds[item.edition] : defaultCategory(item.found[0]?.result ?? {})}</span>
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
                <span class="chip">{kindLabel(r)}</span>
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
  /* One line, always: the kinds on the left, the language at the right edge of the results. */
  .filters {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin-bottom: var(--s3);
  }
  .langpick {
    margin-left: auto;
    flex-shrink: 0;
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    min-height: 42px;
    padding: 0 clamp(0.6rem, 2.4vw, 0.85rem);
    border-radius: 22px;
    background: var(--surface-2);
    font-size: 0.92rem;
    white-space: nowrap;
  }
  .langpick.on {
    color: var(--primary);
    font-weight: 600;
  }
  .langpick select {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    min-height: 0;
    opacity: 0;
    cursor: pointer;
  }
  .langpick:has(select:focus-visible) {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }
  .kinds {
    display: inline-flex;
    flex-shrink: 0;
    background: var(--surface-2);
    border-radius: 22px;
    padding: 3px;
  }
  .kinds button {
    border: 0;
    background: transparent;
    min-height: 36px;
    /* Narrower on small phones, so the language pill still fits beside them. */
    padding: 0.25rem clamp(0.45rem, 2.2vw, 1rem);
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
