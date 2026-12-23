<script lang="ts">
  import { tick, untrack, type Snippet } from 'svelte';
  import { roomy } from '../lib/layout.svelte';
  import { go } from '../lib/router.svelte';
  import { isMoveKey } from '../lib/keys';
  import { glide } from '../lib/glide';
  import { langAttr } from '../lib/languages';
  import Cover from './Cover.svelte';
  import { warmCovers } from '../lib/coverCache';
  import { sharpCover } from '../lib/lookup/covers';
  import BulkBar from './BulkBar.svelte';
  import LibrarySidebar from './LibrarySidebar.svelte';
  import { t } from '../lib/strings';
  import { displayTitle, matchesQuery, sortKeyAuthor, titleSortKey, uniqueSorted } from '../lib/search';
  import { todayIso, type Book } from '../lib/types';
  import { borrowedNow, inCollection, onWishlist } from '../lib/borrow';
  import { WISH_GROUPS, byWishGroup } from '../lib/wishGroups';
  import { locationFlag } from '../lib/countries';
  import { countKinds } from '../lib/categories';
  import { BADGE_STATUSES, READ_STATUSES, formatDay, readable, shownStatus } from '../lib/readStatus';
  import { library } from '../lib/store/library.svelte';
  import { FILTER_KEYS, NONE, matchesOne, matchesPicks, noPicks, parseStored, type FilterDef, type FilterKey, type Picks } from '../lib/libraryFilters';
  import { fold } from '../lib/search';

  let {
    books,
    readonly = false,
    bookHref,
    storagePrefix = 'bl',
    heading,
    openId = '',
    closeHref = '#/',
    shelfHref = '',
    pane,
  }: {
    books: Book[];
    readonly?: boolean;
    bookHref: (b: Book) => string;
    storagePrefix?: string;
    heading: string;
    /** Wide screens: the book open in the panel beside the covers, and where closing it goes. */
    openId?: string;
    closeHref?: string;
    /** The same collection in Showcase. */
    shelfHref?: string;
    pane?: Snippet;
  } = $props();

  /** One choice for every library, yours and friends'. */
  const SIDE_KEY = 'bl.side';
  function loadHidden() {
    try {
      return localStorage.getItem(SIDE_KEY) === 'hidden';
    } catch {
      return false;
    }
  }

  type Sort = 'recent' | 'title' | 'author' | 'year';
  type View = 'grid' | 'list';
  type Shelf = 'owned' | 'wishlist' | 'lent' | 'borrowed';

  function load<T extends string>(key: string, fallback: T, local = false): T {
    try {
      return ((local ? localStorage : sessionStorage).getItem(`${storagePrefix}.${key}`) as T) || fallback;
    } catch {
      return fallback;
    }
  }
  function persist(key: string, value: string, local = false) {
    try {
      (local ? localStorage : sessionStorage).setItem(`${storagePrefix}.${key}`, value);
    } catch {
      /* ignore */
    }
  }

  // Filters live in sessionStorage so they survive opening a book and coming back.
  let query = $state(load<string>('q', ''));
  // Several values per filter, saved as JSON lists (older single values are read too).
  let picks = $state<Picks>(Object.fromEntries(FILTER_KEYS.map((k) => [k, parseStored(load<string>(k === 'status' ? 'status' : k, ''))])) as Picks);
  let shelf = $state<Shelf>(load<Shelf>('shelf', 'owned'));
  // Under 'sort', "recent" was saved for everyone while it was the default, so there it isn't a choice.
  const before = load<Sort>('sort', 'title', true);
  let sort = $state<Sort>(load<Sort>('order', before === 'recent' ? 'title' : before, true));
  let view = $state<View>(load<View>('view', 'grid', true));
  // How many are shown (Show more), kept too, so coming back finds the book you opened.
  let limit = $state(Math.max(120, Number(load<string>('limit', '120')) || 120));

  // Wide screens: the shelves and filters sit in a sidebar instead of above the covers.
  const sided = $derived(roomy.current);
  /** The sidebar can be hidden: the shelf buttons and Filter are then above the covers, like on a phone. */
  let hidden = $state(loadHidden());
  const barred = $derived(sided && !hidden);
  const paned = $derived(sided && !!openId && !!pane);
  const openBook = $derived(paned ? books.find((b) => b.id === openId) : undefined);

  // Select mode (bulk edit)
  let selecting = $state(false);
  let selected = $state<Record<string, true>>({});
  const selectedIds = $derived(Object.keys(selected));

  $effect(() => {
    persist('q', query);
    persist('limit', String(limit));
    for (const k of FILTER_KEYS) persist(k, picks[k].length ? JSON.stringify(picks[k]) : '');
    persist('shelf', shelf);
    persist('order', sort, true);
    persist('view', view, true);
  });

  // Borrowed books you gave back are reading history (or back on the wishlist); friends never see borrowed books.
  const current = $derived(readonly ? books.filter((b) => !b.borrowed_from) : books);
  const owned = $derived(current.filter(inCollection));
  const wished = $derived(current.filter(onWishlist));
  const byDate = (key: 'borrowed_since' | 'returned_on') => (a: Book, b: Book) => (a[key] || '9999').localeCompare(b[key] || '9999');
  // Borrowed from someone (#13): still here, oldest first; then given back, latest first.
  const borrowed = $derived(readonly ? [] : owned.filter(borrowedNow).sort(byDate('borrowed_since')));
  const givenBack = $derived(readonly ? [] : books.filter((b) => b.returned_on).sort(byDate('returned_on')).reverse());
  // What you've lent out, longest away first (your own library only: friends never see it).
  const lent = $derived(
    readonly
      ? []
      : owned.filter((b) => b.lent_to && !b.borrowed_from).sort((a, b) => (a.lent_since || '9999').localeCompare(b.lent_since || '9999')),
  );
  // Back on the collection when the last loan comes back on another device, or in a friend's library.
  $effect(() => {
    if (shelf !== 'lent') justReturned = false;
    else if ((readonly || !lent.length) && !justReturned) shelf = 'owned';
    // Like Lent out: the tab is there while something is borrowed (and right after the last one goes back).
    if (shelf !== 'borrowed') justGaveBack = false;
    else if (!borrowed.length && !justGaveBack) shelf = 'owned';
  });
  let justReturned = $state(false);
  let justGaveBack = $state(false);
  async function gaveBack(b: Book) {
    justGaveBack = borrowed.length === 1;
    await library.update(b.id, { returned_on: todayIso(), lent_to: '', lent_since: '' });
  }
  async function returned(b: Book) {
    justReturned = lent.length === 1;
    await library.update(b.id, { lent_to: '', lent_since: '' });
  }
  /** The shelves there are: Lent out and Borrowed only while something is (or the one you're on). */
  const shelves = $derived(
    (<{ key: Shelf; label: string; count: number }[]>[
      { key: 'owned', label: t.myBooks, count: owned.length },
      { key: 'wishlist', label: t.wishlist, count: wished.length },
      { key: 'lent', label: t.lentOut, count: lent.length },
      { key: 'borrowed', label: t.borrowed, count: borrowed.length },
    ]).filter((s) => s.key === 'owned' || s.key === 'wishlist' || s.count || s.key === shelf),
  );
  function goShelf(s: Shelf) {
    shelf = s;
    if (s === 'lent' || s === 'borrowed') stopSelecting();
    else selected = {};
  }
  const shelfBooks = $derived(shelf === 'wishlist' ? wished : owned);
  const locations = $derived(uniqueSorted(shelfBooks.map((b) => b.location)));
  const categories = $derived(uniqueSorted(shelfBooks.map((b) => b.category)));
  const tags = $derived(uniqueSorted(shelfBooks.flatMap((b) => b.tags)));
  const languages = $derived(uniqueSorted(shelfBooks.map((b) => b.language)));
  const authors = $derived(uniqueSorted(shelfBooks.flatMap((b) => b.authors)));
  // Reading status only applies to owned things you read (not the wishlist, not music).
  const hasStatusFilter = $derived(shelf === 'owned' && shelfBooks.some(readable));
  // Reading status choices only count on the shelf that has them.
  // Wishlist categories only count on the wishlist.
  const activePicks = $derived<Picks>({ ...picks, status: hasStatusFilter ? picks.status : [], group: shelf === 'wishlist' ? picks.group : [] });
  const filtersOn = $derived(Boolean(query) || FILTER_KEYS.some((k) => activePicks[k].length));
  let panel = $state(false);
  /** The filter whose choices are open in the panel. */
  let openFilter = $state<FilterKey | ''>('');
  /** Long lists (authors): the first letter whose names are shown. */
  let letter = $state('');

  const plain = (v: string) => v;
  const filterDefs = $derived<FilterDef[]>(
    (<FilterDef[]>[
      ...(shelf === 'wishlist' ? [{ key: 'group', label: t.fieldLabels.wish_group, values: [...WISH_GROUPS], none: t.wishGroupNames[''], name: (v: string) => t.wishGroupNames[v] }] : []),
      { key: 'cat', label: t.fieldLabels.category, values: categories, none: t.noCategory, name: plain },
      { key: 'lang', label: t.fieldLabels.language, values: languages, none: t.noLanguage, name: plain },
      { key: 'author', label: t.authorOrArtist, values: authors, name: plain },
      { key: 'loc', label: t.fieldLabels.location, values: locations, none: t.noLocation, name: (v: string) => (locationFlag(v) ? `${locationFlag(v)} ${v}` : v) },
      { key: 'tag', label: t.fieldLabels.tags, values: tags, name: plain },
      ...(hasStatusFilter ? [{ key: 'status', label: t.statusShort, values: [...READ_STATUSES], none: t.noStatus, name: (v: string) => t.readStatusNames[v] }] : []),
    ]).filter((d) => d.values.length),
  );
  const choiceName = (d: FilterDef, v: string) => (v === NONE ? (d.none ?? v) : d.name(v));

  function togglePick(key: FilterKey, v: string) {
    picks[key] = picks[key].includes(v) ? picks[key].filter((x) => x !== v) : [...picks[key], v];
  }

  /** A long list (authors) is picked by first letter: A–Z, and # for everything else (Japanese names…). */
  const isLong = (d: FilterDef) => d.values.length > 24;
  const firstLetter = (v: string) => {
    const c = fold(v.trim()).charAt(0).toUpperCase();
    return c >= 'A' && c <= 'Z' ? c : '#';
  };
  /** Only the letters names in this list start with. */
  const lettersOf = (d: FilterDef) => [...new Set(d.values.map(firstLetter))].sort((a, b) => (a === '#' ? 1 : b === '#' ? -1 : a.localeCompare(b)));
  function shownChoices(d: FilterDef): string[] {
    if (!isLong(d)) return d.none ? [...d.values, NONE] : d.values;
    return letter ? d.values.filter((v) => firstLetter(v) === letter) : [];
  }

  /** The sidebar's filters: only choices this shelf has books for (or that you've picked). */
  const sideDefs = $derived.by(() => {
    if (!barred || shelf === 'lent' || shelf === 'borrowed') return [];
    const used = (key: FilterKey, v: string) => activePicks[key].includes(v) || shelfBooks.some((b) => matchesOne(b, key, v));
    return filterDefs
      .map((d) => ({ ...d, values: d.values.filter((v) => used(d.key, v)), none: d.none && used(d.key, NONE) ? d.none : undefined }))
      .filter((d) => d.values.length);
  });
  /** Sidebar numbers: what's left after the search and the other filters, per filter. */
  const pools = $derived(
    Object.fromEntries(
      sideDefs.map((d) => [d.key, shelfBooks.filter((b) => matchesQuery(b, query) && matchesPicks(b, { ...activePicks, [d.key]: [] }))]),
    ) as Partial<Record<FilterKey, Book[]>>,
  );
  const countOf = (d: FilterDef, v: string) => (pools[d.key] ?? []).filter((b) => matchesOne(b, d.key, v)).length;

  /** Every value you've chosen, as removable chips under the search box. */
  const activeFilters = $derived(
    filterDefs.flatMap((d) => activePicks[d.key].map((v) => ({ key: `${d.key}:${v}`, label: choiceName(d, v), clear: () => togglePick(d.key, v) }))),
  );
  const activeCount = $derived(activeFilters.length);

  const filtered = $derived.by(() => {
    const out = shelfBooks.filter(
      (b) =>
        matchesQuery(b, query) && matchesPicks(b, activePicks),
    );
    const cmp: Record<Sort, (a: Book, b: Book) => number> = {
      recent: (a, b) => (b.date_added || '').localeCompare(a.date_added || ''),
      title: (a, b) => titleSortKey(a).localeCompare(titleSortKey(b), undefined, { numeric: true }),
      author: (a, b) => sortKeyAuthor(a).localeCompare(sortKeyAuthor(b)) || titleSortKey(a).localeCompare(titleSortKey(b), undefined, { numeric: true }),
      year: (a, b) => (b.year ?? 0) - (a.year ?? 0),
    };
    // Stable sort keeps sheet order (newest appended last → reversed for "recent").
    const base = sort === 'recent' ? [...out].reverse() : out;
    return [...base].sort(cmp[sort]);
  });
  const visible = $derived(filtered.slice(0, limit));
  // The wishlist under its categories (#11); no headings while nothing is sorted yet.
  const sections = $derived.by(() => {
    const groups = shelf === 'wishlist' ? byWishGroup(visible) : [];
    return groups.some((g) => g.group) ? groups.map((g) => ({ title: t.wishGroupNames[g.group], books: g.books })) : [{ title: '', books: visible }];
  });

  // Once the page has settled, load the rest of this shelf's covers in the background,
  // so filtering or sorting doesn't make pictures pop in one by one.
  $effect(() => {
    const urls = shelfBooks.filter((b) => b.cover_url).map((b) => sharpCover(b.cover_url));
    let stop = () => {};
    const timer = setTimeout(() => (stop = warmCovers(urls)), 1500);
    return () => (clearTimeout(timer), stop());
  });

  function clear() {
    query = '';
    picks = noPicks();
  }

  function toggle(id: string) {
    if (selected[id]) delete selected[id];
    else selected[id] = true;
  }
  function selectAllShown() {
    const all = filtered.every((b) => selected[b.id]);
    selected = all ? {} : Object.fromEntries(filtered.map((b) => [b.id, true as const]));
  }
  function startSelecting() {
    selecting = true;
    if (paned) go(closeHref.slice(1));
  }

  /** Hide or show the sidebar, with the covers you're looking at staying where they are. */
  const toggleSide = () => glide(moveSide);
  async function moveSide() {
    const items = scrollY > 0 ? [...(root?.querySelectorAll<HTMLElement>('[data-book]') ?? [])] : [];
    const first = items.find((el) => el.getBoundingClientRect().top >= 56);
    const top = first?.getBoundingClientRect().top ?? 0;
    hidden = !hidden;
    try {
      localStorage.setItem(SIDE_KEY, hidden ? 'hidden' : '');
    } catch {
      /* ignore */
    }
    await tick();
    if (first?.isConnected) window.scrollBy(0, first.getBoundingClientRect().top - top);
    root?.querySelector<HTMLElement>('.sidetoggle')?.focus({ preventScroll: true });
  }

  // ---- The book panel ----
  let root = $state<HTMLElement>();
  let paneEl = $state<HTMLElement>();
  /** Every book on this shelf in the order shown, for the arrow keys. */
  const ordered = $derived(
    shelf === 'lent' ? lent : shelf === 'borrowed' ? [...borrowed, ...givenBack] : shelf === 'wishlist' ? byWishGroup(filtered).flatMap((g) => g.books) : filtered,
  );
  const itemOf = (id: string) => root?.querySelector<HTMLElement>(`[data-book="${CSS.escape(id)}"]`);

  // Opening or closing the panel changes how many covers fit on a row: hold the book you're on at the
  // same height, so it doesn't jump away. Then focus the book's title, or on closing its cover.
  let lastOpen = untrack(() => openId);
  $effect.pre(() => {
    const now = openId;
    if (now === lastOpen) return;
    const was = lastOpen;
    lastOpen = now;
    untrack(() => {
      if (!sided) return;
      const id = now || was;
      const before = itemOf(id)?.getBoundingClientRect();
      const inView = before && before.bottom > 0 && before.top < innerHeight;
      tick().then(() => {
        const item = itemOf(id);
        if (item && inView && !(was && now)) window.scrollBy(0, item.getBoundingClientRect().top - before.top);
        if (!now) {
          item?.querySelector('a')?.focus({ preventScroll: true });
          return;
        }
        const box = item?.getBoundingClientRect();
        const top = 72; // under the bar at the top
        if (box && box.top < top) window.scrollBy(0, box.top - top);
        else if (box && box.bottom > innerHeight - 16) window.scrollBy(0, Math.min(box.bottom - innerHeight + 16, box.top - top));
        if (paneEl) paneEl.scrollTop = 0;
        paneEl?.querySelector<HTMLElement>('[data-title]')?.focus({ preventScroll: true });
      });
    });
  });

  /** Panel keys: Esc closes it, left and right go to the book before and after. */
  function onkeydown(e: KeyboardEvent) {
    if (!paned || !['Escape', 'ArrowLeft', 'ArrowRight'].includes(e.key) || !isMoveKey(e)) return;
    e.preventDefault();
    if (e.key === 'Escape') return go(closeHref.slice(1));
    const at = ordered.findIndex((b) => b.id === openId);
    const next = ordered[e.key === 'ArrowRight' ? at + 1 : at - 1];
    if (!next) return;
    const place = filtered.indexOf(next);
    if (place >= limit) limit = place + 100;
    // In place of this book, so the browser's Back leaves the panel instead of retracing every step.
    go(bookHref(next).slice(1), { replace: true });
  }

  function stopSelecting() {
    selecting = false;
    selected = {};
  }
</script>

<svelte:window {onkeydown} />

<div class="page" class:sided class:barred class:paned class:with-bar={selecting} bind:this={root}>
  {#if barred}
    <LibrarySidebar
      {shelves}
      {shelf}
      onshelf={goShelf}
      defs={sideDefs}
      picks={activePicks}
      counts={countOf}
      ontoggle={togglePick}
      onhide={toggleSide}
      {storagePrefix}
    />
  {/if}
  <div class="lib">
  <div class="head">
    <div class="titles">
      {#if sided && hidden}
        <button class="sidetoggle" aria-label={t.showSidebar} title={t.showSidebar} onclick={toggleSide}>
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4 5h16v14H4zM9.5 5v14" stroke="currentColor" stroke-width="2" stroke-linejoin="round" fill="none" /></svg>
        </button>
      {/if}
      <h1>{heading}</h1>
    </div>
    {#if !readonly && books.length && shelf !== 'lent' && shelf !== 'borrowed'}
      <button class="small selbtn" onclick={() => (selecting ? stopSelecting() : startSelecting())}>{selecting ? t.done : t.select}</button>
    {/if}
  </div>

  {#if !barred}
    <div class="shelves" class:four={shelves.length === 4} role="group" aria-label={t.shelvesLabel}>
      {#each shelves as s (s.key)}
        <button aria-pressed={shelf === s.key} class:active={shelf === s.key} onclick={() => goShelf(s.key)}>
          {s.label} <span class="count">{s.count}</span>
        </button>
      {/each}
    </div>
  {/if}

  {#snippet personRow(b: Book, sub: string, action?: () => void)}
    <li class="lentrow" data-book={b.id}>
      <a href={bookHref(b)} class="list-row lrow" aria-current={paned && b.id === openId ? 'true' : undefined}>
        <Cover book={b} size="sm" />
        <span class="grow">
          <span class="ltitle" lang={b.title ? langAttr(b.language) : undefined}>{displayTitle(b, t.untitled)}</span>
          <span class="sub">{sub}</span>
        </span>
      </a>
      {#if action}<button class="small back" aria-label={`${t.gaveBack}: ${displayTitle(b, t.untitled)}`} onclick={action}>{t.gaveBack}</button>{/if}
    </li>
  {/snippet}

  {#if shelf === 'borrowed'}
    {#if borrowed.length}
      <ul class="list lentlist">
        {#each borrowed as b (b.id)}
          {@render personRow(b, [b.borrowed_from, b.borrowed_since && formatDay(b.borrowed_since)].filter(Boolean).join(' · '), () => gaveBack(b))}
        {/each}
      </ul>
    {:else}
      <div class="empty card"><p class="muted">{t.nothingBorrowed}</p></div>
    {/if}
    {#if givenBack.length}
      <h2 class="group-title backtitle">{t.givenBackTitle}</h2>
      <ul class="list lentlist">
        {#each givenBack as b (b.id)}
          {@render personRow(b, [b.borrowed_from, formatDay(b.returned_on)].filter(Boolean).join(' · '))}
        {/each}
      </ul>
    {/if}
  {:else if shelf === 'lent'}
    {#if lent.length}
      <ul class="list lentlist">
        {#each lent as b (b.id)}
          <li class="lentrow" data-book={b.id}>
            <a href={bookHref(b)} class="list-row lrow" aria-current={paned && b.id === openId ? 'true' : undefined}>
              <Cover book={b} size="sm" />
              <span class="grow">
                <span class="ltitle" lang={b.title ? langAttr(b.language) : undefined}>{displayTitle(b, t.untitled)}</span>
                <span class="sub">{[b.lent_to, b.lent_since && formatDay(b.lent_since)].filter(Boolean).join(' · ')}</span>
              </span>
            </a>
            <button class="small back" aria-label={`${t.markReturned}: ${displayTitle(b, t.untitled)}`} onclick={() => returned(b)}>{t.markReturned}</button>
          </li>
        {/each}
      </ul>
    {:else}
      <div class="empty card"><p class="muted">{t.nothingLent}</p></div>
    {/if}
  {:else if shelfBooks.length === 0}
    <div class="empty card">
      {#if shelf === 'wishlist'}
        <p class="muted">{readonly ? t.friendEmptyWishlist : t.emptyWishlist}</p>
      {:else if readonly}
        <p class="muted">{t.friendEmptyLibrary}</p>
      {:else}
        <h2>{t.emptyLibraryTitle}</h2>
        <p class="muted">{t.emptyLibraryBody}</p>
        <a class="button primary" href="#/add">{t.addFirstBook}</a>
      {/if}
    </div>
  {:else}
    <!-- Search, then Filter (location, category, tag, status), Sort, and the grid/list switch. -->
    <div class="toolbar">
      <label class="visually-hidden" for="{storagePrefix}-q">{t.searchPlaceholder}</label>
      <input id="{storagePrefix}-q" type="search" bind:value={query} placeholder={t.searchPlaceholder} autocomplete="off" enterkeyhint="search" />
      {#if !barred}
        <button class="tool icon" class:on={panel || activeCount > 0} title={t.filter} aria-expanded={panel} aria-controls="{storagePrefix}-filters" onclick={() => ((panel = !panel), (openFilter = ''), (letter = ''))}>
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none" /></svg>
          <span class="visually-hidden">{t.filter}</span>{#if activeCount} <span class="badge">{activeCount}</span>{/if}
        </button>
      {/if}
      <!-- Sort: an arrows icon over the phone's own picker (an invisible select on top). -->
      <span class="tool icon sort pill" class:on={sort !== 'title'}>
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M8 20V4M4 8l4-4 4 4M16 4v16M12 16l4 4 4-4" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none" /></svg>
        <select bind:value={sort} aria-label={t.sortBy}>
          <option value="title">{t.sortTitle}</option>
          <option value="author">{t.sortAuthor}</option>
          <option value="year">{t.sortYear}</option>
          <option value="recent">{t.sortRecent}</option>
        </select>
      </span>
      <button class="tool icon" aria-label={view === 'grid' ? t.listView : t.gridView} onclick={() => (view = view === 'grid' ? 'list' : 'grid')}>
        {#if view === 'grid'}
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none" /></svg>
        {:else}
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" fill="currentColor" /></svg>
        {/if}
      </button>
      {#if shelfHref}
        <a class="tool icon round pill" href={shelfHref} aria-label={t.bookcaseTitle} title={t.bookcaseTitle}>
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4 3h16v18H4zM4 12h16M8 6.5V12M11 6.5V12M14.5 7l2 5M8 15.5V21M11.5 15.5V21" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none" /></svg>
        </a>
      {/if}
    </div>

    {#if panel && !barred}
      <!-- One button per filter, side by side; the open one's choices show underneath. -->
      <div class="panel" id="{storagePrefix}-filters">
        <div class="fbar">
          {#each filterDefs as d (d.key)}
            {@const n = activePicks[d.key].length}
            <button
              class="fpill"
              class:open={openFilter === d.key}
              class:on={n > 0}
              aria-expanded={openFilter === d.key}
              aria-controls="{storagePrefix}-choices"
              onclick={() => ((openFilter = openFilter === d.key ? '' : d.key), (letter = ''))}
            >
              {d.label}{#if n}<span class="badge" aria-label={t.nChosen(n)}>{n}</span>{/if}
            </button>
          {/each}
        </div>
        {#each filterDefs.filter((d) => d.key === openFilter) as d (d.key)}
          <div class="choices" id="{storagePrefix}-choices">
            {#if isLong(d)}
              <div class="letters" role="group" aria-label={t.firstLetterOf(d.label)}>
                {#each lettersOf(d) as l (l)}
                  <button class="letter" aria-pressed={letter === l} onclick={() => (letter = letter === l ? '' : l)}>{l}</button>
                {/each}
              </div>
            {/if}
            <div class="chiprow" class:below={isLong(d) && letter} role="group" aria-label={d.label}>
              {#each shownChoices(d) as v (v)}
                <button class="pick" class:none={v === NONE} aria-pressed={picks[d.key].includes(v)} onclick={() => togglePick(d.key, v)}>{choiceName(d, v)}</button>
              {/each}
            </div>
          </div>
        {/each}
      </div>
    {/if}

    {#if activeCount && !barred}
      <div class="chosen">
        {#each activeFilters as f (f.key)}
          <button class="chip remove" aria-label={t.removeFilter(f.label)} onclick={f.clear}>{f.label} <span aria-hidden="true">✕</span></button>
        {/each}
        {#if activeCount > 1}<button class="linkbtn" onclick={clear}>{t.clearFilters}</button>{/if}
      </div>
    {/if}

    <p class="muted small count-line">
      {filtersOn ? t.shownOf(t.kindCount(countKinds(filtered)), shelfBooks.length) : t.kindCount(countKinds(shelfBooks))}
      {#if barred && activeCount}
        · <button class="linkbtn" onclick={clear}>{t.clearFilters}</button>
      {/if}
      {#if selecting}
        · <button class="linkbtn" onclick={selectAllShown}>{filtered.every((b) => selected[b.id]) ? t.selectNone : t.selectAllShown}</button>
      {/if}
    </p>

    {#snippet badges(b: Book, long: boolean)}
      {#if long && b.location}<span class="chip">{b.location}</span>{/if}
      {#if b.category}<span class="chip">{b.category}</span>{/if}
      {#if BADGE_STATUSES.includes(shownStatus(b))}<span class="chip">{t.readStatusNames[b.read_status]}</span>{/if}
      {#if b.lent_to}<span class="chip lent">{long ? t.lentTo(b.lent_to, '') : t.lentOut}</span>{/if}
      {#if !readonly && borrowedNow(b)}<span class="chip lent">{long ? t.borrowedFromName(b.borrowed_from) : t.borrowed}</span>{/if}
      {#if b.needs_details || !b.title}<span class="chip warn">{t.needsDetailsBadge}</span>{/if}
      {#if b.copies > 1}<span class="chip">×{b.copies}</span>{/if}
    {/snippet}
    {#snippet tileInner(b: Book)}
      <Cover book={b} />
      <span class="ttitle" lang={b.title ? langAttr(b.language) : undefined}>{displayTitle(b, t.untitled)}</span>
      {#if b.authors.length}<span class="tauthor muted">{b.authors[0]}</span>{/if}
      <span class="badges">{@render badges(b, false)}</span>
    {/snippet}
    {#snippet rowInner(b: Book)}
      <Cover book={b} size="sm" />
      <span class="grow">
        <span class="ltitle" lang={b.title ? langAttr(b.language) : undefined}>{displayTitle(b, t.untitled)}</span>
        {#if b.authors.length || b.year}<span class="sub">{[b.authors.join(', '), b.year].filter(Boolean).join(' · ')}</span>{/if}
        <span class="badges">{@render badges(b, true)}</span>
      </span>
    {/snippet}

    {#if filtered.length === 0}
      <p class="muted">{t.noMatches}</p>
    {:else}
      {#each sections as sec, i (sec.title)}
        {#if sec.title}<h2 class="group-title wishgroup" class:first={i === 0} class:flush={view === 'grid'}>{sec.title}</h2>{/if}
        {@render items(sec.books)}
      {/each}
    {/if}
    {#snippet items(list: Book[])}
    {#if view === 'grid'}
      <ul class="grid">
        {#each list as b (b.id)}
          <li data-book={b.id}>
            <!-- Same tile in both modes (no layout jump); in select mode it's a real tick box instead of a link. -->
            {#if selecting}
              <label class="tile" class:sel={selected[b.id]}>
                <input type="checkbox" class="visually-hidden" checked={!!selected[b.id]} onchange={() => toggle(b.id)} />
                <span class="check" class:on={selected[b.id]} aria-hidden="true"></span>
                {@render tileInner(b)}
              </label>
            {:else}
              <a href={bookHref(b)} class="tile" aria-current={paned && b.id === openId ? 'true' : undefined}>{@render tileInner(b)}</a>
            {/if}
          </li>
        {/each}
      </ul>
    {:else}
      <ul class="list">
        {#each list as b (b.id)}
          <li data-book={b.id}>
            {#if selecting}
              <label class="list-row lrow" class:sel={selected[b.id]}>
                <input type="checkbox" class="visually-hidden" checked={!!selected[b.id]} onchange={() => toggle(b.id)} />
                <span class="check small" class:on={selected[b.id]} aria-hidden="true"></span>
                {@render rowInner(b)}
              </label>
            {:else}
              <a href={bookHref(b)} class="list-row lrow" aria-current={paned && b.id === openId ? 'true' : undefined}>{@render rowInner(b)}</a>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
    {/snippet}
    {#if filtered.length > limit}
      <button class="wide more" onclick={() => (limit += 200)}>{t.showMore} ({filtered.length - limit})</button>
    {/if}
  {/if}
  </div>
  {#if paned}
    <aside class="bookpane" bind:this={paneEl} aria-label={openBook ? displayTitle(openBook, t.untitled) : t.bookNotFound}>{@render pane?.()}</aside>
  {/if}
</div>

{#if selecting}
  <BulkBar {sided} {barred} ids={selectedIds} shelf={shelf === 'wishlist' ? 'wishlist' : 'owned'} ondone={stopSelecting} />
{/if}

<style>
  /* Sidebar on the left; the search row and the covers fill the rest. */
  .sided {
    --pane: clamp(480px, 27vw, 640px);
    max-width: none;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--s6);
  }
  .sided.barred {
    grid-template-columns: 232px minmax(0, 1fr);
  }
  /* On a wide line the filter buttons keep their own size. */
  .sided .fpill {
    flex-grow: 0;
  }
  .titles {
    display: flex;
    align-items: center;
    gap: var(--s2);
    min-width: 0;
  }
  .lib {
    min-width: 0;
  }
  .sided > .lib {
    grid-area: 1 / 1;
  }
  .barred > .lib {
    grid-area: 1 / 2;
  }
  /* The open book, scrolling by itself. On smaller screens it lies over the covers' right side;
     with room for four covers beside it, the covers make room (sooner with the sidebar hidden). */
  .bookpane {
    --head: calc(3.5rem + var(--safe-top));
    position: sticky;
    top: var(--head);
    z-index: 15;
    grid-area: 1 / -2;
    justify-self: end;
    align-self: start;
    width: calc(var(--pane) + 16px);
    height: calc(100dvh - var(--head));
    /* Below: free to hang past the covers' end, or the page's last bit would push it up under the bar. */
    margin: -1rem -16px -20rem 0;
    padding: 1rem 16px 2rem 20px;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
    scrollbar-color: var(--border) transparent;
    background: var(--bg);
    border-left: 1px solid var(--border);
    box-shadow: -8px 0 24px rgb(0 0 0 / 0.25);
  }
  @media (min-width: 1160px) {
    .paned:not(.barred) {
      grid-template-columns: minmax(0, 1fr) var(--pane);
    }
    .paned:not(.barred) > .bookpane {
      box-shadow: none;
    }
  }
  @media (min-width: 1420px) {
    .sided.paned.barred {
      grid-template-columns: 232px minmax(0, 1fr) var(--pane);
    }
    .barred > .bookpane {
      box-shadow: none;
    }
  }
  .tile[aria-current] {
    outline: 3px solid var(--primary);
    outline-offset: 4px;
    border-radius: 8px;
  }
  .lrow[aria-current] {
    background: var(--primary-soft);
  }
  /* List rows side by side when they fit, hairlines between them; the box cuts off the outer ones. */
  .sided .list {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(26rem, 1fr));
  }
  .sided .list > li {
    min-width: 0;
    border-top: 0;
    box-shadow:
      1px 0 0 var(--border),
      0 1px 0 var(--border);
  }
  /* Same gap as between sections elsewhere in the app. */
  .more {
    margin-top: var(--s5);
  }
  /* Same gap under the shelf buttons as the search bar has on the other shelves. */
  .lentlist {
    margin-top: var(--s3);
  }
  .wishgroup {
    margin-top: var(--s5);
  }
  .wishgroup.first {
    margin-top: var(--s2);
  }
  /* Covers have no card around them, so the heading starts where they do. */
  .wishgroup.flush {
    padding-left: 0;
  }
  .backtitle {
    margin-top: var(--s5);
  }
  .lentrow {
    display: flex;
    align-items: center;
  }
  .lentrow > a {
    flex: 1;
    min-width: 0;
  }
  .lentrow .back {
    flex-shrink: 0;
    margin-right: var(--s4);
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
  }
  .selbtn {
    min-width: 5.5rem;
    /* Hangs over the title line instead of making it taller: the title sits where every other
       page's does, and shelves without the button (Lent out, Borrowed) don't jump. */
    margin-block: -1rem;
  }
  .head h1 {
    margin: 0;
  }
  /* Fits a phone: the padding shrinks with the screen; four shelves at once scroll sideways if they must. */
  .shelves {
    display: flex;
    width: fit-content;
    max-width: 100%;
    overflow-x: auto;
    scrollbar-width: none;
    margin: 0.75rem 0 0.25rem;
    background: var(--surface-2);
    border-radius: 999px;
    padding: 3px;
  }
  .shelves::-webkit-scrollbar {
    display: none;
  }
  .shelves {
    align-items: center;
  }
  .shelves button {
    height: 36px;
    min-height: 36px;
    border: 0;
    background: transparent;
    flex: 0 0 auto;
    white-space: nowrap;
    padding: 0.25rem clamp(0.6rem, 2.6vw, 1rem);
    font-size: 0.92rem;
  }
  .shelves button.active {
    background: var(--surface);
    box-shadow: var(--shadow);
  }
  /* On a phone the bar spans the page, lined up with the search row under it. */
  @media (max-width: 560px) {
    .shelves {
      width: 100%;
    }
    /* The spare width shared out, so every label has the same space around it. */
    .shelves > button {
      flex: 1 0 auto;
    }
    /* Four shelves don't fit one row on a phone: two rows of two. */
    .shelves.four {
      flex-wrap: wrap;
      overflow: visible;
      border-radius: 1.4rem;
    }
    .shelves.four > button {
      flex-basis: 50%;
    }
  }
  .count {
    color: var(--muted);
    font-weight: 500;
    margin-left: 0.2rem;
  }
  .empty {
    text-align: center;
    padding: 2rem 1rem;
    /* Same distance from the shelf switch as the toolbar. */
    margin-top: var(--s3);
  }
  .toolbar {
    display: flex;
    gap: var(--s2);
    margin: var(--s3) 0 var(--s2);
  }
  .toolbar input {
    flex: 1;
    min-width: 0;
  }
  .tool {
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 0 var(--s3);
  }
  /* Looks like the other round buttons; the select on top takes the tap. */
  .sort,
  .round {
    position: relative;
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    border-radius: 999px;
    border: 1px solid var(--border);
    background: var(--surface);
    color: var(--text);
  }
  .sort select {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    min-height: 0;
    opacity: 0;
    cursor: pointer;
  }
  .sort:has(select:focus-visible) {
    outline: 2px solid var(--primary);
    outline-offset: 1px;
  }
  .tool.icon {
    position: relative;
    width: 46px;
    padding: 0;
    justify-content: center;
  }
  /* On a phone the bookcase is in the top bar instead: the search box needs the room. */
  @media (max-width: 799px) {
    .toolbar .round {
      display: none;
    }
  }
  .tool.on {
    background: var(--primary-soft);
    color: var(--primary);
    border-color: transparent;
  }
  /* On the corner of the button, so the search box keeps its width. */
  .tool .badge {
    position: absolute;
    top: -5px;
    right: -3px;
  }
  .badge {
    min-width: 20px;
    height: 20px;
    padding: 0 6px;
    border-radius: 999px;
    background: var(--primary);
    color: var(--primary-ink);
    font-size: 0.75rem;
    display: inline-grid;
    place-items: center;
  }
  /* The filters in a box of their own: the buttons, and under a line the open one's choices. */
  .panel {
    margin-bottom: var(--s2);
    padding: var(--s3);
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 16px;
  }
  .fbar {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
  }
  /* Each line of filter buttons fills the whole width: no gap at the end of a line. */
  .fpill {
    flex: 1 1 auto;
    justify-content: center;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 36px;
    padding: 0.2rem 0.85rem;
    font-size: 0.92rem;
    background: var(--surface-2);
    border-color: transparent;
  }
  .fpill.on {
    background: var(--primary-soft);
    color: var(--primary);
    border-color: transparent;
  }
  .fpill.open {
    border-color: var(--primary);
    box-shadow: inset 0 0 0 1px var(--primary);
  }
  .choices {
    margin-top: var(--s3);
    padding-top: var(--s3);
    border-top: 1px solid var(--border);
  }
  /* First letters of a long list: small round buttons in a wrapping row. */
  .letters {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .letter {
    width: 36px;
    min-width: 36px;
    height: 36px;
    min-height: 36px;
    padding: 0;
    border-radius: 50%;
    border: 0;
    background: var(--surface-2);
    font-weight: 600;
    font-size: 0.92rem;
  }
  .letter[aria-pressed='true'] {
    background: var(--primary);
    color: var(--primary-ink);
    outline-color: var(--text);
  }
  .chiprow.below {
    margin-top: var(--s3);
  }
  .chiprow {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
  }
  /* A choice: a pill that's filled in when chosen. */
  .pick {
    min-height: 34px;
    padding: 0.2rem 0.8rem;
    border-radius: 999px;
    border: 1px solid var(--border);
    background: var(--surface);
    color: var(--text);
    font-size: 0.92rem;
    font-weight: 500;
  }
  .pick.none {
    font-style: italic;
  }
  .pick[aria-pressed='true'] {
    outline-color: var(--text);
    background: var(--primary);
    border-color: var(--primary);
    color: var(--primary-ink);
  }
  .chosen {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s2);
    margin-bottom: var(--s2);
  }
  button.chip.remove {
    min-height: 32px;
    border: 0;
    background: var(--primary-soft);
    color: var(--primary);
    font-weight: 600;
  }
  .count-line {
    margin: var(--s2) 0 var(--s3);
  }
  .linkbtn:not(:focus-visible):hover {
    outline: none;
    text-decoration: underline;
  }
  .linkbtn {
    border: 0;
    background: none;
    padding: 0;
    min-height: 0;
    color: var(--primary);
    font-weight: 600;
    font-size: inherit;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
    gap: 1rem 0.75rem;
  }
  @media (min-width: 800px) {
    .grid {
      grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
    }
  }
  .tile {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    color: inherit;
    text-decoration: none;
    position: relative;
  }
  /* Selection only draws on top (outline, circle): nothing moves when Select is turned on. */
  .tile.sel,
  .lrow.sel {
    outline: 3px solid var(--primary);
    outline-offset: 2px;
    border-radius: 8px;
  }
  /* In select mode a tile is a <label>: undo the form-label look. */
  label.tile,
  label.lrow {
    margin: 0;
    font-size: inherit;
    font-weight: inherit;
    cursor: pointer;
  }
  .tile:has(input:focus-visible),
  .lrow:has(input:focus-visible) {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
    border-radius: 8px;
  }
  .check {
    pointer-events: none;
    position: absolute;
    top: 6px;
    right: 6px;
    z-index: 2;
    width: 26px;
    height: 26px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: rgb(255 255 255 / 0.9);
    border: 2px solid var(--primary);
    color: var(--primary);
    font-weight: 800;
  }
  .check.on {
    background: var(--primary);
    box-shadow: inset 0 0 0 4px rgb(255 255 255 / 0.9);
  }
  /* List view: a smaller circle over the corner of the small cover. */
  .check.small {
    top: calc(var(--s3) - 6px);
    left: calc(var(--s4) + 30px);
    right: auto;
    width: 22px;
    height: 22px;
  }
  .ttitle {
    font-weight: 600;
    font-size: 0.88rem;
    line-height: 1.2;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .tauthor {
    font-size: 0.78rem;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .badges {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
  }
  .badges:empty {
    display: none;
  }
  /* Long labels ("Education / Textbooks") stay inside their own tile, ending in "…". */
  .grid li,
  .badges {
    min-width: 0;
  }
  .badges :global(.chip) {
    max-width: 100%;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    display: inline-block;
  }
  .lrow {
    position: relative;
  }
  .lrow.sel {
    outline-offset: -3px;
    border-radius: 0;
  }
  .ltitle {
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  .page.with-bar {
    padding-bottom: calc(var(--nav-h) + var(--safe-bottom) + 9rem);
  }
</style>
