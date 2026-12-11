import { describe, expect, it } from 'vitest';
import { formatDayShort, parseReadStatus, shownStatus, withReadRules } from '../src/lib/readStatus';
import { emptyBook } from '../src/lib/types';

describe('reading status', () => {
  it('parses English, Dutch and Turkish words', () => {
    expect(parseReadStatus(' Read ')).toBe('Read');
    expect(parseReadStatus('uitgelezen')).toBe('Read');
    expect(parseReadStatus('okuyorum')).toBe('Currently reading');
    expect(parseReadStatus('TBR')).toBe('Not read');
    expect(parseReadStatus("didn't finish")).toBe('Did not finish');
    expect(parseReadStatus('')).toBe('');
    expect(parseReadStatus(42)).toBe('');
  });

  it('keeps the read date only while the status is Read', () => {
    const b = { ...emptyBook(), read_status: 'Read' as const, date_read: '2026-01-02' };
    expect(withReadRules(b).date_read).toBe('2026-01-02');
    expect(withReadRules({ ...b, read_status: 'Currently reading' as const }).date_read).toBe('');
    expect(withReadRules({ ...b, read_status: 'Did not finish' as const }).date_read).toBe('');
    expect(withReadRules({ ...b, read_status: '' as const }).date_read).toBe('');
  });

  it('ignores the status of wishlist books', () => {
    const b = { ...emptyBook(), read_status: 'Read' as const, date_read: '2026-01-02', wishlist: true };
    expect(shownStatus(b)).toBe('');
    expect(shownStatus({ ...b, wishlist: false })).toBe('Read');
  });

  it('gives music no reading status', () => {
    const b = { ...emptyBook(), read_status: 'Read' as const, date_read: '2026-01-02' };
    expect(shownStatus({ ...b, category: 'Manga' })).toBe('Read');
    expect(shownStatus({ ...b, category: 'CD' })).toBe('');
    expect(shownStatus({ ...b, barcode: '5099902988016' })).toBe('');
    expect(shownStatus({ ...b, category: 'Vinyl' })).toBe('');
  });
});

describe('short read date', () => {
  const today = new Date('2026-12-12T12:00:00');
  it('leaves out the year this year, and the day before that', () => {
    expect(formatDayShort('2026-12-01', today)).toBe(new Date('2026-12-01T12:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' }));
    expect(formatDayShort('2025-06-14', today)).toBe(new Date('2025-06-14T12:00:00').toLocaleDateString(undefined, { month: 'short', year: 'numeric' }));
    expect(formatDayShort('not a date', today)).toBe('not a date');
  });
});
