import { describe, expect, it } from 'vitest';
import { langAttr } from '../src/lib/languages';

describe('langAttr', () => {
  it('gives the language code of a title in another language', () => {
    expect(langAttr('Japanese')).toBe('ja');
    expect(langAttr('Turkish')).toBe('tr');
    expect(langAttr('Dutch')).toBe('nl');
  });

  it('gives nothing for English (the app language) or an unknown language', () => {
    expect(langAttr('English')).toBeUndefined();
    expect(langAttr('')).toBeUndefined();
    expect(langAttr('Klingon')).toBeUndefined();
  });
});
