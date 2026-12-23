/**
 * Covers for the 3D bookcase. A 3D picture may only use images whose site allows it; Google Books
 * and Discogs don't, so a cover saved from there is looked up elsewhere: Amazon, Penguin Random
 * House (who also carry many manga publishers), Open Library and Apple Books by ISBN, then
 * another edition of the same book.
 */
import type { Book } from '../types';
import { isbn13to10 } from '../isbn';
import { isMusic } from '../categories';
import { albumCover } from '../lookup/tracks';
import { amazonCoverUrl, appleCover, editionIsbns, sharpCover } from '../lookup/covers';

const CLOSED = /(^|\.)(google\.com|googleusercontent\.com|discogs\.com)$/;
const PENGUIN = 'https://images.penguinrandomhouse.com/cover/';

const byIsbn = (isbn13: string, isbn10 = '') => {
  const i10 = isbn10 || (isbn13.startsWith('978') ? isbn13to10(isbn13) : '');
  return [i10 && amazonCoverUrl(i10), isbn13 && PENGUIN + isbn13].filter(Boolean);
};

export function artUrls(b: Pick<Book, 'cover_url' | 'isbn13' | 'isbn10'>): string[] {
  const urls: string[] = [];
  try {
    if (b.cover_url && !CLOSED.test(new URL(b.cover_url).hostname)) {
      // The Cover Art Archive also has a larger size than the one saved.
      if (/coverartarchive\.org\/.*\/front-250$/.test(b.cover_url)) urls.push(b.cover_url.replace(/250$/, '500'));
      urls.push(sharpCover(b.cover_url));
    }
  } catch {
    /* not a web address */
  }
  urls.push(...byIsbn(b.isbn13, b.isbn10));
  if (b.isbn13) urls.push(`https://covers.openlibrary.org/b/isbn/${b.isbn13}-L.jpg?default=false`);
  return [...new Set(urls)];
}

/**
 * The installed app keeps the covers the rest of the app shows, in a form 3D can't use. Its own
 * address keeps 3D's copy apart from those.
 */
export function apart(url: string): string {
  return new URL(url).hostname === 'covers.openlibrary.org' ? `${url}${url.includes('?') ? '&' : '?'}for=3d` : url;
}

async function get(address: string, signal: AbortSignal): Promise<Blob | null> {
  const url = apart(address);
  // The browser may hold a copy from the covers page that 3D can't use: then ask the site again.
  for (const cache of ['default', 'reload'] as const) {
    try {
      const res = await fetch(url, { mode: 'cors', referrerPolicy: 'no-referrer', cache, signal });
      return res.ok ? await res.blob() : null;
    } catch {
      if (signal.aborted) return null;
    }
  }
  return null;
}

/** "Cover Coming Soon" and the like: light grey all over, without any colour. */
export function isPlaceholder(rgba: ArrayLike<number>): boolean {
  let light = 0;
  let coloured = 0;
  const n = rgba.length / 4;
  for (let i = 0; i < rgba.length; i += 4) {
    const max = Math.max(rgba[i], rgba[i + 1], rgba[i + 2]);
    if (max - Math.min(rgba[i], rgba[i + 1], rgba[i + 2]) > 30) coloured++;
    if (max > 195) light++;
  }
  return coloured / n < 0.02 && light / n > 0.85;
}

function looksEmpty(img: ImageBitmap): boolean {
  const c = document.createElement('canvas');
  c.width = 40;
  c.height = 60;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, 40, 60);
  return isPlaceholder(ctx.getImageData(0, 0, 40, 60).data);
}

type Art = { blob: Blob; aspect: number; size?: [number, number] };

// ---- Kept on the device: after the first visit the shelf needs no internet for its covers. ----

const STORE = 'shelf-covers-1';
const ORIGIN = 'https://shelf.covers/';
/** Which library, which book, and what its cover was then: a new cover gets a new copy. */
const keyOf = (scope: string, b: Pick<Book, 'id' | 'cover_url' | 'isbn13'>) =>
  `${ORIGIN}${encodeURIComponent(scope)}/${encodeURIComponent(b.id)}?v=${encodeURIComponent(`${b.cover_url}|${b.isbn13}`)}`;
/** Sharp enough for a book held up close; the rest is only space on the device. */
const LONGEST = 1200;
let box: Promise<Cache> | undefined;
const shelfCache = () => (box ??= caches.open(STORE));

/** The kept cover, or 'none' when it was looked for less than a day ago and there wasn't one. */
async function stored(key: string): Promise<Art | 'none' | null> {
  try {
    const res = await (await shelfCache()).match(key);
    if (Date.now() - Number(res?.headers.get('x-no-cover') ?? 0) < 86_400_000) return 'none';
    const aspect = Number(res?.headers.get('x-aspect'));
    return res && aspect > 0 ? { blob: await res.blob(), aspect } : null;
  } catch {
    return null;
  }
}

async function keep(key: string, art: Art): Promise<void> {
  try {
    let { blob } = art;
    let size = art.size;
    if (!size) {
      const full = await createImageBitmap(blob);
      size = [full.width, full.height];
      full.close();
    }
    const scale = LONGEST / Math.max(...size);
    const [w, h] = [Math.round(size[0] * scale), Math.round(size[1] * scale)];
    if (scale < 1) {
      // The browser shrinks it away from the page's own work; drawing it once more is cheap.
      const img = await createImageBitmap(blob, { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' });
      const c = new OffscreenCanvas(w, h);
      c.getContext('2d')!.drawImage(img, 0, 0);
      img.close();
      blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.86 });
    }
    await (await shelfCache()).put(key, new Response(blob, { headers: { 'content-type': blob.type || 'image/jpeg', 'x-aspect': String(art.aspect) } }));
  } catch {
    /* full, or not allowed: it's only a copy */
  }
}

async function keepNone(key: string): Promise<void> {
  try {
    await (await shelfCache()).put(key, new Response('', { headers: { 'x-no-cover': String(Date.now()) } }));
  } catch {
    /* it's looked for again next time */
  }
}

/** Copies for books no longer in this library go. */
export async function forgetArt(scope: string, books: Pick<Book, 'id' | 'cover_url' | 'isbn13'>[]): Promise<void> {
  try {
    const cache = await shelfCache();
    const wanted = new Set(books.map((b) => keyOf(scope, b)));
    const folder = `${ORIGIN}${encodeURIComponent(scope)}/`;
    for (const req of await cache.keys()) if (req.url.startsWith(folder) && !wanted.has(req.url)) await cache.delete(req);
  } catch {
    /* nothing kept */
  }
}

async function firstOf(urls: string[], signal: AbortSignal): Promise<Art | null> {
  for (const url of urls) {
    const blob = await get(url, signal);
    if (signal.aborted) return null;
    if (!blob) continue;
    try {
      const img = await createImageBitmap(blob);
      const { width, height } = img;
      // "No cover" can also come back as a 1×1 picture.
      const usable = width > 10 && height > 10 && !(url.startsWith(PENGUIN) && looksEmpty(img));
      img.close();
      if (usable) return { blob, aspect: width / height, size: [width, height] };
    } catch {
      /* not a picture */
    }
  }
  return null;
}

/** The first usable cover, or null. */
export async function loadArt(b: Book, signal: AbortSignal, scope: string): Promise<Art | null> {
  const key = keyOf(scope, b);
  const kept = await stored(key);
  if (kept === 'none' || signal.aborted) return null;
  if (kept) return kept;
  let sure = true;
  const art = await findArt(b, signal, () => (sure = false));
  if (art) keep(key, art);
  else if (sure && !signal.aborted && navigator.onLine) keepNone(key);
  return art;
}

/** `failed` is called when a source couldn't be asked: "none" isn't certain then. */
async function findArt(b: Book, signal: AbortSignal, failed: () => void): Promise<Art | null> {
  let art = await firstOf(artUrls(b), signal);
  if (art || signal.aborted) return art;
  const apple = await (isMusic(b) ? albumCover(b) : appleCover(b.isbn13)).catch(() => (failed(), ''));
  if (apple) art = await firstOf([apple], signal);
  if (art || signal.aborted || isMusic(b)) return art;
  const others = await editionIsbns(b).catch(() => (failed(), []));
  return firstOf(others.flatMap((i) => byIsbn(i)), signal);
}
