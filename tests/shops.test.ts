import { describe, expect, it } from 'vitest';
import { shopLinks } from '../src/lib/shops';

const names = (links: { name: string }[]) => links.map((l) => l.name);

describe('shop links', () => {
  it('picks shops by the ISBN country', () => {
    expect(names(shopLinks({ isbn13: '9789022584405' }))).toEqual(['Amazon.nl', 'bol.com', 'Donner']);
    expect(names(shopLinks({ isbn13: '9789401234567' }))).toEqual(['Amazon.nl', 'bol.com', 'Donner']);
    expect(names(shopLinks({ isbn13: '9786053757818' }))).toEqual(['Amazon.nl', 'Kitapyurdu', 'D&R', 'Amazon.com.tr']);
    expect(names(shopLinks({ isbn13: '9789750719387' }))).toEqual(['Amazon.nl', 'Kitapyurdu', 'D&R', 'Amazon.com.tr']);
    expect(names(shopLinks({ isbn13: '9784757587489' }))).toEqual(['Amazon.nl', 'Kinokuniya', 'Amazon.co.jp']);
    expect(names(shopLinks({ isbn13: '9780316342070' }))).toEqual(['Amazon.nl', 'bol.com', 'Donner']);
  });

  it('searches by ISBN, and Kinokuniya opens the book itself', () => {
    const [nl, kino, amazon] = shopLinks({ isbn13: '9784757587489' });
    expect(nl.url).toBe('https://www.amazon.nl/s?k=9784757587489');
    expect(kino.url).toBe('https://www.kinokuniya.co.jp/f/dsg-01-9784757587489');
    expect(amazon.url).toBe('https://www.amazon.co.jp/s?k=9784757587489');
    expect(shopLinks({ isbn13: '9789022584405' })[1].url).toBe('https://www.bol.com/nl/nl/s/?searchtext=9789022584405');
    expect(shopLinks({ isbn13: '9781408855652' })[2].url).toBe('https://www.donner.nl/zoeken/?keywords=9781408855652');
  });

  it('without an ISBN: searches title and author, country from the language', () => {
    const links = shopLinks({ title: 'Kuyucaklı Yusuf', authors: ['Sabahattin Ali', 'X'], language: 'Turkish' });
    expect(names(links)).toEqual(['Amazon.nl', 'Kitapyurdu', 'D&R', 'Amazon.com.tr']);
    expect(links[2].url).toBe('https://www.dr.com.tr/search?q=Kuyucakl%C4%B1%20Yusuf%20Sabahattin%20Ali');
  });

  it('CDs and records: Amazon.nl, bol.com and Discogs, searched by barcode', () => {
    const links = shopLinks({ title: 'Overture', barcode: '4988031825242' });
    expect(names(links)).toEqual(['Amazon.nl', 'bol.com', 'Discogs']);
    expect(links[0].url).toBe('https://www.amazon.nl/s?k=4988031825242');
    expect(links[2].url).toBe('https://www.discogs.com/search/?q=4988031825242&type=all');
    expect(names(shopLinks({ title: 'Specter', authors: ['Hoshimachi Suisei'], category: 'Vinyl' }))).toEqual(['Amazon.nl', 'bol.com', 'Discogs']);
  });

  it('a series volume without an ISBN is shopped where the series is published', () => {
    const vol = { title: 'その着せ替え人形は恋をする, Vol. 13', authors: ['福田晋一'] };
    const links = shopLinks(vol, { isbn13: '9784757587489' });
    expect(names(links)).toEqual(['Amazon.nl', 'Amazon.co.jp']);
    expect(links[1].url).toContain(encodeURIComponent('その着せ替え人形は恋をする, Vol. 13 福田晋一'));
  });

  it('nothing to search for: no links', () => {
    expect(shopLinks({ title: '', authors: [] })).toEqual([]);
  });
});
