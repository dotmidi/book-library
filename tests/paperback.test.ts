import { describe, expect, it } from 'vitest';
import { openLibraryQuery, pickFromOpenLibrary, pickPrint, searchesFor, type GBEdition } from '../src/lib/lookup/paperback';

const ed = (title: string, isbn: string, isEbook: boolean, extra: Record<string, string> = {}): GBEdition => ({
  saleInfo: { isEbook },
  volumeInfo: { title, industryIdentifiers: [{ type: 'ISBN_13', identifier: isbn }], ...extra },
});

describe('paperback for an e-book ISBN', () => {
  const ebook = ed('Bless 4', '9798894784199', true, { language: 'en', publishedDate: '2025-02-25' });

  it('picks the printed edition with the same title and volume', () => {
    const items = [
      ebook,
      ed('Bless 5', '9798888774670', false, { language: 'en' }),
      ed('Bless Tome 4', '9791043303302', false, { language: 'fr' }),
      ed('God Bless the Mistaken, Vol. 4', '9798855406511', false, { language: 'en' }),
      ed('Bless 4', '9798888772768', false, { language: 'en', publishedDate: '2025-02-25' }),
    ];
    expect(pickPrint(ebook, items)).toBe('9798888772768');
  });

  it('never picks another e-book, and finds nothing when only e-books are listed', () => {
    expect(pickPrint(ebook, [ebook, ed('Bless 4', '9788834939475', true, { language: 'en' })])).toBe('');
  });

  it('prefers the one released the same day', () => {
    const items = [ed('Bless 4', '9780000000001', false, { publishedDate: '2026-01-01' }), ed('Bless, Vol. 4', '9798888772768', false, { publishedDate: '2025-02-25' })];
    expect(pickPrint(ebook, items)).toBe('9798888772768');
  });

  it('Open Library: a record with the same title and a single other ISBN', () => {
    const docs = [
      { title: 'Heaven Official\'s Blessing Vol. 4', isbn: ['9781685791087'] },
      { title: 'Bless 4', isbn: ['9798888772768', '0000000000'] },
    ];
    expect(pickFromOpenLibrary('Bless 4', '9798894784199', docs)).toBe('9798888772768');
    expect(pickFromOpenLibrary('Bless 4', '9798894784199', [{ title: 'Bless 4', isbn: ['9798888772768', '9781111111111'] }])).toBe('');
    expect(pickFromOpenLibrary('Bless 4', '9798894784199', [{ title: 'Bless 5', isbn: ['9798888774670'] }])).toBe('');
  });

  it('searches by the series name and volume too, without a leading "The"', () => {
    expect(searchesFor('The Dangers in My Heart Vol. 1', 'Norio Sakurai')).toEqual([
      'intitle:"The Dangers in My Heart Vol. 1" inauthor:"Norio Sakurai"',
      'intitle:"Dangers in My Heart" "Vol. 1"',
    ]);
    expect(openLibraryQuery('The Dangers in My Heart Vol. 1')).toBe('Dangers in My Heart 1');
    expect(openLibraryQuery('Bless 4')).toBe('Bless 4');
  });
});
