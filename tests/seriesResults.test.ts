import { describe, expect, it } from 'vitest';
import type { TitleResult } from '../src/lib/lookup/findByTitle';
import { groupResults, type SeriesResult } from '../src/lib/lookup/seriesResults';
import { mapOLSeriesBooks } from '../src/lib/lookup/seriesVolumes';

let i = 0;
const r = (over: Partial<TitleResult>): TitleResult => ({
  key: `k${i++}`,
  source: 'google',
  title: '',
  subtitle: '',
  authors: [],
  year: null,
  language: '',
  publisher: '',
  cover_url: '',
  isbn13: '',
  isbn10: '',
  barcode: '',
  category: '',
  rank: 0,
  ...over,
});

describe('groupResults', () => {
  it('shows a book once: other editions (same title and author) only lend an ISBN or cover', () => {
    const items = groupResults([
      r({ source: 'openlibrary', title: 'The Hobbit', authors: ['J.R.R. Tolkien'], language: 'English', isbn13: '9780618134700' }),
      r({ title: 'The Hobbit', authors: ['Charles Dixon'], isbn13: '9780345445605' }),
      r({ title: 'The Hobbit', authors: ['John Ronald Reuel Tolkien'], isbn13: '9780345296047', cover_url: 'g1' }),
      r({ title: 'Children of Dune (Dune Chronicles, Book 3)', authors: ['Frank Herbert'] }),
      r({ title: 'Children of Dune', authors: ['Frank Herbert'], isbn13: '9781440630514', cover_url: 'g2' }),
      r({ title: 'The Hobbit', authors: [], isbn13: '' }),
      r({ source: 'musicbrainz', title: 'Dune', authors: ['Dune'], barcode: '1' }),
      r({ source: 'musicbrainz', title: 'Dune', authors: ['Dune'], barcode: '2' }),
    ]);
    const books = items.filter((x) => x.kind === 'book').map((x) => (x.kind === 'book' ? x.result : null)!);
    expect(books.map((b) => [b.title, b.authors[0] ?? '', b.isbn13, b.cover_url])).toEqual([
      ['The Hobbit', 'J.R.R. Tolkien', '9780618134700', 'g1'],
      ['The Hobbit', 'Charles Dixon', '9780345445605', ''],
      ['Children of Dune', 'Frank Herbert', '9781440630514', 'g2'],
      ['The Hobbit', '', '', ''],
      ['Dune', 'Dune', '', ''],
      ['Dune', 'Dune', '', ''],
    ]);
  });


  it('one row per series per language, at its best volume\'s place', () => {
    const items = groupResults([
      r({ title: 'Horimiya, Vol. 3', language: 'English', authors: ['HERO'], cover_url: 'c3' }),
      r({ title: 'Some other book' }),
      r({ title: 'Horimiya, Vol. 1', language: 'English', cover_url: 'c1' }),
      r({ title: 'Horimiya 2. Cilt', language: 'Turkish' }),
      r({ title: 'Horimiya, Vol. 1', language: 'English', isbn13: '9780316342032' }),
    ]);
    expect(items.map((x) => x.kind)).toEqual(['series', 'book', 'series']);
    const en = items[0] as SeriesResult;
    expect(en.name).toBe('Horimiya');
    expect(en.language).toBe('English');
    expect(en.found.map((f) => f.n)).toEqual([1, 3]);
    expect(en.cover).toBe('c1');
    expect(en.authors).toEqual(['HERO']);
    expect((items[2] as SeriesResult).language).toBe('Turkish');
  });

  const rows = (items: ReturnType<typeof groupResults>) => items.map((x) => (x.kind === 'series' ? [x.name, x.edition, x.found.map((f) => f.n)] : x.result.title));

  it('manga and light novel get a row each; volumes that could be either are left out', () => {
    const items = groupResults([
      r({ source: 'openlibrary', title: 'The Apothecary Diaries 1', workTitle: '薬屋のひとりごと (light novel)', publisher: 'J-Novel Club', language: 'English' }),
      r({ title: 'The Apothecary Diaries 01 (Manga)', language: 'English' }),
      r({ source: 'openlibrary', title: 'The Apothecary Diaries 07', workTitle: '薬屋のひとりごと 7', publisher: 'Square Enix', language: 'English' }),
      r({ title: 'The Apothecary Diaries 10 (Light Novel)', language: 'English' }),
      r({ title: 'The Apothecary Diaries, Vol. 2', language: 'English' }),
    ]);
    expect(rows(items)).toEqual([['The Apothecary Diaries', 'novel', [1, 10]], ['The Apothecary Diaries', 'manga', [1, 7]]]);
  });

  it('volumes that do not say join the only edition there is, but never a comic', () => {
    expect(rows(groupResults([r({ title: 'Horimiya, Vol. 1' }), r({ title: 'Horimiya, Vol. 2 (manga)' })]))).toEqual([['Horimiya', 'manga', [1, 2]]]);
    expect(rows(groupResults([r({ title: 'Percy Jackson, Vol. 1' }), r({ title: 'Percy Jackson, Vol. 1 (comic)' })]))).toEqual([
      ['Percy Jackson', '', [1]],
      ['Percy Jackson', 'comic', [1]],
    ]);
  });

  it('a volume that says its edition beats one that does not', () => {
    const [row] = groupResults([r({ title: 'Bless, Vol. 1', isbn13: '1' }), r({ title: 'Bless, Vol. 1 (manga)', isbn13: '2' })]) as SeriesResult[];
    expect(row.found.map((f) => f.result.isbn13)).toEqual(['2']);
  });

  it('leaves out volume-less editions of a series it shows', () => {
    const items = groupResults([r({ title: 'Horimiya, Vol. 10' }), r({ title: 'Horimiya' }), r({ title: 'Horimiya Fan Book' })]);
    expect(items.map((x) => (x.kind === 'series' ? x.name : x.result.title))).toEqual(['Horimiya', 'Horimiya Fan Book']);
  });

  it('a lone trailing number is a book; two numbers are a series', () => {
    expect(groupResults([r({ title: 'Apollo 13' })])[0].kind).toBe('book');
    expect(groupResults([r({ title: 'Bless 1' }), r({ title: 'Bless 3' })]).map((x) => x.kind)).toEqual(['series']);
  });

  it('Open Library series group novels without numbers in the title', () => {
    const hp = (title: string, position: number) => r({ source: 'openlibrary', title, olSeries: { key: 'OL326110L', name: 'Harry Potter', position } });
    const items = groupResults([hp("Harry Potter and the Philosopher's Stone", 1), hp('Harry Potter and the Chamber of Secrets', 2)]);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ kind: 'series', name: 'Harry Potter', olKey: 'OL326110L' });
  });

  it('volumes without a language join the English row', () => {
    const items = groupResults([r({ title: 'Bless, Vol. 1', language: 'English' }), r({ title: 'Bless, Vol. 2' })]);
    expect(items).toHaveLength(1);
    expect((items[0] as SeriesResult).found).toHaveLength(2);
  });

  it('CDs never become series', () => {
    expect(groupResults([r({ title: 'Album 1', barcode: '123' }), r({ title: 'Album 2', barcode: '456' })]).map((x) => x.kind)).toEqual(['book', 'book']);
  });
});

describe('mapOLSeriesBooks', () => {
  it('one book per whole position, preferring editions with an ISBN', () => {
    const vols = mapOLSeriesBooks('OL1L', [
      { title: 'Book Two', series_key: ['OL1L'], series_position: ['2'] },
      { title: 'Book One', series_key: ['OL9L', 'OL1L'], series_position: ['5', '1'], editions: { docs: [{ title: 'Book One (UK)', isbn: ['9780747532699'], cover_i: 7 }] } },
      { title: 'Box set', series_key: ['OL1L'], series_position: ['1-7'] },
      { title: 'Book Two again', series_key: ['OL1L'], series_position: ['2'], editions: { docs: [{ isbn: ['9780747538493'] }] } },
    ]);
    expect(vols.map((v) => [v.n, v.title, v.isbn13])).toEqual([
      [1, 'Book One (UK)', '9780747532699'],
      [2, 'Book Two again', '9780747538493'],
    ]);
    expect(vols[0].cover).toContain('7');
  });
});
