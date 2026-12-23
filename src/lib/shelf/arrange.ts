/**
 * What stands where in the 3D bookcase: which books, in what order, and how big each one is.
 * Sizes are in centimetres. Real sizes are almost never known, so they come from the kind of
 * book and its page count (or a typical count when that's missing too).
 */
import type { Book } from '../types';
import { defaultCategory, itemKind } from '../categories';
import { groupSeries, parseVolume, seriesKey } from '../series';

export interface ShelfBook {
  book: Book;
  /** A book; a CD case or a record, each on its own ledge on the wall; another case (DVD, cassette). */
  medium: 'book' | 'cd' | 'box' | 'record';
  /** "Manga", "Novel"… each kind has its own shelves. */
  kind: string;
  /** What the spine says: the series name, or the book's title. */
  title: string;
  /** Volume number on the spine ('' when it isn't part of a series). */
  volume: string;
  /** Books of one series share this, so their spines share a design. */
  family: string;
  height: number;
  thickness: number;
  /** Cover width; corrected once the cover's own shape is known. */
  width: number;
  /** Opens from the other side (manga, Japanese books): the front cover is left of the spine. */
  rightBound: boolean;
}

interface Kind {
  height: number;
  width: number;
  pages: number;
  /** Centimetres per page, and for the cover. */
  perPage: number;
  cover: number;
}
const KINDS: Record<string, Kind> = {
  manga: { height: 19, width: 12.7, pages: 190, perPage: 0.0078, cover: 0.12 },
  comic: { height: 25.8, width: 16.8, pages: 160, perPage: 0.0075, cover: 0.15 },
  novel: { height: 20.3, width: 13.2, pages: 300, perPage: 0.0062, cover: 0.15 },
  artbook: { height: 28, width: 21, pages: 160, perPage: 0.009, cover: 0.4 },
  magazine: { height: 27.5, width: 21, pages: 90, perPage: 0.006, cover: 0.05 },
};
const OTHER: Kind = { height: 21, width: 13.8, pages: 280, perPage: 0.0065, cover: 0.2 };

/** A steady number in 0..1 for a text: the same book always looks the same. */
export function seeded(text: string, salt = 0): number {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h ^= h >>> 15;
  h = Math.imul(h, 2246822507);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

/** Some sources list a preview's handful of pages as the page count. */
const real = (pages: number | null) => !!pages && pages >= 40;

const median = (n: number[]) => [...n].sort((a, b) => a - b)[Math.floor(n.length / 2)];

/** From top to bottom: records, CDs and other music, then books by kind (the biggest first), series by name in volume order. */
export function arrange(books: Book[]): ShelfBook[] {
  const mine = books.filter((b) => ['book', 'magazine'].includes(itemKind(b)));
  const music = books.filter((b) => itemKind(b) in MUSIC);
  const groups = groupSeries(mine);
  const rows = mine.map((book) => {
    const p = parseVolume(book.title);
    const group = p ? groups.get(seriesKey(p.base)) : undefined;
    const inSeries = !!p && !!group?.confirmed;
    const kind = defaultCategory(book);
    const title = inSeries ? group!.name : book.title || book.isbn13;
    return { book, kind, title, p: inSeries ? p : null, family: `${kind}:${seriesKey(title) || book.id}` };
  });

  const perKind = new Map<string, number>();
  const pagesOf = new Map<string, number[]>();
  for (const r of rows) {
    perKind.set(r.kind, (perKind.get(r.kind) ?? 0) + 1);
    if (real(r.book.pages)) pagesOf.set(r.family, [...(pagesOf.get(r.family) ?? []), r.book.pages!]);
  }

  rows.sort(
    (a, b) =>
      perKind.get(b.kind)! - perKind.get(a.kind)! ||
      a.kind.localeCompare(b.kind) ||
      a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' }) ||
      (a.p?.volume ?? 0) - (b.p?.volume ?? 0) ||
      a.book.title.localeCompare(b.book.title),
  );

  const onShelves = rows.map(({ book, kind, title, p, family }): ShelfBook => {
    const k = KINDS[kind.toLowerCase()] ?? OTHER;
    // A missing page count: like the other volumes of the series, else typical for the kind.
    const known = pagesOf.get(family);
    const usual = known ? median(known) : 0;
    const pages = real(book.pages) && book.pages! > usual * 0.5 ? book.pages! : (usual || k.pages * (0.85 + 0.3 * seeded(family, 1)));
    // Publishers differ a little in size; volumes of one series don't.
    const scale = 0.965 + 0.07 * seeded(family, 2);
    return {
      book,
      medium: 'book',
      kind,
      title,
      volume: p ? (p.to ? `${p.volume}-${p.to}` : String(p.volume)) : '',
      family,
      height: k.height * scale,
      width: k.width * scale,
      thickness: Math.min(7, Math.max(0.6, k.cover + pages * k.perPage)),
      rightBound: kind.toLowerCase() === 'manga' || (book.language === 'Japanese' && kind !== 'Artbook'),
    };
  });
  return [...arrangeMusic(music), ...onShelves];
}

const MUSIC: Record<string, { medium: ShelfBook['medium']; height: number; width: number; thickness: number }> = {
  record: { medium: 'record', height: 31.4, width: 31.4, thickness: 0.35 },
  cd: { medium: 'cd', height: 12.5, width: 14.2, thickness: 1.04 },
  dvd: { medium: 'box', height: 19, width: 13.5, thickness: 1.4 },
  cassette: { medium: 'box', height: 10.9, width: 7, thickness: 1.7 },
};

/** Records, then CDs, then the rest: by artist, then oldest first. */
function arrangeMusic(items: Book[]): ShelfBook[] {
  const order = Object.keys(MUSIC);
  const text = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
  return items
    .map((book) => ({ book, type: itemKind(book), kind: defaultCategory(book) }))
    .sort(
      (a, b) =>
        order.indexOf(a.type) - order.indexOf(b.type) ||
        text(a.kind, b.kind) ||
        text(a.book.authors[0] ?? '', b.book.authors[0] ?? '') ||
        (a.book.year ?? 9999) - (b.book.year ?? 9999) ||
        text(a.book.title, b.book.title),
    )
    .map(({ book, type, kind }) => ({
      book,
      kind,
      title: book.title || book.barcode,
      volume: '',
      family: `${kind}:${book.id}`,
      ...MUSIC[type],
      rightBound: false,
    }));
}

/** A grid on the wall. Smaller than life, so a few fit side by side over the bookcase. */
export interface Wall {
  columns: number;
  rows: number;
  /** How wide and high one of them is there. */
  size: number;
  high: number;
}
/** The records' grid, and below it the CDs'. */
export type Walls = Record<'record' | 'cd', Wall>;
const WALL_GAP = 2.5;

/** Records and CDs hang over the bookcase, their front towards you. */
export const hangs = (s: ShelfBook): s is ShelfBook & { medium: keyof Walls } => s.medium === 'record' || s.medium === 'cd';

function grid(count: number, inner: number, [wide, middle, narrow]: [number, number, number], shape: number): Wall {
  const columns = inner > 80 ? wide : inner > 50 ? middle : narrow;
  const size = (inner + 5 - WALL_GAP * (columns - 1)) / columns;
  return { columns, rows: Math.ceil(count / columns), size, high: size * shape };
}

export interface Place {
  /** Which shelf, or for a record or CD which row of its grid. */
  shelf: number;
  /** Left edge, from the shelf's left side; on the wall its middle, from the middle of the wall. */
  x: number;
  /** Leaning against its neighbour, in radians. */
  lean: number;
}
export interface ShelfRow {
  /** The kind starting on this shelf (for its label), '' when it continues the one above. */
  label: string;
  /** Room for the tallest book on it. */
  height: number;
  /** Where each letter starts, and the one the shelf starts with. */
  letters: { text: string; x: number }[];
}

/** The letter an item is filed under: '#' for a number, accents left out. */
export function letterOf(s: ShelfBook): string {
  const name = s.medium === 'book' ? s.title : (s.book.authors[0] ?? '');
  const first = /[\p{L}\p{N}]/u.exec(name.normalize('NFKD'))?.[0] ?? '';
  return /\p{N}/u.test(first) ? '#' : first.toUpperCase();
}

/** Room for books between two posts of the bookcase (cm). */
export const BAY = 32;

/** Records and CDs in grids `inner` cm wide; the rest fills the bookcase's bays from left to right, every kind in a new one. */
export function place(items: ShelfBook[], inner: number): { places: Place[]; rows: ShelfRow[]; walls: Walls } {
  const places: Place[] = [];
  const rows: ShelfRow[] = [];
  let x = 0;
  let kind = '';
  const start = 0.6;
  const count = { record: 0, cd: 0 };
  for (const s of items) if (hangs(s)) count[s.medium]++;
  const walls: Walls = { record: grid(count.record, inner, [4, 3, 2], 1), cd: grid(count.cd, inner, [7, 5, 3], MUSIC.cd.height / MUSIC.cd.width) };
  const hung = { record: 0, cd: 0 };
  items.forEach((s, i) => {
    const fresh = s.kind !== kind;
    if (hangs(s)) {
      const { columns, size } = walls[s.medium];
      const n = hung[s.medium]++;
      // The row that isn't full is the top one, in the middle.
      const first = count[s.medium] % columns || columns;
      const top = n < first;
      const nth = top ? n : (n - first) % columns;
      places.push({ shelf: top ? 0 : 1 + Math.floor((n - first) / columns), x: (nth - ((top ? first : columns) - 1) / 2) * (size + WALL_GAP), lean: 0 });
      return;
    }
    if (fresh || x + s.thickness > BAY - 0.4) {
      rows.push({ label: fresh ? s.kind : '', height: 0, letters: [] });
      kind = s.kind;
      x = start;
    }
    const row = rows[rows.length - 1];
    row.height = Math.max(row.height, s.height);
    const text = letterOf(s);
    if (text && row.letters.at(-1)?.text !== text) row.letters.push({ text, x });
    const next = items[i + 1];
    const last = !next || next.kind !== s.kind || x + s.thickness + next.thickness > BAY - 0.4;
    // The last one leans when there's room: nothing holds it up.
    const prev = items[i - 1];
    const lean = last && x > start && prev && Math.abs(prev.height - s.height) < 3 ? 0.13 : 0;
    const foot = lean ? s.height * Math.sin(lean) : 0;
    const fits = lean > 0 && x + foot + s.thickness + 2 < BAY;
    places.push({ shelf: rows.length - 1, x: x + (fits ? foot : 0), lean: fits ? lean : 0 });
    x += s.thickness + 0.04;
  });
  return { places, rows, walls };
}
