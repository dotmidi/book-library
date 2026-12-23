import { afterEach, describe, expect, it, vi } from 'vitest';
import { albumCover, mapMedia, matchSamples, plainName, sameAlbum, searchTitles, type AppleSong, type Track } from '../src/lib/lookup/tracks';
import { arrange, place } from '../src/lib/shelf/arrange';
import { emptyBook, type Book } from '../src/lib/types';

const track = (number: string, title: string, length = 0): Track => ({ number, title, length, sample: '' });
const song = (collectionId: number, trackNumber: number, trackName: string, trackTimeMillis: number): AppleSong => ({
  wrapperType: 'track',
  collectionId,
  trackNumber,
  trackName,
  trackTimeMillis,
  previewUrl: `https://audio/${collectionId}/${trackNumber}`,
});

vi.mock('../src/lib/store/db', () => ({ getLookup: async () => undefined, putLookup: async () => {} }));

describe('song names', () => {
  it('drops remarks like "(feat. …)" and "- Single", but keeps what makes it another recording', () => {
    expect(plainName('FREELY TOMORROW (feat. 初音ミク)')).toBe('freely tomorrow');
    expect(plainName('往欄印 - Single')).toBe('往欄印');
    expect(plainName('étoile et toi')).toBe('etoile et toi');
    expect(plainName('ガ')).not.toBe(plainName('カ'));
    expect(plainName('Fallen Down (Øneheart Remix)')).not.toBe(plainName('Fallen Down'));
    expect(plainName('サクラミラージュ (Snapshot ver.)')).not.toBe(plainName('サクラミラージュ'));
  });

  it('finds the same album, not a remix album, karaoke or the next chapter', () => {
    const undertale = { title: 'UNDERTALE', authors: ['Toby Fox'] };
    expect(sameAlbum(undertale, { collectionName: 'Undertale Soundtrack', artistName: 'トビー・フォックス' })).toBe(true);
    expect(sameAlbum(undertale, { collectionName: 'UNDERTALE (10-Year Anniversary Remixes)', artistName: 'トビー・フォックス' })).toBe(false);
    const ch1 = { title: 'DELTARUNE, Chapter 1: Soundtrack', authors: ['Toby Fox'] };
    expect(sameAlbum(ch1, { collectionName: 'DELTARUNE Chapter 1 オリジナルサウンドトラック', artistName: 'トビー・フォックス' })).toBe(true);
    expect(sameAlbum(ch1, { collectionName: 'Deltarune Chapter 5 (Original Game Soundtrack)', artistName: 'トビー・フォックス' })).toBe(false);
    const hyperdeath = { title: 'Ultrakill Act I - Infinite Hyperdeath', authors: ['Heaven Pierce Her'] };
    expect(sameAlbum(hyperdeath, { collectionName: 'Ultrakill: Infinite Hyperdeath (Original Game Soundtrack)', artistName: 'Heaven Pierce Her' })).toBe(true);
    expect(sameAlbum({ title: '結束バンド', authors: ['結束バンド'] }, { collectionName: 'Re:結束バンド - EP', artistName: '結束バンド' })).toBe(false);
  });
});

describe('searching for the album', () => {
  it('also without what is only on the record: Apple finds nothing with a word it does not know', () => {
    expect(searchTitles('Adoのベストアドバム Vol.1')).toEqual(['Adoのベストアドバム Vol.1', 'Adoのベストアドバム']);
    expect(searchTitles('Adoのベストアドバム, Vol. 2')[1]).toBe('Adoのベストアドバム');
    expect(searchTitles('歌物語 LP BOX')[1]).toBe('歌物語');
    expect(searchTitles('Shrek: Music From the Original Motion Picture')[1]).toBe('Shrek');
    expect(searchTitles('IRIS OUT / JANE DOE')).toEqual(['IRIS OUT / JANE DOE', 'IRIS OUT', 'JANE DOE']);
  });

  it('a plain title is searched once', () => {
    expect(searchTitles('Specter')).toEqual(['Specter']);
    expect(searchTitles('結束バンド')).toEqual(['結束バンド']);
    expect(searchTitles('EP')).toEqual(['EP']);
  });
});

describe('asking Apple', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('never with media=music, which sends an iPhone to its Music app instead of answering', async () => {
    const asked: string[] = [];
    const album = { collectionName: 'Specter', artistName: '星街すいせい', artworkUrl100: 'https://art/100x100bb.jpg' };
    vi.stubGlobal('fetch', async (url: string) => {
      asked.push(url);
      return new Response(JSON.stringify({ results: [album] }));
    });
    expect(await albumCover({ ...emptyBook(), title: 'Specter', authors: ['星街すいせい'], barcode: '4582729913985' })).toBe('https://art/600x600bb.jpg');
    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain('entity=album');
    expect(asked[0]).not.toContain('media=');
  });
});

describe('tracklists', () => {
  it('reads MusicBrainz discs, numbering a second disc and leaving out a video disc', () => {
    const tracks = mapMedia([
      { format: 'CD', tracks: [{ number: '1', title: 'A', length: 1000 }, { title: 'B', length: null }] },
      { format: 'Blu-ray', tracks: [{ number: '1', title: 'Music video' }] },
      { format: 'CD', tracks: [{ number: '1', title: 'C', length: 2000 }] },
    ]);
    expect(tracks).toEqual([track('1.1', 'A', 1000), track('1.2', 'B'), track('2.1', 'C', 2000)]);
    expect(mapMedia([{ format: 'Vinyl', tracks: [{ number: 'A1', title: 'Side A' }] }])).toEqual([track('A1', 'Side A')]);
  });

  it('gives each song its sample from the album that matches by name or by length in order', () => {
    // Apple lists this Japanese album under English names: the lengths tell.
    const tracks = [track('1', '名もなき何もかも', 189000), track('2', '偽りの理', 191000)];
    const songs = [song(7, 1, 'Something Else', 250000), song(9, 1, 'Na mo naki', 189500), song(9, 2, 'Itsuwari', 190200)];
    const out = matchSamples(tracks, songs);
    expect(out.album).toBe(9);
    expect(out.tracks.map((t) => t.sample)).toEqual(['https://audio/9/1', 'https://audio/9/2']);
  });

  it('a song missing from the album can come from a single by the same name and length; others stay without', () => {
    const tracks = [track('1', 'One', 200000), track('2', 'Two', 180000), track('3', 'Three', 170000)];
    const songs = [song(1, 1, 'One', 200000), song(1, 2, 'Two', 180000), song(2, 1, 'Three - Single', 170500)];
    expect(matchSamples(tracks, songs).tracks.map((t) => t.sample)).toEqual(['https://audio/1/1', 'https://audio/1/2', 'https://audio/2/1']);
    expect(matchSamples([track('1', 'Unknown', 1000)], songs).tracks[0].sample).toBe('');
  });

  it("doesn't give the original song the remix's sample", () => {
    const out = matchSamples([track('1', 'Fallen Down', 60000)], [song(5, 1, 'Fallen Down (Øneheart Remix)', 124000)]);
    expect(out.tracks[0].sample).toBe('');
  });
});

describe('music on the shelf', () => {
  const item = (title: string, category: string, extra: Partial<Book> = {}): Book => ({ ...emptyBook(), id: title, title, category, barcode: '4988031635087', ...extra });

  it('records first, then CDs, then books; music by artist, then oldest first', () => {
    const out = arrange([
      item('Record', 'Vinyl', { authors: ['A'] }),
      item('Later', 'CD', { authors: ['B'], year: 2024 }),
      item('Earlier', 'CD', { authors: ['B'], year: 2020 }),
      item('First artist', 'CD', { authors: ['A'], year: 2025 }),
      { ...emptyBook(), id: 'book', title: 'Book', isbn13: '9784088826547', category: 'Manga' },
    ]);
    expect(out.map((s) => `${s.medium} ${s.title}`)).toEqual(['record Record', 'cd First artist', 'cd Earlier', 'cd Later', 'book Book']);
    expect(out.find((s) => s.medium === 'cd')).toMatchObject({ height: 12.5, width: 14.2, rightBound: false });
  });

  it('records hang in a grid as wide as the case, fewer in a row on a phone; the row that is not full is on top, centred', () => {
    const records = (n: number) => arrange(Array.from({ length: n }, (_, i) => item(`R${String(i).padStart(2, '0')}`, 'Vinyl')));
    const wide = place(records(9), 88);
    expect(wide.rows).toEqual([]);
    expect(wide.walls.record).toMatchObject({ columns: 4, rows: 3 });
    expect(wide.places.map((p) => p.shelf)).toEqual([0, 1, 1, 1, 1, 2, 2, 2, 2]);
    expect(wide.places[0].x).toBeCloseTo(0);
    expect(wide.places[4].x + wide.walls.record.size / 2).toBeCloseTo(93 / 2);
    expect(wide.places[8].x).toBeCloseTo(wide.places[4].x);
    expect(place(records(8), 88).places.map((p) => p.shelf)).toEqual([0, 0, 0, 0, 1, 1, 1, 1]);
    expect(place(records(9), 36).walls.record).toMatchObject({ columns: 2, rows: 5 });
    const [a, b] = place(records(2), 88).places;
    expect(a.x).toBeCloseTo(-b.x);
  });

  it('CDs hang in a grid of their own, smaller and with more in a row; DVDs stay in the bookcase', () => {
    const cds = Array.from({ length: 9 }, (_, i) => item(`C${i}`, 'CD'));
    const { places, rows, walls } = place(arrange([item('R', 'Vinyl'), ...cds, item('D', 'DVD')]), 88);
    expect(walls.record).toMatchObject({ columns: 4, rows: 1 });
    expect(walls.cd).toMatchObject({ columns: 7, rows: 2 });
    expect(places.slice(1, 10).map((p) => p.shelf)).toEqual([0, 0, 1, 1, 1, 1, 1, 1, 1]);
    expect(places[1].x).toBeCloseTo(-places[2].x);
    expect(rows.length).toBe(1);
  });

  it('letters: where each one starts, and again at the start of every shelf', () => {
    const book = (title: string): Book => ({ ...emptyBook(), id: title, title, isbn13: '9784088826547', category: 'Manga', pages: 200 });
    const many = Array.from({ length: 30 }, (_, i) => book(`Bless ${String.fromCharCode(65 + i)}`));
    const { rows } = place(arrange([book('86'), book('Élan'), book('akira'), ...many]), 88);
    expect(rows[0].letters.map((l) => l.text)).toEqual(['#', 'A', 'B']);
    expect(rows[0].letters[1].x).toBeGreaterThan(rows[0].letters[0].x);
    expect(rows[1].letters[0].text).toBe('B');
    expect(rows.at(-1)!.letters.at(-1)!.text).toBe('E');
  });
});
