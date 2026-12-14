import { describe, expect, it } from 'vitest';
import { knownNames } from '../src/lib/names';

const b = (lent_to = '', lent_since = '', borrowed_from = '', borrowed_since = '', returned_on = '') => ({ lent_to, lent_since, borrowed_from, borrowed_since, returned_on });

describe('names to pick from (#12)', () => {
  const books = [b('Sanne', '2026-03-01'), b('', '', 'Mehmet', '2026-11-02'), b('', '', 'Mina', '2026-12-01', '2026-12-13'), b('Joost', '')];

  it('current loans (latest first), then friends; given-back loans are left out', () => {
    expect(knownNames(books, ['Ayla', 'Mehmet'])).toEqual(['Mehmet', 'Sanne', 'Joost', 'Ayla']);
  });

  it('typing narrows the list; the exact name hides', () => {
    expect(knownNames(books, ['Ayla'], 'a')).toEqual(['Sanne', 'Ayla']);
    expect(knownNames(books, [], 'Mehmet')).toEqual([]);
    expect(knownNames(books, [], 'meh')).toEqual(['Mehmet']);
  });

  it('at most eight', () => {
    expect(knownNames([], Array.from({ length: 12 }, (_, i) => `Friend ${i}`))).toHaveLength(8);
  });
});
