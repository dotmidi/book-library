/**
 * Every volume of a series picked in the title search, for the series page:
 *  - manga/comics (numbered titles): the same lookups as the book page's series
 *    shelf (Google Books volumes with ISBN, cover and release date; AniList's
 *    total and status), plus what the search itself found;
 *  - novel series Open Library records ("Harry Potter"): its list of the
 *    series' books, each with its best edition in the series' language.
 */
import { languageCode } from '../languages';
import { todayIso } from '../types';
import { formatVolume } from '../volume';
import { isValidIsbn13 } from '../isbn';
import { coverUrlFromId } from './openlibrary';
import { limits } from './limits';
import { editionOf } from '../series';
import { pickCandidate, seriesFacts, type SeriesCandidate } from './seriesInfo';
import type { SeriesResult } from './seriesResults';

export interface PickVolume {
  n: number;
  /** Title to save: "Horimiya, Vol. 4", or the book's own title in a novel series. */
  title: string;
  isbn13: string;
  cover: string;
  /** Release date when it isn't out yet (yyyy-mm-dd), else ''. */
  upcoming: string;
}

export interface SeriesVolumes {
  volumes: PickVolume[];
  /** AniList's entry for manga/light novel series (status, total), when found. */
  candidate: SeriesCandidate | null;
}

const isUpcoming = (date: string) => /^\d{4}-\d{2}-\d{2}$/.test(date) && date > todayIso();

interface OLEditionDoc {
  title?: string;
  isbn?: string[];
  cover_i?: number;
  language?: string[];
}

interface OLSeriesDoc {
  title?: string;
  series_key?: string[];
  series_position?: string[];
  cover_i?: number;
  editions?: { docs?: OLEditionDoc[] };
}

/** Open Library's books of one series, one per whole-numbered position. */
export function mapOLSeriesBooks(olKey: string, docs: OLSeriesDoc[]): PickVolume[] {
  const out = new Map<number, PickVolume>();
  for (const d of docs) {
    const i = d.series_key?.indexOf(olKey) ?? -1;
    const n = Number(d.series_position?.[i >= 0 ? i : 0]);
    if (!Number.isInteger(n) || n < 1) continue;
    const ed = d.editions?.docs?.[0];
    const v: PickVolume = {
      n,
      title: ed?.title || d.title || '',
      isbn13: ed?.isbn?.find((x) => x.length === 13 && isValidIsbn13(x)) ?? '',
      cover: coverUrlFromId(ed?.cover_i ?? d.cover_i),
      upcoming: '',
    };
    const prev = out.get(n);
    if (!v.title) continue;
    if (!prev || (!prev.isbn13 && v.isbn13) || (!prev.cover && v.cover && !!prev.isbn13 === !!v.isbn13)) out.set(n, v);
  }
  return [...out.values()].sort((a, b) => a.n - b.n);
}

async function openLibrarySeries(s: SeriesResult): Promise<PickVolume[]> {
  const p = new URLSearchParams({
    q: `series_key:${s.olKey}`,
    limit: '100',
    fields: 'title,series_key,series_position,cover_i,editions,editions.title,editions.isbn,editions.cover_i,editions.language',
  });
  // Editions in the series' language first.
  const lang = languageCode(s.language);
  if (lang) p.set('lang', lang);
  const res = await limits.openLibrary.fetch(`https://openlibrary.org/search.json?${p}`);
  if (!res.ok) return [];
  return mapOLSeriesBooks(s.olKey, ((await res.json()) as { docs?: OLSeriesDoc[] }).docs ?? []);
}

const coverOf = (x: { cover?: string; cover_url?: string } | undefined) => x?.cover_url || x?.cover || '';

async function numberedSeries(s: SeriesResult): Promise<SeriesVolumes> {
  const author = s.authors[0] ?? '';
  const facts = await seriesFacts(s.name, s.language || 'English', author, s.edition === 'comic' ? 'manga' : s.edition).catch(() => null);
  const candidate = facts ? pickCandidate(facts.candidates, s.name, s.edition === 'novel', author) : null;
  const known = new Map(facts?.volumes ?? []);
  const highest = Math.max(0, candidate?.volumes ?? 0, ...known.keys(), ...s.found.map((f) => f.n));
  const volumes: PickVolume[] = [];
  for (let n = 1; n <= highest; n++) {
    const v = known.get(n);
    const f = s.found.find((x) => x.n === n)?.result;
    // In a manga or light novel row, a result that doesn't say which it is comes second.
    const [a, b] = s.edition && f && !editionOf(f) ? [v, f] : [f, v];
    volumes.push({
      n,
      title: formatVolume(s.name, n),
      isbn13: a?.isbn13 || b?.isbn13 || '',
      cover: coverOf(a) || coverOf(b),
      upcoming: v && isUpcoming(v.published) ? v.published : '',
    });
  }
  return { volumes, candidate };
}

export async function loadSeriesVolumes(s: SeriesResult): Promise<SeriesVolumes> {
  if (s.olKey) {
    const books = await openLibrarySeries(s).catch(() => [] as PickVolume[]);
    // Anything the search found that Open Library's list lacks still shows.
    for (const f of s.found) {
      if (!books.some((b) => b.n === f.n)) books.push({ n: f.n, title: f.result.title, isbn13: f.result.isbn13, cover: f.result.cover_url, upcoming: '' });
    }
    return { volumes: books.sort((a, b) => a.n - b.n), candidate: null };
  }
  return numberedSeries(s);
}
