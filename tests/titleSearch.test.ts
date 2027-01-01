import { describe, expect, it } from 'vitest';
import { containsPhrases, creatorBonus, dropGuesses, exactQuery, looksLikeCode, mapGoogle, mapMusicBrainzSearch, mapOpenLibrary, matchScore, inLanguage, mergeResults, ofKind, popularityStep, quotedPhrases, type TitleResult } from '../src/lib/lookup/findByTitle';

const r = (over: Partial<TitleResult>): TitleResult => ({
  key: over.isbn13 || over.barcode || Math.random().toString(),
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

describe('title search input', () => {
  it('tells words from codes', () => {
    expect(looksLikeCode('978-1-974-72051-4')).toBe(true);
    expect(looksLikeCode('197472051X')).toBe(true);
    expect(looksLikeCode('1984')).toBe(true); // a number: looked up first, "Search as a title" offered when it isn't an ISBN
    expect(looksLikeCode('Call of the Night')).toBe(false);
    expect(looksLikeCode('結束バンド')).toBe(false);
  });
});

describe('mapping the sources', () => {
  it('Google: ISBNs, year, language name, https cover', () => {
    const [g] = mapGoogle([
      { volumeInfo: { title: 'Call of the Night, Vol. 1', authors: ['Kotoyama'], publishedDate: '2021-04-13', language: 'en', imageLinks: { thumbnail: 'http://books.google.com/x&edge=curl' }, industryIdentifiers: [{ type: 'ISBN_13', identifier: '9781974720514' }] } },
    ]);
    expect(g).toMatchObject({ source: 'google', isbn13: '9781974720514', year: 2021, language: 'English', cover_url: 'https://books.google.com/x', key: '9781974720514' });
  });

  it("Open Library: the matching edition's own ISBN, not one from the work's list", () => {
    const [o] = mapOpenLibrary([
      {
        key: '/works/OL1W',
        title: 'Call of the Night, Vol. 1',
        author_name: ['Kotoyama'],
        first_publish_year: 2020,
        editions: { docs: [{ title: 'Call of the Night, Vol. 1', isbn: ['1974720519', '9781974720514'], language: ['eng'], publish_date: ['Apr 13, 2021'], cover_i: 12039964 }] },
      },
    ]);
    expect(o).toMatchObject({ isbn13: '9781974720514', isbn10: '1974720519', year: 2021, language: 'English', cover_url: 'https://covers.openlibrary.org/b/id/12039964-M.jpg' });
    const [noEdition] = mapOpenLibrary([{ key: '/works/OL2W', title: 'Untraceable', first_publish_year: 1999 }]);
    expect(noEdition).toMatchObject({ isbn13: '', key: 'openlibrary:/works/OL2W', year: 1999 });
  });

  it('MusicBrainz: barcode, artist, CD category, release-group cover', () => {
    const [m] = mapMusicBrainzSearch([
      { id: 'r1', title: '結束バンド', date: '2022-12-28', barcode: '4534530140937', 'artist-credit': [{ name: '結束バンド' }], 'release-group': { id: 'g1' }, 'text-representation': { language: 'jpn' }, media: [{ format: 'CD' }] },
    ]);
    expect(m).toMatchObject({ source: 'musicbrainz', barcode: '4534530140937', authors: ['結束バンド'], year: 2022, category: 'CD', language: 'Japanese', cover_url: 'https://coverartarchive.org/release-group/g1/front-250' });
  });
});

describe('merging', () => {
  it('scores the typed words against title and author', () => {
    const night = r({ title: 'Call of the Night, Vol. 1', authors: ['Kotoyama'] });
    const shift = r({ title: 'Night Shift', authors: ['Stephen King'] });
    expect(matchScore('call of the night', night)).toBeGreaterThan(matchScore('call of the night', shift));
    expect(matchScore('kotoyama night', night)).toBeGreaterThan(0.7);
    expect(matchScore('結束バンド', r({ title: '結束バンド' }))).toBe(1);
  });

  it('English first, then Turkish, Japanese, Dutch, books that don\'t say, the rest; a missing word is never lifted', () => {
    const pt = r({ title: '1984', language: 'Portuguese', authors: ['George Orwell'], isbn13: '1' });
    const en = r({ title: '1984', language: 'English', authors: ['George Orwell'], isbn13: '2', rank: 3 });
    const unknown = r({ title: '1984', language: '', isbn13: '3', rank: 1 });
    const cd = r({ source: 'musicbrainz', title: '1984', language: 'Italian', barcode: '8033954530000', rank: 0 });
    const halfEnglish = r({ title: 'Orwell: a life after 1984', language: 'English', isbn13: '4' });
    const tr = r({ title: '1984', language: 'Turkish', isbn13: '5' });
    const nl = r({ title: '1984', language: 'Dutch', isbn13: '6' });
    const ja = r({ title: '1984', language: 'Japanese', isbn13: '7' });
    const missing = r({ title: 'Animal Farm', language: 'English', authors: ['George Orwell'], isbn13: '8', popularity: 9000 });
    const out = mergeResults('1984', [[pt, en, unknown, halfEnglish, tr, nl, ja, missing], [cd]]).map((x) => x.key);
    expect(out).toEqual(['2', '8033954530000', '4', '5', '7', '6', '3', '1', '8']);
  });

  it('guesses a missing language from the ISBN', () => {
    const spanish = r({ title: 'Call of the Night 01', isbn13: '9788419383587' });
    const english = r({ title: 'Call of the Night, Vol. 1', isbn13: '9781974720514' });
    const out = mergeResults('call of the night', [[spanish, english]]);
    expect(out.map((x) => x.language)).toEqual(['English', 'Spanish']);
  });

  it('the language filter keeps only that language; Other is everything else; unknown never matches', () => {
    expect(inLanguage(r({ language: 'Turkish' }), 'Turkish')).toBe(true);
    expect(inLanguage(r({ language: 'English' }), 'Turkish')).toBe(false);
    expect(inLanguage(r({ language: 'Spanish' }), 'Other')).toBe(true);
    expect(inLanguage(r({ language: 'Dutch' }), 'Other')).toBe(false);
    expect(inLanguage(r({ language: '' }), 'English')).toBe(false);
    expect(inLanguage(r({ language: '' }), '')).toBe(true);
  });

  it("drops duplicates (Open Library's copy leads, Google's fills its gaps), best match first", () => {
    const google = [r({ source: 'google', isbn13: '9781974720514', title: 'Call of the Night, Vol. 1', cover_url: 'https://g/cover.jpg', language: 'English', rank: 1 }), r({ source: 'google', isbn13: '9780000000001', title: 'Night Shift', rank: 0 })];
    const ol = [r({ source: 'openlibrary', isbn13: '9781974720514', title: 'Call of the Night, Vol. 1', publisher: 'VIZ Media', popularity: 4, rank: 0 })];
    const mb = [r({ source: 'musicbrainz', barcode: '4534530140937', title: 'Night Call', rank: 0 })];
    const out = mergeResults('call of the night', [google, ol, mb]);
    expect(out.map((x) => x.title)).toEqual(['Call of the Night, Vol. 1', 'Night Call', 'Night Shift']);
    expect(out[0]).toMatchObject({ source: 'openlibrary', publisher: 'VIZ Media', cover_url: 'https://g/cover.jpg', language: 'English', popularity: 4 });
    expect(out.length).toBe(3);
  });

  it('among results with every typed word, the most logged books come first', () => {
    const dune = r({ source: 'openlibrary', title: 'Dune', authors: ['Frank Herbert'], language: 'English', popularity: 4747, rank: 5, isbn13: '1' });
    const paperback = r({ source: 'google', title: 'Dune', authors: ['Frank Herbert'], language: 'English', rank: 0, isbn13: '2' });
    const messiah = r({ source: 'openlibrary', title: 'Dune Messiah', authors: ['Frank Herbert'], language: 'English', popularity: 958, rank: 1, isbn13: '3' });
    const out = mergeResults('dune', [[paperback], [messiah, dune]]).map((x) => x.isbn13);
    expect(out).toEqual(['1', '3', '2']);
  });

  it("counts Open Library's own title for the book, not just its edition's", () => {
    const orwell = r({ source: 'openlibrary', title: 'Nineteen eighty-four', workTitle: '1984', authors: ['George Orwell'], popularity: 9450, isbn13: '1' });
    const guide = r({ source: 'openlibrary', title: '1984', authors: ['Spark Publishing'], popularity: 64, isbn13: '2' });
    expect(mergeResults('1984', [[guide, orwell]])[0].isbn13).toBe('1');
  });

  it("a book whose \"author\" is its own title does not climb (the artist lift is for music)", () => {
    const knockoff = r({ source: 'openlibrary', title: 'One Piece Coloring Book', authors: ['One Piece'], popularity: 33, isbn13: '1' });
    const vol1 = r({ source: 'openlibrary', title: 'One Piece 1', authors: ['Eiichiro Oda'], popularity: 332, isbn13: '2' });
    expect(creatorBonus('one piece', knockoff)).toBe(0);
    expect(mergeResults('one piece', [[knockoff, vol1]])[0].isbn13).toBe('2');
  });

  it('a few more readers does not beat a better title; a missing word is never lifted', () => {
    const exact = r({ title: 'Abroad in Japan', authors: ['Chris Broad'], language: 'English', popularity: 18, isbn13: '1' });
    const longer = r({ title: 'Living Abroad in Japan', authors: ['Ruthy Kanagy'], language: 'English', popularity: 40, isbn13: '2' });
    const partial = r({ title: 'Japan', language: 'English', popularity: 90000, isbn13: '3' });
    expect(popularityStep('abroad in japan', exact)).toBe(popularityStep('abroad in japan', longer));
    expect(popularityStep('abroad in japan', partial)).toBe(0);
    expect(mergeResults('abroad in japan', [[partial, longer, exact]]).map((x) => x.isbn13)).toEqual(['1', '2', '3']);
  });
});

describe('quoted words and the kind filter', () => {
  const r = (title: string, extra: Partial<TitleResult> = {}): TitleResult => ({
    key: title, source: 'google', title, subtitle: '', authors: [], year: null, language: '', publisher: '', cover_url: '',
    isbn13: '', isbn10: '', barcode: '', category: '', rank: 0, ...extra,
  });

  it('reads quoted text, also with curly quotes, ignoring capitals and accents', () => {
    expect(quotedPhrases('"ultrakill" soundtrack')).toEqual(['ultrakill']);
    expect(quotedPhrases('“Pokémon  Red” guide')).toEqual(['pokemon red']);
    expect(quotedPhrases('no quotes here')).toEqual([]);
  });

  it('a result must contain each quoted text', () => {
    expect(containsPhrases(r('ULTRAKILL'), ['ultrakill'])).toBe(true);
    expect(containsPhrases(r('Ultra Kill'), ['ultrakill'])).toBe(false);
    expect(containsPhrases(r('Official Soundtrack', { authors: ['Heaven Pierce Her'] }), ['heaven pierce'])).toBe(true);
    expect(containsPhrases(r('Anything'), [])).toBe(true);
  });

  it('keeps only the chosen kind', () => {
    const book = r('Dune');
    const cd = r('Overture', { source: 'musicbrainz', barcode: '4988031825242', category: 'CD' });
    const lp = r('Overture', { source: 'musicbrainz', barcode: '4988031825259', category: 'Vinyl' });
    expect([book, cd, lp].filter((x) => ofKind(x, 'books'))).toEqual([book]);
    expect([book, cd, lp].filter((x) => ofKind(x, 'cds'))).toEqual([cd]);
    expect([book, cd, lp].filter((x) => ofKind(x, 'vinyl'))).toEqual([lp]);
    expect([book, cd, lp].filter((x) => ofKind(x, 'all'))).toHaveLength(3);
  });
});

describe('titles Google guesses at (#21)', () => {
  it('asks for the exact name, without the volume; not for one word or text already in quotes', () => {
    expect(exactQuery('Şifacı Günceleri')).toBe('"Şifacı Günceleri"');
    expect(exactQuery('Şifacı Günceleri 3')).toBe('"Şifacı Günceleri"');
    expect(exactQuery('Dune')).toBe('');
    expect(exactQuery('"Şifacı Günceleri"')).toBe('');
  });

  it("drops Google's books that share no word, once something really matches", () => {
    const healer = r({ title: 'Raven Chronicles #6: The Healer', language: 'English' });
    const turkish = r({ title: 'Sifaci Günceleri 2', language: 'Turkish' });
    const byOtherTitle = r({ source: 'openlibrary', title: 'The Apothecary Diaries 1' });
    expect(dropGuesses('Şifacı Günceleri', [healer, turkish, byOtherTitle])).toEqual([turkish, byOtherTitle]);
    expect(dropGuesses('Kusuriya no Hitorigoto', [byOtherTitle, healer])).toHaveLength(2);
  });
});

describe('artist names and mixed scripts', () => {
  const rec = (title: string, authors: string[]): TitleResult => ({
    key: title, source: 'discogs', title, subtitle: '', authors, year: null, language: '', publisher: '', cover_url: '',
    isbn13: '', isbn10: '', barcode: '1', category: 'Vinyl', rank: 0,
  });

  it('a Latin name next to Japanese text counts as its own word', () => {
    expect(matchScore('ado', rec('Adoのベストアドバム Vol.1', []))).toBeGreaterThan(0.75);
  });

  it("typing an artist's name puts their records above titles that only contain the word", () => {
    const best = rec('Adoのベストアドバム Vol.1', ['Ado']);
    const other = rec('Ado/ Still', ['Thud']);
    expect(creatorBonus('ado', best)).toBe(0.1);
    expect(creatorBonus('ado', other)).toBe(0);
    expect(mergeResults('ado', [[other, best]])[0]).toBe(best);
  });
});

it('a band named like the book does not pass the book', () => {
  const book: TitleResult = { key: 'b', source: 'google', title: 'Dune', subtitle: '', authors: ['Frank Herbert'], year: null, language: 'English', publisher: '', cover_url: '', isbn13: '9780441013593', isbn10: '', barcode: '', category: '', rank: 0 };
  const band: TitleResult = { ...book, key: 'c', source: 'discogs', authors: ['Dune'], language: '', isbn13: '', barcode: '123456789012', category: 'Vinyl' };
  expect(creatorBonus('dune', band)).toBe(0);
  expect(mergeResults('dune', [[book], [band]])[0]).toBe(book);
});
