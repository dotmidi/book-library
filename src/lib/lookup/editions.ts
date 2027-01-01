/**
 * Every edition of a book (#17), from Open Library: the ISBN leads to the book ("work"),
 * the work lists its editions. Used by the Editions shelf on the book page.
 */
import { isValidIsbn10, isValidIsbn13, isbn10to13 } from '../isbn';
import { languageName } from '../languages';
import { guessLanguage } from '../isbnRegion';
import { coverUrlFromId } from './openlibrary';
import { extractYear, pageCount } from './provider';
import { limits } from './limits';
import { LANGUAGE_ORDER } from './findByTitle';
import type { Book } from '../types';

export interface Edition {
  isbn13: string;
  isbn10: string;
  title: string;
  publisher: string;
  year: number | null;
  pages: number | null;
  language: string;
  cover_url: string;
  /** As Open Library writes it: "Paperback", "Hardcover", "eBook", "eAudiobook" … ('' when not known). */
  format: string;
}

interface OLEdition {
  title?: string;
  isbn_13?: string[];
  isbn_10?: string[];
  publishers?: string[];
  publish_date?: string;
  number_of_pages?: number;
  languages?: { key?: string }[];
  covers?: number[];
  physical_format?: string;
}

/**
 * What changes on a book when it's switched to this edition. The page count is always the new
 * edition's, so it's emptied when that isn't known (the old one's would be wrong); publisher,
 * year and language only change when the new edition has them.
 */
export function editionPatch(e: Edition): Partial<Book> {
  return {
    isbn13: e.isbn13,
    isbn10: e.isbn10,
    cover_url: e.cover_url,
    pages: e.pages || null,
    ...(e.publisher ? { publisher: e.publisher } : {}),
    ...(e.year ? { year: e.year } : {}),
    ...(e.language ? { language: e.language } : {}),
  };
}

export function mapEditions(entries: OLEdition[] | undefined): Edition[] {
  const seen = new Set<string>();
  const out: Edition[] = [];
  for (const e of entries ?? []) {
    const i13 = e.isbn_13?.find((x) => isValidIsbn13(x)) ?? '';
    const i10 = e.isbn_10?.find((x) => isValidIsbn10(x)) ?? '';
    const isbn13 = i13 || (i10 ? isbn10to13(i10) : '');
    // Without an ISBN an edition can't be told apart or switched to.
    if (!isbn13 || seen.has(isbn13)) continue;
    seen.add(isbn13);
    const format = (e.physical_format ?? '').trim();
    out.push({
      isbn13,
      isbn10: i10,
      title: e.title ?? '',
      publisher: e.publishers?.[0] ?? '',
      year: extractYear(e.publish_date),
      pages: pageCount(e.number_of_pages),
      // Not recorded: guessed from the ISBN (978-4… Japanese, 978-1… English).
      language: e.languages?.[0]?.key ? languageName(e.languages[0].key) : guessLanguage(isbn13),
      cover_url: coverUrlFromId(e.covers?.find((c) => c > 0)),
      format: format && format[0].toUpperCase() + format.slice(1),
    });
  }
  return out;
}

/** English, Turkish, Japanese, Dutch, then not known, then the rest; newest first within each. */
export function sortEditions(editions: Edition[]): Edition[] {
  const rank = (e: Edition) => {
    const i = LANGUAGE_ORDER.indexOf(e.language);
    return i >= 0 ? i : e.language ? LANGUAGE_ORDER.length + 1 : LANGUAGE_ORDER.length;
  };
  return [...editions].sort((a, b) => rank(a) - rank(b) || (b.year ?? 0) - (a.year ?? 0));
}

const cache = new Map<string, Promise<Edition[]>>();

/** Every edition with an ISBN of the book this ISBN belongs to; [] when Open Library doesn't know it. */
export function findEditions(isbn13: string): Promise<Edition[]> {
  if (!isbn13) return Promise.resolve([]);
  let p = cache.get(isbn13);
  if (!p) {
    p = (async () => {
      const ed = await limits.openLibrary.fetch(`https://openlibrary.org/isbn/${isbn13}.json`);
      if (!ed.ok) return [];
      const work = ((await ed.json()) as { works?: { key?: string }[] }).works?.[0]?.key;
      if (!work) return [];
      const res = await limits.openLibrary.fetch(`https://openlibrary.org${work}/editions.json?limit=100`);
      if (!res.ok) return [];
      return sortEditions(mapEditions(((await res.json()) as { entries?: OLEdition[] }).entries));
    })().catch(() => {
      cache.delete(isbn13);
      return [];
    });
    cache.set(isbn13, p);
  }
  return p;
}
