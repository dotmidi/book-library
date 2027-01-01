/**
 * The title search on the Add page (#1). Kept outside the page so the results
 * stay while you open a result or the form and come back.
 */
import { dropGuesses, PAGE_SIZE, quotedPhrases, searchTitles, type SearchKind, type TitleResult } from '../lookup/findByTitle';
import { groupResults, type ResultItem, type SeriesResult } from '../lookup/seriesResults';
import { go } from '../router.svelte';
import { emptyBook } from '../types';
import { scanSession } from './session.svelte';

class TitleSearch {
  query = $state('');
  /** Everything, or only books, CDs or records (kept for the next search). */
  kind = $state<SearchKind>('all');
  /** Only results in this language ('' any, 'Other' for the rest); kept for the next search. */
  language = $state('');
  /** Everything fetched so far, best first; grouped by series, `results` shows the first `shown` rows. */
  private all = $state<TitleResult[]>([]);
  private shown = $state(PAGE_SIZE);
  private grouped = $derived(groupResults(dropGuesses(this.query, this.all), 'English', this.query));
  results = $derived<ResultItem[]>(this.grouped.slice(0, this.shown));
  /** The series opened from the results (its page lists every volume). */
  series = $state<SeriesResult | null>(null);
  open = $state(false);
  busy = $state(false);
  /** The sources might have more pages. */
  private remoteMore = $state(false);
  /** "More results" can show something. */
  hasMore = $derived(this.grouped.length > this.shown || this.remoteMore);
  /** Keys of results you picked this time (shown as "Added"). */
  picked = $state<string[]>([]);
  private page = 0;
  /** Which search is current: an older one stops fetching pages once a new one starts. */
  private generation = 0;
  private controller: AbortController | null = null;

  async search(query: string) {
    const q = query.trim();
    if (!q) return;
    this.controller?.abort();
    this.query = q;
    this.all = [];
    this.shown = PAGE_SIZE;
    this.picked = [];
    this.page = 0;
    this.open = true;
    const gen = ++this.generation;
    await this.load(0);
    if (this.narrowed) await this.fill(gen, 2);
  }

  /** Only books, CDs or records: the same words searched again. */
  async setKind(kind: SearchKind) {
    if (kind === this.kind) return;
    this.kind = kind;
    if (this.open && this.query) await this.search(this.query);
  }

  /** Only one language: the same words searched again. */
  async setLanguage(language: string) {
    if (language === this.language) return;
    this.language = language;
    if (this.open && this.query) await this.search(this.query);
  }

  /** Ten more: from what's fetched already, fetching the next page when that runs short. */
  async more() {
    if (this.busy || !this.hasMore) return;
    this.shown += PAGE_SIZE;
    await this.fill(this.generation, this.narrowed ? 3 : 1);
  }

  /** A filter or quoted words are on, so a page can come back nearly empty. */
  private get narrowed() {
    return this.kind !== 'all' || !!this.language || quotedPhrases(this.query).length > 0;
  }

  /** Fetch further pages (up to `pages`) while fewer rows than wanted are found. */
  private async fill(gen: number, pages: number) {
    for (let i = 0; i < pages && gen === this.generation && this.grouped.length < this.shown && this.remoteMore; i++) {
      await this.load(this.page + 1);
    }
  }

  private async load(page: number) {
    const controller = new AbortController();
    this.controller = controller;
    this.busy = true;
    try {
      const { results: got, more } = await searchTitles(this.query, page, controller.signal, this.kind, this.language);
      if (controller.signal.aborted) return;
      const seen = new Set(this.all.map((r) => r.key));
      this.all = [...this.all, ...got.filter((r) => !seen.has(r.key))];
      this.page = page;
      this.remoteMore = more;
    } catch {
      if (!controller.signal.aborted) this.remoteMore = false;
    } finally {
      if (this.controller === controller) this.busy = false;
    }
  }

  close() {
    this.generation++;
    this.controller?.abort();
    this.open = false;
    this.busy = false;
    this.all = [];
    this.picked = [];
  }

  /** A series row: its own page, where you tick the volumes to add. */
  openSeries(s: SeriesResult) {
    this.series = s;
    go('/add/series');
  }

  /**
   * A result with an ISBN or barcode becomes a normal scan card (never saved
   * automatically); one without opens the form, filled in.
   */
  pick(r: TitleResult) {
    const code = r.isbn13 || r.isbn10 || r.barcode;
    if (code) {
      scanSession.submit(code, 'typed');
      if (!this.picked.includes(r.key)) this.picked = [...this.picked, r.key];
      return;
    }
    this.addByHand({ title: r.title, subtitle: r.subtitle, authors: r.authors, year: r.year, language: r.language, publisher: r.publisher, cover_url: r.cover_url, category: r.category });
  }

  /** The manual form, with what we know filled in (and wishlist mode carried over). */
  addByHand(fill: Partial<ReturnType<typeof emptyBook>> = { title: this.query }) {
    scanSession.prefill = { ...emptyBook(), ...fill };
    go('/new');
  }
}

export const titleSearch = new TitleSearch();
