<script lang="ts">
  import { langAttr } from '../lib/languages';
  import Dots from '../components/Dots.svelte';
  import Cover from '../components/Cover.svelte';
  import SeriesShelf from '../components/SeriesShelf.svelte';
  import ConfirmButton from '../components/ConfirmButton.svelte';
  import ShopMenu from '../components/ShopMenu.svelte';
  import { shopLinks } from '../lib/shops';
  import { library } from '../lib/store/library.svelte';
  import { lookupBook, fillBlanks } from '../lib/lookup/service';
  import { t } from '../lib/strings';
  import { go } from '../lib/router.svelte';
  import { toast } from '../lib/toast.svelte';
  import { displayTitle } from '../lib/search';
  import { formatIsbn13 } from '../lib/isbn';
  import { todayIso, type Book } from '../lib/types';
  import { locationFlag } from '../lib/countries';
  import { formatDay, shownStatus } from '../lib/readStatus';

  // Own books are read from the library by id; a friend's book is passed in and shown read-only.
  let {
    id = '',
    friendBook,
    friendBooks = [],
    friendCode = '',
    backHref = '#/',
    backLabel = t.navLibrary,
  }: { id?: string; friendBook?: Book; friendBooks?: Book[]; friendCode?: string; backHref?: string; backLabel?: string } = $props();
  const readonly = $derived(Boolean(friendBook));
  const book = $derived(friendBook ?? library.get(id));
  let lending = $state(false);
  let lendName = $state('');
  let looking = $state(false);

  async function lend(e: Event) {
    e.preventDefault();
    if (!book || !lendName.trim()) return;
    await library.update(book.id, { lent_to: lendName.trim(), lent_since: todayIso() });
    lending = false;
    lendName = '';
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

<div class="page narrow">
  {#if !book}
    <p>{t.bookNotFound}</p>
    <a class="button" href={backHref}>{backLabel}</a>
  {:else}
    <a class="backlink" href={backHref}>‹ {backLabel}</a>

    <!-- Cover left, everything about the book beside it (also on phones). -->
    <div class="hero">
      <div class="coverbox"><Cover {book} size="lg" /></div>
      <div class="htext">
        <h1 lang={book.title ? langAttr(book.language) : undefined}>{displayTitle(book, t.untitled)}</h1>
        {#if book.title_en && book.title_en !== book.title}<p class="translated">{book.title_en}</p>{/if}
        {#if book.subtitle}<p class="subtitle">{book.subtitle}</p>{/if}
        {#if book.authors.length}<p class="muted byline">{book.authors.join(', ')}</p>{/if}
        <div class="row badges">
          {#if book.wishlist}<span class="chip warn">{t.wishlist}</span>{/if}
          {#if book.category}<span class="chip">{book.category}</span>{/if}
          {#if shownStatus(book)}<span class="chip">{t.readStatusNames[book.read_status]}{book.read_status === 'Read' && book.date_read ? ` · ${formatDay(book.date_read)}` : ''}</span>{/if}
          {#if book.lent_to}<span class="chip lent">{t.lentOut}</span>{/if}
          {#if book.needs_details || !book.title}<span class="chip warn">{t.needsDetailsBadge}</span>{/if}
        </div>
        {#if !readonly}
          <div class="row actions">
            {#if book.wishlist}<button class="primary" onclick={() => library.update(book.id, { wishlist: false })}>{t.boughtIt}</button>{/if}
            <a class="button" class:primary={!book.wishlist} href="#/book/{book.id}/edit">{t.edit}</a>
            <ShopMenu links={shopLinks(book)} />
            {#if book.isbn13 && (book.needs_details || !book.title || !book.cover_url || !book.authors.length)}
              <button onclick={retry} disabled={looking} aria-busy={looking}>{#if looking}<Dots text={t.lookingUp} />{:else}{t.retryLookup}{/if}</button>
            {/if}
          </div>
        {/if}
      </div>
    </div>

    <div class="groups">
      {#if !readonly && !book.wishlist}
        <section aria-labelledby="bv-lending">
          <h2 class="group-title" id="bv-lending">{t.lending}</h2>
          <ul class="list">
            {#if book.lent_to}
              <li class="list-row">
                <span class="grow">
                  {t.lentToName(book.lent_to || '?')}
                  {#if book.lent_since}<span class="sub">{t.lentSinceDate(book.lent_since)}</span>{/if}
                </span>
                <span class="end"><button class="small" onclick={returned}>{t.markReturned}</button></span>
              </li>
            {:else if lending}
              <li>
                <form class="inrow" onsubmit={lend}>
                  <label for="lend-name">{t.lendTo}</label>
                  <div class="row nowrap">
                    <input id="lend-name" bind:value={lendName} autocomplete="off" />
                    <button type="submit" class="primary" disabled={!lendName.trim()}>{t.lend}</button>
                    <button type="button" class="ghost" onclick={() => (lending = false)}>{t.cancel}</button>
                  </div>
                </form>
              </li>
            {:else}
              <li><button class="list-row" onclick={() => (lending = true)}><span class="grow">{t.lendBook}</span></button></li>
            {/if}
          </ul>
        </section>
      {/if}

      {#if rows.length || !readonly}
        <section aria-labelledby="bv-details">
          <h2 class="group-title" id="bv-details">{t.details}</h2>
          <ul class="list">
            {#each rows as [k, v]}
              <li class="list-row kv">
                <span class="k">{t.fieldLabels[k]}</span>
                <!-- Flags are decoration: screen readers just say the place. -->
                <span class="v">{#if k === 'location' && locationFlag(String(v))}<span aria-hidden="true">{locationFlag(String(v))}</span>{' '}{/if}{v}</span>
              </li>
            {/each}
            {#if !readonly}
              <li class="list-row kv">
                <span class="k" id="bv-copies">{t.fieldLabels.copies}</span>
                <span class="v stepper" role="group" aria-labelledby="bv-copies">
                  <button class="small" aria-label={t.oneCopyLess} disabled={book.copies <= 1} onclick={() => library.update(book.id, { copies: book.copies - 1 })}>−</button>
                  <span class="n" aria-live="polite">{book.copies}</span>
                  <button class="small" aria-label={t.oneCopyMore} onclick={() => library.addCopy(book.id)}>+</button>
                </span>
              </li>
            {/if}
          </ul>
        </section>
      {/if}

      {#if book.notes}
        <section aria-labelledby="bv-notes">
          <h2 class="group-title" id="bv-notes">{t.fieldLabels.notes}</h2>
          <div class="list notes">{book.notes}</div>
        </section>
      {/if}

      <SeriesShelf
        {book}
        books={readonly ? friendBooks : library.books}
        {readonly}
        bookHref={(b) => (readonly ? `#/friends/${friendCode}/book/${b.id}` : `#/book/${b.id}`)}
      />

      {#if !readonly}
        <ul class="list">
          <li><ConfirmButton block class="list-row danger" label={t.deleteBook} confirmLabel={t.confirmDelete} onconfirm={remove} /></li>
        </ul>
      {/if}
    </div>
  {/if}
</div>

<style>
  .narrow {
    max-width: 760px;
  }
  .backlink {
    display: inline-block;
    margin-bottom: var(--s3);
    text-decoration: none;
    font-weight: 600;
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
  h1 {
    overflow-wrap: anywhere;
    font-size: clamp(1.25rem, 4.5vw, 1.6rem);
    margin-bottom: var(--s1);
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
  .notes {
    padding: var(--s3) var(--s4);
    white-space: pre-wrap;
  }
</style>
