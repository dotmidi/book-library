/**
 * Title search results by series: one row per series per language (with the
 * volumes found so far), single rows for everything else.
 *
 * A result belongs to a series when its title has a volume number ("Horimiya,
 * Vol. 4", "Bless 3") or when Open Library records its series ("Harry Potter",
 * book 2). A bare number ("Bless 3") only counts when the search found other
 * volumes of the same name. Results that are clearly part of a series but have
 * no volume number (a library edition titled just "Horimiya") are left out: the
 * series page lists every volume anyway.
 */
import { parseVolume, seriesKey } from '../series';
import type { TitleResult } from './findByTitle';

export interface SeriesResult {
  kind: 'series';
  /** Series key + language: one row per language. */
  key: string;
  name: string;
  language: string;
  authors: string[];
  /** Cover of the lowest volume found (volume 1 when there is one). */
  cover: string;
  /** Volumes this search found, by number (lowest first). */
  found: { n: number; result: TitleResult }[];
  /** Open Library series id, for novel series. */
  olKey: string;
}

export interface BookResult {
  kind: 'book';
  key: string;
  result: TitleResult;
}

export type ResultItem = SeriesResult | BookResult;

interface Member {
  r: TitleResult;
  base: string;
  n: number;
  strong: boolean;
  olKey: string;
}

function membership(r: TitleResult): Omit<Member, 'r'> | null {
  if (r.olSeries) return { base: r.olSeries.name, n: r.olSeries.position, strong: true, olKey: r.olSeries.key };
  // CDs and records aren't volumes.
  if (r.barcode) return null;
  const p = parseVolume(r.title);
  return p ? { base: p.base, n: p.volume, strong: p.strong, olKey: '' } : null;
}

export function groupResults(results: TitleResult[], preferred = 'English', query = ''): ResultItem[] {
  const members = new Map<TitleResult, Member>();
  const byName = new Map<string, Member[]>();
  for (const r of results) {
    const m = membership(r);
    if (!m) continue;
    const member = { r, ...m };
    members.set(r, member);
    const k = seriesKey(m.base);
    byName.set(k, [...(byName.get(k) ?? []), member]);
  }

  // A series: a "Vol. N" title or a recorded series, or two different numbers with the same name.
  const valid = new Set([...byName].filter(([, ms]) => ms.some((m) => m.strong) || new Set(ms.map((m) => m.n)).size >= 2).map(([k]) => k));

  // Results that don't say their language join that series' preferred (or most common) language.
  const languageOf = (m: Member): string => {
    if (m.r.language) return m.r.language;
    const langs = (byName.get(seriesKey(m.base)) ?? []).map((x) => x.r.language).filter(Boolean);
    if (langs.includes(preferred)) return preferred;
    const counts = new Map<string, number>();
    for (const l of langs) counts.set(l, (counts.get(l) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
  };

  const groups = new Map<string, SeriesResult>();
  const out: ResultItem[] = [];
  for (const r of results) {
    const m = members.get(r);
    if (m && valid.has(seriesKey(m.base))) {
      const language = languageOf(m);
      const key = `${seriesKey(m.base)}|${language}`;
      let g = groups.get(key);
      if (!g) {
        g = { kind: 'series', key, name: m.base, language, authors: r.authors, cover: '', found: [], olKey: m.olKey };
        groups.set(key, g);
        out.push(g); // at the position of its best-ranked volume
      }
      if (m.base.length > g.name.length) g.name = m.base;
      if (!g.olKey && m.olKey) g.olKey = m.olKey;
      const same = g.found.find((f) => f.n === m.n);
      // One entry per volume: the one with an ISBN, with a cover from either.
      if (!same) g.found.push({ n: m.n, result: r });
      else {
        const [keep, other] = !same.result.isbn13 && r.isbn13 ? [r, same.result] : [same.result, r];
        same.result = keep.cover_url || !other.cover_url ? keep : { ...keep, cover_url: other.cover_url };
      }
      continue;
    }
    // A volume-less edition of a series we're showing ("Horimiya", library binding): leave it out.
    if (!m && !r.barcode && valid.has(seriesKey(r.title))) continue;
    out.push({ kind: 'book', key: r.key, result: r });
  }

  for (const g of groups.values()) {
    g.found.sort((a, b) => a.n - b.n);
    g.cover = g.found.find((f) => f.result.cover_url)?.result.cover_url ?? '';
    if (!g.authors.length) g.authors = g.found.find((f) => f.result.authors.length)?.result.authors ?? [];
  }
  // A series named exactly what you searched for ("Harry Potter") comes first,
  // even when its volumes' own titles match less well than a song called that.
  const q = seriesKey(query);
  if (!q) return out;
  const exact = (x: ResultItem) => x.kind === 'series' && seriesKey(x.name) === q;
  return [...out.filter(exact), ...out.filter((x) => !exact(x))];
}
