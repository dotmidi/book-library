/**
 * A short description of a book ("what it's about") by ISBN: Google Books first,
 * then Open Library. Found summaries are saved in the sheet by the caller; here we only
 * remember on this device that a book had none, so it isn't asked again every visit.
 */
import { config } from '../config';
import { getLookup, putLookup } from '../store/db';
import { limits } from './limits';

const DAY = 24 * 3600 * 1000;
const inFlight = new Map<string, Promise<string>>();

/** Library records quote their summaries and say where they come from: '"A story."--Provided by publisher.' */
const QUOTED = /^"([\s\S]+)"\s*--\s*([^"\n]{0,40})$/;
const PUBLISHER = /^(?:|provided by (?:the )?publisher|from publisher|publisher(?:'s description)?|(?:page \d+ of |back )cover|amazon\.com)\.?$/i;
/** Quoted from the book's own small print: not what it's about. */
const SMALL_PRINT = /^(?:colophon|t\.?\s?p\.?|title page|copyright page|verso)/i;

export function withoutSource(text: string): string {
  const m = QUOTED.exec(text);
  if (!m) return text.replace(/\s*--\s*$/, '');
  if (SMALL_PRINT.test(m[2])) return '';
  // A review's quote keeps its name: '"A triumph."--The Guardian'.
  return PUBLISHER.test(m[2].trim()) ? m[1].trim() : text;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** Descriptions come as light HTML or Markdown-ish text: keep paragraphs and line breaks, drop the rest. */
export function cleanSummary(raw: string): string {
  return withoutSource(
    raw
      .replace(/\r\n?/g, '\n')
      // Open Library: everything after a "---" line is a list of related editions ("See also").
      .split(/\n\s*-{3,}\s*(?:\n|$)/)[0]
      .replace(/<\s*br\s*\/?>/gi, '\n')
      .replace(/<\/\s*(p|div|li)\s*>/gi, '\n\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
        if (e[0] === '#') {
          const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
          return Number.isFinite(n) ? String.fromCodePoint(n) : m;
        }
        return ENTITIES[e.toLowerCase()] ?? m;
      })
      // Open Library's source notes: "([source][1])", "[Source][1]", "([source](https://…))", and "[1]: https://…" lines.
      .replace(/\s*\(?\[[^\]]*\]\[\d+\]\)?/g, '')
      .replace(/\s*\(\[[^\]]*\]\([^)]*\)\)/g, '')
      .replace(/^\s*\[\d+\]:\s*\S+\s*$/gm, '')
      .replace(/[ \t]+/g, ' ')
      .replace(/ *\n */g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim(),
  );
}

interface GBItem {
  selfLink?: string;
  volumeInfo?: { description?: string; industryIdentifiers?: { identifier: string }[] };
}

async function fromGoogle(isbn13: string): Promise<string> {
  const key = config.booksApiKey ? `&key=${config.booksApiKey}` : '';
  const res = await limits.googleBooks.fetch(`https://www.googleapis.com/books/v1/volumes?q=isbn:${isbn13}&maxResults=5${key}`);
  if (!res.ok) return '';
  const items = ((await res.json()) as { items?: GBItem[] }).items ?? [];
  const mine = items.filter((i) => i.volumeInfo?.industryIdentifiers?.some((x) => x.identifier.replace(/-/g, '') === isbn13));
  const pool = mine.length ? mine : items.slice(0, 1);
  const found = pool.map((i) => i.volumeInfo?.description).find(Boolean);
  if (found) return found;
  // Search results sometimes leave the description out; the volume itself may have it.
  const self = pool[0]?.selfLink;
  if (!self) return '';
  const v = await limits.googleBooks.fetch(`${self}${key ? `?key=${config.booksApiKey}` : ''}`);
  return v.ok ? (((await v.json()) as GBItem).volumeInfo?.description ?? '') : '';
}

type OLText = string | { value?: string } | undefined;
const olText = (d: OLText) => (typeof d === 'string' ? d : (d?.value ?? ''));

async function fromOpenLibrary(isbn13: string): Promise<string> {
  const res = await limits.openLibrary.fetch(`https://openlibrary.org/isbn/${isbn13}.json`);
  if (!res.ok) return '';
  const edition = (await res.json()) as { description?: OLText; works?: { key: string }[] };
  if (cleanSummary(olText(edition.description))) return olText(edition.description);
  const work = edition.works?.[0]?.key;
  if (!work) return '';
  const w = await limits.openLibrary.fetch(`https://openlibrary.org${work}.json`);
  return w.ok ? olText(((await w.json()) as { description?: OLText }).description) : '';
}

/** The summary for this ISBN, or '' if no source has one (then asked again after a week). */
export function findSummary(isbn13: string): Promise<string> {
  if (!isbn13) return Promise.resolve('');
  const key = `summary1:${isbn13}`;
  let p = inFlight.get(key);
  if (!p) {
    p = (async () => {
      const cached = (await getLookup(key)) as unknown as { at?: number } | undefined;
      if (cached?.at && Date.now() - cached.at < 7 * DAY) return '';
      let text = '';
      let asked = true;
      try {
        // Google has a daily limit: without it, Open Library may still know.
        text = cleanSummary(await fromGoogle(isbn13).catch(() => ((asked = false), '')));
        // Nothing, or only a line (sometimes another product's, like "Widescreen edition - DVD"): ask Open Library too.
        if (text.length < 80) {
          const ol = cleanSummary(await fromOpenLibrary(isbn13));
          if (ol.length > text.length) text = ol;
        }
      } catch {
        inFlight.delete(key); // offline or a source is down: try again next time it's asked for
        return '';
      }
      if (!text && !asked) inFlight.delete(key);
      else if (!text) await putLookup({ isbn: key, metadata: null, sources: [], at: Date.now() } as never);
      return text;
    })();
    inFlight.set(key, p);
  }
  return p;
}

/** A summary worth offering a translation for: in another script, or the book isn't in English. */
export function isForeign(summary: string, language: string): boolean {
  if (!summary) return false;
  if (/[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u.test(summary)) return true;
  return !!language && language !== 'English';
}

/**
 * Google Translate (app or site) with the summary filled in, into English.
 * Very long text is cut so the link stays short enough for phones to open.
 */
export function translateLink(text: string, max = 6000): string {
  let s = text;
  while (encodeURIComponent(s).length > max) s = s.slice(0, Math.floor(s.length * 0.9));
  return `https://translate.google.com/?sl=auto&tl=en&op=translate&text=${encodeURIComponent(s)}`;
}
