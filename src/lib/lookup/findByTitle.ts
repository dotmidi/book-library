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
import { coverUrlFromId } from './openlibrary';
import { limits } from './limits';
import { extractYear } from './provider';
import { musicCategory } from './musicbrainz';
import { searchDiscogs } from './discogs';

export const PAGE_SIZE = 10;

export interface TitleResult {
  /** Stable key for lists: isbn13, barcode, or source + position. */
  key: string;
  source: 'google' | 'openlibrary' | 'musicbrainz' | 'discogs';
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

async function searchGoogle(query: string, page: number, signal?: AbortSignal): Promise<TitleResult[]> {
  const p = new URLSearchParams({ q: query, maxResults: String(PAGE_SIZE), startIndex: String(page * PAGE_SIZE), printType: 'books' });
  if (config.booksApiKey) p.set('key', config.booksApiKey);
  // No retries: a search is a single tap, and the other searches still answer. A used-up day skips Google.
  const res = await limits.googleBooks.fetch(`https://www.googleapis.com/books/v1/volumes?${p}`, {}, signal, 0).catch((e: Error) => {
    if (e?.name === 'AbortError') throw e;
    return null;
  });
  if (!res?.ok) return [];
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
  const res = await limits.openLibrary.fetch(`https://openlibrary.org/search.json?${p}`, {}, signal);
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
    language: r['text-representation']?.language && !['zxx', 'mul'].includes(r['text-representation'].language) ? languageName(r['text-representation'].language) : '',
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

async function searchMusicBrainz(query: string, page: number, signal?: AbortSignal, format = ''): Promise<TitleResult[]> {
  // Releases with a barcode only: those are things you can hold (and scan). Quoted words stay a phrase.
  const terms = query.replace(/[()\\]/g, ' ');
  const balanced = (terms.match(/"/g) ?? []).length % 2 === 0 ? terms : terms.replace(/"/g, ' ');
  const q = `release:(${balanced}) AND barcode:*${format ? ` AND format:${format}` : ''}`;
  const p = new URLSearchParams({ query: q, fmt: 'json', limit: String(PAGE_SIZE), offset: String(page * PAGE_SIZE) });
  const res = await limits.musicbrainz.fetch(`https://musicbrainz.org/ws/2/release/?${p}`, { headers: { Accept: 'application/json' } }, signal);
  if (!res.ok) return [];
  return mapMusicBrainzSearch(((await res.json()) as { releases?: MBRelease[] }).releases, page * PAGE_SIZE);
}

// ---------- merging ----------

const STOP = new Set(['the', 'a', 'an', 'de', 'het', 'een', 'le', 'la', 'les', 'der', 'die', 'das', 'vol', 'volume']);

const CJK = '\\p{sc=Han}\\p{sc=Hiragana}\\p{sc=Katakana}';
// "Adoのベストアドバム" → "Ado のベストアドバム": Latin and Japanese text next to each other are separate words.
const SCRIPT_EDGE = new RegExp(`(\\p{sc=Latin})(?=[${CJK}])|([${CJK}])(?=\\p{sc=Latin})`, 'gu');

function words(s: string): string[] {
  return fold(s)
    .replace(SCRIPT_EDGE, '$1$2 ')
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
  if (r.barcode || isMusic(r)) return 0.15;
  if (!r.language) return 0.07;
  return r.language === preferred ? 0.15 : 0;
}

/**
 * Typed exactly an artist's or author's name ("ado", "tolkien"): their own work goes up.
 * Not when the title already is what was typed (a band called Dune doesn't pass the novel Dune).
 */
export function creatorBonus(query: string, r: Pick<TitleResult, 'title' | 'subtitle' | 'authors'>): number {
  const q = words(query);
  if (!q.length || words([r.title, r.subtitle].join(' ')).join(' ') === q.join(' ')) return 0;
  const names = new Set(words(r.authors.join(' ')));
  return q.every((w) => names.has(w)) ? 0.1 : 0;
}

export function mergeResults(query: string, lists: TitleResult[][]): TitleResult[] {
  const order = { google: 0, openlibrary: 1, musicbrainz: 2, discogs: 3 };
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
    .map((r) => ({ r, s: matchScore(query, r) + languageBoost(r) + creatorBonus(query, r) }))
    // Equal matches: books before CDs ("1984" the novel before an album called 1984), then each source's own order.
    .sort((a, b) => b.s - a.s || Number(!!a.r.barcode) - Number(!!b.r.barcode) || a.r.rank - b.r.rank || order[a.r.source] - order[b.r.source])
    .map((x) => x.r);
}

/** What to look for: everything, or only books, CDs or records. */
export type SearchKind = 'all' | 'books' | 'cds' | 'vinyl';

// MusicBrainz matches a release's format by its exact name, so every common name is listed.
const MB_CD = '(cd OR "enhanced cd" OR "shm-cd" OR "blu-spec cd" OR "blu-spec cd2" OR hdcd OR hqcd OR "copy control cd" OR "cd-r")';
const MB_VINYL = '(vinyl OR "12\\" vinyl" OR "10\\" vinyl" OR "7\\" vinyl")';

/** Curly quotes (from a phone keyboard) count as straight ones. */
const straightQuotes = (s: string) => s.replace(/[“”„‟″]/g, '"');

/** Text typed between quotes ("ultrakill"): it must appear in a result as typed, ignoring capitals and accents. */
export function quotedPhrases(query: string): string[] {
  return [...straightQuotes(query).matchAll(/"([^"]+)"/g)].map((m) => fold(m[1]).replace(/\s+/g, ' ').trim()).filter(Boolean);
}

export function containsPhrases(r: Pick<TitleResult, 'title' | 'subtitle' | 'authors'>, phrases: string[]): boolean {
  const hay = fold([r.title, r.subtitle, ...r.authors].join(' ')).replace(/\s+/g, ' ');
  return phrases.every((p) => hay.includes(p));
}

/** From a music catalogue (MusicBrainz or Discogs) rather than a book one. */
const isMusic = (r: Pick<TitleResult, 'source'>) => r.source === 'musicbrainz' || r.source === 'discogs';

export function ofKind(r: Pick<TitleResult, 'category' | 'barcode' | 'source'>, kind: SearchKind): boolean {
  if (kind === 'books') return !isMusic(r) && !r.barcode;
  if (kind === 'cds') return isMusic(r) && r.category === 'CD';
  if (kind === 'vinyl') return isMusic(r) && r.category === 'Vinyl';
  return true;
}

/**
 * One page of results: only the sources that can have that kind (books: Google Books and
 * Open Library; CDs and records: MusicBrainz and Discogs), then quoted text and the kind checked on each.
 * `more` says whether the sources had a full page, so there may be more after this one.
 */
export async function searchTitles(query: string, page = 0, signal?: AbortSignal, kind: SearchKind = 'all'): Promise<{ results: TitleResult[]; more: boolean }> {
  const q = straightQuotes(query.trim());
  if (!q) return { results: [], more: false };
  const books = kind === 'all' || kind === 'books';
  const music = kind !== 'books';
  const format = kind === 'cds' ? MB_CD : kind === 'vinyl' ? MB_VINYL : '';
  const lists = await Promise.all([
    books ? searchGoogle(q, page, signal).catch(() => []) : [],
    books ? searchOpenLibrary(q, page, signal).catch(() => []) : [],
    music ? searchMusicBrainz(q, page, signal, format).catch(() => []) : [],
    music ? searchDiscogs(q, page, PAGE_SIZE, signal, kind === 'cds' ? 'CD' : kind === 'vinyl' ? 'Vinyl' : '').catch(() => []) : [],
  ]);
  const phrases = quotedPhrases(q);
  const results = mergeResults(q, lists).filter((r) => ofKind(r, kind) && containsPhrases(r, phrases));
  // Each source returns up to PAGE_SIZE; a full page from any of them means there may be more.
  return { results, more: lists.some((l) => l.length >= PAGE_SIZE) };
}

/** Typed input that should be looked up as a code (ISBN/barcode) rather than searched as a title. */
export function looksLikeCode(input: string): boolean {
  return /^[\d\s-]+[xX]?$/.test(input.trim());
}
