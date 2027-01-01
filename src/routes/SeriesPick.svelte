<!-- A series picked in the title search: tick the volumes to add. -->
<script lang="ts">
  import { langAttr } from '../lib/languages';
  import Dots from '../components/Dots.svelte';
  import Cover from '../components/Cover.svelte';
  import { titleSearch } from '../lib/scan/titleSearch.svelte';
  import { scanSession } from '../lib/scan/session.svelte';
  import { library } from '../lib/store/library.svelte';
  import { loadSeriesVolumes, type PickVolume, type SeriesVolumes } from '../lib/lookup/seriesVolumes';
  import { STATUS_LABEL } from '../lib/lookup/seriesInfo';
  import { groupSeries, seriesKey } from '../lib/series';
  import { kindsOf, learnKinds } from '../lib/lookup/bookKind.svelte';
  import { back } from '../lib/router.svelte';
  import { toast } from '../lib/toast.svelte';
  import { t } from '../lib/strings';
  import { emptyBook, type Book } from '../lib/types';

  const s = titleSearch.series;
  let data = $state<SeriesVolumes | null>(null);
  let ticked = $state<number[]>([]);
  let busy = $state(false);

  $effect(() => {
    if (!s) return;
    let cancelled = false;
    loadSeriesVolumes(s)
      .catch((): SeriesVolumes => ({ volumes: [], candidate: null }))
      .then((d) => !cancelled && (data = d));
    return () => (cancelled = true);
  });

  const mySeries = $derived(groupSeries(library.books));
  const yours = $derived([...(mySeries.get(seriesKey(s?.name ?? ''))?.volumes.values() ?? [])].flat());
  const kindOf = $derived(kindsOf(yours));
  $effect(() => {
    if (s?.edition && yours.length) void learnKinds(yours);
  });

  /** Your copy of this volume, in any language: of the manga or the light novel, when the row is one of them. */
  function mine(v: PickVolume): Book[] {
    if (s?.olKey) return library.books.filter((b) => (v.isbn13 && b.isbn13 === v.isbn13) || seriesKey(b.title) === seriesKey(v.title));
    return (mySeries.get(seriesKey(s?.name ?? ''))?.volumes.get(v.n) ?? []).filter((b) => (v.isbn13 && b.isbn13 === v.isbn13) || !s?.edition || (kindOf(b) === 'novel') === (s.edition === 'novel'));
  }

  const rows = $derived(
    (data?.volumes ?? []).map((v) => {
      const list = mine(v);
      return { v, owned: list.find((b) => !b.wishlist), wished: list.find((b) => b.wishlist) };
    }),
  );
  const missing = $derived(rows.filter((r) => !r.owned && !r.wished).map((r) => r.v.n));
  const picked = $derived(ticked.filter((n) => missing.includes(n)));

  function toggle(n: number, on: boolean) {
    ticked = on ? [...ticked, n] : ticked.filter((x) => x !== n);
  }

  function asBook(v: PickVolume): Book {
    return { ...emptyBook(), id: `vol-${v.n}`, title: v.title, authors: s?.authors ?? [], cover_url: v.cover, isbn13: v.isbn13 };
  }

  async function addPicked() {
    if (!s || !data) return;
    busy = true;
    const wishlist = scanSession.wishlistMode;
    const ids: string[] = [];
    try {
      for (const v of data.volumes.filter((x) => picked.includes(x.n))) {
        // The category keeps a light novel apart from the manga of the same name once it's in the library.
        const b = await library.add({ ...asBook(v), id: '', category: s.edition ? { novel: 'Novel', manga: 'Manga', comic: 'Comic' }[s.edition] : '', language: s.language, wishlist, needs_details: false });
        ids.push(b.id);
      }
      ticked = [];
      toast.show(wishlist ? t.addedToWishlist(ids.length) : t.addedN(ids.length), 6000, {
        label: t.undo,
        run: async () => {
          for (const id of ids) await library.remove(id);
        },
      });
    } finally {
      busy = false;
    }
    await library.fillDetails(ids);
  }
</script>

<div class="page narrow">
  <button class="ghost small backlink" onclick={() => back('/add')}>‹ {t.backToResults}</button>

  {#if !s}
    <p class="muted">{t.seriesGone}</p>
  {:else}
    <header class="head">
      <h1 lang={langAttr(s.language)}>{s.name}</h1>
      <p class="muted">{[s.authors[0], s.language, s.edition && t.editionKinds[s.edition]].filter(Boolean).join(' · ')}</p>
      {#if data?.candidate}
        <span class="chip" class:done={data.candidate.status === 'FINISHED'}>{STATUS_LABEL[data.candidate.status] ?? data.candidate.status}</span>
      {/if}
    </header>

    {#if !data}
      <p class="muted" role="status"><Dots text={t.lookingUp} /></p>
    {:else if !rows.length}
      <p class="muted">{t.noTitleResults}</p>
    {:else}
      <section aria-labelledby="vols-title">
        <div class="grouphead">
          <h2 class="group-title" id="vols-title">{t.volumes}</h2>
          {#if missing.length > 1}
            <button class="ghost small" onclick={() => (ticked = picked.length === missing.length ? [] : [...missing])}>
              {picked.length === missing.length ? t.selectNone : t.selectAllMissing}
            </button>
          {/if}
        </div>
        <ul class="list">
          {#each rows as { v, owned, wished } (v.n)}
            {@const have = owned ?? wished}
            <li>
              <label class="list-row" class:have>
                <input type="checkbox" disabled={!!have} checked={!!have || picked.includes(v.n)} onchange={(e) => toggle(v.n, e.currentTarget.checked)} />
                <Cover book={have ?? asBook(v)} size="sm" />
                <span class="grow">
                  <span class="title">{s.olKey ? t.seriesBook(v.n) : t.seriesVol(v.n)}</span>
                  {#if s.olKey}<span class="sub" lang={langAttr(s.language)}>{v.title}</span>{/if}
                  {#if v.upcoming && !have}<span class="sub">{t.seriesOut(v.upcoming)}</span>{/if}
                </span>
                {#if have}
                  <span class="end"><span class="chip" class:warn={!owned}>{owned ? t.inYourCollection : t.onYourWishlist}</span></span>
                {/if}
              </label>
            </li>
          {/each}
        </ul>
      </section>

      {#if missing.length}
      <div class="addbar">
        <button class="primary" disabled={busy || !picked.length} onclick={addPicked}>
          {scanSession.wishlistMode ? t.addNToWishlist(picked.length) : t.addN(picked.length)}
        </button>
      </div>
      {/if}
    {/if}
  {/if}
</div>

<style>
  .narrow {
    max-width: 640px;
  }
  .backlink {
    margin-bottom: var(--s3);
    padding-left: 0;
    font-weight: 600;
    color: var(--primary);
  }
  .head {
    margin-bottom: var(--s5);
  }
  .head h1 {
    margin: 0;
    overflow-wrap: anywhere;
  }
  .head p {
    margin: var(--s1) 0 var(--s2);
  }
  .chip.done {
    background: var(--ok-soft);
    color: var(--ok);
  }
  .grouphead {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--s2);
    margin-bottom: var(--s2);
  }
  .grouphead h2 {
    margin: 0;
  }
  label.list-row {
    cursor: pointer;
    margin: 0;
    font-size: 1rem;
  }
  label.list-row.have {
    cursor: default;
  }
  label.list-row:hover:not(.have) {
    background: var(--surface-2);
  }
  label.list-row input {
    flex-shrink: 0;
    margin: 0;
  }
  .title {
    font-weight: 600;
  }
  .sub {
    overflow-wrap: anywhere;
  }
  /* The add button stays in reach while scrolling a long series. */
  .addbar {
    position: sticky;
    /* Above the tab bar on phones. */
    bottom: calc(var(--nav-h) + var(--safe-bottom) + var(--s3));
    margin-top: var(--s4);
    display: flex;
  }
  @media (min-width: 800px) {
    .addbar {
      bottom: var(--s3);
    }
  }
  .addbar button {
    flex: 1;
    box-shadow: 0 4px 16px rgb(0 0 0 / 0.15);
  }
</style>
