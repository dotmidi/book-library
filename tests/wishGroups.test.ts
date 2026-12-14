import { describe, expect, it } from 'vitest';
import { byWishGroup, parseWishGroup } from '../src/lib/wishGroups';

describe('wishlist categories (#11)', () => {
  it('reads sheet values, any case; anything else is not sorted', () => {
    expect(parseWishGroup('finished series')).toBe('Finished series');
    expect(parseWishGroup(' Misc ')).toBe('Misc');
    expect(parseWishGroup('something')).toBe('');
    expect(parseWishGroup(undefined)).toBe('');
  });

  it('groups in a fixed order, not sorted last, empty ones left out', () => {
    const books = [
      { id: 'a', wish_group: 'Misc' },
      { id: 'b', wish_group: '' },
      { id: 'c', wish_group: 'Ongoing series' },
      { id: 'd', wish_group: 'Misc' },
    ];
    expect(byWishGroup(books).map((g) => [g.group, g.books.map((b) => b.id)])).toEqual([
      ['Ongoing series', ['c']],
      ['Misc', ['a', 'd']],
      ['', ['b']],
    ]);
  });
});
