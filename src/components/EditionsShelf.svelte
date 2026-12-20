<!--
  Every edition of this book (#17), folded away until asked for; then covers like the series shelf.
  This one is highlighted. Editions already in the library (an Open Library edition with one of
  your ISBNs, or the same series volume in another language) are tagged and open that book. Any
  other edition can be switched to ("Use", a second tap to confirm: ISBN, cover, publisher, year,
  pages and language change; the title, notes, status and lending stay) or added as its own book
  ("+", to the wishlist).
-->
<script lang="ts">
  import Cover from './Cover.svelte';
  import ConfirmButton from './ConfirmButton.svelte';
  import { findEditions, type Edition } from '../lib/lookup/editions';
  import { translationsOf, type Translations } from '../lib/lookup/translations';
  import { borrowedNow, inCollection, onWishlist } from '../lib/borrow';
  import { library } from '../lib/store/library.svelte';
  import { toast } from '../lib/toast.svelte';
  import { t } from '../lib/strings';
  import { emptyBook, type Book } from '../lib/types';

  let { book, books }: { book: Book; books: Book[] } = $props();

  /** How many show before "Show more". */
  const FIRST = 8;

  let editions = $state<Edition[]>([]);
  let translations = $state<Translations>({ yours: [], editions: [] });
  let all = $state(false);
  /** Folded away by default: one row in the box it shares with Series overview. */
  let open = $state(false);

  $effect(() => {
    const isbn = book.isbn13;
    let cancelled = false;
    findEditions(isbn).then((found) => {
      if (!cancelled) editions = found;
    });
    return () => (cancelled = true);
  });

  $effect(() => {
    const b = book;
    const list = books;
    let cancelled = false;
    translationsOf(b, list).then((found) => {
      if (!cancelled) translations = found;
    });
    return () => (cancelled = true);
  });

  type Item = { kind: 'here'; e: Edition | null } | { kind: 'yours'; b: Book } | { kind: 'other'; e: Edition };

  const items = $derived.by((): Item[] => {
    const owner = (isbn: string) => books.find((x) => x.id !== book.id && x.isbn13 === isbn);
    const yours = new Map<string, Book>();
    for (const e of editions) {
      const b = owner(e.isbn13);
      if (b) yours.set(b.id, b);
    }
    for (const b of translations.yours) if (b.id !== book.id) yours.set(b.id, b);
    // Open Library's editions, then the same volume in your other series languages (Open Library keeps those apart).
    const seen = new Set(editions.map((e) => e.isbn13));
    const found = [...editions, ...translations.editions.filter((e) => !seen.has(e.isbn13))];
    const others = found.filter((e) => e.isbn13 !== book.isbn13 && !owner(e.isbn13));
    return [
      { kind: 'here', e: editions.find((e) => e.isbn13 === book.isbn13) ?? null },
      ...[...yours.values()].map((b): Item => ({ kind: 'yours', b })),
      ...others.map((e): Item => ({ kind: 'other', e })),
    ];
  });
  const shown = $derived(all ? items : items.slice(0, FIRST));

  const asBook = (e: Edition): Book => ({ ...emptyBook(), id: `edition-${e.isbn13}`, title: e.title || book.title, isbn13: e.isbn13, cover_url: e.cover_url, authors: book.authors });
  const line = (format: string, year: number | null | undefined) => [format, year].filter(Boolean).join(' · ');
  const tag = (b: Book) => (borrowedNow(b) ? t.borrowed : onWishlist(b) ? t.wishlist : inCollection(b) ? t.myBooks : t.returnedChip);
  const key = (it: Item) => (it.kind === 'yours' ? `b-${it.b.id}` : it.kind === 'here' ? 'here' : `e-${it.e.isbn13}`);

  function use(e: Edition) {
    library.update(book.id, {
      isbn13: e.isbn13,
      isbn10: e.isbn10,
      cover_url: e.cover_url,
      ...(e.publisher ? { publisher: e.publisher } : {}),
      ...(e.year ? { year: e.year } : {}),
      ...(e.pages ? { pages: e.pages } : {}),
      ...(e.language ? { language: e.language } : {}),
    });
  }

  async function add(e: Edition) {
    await library.add({
      ...emptyBook(),
      title: e.title || book.title,
      isbn13: e.isbn13,
      isbn10: e.isbn10,
      cover_url: e.cover_url,
      authors: book.authors,
      publisher: e.publisher,
      year: e.year,
      pages: e.pages,
      language: e.language,
      category: book.category,
      wishlist: true,
      needs_details: false,
    });
    toast.show(t.addedToWishlist(1));
  }
</script>

{#if items.length > 1}
  <li>
    <button class="list-row" aria-expanded={open} aria-controls="bv-editions-list" onclick={() => (open = !open)}>
      <span class="grow">{t.editions}</span>
      <span class="end">{items.length}<span class="chev" class:down={open}></span></span>
    </button>
  </li>
    {#if open}
      <li class="fold-body" id="bv-editions-list">
      <ul class="eds">
        {#each shown as it (key(it))}
          {#if it.kind === 'here'}
            <li class="here">
              <Cover {book} />
              {#if line(it.e?.format ?? '', it.e?.year ?? book.year)}<span class="label">{line(it.e?.format ?? '', it.e?.year ?? book.year)}</span>{/if}
              {#if book.language}<span class="label">{book.language}</span>{/if}
            </li>
          {:else if it.kind === 'yours'}
            <li>
              <a class="tile" href={`#/book/${it.b.id}`}>
                <span class="coverwrap"><Cover book={it.b} /><span class="tag" class:away={!inCollection(it.b) || borrowedNow(it.b)}>{tag(it.b)}</span></span>
                {#if it.b.year}<span class="label">{it.b.year}</span>{/if}
                {#if it.b.language}<span class="label">{it.b.language}</span>{/if}
              </a>
            </li>
          {:else}
            {@const e = it.e}
            <li>
              <Cover book={asBook(e)} />
              {#if line(e.format, e.year)}<span class="label">{line(e.format, e.year)}</span>{/if}
              {#if e.language}<span class="label">{e.language}</span>{/if}
              <span class="tilebtns">
                <ConfirmButton class="small" label={t.useEdition} confirmLabel={t.confirmUseEdition} onconfirm={() => use(e)} />
                <button class="small plus" aria-label={t.addEditionToWishlist} title={t.addEditionToWishlist} onclick={() => add(e)}>+</button>
              </span>
            </li>
          {/if}
        {/each}
      </ul>
      {#if !all && items.length > FIRST}
        <button class="small more" onclick={() => (all = true)}>{t.showMore} ({items.length - FIRST})</button>
      {/if}
      </li>
    {/if}
{/if}

<style>
  .more {
    margin-top: var(--s3);
  }
  .eds {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(86px, 1fr));
    gap: 0.9rem 0.6rem;
  }
  .eds li,
  .tile {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    min-width: 0;
  }
  .tile {
    color: inherit;
    text-decoration: none;
  }
  /* The buttons line up at the bottom, however many label lines a tile has. */
  .tilebtns {
    margin-top: auto;
    display: flex;
    gap: 0.3rem;
  }
  .tilebtns > :global(.confirm) {
    flex: 1;
    min-width: 0;
    display: flex;
  }
  .eds :global(button) {
    min-height: 30px;
    padding: 0.2rem 0.35rem;
    border-radius: 15px;
    font-size: 0.8rem;
    width: 100%;
  }
  .eds .plus {
    flex: 0 0 2rem;
    width: 2rem;
    font-size: 1.1rem;
    line-height: 1;
  }
  .label {
    font-size: 0.8rem;
    color: var(--muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .here :global(.cover) {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }
  .coverwrap {
    position: relative;
    display: block;
  }
  .tag {
    position: absolute;
    left: 6px;
    bottom: 6px;
    font-size: 0.7rem;
    font-weight: 700;
    padding: 0.1rem 0.5rem;
    border-radius: 0.85em;
    background: var(--ok-soft);
    color: var(--ok);
  }
  /* Wishlisted, borrowed or given back: the series shelf's amber. */
  .tag.away {
    background: var(--warn-soft);
    color: var(--warn-ink);
  }
</style>
