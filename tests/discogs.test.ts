import { describe, expect, it } from 'vitest';
import { discogsCategory, mapDiscogs, pickBarcode, splitTitle } from '../src/lib/lookup/discogs';
import { ofKind } from '../src/lib/lookup/findByTitle';

describe('Discogs results', () => {
  it('splits "Artist - Title" and drops Discogs name marks', () => {
    expect(splitTitle('Ado (18) - Adoのベストアドバム Vol.1')).toEqual({ authors: ['Ado'], title: 'Adoのベストアドバム Vol.1' });
    expect(splitTitle('Toto* - Dune - Original Soundtrack')).toEqual({ authors: ['Toto'], title: 'Dune - Original Soundtrack' });
    expect(splitTitle('Various - Pop Ambient 2017').authors).toEqual([]);
    expect(splitTitle('Just A Title')).toEqual({ authors: [], title: 'Just A Title' });
  });

  it('takes the product barcode, not matrix or rights codes', () => {
    expect(pickBarcode(['TYJT-59012 A', 'JASRAC', '4 988031 764633'])).toBe('4988031764633');
    expect(pickBarcode(['602475856870'])).toBe('602475856870');
    expect(pickBarcode(['ABC 123'])).toBe('');
    expect(pickBarcode(undefined)).toBe('');
  });

  it('reads the kind from the formats and skips downloads', () => {
    expect(discogsCategory(['Vinyl', 'LP', 'Album', 'Limited Edition'])).toBe('Vinyl');
    expect(discogsCategory(['CD', 'Album'])).toBe('CD');
    expect(discogsCategory(['File', 'FLAC'])).toBe('');
  });

  it('maps a search result, without the blank spacer cover', () => {
    const [r] = mapDiscogs([
      { id: 31885987, title: '星街すいせい - Specter', year: '2024', format: ['Vinyl', 'LP'], label: ['Cover Corp.'], barcode: ['4573552390041'], cover_image: 'https://st.discogs.com/x/images/spacer.gif', thumb: '' },
    ]);
    expect(r).toMatchObject({ source: 'discogs', title: 'Specter', authors: ['星街すいせい'], year: 2024, category: 'Vinyl', barcode: '4573552390041', publisher: 'Cover Corp.', cover_url: '' });
    expect(ofKind(r, 'vinyl')).toBe(true);
    expect(ofKind(r, 'books')).toBe(false);
    expect(mapDiscogs([{ id: 1, title: 'X - Y', format: ['File', 'MP3'] }])).toEqual([]);
  });
});
