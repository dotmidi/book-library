/**
 * Which volume an ISBN no source knows probably is, so the card can suggest it (Şifacı Günceleri
 * 1 and 5–9 are in no catalogue the app can ask):
 *  - publishers often number volumes printed together in a row: volume 5 is 978-625-6187-46-7,
 *    volume 6 is 978-625-6187-47-4;
 *  - else the first volume you don't have of the series you scanned last in the same language.
 */
import { guessLanguage } from '../isbnRegion';
import { isValidIsbn13 } from '../isbn';
import { groupSeries, parseVolume, seriesKey, type SeriesGroup } from '../series';
import type { Book } from '../types';

export interface VolumeGuess {
  /** The series' key in groupSeries(). */
  key: string;
  volume: number;
}

const NEAR = 3;
/** The number without its check digit: consecutive ISBNs are 1 apart. */
const core = (isbn13: string) => Number(isbn13.slice(0, 12));
const owned = (g: SeriesGroup, n: number) => !!g.volumes.get(n)?.some((b) => !b.wishlist);

/** The first volume of a series you don't own yet. */
export function firstMissing(g: SeriesGroup): number {
  let n = 1;
  while (owned(g, n)) n++;
  return n;
}

/** `added`: what was just scanned and saved, newest first. */
export function guessVolume(isbn13: string, books: Book[], added: Book[] = []): VolumeGuess | null {
  const groups = groupSeries(books);
  let best: (VolumeGuess & { away: number }) | null = null;
  for (const g of groups.values()) {
    if (!g.confirmed) continue;
    for (const [n, list] of g.volumes) {
      for (const b of list) {
        if (!isValidIsbn13(b.isbn13)) continue;
        const d = core(isbn13) - core(b.isbn13);
        const away = Math.abs(d);
        if (!away || away > NEAR || n + d < 1 || owned(g, n + d) || (best && best.away <= away)) continue;
        best = { key: g.key, volume: n + d, away };
      }
    }
  }
  if (best) return { key: best.key, volume: best.volume };
  const language = guessLanguage(isbn13);
  for (const b of language ? added : []) {
    const p = b.language === language ? parseVolume(b.title) : null;
    const g = p ? groups.get(seriesKey(p.base)) : undefined;
    if (g?.confirmed) return { key: g.key, volume: firstMissing(g) };
  }
  return null;
}
