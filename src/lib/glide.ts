/** What moves by itself, by a fixed name (app.css sets how); everything else on the page fades. */
const PARTS: [string, string][] = [
  ['topbar', '.topbar'],
  ['side', '.side'],
  ['toggle', '.sidetoggle'],
  ['pane', '.bookpane'],
  ['bulk', '.bulk'],
  ['title', '.titles h1'],
  ['select', '.selbtn'],
  ['search', '.toolbar input'],
  ['sort', '.toolbar .sort'],
  ['view', '.toolbar .sort + button'],
  ['shelf', '.toolbar .round'],
  ['count', '.count-line'],
];

let last = 0;
let books = 0;
const named = new Set<HTMLElement>();
/** Where the books on screen were before the change. */
const tops = new Map<HTMLElement, number>();

function name(el: HTMLElement, as: string) {
  el.style.viewTransitionName = `glide-${as}`;
  named.add(el);
}

function nameShown() {
  for (const [as, where] of PARTS) {
    const el = document.querySelector<HTMLElement>(where);
    if (el) name(el, as);
  }
  // List view: each list as one piece, its rows sit in a box together.
  document.querySelectorAll<HTMLElement>('.lib .list:has(> [data-book])').forEach((el, i) => {
    name(el, `list-${i}`);
    el.style.setProperty('view-transition-class', 'list');
  });
  /** How far the rows themselves moved: as far as the first book did. */
  let shift: number | undefined;
  for (const el of document.querySelectorAll<HTMLElement>('.grid > [data-book]')) {
    const { top, bottom, height } = el.getBoundingClientRect();
    const was = tops.get(el);
    if (was !== undefined) {
      shift ??= top - was;
      // Still on its row: it glides there. On another row it would fly over the others, so it fades instead.
      if (Math.abs(top - was - shift) < height / 2) continue;
      el.style.viewTransitionName = '';
    }
    if (bottom > 0 && top < innerHeight) {
      name(el, `book-${books++}`);
      tops.set(el, top);
    }
  }
}

function forget() {
  for (const el of named) {
    el.style.viewTransitionName = '';
    el.style.removeProperty('view-transition-class');
  }
  named.clear();
  tops.clear();
}

/** Makes a change to the Library's layout, with the books and buttons on screen gliding to their new places.
    At once in browsers that can't, and for people who asked their device for less motion. */
export async function glide(change: () => Promise<void>) {
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return change();
  const mine = ++last;
  forget();
  nameShown();
  const moving = document.startViewTransition(async () => {
    await change();
    nameShown();
  });
  // Not shown (the window is hidden, or the button was pressed again): the change itself is still made.
  moving.ready.catch(() => {});
  await moving.finished.catch(() => {});
  if (mine === last) forget();
}
