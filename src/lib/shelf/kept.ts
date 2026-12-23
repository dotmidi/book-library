/** Whose bookcase something kept on the device belongs to: yours, or a friend's. */
export const scopeOf = (friend: string) => (friend ? `friend-${friend}` : 'mine');

/** A friend you removed: the covers and spines kept for their bookcase go too. */
export async function forgetFriendShelf(code: string): Promise<void> {
  try {
    const folder = `/${encodeURIComponent(scopeOf(code))}/`;
    for (const store of ['shelf-covers-1', 'shelf-sheets-1']) {
      if (!(await caches.has(store))) continue;
      const cache = await caches.open(store);
      for (const req of await cache.keys()) if (new URL(req.url).pathname.startsWith(folder)) await cache.delete(req);
    }
  } catch {
    /* nothing kept */
  }
}
