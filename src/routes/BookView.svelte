<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import { langAttr } from '../lib/languages';
  import Dots from '../components/Dots.svelte';
  import Cover from '../components/Cover.svelte';
  import SeriesShelf from '../components/SeriesShelf.svelte';
  import EditionsShelf from '../components/EditionsShelf.svelte';
  import ConfirmButton from '../components/ConfirmButton.svelte';
  import ShopMenu from '../components/ShopMenu.svelte';
  import NamePicker from '../components/NamePicker.svelte';
  import { BOUGHT, borrowedNow, onWishlist } from '../lib/borrow';
  import { WISH_GROUPS, parseWishGroup } from '../lib/wishGroups';
  import { shopLinks } from '../lib/shops';
  import { library } from '../lib/store/library.svelte';
  import { lookupBook, fillBlanks } from '../lib/lookup/service';
  import { findSummary, isForeign, translateLink } from '../lib/lookup/summary';
  import { isMusic } from '../lib/categories';
  import { t } from '../lib/strings';
  import { go, router } from '../lib/router.svelte';
  import { roomy } from '../lib/layout.svelte';
  import { isMoveKey } from '../lib/keys';
  import { toast } from '../lib/toast.svelte';
  import { displayTitle } from '../lib/search';
  import { formatIsbn13 } from '../lib/isbn';
  import { todayIso, type Book } from '../lib/types';
  import { locationFlag } from '../lib/countries';
  import { formatDay, formatDayShort, readable, shownStatus, type ReadStatus } from '../lib/readStatus';

  // Own books are read from the library by id; a friend's book is passed in and shown read-only.
  let {
    id = '',
    friendBook,
    friendBooks = [],
    friendCode = '',
    backHref = '#/',
    backLabel = t.navLibrary,
    preview,
    previewLooking = false,
    previewOut = '',
    onwishlist,
    pane = false,
  }: {
    id?: string;
    friendBook?: Book;
    friendBooks?: Book[];
    friendCode?: string;
    backHref?: string;
    backLabel?: string;
    /** A series volume you don't have yet: shown, not saved (BookPreview). */
    preview?: Book;
    previewLooking?: boolean;
    /** Its English release date, when known and still to come. */
    previewOut?: string;
    onwishlist?: () => void;
    /** Wide screens: shown in the panel beside the covers instead of as its own page. */
    pane?: boolean;
  } = $props();
  const readonly = $derived(Boolean(friendBook));
  /** Your own book from the library: everything can be changed. */
  const own = $derived(!readonly && !preview);
  const book = $derived(friendBook ?? preview ?? library.get(id));
  /** Opened as a full page from the panel; its links to other books stay full pages. */
  const full = $derived(!pane && !preview && roomy.current && router.route.query.has('full'));
  const hrefOf = (b: Book) => (readonly ? `#/friends/${friendCode}/book/${b.id}` : `#/book/${b.id}`);
  const bookHref = (b: Book) => hrefOf(b) + (full ? '?full' : '');
  function leaveFull(e: Event) {
    e.preventDefault();
    if (book) go(hrefOf(book).slice(1), { replace: true });
  }
  /** The open name form: lending the book out, or noting who you borrowed it from. */
  let nameForm = $state<'' | 'lend' | 'borrow'>('');
  let personName = $state('');
  let looking = $state(false);
  /** Details start folded away, like Series overview and Editions. */
  let detailsOpen = $state(false);

  // Reading status and notes change right here, without the Edit page.
  const STATUS_ORDER: ReadStatus[] = ['Not read', 'Currently reading', 'Read', 'Did not finish'];
  let summaryBox = $state<HTMLDialogElement>();

  /** True while a summary is being looked up (shown after a moment, so a quick "none" doesn't flash). */
  let findingSummary = $state(false);

  /** In the panel, online lookups wait until you stop on a book (the arrow keys can pass many). */
  let settled = $state(untrack(() => !pane));
  $effect(() => {
    const timer = setTimeout(() => (settled = true), 500);
    return () => clearTimeout(timer);
  });

  // No summary yet: look one up and save it in the sheet (your own books only).
  $effect(() => {
    if (!settled || !book || !own || book.summary || !book.isbn13 || isMusic(book)) return;
    const id = book.id;
    let cancelled = false;
    const timer = setTimeout(() => (findingSummary = true), 300);
    findSummary(book.isbn13)
      .then((s) => {
        if (!cancelled && s && !library.get(id)?.summary) library.update(id, { summary: s });
      })
      .finally(() => {
        clearTimeout(timer);
        if (!cancelled) findingSummary = false;
      });
    return () => {
      cancelled = true;
      clearTimeout(timer);
      findingSummary = false;
    };
  });

  const hasStatus = $derived(!!book && own && (!book.wishlist || !!book.borrowed_from) && readable(book));

  function setStatus(status: ReadStatus) {
    if (!book || status === book.read_status) return;
    library.update(book.id, { read_status: status, date_read: status === 'Read' ? book.date_read : '' });
  }

  let noteDraft = $state('');
  let noteFor = '';
  let noteFocused = false;
  let noteTimer: ReturnType<typeof setTimeout> | undefined;
  // A new book, or the note changed elsewhere (another device) while you're not typing in it.
  $effect(() => {
    if (!book || !own) return;
    const { id: bookId, notes } = book;
    untrack(() => {
      if (bookId !== noteFor) {
        if (noteTimer) saveNote(); // still unsaved typing on the book you came from
        noteFor = bookId;
        noteDraft = notes;
      } else if (!noteFocused) noteDraft = notes;
    });
  });

  /** Saves to the book the note was typed on (noteFor), even if another book is open by now. */
  function saveNote(final = false) {
    clearTimeout(noteTimer);
    noteTimer = undefined;
    const current = library.get(noteFor);
    if (!current) return;
    const text = final ? noteDraft.trim() : noteDraft;
    if (final) noteDraft = text;
    if (text !== current.notes) library.update(noteFor, { notes: text });
  }

  onDestroy(() => {
    if (noteTimer) saveNote(true);
  });

  function typedNote() {
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => saveNote(), 1500);
  }

  async function saveName(e: Event) {
    e.preventDefault();
    const name = personName.trim();
    if (!book || !name) return;
    if (nameForm === 'lend') await library.update(book.id, { lent_to: name, lent_since: todayIso() });
    else await library.update(book.id, { borrowed_from: name, borrowed_since: todayIso(), returned_on: '' });
    closeNameForm();
  }

  function closeNameForm() {
    nameForm = '';
    personName = '';
  }

  async function gaveBack() {
    if (book) await library.update(book.id, { returned_on: todayIso(), lent_to: '', lent_since: '' });
  }

  async function returned() {
    if (book) await library.update(book.id, { lent_to: '', lent_since: '' });
  }

  async function remove() {
    if (!book) return;
    await library.remove(book.id);
    toast.show(t.deleted);
    go('/');
  }

  async function retry() {
    if (!book?.isbn13) return;
    looking = true;
    try {
      const out = await lookupBook(book.isbn13, { force: true });
      if (out.metadata) {
        const filled = fillBlanks($state.snapshot(book), out.metadata);
        await library.update(book.id, filled);
        toast.show(t.lookupUpdated);
      } else toast.show(out.errors.length ? t.lookupFailed : t.lookupNothingNew);
    } finally {
      looking = false;
    }
  }

  const rows = $derived(
    book
      ? ([
          ['publisher', book.publisher],
          ['year', book.year],
          ['pages', book.pages],
          ['language', book.language],
          ['location', book.location],
          ['category', book.category],
          ['tags', book.tags.join(', ')],
          ['copies', readonly && book.copies > 1 ? book.copies : ''],
          ['isbn13', book.isbn13 ? formatIsbn13(book.isbn13) : ''],
          ['isbn10', book.isbn10],
          ['barcode', book.barcode],
          ['date_added', book.date_added],
        ] as [string, unknown][]).filter(([, v]) => v !== '' && v !== null && v !== undefined)
      : [],
  );
</script>

<svelte:window onkeydown={(e) => full && e.key === 'Escape' && isMoveKey(e) && leaveFull(e)} />

<div class={pane ? 'pane' : 'page narrow'}>
  {#if pane}
    <div class="corner">
      {#if book}
        <a class="button" href="{hrefOf(book)}?full" aria-label={t.fullPage} title={t.fullPage}>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none" /></svg>
        </a>
      {/if}
      <a class="button" href={backHref} aria-label={t.close} title={t.close}>✕</a>
    </div>
  {/if}
  {#if !book}
    <p>{t.bookNotFound}</p>
    <a class="button" href={backHref}>{backLabel}</a>
  {:else}
    {#if !pane}<a class="backlink" href={backHref}>‹ {backLabel}</a>{/if}
    {#if full}
      <a class="button shrink" href={hrefOf(book)} onclick={leaveFull} aria-label={t.besideLibrary} title={t.besideLibrary}>
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M20 10h-6V4M14 10l7-7M4 14h6v6M10 14l-7 7" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none" /></svg>
      </a>
    {/if}

    <!-- Cover left, everything about the book beside it (also on phones). -->
    <div class="hero">
      <div class="coverbox"><Cover {book} size="lg" /></div>
      <div class="htext">
        <!-- Beside the covers it's a part of the Library page, whose heading is the h1. -->
        <svelte:element this={pane ? 'h2' : 'h1'} class="title" data-title tabindex={pane ? -1 : undefined} lang={book.title ? langAttr(book.language) : undefined}>{displayTitle(book, t.untitled)}</svelte:element>
        {#if book.title_en && book.title_en !== book.title}<p class="translated">{book.title_en}</p>{/if}
        {#if book.subtitle}<p class="subtitle">{book.subtitle}</p>{/if}
        {#if book.authors.length}<p class="muted byline">{book.authors.join(', ')}</p>{/if}
        <div class="row badges">
          {#if onWishlist(book)}<span class="chip warn">{t.wishlist}</span>{/if}
          {#if book.category}<span class="chip">{book.category}</span>{/if}
          {#if readonly && shownStatus(book)}<span class="chip">{t.readStatusNames[book.read_status]}{book.read_status === 'Read' && book.date_read ? ` · ${formatDay(book.date_read)}` : ''}</span>{/if}
          {#if book.lent_to}<span class="chip lent">{t.lentOut}</span>{/if}
          {#if !readonly && book.borrowed_from}<span class="chip lent">{book.returned_on ? t.returnedChip : t.borrowed}</span>{/if}
          {#if book.needs_details || !book.title}<span class="chip warn">{t.needsDetailsBadge}</span>{/if}
        </div>
        {#if preview}
          <!-- Not in your library: only add it, or shop for it. -->
          {#if !book.isbn13}<p class="notout">{previewOut ? t.seriesOut(previewOut) : t.notOutYet(book.language)}</p>{/if}
          <div class="row actions">
            <button class="primary" onclick={onwishlist}>{t.seriesAddWishlist}</button>
            <ShopMenu links={shopLinks(book)} />
            {#if previewLooking}<span class="muted small"><Dots text={t.lookingUp} /></span>{/if}
          </div>
        {:else if !readonly}
          <div class="row actions">
            {#if onWishlist(book)}<button class="primary" onclick={() => library.update(book.id, BOUGHT)}>{t.boughtIt}</button>{/if}
            <a class="button" class:primary={!onWishlist(book)} href="#/book/{book.id}/edit{full ? '?full' : ''}">{t.edit}</a>
            <ShopMenu links={shopLinks(book)} />
            {#if book.isbn13 && (book.needs_details || !book.title || !book.cover_url || !book.authors.length)}
              <button onclick={retry} disabled={looking} aria-busy={looking}>{#if looking}<Dots text={t.lookingUp} />{:else}{t.retryLookup}{/if}</button>
            {/if}
          </div>
        {/if}
      </div>
    </div>

    <div class="groups">
      {#if book.summary}
        <!-- A few lines in a box; tap it to read the whole summary in a pop-up. -->
        <section aria-labelledby="bv-summary">
          <h2 class="group-title" id="bv-summary">{t.fieldLabels.summary}</h2>
          <button class="sumcard" aria-haspopup="dialog" onclick={() => summaryBox?.showModal()}>
            <span class="sumtext">{book.summary}</span>
            <span class="summore" aria-hidden="true">{t.showMore}</span>
          </button>
        </section>
        <dialog
          class="sumdialog"
          bind:this={summaryBox}
          aria-labelledby="bv-summary-title"
          onclick={(e) => e.target === summaryBox && summaryBox.close()}
        >
          <div class="sumhead">
            <h2 id="bv-summary-title">{t.fieldLabels.summary}</h2>
            <button class="sumclose" aria-label={t.close} onclick={() => summaryBox?.close()}>✕</button>
          </div>
          <p class="sumfull">{book.summary}</p>
          {#if isForeign(book.summary, book.language)}
            <div class="sumfoot">
              <a class="button" href={translateLink(book.summary)} target="_blank" rel="noopener noreferrer">{t.translate}</a>
            </div>
          {/if}
        </dialog>
      {:else if findingSummary}
        <section aria-labelledby="bv-summary">
          <h2 class="group-title" id="bv-summary">{t.fieldLabels.summary}</h2>
          <p class="sumcard muted" role="status"><Dots text={t.gettingSummary} /></p>
        </section>
      {/if}
      {#if own && onWishlist(book)}
        {@const current = parseWishGroup(book.wish_group)}
        <section aria-labelledby="bv-wishgroup">
          <h2 class="group-title" id="bv-wishgroup">{t.fieldLabels.wish_group}</h2>
          <div class="seg" role="group" aria-labelledby="bv-wishgroup">
            {#each WISH_GROUPS as g (g)}
              <span class="segitem" class:active={current === g}>
                <!-- Tapping the chosen one again takes it back to Not sorted. -->
                <button aria-pressed={current === g} onclick={() => library.update(book.id, { wish_group: current === g ? '' : g })}>
                  <span class="label">{t.wishGroupNames[g]}</span>
                </button>
              </span>
            {/each}
          </div>
        </section>
      {/if}
      {#if hasStatus}
        <section aria-labelledby="bv-status">
          <h2 class="group-title" id="bv-status">{t.fieldLabels.read_status}</h2>
          <div class="seg" role="group" aria-labelledby="bv-status">
            {#each STATUS_ORDER as s (s)}
              {@const on = book.read_status === s}
              <span class="segitem" class:active={on}>
                <button
                  aria-pressed={on}
                  class:dated={on && s === 'Read' && !!book.date_read}
                  onclick={() => setStatus(s)}
                >
                  <span class="label">{t.readStatusNames[s]}{#if on && s === 'Read' && book.date_read}{' '}<span class="when">{formatDayShort(book.date_read)}</span>{/if}</span>
                </button>
                {#if on && s === 'Read'}
                  <!-- The date picker sits in the pill: a calendar icon with the real (invisible) date field on top of it. -->
                  <span class="cal pill">
                    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z" /></svg>
                    <input
                      type="date"
                      aria-label={t.fieldLabels.date_read}
                      value={book.date_read}
                      max={todayIso()}
                      onclick={(e) => {
                        try {
                          e.currentTarget.showPicker();
                        } catch {
                          /* the browser opens it itself */
                        }
                      }}
                      onchange={(e) => library.update(book.id, { date_read: e.currentTarget.value })}
                    />
                  </span>
                {/if}
              </span>
            {/each}
          </div>
        </section>
      {/if}

      {#if own}
        <section aria-labelledby="bv-notes">
          <h2 class="group-title"><label id="bv-notes" for="bv-note">{t.fieldLabels.notes}</label></h2>
          <textarea
            id="bv-note"
            class="note"
            bind:value={noteDraft}
            oninput={typedNote}
            onfocus={() => (noteFocused = true)}
            onblur={() => {
              noteFocused = false;
              saveNote(true);
            }}
          ></textarea>
        </section>
      {:else if book.notes}
        <section aria-labelledby="bv-notes">
          <h2 class="group-title" id="bv-notes">{t.fieldLabels.notes}</h2>
          <div class="list notes">{book.notes}</div>
        </section>
      {/if}

      {#if own}
        <section aria-labelledby="bv-lending">
          <h2 class="group-title" id="bv-lending">{t.lending}</h2>
          <ul class="list">
            {#if borrowedNow(book)}
              <li class="list-row">
                <span class="grow">
                  {t.borrowedFromName(book.borrowed_from)}
                  {#if book.borrowed_since}<span class="sub">{t.lentSinceDate(formatDay(book.borrowed_since))}</span>{/if}
                </span>
                <span class="end"><button class="small" onclick={gaveBack}>{t.gaveBack}</button></span>
              </li>
            {:else if book.lent_to}
              <li class="list-row">
                <span class="grow">
                  {t.lentToName(book.lent_to || '?')}
                  {#if book.lent_since}<span class="sub">{t.lentSinceDate(formatDay(book.lent_since))}</span>{/if}
                </span>
                <span class="end"><button class="small" onclick={returned}>{t.markReturned}</button></span>
              </li>
            {:else if nameForm}
              <li>
                <form class="inrow" onsubmit={saveName}>
                  <label for="person-name">{nameForm === 'lend' ? t.lendTo : t.borrowFrom}</label>
                  <div class="row nowrap">
                    <input id="person-name" bind:value={personName} autocomplete="off" />
                    <button type="submit" class="primary" disabled={!personName.trim()}>{nameForm === 'lend' ? t.lend : t.save}</button>
                    <button type="button" class="ghost" onclick={closeNameForm}>{t.cancel}</button>
                  </div>
                  <NamePicker bind:value={personName} />
                </form>
              </li>
            {:else}
              {#if book.returned_on && book.borrowed_from}
                <li class="list-row">
                  <span class="grow">{t.gaveBackTo(book.borrowed_from)}<span class="sub">{t.onDate(formatDay(book.returned_on))}</span></span>
                </li>
              {/if}
              <!-- Your own books can be lent; anything else (wishlist, given back) can be borrowed. -->
              {#if book.wishlist || book.returned_on}
                <li><button class="list-row" onclick={() => (nameForm = 'borrow')}><span class="grow">{t.borrowedIt}</span></button></li>
              {:else}
                <li><button class="list-row" onclick={() => (nameForm = 'lend')}><span class="grow">{t.lendBook}</span></button></li>
              {/if}
            {/if}
          </ul>
        </section>
      {/if}

      <!-- Details, Series overview and Editions: folded rows under one heading; hidden when none has anything. -->
      <section class="more" aria-labelledby="bv-more">
      <h2 class="group-title" id="bv-more">{t.moreAboutBook}</h2>
      {#if rows.length || own}
        <ul class="list">
          <li>
            <button class="list-row" aria-expanded={detailsOpen} onclick={() => (detailsOpen = !detailsOpen)}>
              <span class="grow">{t.details}</span>
              <span class="end"><span class="chev" class:down={detailsOpen}></span></span>
            </button>
          </li>
          {#if detailsOpen}
            {#each rows as [k, v]}
              <li class="list-row kv">
                <span class="k">{t.fieldLabels[k]}</span>
                <!-- Flags are decoration: screen readers just say the place. -->
                <span class="v">{#if k === 'location' && locationFlag(String(v))}<span aria-hidden="true">{locationFlag(String(v))}</span>{' '}{/if}{v}</span>
              </li>
            {/each}
            {#if own}
              <li class="list-row kv">
                <span class="k" id="bv-copies">{t.fieldLabels.copies}</span>
                <span class="v stepper" role="group" aria-labelledby="bv-copies">
                  <button class="small" aria-label={t.oneCopyLess} disabled={book.copies <= 1} onclick={() => library.update(book.id, { copies: book.copies - 1 })}>−</button>
                  <span class="n" aria-live="polite">{book.copies}</span>
                  <button class="small" aria-label={t.oneCopyMore} onclick={() => library.addCopy(book.id)}>+</button>
                </span>
              </li>
            {/if}
          {/if}
        </ul>
      {/if}

      <ul class="list folds">
        {#if settled}
        <SeriesShelf
          {book}
          books={readonly ? friendBooks : library.books}
          {readonly}
          {bookHref}
        />
        {#if own && !isMusic(book)}<EditionsShelf {book} books={library.books} {bookHref} />{/if}
        {/if}
      </ul>
      </section>

      {#if own}
        <ul class="list">
          <li><ConfirmButton block class="list-row danger" label={t.deleteBook} confirmLabel={t.confirmDelete} onconfirm={remove} /></li>
        </ul>
      {/if}
    </div>
  {/if}
</div>

<style>
  .notout {
    margin: 0;
    font-size: 0.9rem;
    color: var(--warn-ink);
  }
  .narrow {
    max-width: 760px;
  }
  .backlink {
    display: inline-block;
    margin-bottom: var(--s3);
    text-decoration: none;
    font-weight: 600;
  }
  /* Summary: a box like Details showing the first lines; the whole text opens in a pop-up. */
  .sumcard {
    display: block;
    width: 100%;
    min-height: 0;
    padding: var(--s3) var(--s4);
    text-align: left;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    color: var(--text);
    font-weight: 400;
    line-height: 1.5;
  }
  .sumtext {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .summore {
    display: block;
    margin-top: var(--s1);
    color: var(--primary);
    font-weight: 600;
    font-size: 0.92rem;
  }
  .sumdialog {
    width: min(560px, calc(100vw - 2 * var(--s4)));
    max-height: min(80vh, 640px);
    padding: 0;
    background: var(--surface);
    color: var(--text);
    border: 1px solid var(--border);
    border-radius: 16px;
    overflow: hidden;
  }
  .sumdialog[open] {
    display: flex;
    flex-direction: column;
  }
  .sumdialog::backdrop {
    background: rgb(0 0 0 / 0.55);
  }
  .sumhead {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--s2);
    padding: var(--s2) var(--s2) var(--s2) var(--s4);
    border-bottom: 1px solid var(--border);
  }
  .sumhead h2 {
    margin: 0;
    font-size: 1rem;
  }
  .sumclose {
    width: 44px;
    min-width: 44px;
    height: 44px;
    padding: 0;
    border: 0;
    background: transparent;
    font-size: 1.1rem;
  }
  .sumfoot {
    display: flex;
    justify-content: flex-end;
    padding: var(--s3) var(--s4);
    border-top: 1px solid var(--border);
  }
  p.sumcard {
    margin: 0;
  }
  .sumfull {
    margin: 0;
    padding: var(--s4);
    overflow-y: auto;
    white-space: pre-line;
    line-height: 1.55;
  }
  .hero {
    display: flex;
    gap: var(--s4);
    align-items: flex-start;
    margin-bottom: var(--s5);
  }
  .coverbox {
    width: clamp(104px, 30vw, 180px);
    flex-shrink: 0;
  }
  .coverbox :global(.cover) {
    width: 100%;
  }
  .htext {
    min-width: 0;
    flex: 1;
  }
  .title {
    overflow-wrap: anywhere;
    font-size: clamp(1.25rem, 4.5vw, 1.6rem);
    margin-bottom: var(--s1);
  }
  /* The panel beside the covers: a narrow column with its buttons always in the corner. */
  .pane .title {
    margin-top: 0;
    padding-right: 5rem;
    font-size: 1.3rem;
  }
  .pane .title:focus {
    outline: none;
  }
  .pane .coverbox {
    width: 160px;
  }
  /* Two and two: three on a line would leave the fourth alone. */
  .pane .seg {
    grid-template-columns: 1fr 1fr;
  }
  .corner {
    position: sticky;
    top: 0;
    z-index: 2;
    display: flex;
    gap: var(--s1);
    width: fit-content;
    margin: 0 0 -36px auto;
  }
  .corner .button,
  .shrink {
    width: 36px;
    min-height: 36px;
    padding: 0;
  }
  .shrink {
    float: right;
    margin-top: -6px;
  }
  .htext p {
    margin: 0 0 var(--s1);
  }
  .subtitle {
    font-size: 1.05rem;
  }
  .translated {
    color: var(--muted);
  }
  .byline {
    margin-bottom: var(--s2);
  }
  .badges {
    margin: var(--s2) 0 var(--s3);
    gap: var(--s1);
  }
  .actions {
    gap: var(--s2);
  }
  .kv {
    align-items: baseline;
    min-height: 44px;
  }
  .kv .k {
    color: var(--muted);
    flex-shrink: 0;
    min-width: 7rem;
  }
  .kv .v {
    margin-left: auto;
    text-align: right;
    overflow-wrap: anywhere;
    min-width: 0;
  }
  .stepper {
    display: inline-flex;
    align-items: center;
    gap: var(--s2);
  }
  .stepper button {
    width: 36px;
    padding: 0;
    font-size: 1.1rem;
  }
  .stepper .n {
    min-width: 1.5rem;
    text-align: center;
    font-weight: 600;
  }
  .inrow {
    padding: var(--s3) var(--s4);
  }
  .nowrap {
    flex-wrap: nowrap;
  }
  .nowrap input {
    flex: 1;
    min-width: 0;
  }
  .seg {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
    gap: 3px;
    padding: 3px;
    background: var(--surface-2);
    border-radius: 14px;
  }
  .segitem {
    display: flex;
    align-items: center;
    border-radius: 11px;
  }
  .segitem.active {
    background: var(--surface);
    box-shadow: var(--shadow);
  }
  .segitem button {
    flex: 1;
    border: 0;
    background: transparent;
    min-height: 40px;
    padding: 0.25rem 0.75rem;
    font-size: 0.95rem;
    border-radius: 11px;
  }
  .segitem.active button {
    font-weight: 600;
  }
  /* "Read · 1 Dec" stays on one line: "Read" keeps the size of the other choices; only the date gets smaller in a narrow pill. */
  .segitem button {
    container-type: inline-size;
    min-width: 0;
  }
  .label {
    white-space: nowrap;
  }
  .when {
    margin-left: 0.2em;
    font-size: min(0.85rem, 11cqi);
    font-weight: 400;
    color: var(--muted);
  }
  .cal {
    position: relative;
    display: grid;
    place-items: center;
    width: 34px;
    height: 40px;
    flex-shrink: 0;
    color: var(--muted);
    border-radius: 11px;
  }
  .cal input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    min-height: 0;
    padding: 0;
    border: 0;
    opacity: 0;
    cursor: pointer;
  }
  .cal:has(input:focus-visible) {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }
  /* Details heading with its Show/Hide pill; the heading keeps its card inset. */
  .folds:not(:has(> li)),
  .more:not(:has(li)) {
    display: none;
  }
  .more > .list + .list {
    margin-top: var(--s3);
  }
  .group-title label {
    font: inherit;
    color: inherit;
  }
  .note {
    width: 100%;
    min-height: 5.5rem;
    field-sizing: content;
    resize: vertical;
  }
  .notes {
    padding: var(--s3) var(--s4);
    white-space: pre-wrap;
  }
</style>
