/**
 * The songs on a CD or record, with a 30-second sample where there is one.
 * MusicBrainz knows the exact tracklist by barcode; Apple's music catalogue (free, no account)
 * has the samples. Apple often lists a Japanese album under an English name, so its songs are
 * matched by name, or by their place and length on the album.
 */
import type { Book } from '../types';
import { barcodeVariants } from '../barcode';
import { getLookup, putLookup } from '../store/db';
import { limits } from './limits';

export interface Track {
  /** As printed: "1", "A2"; "2.1" for the second disc. */
  number: string;
  title: string;
  /** Milliseconds, 0 when not known. */
  length: number;
  /** Address of the sample, '' when there is none. */
  sample: string;
}
export interface Tracklist {
  tracks: Track[];
  /** The album's page at Apple Music, '' when no samples came from there. */
  link: string;
  /** A source couldn't be asked, so the songs may still turn up. */
  busy?: boolean;
}

export interface AppleAlbum {
  collectionId: number;
  collectionName: string;
  artistName: string;
  artworkUrl100?: string;
  collectionViewUrl?: string;
}
export interface AppleSong {
  wrapperType?: string;
  collectionId: number;
  trackName: string;
  artistName?: string;
  trackNumber: number;
  discNumber?: number;
  trackTimeMillis?: number;
  previewUrl?: string;
}

type Music = Pick<Book, 'id' | 'title' | 'authors' | 'barcode'>;

const DAY = 24 * 3600 * 1000;
const NOT_THE_ALBUM = /カラオケ|karaoke|歌っちゃ王|tribute|トリビュート|オルゴール|music box|piano version|8-?bit|made famous|originally performed/i;

/** A different recording, not a remark: "(Remix)" counts as part of the name, "(feat. …)" doesn't. */
const VERSION = /remix|instrumental|inst\b|off ?vocal|karaoke|live|acoustic|piano|\bver|anniversary|リミックス|インスト|カラオケ|ライブ/i;

/** For comparing names: no case, accents, punctuation, "- Single" or "(feat. …)". */
export function plainName(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\s+-\s+(single|ep)$/, '')
    .replace(/[(\[（【][^)\]）】]*[)\]）】]/g, (x) => (VERSION.test(x) ? x : ' '))
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** Words that only say it's a soundtrack. */
const albumName = (s: string) =>
  plainName(s)
    .replace(/オリジナル|サウンドトラック|\b(original|game|motion picture|soundtrack|ost|music from the)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const japanese = (s: string) => /[\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Han}]/u.test(s);

/** Is this found album the one meant? By name: equal, or most words the same for the same artist. */
export function sameAlbum(b: Pick<Book, 'title' | 'authors'>, a: Pick<AppleAlbum, 'collectionName' | 'artistName'>): boolean {
  const want = albumName(b.title);
  const got = albumName(a.collectionName);
  if (!want || !got) return false;
  const artist = plainName(a.artistName);
  const sameArtist = b.authors.some((x) => plainName(x) && artist.includes(plainName(x)));
  // The artist may be written in the other script: トビー・フォックス is Toby Fox.
  if (want === got) return sameArtist || want.length > 12 || b.authors.some((x) => japanese(x) !== japanese(a.artistName));
  const x = new Set(want.split(' '));
  const y = new Set(got.split(' '));
  const shared = [...x].filter((w) => y.has(w)).length;
  return sameArtist && shared >= 2 && shared / new Set([...x, ...y]).size >= 0.6;
}

async function apple<T>(path: string): Promise<T[]> {
  const res = await limits.apple.fetch(`https://itunes.apple.com/${path}`, { referrerPolicy: 'no-referrer' });
  return res.ok ? (((await res.json()) as { results?: T[] }).results ?? []) : [];
}

/**
 * The title to search for, then simpler ones (each side of "A / B" on its own): Apple finds nothing at all with a word it doesn't
 * know, and "Vol. 1" or "LP BOX" is often only on the record.
 */
export function searchTitles(title: string): string[] {
  const simple = title
    .normalize('NFKC')
    .replace(/[(\[【『「][^)\]】』」]*[)\]】』」]/g, (x) => (/^[『「]/.test(x) ? ` ${x.slice(1, -1)} ` : ' '))
    .replace(/[\s,:-]*\b(vol(ume)?\.?|disc|part)\s*\d+/gi, ' ')
    .replace(/\b(\d*\s?lp|vinyl|box( set)?|ep|(limited|deluxe|special) edition|music from .*|original motion picture|(original )?(game |motion picture )?soundtrack)\b/gi, ' ')
    .replace(/アナログ盤?|完全生産限定盤?|初回(生産)?限定盤?|オリジナル・?サウンドトラック/g, ' ')
    .split(' / ')
    .map((s) => s.replace(/[\s,:・-]+$/, '').replace(/\s+/g, ' ').trim());
  return [...new Set([title, ...simple.filter(Boolean)])];
}

async function appleAlbums(b: Music, country: string): Promise<AppleAlbum[]> {
  const artist = b.authors[0] && !/^various/i.test(b.authors[0]) ? `${b.authors[0]} ` : '';
  const term = encodeURIComponent(artist + b.title);
  // Without "media=music": with it, Apple sends an iPhone to its Music app instead of answering.
  const found = await apple<AppleAlbum>(`search?entity=album&limit=8&country=${country}&term=${term}`);
  return found.filter((a) => !NOT_THE_ALBUM.test(`${a.collectionName} ${a.artistName}`));
}

/** Apple's picture of an album whose own cover can't be used, '' when it isn't clearly the same. */
export async function albumCover(b: Music): Promise<string> {
  const key = `albumart2:${b.barcode || plainName(b.title)}`;
  const cached = (await getLookup(key)) as unknown as { cover?: string; at?: number } | undefined;
  if (cached?.at && Date.now() - cached.at < (cached.cover ? 30 : 7) * DAY) return cached.cover ?? '';
  const hit = (await appleAlbums(b, 'us')).find((a) => a.artworkUrl100 && sameAlbum(b, a));
  const cover = hit?.artworkUrl100?.replace(/\/\d+x\d+bb\./, '/600x600bb.') ?? '';
  await putLookup({ isbn: key, metadata: null, sources: [], at: Date.now(), cover } as never);
  return cover;
}

interface MBMedium {
  format?: string;
  tracks?: { number?: string; title?: string; length?: number | null }[];
}
/** MusicBrainz' discs as one list; the video disc of a limited edition isn't songs. */
export function mapMedia(media: MBMedium[] | undefined): Track[] {
  const discs = (media ?? []).filter((m) => !/dvd|blu-?ray|video/i.test(m.format ?? '') && m.tracks?.length);
  return discs.flatMap((m, d) =>
    m.tracks!.map((x, i) => {
      const n = x.number || String(i + 1);
      return { number: discs.length > 1 && /^\d+$/.test(n) ? `${d + 1}.${n}` : n, title: x.title ?? '', length: x.length ?? 0, sample: '' };
    }),
  );
}

async function fromMusicBrainz(barcode: string): Promise<Track[]> {
  if (!barcode) return [];
  // Too busy is an error here (the limiter throws), so it's never taken for "no songs".
  const get = async <T>(path: string): Promise<T | null> => {
    const res = await limits.musicbrainz.fetch(`https://musicbrainz.org/ws/2/${path}`, { headers: { Accept: 'application/json' } });
    return res.ok ? ((await res.json()) as T) : null;
  };
  const codes = barcodeVariants(barcode);
  const q = encodeURIComponent(codes.map((c) => `barcode:${c}`).join(' OR '));
  const found = await get<{ releases?: { id: string; barcode?: string }[] }>(`release/?query=${q}&fmt=json&limit=5`);
  const id = found?.releases?.find((r) => r.barcode && codes.includes(r.barcode))?.id;
  if (!id) return [];
  return mapMedia((await get<{ media?: MBMedium[] }>(`release/${id}?inc=recordings&fmt=json`))?.media);
}

const near = (a: number, b: number | undefined, ms: number) => !!a && !!b && Math.abs(a - b) <= ms;

/**
 * Give each song of the tracklist its sample. The album is the one whose songs have the same
 * names, or the same lengths in the same order; songs it lacks may come from a single, by name.
 */
export function matchSamples(tracks: Track[], songs: AppleSong[]): { tracks: Track[]; album: number } {
  const albums = new Map<number, AppleSong[]>();
  for (const s of songs) albums.set(s.collectionId, [...(albums.get(s.collectionId) ?? []), s]);
  let best: { id: number; hits: (AppleSong | undefined)[]; n: number } = { id: 0, hits: [], n: 0 };
  for (const [id, list] of albums) {
    list.sort((a, b) => (a.discNumber ?? 1) - (b.discNumber ?? 1) || a.trackNumber - b.trackNumber);
    const hits = tracks.map((t, i) => list.find((s) => plainName(s.trackName) === plainName(t.title)) ?? (near(t.length, list[i]?.trackTimeMillis, 4000) ? list[i] : undefined));
    const n = hits.filter(Boolean).length;
    if (n > best.n) best = { id, hits, n };
  }
  const sure = best.n >= Math.max(1, tracks.length * 0.5);
  const out = tracks.map((t, i) => {
    const name = plainName(t.title);
    const song = (sure ? best.hits[i] : undefined) ?? songs.find((s) => name && plainName(s.trackName) === name && near(t.length, s.trackTimeMillis, 6000));
    return { ...t, sample: song?.previewUrl ?? '' };
  });
  return { tracks: out, album: sure ? best.id : (songs.find((s) => out.some((t) => t.sample && t.sample === s.previewUrl))?.collectionId ?? 0) };
}

async function withSamples(b: Music, tracks: Track[]): Promise<Tracklist> {
  let found: Tracklist = { tracks, link: '' };
  const albums = new Map<number, AppleAlbum>();
  const songs: AppleSong[] = [];
  let home = '';
  for (const title of searchTitles(b.title)) {
    for (const country of home ? [home] : ['jp', 'us']) {
      const results = await appleAlbums({ ...b, title }, country);
      // Without a tracklist to compare with, only an album of the same name will do.
      const pick = (tracks.length ? results.slice(0, 5) : results.filter((a) => sameAlbum(b, a)).slice(0, 1)).filter((a) => !albums.has(a.collectionId));
      if (!pick.length) continue;
      const ids = pick.map((a) => a.collectionId).join(',');
      const more = (await apple<AppleSong>(`lookup?id=${ids}&entity=song&limit=200&country=${country}`)).filter((s) => s.wrapperType === 'track');
      if (!tracks.length) {
        const list = more.map((s) => ({ number: String(s.trackNumber), title: s.trackName, length: s.trackTimeMillis ?? 0, sample: s.previewUrl ?? '' }));
        if (list.some((t) => t.sample)) return { tracks: list, link: pick[0].collectionViewUrl ?? '' };
        continue;
      }
      if (!more.length) continue;
      for (const a of pick) albums.set(a.collectionId, a);
      songs.push(...more);
      const list = matchSamples(tracks, songs);
      if (!list.tracks.some((t) => t.sample)) continue;
      found = { tracks: list.tracks, link: albums.get(list.album)?.collectionViewUrl ?? '' };
      if (list.tracks.every((t) => t.sample)) return found;
      // Songs still missing may be under another part of the title, in the same shop.
      home = country;
      break;
    }
  }
  return found;
}

const inFlight = new Map<string, Promise<Tracklist>>();

/** The songs on this CD or record; `early` gets the names while the samples are still looked up. */
export function findTracks(b: Music, early?: (list: Tracklist) => void): Promise<Tracklist> {
  const key = `tracks4:${b.barcode || b.id}`;
  let p = inFlight.get(key);
  if (!p) {
    p = (async () => {
      const cached = (await getLookup(key)) as unknown as { list?: Tracklist; at?: number } | undefined;
      // Sample addresses can change, so not for ever; "none" is asked again after three days.
      if (cached?.list && cached.at && Date.now() - cached.at < (cached.list.link ? 14 : 3) * DAY) return cached.list;
      let sure = true;
      const failed = () => ((sure = false), []);
      const tracks = await fromMusicBrainz(b.barcode).catch(failed);
      if (tracks.length) early?.({ tracks, link: '' });
      const list = await withSamples(b, tracks).catch(() => (failed(), { tracks, link: '' }));
      if (sure) await putLookup({ isbn: key, metadata: null, sources: [], at: Date.now(), list } as never);
      else inFlight.delete(key); // a source was busy: try again next time
      return sure ? list : { ...list, busy: true };
    })();
    inFlight.set(key, p);
  }
  return p;
}
