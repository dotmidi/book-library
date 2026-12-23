<script lang="ts" generics="S extends string">
  // Wide screens: the shelves and every filter beside the covers, always in view.
  import { t } from '../lib/strings';
  import { NONE, type FilterDef, type FilterKey, type Picks } from '../lib/libraryFilters';

  let {
    shelves,
    shelf,
    onshelf,
    defs,
    picks,
    counts,
    ontoggle,
    onhide,
    storagePrefix,
  }: {
    shelves: { key: S; label: string; count: number }[];
    shelf: S;
    onshelf: (s: S) => void;
    defs: FilterDef[];
    picks: Picks;
    /** How many books each choice would show, next to the other filters. */
    counts: (d: FilterDef, v: string) => number;
    ontoggle: (key: FilterKey, v: string) => void;
    onhide: () => void;
    storagePrefix: string;
  } = $props();

  /** Longer lists (authors) open with their most common names. */
  const SHORT = 8;
  const isLong = (d: FilterDef) => d.values.length > SHORT * 2;

  const foldKey = $derived(`${storagePrefix}.folds`);
  function loadFolds(): Partial<Record<FilterKey, boolean>> {
    try {
      return JSON.parse(localStorage.getItem(foldKey) || '{}') ?? {};
    } catch {
      return {};
    }
  }
  let folds = $state(loadFolds());
  let full = $state<Partial<Record<FilterKey, boolean>>>({});
  /** Folded until you open one; it then stays the way you left it. */
  const isOpen = (d: FilterDef) => folds[d.key] ?? false;
  function fold(d: FilterDef) {
    folds[d.key] = !isOpen(d);
    try {
      localStorage.setItem(foldKey, JSON.stringify(folds));
    } catch {
      /* ignore */
    }
  }

  function choices(d: FilterDef): string[] {
    const all = d.none ? [...d.values, NONE] : d.values;
    if (!isLong(d) || full[d.key]) return all;
    const top = new Set([...all].sort((a, b) => counts(d, b) - counts(d, a)).slice(0, SHORT));
    return all.filter((v) => top.has(v) || picks[d.key].includes(v));
  }
</script>

<aside class="side">
  <button class="sidetoggle hide" aria-label={t.hideSidebar} title={t.hideSidebar} onclick={onhide}>
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4 5h16v14H4zM9.5 5v14" stroke="currentColor" stroke-width="2" stroke-linejoin="round" fill="none" /></svg>
  </button>
  <div class="rows" role="group" aria-label={t.shelvesLabel}>
    {#each shelves as s (s.key)}
      <button class="row" aria-pressed={shelf === s.key} onclick={() => onshelf(s.key)}>
        <span class="name">{s.label}</span> <span class="n">{s.count}</span>
      </button>
    {/each}
  </div>

  {#each defs as d (d.key)}
    {@const open = isOpen(d)}
    <section>
      <h2>
        <button class="fold" aria-expanded={open} aria-controls="{storagePrefix}-side-{d.key}" onclick={() => fold(d)}>
          {d.label}
          {#if !open && picks[d.key].length}<span class="badge" aria-label={t.nChosen(picks[d.key].length)}>{picks[d.key].length}</span>{/if}
          <span class="chev" class:down={open} aria-hidden="true">›</span>
        </button>
      </h2>
      <div class="rows" id="{storagePrefix}-side-{d.key}" role="group" aria-label={d.label} hidden={!open}>
        {#if open}
          {#each choices(d) as v (v)}
            {@const n = counts(d, v)}
            <button class="row" class:none={v === NONE} class:zero={!n} aria-pressed={picks[d.key].includes(v)} onclick={() => ontoggle(d.key, v)}>
              <span class="name">{v === NONE ? d.none : d.name(v)}</span> <span class="n">{n}</span>
            </button>
          {/each}
          {#if isLong(d)}
            <button class="row all" onclick={() => (full[d.key] = !full[d.key])}>{full[d.key] ? t.showFewer : t.showAllN(d.values.length)}</button>
          {/if}
        {/if}
      </div>
    </section>
  {/each}
</aside>

<style>
  /* Stays put while the covers scroll, and scrolls by itself when it's taller than the window. */
  .side {
    --head: calc(3.5rem + var(--safe-top));
    position: sticky;
    top: var(--head);
    align-self: start;
    max-height: calc(100dvh - var(--head));
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
    scrollbar-color: var(--border) transparent;
    /* Room for the focus ring, and for the scrollbar beside the numbers. */
    /* Below: free to hang past the covers' end, or the page's last bit would push it up under the bar. */
    margin: -1rem 0 -20rem -4px;
    padding: 1rem 8px 2rem 4px;
  }
  /* On the title's line; the shelves start level with the search box. */
  .hide {
    margin-bottom: 10px;
  }
  section {
    margin-top: var(--s4);
    padding-top: var(--s3);
    border-top: 1px solid var(--border);
  }
  h2 {
    margin: 0;
    font-size: inherit;
  }
  .rows {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .rows[hidden] {
    display: none;
  }
  .row,
  .fold {
    width: 100%;
    justify-content: flex-start;
    gap: var(--s2);
    min-height: 34px;
    padding: 0.2rem var(--s3);
    border-color: transparent;
    border-radius: 10px;
    background: transparent;
    text-align: left;
  }
  .row {
    font-size: 0.92rem;
    font-weight: 500;
  }
  .row:hover {
    background: var(--surface-2);
  }
  .row[aria-pressed='true'] {
    background: var(--primary-soft);
    color: var(--primary);
    font-weight: 600;
  }
  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .n {
    color: var(--muted);
    font-size: 0.85rem;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
  }
  .row[aria-pressed='true'] .n {
    color: inherit;
  }
  .row.none .name {
    font-style: italic;
  }
  .row.zero:not([aria-pressed='true']) {
    color: var(--muted);
  }
  .row.all {
    color: var(--primary);
    font-weight: 600;
  }
  .fold {
    font-size: 0.8rem;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--muted);
  }
  .fold:hover {
    color: var(--text);
  }
  .row:not(:focus-visible):hover,
  .fold:not(:focus-visible):hover {
    outline: none;
  }
  .chev {
    margin-left: auto;
    font-size: 1.2rem;
    line-height: 1;
    transition: transform 0.15s;
  }
  .chev.down {
    transform: rotate(90deg);
  }
  .badge {
    min-width: 18px;
    padding: 0 5px;
    border-radius: 999px;
    background: var(--primary);
    color: var(--primary-ink);
    font-size: 0.72rem;
    line-height: 18px;
    text-align: center;
    letter-spacing: 0;
  }
</style>
