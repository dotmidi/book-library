/** Wishlist categories (issue #11), picked by hand on a wishlist item's page. */
import type { Book } from './types';

export const WISH_GROUPS = ['Ongoing series', 'Finished series', 'Individual volumes', 'Misc'] as const;
export type WishGroup = (typeof WISH_GROUPS)[number] | '';

/** A sheet value as one of the categories ('' when empty or unknown). */
export function parseWishGroup(value: unknown): WishGroup {
  const s = String(value ?? '').trim().toLowerCase();
  return WISH_GROUPS.find((g) => g.toLowerCase() === s) ?? '';
}

/** Books by category, in the fixed order, with not-yet-sorted ones last; empty categories are left out. */
export function byWishGroup<T extends Pick<Book, 'wish_group'>>(books: T[]): { group: WishGroup; books: T[] }[] {
  return [...WISH_GROUPS, '' as const]
    .map((group) => ({ group, books: books.filter((b) => parseWishGroup(b.wish_group) === group) }))
    .filter((g) => g.books.length);
}
