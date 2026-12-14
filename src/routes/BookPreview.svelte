<script lang="ts">
  /**
   * A series volume you don't have yet (the greyed-out tiles): its book page, looked up fresh,
   * with nothing saved until you add it to the wishlist.
   */
  import BookView from './BookView.svelte';
  import { library } from '../lib/store/library.svelte';
  import { lookupBook } from '../lib/lookup/service';
  import { findSummary } from '../lib/lookup/summary';
  import { sameVolumeTitle } from '../lib/series';
  import { go } from '../lib/router.svelte';
  import { t } from '../lib/strings';
  import { emptyBook, type Book } from '../lib/types';

  let { query }: { query: URLSearchParams } = $props();

  const isbn13 = $derived(query.get('isbn') ?? '');
  const title = $derived(query.get('title') ?? '');
  /** The book whose series shelf you came from: authors, publisher and language are shared. */
  const from = $derived(library.get(query.get('from') ?? ''));

  let found = $state<Partial<Book>>({});
  let summary = $state('');
  let looking = $state(false);

  const draft = $derived<Book>({
    ...emptyBook(),
    authors: from?.authors ?? [],
    publisher: from?.publisher ?? '',
    language: from?.language ?? '',
    category: from?.category ?? '',
    ...found,
    // The series' own spelling, so it lines up with the other volumes.
    id: 'preview',
    title,
    isbn13,
    cover_url: found.cover_url || query.get('cover') || '',
    summary,
    date_added: '',
  });

  // Look the volume up (details, then a summary); nothing is written to the sheet.
  $effect(() => {
    const isbn = isbn13;
    found = {};
    summary = '';
    if (!isbn) return;
    let cancelled = false;
    looking = true;
    lookupBook(isbn)
      .then((out) => {
        if (cancelled || !out.metadata) return;
        const m = out.metadata;
        found = Object.fromEntries(
          (['authors', 'publisher', 'year', 'pages', 'language', 'cover_url', 'isbn10', 'summary'] as const)
            .filter((k) => (Array.isArray(m[k]) ? (m[k] as unknown[]).length : m[k]))
            .map((k) => [k, m[k]]),
        ) as Partial<Book>;
        if (m.summary) summary = m.summary;
      })
      .finally(() => !cancelled && (looking = false));
    findSummary(isbn).then((s) => !cancelled && s && !summary && (summary = s));
    return () => (cancelled = true);
  });

  // Already in your library (added from here or elsewhere): show its real page instead.
  const existing = $derived(
    (isbn13 && library.findByIsbn(isbn13)) || library.books.find((b) => title && sameVolumeTitle(b.title, title)),
  );
  $effect(() => {
    if (existing) go(`/book/${existing.id}`, { replace: true });
  });

  async function addToWishlist() {
    const { id: _, ...rest } = $state.snapshot(draft) as Book;
    const b = await library.add({ ...emptyBook(), ...rest, id: '', wishlist: true, needs_details: false });
    go(`/book/${b.id}`, { replace: true });
  }
</script>

<BookView
  preview={draft}
  previewLooking={looking}
  previewOut={query.get('out') ?? ''}
  onwishlist={addToWishlist}
  backHref={from ? `#/book/${from.id}` : '#/'}
  backLabel={from ? from.title : t.navLibrary}
/>
