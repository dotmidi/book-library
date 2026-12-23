<!-- The 3D bookcase: scroll along the shelves, pull a book out, turn it around. -->
<script lang="ts">
  import { onDestroy, tick, untrack } from 'svelte';
  import { friends } from '../lib/friends/store.svelte';
  import { scopeOf } from '../lib/shelf/kept';
  import { library } from '../lib/store/library.svelte';
  import { inCollection } from '../lib/borrow';
  import { findSummary } from '../lib/lookup/summary';
  import { arrange, type ShelfBook } from '../lib/shelf/arrange';
  import type { Bookcase } from '../lib/shelf/scene';
  import { t } from '../lib/strings';
  import { isMusic } from '../lib/categories';
  import Dots from '../components/Dots.svelte';
  import SongList from '../components/SongList.svelte';

  /** A friend's library instead of yours: shown as it is, nothing is saved in their sheet. */
  let { friend = '' }: { friend?: string } = $props();

  const theirs = $derived(friend ? friends.libraries[friend] : undefined);
  const source = $derived(friend ? theirs?.books : library.books);
  const title = $derived(friend ? t.friendLibraryName(theirs?.name || friends.friends.find((f) => f.code === friend)?.name || '?') : t.bookcaseTitle);

  let canvas = $state<HTMLCanvasElement>();
  let box = $state<HTMLElement>();
  /** Where the page starts: under the header, and under a message such as "connection timed out". */
  let top = $state<number>();
  $effect(() => {
    if (!box) return;
    const measure = () => (top = box!.getBoundingClientRect().top + scrollY);
    // What's above can come, go or grow. (The page as a whole may stay as high as the screen then.)
    const page = box.closest('main')!.parentElement!;
    const sizes = new ResizeObserver(measure);
    const follow = () => {
      for (const el of page.children) sizes.observe(el);
      measure();
    };
    follow();
    const parts = new MutationObserver(follow);
    parts.observe(page, { childList: true });
    return () => {
      sizes.disconnect();
      parts.disconnect();
    };
  });
  let items = $state.raw<ShelfBook[]>([]);
  let status = $state<'loading' | 'ready' | 'failed'>('loading');
  let opened = $state(-1);
  let tip = $state({ index: -1, x: 0, y: 0 });
  let list = $state<HTMLElement>();
  let bar = $state<HTMLElement>();
  let shelf: Bookcase | undefined;

  const book = $derived(items[opened]?.book);
  onDestroy(() => shelf?.release());

  /** The song list's place: beside the album, or below it on a narrow screen. */
  function room(i: number) {
    if (!items[i] || !isMusic(items[i].book) || !canvas) return { right: 0, bottom: 0 };
    const { clientWidth: w, clientHeight: h } = canvas;
    return w >= 800 ? { right: Math.min(420, w * 0.42), bottom: 0 } : { right: 0, bottom: h * 0.4 + 60 };
  }

  $effect(() => {
    if (!friend) return;
    // Loading writes to what it reads: untracked, or it would start itself again and again.
    untrack(() => {
      friends.load();
      friends.open(friend);
    });
  });
  $effect(() => {
    if (friend && friends.libraryErrors[friend] && !theirs) status = 'failed';
  });

  let start = $state(0);
  const loaded = $derived(!!source);
  // Starts once, as soon as the books are there (a friend's come from their sheet first).
  $effect(() => {
    void start;
    if (!canvas || !loaded) return;
    const books = untrack(() => $state.snapshot(source!).filter((b) => inCollection(b) && !(friend && b.borrowed_from)));
    let gone = false;
    let watch: ResizeObserver | undefined;
    (async () => {
      try {
        const { Bookcase } = await import('../lib/shelf/scene');
        if (gone || !canvas) return;
        items = arrange(books);
        const media = (q: string) => matchMedia(q).matches;
        // A phone gets lighter pictures and shadows; on its small screen they look the same.
        const lite = media('(pointer: coarse)') && Math.min(screen.width, screen.height) < 768;
        shelf = new Bookcase(canvas, items, { dark: media('(prefers-color-scheme: dark)'), still: media('(prefers-reduced-motion: reduce)'), lite, scope: scopeOf(friend) }, {
          onready: () => (status = 'ready'),
          onrestored: () => {
            opened = -1;
            status = 'loading';
            start++;
          },
          onopen: (i) => (opened = i),
          onpoint: (index, x, y) => {
            if (index !== tip.index || x !== tip.x || y !== tip.y) tip = { index, x, y };
          },
          labels: { pages: t.pagesCount },
          room,
          message: () => Math.max(0, box!.getBoundingClientRect().top + scrollY - (document.querySelector<HTMLElement>('.topbar')?.offsetHeight ?? Infinity)),
        });
        if (import.meta.env.DEV) (window as unknown as { __shelf?: Bookcase }).__shelf = shelf;
        watch = new ResizeObserver(() => shelf?.resize());
        watch.observe(canvas);
      } catch (e) {
        console.error(e);
        if (!gone) status = 'failed';
      }
    })();
    return () => {
      gone = true;
      watch?.disconnect();
      shelf?.dispose();
    };
  });

  // No summary yet: look one up for the back and save it in the sheet, like the book's own page does.
  // A friend's book only shows it.
  $effect(() => {
    if (!book?.isbn13 || (friend ? book.summary : library.get(book.id)?.summary)) return;
    const { id, isbn13 } = book;
    let cancelled = false;
    // Only when you stop on a book: the arrow keys can pass many.
    const timer = setTimeout(async () => {
      const summary = await findSummary(isbn13);
      if (cancelled || !summary) return;
      if (!friend && !library.get(id)?.summary) library.update(id, { summary });
      shelf?.setSummary(id, summary);
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  });

  // ---- Mouse and finger: drag along the shelves, tap a book; with one open, drag turns it. ----
  let drag: { id: number; x: number; y: number; moved: number; speed: number; at: number; spin: boolean; across: number; way: '' | 'x' | 'y' } | null = null;

  const spot = (e: MouseEvent): [number, number] => {
    const r = canvas!.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };

  // Two fingers zoom, and move along with them.
  const fingers = new Map<number, [number, number]>();
  const between = () => {
    const [[ax, ay], [bx, by]] = [...fingers.values()];
    return { x: (ax + bx) / 2, y: (ay + by) / 2, apart: Math.max(20, Math.hypot(ax - bx, ay - by)) };
  };

  function down(e: PointerEvent) {
    if (!shelf || status !== 'ready' || e.button) return;
    canvas!.setPointerCapture(e.pointerId);
    if (e.pointerType === 'touch') fingers.set(e.pointerId, spot(e));
    if (fingers.size > 1) {
      drag = null;
      return;
    }
    drag = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      moved: 0,
      speed: 0,
      at: performance.now(),
      spin: opened >= 0,
      across: 0,
      way: '',
    };
  }
  function move(e: PointerEvent) {
    if (!shelf || status !== 'ready') return;
    if (fingers.has(e.pointerId)) {
      const was = fingers.size === 2 ? between() : null;
      fingers.set(e.pointerId, spot(e));
      if (was && opened < 0) {
        const now = between();
        shelf.point(-1);
        shelf.pan(was.y - now.y, true, was.x - now.x, now.y);
        shelf.zoomAt(now.apart / was.apart, now.x, now.y, true);
      }
    }
    if (drag?.id === e.pointerId) {
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      const now = performance.now();
      drag.moved += Math.abs(dx) + Math.abs(dy);
      if (drag.moved > 6) {
        if (drag.spin) shelf.spin(dx, dy);
        else {
          shelf.point(-1);
          // It either turns or moves up and down, so a swipe doesn't do a bit of both.
          drag.way ||= Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
          const x = drag.way === 'y' ? 0 : dx;
          const y = drag.way === 'x' ? 0 : dy;
          const rate = 1000 / Math.max(1, now - drag.at);
          shelf.pan(-y, true, -x, spot(e)[1]);
          drag.speed = 0.6 * drag.speed - 0.4 * y * rate;
          drag.across = 0.6 * drag.across - 0.4 * x * rate;
        }
      }
      drag.x = e.clientX;
      drag.y = e.clientY;
      drag.at = now;
      return;
    }
    if (e.pointerType !== 'mouse') return;
    const [x, y] = spot(e);
    shelf.look((x / canvas!.clientWidth) * 2 - 1, (y / canvas!.clientHeight) * 2 - 1);
    const i = opened >= 0 ? -1 : shelf.pick(x, y);
    shelf.point(i);
    canvas!.style.cursor = i >= 0 ? 'pointer' : opened >= 0 ? 'grab' : '';
  }
  function up(e: PointerEvent) {
    fingers.delete(e.pointerId);
    const d = drag;
    drag = null;
    if (!shelf || !d || d.id !== e.pointerId) return;
    if (d.moved > 6) {
      if (!d.spin && performance.now() - d.at < 60) shelf.throw(d.speed, d.across, spot(e)[1]);
      return;
    }
    const [x, y] = spot(e);
    if (opened >= 0) {
      if (shelf.onBook(x, y)) shelf.turn();
      else close();
      return;
    }
    shelf.tapAt(x, y, e.pointerType !== 'mouse');
  }
  function wheel(e: WheelEvent) {
    e.preventDefault();
    if (opened >= 0 || status !== 'ready') return;
    // A trackpad's pinch comes as a wheel with Ctrl, in small steps.
    const by = e.deltaY * (e.deltaMode === 1 ? 32 : 1);
    shelf?.zoomAt(Math.exp(-by * (e.ctrlKey ? 0.01 : 0.0018)), ...spot(e));
  }
  // The page itself must not scroll along: needs a listener that may say so.
  $effect(() => {
    const el = canvas;
    el?.addEventListener('wheel', wheel, { passive: false });
    return () => el?.removeEventListener('wheel', wheel);
  });

  // ---- Keyboard: Tab goes through the books (a list screen readers can read too). ----
  async function pull(i: number) {
    await shelf?.open(i);
    await tick();
    bar?.querySelector('button')?.focus({ preventScroll: true });
  }
  async function close() {
    const i = opened;
    shelf?.close();
    await tick(); // the list can't take the focus while a book is open
    list?.querySelectorAll('button')[i]?.focus({ preventScroll: true });
  }
  function key(e: KeyboardEvent) {
    if (!shelf || e.altKey || e.ctrlKey || e.metaKey) return;
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (opened >= 0) {
      if (e.key === 'Escape') close();
      else if (step && items[opened + step]) shelf.open(opened + step);
      else return;
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') shelf.pan(e.key === 'ArrowDown' ? 160 : -160);
    else if (step) {
      const buttons = [...(list?.querySelectorAll('button') ?? [])];
      const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
      buttons[Math.min(buttons.length - 1, Math.max(0, at + step))]?.focus({ preventScroll: true });
    } else return;
    e.preventDefault();
  }
  const byKeyboard = (el: Element) => el.matches(':focus-visible');
</script>

<svelte:window onkeydown={key} />

<!-- The bottom bar's Friends tab goes to the list of friends, not back to this one. -->
{#if friend}<a class="back" href="#/friends/{friend}">‹ {title}</a>{/if}
<div class="shelf" bind:this={box} style:--top={top === undefined ? null : `${top}px`}>
  <h1 class="visually-hidden">{title}</h1>
  <canvas
    bind:this={canvas}
    class:shown={status === 'ready'}
    aria-hidden="true"
    onpointerdown={down}
    onpointermove={move}
    onpointerup={up}
    onpointercancel={(e) => {
      fingers.delete(e.pointerId);
      drag = null;
    }}
    onpointerleave={() => opened < 0 && !drag && shelf?.point(-1)}
  ></canvas>

  {#if status === 'loading'}
    <p class="middle" role="status"><Dots text={t.loadingShort} /></p>
  {:else if status === 'failed'}
    <p class="middle">{(friend && friends.libraryErrors[friend]) || t.bookcaseFailed}</p>
  {:else}
    <ul class="visually-hidden" bind:this={list} inert={opened >= 0}>
      {#each items as s, i (s.book.id)}
        <li>
          <button
            tabindex={i === 0 || tip.index === i ? 0 : -1}
            onfocus={(e) => byKeyboard(e.currentTarget) && shelf?.point(i, true)}
            onblur={() => shelf?.point(-1)}
            onclick={() => pull(i)}>{s.book.title || s.book.isbn13 || s.book.barcode}</button
          >
        </li>
      {/each}
    </ul>
  {/if}

  {#if tip.index >= 0 && opened < 0}
    <div class="tip" aria-hidden="true" style="left: {tip.x}px; top: max({tip.y}px, 3.2rem)">{items[tip.index].book.title}</div>
  {/if}

  {#if book && isMusic(book)}
    <div class="songs"><SongList {book} onsongs={(names) => shelf?.setSongs(book.id, names)} /></div>
  {/if}

  {#if book}
    <div class="bar" bind:this={bar} role="group" aria-label={book.title}>
      <button onclick={() => shelf?.turn()}>{t.turnAround}</button>
      <a class="button" href={friend ? `#/friends/${friend}/book/${book.id}` : `#/book/${book.id}`}>{t.view}</a>
      <button class="x" aria-label={t.close} title={t.close} onclick={close}>✕</button>
    </div>
  {/if}
</div>

<style>
  .shelf {
    position: relative;
    height: calc(100dvh - var(--top, 3.5rem + var(--safe-top)) - var(--nav-h) - var(--safe-bottom));
    min-height: 320px;
    overflow: hidden;
    background: #d9cfc0;
  }
  @media (min-width: 800px) {
    .shelf {
      height: calc(100dvh - var(--top, 3.5rem + var(--safe-top)));
    }
  }
  canvas {
    display: block;
    width: 100%;
    height: 100%;
    touch-action: none;
    opacity: 0;
    transition: opacity 0.5s;
  }
  canvas.shown {
    opacity: 1;
  }
  .middle {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    margin: 0;
    color: #3a332b;
  }
  @media (prefers-color-scheme: dark) {
    .shelf {
      background: #191613;
    }
    .middle {
      color: #d8cfc4;
    }
  }
  .tip {
    position: absolute;
    transform: translate(-50%, calc(-100% - 10px));
    max-width: 18rem;
    padding: 0.3rem 0.7rem;
    border-radius: 8px;
    background: var(--surface);
    color: var(--text);
    box-shadow: var(--shadow);
    font-size: 0.85rem;
    font-weight: 600;
    text-align: center;
    pointer-events: none;
  }
  .songs {
    position: absolute;
    display: grid;
    left: var(--s3, 0.75rem);
    right: var(--s3, 0.75rem);
    bottom: 76px;
    height: calc(40% - 16px);
  }
  @media (min-width: 800px) {
    .songs {
      left: auto;
      right: 32px;
      top: 10%;
      bottom: 16%;
      width: min(360px, 38%);
      height: auto;
    }
  }
  .bar {
    position: absolute;
    left: 50%;
    bottom: var(--s4);
    transform: translateX(-50%);
    display: flex;
    gap: var(--s2);
    white-space: nowrap;
  }
  .back {
    display: block;
    width: fit-content;
    max-width: 100%;
    padding: var(--s3) var(--s4);
    text-decoration: none;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .bar .x {
    width: 44px;
    padding: 0;
  }
</style>
