/**
 * Light novel or manga, for books that don't say so themselves (#21): category "Book", no note in
 * the title, a publisher that makes both. Open Library names its light novels ("薬屋のひとりごと 2
 * (light novel)"), so those ISBNs are asked there, a whole series in one request, and the answers
 * are kept on this device. The book in the sheet isn't changed.
 */
import { isValidIsbn13 } from '../isbn';
import { editionOf, knownKind, type EditionKind } from '../series';
import { getLookup, putLookup } from '../store/db';
import type { Book } from '../types';
import { limits } from './limits';

type Kind = Exclude<EditionKind, ''>;

const learned = $state<Record<string, EditionKind>>({});

/** What each of these books is. One that nothing tells is like the others of its series when those agree, else manga. */
export function kindsOf(books: Book[]): (b: Book) => Kind {
  const own = (b: Book): EditionKind => knownKind(b) || learned[b.isbn13] || '';
  const known = new Set(books.map(own).filter((k) => k));
  const rest: Kind = known.size === 1 && known.has('novel') ? 'novel' : 'manga';
  return (b) => own(b) || rest;
}

interface OLWork {
  title?: string;
  isbn?: string[];
}

/** Each ISBN's kind from Open Library's works: a work without the note is the manga; '' when it isn't there. */
export function mapKinds(isbns: string[], works: OLWork[]): Record<string, EditionKind> {
  return Object.fromEntries(
    isbns.map((isbn) => {
      const work = works.find((w) => w.isbn?.includes(isbn));
      return [isbn, !work ? '' : editionOf({ title: work.title ?? '' }) === 'novel' ? 'novel' : 'manga'];
    }),
  );
}

const DAY = 24 * 3600 * 1000;
const PER_REQUEST = 40;
const cacheKey = (isbn: string) => `kind1:${isbn}`;

async function ask(books: Book[]): Promise<void> {
  const open = [...new Set(books.filter((b) => !knownKind(b) && isValidIsbn13(b.isbn13) && !(b.isbn13 in learned)).map((b) => b.isbn13))];
  const todo: string[] = [];
  for (const isbn of open) {
    const c = (await getLookup(cacheKey(isbn))) as unknown as { kind?: EditionKind; at: number } | undefined;
    if (c?.kind !== undefined && Date.now() - c.at < (c.kind ? 90 : 7) * DAY) learned[isbn] = c.kind;
    else todo.push(isbn);
  }
  for (let i = 0; i < todo.length; i += PER_REQUEST) {
    const part = todo.slice(i, i + PER_REQUEST);
    const p = new URLSearchParams({ q: `isbn:(${part.join(' OR ')})`, fields: 'title,isbn', limit: '100' });
    const res = await limits.openLibrary.fetch(`https://openlibrary.org/search.json?${p}`);
    if (!res.ok) return;
    for (const [isbn, kind] of Object.entries(mapKinds(part, ((await res.json()) as { docs?: OLWork[] }).docs ?? []))) {
      learned[isbn] = kind;
      await putLookup({ isbn: cacheKey(isbn), metadata: null, sources: [], at: Date.now(), kind } as never);
    }
  }
}

/** Which of these Open Library knows as light novels, whatever their category says. */
export async function lightNovels(books: Book[]): Promise<Set<string>> {
  await learnKinds(books.map((b) => ({ ...b, category: '' })));
  return new Set(books.filter((b) => learned[b.isbn13] === 'novel').map((b) => b.id));
}

let queue: Promise<void> = Promise.resolve();

/** Looks up the books that don't say what they are; kindsOf() then knows. Offline: tried again next time. */
export function learnKinds(books: Book[]): Promise<void> {
  queue = queue.then(() => ask(books)).catch(() => undefined);
  return queue;
}
