/**
 * "Find in shop" links (issue #3): shops picked by where the book was published, no prices, no API calls.
 * The ISBN's registration group says the country; without an ISBN, the book's language does.
 * Without an ISBN the shops are searched by title and author (or a CD's barcode).
 */
import { isbnRegion } from './isbnRegion';

export interface ShopLink {
  name: string;
  url: string;
}

type Region = 'nl' | 'tr' | 'jp' | 'other';

function regionOf(isbn13: string, language: string): Region {
  if (isbn13) {
    const area = isbnRegion(isbn13)?.area ?? '';
    if (area.startsWith('Netherlands')) return 'nl';
    if (area === 'Turkey') return 'tr';
    if (area === 'Japan') return 'jp';
    return 'other';
  }
  if (language === 'Dutch') return 'nl';
  if (language === 'Turkish') return 'tr';
  if (language === 'Japanese') return 'jp';
  return 'other';
}

const q = encodeURIComponent;
const amazon = (domain: string, name: string) => (s: string) => ({ name, url: `https://www.${domain}/s?k=${q(s)}` });
const bol = (s: string) => ({ name: 'bol.com', url: `https://www.bol.com/nl/nl/s/?searchtext=${q(s)}` });
const kitapyurdu = (s: string) => ({ name: 'Kitapyurdu', url: `https://www.kitapyurdu.com/index.php?route=product/search&filter_name=${q(s)}` });
const dr = (s: string) => ({ name: 'D&R', url: `https://www.dr.com.tr/search?q=${q(s)}` });

const SHOPS: Record<Region, ((s: string) => ShopLink)[]> = {
  nl: [bol, amazon('amazon.nl', 'Amazon.nl')],
  tr: [kitapyurdu, dr, amazon('amazon.com.tr', 'Amazon.com.tr')],
  jp: [amazon('amazon.co.jp', 'Amazon.co.jp')],
  other: [amazon('amazon.com', 'Amazon.com'), bol],
};

export interface Shoppable {
  isbn13?: string;
  title?: string;
  authors?: string[];
  barcode?: string;
  language?: string;
}

/**
 * Shops to look for an item in. `regionFrom` decides the country when the item itself can't
 * (a series volume without a known ISBN is published where the rest of the series is).
 */
export function shopLinks(item: Shoppable, regionFrom: Shoppable = item): ShopLink[] {
  const isbn = item.isbn13 ?? '';
  const search = isbn || item.barcode || [item.title, item.authors?.[0]].filter(Boolean).join(' ').trim();
  if (!search) return [];
  const region = regionOf(isbn || regionFrom.isbn13 || '', item.language || regionFrom.language || '');
  const links = SHOPS[region].map((shop) => shop(search));
  // Kinokuniya opens the book itself from its ISBN (its search page isn't reliable).
  if (region === 'jp' && isbn) links.unshift({ name: 'Kinokuniya', url: `https://www.kinokuniya.co.jp/f/dsg-01-${isbn}` });
  return links;
}
