/**
 * Title search on the Add page (#1): type words, press Enter, pick a result.
 *
 * Asks Google Books, Open Library and MusicBrainz at the same time (free-text
 * searches, ten results each), merges them, drops duplicates (by ISBN or
 * barcode; Google's entry wins, since Open Library's ISBN list covers every
 * edition) and puts the best match first, books and CDs mixed.
 */
import { config } from '../config';
import { isValidIsbn10, isValidIsbn13, isbn10to13 } from '../isbn';
import { languageName } from '../languages';
import { fold } from '../search';
import { todayIso } from '../types';
import { coverUrlFromId, openLibraryThrottle } from './openlibrary';
import { extractYear } from './provider';
import { musicbrainzThrottle, musicCategory } from './musicbrainz';

export const PAGE_SIZE = 10;

export interface TitleResult {
  /** Stable key for lists: isbn13, barcode, or source + position. */
  key: string;
  source: 'google' | 'openlibrary' | 'musicbrainz';
  title: string;
  subtitle: string;
  authors: string[];
  year: number | null;
  language: string;
  publisher: string;
  cover_url: string;
  isbn13: string;
  isbn10: string;
  /** Product barcode of a CD/record (MusicBrainz). */
  barcode: string;
  category: string;
  /** Position in its own source's results (0 = that source's best). */
  rank: number;
  /** Open Library's series for this book ("Harry Potter", position 2), when it records one. */
  olSeries?: { key: string; name: string; position: number };
}

/** "HERO," → "HERO": some records end a name with list punctuation. */
const cleanAuthors = (names: string[] | undefined): string[] =>
  (names ?? []).map((n) => n.replace(/[\s,;:]+$/, '').trim()).filter(Boolean);

// ---------- Google Books ----------

interface GBItem {
  volumeInfo?: {
    title?: string;
    subtitle?: string;
    authors?: string[];
    publisher?: string;
    publishedDate?: string;
    language?: string;
    imageLinks?: { thumbnail?: string };
    industryIdentifiers?: { type: string; identifier: string }[];
  };
}

export function mapGoogle(items: GBItem[] | undefined, offset = 0): TitleResult[] {
  return (items ?? []).map(({ volumeInfo: v = {} }, i) => {
    const isbn13 = v.industryIdentifiers?.find((x) => x.type === 'ISBN_13')?.identifier ?? '';
    const isbn10 = v.industryIdentifiers?.find((x) => x.type === 'ISBN_10')?.identifier ?? '';
    return {
      key: isbn13 || `google:${offset + i}`,
      source: 'google' as const,
      title: v.title ?? '',
      subtitle: v.subtitle ?? '',
      authors: cleanAuthors(v.authors),
      year: extractYear(v.publishedDate),
      language: v.language ? languageName(v.language) : '',
      publisher: v.publisher ?? '',
      cover_url: (v.imageLinks?.thumbnail ?? '').replace(/^http:/, 'https:').replace(/&edge=curl/, ''),
      isbn13,
      isbn10,
      barcode: '',
      category: '',
      rank: offset + i,
    };
  });
}

const QUOTA_KEY = 'bl.googleQuotaUsedUp';

/** Google's shared daily quota ran out today: skip Google Books until tomorrow. */
export function googleQuotaUsedUp(): boolean {
  try {
    return localStorage.getItem(QUOTA_KEY) === todayIso();
  } catch {
    return false;
  }
}

function markGoogleQuotaUsedUp() {
  try {
    localStorage.setItem(QUOTA_KEY, todayIso());
  } catch {
    /* private mode: just try again next time */
  }
}

async function searchGoogle(query: string, page: number, signal?: AbortSignal): Promise<TitleResult[]> {
  if (googleQuotaUsedUp()) return [];
  const p = new URLSearchParams({ q: query, maxResults: String(PAGE_SIZE), startIndex: String(page * PAGE_SIZE), printType: 'books' });
  if (config.booksApiKey) p.set('key', config.booksApiKey);
  // One plain request (no retries): a search is a single tap, and retrying a used-up quota wastes it.
  const res = await fetch(`https://www.googleapis.com/books/v1/volumes?${p}`, { signal });
  if (res.status === 429 || res.status === 403) {
    const body = await res.text().catch(() => '');
    if (/quota|rateLimitExceeded|dailyLimit/i.test(body)) markGoogleQuotaUsedUp();
    return [];
  }
  if (!res.ok) return [];
  return mapGoogle(((await res.json()) as { items?: GBItem[] }).items, page * PAGE_SIZE);
}

// ---------- Open Library ----------

interface OLEdition {
  key?: string;
  title?: string;
  isbn?: string[];
  language?: string[];
  publish_date?: string[];
  publisher?: string[];
  cover_i?: number;
}

interface OLDoc {
  key?: string;
  title?: string;
  subtitle?: string;
  author_name?: string[];
  first_publish_year?: number;
  cover_i?: number;
  editions?: { docs?: OLEdition[] };
  series_key?: string[];
  series_name?: string[];
  series_position?: string[];
}

/** The first series Open Library lists with a whole-number position ("1-7" box sets don't count). */
function olSeriesOf(d: OLDoc): TitleResult['olSeries'] {
  const key = d.series_key?.[0];
  const name = d.series_name?.[0];
  const position = Number(d.series_position?.[0]);
  return key && name && Number.isInteger(position) && position >= 1 ? { key, name, position } : undefined;
}

/** Open Library: the best-matching edition's own ISBN, never one picked from the work's list of every edition. */
export function mapOpenLibrary(docs: OLDoc[] | undefined, offset = 0): TitleResult[] {
  return (docs ?? []).map((d, i) => {
    const ed = d.editions?.docs?.[0];
    const i13 = ed?.isbn?.find((x) => isValidIsbn13(x)) ?? '';
    const i10 = ed?.isbn?.find((x) => isValidIsbn10(x)) ?? '';
    const isbn13 = i13 || (i10 ? isbn10to13(i10) : '');
    return {
      key: isbn13 || `openlibrary:${d.key ?? offset + i}`,
      source: 'openlibrary' as const,
      title: ed?.title || d.title || '',
      subtitle: d.subtitle ?? '',
      authors: cleanAuthors(d.author_name),
      year: extractYear(ed?.publish_date?.[0]) ?? d.first_publish_year ?? null,
      language: ed?.language?.length === 1 ? languageName(ed.language[0]) : '',
      publisher: ed?.publisher?.[0] ?? '',
      cover_url: coverUrlFromId(ed?.cover_i ?? d.cover_i),
      isbn13,
      isbn10: i10,
      barcode: '',
      category: '',
      rank: offset + i,
      olSeries: olSeriesOf(d),
    };
  });
}

const OL_FIELDS = 'key,title,subtitle,author_name,first_publish_year,cover_i,series_key,series_name,series_position,editions,editions.key,editions.title,editions.isbn,editions.language,editions.publish_date,editions.publisher,editions.cover_i';

async function searchOpenLibrary(query: string, page: number, signal?: AbortSignal): Promise<TitleResult[]> {
  const p = new URLSearchParams({ q: query, limit: String(PAGE_SIZE), offset: String(page * PAGE_SIZE), fields: OL_FIELDS });
  const res = await openLibraryThrottle.fetch(`https://openlibrary.org/search.json?${p}`, {}, signal);
  if (!res.ok) return [];
  return mapOpenLibrary(((await res.json()) as { docs?: OLDoc[] }).docs, page * PAGE_SIZE);
}

// ---------- MusicBrainz ----------

interface MBRelease {
  id: string;
  title?: string;
  date?: string;
  barcode?: string;
  'artist-credit'?: { name?: string }[];
  'release-group'?: { id?: string };
  'text-representation'?: { language?: string };
  media?: { format?: string }[];
}

export function mapMusicBrainzSearch(releases: MBRelease[] | undefined, offset = 0): TitleResult[] {
  return (releases ?? []).map((r, i) => ({
    key: r.barcode || `musicbrainz:${r.id}`,
    source: 'musicbrainz' as const,
    title: r.title ?? '',
    subtitle: '',
    authors: (r['artist-credit'] ?? []).map((a) => a.name ?? '').filter(Boolean),
    year: extractYear(r.date),
    language: r['text-representation']?.language && r['text-representation'].language !== 'zxx' ? languageName(r['text-representation'].language) : '',
    publisher: '',
    cover_url: r['release-group']?.id
      ? `https://coverartarchive.org/release-group/${r['release-group'].id}/front-250`
      : `https://coverartarchive.org/release/${r.id}/front-250`,
    isbn13: '',
    isbn10: '',
    barcode: (r.barcode ?? '').replace(/\D/g, ''),
    category: musicCategory(r.media?.[0]?.format),
    rank: offset + i,
  }));
}

async function searchMusicBrainz(query: string, page: number, signal?: AbortSignal): Promise<TitleResult[]> {
  // Releases with a barcode only: those are things you can hold (and scan).
  const q = `release:(${query.replace(/[()"\\]/g, ' ')}) AND barcode:*`;
  const p = new URLSearchParams({ query: q, fmt: 'json', limit: String(PAGE_SIZE), offset: String(page * PAGE_SIZE) });
  const res = await musicbrainzThrottle.fetch(`https://musicbrainz.org/ws/2/release/?${p}`, { headers: { Accept: 'application/json' } }, signal);
  if (!res.ok) return [];
  return mapMusicBrainzSearch(((await res.json()) as { releases?: MBRelease[] }).releases, page * PAGE_SIZE);
}

// ---------- merging ----------

const STOP = new Set(['the', 'a', 'an', 'de', 'het', 'een', 'le', 'la', 'les', 'der', 'die', 'das', 'vol', 'volume']);

function words(s: string): string[] {
  return fold(s)
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w && !STOP.has(w));
}

/**
 * How well a result matches what was typed (0..1): the share of typed words found in
 * its title and authors, plus how much of the title those words cover. Japanese text
 * has no spaces, so there it's whether the title contains what was typed.
 */
export function matchScore(query: string, r: Pick<TitleResult, 'title' | 'subtitle' | 'authors'>): number {
  const q = words(query);
  const title = [r.title, r.subtitle].join(' ');
  const t = words(title);
  if (!q.length || !t.length) return 0;
  const hay = new Set([...t, ...words(r.authors.join(' '))]);
  const found = q.filter((w) => hay.has(w) || [...hay].some((h) => h.length > 2 && (h.includes(w) || w.includes(h)))).length;
  const inTitle = t.filter((w) => q.includes(w)).length / t.length;
  return (found / q.length) * 0.75 + inTitle * 0.25;
}

/**
 * One list: duplicates dropped (same ISBN or barcode; Google's copy wins and
 * borrows a missing cover), best match first. Within the same score a source's
 * own order decides.
 */
/**
 * English first: a book in English gets a boost, one that doesn't say its language half of it.
 * The boost never lifts a poor match over a good one (an exact title in Portuguese still beats
 * half a match in English); among equally good matches English wins. CDs are never boosted or
 * held back: a Japanese album is what you'd buy.
 */
export function languageBoost(r: Pick<TitleResult, 'language' | 'barcode' | 'source'>, preferred = 'English'): number {
  if (r.barcode || r.source === 'musicbrainz') return 0.15;
  if (!r.language) return 0.07;
  return r.language === preferred ? 0.15 : 0;
}

export function mergeResults(query: string, lists: TitleResult[][]): TitleResult[] {
  const order = { google: 0, openlibrary: 1, musicbrainz: 2 };
  const byKey = new Map<string, TitleResult>();
  for (const r of lists.flat()) {
    if (!r.title) continue;
    const prev = byKey.get(r.key);
    if (!prev) {
      byKey.set(r.key, r);
    } else if (order[r.source] < order[prev.source]) {
      byKey.set(r.key, { ...r, cover_url: r.cover_url || prev.cover_url, language: r.language || prev.language });
    } else if (!prev.cover_url && r.cover_url) {
      byKey.set(r.key, { ...prev, cover_url: r.cover_url });
    }
  }
  return [...byKey.values()]
    .map((r) => ({ r, s: matchScore(query, r) + languageBoost(r) }))
    // Equal matches: books before CDs ("1984" the novel before an album called 1984), then each source's own order.
    .sort((a, b) => b.s - a.s || Number(!!a.r.barcode) - Number(!!b.r.barcode) || a.r.rank - b.r.rank || order[a.r.source] - order[b.r.source])
    .map((x) => x.r);
}

/** One page of results from all three sources (a source that fails just adds nothing). */
export async function findByTitle(query: string, page = 0, signal?: AbortSignal): Promise<TitleResult[]> {
  const q = query.trim();
  if (!q) return [];
  const lists = await Promise.all([
    searchGoogle(q, page, signal).catch(() => []),
    searchOpenLibrary(q, page, signal).catch(() => []),
    searchMusicBrainz(q, page, signal).catch(() => []),
  ]);
  return mergeResults(q, lists);
}

/** Typed input that should be looked up as a code (ISBN/barcode) rather than searched as a title. */
export function looksLikeCode(input: string): boolean {
  return /^[\d\s-]+[xX]?$/.test(input.trim());
}
