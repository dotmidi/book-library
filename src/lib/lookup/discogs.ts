/**
 * Discogs: the largest record catalogue, used next to MusicBrainz (which often lacks
 * Japanese and limited vinyl pressings). Asked with the app's own key and secret, which
 * only allow searching (no account access); browser requests are allowed. 60 requests a
 * minute for the whole app.
 */
import type { BookMetadata } from '../types';
import { config } from '../config';
import { sameBarcode } from '../barcode';
import { limits } from './limits';
import type { TitleResult } from './findByTitle';

export interface DGResult {
  id: number;
  /** "Artist - Title". */
  title?: string;
  year?: string;
  format?: string[];
  label?: string[];
  barcode?: string[];
  cover_image?: string;
  thumb?: string;
}

export const discogsReady = () => !!(config.discogsKey && config.discogsSecret);

/** "Ado (18)" → "Ado", "Toto*" → "Toto": Discogs's own marks for same-named artists and name variants. */
const cleanArtist = (s: string) => s.replace(/\s*\(\d+\)$/, '').replace(/\*$/, '').trim();

/** "Ado (18) - Adoのベストアドバム Vol.1" → artists and title. Several artists are joined with ", " or " & ". */
export function splitTitle(full: string): { authors: string[]; title: string } {
  const i = full.indexOf(' - ');
  if (i < 0) return { authors: [], title: full.trim() };
  const authors = full
    .slice(0, i)
    .split(/,\s+|\s+&\s+/)
    .map(cleanArtist)
    .filter((a) => a && a !== 'Various');
  return { authors, title: full.slice(i + 3).trim() };
}

/** The product barcode among the codes Discogs lists (it mixes in matrix and rights codes). */
export function pickBarcode(codes: string[] | undefined): string {
  for (const c of codes ?? []) {
    const d = c.replace(/[\s-]/g, '');
    if (/^(\d{8}|\d{12,13})$/.test(d)) return d;
  }
  return '';
}

/** Vinyl, CD, Cassette or DVD from the release's formats; '' for files and anything else. */
export function discogsCategory(formats: string[] | undefined): string {
  const f = (formats ?? []).map((x) => x.toLowerCase());
  if (f.includes('vinyl')) return 'Vinyl';
  if (f.some((x) => x === 'cd' || x === 'cdr' || x === 'sacd')) return 'CD';
  if (f.includes('cassette')) return 'Cassette';
  if (f.some((x) => x === 'dvd' || x === 'blu-ray')) return 'DVD';
  return '';
}

/** Discogs shows a blank spacer image when a release has no cover. */
const cover = (r: DGResult) => [r.cover_image, r.thumb].find((u) => u && !u.includes('spacer.gif')) ?? '';

export function mapDiscogs(results: DGResult[] | undefined, offset = 0): TitleResult[] {
  return (results ?? [])
    .map((r, i): TitleResult => {
      const { authors, title } = splitTitle(r.title ?? '');
      const barcode = pickBarcode(r.barcode);
      return {
        key: barcode || `discogs:${r.id}`,
        source: 'discogs',
        title,
        subtitle: '',
        authors,
        year: Number(r.year) || null,
        language: '',
        publisher: r.label?.[0]?.trim() ?? '',
        cover_url: cover(r),
        isbn13: '',
        isbn10: '',
        barcode,
        category: discogsCategory(r.format),
        rank: offset + i,
      };
    })
    .filter((r) => r.title && r.category);
}

async function discogs(params: Record<string, string>, signal?: AbortSignal): Promise<DGResult[]> {
  const p = new URLSearchParams({ ...params, type: 'release', key: config.discogsKey, secret: config.discogsSecret });
  const res = await limits.discogs.fetch(`https://api.discogs.com/database/search?${p}`, {}, signal);
  if (!res.ok) return [];
  return ((await res.json()) as { results?: DGResult[] }).results ?? [];
}

/** One page of releases for the typed words; only CDs or only vinyl when asked. */
export async function searchDiscogs(query: string, page: number, pageSize: number, signal?: AbortSignal, format: '' | 'CD' | 'Vinyl' = ''): Promise<TitleResult[]> {
  if (!discogsReady()) return [];
  // Quotes are checked on each result afterwards; Discogs itself searches the plain words.
  const q = query.replace(/"/g, ' ').replace(/\s+/g, ' ').trim();
  const params: Record<string, string> = { q, per_page: String(pageSize), page: String(page + 1) };
  if (format) params.format = format;
  return mapDiscogs(await discogs(params, signal), page * pageSize);
}

/** A CD or record by its barcode, when MusicBrainz doesn't know it. */
export async function lookupDiscogsBarcode(barcode: string, signal?: AbortSignal): Promise<BookMetadata | null> {
  if (!discogsReady()) return null;
  const found = mapDiscogs(await discogs({ barcode, per_page: '5' }, signal));
  const r = found.find((x) => sameBarcode(x.barcode, barcode));
  if (!r) return null;
  return {
    barcode,
    title: r.title,
    subtitle: '',
    authors: r.authors,
    publisher: r.publisher,
    year: r.year,
    pages: null,
    language: '',
    cover_url: r.cover_url,
    category: r.category,
  };
}
