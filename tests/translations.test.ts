import { describe, expect, it, vi } from 'vitest';
import { emptyBook, type Book } from '../src/lib/types';
import type { SeriesCandidate, SeriesFacts, VolumeInfo } from '../src/lib/lookup/seriesInfo';

// AniList and Google Books stand-ins: one series known by its English and Japanese names.
const DRESS_UP: SeriesCandidate = { id: 101583, title: 'My Dress-Up Darling', format: 'MANGA', status: 'FINISHED', volumes: 15, staff: ['Shinichi Fukuda'] };
const OTHER: SeriesCandidate = { id: 1, title: 'Something Else', format: 'MANGA', status: 'RELEASING', volumes: 3, staff: [] };
const vol = (volume: number, isbn13: string, title: string): [number, VolumeInfo] => [volume, { volume, title, isbn13, cover: `https://covers/${isbn13}`, published: '2018-03-24' }];

vi.mock('../src/lib/lookup/seriesInfo', async (orig) => {
  const real = await orig<typeof import('../src/lib/lookup/seriesInfo')>();
  return {
    ...real,
    seriesFacts: async (name: string): Promise<SeriesFacts> => {
      if (name === 'Something Else') return { candidates: [OTHER], volumes: [], at: 0 };
      // AniList finds the same series whichever name it's asked for.
      const volumes = name.startsWith('その') ? [vol(1, '9784757553200', 'その着せ替え人形は恋をする 1')] : [];
      return { candidates: [{ ...DRESS_UP, title: name }], volumes, at: 0 };
    },
  };
});

// No lookups here: these books are all manga.
vi.mock('../src/lib/lookup/bookKind.svelte', () => ({ kindsOf: () => () => 'manga', learnKinds: async () => undefined }));

const { translationsOf } = await import('../src/lib/lookup/translations');

let n = 0;
const book = (title: string, language: string, authors: string[]): Book => ({ ...emptyBook(), id: `b${++n}`, title, language, authors, isbn13: `97800000${String(n).padStart(5, '0')}` });

describe('translationsOf', () => {
  const en1 = book('My Dress-Up Darling, Vol. 1', 'English', ['Shinichi Fukuda']);
  const en2 = book('My Dress-Up Darling, Vol. 2', 'English', ['Shinichi Fukuda']);
  const ja2 = book('その着せ替え人形は恋をする, Vol. 2', 'Japanese', ['福田晋一']);
  const ja3 = book('その着せ替え人形は恋をする, Vol. 3', 'Japanese', ['福田晋一']);
  const other1 = book('Something Else, Vol. 1', 'Japanese', ['Someone']);
  const lone = book('A Single Book', 'English', ['Someone']);
  const books = [en1, en2, ja2, ja3, other1, lone];

  it('finds the same volume you own in another language', async () => {
    const r = await translationsOf(en2, books);
    expect(r.yours.map((b) => b.id)).toEqual([ja2.id]);
    expect(r.editions).toEqual([]);
  });

  it("offers the same volume found online when you don't own it in that language", async () => {
    const r = await translationsOf(en1, books);
    expect(r.yours).toEqual([]);
    expect(r.editions).toEqual([
      expect.objectContaining({ isbn13: '9784757553200', isbn10: '475755320X', language: 'Japanese', year: 2018, cover_url: 'https://covers/9784757553200' }),
    ]);
  });

  it('ignores other series and books that are no series volume', async () => {
    expect(await translationsOf(other1, books)).toEqual({ yours: [], editions: [] });
    expect(await translationsOf(lone, books)).toEqual({ yours: [], editions: [] });
  });
});
