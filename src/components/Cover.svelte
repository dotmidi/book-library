<script lang="ts">
  import { untrack } from 'svelte';
  import type { Book } from '../lib/types';
  import { findCover, knownCover, sharpCover } from '../lib/lookup/covers';
  import { loadedCovers } from '../lib/coverCache';
  import { isMusic } from '../lib/categories';

  let { book, size = 'md' }: { book: Book; size?: 'sm' | 'md' | 'lg' } = $props();
  let failed = $state(false);
  /** A cover found by findCover when the book has none (or its link is dead). */
  // A cover found earlier this session shows straight away instead of after a lookup.
  let found = $state(untrack(() => (book.cover_url ? '' : knownCover(book))));
  let lastUrl = untrack(() => book.cover_url);
  $effect(() => {
    if (book.cover_url === lastUrl) return;
    lastUrl = book.cover_url;
    failed = false;
    found = '';
  });
  $effect(() => {
    if ((book.cover_url && !failed) || found) return;
    // CDs and vinyl: a book search on an album title could find the wrong picture.
    if (book.barcode && !book.isbn13) return;
    if (!book.isbn13 && !book.title) return;
    let cancelled = false;
    findCover({ isbn13: book.isbn13, isbn10: book.isbn10, title: book.title, authors: book.authors }).then((u) => {
      if (!cancelled && u) found = u;
    });
    return () => (cancelled = true);
  });

  const hue = $derived.by(() => {
    let h = 0;
    for (const c of book.title || book.isbn13) h = (h * 31 + c.charCodeAt(0)) % 360;
    return h;
  });
  const src = $derived(book.cover_url && !failed ? sharpCover(book.cover_url) : found ? sharpCover(found) : '');
  /** A picture this page hasn't shown yet fades in when it arrives instead of popping in. */
  const fresh = $derived(!loadedCovers.has(src));
  let loaded = $state(false);
</script>

<div class="cover {size}" class:square={isMusic(book)} style="--hue: {hue}">
  {#if src}
    <img
      {src}
      alt=""
      loading={fresh ? 'lazy' : 'eager'}
      decoding={fresh ? 'async' : 'sync'}
      referrerpolicy="no-referrer"
      class:fade={fresh}
      class:in={loaded}
      onload={() => ((loaded = true), loadedCovers.add(src))}
      onerror={() => (failed = true)}
    />
  {:else}
    <div class="placeholder">
      <span class="ptitle">{book.title || book.isbn13 || book.barcode || '?'}</span>
      {#if book.authors[0]}<span class="pauthor">{book.authors[0]}</span>{/if}
    </div>
  {/if}
</div>

<style>
  .cover {
    aspect-ratio: 2 / 3;
  }
  /* CDs and records: square like the case. */
  .cover.square {
    aspect-ratio: 1 / 1;
  }
  .cover {
    border-radius: 6px;
    overflow: hidden;
    background: var(--surface-2);
    box-shadow: 0 1px 3px rgb(0 0 0 / 0.15);
    flex-shrink: 0;
  }
  .cover.sm {
    width: 48px;
  }
  .cover.md {
    width: 100%;
  }
  .cover.lg {
    width: min(180px, 45vw);
  }
  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
  img.fade {
    opacity: 0;
    transition: opacity 0.25s ease;
  }
  img.fade.in {
    opacity: 1;
  }
  @media (prefers-reduced-motion: reduce) {
    img.fade {
      transition: none;
    }
  }
  .placeholder {
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: 10%;
    background: linear-gradient(160deg, hsl(var(--hue) 35% 45%), hsl(calc(var(--hue) + 30) 35% 30%));
    color: #fff;
    overflow: hidden;
  }
  .ptitle {
    font-weight: 700;
    font-size: 0.8rem;
    line-height: 1.15;
    display: -webkit-box;
    -webkit-line-clamp: 5;
    line-clamp: 5;
    -webkit-box-orient: vertical;
    overflow: hidden;
    word-break: break-word;
  }
  .pauthor {
    font-size: 0.65rem;
    opacity: 0.85;
  }
  .sm .ptitle {
    font-size: 0.5rem;
    -webkit-line-clamp: 4;
    line-clamp: 4;
  }
  .sm .pauthor {
    display: none;
  }
  .lg .ptitle {
    font-size: 1rem;
  }
  .lg .pauthor {
    font-size: 0.8rem;
  }
</style>
