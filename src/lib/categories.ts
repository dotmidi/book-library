/** Built-in categories offered on the edit form. Anything else can be typed. */
export const CATEGORIES = ['Book', 'Novel', 'Manga', 'Comic', 'Artbook', 'Magazine', 'Non-fiction', "Children's", 'Poetry', 'CD', 'Vinyl', 'Other'];

/** Magazines and newspapers: an ISSN in the EAN-13 "977" range. */
export function isMagazineCode(barcode: string | undefined): boolean {
  return /^977\d{10}$/.test(barcode ?? '');
}

/**
 * The category something gets automatically when it has none: "Book" for anything
 * with an ISBN (or added by hand), "Magazine" for a 977 barcode, "CD" for other
 * product barcodes (music; MusicBrainz says Vinyl/Cassette/DVD when it knows).
 */
export function defaultCategory(b: { barcode?: string; isbn13?: string; category?: string }): string {
  if (b.category?.trim()) return b.category.trim();
  if (b.isbn13) return 'Book';
  if (isMagazineCode(b.barcode)) return 'Magazine';
  if (b.barcode) return 'CD';
  return 'Book';
}

/** Categories whose covers are square (a CD case, a record sleeve). */
const SQUARE = new Set(['cd', 'vinyl', 'music', 'lp', 'record', 'single', 'ep']);

/** Music items: a product barcode instead of an ISBN, or a music category. Their covers are square. */
export function isMusic(b: { barcode?: string; isbn13?: string; category?: string }): boolean {
  const cat = (b.category ?? '').trim().toLowerCase();
  if (/dvd|blu-?ray|cassette|magazine/.test(cat) || isMagazineCode(b.barcode)) return false; // tall cases and magazines
  return (!!b.barcode && !b.isbn13) || SQUARE.has(cat);
}

/** What kind of thing an item is, for counts like "87 books · 21 CDs". */
export type ItemKind = 'book' | 'magazine' | 'cd' | 'record' | 'dvd' | 'cassette';
export const ITEM_KINDS: ItemKind[] = ['book', 'magazine', 'cd', 'record', 'dvd', 'cassette'];

export function itemKind(b: { barcode?: string; isbn13?: string; category?: string }): ItemKind {
  const cat = (b.category ?? '').trim().toLowerCase();
  if (/magazine|tijdschrift|dergi/.test(cat) || isMagazineCode(b.barcode)) return 'magazine';
  if (/vinyl|^lp$|record|^single$|^ep$/.test(cat)) return 'record';
  if (/dvd|blu-?ray/.test(cat)) return 'dvd';
  if (/cassette/.test(cat)) return 'cassette';
  if (cat === 'cd' || cat === 'music' || (!!b.barcode && !b.isbn13)) return 'cd';
  return 'book';
}

export function countKinds(items: { barcode?: string; isbn13?: string; category?: string }[]): Record<ItemKind, number> {
  const out: Record<ItemKind, number> = { book: 0, magazine: 0, cd: 0, record: 0, dvd: 0, cassette: 0 };
  for (const b of items) out[itemKind(b)]++;
  return out;
}
