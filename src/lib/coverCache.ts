/** Cover pictures this page has already loaded, so a tile that shows up again shows it at once. */
export const loadedCovers = new Set<string>();

/**
 * Load the given covers quietly in the background, a few at a time, so that a filter
 * moving a book up the page finds its picture ready instead of loading it then.
 * Returns a function that stops it.
 */
export function warmCovers(urls: string[], atOnce = 4): () => void {
  const queue = urls.filter((u) => u && !loadedCovers.has(u));
  let stopped = false;
  const next = () => {
    if (stopped) return;
    const url = queue.shift();
    if (!url) return;
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    img.decoding = 'async';
    img.onload = () => {
      loadedCovers.add(url);
      next();
    };
    img.onerror = next;
    img.src = url;
  };
  const idle = window.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 200));
  idle(() => {
    for (let i = 0; i < atOnce; i++) next();
  });
  return () => (stopped = true);
}
