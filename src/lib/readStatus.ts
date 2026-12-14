/**
 * Reading status and read date (#2).
 *
 * The sheet column is `read_status`, never `status`: early sheets still have an
 * old, tagged `status` column (owned/lent/wishlist/gone) that the app ignores,
 * and tag-first column matching would otherwise take it over.
 */
import type { Book } from './types';
import { itemKind } from './categories';

export const READ_STATUSES = ['Read', 'Currently reading', 'Not read', 'Did not finish'] as const;
export type ReadStatus = (typeof READ_STATUSES)[number] | '';

/** Hand-typed values in English, Dutch and Turkish ("gelezen", "okundu", "dnf"…), folded and trimmed. */
const LOOSE: [RegExp, ReadStatus][] = [
  [/^(did not finish|didn'?t finish|dnf|abandoned|gestopt|niet uitgelezen|yarim kaldi|yarım kaldı|birakildi|bırakıldı)$/, 'Did not finish'],
  [/^(currently reading|reading|busy|bezig|aan het lezen|leest|okunuyor|okuyorum)$/, 'Currently reading'],
  [/^(not read|unread|to read|tbr|niet gelezen|ongelezen|nog lezen|okunmadi|okunmadı|okunacak)$/, 'Not read'],
  [/^(read|finished|done|yes|gelezen|uit|uitgelezen|okundu|okudum|bitti|evet)$/, 'Read'],
];

export function parseReadStatus(value: unknown): ReadStatus {
  const s = String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  if (!s) return '';
  for (const [re, status] of LOOSE) if (re.test(s)) return status;
  return '';
}

/**
 * The one rule for the read date: it only exists while the status is Read.
 * (Never filled in automatically; Did not finish gets no date either.)
 */
export function withReadRules<T extends Pick<Book, 'read_status' | 'date_read'>>(b: T): T {
  return b.read_status === 'Read' || !b.date_read ? b : { ...b, date_read: '' };
}

type StatusFields = Pick<Book, 'read_status' | 'wishlist' | 'category' | 'barcode' | 'isbn13'> & { borrowed_from?: string };

/** Things you read (books, manga, magazines…); CDs, records, DVDs and cassettes have no reading status. */
export function readable(b: Pick<Book, 'category' | 'barcode' | 'isbn13'>): boolean {
  const kind = itemKind(b);
  return kind === 'book' || kind === 'magazine';
}

/** Status that applies to an item: wishlist items (unless borrowed) and music ignore it everywhere. */
export function shownStatus(b: StatusFields): ReadStatus {
  return (b.wishlist && !b.borrowed_from) || !readable(b) ? '' : b.read_status;
}

/** "2026-03-01" → "1 Mar 2026" in the reader's own date style. */
export function formatDay(iso: string): string {
  const d = new Date(`${iso}T12:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Short read date for small spaces: "1 Dec" this year, "Dec 2025" before. */
export function formatDayShort(iso: string, today = new Date()): string {
  const d = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.getFullYear() === today.getFullYear()
    ? d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
    : d.toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
}

/** Statuses that get a badge on library tiles ("Not read" stays quiet). */
export const BADGE_STATUSES: ReadStatus[] = ['Currently reading', 'Read', 'Did not finish'];
