import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { groupReleases, parseChangelog, releaseNotes } from '../src/lib/changelog';

const md = `# Changelog

Intro text with - a dash.

## 1.3.0 — 2026-12-01
- New thing
- Another thing

## 1.2.1 — 2026-11-30
- A fix

## 1.2.0 — 2026-11-29
- Feature
`;

describe('changelog', () => {
  it('reads versions, dates and bullets', () => {
    expect(parseChangelog(md)).toEqual([
      { version: '1.3.0', date: '2026-12-01', items: ['New thing', 'Another thing'] },
      { version: '1.2.1', date: '2026-11-30', items: ['A fix'] },
      { version: '1.2.0', date: '2026-11-29', items: ['Feature'] },
    ]);
  });
  it('folds fix-only updates into their feature version', () => {
    expect(groupReleases(parseChangelog(md))).toEqual([
      { version: '1.3.0', date: '2026-12-01', items: ['New thing', 'Another thing'], fixes: false },
      { version: '1.2.1', date: '2026-11-30', items: ['Feature'], fixes: true },
    ]);
  });
  it('makes release notes for one version', () => {
    expect(releaseNotes(parseChangelog(md), '1.3.0')).toBe('- New thing\n- Another thing');
    expect(releaseNotes(parseChangelog(md), '9.9.9')).toBe('');
  });
});

describe('CHANGELOG.md', () => {
  const releases = parseChangelog(readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8'));
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

  it('has an entry for the version in package.json, at the top', () => {
    expect(releases[0]?.version).toBe(pkg.version);
  });
  it('lists every version once, newest first, each with at least one line', () => {
    const num = (v: string) => v.split('.').map(Number).reduce((a, n) => a * 1000 + n, 0);
    for (let i = 1; i < releases.length; i++) expect(num(releases[i - 1].version)).toBeGreaterThan(num(releases[i].version));
    for (const r of releases) expect(r.items.length).toBeGreaterThan(0);
  });
});
