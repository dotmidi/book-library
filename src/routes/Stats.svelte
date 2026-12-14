<script lang="ts">
  import { library } from '../lib/store/library.svelte';
  import { t } from '../lib/strings';
  import { locationFlag } from '../lib/countries';
  import { ITEM_KINDS, countKinds } from '../lib/categories';
  import { READ_STATUSES, readable } from '../lib/readStatus';

  type Bar = { label: string; value: number; flag?: string };

  function countBy(values: string[]): Bar[] {
    const m = new Map<string, { label: string; value: number }>();
    for (const raw of values) {
      const label = raw.trim() || t.unknown;
      const key = label.toLowerCase();
      const e = m.get(key) ?? { label, value: 0 };
      e.value++;
      m.set(key, e);
    }
    return [...m.values()].sort((a, b) => b.value - a.value);
  }

  // Wishlist items aren't owned yet, and borrowed books aren't yours, so they don't count.
  const books = $derived(library.books.filter((b) => !b.wishlist && !b.borrowed_from));
  // Borrowed books still count for reading, given back or not.
  const borrowedAll = $derived(library.books.filter((b) => b.borrowed_from));
  const borrowedNow = $derived(borrowedAll.filter((b) => !b.returned_on).length);
  // One figure per kind present (Books, CDs…); always at least Books.
  const kinds = $derived.by(() => {
    const c = countKinds(books);
    const present = ITEM_KINDS.filter((k) => c[k]);
    return (present.length ? present : (['book'] as const)).map((k) => ({ label: t.kindNames[k], value: c[k] }));
  });
  const copies = $derived(books.reduce((n, b) => n + (b.copies || 1), 0));
  const lent = $derived(books.filter((b) => b.lent_to).length);
  // Reading status only applies to things you read (not CDs or records).
  const readables = $derived([...books, ...borrowedAll].filter(readable));
  const readCount = $derived(readables.filter((b) => b.read_status === 'Read').length);
  const figures = $derived([
    ...kinds,
    { label: t.totalCopies, value: copies },
    { label: t.lentOut, value: lent },
    ...(borrowedNow ? [{ label: t.borrowed, value: borrowedNow }] : []),
    ...(readables.length ? [{ label: t.readTotal, value: readCount }] : []),
  ]);
  const byLanguage = $derived(countBy(books.map((b) => b.language)));
  const byLocation = $derived(countBy(books.map((b) => b.location)).map((x) => ({ ...x, flag: locationFlag(x.label) })));
  const byCategory = $derived(countBy(books.map((b) => b.category)));
  // Fixed order, empty statuses left out; shown once any status is set.
  const byReadStatus = $derived(
    readables.some((b) => b.read_status)
      ? ([...READ_STATUSES, ''] as const)
          .map((st) => ({ label: st ? t.readStatusNames[st] : t.unknown, value: readables.filter((b) => b.read_status === st).length }))
          .filter((x) => x.value > 0)
      : [],
  );

  type Month = { key: string; short: string; long: string; year: string; value: number };

  /** The last 12 months, starting at the first month something was added (at least 6 shown). */
  const perMonth = $derived.by((): Month[] => {
    const now = new Date();
    const counts = new Map<string, number>();
    for (const b of books) {
      const m = /^(\d{4})-(\d{2})/.exec(b.date_added);
      if (m) counts.set(`${m[1]}-${m[2]}`, (counts.get(`${m[1]}-${m[2]}`) ?? 0) + 1);
    }
    const months: Month[] = [];
    for (let i = 11; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      months.push({
        key,
        short: d.toLocaleDateString(undefined, { month: 'short' }).replace(/\.$/, '').slice(0, 3),
        long: d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
        year: String(d.getFullYear()),
        value: counts.get(key) ?? 0,
      });
    }
    const first = months.findIndex((m) => m.value > 0);
    return months.slice(Math.min(first < 0 ? 6 : first, 6));
  });
  const monthMax = $derived(Math.max(1, ...perMonth.map((m) => m.value)));
</script>

{#snippet bars(title: string, id: string, items: Bar[])}
  <section aria-labelledby={id}>
    <h2 class="group-title" id={id}>{title}</h2>
    {#if items.length === 0}
      <div class="card-plain muted">—</div>
    {:else}
      {@const max = Math.max(...items.map((i) => i.value))}
      <ul class="card-plain bars">
        {#each items.slice(0, 12) as item (item.label)}
          <li>
            <span class="label">{#if item.flag}<span aria-hidden="true">{item.flag}</span>{' '}{/if}{item.label}</span>
            <span class="track"><span class="fill" style="width: {(item.value / max) * 100}%"></span></span>
            <span class="value">{item.value}</span>
          </li>
        {/each}
      </ul>
    {/if}
  </section>
{/snippet}

<div class="page narrow">
  <h1>{t.statsTitle}</h1>

  <div class="groups">
    <!-- The headline numbers: one card, split by hairlines. -->
    <dl class="card-plain figures" style="--cols: {figures.length > 5 ? Math.ceil(figures.length / 2) : figures.length}">
      {#each figures as f (f.label)}
        <div class="figure">
          <dt>{f.label}</dt>
          <dd>{f.value.toLocaleString()}</dd>
        </div>
      {/each}
    </dl>

    <section aria-labelledby="stats-months">
      <h2 class="group-title" id="stats-months">{t.perMonth}</h2>
      <div class="card-plain">
        <ol class="months" style="--n: {perMonth.length}">
          {#each perMonth as m, i (m.key)}
            <li>
              <span class="visually-hidden">{t.addedIn(m.long, m.value)}</span>
              <span class="col" aria-hidden="true">
                <span class="cap">{m.value || ''}</span>
                <span class="bar" style="height: {(m.value / monthMax) * 100}%"></span>
              </span>
              <span class="mlabel" aria-hidden="true">
                {m.short}
                {#if i === 0 || m.key.endsWith('-01')}<span class="year">{m.year}</span>{/if}
              </span>
            </li>
          {/each}
        </ol>
      </div>
    </section>

    {@render bars(t.byLanguage, 'stats-lang', byLanguage)}
    {@render bars(t.byLocation, 'stats-loc', byLocation)}
    {@render bars(t.byCategory, 'stats-cat', byCategory)}
    {#if byReadStatus.length}{@render bars(t.byReadStatus, 'stats-status', byReadStatus)}{/if}
  </div>
</div>

<style>
  .narrow {
    max-width: 640px;
  }
  h1 {
    margin-bottom: var(--s5);
  }
  /* A plain card, like the grouped lists. */
  .card-plain {
    margin: 0;
    padding: var(--s4);
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }

  /* Headline numbers in the text colour; colour is for the bars. */
  .figures {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    padding: 0;
    overflow: hidden;
  }
  /* Two across on phones, an odd last figure takes the full row. */
  .figure:last-child:nth-child(odd) {
    grid-column: span 2;
  }
  @media (min-width: 560px) {
    .figures {
      /* Up to five in one row, more in two even rows. */
      grid-template-columns: repeat(var(--cols), 1fr);
    }
    .figure:last-child:nth-child(odd) {
      grid-column: auto;
    }
  }
  .figure {
    display: flex;
    flex-direction: column-reverse;
    gap: 2px;
    padding: var(--s4);
    /* Hairlines between figures (the outer edge is the card's). */
    box-shadow:
      -1px 0 0 var(--border),
      0 -1px 0 var(--border);
  }
  .figure dt {
    font-size: 0.85rem;
    color: var(--muted);
  }
  .figure dd {
    margin: 0;
    font-size: 1.75rem;
    font-weight: 600;
    line-height: 1.1;
  }

  /* Added per month: columns from one baseline, value on the cap. */
  .months {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(var(--n), 1fr);
    gap: 2px;
  }
  .months li {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .col {
    position: relative;
    height: 150px;
    border-bottom: 1px solid var(--border);
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    align-items: center;
    gap: 4px;
  }
  .bar {
    width: min(24px, 70%);
    min-height: 0;
    background: var(--primary);
    border-radius: 4px 4px 0 0;
  }
  .cap {
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--text);
  }
  .mlabel {
    margin-top: 6px;
    font-size: 0.75rem;
    color: var(--muted);
    text-align: center;
    display: flex;
    flex-direction: column;
    line-height: 1.25;
  }
  .year {
    font-size: 0.7rem;
  }

  /* Ranked bars: label, bar from the left, value at the end. */
  .bars {
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: var(--s3);
  }
  .bars li {
    display: grid;
    grid-template-columns: minmax(5rem, 38%) 1fr auto;
    align-items: center;
    gap: var(--s3);
  }
  .label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .track {
    display: block;
    height: 12px;
  }
  .fill {
    display: block;
    height: 100%;
    min-width: 2px;
    background: var(--primary);
    border-radius: 0 4px 4px 0;
  }
  .value {
    min-width: 2ch;
    text-align: right;
    font-variant-numeric: tabular-nums;
    font-weight: 600;
  }
</style>
