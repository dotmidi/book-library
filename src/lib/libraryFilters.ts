/**
 * Library filters (#5): several values per filter. Values of one filter are "either"
 * (Manga or Novel); different filters are "and" (Manga, in Japanese).
 */
import type { Book } from './types';
import { readable, shownStatus } from './readStatus';
import { parseWishGroup } from './wishGroups';

export type FilterKey = 'loc' | 'cat' | 'lang' | 'author' | 'tag' | 'status' | 'group';
export const FILTER_KEYS: FilterKey[] = ['loc', 'cat', 'lang', 'author', 'tag', 'status', 'group'];
/** "Not set" choice (no location, no category…). */
export const NONE = '__none';
export type Picks = Record<FilterKey, string[]>;

/** One filter as the Library shows it: its name, its choices, and how each is written. */
export interface FilterDef {
  key: FilterKey;
  label: string;
  values: string[];
  none?: string;
  name: (v: string) => string;
}

export const noPicks = (): Picks => ({ loc: [], cat: [], lang: [], author: [], tag: [], status: [], group: [] });

const eq = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function matchesOne(b: Book, key: FilterKey, v: string): boolean {
  switch (key) {
    case 'loc':
      return v === NONE ? !b.location : eq(b.location, v);
    case 'cat':
      return v === NONE ? !b.category : eq(b.category, v);
    case 'lang':
      return v === NONE ? !b.language : eq(b.language, v);
    case 'author':
      return b.authors.some((a) => eq(a, v));
    case 'tag':
      return b.tags.some((x) => eq(x, v));
    case 'status':
      return v === NONE ? readable(b) && !shownStatus(b) : shownStatus(b) === v;
    case 'group':
      return parseWishGroup(b.wish_group) === (v === NONE ? '' : v);
  }
}

export function matchesPicks(b: Book, picks: Picks): boolean {
  return FILTER_KEYS.every((k) => !picks[k].length || picks[k].some((v) => matchesOne(b, k, v)));
}

/** Saved choices: a JSON list, or one plain value from before filters took several. */
export function parseStored(raw: string | null): string[] {
  if (!raw) return [];
  if (raw.startsWith('[')) {
    try {
      const list = JSON.parse(raw);
      return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string' && !!x) : [];
    } catch {
      return [];
    }
  }
  return [raw];
}
