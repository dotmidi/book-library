<script lang="ts">
  import Dots from './Dots.svelte';
  import Cover from './Cover.svelte';
  import ShopMenu from './ShopMenu.svelte';
  import { shopLinks } from '../lib/shops';
  import { library } from '../lib/store/library.svelte';
  import { seriesKey, seriesOf } from '../lib/series';
  import { kindsOf, learnKinds } from '../lib/lookup/bookKind.svelte';
  import { STATUS_LABEL, hasName, pickCandidate, seriesFacts, type SeriesFacts } from '../lib/lookup/seriesInfo';
  import { bookSeries, type BookSeries } from '../lib/lookup/bookSeries';
  import { formatVolume } from '../lib/volume';
  import { toast } from '../lib/toast.svelte';
  import { t } from '../lib/strings';
  import { emptyBook, todayIso, type Book } from '../lib/types';
  import { inCollection, notHere, onWishlist } from '../lib/borrow';

  let {
    book,
    books,
    readonly = false,
    bookHref,
  }: { book: Book; books: Book[]; readonly?: boolean; bookHref: (b: Book) => string } = $props();

  const found = $derived(seriesOf(book, books));
  const group = $derived(found?.group);
  let facts = $state<SeriesFacts | null>(null);
  let loading = $state(false);
  let busy = $state(false);
  /** Folded away by default, like Details and Editions: one row in the shared box. */
  let open = $state(false);
  /** Open Library's series, for books without a volume number in the title. */
  let olSeries = $state<BookSeries | null>(null);
  const useOpenLibrary = $derived(!found && !!book.isbn13);

  $effect(() => {
    if (!useOpenLibrary) return;
    let cancelled = false;
    bookSeries(book.isbn13).then((s) => !cancelled && (olSeries = s));
    return () => (cancelled = true);
  });

  /** Light novel or manga: the shelf shows this book's kind only. Undecided until books that don't say are looked up. */
  const allBooks = $derived([...(group?.volumes.values() ?? [])].flat());
  let learnedFor = $state('');
  $effect(() => {
    const key = group?.key;
    if (!key) return;
    let cancelled = false;
    learnKinds([book, ...allBooks]).then(() => !cancelled && (learnedFor = key));
    return () => (cancelled = true);
  });
  const kindOf = $derived(kindsOf(allBooks));
  const kind = $derived(group && learnedFor === group.key ? kindOf(book) : null);
  const volumes = $derived.by(() => {
    const out = new Map<number, Book[]>();
    for (const [n, list] of group?.volumes ?? []) {
      const same = kind ? list.filter((b) => kindOf(b) === kind) : list;
      if (same.length) out.set(n, same);
    }
    return out;
  });

  /** The series' author: the first author most of its volumes share. */
  const author = $derived.by(() => {
    const counts = new Map<string, number>();
    for (const b of [...volumes.values()].flat()) if (b.authors[0]) counts.set(b.authors[0], (counts.get(b.authors[0]) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
  });

  // Load series facts (AniList + Google Books) for this series.
  $effect(() => {
    const g = group;
    const k = kind;
    if (!g || !k) return;
    const lang = book.language || 'English';
    const who = author;
    loading = true;
    let cancelled = false;
    seriesFacts(g.name, lang, who, k)
      .then((f) => !cancelled && (facts = f))
      .finally(() => !cancelled && (loading = false));
    return () => (cancelled = true);
  });

  const candidate = $derived.by(() => {
    if (!facts || !group) return null;
    return pickCandidate(facts.candidates, group.name, kind === 'novel', author);
  });
  const englishVolumes = $derived(new Map(facts?.volumes ?? []));

  // A lone "Title 2" is only shown once AniList knows a series by that name,
  // or Google Books has several of its volumes (so "Apollo 13" stays a book).
  const visible = $derived.by(() => {
    if (useOpenLibrary) return !!olSeries;
    if (!group) return false;
    if (group.confirmed) return true;
    if (!facts) return false;
    if (facts.candidates.some((c) => hasName(c, group.name))) return true;
    return new Set([...volumes.keys(), ...englishVolumes.keys()]).size >= 3;
  });

  const ownedNumbers = $derived([...volumes.keys()]);
  const highestKnown = $derived(Math.max(0, ...ownedNumbers, ...englishVolumes.keys()));
  // AniList's total for finished series; otherwise as far as volumes are known (incl. announced ones).
  const total = $derived(candidate?.volumes ?? null);
  const shownCount = $derived(Math.max(total ?? 0, highestKnown));

  interface Tile {
    n: number;
    /** Title for a wishlist entry. */
    title: string;
    label: string;
    owned?: Book;
    wished?: Book;
    cover: string;
    isbn13: string;
    /** Release date when the volume isn't out yet (from Google Books preorders). */
    upcoming: string;
  }
  const tiles = $derived.by((): Tile[] => {
    if (useOpenLibrary) return olSeries ? olTiles(olSeries) : [];
    if (!group) return [];
    const out: Tile[] = [];
    for (let n = 1; n <= shownCount; n++) {
      const list = volumes.get(n) ?? [];
      // A given-back volume shows like a wishlist one (its own page lets you borrow it again).
      const owned = list.find(inCollection);
      const wished = list.find(onWishlist) ?? list.find(notHere);
      const v = englishVolumes.get(n);
      const upcoming = !owned && v && /^\d{4}-\d{2}-\d{2}$/.test(v.published) && v.published > todayIso() ? v.published : '';
      out.push({ n, title: formatVolume(group.name, n), label: t.seriesVol(n), owned, wished, cover: owned?.cover_url || wished?.cover_url || v?.cover || '', isbn13: v?.isbn13 ?? '', upcoming });
    }
    return out;
  });
  const missing = $derived(tiles.filter((x) => !x.owned && !x.wished));

  /** Your books in an Open Library series: same ISBN, same title, or this book at its own position. */
  function olTiles(series: BookSeries): Tile[] {
    return series.books.map((sb) => {
      const mine = books.filter(
        (b) => (b.isbn13 && sb.isbns.includes(b.isbn13)) || seriesKey(b.title) === seriesKey(sb.title) || (b.id === book.id && sb.position === series.position),
      );
      const owned = mine.find(inCollection);
      const wished = mine.find(onWishlist) ?? mine.find(notHere);
      return { n: sb.position, title: sb.title, label: t.seriesBook(sb.position), owned, wished, cover: owned?.cover_url || wished?.cover_url || sb.cover, isbn13: '', upcoming: '' };
    });
  }

  function placeholderBook(tile: Tile): Book {
    return { ...emptyBook(), id: `vol-${tile.n}`, title: tile.title, isbn13: tile.isbn13, authors: book.authors, cover_url: tile.cover };
  }

  function previewHref(tile: Tile): string {
    const q = new URLSearchParams({ title: tile.title, from: book.id === 'preview' ? new URLSearchParams(location.hash.split('?')[1] ?? '').get('from') ?? '' : book.id });
    if (tile.isbn13) q.set('isbn', tile.isbn13);
    if (tile.cover) q.set('cover', tile.cover);
    if (tile.upcoming) q.set('out', tile.upcoming);
    return `#/preview?${q}`;
  }

  async function addToWishlist(tile: Tile): Promise<string> {
    const sample = book;
    const b = await library.add({
      ...emptyBook(),
      title: tile.title,
      isbn13: tile.isbn13,
      cover_url: tile.cover,
      authors: sample.authors,
      publisher: sample.publisher,
      language: sample.language,
      category: sample.category,
      wishlist: true,
      needs_details: false,
    });
    return b.id;
  }

  async function addAllMissing() {
    busy = true;
    try {
      // Count first: each one added stops being "missing", so missing.length is 0 afterwards.
      const todo = [...missing];
      const ids: string[] = [];
      for (const tile of todo) ids.push(await addToWishlist(tile));
      void library.fillDetails(ids);
      toast.show(t.addedToWishlist(todo.length));
    } finally {
      busy = false;
    }
  }

</script>

{#if visible}
  <li>
    <button class="list-row" aria-expanded={open} aria-controls="bv-series-list" onclick={() => (open = !open)}>
      <span class="grow">{t.seriesOverview}</span>
      <span class="end">
        {#if candidate}<span class="chip" class:done={candidate.status === 'FINISHED'}>{STATUS_LABEL[candidate.status] ?? candidate.status}</span>{/if}
        <span class="chev" class:down={open}></span>
      </span>
    </button>
  </li>
  {#if open}
  <li class="fold-body series" id="bv-series-list">
    <ul class="vols">
      {#each tiles as tile (tile.n)}
        <li class:missing={!tile.owned && !tile.wished} class:here={(tile.owned ?? tile.wished)?.id === book.id || (book.id === 'preview' && tile.title === book.title)}>
          {#if tile.owned}
            <a href={bookHref(tile.owned)} class="vol">
              <Cover book={tile.owned} />
              <span class="label">{tile.label}</span>
            </a>
          {:else if tile.wished}
            <a href={bookHref(tile.wished)} class="vol">
              <span class="coverwrap"><Cover book={tile.wished} /><span class="tag">{onWishlist(tile.wished) ? t.wishlist : t.returnedChip}</span></span>
              <span class="label">{tile.label}</span>
              {#if tile.upcoming}<span class="label">{t.seriesOut(tile.upcoming)}</span>{/if}
            </a>
          {:else}
            <div class="vol">
              <!-- Not yours yet: opens a preview of its book page. -->
              <a class="vol" href={readonly ? undefined : previewHref(tile)}>
                <span class="coverwrap dim"><Cover book={placeholderBook(tile)} /></span>
                <span class="label">{tile.label}</span>
                {#if tile.upcoming}<span class="label">{t.seriesOut(tile.upcoming)}</span>{/if}
              </a>
              {#if !readonly}
                <span class="tilebtns">
                  <button class="small plus" onclick={async () => library.fillDetails([await addToWishlist(tile)])} aria-label={t.seriesAddWishlistFor(tile.label)} title={t.seriesAddWishlist}>+</button>
                  <ShopMenu small links={shopLinks({ isbn13: tile.isbn13, title: tile.title, authors: book.authors }, book)} label={t.shopFor(tile.label)} />
                </span>
              {/if}
            </div>
          {/if}
        </li>
      {/each}
      {#if loading && !facts && !useOpenLibrary}
        <li class="vol loadingtile"><span class="muted small"><Dots text={t.lookingUp} /></span></li>
      {/if}
    </ul>

    {#if !readonly && missing.length > 1}
      <button class="small addall" disabled={busy} onclick={addAllMissing}>{t.seriesAddAllMissing}</button>
    {/if}
  </li>
  {/if}
{/if}

<style>
  .addall {
    margin-top: var(--s3);
  }
  .chip.done {
    background: var(--ok-soft);
    color: var(--ok);
  }
  .vols {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(86px, 1fr));
    gap: 0.9rem 0.6rem;
  }
  .vol {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    color: inherit;
    text-decoration: none;
    min-width: 0;
  }
  .vol :global(button) {
    min-height: 30px;
    padding: 0.2rem 0.35rem;
    border-radius: 15px;
    font-size: 0.8rem;
  }
  /* "+" (wishlist) and the cart, always side by side, each half the tile. */
  .tilebtns {
    display: flex;
    gap: 0.3rem;
  }
  .tilebtns > button,
  .tilebtns > :global(.cart) {
    flex: 1;
    width: auto;
    min-width: 0;
  }
  .plus {
    font-size: 1.15rem;
    line-height: 1;
  }
  .label {
    font-size: 0.8rem;
    color: var(--muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .here .vol :global(.cover) {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }
  .coverwrap {
    position: relative;
    display: block;
  }
  .coverwrap.dim :global(.cover) {
    filter: grayscale(1);
    opacity: 0.45;
  }
  /* No cover yet: the label underneath already says which volume it is. */
  .coverwrap.dim :global(.placeholder span) {
    display: none;
  }
  .tag {
    position: absolute;
    left: 6px;
    bottom: 6px;
    font-size: 0.7rem;
    font-weight: 700;
    padding: 0.1rem 0.5rem;
    border-radius: 0.85em;
    background: var(--warn-soft);
    color: var(--warn-ink);
  }
  .loadingtile {
    justify-content: center;
    align-items: center;
    aspect-ratio: 2 / 3;
    border: 1px dashed var(--border);
    border-radius: 6px;
  }
</style>
