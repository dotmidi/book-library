import { roomy } from './layout.svelte';

/** Tiny hash router (GitHub Pages has no server-side routing). */
export interface Route {
  name: 'library' | 'add' | 'series' | 'book' | 'edit' | 'new' | 'stats' | 'shelf' | 'more' | 'import' | 'friends' | 'friend' | 'friendBook' | 'friendShelf' | 'whatsnew' | 'preview' | 'notfound';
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
  if (a === 'shelf') return { name: 'shelf', params: {}, query };
  if (a === 'stats') return { name: 'stats', params: {}, query };
  if (a === 'friends' && !b) return { name: 'friends', params: {}, query };
  if (a === 'friends' && b && !c) return { name: 'friend', params: { code: b }, query };
  if (a === 'friends' && b && c === 'book' && parts[3]) return { name: 'friendBook', params: { code: b, id: parts[3] }, query };
  if (a === 'friends' && b && c === 'shelf') return { name: 'friendShelf', params: { code: b }, query };
  if (a === 'more') return { name: 'more', params: {}, query };
  if (a === 'import') return { name: 'import', params: {}, query };
  if (a === 'whats-new') return { name: 'whatsnew', params: {}, query };
  return { name: 'notfound', params: {}, query };
}

/**
 * The list on screen ('' for any other page). On a wide screen a book opens in a panel beside its
 * list, so going from book to book, or closing one, stays on the same list. With ?full it's a page.
 */
export function listOf(r: Route): string {
  const paned = roomy.current && !r.query.has('full');
  if (r.name === 'library' || (r.name === 'book' && paned)) return '#/';
  if (r.name === 'friend' || (r.name === 'friendBook' && paned)) return `#/friends/${r.params.code}`;
  return '';
}

/** Lists keep your place: coming back from a book puts you where you were. Other pages open at the top. */
const SCROLL_KEY = 'bl.scroll';

function loadPlaces(): Record<string, number> {
  try {
    return JSON.parse(sessionStorage.getItem(SCROLL_KEY) ?? '{}') as Record<string, number>;
  } catch {
    return {};
  }
}

/**
 * Scroll to y once the page is tall enough (it renders over a frame or two). With a book: the list
 * had that one open beside it, so its rows were shorter; if y no longer shows it, go to the book.
 */
function scrollBackTo(y: number, book = '') {
  const started = performance.now();
  const step = () => {
    window.scrollTo(0, y);
    const item = book ? document.querySelector(`[data-book="${CSS.escape(book)}"]`) : null;
    if (item) {
      const { top, bottom } = item.getBoundingClientRect();
      if (top < 56 || bottom > innerHeight) item.scrollIntoView({ block: 'center' });
      return;
    }
    if (Math.abs(window.scrollY - y) > 2 && performance.now() - started < 1500) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

class Router {
  route = $state<Route>(parse());
  private places = typeof window === 'undefined' ? {} : loadPlaces();
  /** The book that was open beside each list when you left it. */
  private openBooks: Record<string, string> = {};
  constructor() {
    if (typeof window !== 'undefined') {
      // The app decides where each page starts, not the browser.
      if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
      addEventListener('hashchange', () => {
        // Still the page you're leaving: remember how far down you were.
        const from = listOf(this.route);
        if (from) {
          this.places[from] = window.scrollY;
          this.openBooks[from] = this.route.params.id ?? '';
          try {
            sessionStorage.setItem(SCROLL_KEY, JSON.stringify(this.places));
          } catch {
            /* ignore */
          }
        }
        this.route = parse();
        const to = listOf(this.route);
        if (to && to === from) return;
        const y = this.places[to] ?? 0;
        window.scrollTo(0, 0);
        if (y > 0) scrollBackTo(y, this.route.params.id ? '' : this.openBooks[to]);
      });
    }
  }
  /** Re-read the hash (after the OAuth redirect handler rewrote it). */
  sync() {
    const from = listOf(this.route);
    this.route = parse();
    // Saving an edit, or leaving the full page, lands on the book beside its list: back to your place in it.
    const to = listOf(this.route);
    if (to && to !== from) scrollBackTo(this.places[to] ?? 0);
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
