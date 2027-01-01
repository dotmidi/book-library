import { describe, expect, it } from 'vitest';
import { kindsOf, mapKinds } from '../src/lib/lookup/bookKind.svelte';
import { emptyBook, type Book } from '../src/lib/types';

const b = (title: string, category: string): Book => ({ ...emptyBook(), id: title + category, title, category });

describe('light novel or manga (#21)', () => {
  it("reads Open Library's note; a work without one is the manga; unknown stays open", () => {
    const works = [
      { title: '薬屋のひとりごと 2 (light novel)', isbn: ['9781646092734', '9781718361201'] },
      { title: '薬屋のひとりごと 2', isbn: ['9781646090716'] },
    ];
    expect(mapKinds(['9781646092734', '9781646090716', '9780000000002'], works)).toEqual({ '9781646092734': 'novel', '9781646090716': 'manga', '9780000000002': '' });
  });

  it('a book that says nothing is like the rest of its series when that agrees, else manga', () => {
    const open = b('Bless 1', 'Book');
    expect(kindsOf([open, b('Bless 2', 'Novel')])(open)).toBe('novel');
    expect(kindsOf([open, b('Bless 2', 'Novel'), b('Bless 2', 'Manga')])(open)).toBe('manga');
    expect(kindsOf([open])(open)).toBe('manga');
  });
});
