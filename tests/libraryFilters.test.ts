import { describe, expect, it } from 'vitest';
import { NONE, matchesPicks, noPicks, parseStored } from '../src/lib/libraryFilters';
import { emptyBook } from '../src/lib/types';

const book = (over: Partial<ReturnType<typeof emptyBook>>) => ({ ...emptyBook(), title: 'x', ...over });
const manga = book({ category: 'Manga', language: 'Japanese', authors: ['HERO', 'Daisuke Hagiwara'], isbn13: '9784757587489' });
const novel = book({ category: 'Novel', language: 'English', authors: ['J. R. R. Tolkien'], isbn13: '9780261103344', tags: ['favourite'] });
const bare = book({ isbn13: '9780000000002' });

describe('library filters', () => {
  it('several values of one filter: any of them', () => {
    const p = { ...noPicks(), cat: ['Manga', 'Novel'] };
    expect([manga, novel, bare].filter((b) => matchesPicks(b, p))).toEqual([manga, novel]);
  });

  it('different filters: all of them', () => {
    const p = { ...noPicks(), cat: ['Manga', 'Novel'], lang: ['Japanese'] };
    expect([manga, novel].filter((b) => matchesPicks(b, p))).toEqual([manga]);
  });

  it('authors match any of an item\'s authors, ignoring capitals', () => {
    expect(matchesPicks(manga, { ...noPicks(), author: ['daisuke hagiwara'] })).toBe(true);
    expect(matchesPicks(novel, { ...noPicks(), author: ['HERO'] })).toBe(false);
  });

  it('"not set" finds items without a language', () => {
    const p = { ...noPicks(), lang: [NONE] };
    expect([manga, novel, bare].filter((b) => matchesPicks(b, p))).toEqual([bare]);
  });

  it('no choices: everything', () => {
    expect([manga, novel, bare].every((b) => matchesPicks(b, noPicks()))).toBe(true);
  });

  it('reads saved lists and the old single values', () => {
    expect(parseStored('["Manga","Novel"]')).toEqual(['Manga', 'Novel']);
    expect(parseStored('Manga')).toEqual(['Manga']);
    expect(parseStored('')).toEqual([]);
    expect(parseStored('[broken')).toEqual([]);
  });
});
