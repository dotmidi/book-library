/**
 * CHANGELOG.md → the app's "What's new" page and the GitHub release notes.
 * Entries are `## <version> — <date>` followed by `- ` lines, newest first.
 */

export interface Release {
  version: string;
  date: string;
  items: string[];
}

const HEADING = /^##\s+(\d+\.\d+\.\d+)\s+[—–-]\s+(\d{4}-\d{2}-\d{2})\s*$/;

export function parseChangelog(md: string): Release[] {
  const out: Release[] = [];
  for (const line of md.split(/\r?\n/)) {
    const h = HEADING.exec(line);
    if (h) out.push({ version: h[1], date: h[2], items: [] });
    else if (out.length && /^- \S/.test(line)) out[out.length - 1].items.push(line.slice(2).trim());
  }
  return out;
}

export interface ReleaseGroup {
  /** Newest version in the group, e.g. "1.2.11". */
  version: string;
  date: string;
  items: string[];
  /** Fix-only updates (x.y.1, x.y.2…) folded into this one. */
  fixes: boolean;
}

/**
 * One group per feature version: fix-only updates are folded into the version they fix,
 * so the page isn't a long list of tiny entries.
 */
export function groupReleases(releases: Release[]): ReleaseGroup[] {
  const groups = new Map<string, ReleaseGroup>();
  for (const r of releases) {
    const key = r.version.split('.').slice(0, 2).join('.');
    let g = groups.get(key);
    if (!g) {
      g = { version: r.version, date: r.date, items: [], fixes: false };
      groups.set(key, g);
    }
    if (r.version.endsWith('.0')) g.items.push(...r.items);
    else g.fixes = true;
  }
  return [...groups.values()];
}

/** Release notes for one version (used by the deploy to make the GitHub release). */
export function releaseNotes(releases: Release[], version: string): string {
  const r = releases.find((x) => x.version === version);
  return r ? r.items.map((i) => `- ${i}`).join('\n') : '';
}
