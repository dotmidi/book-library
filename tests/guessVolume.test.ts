import { afterEach, describe, expect, it, vi } from 'vitest';
import { guessVolume } from '../src/lib/scan/guessVolume';
import { emptyBook, type Book } from '../src/lib/types';

// Without AniList's two seconds between requests.
vi.mock('../src/lib/lookup/limits', () => ({ limits: { anilist: { fetch: (url: string, init: RequestInit) => fetch(url, init) } } }));
const { hasName, mapAniList, pickCandidate, searchAniList, seriesNamed } = await import('../src/lib/lookup/seriesInfo');

let n = 0;
const book = (title: string, isbn13 = '', more: Partial<Book> = {}): Book => ({ ...emptyBook(), id: `b${++n}`, title, isbn13, language: 'Turkish', ...more });

describe('guessVolume', () => {
  const v2 = book('Şifacı Günceleri, Vol. 2', '9786256335097');
  const v5 = book('Şifacı Günceleri, Vol. 5', '9786256187467');

  it('counts on from a volume with a neighbouring ISBN', () => {
    expect(guessVolume('9786256187474', [v2, v5])).toEqual({ key: 'sifaci gunceleri', volume: 6 });
    expect(guessVolume('9786256187481', [v2, v5])).toEqual({ key: 'sifaci gunceleri', volume: 7 });
  });

  it('otherwise suggests the first missing volume of the last series scanned', () => {
    expect(guessVolume('9786259861272', [v2, v5], [book('Horimiya, Vol. 3', '', { language: 'English' }), v2])).toEqual({ key: 'sifaci gunceleri', volume: 1 });
  });

  it('suggests nothing without a clue, or in another language', () => {
    expect(guessVolume('9786259861272', [v2, v5])).toBeNull();
    expect(guessVolume('9784757553200', [v2, v5], [v2])).toBeNull();
    expect(guessVolume('9786259861272', [v2], [book('Nutuk')])).toBeNull();
  });

  it("doesn't suggest a volume you own, but does one on the wishlist", () => {
    const v6 = book('Şifacı Günceleri, Vol. 6');
    expect(guessVolume('9786256187474', [v5, v6])).toBeNull();
    expect(guessVolume('9786256187474', [v5, { ...v6, wishlist: true }])?.volume).toBe(6);
  });
});

const staff = { nodes: [{ name: { full: 'Natsu Hyuuga', native: '日向夏' } }] };
const title = { english: 'The Apothecary Diaries', romaji: 'Kusuriya no Hitorigoto' };
const MANGA = { id: 99022, title, synonyms: ['Şifacı Günceleri'], format: 'MANGA', staff };
const NOVEL = { ...MANGA, id: 99026, format: 'NOVEL' };

/** AniList stand-in: nothing by name, these by author. */
function aniList(theirs: unknown[]) {
  const asked: string[] = [];
  vi.stubGlobal('fetch', async (_: string, init: RequestInit) => {
    const { query } = JSON.parse(String(init.body)) as { query: string };
    const byAuthor = query.includes('Staff(');
    asked.push(byAuthor ? 'author' : 'name');
    return new Response(JSON.stringify({ data: byAuthor ? { Staff: { staffMedia: { nodes: theirs } } } : { Page: { media: [] } } }));
  });
  return asked;
}

describe('series by a translated name', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('matches any name AniList lists, and authors in their own script', () => {
    const cands = mapAniList([NOVEL, MANGA]);
    expect(hasName(cands[0], 'Sifaci Günceleri')).toBe(true);
    expect(hasName(cands[0], 'Şifacı')).toBe(false);
    expect(pickCandidate(cands, 'Şifacı Günceleri', false, '日向夏')?.id).toBe(99022);
  });

  it('takes the one with that title before one that only has it as another name', () => {
    const cands = mapAniList([
      { id: 1, title: { english: 'Bakemonogatari: Monster Tale', romaji: 'Bakemonogatari' }, format: 'NOVEL', staff: { nodes: [{ name: { full: 'NISIOISIN' } }] } },
      { id: 2, title: { english: 'Bakemonogatari' }, format: 'MANGA', staff: { nodes: [{ name: { full: 'Oh! Great' } }] } },
    ]);
    expect(pickCandidate(cands, 'Bakemonogatari', false, 'Nisioisin')?.id).toBe(2);
  });

  it("looks through the author's series when the name finds nothing", async () => {
    const asked = aniList([MANGA, { ...MANGA, id: 7, title: { english: 'Another One' }, synonyms: [] }]);
    expect((await searchAniList('Şifacı Günceleri', 'Natsu Hyuuga')).map((c) => c.id)).toEqual([99022]);
    expect(asked).toEqual(['name', 'author']);
  });

  it('gives the name with its accents, and the kind when there is only one', async () => {
    aniList([MANGA, NOVEL]);
    expect(await seriesNamed('Sifaci Günceleri', ['Natsu Hyuuga'])).toEqual({ name: 'Şifacı Günceleri', kind: '' });
    aniList([MANGA]);
    expect(await seriesNamed('the apothecary diaries', ['Natsu Hyuuga'])).toEqual({ name: 'the apothecary diaries', kind: 'manga' });
  });

  it('leaves a book by someone else alone', async () => {
    aniList([MANGA]);
    expect(await seriesNamed('Sifaci Günceleri', ['Somebody Else'])).toBeNull();
    expect(await seriesNamed('Sifaci Günceleri', [])).toBeNull();
  });
});
