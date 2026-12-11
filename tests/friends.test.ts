import { describe, expect, it } from 'vitest';
import { forFriends } from '../src/lib/friends/publicRead';
import { emptyBook } from '../src/lib/types';

describe('what friends see', () => {
  it('your notes are left out of a book a friend opens', () => {
    const book = { ...emptyBook(), title: 'Dune', notes: 'Loved the ending', lent_to: 'Sam' };
    const seen = forFriends(book);
    expect(seen.notes).toBe('');
    expect(seen.title).toBe('Dune');
    expect(book.notes).toBe('Loved the ending');
  });
});
