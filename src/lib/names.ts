/** People you lend to and borrow from (issue #12). */
import { fold } from './search';
import type { Book } from './types';

const MAX = 8;

/**
 * Names to offer: whoever has one of your books or lent you one right now (latest first),
 * then your friends. Past loans don't count. `typed` narrows the list (an exact match hides).
 */
export function knownNames(
  books: Pick<Book, 'lent_to' | 'lent_since' | 'borrowed_from' | 'borrowed_since' | 'returned_on'>[],
  friendNames: string[],
  typed = '',
): string[] {
  const dated: [string, string][] = [];
  for (const b of books) {
    if (b.lent_to.trim()) dated.push([b.lent_to.trim(), b.lent_since]);
    if (b.borrowed_from.trim() && !b.returned_on) dated.push([b.borrowed_from.trim(), b.borrowed_since]);
  }
  dated.sort((a, b) => b[1].localeCompare(a[1]));
  const seen = new Map<string, string>();
  for (const name of [...dated.map(([n]) => n), ...friendNames.map((n) => n.trim())]) {
    if (name && !seen.has(fold(name))) seen.set(fold(name), name);
  }
  const q = fold(typed.trim());
  return [...seen.entries()].filter(([key]) => !q || (key.includes(q) && key !== q)).map(([, name]) => name).slice(0, MAX);
}
