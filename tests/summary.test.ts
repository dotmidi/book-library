import { describe, expect, it } from 'vitest';
import { cleanSummary, isForeign, translateLink } from '../src/lib/lookup/summary';
import { mapGoogleBooks } from '../src/lib/lookup/googlebooks';

describe('cleanSummary', () => {
  it('turns Google Books HTML into plain paragraphs', () => {
    expect(cleanSummary('<p><b>A story</b> about art.</p><p>Two girls&nbsp;&amp; manga.<br>The end.</p>')).toBe(
      'A story about art.\n\nTwo girls & manga.\nThe end.',
    );
  });

  it('decodes number entities and quotes', () => {
    expect(cleanSummary('It&#39;s &quot;fine&quot; &#x2014; really')).toBe('It\'s "fine" — really');
  });

  it("drops Open Library's source links and edition lists", () => {
    const ol = 'A boy meets a vampire. ([source][1])\n\n[1]: https://example.com/x\n----------\nAlso contained in:\n- Something';
    expect(cleanSummary(ol)).toBe('A boy meets a vampire.');
  });

  it('handles the other ways Open Library notes its sources', () => {
    expect(cleanSummary('Dobby warns Harry.\r\n\r\nThe attacks begin.\r\n\r\n[Source][1]')).toBe('Dobby warns Harry.\n\nThe attacks begin.');
    expect(cleanSummary('One final battle.\r\n\r\n([source](https://example.com/book))\r\n\r\n---\r\n\r\nSee also:\r\n\r\n- [Part 2](https://openlibrary.org/works/x)')).toBe('One final battle.');
  });

  it('keeps Japanese text as it is', () => {
    expect(cleanSummary('夜のメイド喫茶で何かが起こる!?')).toBe('夜のメイド喫茶で何かが起こる!?');
  });

  it("drops a library record's quotes and source, and the book's small print", () => {
    expect(cleanSummary('"Kirito is stuck in "Sword Art Online" until the game is beaten"--')).toBe('Kirito is stuck in "Sword Art Online" until the game is beaten');
    expect(cleanSummary('"A story."--Provided by publisher.')).toBe('A story.');
    expect(cleanSummary('A story about smoking. --')).toBe('A story about smoking.');
    expect(cleanSummary('"First published in Japan in 2019 by SQUARE ENIX CO., LTD"--Colophon.')).toBe('');
    expect(cleanSummary('"A triumph."--The Guardian')).toBe('"A triumph."--The Guardian');
  });

  it('is empty for nothing', () => {
    expect(cleanSummary('')).toBe('');
  });
});

describe('Google Books lookup', () => {
  it('brings the description along as the summary', () => {
    const m = mapGoogleBooks('9781974740741', [
      { volumeInfo: { title: 'Look Back', description: '<p>A story about art.</p>', industryIdentifiers: [{ type: 'ISBN_13', identifier: '9781974740741' }] } },
    ]);
    expect(m?.summary).toBe('A story about art.');
  });
});

describe('Translate button', () => {
  it('shows for other scripts and for books not in English', () => {
    expect(isForeign('夜のメイド喫茶で', 'English')).toBe(true);
    expect(isForeign('Bir varmış bir yokmuş', 'Turkish')).toBe(true);
    expect(isForeign('A heart-wrenching story — really “good”.', 'English')).toBe(false);
    expect(isForeign('Café déjà vu', '')).toBe(false);
    expect(isForeign('', 'Japanese')).toBe(false);
  });

  it('opens Google Translate into English with the text filled in', () => {
    const url = new URL(translateLink('夜のメイド'));
    expect(url.host).toBe('translate.google.com');
    expect(url.searchParams.get('tl')).toBe('en');
    expect(url.searchParams.get('text')).toBe('夜のメイド');
  });

  it('cuts very long text so the link stays short', () => {
    expect(translateLink('夜'.repeat(5000)).length).toBeLessThan(6200);
  });
});
