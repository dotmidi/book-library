/**
 * The painted spines, kept on the device. Painting them means decoding every cover, which on a phone
 * with a big library takes seconds; a later visit with the same books loads a few finished sheets instead.
 */
import type { ShelfBook } from './arrange';
import type { Look } from './paint';

const STORE = 'shelf-sheets-1';
const ORIGIN = 'https://shelf.sheets/';
/** Raise this when spines are painted differently, so older sheets aren't shown. */
const PAINT = 2;

export interface Cell {
  atlas: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Kept {
  cells: (Cell | undefined)[];
  looks: (Look | undefined)[];
  /** Width and height once each cover's shape was known. */
  sizes: [number, number][];
  /** Which spines were painted with their cover (a cover found later still needs painting). */
  covered: boolean[];
  /** Each sheet, ready for the graphics chip (which wants it upside down), and as it's stored. */
  sheets: { image: ImageBitmap; blob: Blob }[];
}

/** Everything a spine depends on; a change to any of it paints them all again. */
export function sheetsKey(items: ShelfBook[], quality: string): string {
  const parts = items.map((s) =>
    [s.book.id, s.book.cover_url, s.book.isbn13, s.medium, s.kind, s.title, s.volume, s.family, s.height, s.thickness, s.width, s.rightBound, s.book.authors, s.book.publisher].join('\u0001'),
  );
  return `${PAINT}-${quality}-${hash(parts.join('\u0002'))}`;
}

/** A short fingerprint of a long text (cyrb53). */
function hash(text: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

const folder = (scope: string) => `${ORIGIN}${encodeURIComponent(scope)}/`;

export async function loadSheets(scope: string, key: string): Promise<Kept | null> {
  try {
    const cache = await caches.open(STORE);
    const meta = await cache.match(`${folder(scope)}meta?v=${key}`);
    if (!meta) return null;
    const { cells, looks, sizes, covered, count } = await meta.json();
    const sheets = await Promise.all(
      Array.from({ length: count as number }, async (_, n) => {
        const res = await cache.match(`${folder(scope)}sheet${n}?v=${key}`);
        if (!res) throw new Error('missing sheet');
        const blob = await res.blob();
        return { image: await createImageBitmap(blob, { imageOrientation: 'flipY', premultiplyAlpha: 'none' }), blob };
      }),
    );
    return { cells: (cells as (Cell | null)[]).map((c) => c ?? undefined), looks: (looks as (Look | null)[]).map((l) => l ?? undefined), sizes, covered, sheets };
  } catch {
    return null;
  }
}

/** Keep these sheets for this library, in place of any older ones. Returns them as stored. */
export async function keepSheets(scope: string, key: string, kept: Omit<Kept, 'sheets'>, canvases: HTMLCanvasElement[]): Promise<Blob[]> {
  try {
    const pictures = await Promise.all(canvases.map((c) => new Promise<Blob | null>((done) => c.toBlob(done, 'image/webp', 0.92))));
    if (pictures.some((p) => !p)) return [];
    const cache = await caches.open(STORE);
    for (const req of await cache.keys()) if (req.url.startsWith(folder(scope))) await cache.delete(req);
    await Promise.all(pictures.map((p, n) => cache.put(`${folder(scope)}sheet${n}?v=${key}`, new Response(p))));
    const meta = { ...kept, count: canvases.length };
    await cache.put(`${folder(scope)}meta?v=${key}`, new Response(JSON.stringify(meta), { headers: { 'content-type': 'application/json' } }));
    return pictures as Blob[];
  } catch {
    /* full, or not allowed: they're painted again next time */
    return [];
  }
}
