/**
 * The same volume in the other languages you collect a series in (#17): your Japanese
 * よふかしのうた Vol. 1 next to your English Call of the Night Vol. 1. Open Library keeps
 * translations apart, so series are matched through AniList, which knows a series by its
 * Japanese, romaji and English names (the same facts the series shelf uses, cached).
 * A volume you own comes back as your book; one you don't, as the edition the series shelf
 * found online for that language (My Dress-Up Darling Vol. 1 → その着せ替え人形は恋をする 1).
 */
import { isValidIsbn13, isbn13to10 } from '../isbn';
import { groupSeries, seriesOf, type EditionKind, type SeriesGroup } from '../series';
import type { Book } from '../types';
import { kindsOf, learnKinds } from './bookKind.svelte';
import type { Edition } from './editions';
import { pickCandidate, seriesFacts, type SeriesFacts } from './seriesInfo';

/** The first author most of a series' volumes share (as on the series shelf). */
function groupAuthor(g: SeriesGroup): string {
  const counts = new Map<string, number>();
  for (const b of [...g.volumes.values()].flat()) if (b.authors[0]) counts.set(b.authors[0], (counts.get(b.authors[0]) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
}

const groupLanguage = (g: SeriesGroup) => [...g.volumes.values()].flat().find((b) => b.language)?.language || 'English';
const groupBooks = (g: SeriesGroup) => [...g.volumes.values()].flat();

const facts = (g: SeriesGroup, kind: EditionKind): Promise<SeriesFacts | null> =>
  seriesFacts(g.name, groupLanguage(g), groupAuthor(g), kind).catch(() => null);

async function aniListId(g: SeriesGroup, kind: EditionKind): Promise<number | null> {
  const f = await facts(g, kind);
  return f ? (pickCandidate(f.candidates, g.name, kind === 'novel', groupAuthor(g))?.id ?? null) : null;
}

export interface Translations {
  /** This volume in another language, already in your library. */
  yours: Book[];
  /** This volume in another language you collect the series in, not in your library yet. */
  editions: Edition[];
}

/** This volume in the other languages you have the series in (nothing when it isn't a series volume). */
export async function translationsOf(book: Book, books: Book[]): Promise<Translations> {
  const none: Translations = { yours: [], editions: [] };
  const here = seriesOf(book, books);
  if (!here) return none;
  const lang = book.language || 'English';
  const others = [...groupSeries(books).values()].filter((g) => g.key !== here.group.key && groupLanguage(g) !== lang);
  if (!others.length) return none;
  // A light novel's translations are light novels, a manga's are manga.
  await learnKinds([book, ...groupBooks(here.group), ...others.flatMap(groupBooks)]);
  const kind = kindsOf(groupBooks(here.group))(book);
  const id = await aniListId(here.group, kind);
  if (id === null) return none;
  const out: Translations = { yours: [], editions: [] };
  for (const g of others) {
    const kindOf = kindsOf(groupBooks(g));
    if (!groupBooks(g).some((b) => kindOf(b) === kind) || (await aniListId(g, kind)) !== id) continue;
    const owned = g.volumes.get(here.volume)?.filter((b) => kindOf(b) === kind);
    if (owned?.length) {
      out.yours.push(...owned);
      continue;
    }
    const found = new Map((await facts(g, kind))?.volumes ?? []).get(here.volume);
    if (!found || !isValidIsbn13(found.isbn13)) continue;
    const year = Number(found.published.slice(0, 4));
    out.editions.push({
      isbn13: found.isbn13,
      isbn10: isbn13to10(found.isbn13),
      title: found.title,
      publisher: '',
      year: year || null,
      pages: null,
      language: groupLanguage(g),
      cover_url: found.cover,
      format: '',
    });
  }
  return out;
}
