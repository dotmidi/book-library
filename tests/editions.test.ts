import { describe, expect, it } from 'vitest';
import { editionPatch, mapEditions, sortEditions } from '../src/lib/lookup/editions';

describe('editions', () => {
  it('reads Open Library editions: ISBN (10 turned into 13), format, language, cover; skips ones without an ISBN or seen twice', () => {
    const out = mapEditions([
      { title: 'Look Back', isbn_13: ['9786555128970'], publishers: ['Panini'], publish_date: '2023', languages: [{ key: '/languages/por' }], covers: [-1, 14612345], physical_format: 'paperback' },
      { title: 'Look Back', isbn_10: ['1974734048'], publish_date: 'Jun 07, 2022', number_of_pages: 144 },
      { title: 'ルックバック', isbn_13: ['9784088826547'] },
      { title: 'No ISBN' },
      { title: 'Look Back again', isbn_13: ['9786555128970'] },
    ]);
    expect(out).toEqual([
      { isbn13: '9786555128970', isbn10: '', title: 'Look Back', publisher: 'Panini', year: 2023, pages: null, language: 'Portuguese', cover_url: 'https://covers.openlibrary.org/b/id/14612345-M.jpg', format: 'Paperback' },
      { isbn13: '9781974734047', isbn10: '1974734048', title: 'Look Back', publisher: '', year: 2022, pages: 144, language: 'English', cover_url: '', format: '' },
      { isbn13: '9784088826547', isbn10: '', title: 'ルックバック', publisher: '', year: null, pages: null, language: 'Japanese', cover_url: '', format: '' },
    ]);
  });

  it('English, Turkish, Japanese, Dutch, not known, the rest; newest first within each', () => {
    const e = (isbn13: string, language: string, year: number) => ({ isbn13, isbn10: '', title: '', publisher: '', year, pages: null, language, cover_url: '', format: '' });
    const out = sortEditions([e('1', 'German', 2022), e('2', 'English', 2019), e('3', '', 2020), e('4', 'Dutch', 2021), e('5', 'English', 2023), e('6', 'Turkish', 2018)]);
    expect(out.map((x) => x.isbn13)).toEqual(['5', '2', '6', '4', '3', '1']);
  });

  it('switching takes the new page count, or empties it when the new edition has none', () => {
    const e = { isbn13: '9784088827827', isbn10: '4088827821', title: 'ルックバック', publisher: '', year: null, pages: null, language: 'Japanese', cover_url: '', format: '' };
    expect(editionPatch(e)).toEqual({ isbn13: '9784088827827', isbn10: '4088827821', cover_url: '', pages: null, language: 'Japanese' });
    expect(editionPatch({ ...e, pages: 144, publisher: 'Shueisha', year: 2021 })).toMatchObject({ pages: 144, publisher: 'Shueisha', year: 2021 });
  });
});
