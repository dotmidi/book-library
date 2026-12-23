<!-- The songs on a CD or record; a click plays a 30-second sample. -->
<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import { findTracks, type Tracklist } from '../lib/lookup/tracks';
  import { playSample, stopSample } from '../lib/sample';
  import type { Book } from '../lib/types';
  import { t } from '../lib/strings';
  import Dots from './Dots.svelte';

  let { book, onsongs }: { book: Book; onsongs?: (names: string[]) => void } = $props();

  let list = $state.raw<Tracklist | null>(null);
  let done = $state(false);
  let attempt = $state(0);
  let playing = $state(-1);
  let progress = $state(0);

  function reset() {
    playing = -1;
    progress = 0;
  }
  // Closing the record or CD fades its song out; another song cuts it off.
  function leave() {
    if (playing >= 0) stopSample(true);
    reset();
  }
  onDestroy(leave);

  $effect(() => {
    const wanted = book;
    void attempt;
    let cancelled = false;
    untrack(() => {
      leave();
      list = null;
      done = false;
    });
    const show = (found: Tracklist) => {
      if (cancelled) return;
      list = found;
      onsongs?.(found.tracks.map((s) => `${s.number}  ${s.title}`));
    };
    // Only when you stop on one: the arrow keys can pass many.
    const timer = setTimeout(() => {
      findTracks(wanted, show)
        .then(show)
        .catch(() => show({ tracks: [], link: '', busy: true }))
        .finally(() => !cancelled && (done = true));
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  });

  function toggle(i: number) {
    const again = playing === i;
    reset();
    if (again) return stopSample();
    playing = i;
    playSample(list!.tracks[i].sample, (part) => (progress = part), reset);
  }

  const time = (ms: number) => (ms ? `${Math.floor(Math.round(ms / 1000) / 60)}:${String(Math.round(ms / 1000) % 60).padStart(2, '0')}` : '');
</script>

<section class="songs" aria-label={t.songs}>
  {#if list?.tracks.length}
    <ol>
      {#each list.tracks as s, i (i)}
        <li>
          <button disabled={!s.sample} aria-pressed={s.sample ? playing === i : undefined} onclick={() => toggle(i)}>
            <span class="n" aria-hidden="true">
              {#if playing === i}
                <svg viewBox="0 0 10 10"><path d="M2 1h2v8H2zM6 1h2v8H6z" /></svg>
              {:else if s.sample}
                <svg viewBox="0 0 10 10"><path d="M2 0.8v8.4L9 5z" /></svg>
              {:else}{s.number}{/if}
            </span>
            <span class="name">{s.title}</span>
            <span class="time">{time(s.length)}</span>
            {#if playing === i}<span class="bar" style="transform: scaleX({progress})"></span>{/if}
          </button>
        </li>
      {/each}
    </ol>
    <!-- Its place is kept while the samples are looked up, so the list doesn't jump. -->
    {#if list.link}
      <a class="source" href={list.link} target="_blank" rel="noopener noreferrer">{t.samplesFrom}</a>
    {:else if !done}
      <p class="source" role="status"><Dots text={t.loadingSamples} /></p>
    {/if}
  {:else if done}
    {#if list?.busy}
      <div class="failed">
        <p>{t.songsFailed}</p>
        <button class="again" onclick={() => attempt++}>{t.tryAgain}</button>
      </div>
    {:else}<p>{t.noSongs}</p>{/if}
  {:else}
    <p role="status"><Dots text={t.loadingShort} /></p>
  {/if}
</section>

<style>
  .songs {
    display: flex;
    flex-direction: column;
    min-height: 0;
    border-radius: 14px;
    background: var(--surface);
    color: var(--text);
    box-shadow: var(--shadow);
    overflow: hidden;
  }
  ol {
    flex: 1;
    min-height: 0;
    margin: 0;
    padding: var(--s2);
    overflow-y: auto;
    overscroll-behavior: contain;
    list-style: none;
  }
  li button {
    position: relative;
    display: grid;
    grid-template-columns: 2rem 1fr auto;
    align-items: center;
    gap: var(--s2);
    width: 100%;
    min-height: 44px;
    padding: 0.35rem 0.6rem;
    border: 0;
    border-radius: 8px;
    background: none;
    box-shadow: none;
    color: inherit;
    font-weight: 500;
    text-align: left;
    overflow: hidden;
  }
  li button:disabled {
    opacity: 1;
    cursor: default;
  }
  li button:not(:focus-visible):hover {
    outline: none;
  }
  li button:not(:disabled):hover,
  li button[aria-pressed='true'] {
    background: color-mix(in srgb, var(--primary) 16%, transparent);
  }
  li button:focus-visible {
    outline-offset: -2px;
  }
  .n,
  .time {
    color: var(--muted);
    font-size: 0.85rem;
    font-variant-numeric: tabular-nums;
  }
  .n {
    display: grid;
    place-items: center;
  }
  svg {
    width: 0.75rem;
    fill: var(--primary);
  }
  .name {
    overflow-wrap: anywhere;
    line-height: 1.25;
  }
  .bar {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 2px;
    background: var(--primary);
    transform-origin: left;
  }
  p.source {
    margin: 0;
    color: var(--muted);
  }
  .source {
    padding: 0.6rem 1rem;
    border-top: 1px solid var(--border);
    font-size: 0.8rem;
  }
  .failed {
    margin: auto;
    padding-bottom: var(--s4);
    text-align: center;
  }
  p {
    margin: auto;
    padding: var(--s4);
    color: var(--muted);
  }
</style>
