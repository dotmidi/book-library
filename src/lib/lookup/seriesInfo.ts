/**
 * Series facts from outside sources:
 *  - AniList (manga, light novels, manhwa): finished or not, and the total
 *    number of volumes (original Japanese count).
 *  - Google Books: covers, ISBNs and release dates of the individual volumes in
 *    your language, including ones you don't own yet and announced ones.
 * Both are searched by series name *and* author, because short names ("Bless")
 * match lots of unrelated books and even other series with the same name.
 */
import { config } from '../config';
import { editionOf, parseVolume, seriesKey, type EditionKind } from '../series';
import { limits } from './limits';
import { getLookup, putLookup } from '../store/db';

export interface SeriesCandidate {
  id: number;
  title: string;
  format: string;
  status: string;
  volumes: number | null;
  /** Authors/artists credited on AniList, also as written in their own language. */
  staff: string[];
  /** Every name AniList has for it: English, romaji, and what it's called in other countries ("Şifacı Günceleri"). */
  names?: string[];
}

export interface VolumeInfo {
  volume: number;
  title: string;
  isbn13: string;
  cover: string;
  published: string;
}


interface AniListMedia {
  id: number;
  title?: { english?: string | null; romaji?: string | null; native?: string | null };
  synonyms?: string[] | null;
  format?: string;
  status?: string;
  volumes?: number | null;
  staff?: { nodes?: { name?: { full?: string | null; native?: string | null } }[] };
}

export function mapAniList(media: AniListMedia[]): SeriesCandidate[] {
  return media.map((m) => ({
    id: m.id,
    title: m.title?.english || m.title?.romaji || '?',
    format: m.format ?? '',
    status: m.status ?? '',
    volumes: m.volumes ?? null,
    staff: (m.staff?.nodes ?? []).flatMap((n) => [n.name?.full ?? '', n.name?.native ?? '']).filter(Boolean),
    names: [m.title?.english, m.title?.romaji, m.title?.native, ...(m.synonyms ?? [])].filter((n): n is string => !!n),
  }));
}

const MEDIA = 'id title{english romaji native} synonyms format status volumes staff(perPage:4){nodes{name{full native}}}';

async function askAniList<T>(query: string, s: string): Promise<T | undefined> {
  const res = await limits.anilist.fetch('https://graphql.anilist.co', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query, variables: { s } }),
  });
  return ((await res.json()) as { data?: T }).data;
}

/** AniList knows the series by exactly this name, in any language. */
export function hasName(c: SeriesCandidate, name: string): boolean {
  const key = seriesKey(name);
  return [c.title, ...(c.names ?? [])].some((n) => seriesKey(n) === key);
}

/**
 * Series by name. AniList's own search misses some of the names it lists ("Şifacı Günceleri"
 * finds nothing), so when nothing has this name the author's series are looked through as well.
 */
export async function searchAniList(name: string, author = ''): Promise<SeriesCandidate[]> {
  const page = await askAniList<{ Page?: { media?: AniListMedia[] } }>(`query($s:String){Page(perPage:6){media(search:$s,type:MANGA){${MEDIA}}}}`, name);
  const found = mapAniList(page?.Page?.media ?? []);
  if (!author || found.some((c) => hasName(c, name))) return found;
  const staff = await askAniList<{ Staff?: { staffMedia?: { nodes?: AniListMedia[] } } | null }>(
    `query($s:String){Staff(search:$s){staffMedia(type:MANGA,perPage:25,sort:POPULARITY_DESC){nodes{${MEDIA}}}}}`,
    author,
  ).catch(() => undefined); // 404: an author AniList doesn't know.
  const theirs = mapAniList(staff?.Staff?.staffMedia?.nodes ?? []).filter((c) => hasName(c, name));
  return [...theirs, ...found];
}

export interface NamedSeries {
  /** The name as AniList spells it: "Şifacı Günceleri" for Google's "Sifaci Günceleri". */
  name: string;
  /** '' when there's both a light novel and a manga by this name. */
  kind: EditionKind;
}

const accents = (s: string) => (s.match(/(?![a-z])\p{L}/giu) ?? []).length;

/** The series with exactly this name by one of these authors, or null. */
export async function seriesNamed(name: string, authors: string[]): Promise<NamedSeries | null> {
  if (!authors.length) return null;
  const same = (await searchAniList(name, authors[0])).filter((c) => hasName(c, name));
  if (!same.some((c) => c.staff.some((s) => authors.some((a) => samePerson(s, a))))) return null;
  const key = seriesKey(name);
  // Only missing accents are put right; otherwise the book's own spelling stays.
  const best = same.flatMap((c) => c.names ?? []).filter((n) => seriesKey(n) === key).sort((a, b) => accents(b) - accents(a))[0];
  const novels = same.filter((c) => c.format === 'NOVEL').length;
  return { name: best && accents(best) > accents(name) ? best : name, kind: !novels ? 'manga' : novels === same.length ? 'novel' : '' };
}

/** Same person, ignoring case, accents and name order ("Yukino Sonoyama" = "Sonoyama Yukino"). */
export function samePerson(a: string, b: string): boolean {
  const parts = (s: string) => seriesKey(s).split(' ').filter(Boolean).sort().join(' ');
  return !!a && !!b && parts(a) === parts(b);
}

/**
 * Which AniList entry is the series: same name, then the one by the same
 * author, then novels for novel-like books, else manga.
 */
export function pickCandidate(cands: SeriesCandidate[], name: string, preferNovel: boolean, author = ''): SeriesCandidate | null {
  const key = seriesKey(name);
  const sameName = cands.filter((c) => hasName(c, name) || seriesKey(c.title).startsWith(key) || key.startsWith(seriesKey(c.title)));
  // An exact name beats a spin-off that starts with it ("86—EIGHTY-SIX Alter").
  // Its title first: the Bakemonogatari novel is "Monster Tale" in English, the manga is just "Bakemonogatari".
  const titled = sameName.filter((c) => seriesKey(c.title) === key);
  const exact = titled.length ? titled : sameName.filter((c) => hasName(c, name));
  let pool = exact.length ? exact : sameName.length ? sameName : cands.slice(0, 1);
  const byAuthor = author ? pool.filter((c) => c.staff.some((s) => samePerson(s, author))) : [];
  if (byAuthor.length) pool = byAuthor;
  const want = preferNovel ? ['NOVEL'] : ['MANGA', 'ONE_SHOT'];
  return pool.find((c) => want.includes(c.format)) ?? pool[0] ?? null;
}

interface GBItem {
  saleInfo?: { isEbook?: boolean };
  volumeInfo?: {
    title?: string;
    subtitle?: string;
    publisher?: string;
    language?: string;
    publishedDate?: string;
    imageLinks?: { thumbnail?: string };
    industryIdentifiers?: { type: string; identifier: string }[];
  };
}

/**
 * Volumes of the series found on Google Books, by volume number. Results in
 * another language are skipped (Google's language filter lets German and
 * Polish editions through).
 */
export function mapVolumes(name: string, items: GBItem[], lang = '', kind: EditionKind = ''): Map<number, VolumeInfo> {
  const key = seriesKey(name);
  const out = new Map<number, VolumeInfo>();
  const omnibus = new Set<number>();
  const ebooks = new Set<number>();
  for (const it of items) {
    const v = it.volumeInfo;
    if (!v?.title) continue;
    if (lang && v.language && v.language !== lang) continue;
    const full = [v.title, v.subtitle].filter(Boolean).join(' ');
    // A light novel's shelf shouldn't show the manga adaptation's covers, and vice versa.
    const itsKind = editionOf({ title: full, publisher: v.publisher });
    if (kind && itsKind && (itsKind === 'novel') !== (kind === 'novel')) continue;
    const p = parseVolume(v.title) ?? parseVolume(full);
    if (!p || seriesKey(p.base) !== key) continue;
    const info: VolumeInfo = {
      volume: p.volume,
      title: v.title,
      isbn13: v.industryIdentifiers?.find((x) => x.type === 'ISBN_13')?.identifier ?? '',
      cover: (v.imageLinks?.thumbnail ?? '').replace(/^http:/, 'https:').replace(/&edge=curl/, ''),
      published: v.publishedDate ?? '',
    };
    // Shops open an e-book ISBN's e-book, so the printed edition wins when Google lists both.
    const ebook = it.saleInfo?.isEbook === true;
    // An omnibus ("Vol. 3-4") stands in for each volume it contains, unless a single volume is listed too.
    for (let n = p.volume; n <= (p.to ?? p.volume); n++) {
      const prev = out.get(n);
      const replacesOmnibus = !p.to && omnibus.has(n);
      const prevEbook = ebooks.has(n);
      const printOverEbook = !!prev && prevEbook && !ebook && !!info.isbn13;
      const ebookOverPrint = !!prev && !prevEbook && ebook && !!prev.isbn13;
      const better = !ebookOverPrint && (!prev || printOverEbook || (!prev.cover && info.cover) || (!prev.isbn13 && info.isbn13 && !!info.cover === !!prev.cover));
      if (replacesOmnibus || (better && !(p.to && prev && !omnibus.has(n)))) {
        out.set(n, { ...info, volume: n, cover: info.cover || (prev?.cover ?? '') });
        if (ebook) ebooks.add(n);
        else ebooks.delete(n);
        if (p.to) omnibus.add(n);
        else omnibus.delete(n);
      } else if (ebookOverPrint && prev && !prev.cover && info.cover && !p.to) {
        // The paperback stays, with the e-book's cover (it's the same art).
        out.set(n, { ...prev, cover: info.cover });
      }
    }
  }
  return out;
}

const LANG_CODES: Record<string, string> = { English: 'en', Dutch: 'nl', Turkish: 'tr', Japanese: 'ja', German: 'de', French: 'fr', Spanish: 'es', Italian: 'it' };

async function googlePage(q: string, lang: string | undefined, start: number): Promise<GBItem[]> {
  const params = new URLSearchParams({ q, maxResults: '40', startIndex: String(start), printType: 'books' });
  if (lang) params.set('langRestrict', lang);
  if (config.booksApiKey) params.set('key', config.booksApiKey);
  const res = await limits.googleBooks.fetch(`https://www.googleapis.com/books/v1/volumes?${params}`);
  if (!res.ok) return [];
  return ((await res.json()) as { items?: GBItem[] }).items ?? [];
}

const MAX_PAGES = 4;

/** Volumes found by one query; further pages are fetched while they keep turning up volumes. */
async function volumesFor(q: string, name: string, lang: string | undefined, kind: EditionKind): Promise<Map<number, VolumeInfo>> {
  const items: GBItem[] = [];
  let found = new Map<number, VolumeInfo>();
  for (let page = 0; page < MAX_PAGES; page++) {
    const got = await googlePage(q, lang, items.length);
    if (!got.length) break;
    items.push(...got);
    const next = mapVolumes(name, items, lang, kind);
    if (next.size === found.size && page > 0) break;
    found = next;
    if (!found.size) break;
  }
  return found;
}

/** The search queries to try, best first. */
export function volumeQueries(name: string, author = ''): string[] {
  const phrase = `intitle:"${name.replace(/"/g, '')}"`;
  const out = author ? [`${phrase} inauthor:"${author.replace(/"/g, '')}"`, phrase] : [phrase];
  // Dashes and such break Google's phrase search ("86—EIGHTY-SIX"): then look for the words.
  if (/[^\p{L}\p{N}\s'’!?.,&]/u.test(name)) {
    out.push(name.split(/[^\p{L}\p{N}'’]+/u).filter(Boolean).map((w) => `intitle:${w}`).join(' '));
  }
  return out;
}

/** Volume numbers missing between 1 and the highest one found. */
export function volumeGaps(found: Map<number, unknown>): number[] {
  const max = Math.max(0, ...found.keys());
  const out: number[] = [];
  for (let n = 1; n <= max; n++) if (!found.has(n)) out.push(n);
  return out;
}

const MAX_GAP_QUERIES = 6;

export async function searchVolumes(name: string, language: string, author = '', kind: EditionKind = ''): Promise<Map<number, VolumeInfo>> {
  const lang = LANG_CODES[language];
  const found = new Map<number, VolumeInfo>();
  // Each query can miss volumes (Google's author search left out "Horimiya, Vol. 6"),
  // so the next one runs while there are gaps, and its finds are merged in.
  for (const q of volumeQueries(name, author)) {
    for (const [n, v] of await volumesFor(q, name, lang, kind)) if (!found.has(n)) found.set(n, v);
    if (found.size && !volumeGaps(found).length) break;
  }
  // Still missing: ask for those volumes by name, a few at most.
  for (const n of volumeGaps(found).slice(0, MAX_GAP_QUERIES)) {
    const got = mapVolumes(name, await googlePage(`"${name.replace(/"/g, '')}, Vol. ${n}"`, lang, 0), lang, kind).get(n);
    if (got) found.set(n, got);
  }
  return found;
}

export interface SeriesFacts {
  candidates: SeriesCandidate[];
  volumes: [number, VolumeInfo][];
  at: number;
}

const DAY = 24 * 3600 * 1000;

/** AniList + Google Books facts for a series, cached on this device (two weeks; a day if nothing was found). */
export async function seriesFacts(name: string, language: string, author = '', kind: EditionKind = '', force = false): Promise<SeriesFacts> {
  const cacheKey = `series9:${seriesKey(name)}:${language}:${seriesKey(author)}:${kind}`;
  if (!force) {
    const c = (await getLookup(cacheKey)) as unknown as { facts?: SeriesFacts } | undefined;
    const maxAge = c?.facts?.volumes.length ? 14 * DAY : DAY;
    if (c?.facts && Date.now() - c.facts.at < maxAge) return c.facts;
  }
  const [candidates, volumes] = await Promise.all([
    searchAniList(name, author).catch(() => [] as SeriesCandidate[]),
    searchVolumes(name, language, author, kind).catch(() => new Map<number, VolumeInfo>()),
  ]);
  const facts: SeriesFacts = { candidates, volumes: [...volumes.entries()], at: Date.now() };
  await putLookup({ isbn: cacheKey, metadata: null, sources: [], at: Date.now(), facts } as never);
  return facts;
}

export const STATUS_LABEL: Record<string, string> = {
  FINISHED: 'Series finished',
  RELEASING: 'Still releasing',
  HIATUS: 'On hiatus',
  CANCELLED: 'Cancelled',
  NOT_YET_RELEASED: 'Not released yet',
};
