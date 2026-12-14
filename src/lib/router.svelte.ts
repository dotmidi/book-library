/** Tiny hash router (GitHub Pages has no server-side routing). */
export interface Route {
  name: 'library' | 'add' | 'series' | 'book' | 'edit' | 'new' | 'stats' | 'more' | 'import' | 'friends' | 'friend' | 'friendBook' | 'whatsnew' | 'preview' | 'notfound';
  params: Record<string, string>;
  query: URLSearchParams;
}

function parse(): Route {
  const raw = location.hash.replace(/^#/, '') || '/';
  const [path, qs = ''] = raw.split('?');
  const query = new URLSearchParams(qs);
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
  const [a, b, c] = parts;
  if (!a) return { name: 'library', params: {}, query };
  if (a === 'add' && !b) return { name: 'add', params: {}, query };
  // A series picked from the title search (the series itself is kept in memory).
  if (a === 'add' && b === 'series') return { name: 'series', params: {}, query };
  if (a === 'new' && !b) return { name: 'new', params: {}, query };
  if (a === 'book' && b && !c) return { name: 'book', params: { id: b }, query };
  if (a === 'book' && b && c === 'edit') return { name: 'edit', params: { id: b }, query };
  if (a === 'preview' && !b) return { name: 'preview', params: {}, query };
  if (a === 'stats') return { name: 'stats', params: {}, query };
  if (a === 'friends' && !b) return { name: 'friends', params: {}, query };
  if (a === 'friends' && b && !c) return { name: 'friend', params: { code: b }, query };
  if (a === 'friends' && b && c === 'book' && parts[3]) return { name: 'friendBook', params: { code: b, id: parts[3] }, query };
  if (a === 'more') return { name: 'more', params: {}, query };
  if (a === 'import') return { name: 'import', params: {}, query };
  if (a === 'whats-new') return { name: 'whatsnew', params: {}, query };
  return { name: 'notfound', params: {}, query };
}

/** List pages keep your place: coming back from a book puts you where you were. Others open at the top. */
const KEEPS_PLACE: Route['name'][] = ['library', 'friend'];
const SCROLL_KEY = 'bl.scroll';

function loadPlaces(): Record<string, number> {
  try {
    return JSON.parse(sessionStorage.getItem(SCROLL_KEY) ?? '{}') as Record<string, number>;
  } catch {
    return {};
  }
}

/** Scroll to y once the page is tall enough (it renders over a frame or two). */
function scrollBackTo(y: number) {
  const started = performance.now();
  const step = () => {
    window.scrollTo(0, y);
    if (Math.abs(window.scrollY - y) > 2 && performance.now() - started < 1500) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

class Router {
  route = $state<Route>(parse());
  private places = typeof window === 'undefined' ? {} : loadPlaces();
  constructor() {
    if (typeof window !== 'undefined') {
      // The app decides where each page starts, not the browser.
      if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
      addEventListener('hashchange', (e) => {
        // Still the page you're leaving: remember how far down you were.
        const from = new URL(e.oldURL).hash || '#/';
        this.places[from] = window.scrollY;
        try {
          sessionStorage.setItem(SCROLL_KEY, JSON.stringify(this.places));
        } catch {
          /* ignore */
        }
        this.route = parse();
        const y = KEEPS_PLACE.includes(this.route.name) ? (this.places[location.hash || '#/'] ?? 0) : 0;
        window.scrollTo(0, 0);
        if (y > 0) scrollBackTo(y);
      });
    }
  }
  /** Re-read the hash (after the OAuth redirect handler rewrote it). */
  sync() {
    this.route = parse();
  }
}

export const router = new Router();

export function go(path: string, opts: { replace?: boolean } = {}) {
  const hash = '#' + path;
  if (opts.replace) {
    history.replaceState(null, '', hash);
    router.sync();
  } else location.hash = path;
}

export function back(fallback = '/') {
  if (history.length > 1) history.back();
  else go(fallback);
}
