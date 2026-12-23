/**
 * Shops (Amazon especially) open the e-book when they're given an e-book's ISBN, so a
 * wishlist item should carry the printed edition's ISBN. Google Books often lists only the
 * e-book of a manga volume, which is how e-book ISBNs end up on the wishlist.
 * This finds the paperback for an e-book ISBN: Google Books first, then Open Library.
 */
import { config } from '../config';
import { getLookup, putLookup } from '../store/db';
import { parseVolume, sameVolumeTitle } from '../series';
import { limits } from './limits';

export interface GBEdition {
  volumeInfo?: {
    title?: string;
    language?: string;
    publishedDate?: string;
    authors?: string[];
    industryIdentifiers?: { type: string; identifier: string }[];
  };
  saleInfo?: { isEbook?: boolean };
}

export interface OLDoc {
  title?: string;
  isbn?: string[];
}

const isbn13Of = (it: GBEdition) => it.volumeInfo?.industryIdentifiers?.find((x) => x.type === 'ISBN_13')?.identifier ?? '';

export const isEbook = (it: GBEdition) => it.saleInfo?.isEbook === true;

/** The printed edition among Google's results: same title (and volume), same language, not an e-book. */
export function pickPrint(ebook: GBEdition, items: GBEdition[]): string {
  const title = ebook.volumeInfo?.title ?? '';
  const lang = ebook.volumeInfo?.language ?? '';
  const own = isbn13Of(ebook);
  const same = items.filter((it) => {
    const v = it.volumeInfo;
    const isbn = isbn13Of(it);
    return !!v?.title && isbn && isbn !== own && !isEbook(it) && (!lang || !v.language || v.language === lang) && sameVolumeTitle(v.title, title);
  });
  // Released the same day as the e-book is the best sign it's the same book.
  const day = ebook.volumeInfo?.publishedDate ?? '';
  return isbn13Of(same.find((it) => day && it.volumeInfo?.publishedDate === day) ?? same[0] ?? {});
}

/** Open Library mostly lists printed books: a record with the same title and one other ISBN-13. */
export function pickFromOpenLibrary(title: string, own: string, docs: OLDoc[]): string {
  for (const d of docs) {
    if (!d.title || !sameVolumeTitle(d.title, title)) continue;
    const others = [...new Set((d.isbn ?? []).filter((i) => i.length === 13 && i !== own))];
    if (others.length === 1) return others[0];
  }
  return '';
}

async function google(q: string, max = 40): Promise<GBEdition[]> {
  const params = new URLSearchParams({ q, maxResults: String(max), printType: 'books' });
  if (config.booksApiKey) params.set('key', config.booksApiKey);
  const res = await limits.googleBooks.fetch(`https://www.googleapis.com/books/v1/volumes?${params}`);
  if (!res.ok) throw new Error(`Google Books ${res.status}`);
  return ((await res.json()) as { items?: GBEdition[] }).items ?? [];
}

export async function openLibrary(q: string): Promise<OLDoc[]> {
  const params = new URLSearchParams({ q, fields: 'title,isbn', limit: '10' });
  const res = await limits.openLibrary.fetch(`https://openlibrary.org/search.json?${params}`);
  if (!res.ok) return [];
  return ((await res.json()) as { docs?: OLDoc[] }).docs ?? [];
}

const clean = (s: string) => s.replace(/"/g, '');
// Open Library's search misses "The Dangers in My Heart 1" but finds "Dangers in My Heart 1".
const noArticle = (s: string) => s.replace(/^(the|a|an)\s+/i, '');

/** Google's title search is loose: the e-book's own title first, then the series name and volume. */
export function searchesFor(title: string, author: string): string[] {
  const out = [`intitle:"${clean(title)}"` + (author ? ` inauthor:"${clean(author)}"` : '')];
  const p = parseVolume(title);
  if (p) out.push(`intitle:"${clean(noArticle(p.base))}" "Vol. ${p.volume}"`);
  return out;
}

export function openLibraryQuery(title: string): string {
  const p = parseVolume(title);
  return noArticle(p ? `${p.base} ${p.volume}` : title);
}

const DAY = 24 * 3600 * 1000;

/**
 * The paperback's ISBN-13 when `isbn13` is an e-book's, else ''. Each ISBN is checked once on
 * this device; an e-book without a paperback again after a month (a pre-order's can turn up later).
 */
export async function paperbackFor(isbn13: string, author = ''): Promise<string> {
  const key = `paperback1:${isbn13}`;
  const cached = (await getLookup(key)) as unknown as { at?: number; print?: string; ebook?: boolean } | undefined;
  if (cached?.at && (cached.print || !cached.ebook || Date.now() - cached.at < 30 * DAY)) return cached.print ?? '';
  let print = '';
  let ebook = false;
  try {
    const [found] = await google(`isbn:${isbn13}`, 1);
    ebook = !!found && isEbook(found);
    if (found && ebook && found.volumeInfo?.title) {
      const title = found.volumeInfo.title;
      const by = author || found.volumeInfo.authors?.[0] || '';
      for (const q of searchesFor(title, by)) {
        print = pickPrint(found, await google(q));
        if (print) break;
      }
      if (!print) print = pickFromOpenLibrary(title, isbn13, await openLibrary(openLibraryQuery(title)));
    }
  } catch {
    return ''; // Offline or out of quota: try again another time.
  }
  await putLookup({ isbn: key, metadata: null, sources: [], at: Date.now(), print, ebook } as never);
  return print;
}
