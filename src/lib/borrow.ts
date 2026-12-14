/**
 * Borrowed books (#13). A book borrowed off your wishlist keeps its wishlist mark, so it goes
 * back on the wishlist once you've given it back; while you have it, it's in your collection.
 */
import type { Book } from './types';

type BorrowFields = Pick<Book, 'wishlist' | 'borrowed_from' | 'returned_on'>;

/** Someone else's book you have right now. */
export const borrowedNow = (b: BorrowFields) => !!b.borrowed_from && !b.returned_on;

/** Shown on the wishlist. */
export const onWishlist = (b: BorrowFields) => b.wishlist && !borrowedNow(b);

/** Shown in your collection: what you own, and what you've borrowed and still have. */
export const inCollection = (b: BorrowFields) => borrowedNow(b) || (!b.wishlist && !b.returned_on);

/** Not in your collection: on the wishlist, or given back. Such a book is never added a second time. */
export const notHere = (b: BorrowFields) => !inCollection(b);

/** A wishlist item you buy is simply yours: borrowing details go. */
export const BOUGHT: Partial<Book> = { wishlist: false, wish_group: '', borrowed_from: '', borrowed_since: '', returned_on: '' };
