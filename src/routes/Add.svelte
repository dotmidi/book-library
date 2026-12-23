<script lang="ts">
  import { onMount } from 'svelte';
  import Scanner from '../components/Scanner.svelte';
  import ScanCardView from '../components/ScanCardView.svelte';
  import TitleResults from '../components/TitleResults.svelte';
  import NamePicker from '../components/NamePicker.svelte';
  import { scanSession } from '../lib/scan/session.svelte';
  import { titleSearch } from '../lib/scan/titleSearch.svelte';
  import { looksLikeCode } from '../lib/lookup/findByTitle';
  import { preloadDetector } from '../lib/scan/camera';
  import { t } from '../lib/strings';

  let input: HTMLInputElement | undefined = $state();
  let value = $state('');
  let error = $state('');
  /** Typed numbers that aren't a valid ISBN ("1984") can still be searched as a title. */
  let asTitle = $state('');
  // Keep the field focused on computers (USB scanners type into it). Not on
  // phones, where focusing would pop the keyboard up over the camera.
  const finePointer = typeof matchMedia !== 'undefined' && matchMedia('(pointer: fine)').matches;

  function submit(e: Event) {
    e.preventDefault();
    asTitle = '';
    const text = value.trim();
    // Words search by title (only on Enter / Look up); numbers are looked up as ISBN or barcode.
    if (text && !looksLikeCode(text)) {
      error = '';
      titleSearch.search(text);
      return;
    }
    const problem = scanSession.submit(value, 'typed');
    error = problem ? t.isbnProblems[problem] : '';
    if (problem && text) asTitle = text;
    if (!problem) value = '';
    if (finePointer) input?.focus();
  }

  function searchAsTitle() {
    error = '';
    titleSearch.search(asTitle);
    asTitle = '';
  }

  function refocus() {
    if (!finePointer || mode !== 'type') return;
    const a = document.activeElement;
    if (!a || a === document.body) input?.focus({ preventScroll: true });
  }

  onMount(() => {
    preloadDetector().catch(() => {});
    if (finePointer) input?.focus();
    window.addEventListener('focus', refocus);
    document.addEventListener('click', refocus);
    return () => {
      window.removeEventListener('focus', refocus);
      document.removeEventListener('click', refocus);
    };
  });

  type Mode = 'type' | 'camera';
  const MODE_KEY = 'bl.addMode';
  function readMode(): Mode {
    try {
      return localStorage.getItem(MODE_KEY) === 'camera' ? 'camera' : 'type';
    } catch {
      return 'type';
    }
  }
  /** Remembered on this device; the camera itself still only starts when you tap. */
  let mode = $state<Mode>(readMode());
  function setMode(m: Mode) {
    mode = m;
    try {
      localStorage.setItem(MODE_KEY, m);
    } catch {
      /* private mode: just not remembered */
    }
    if (m === 'type' && finePointer) queueMicrotask(() => input?.focus());
  }

  const doneCount = $derived(scanSession.cards.filter((c) => c.state === 'saved' || c.state === 'copyAdded').length);
</script>

<div class="page add narrow">
  <div class="left">
    <h1>{t.addTitle}</h1>

    <!-- Typing (and title search) or the camera, each in its own fixed place. -->
    <div class="modes" role="group" aria-label={t.addModes}>
      <button aria-pressed={mode === 'type'} class:active={mode === 'type'} onclick={() => setMode('type')}>{t.addModeType}</button>
      <button aria-pressed={mode === 'camera'} class:active={mode === 'camera'} onclick={() => setMode('camera')}>{t.addModeCamera}</button>
    </div>

    {#if mode === 'type'}
      <form class="isbn-form" onsubmit={submit} autocomplete="off">
        <label for="isbn-input">{t.isbnLabel}</label>
        <div class="row nowrap">
          <input
            id="isbn-input"
            bind:this={input}
            bind:value
            placeholder={t.isbnPlaceholder}
            inputmode="text"
            enterkeyhint="search"
            autocapitalize="off"
            spellcheck="false"
            aria-describedby="isbn-help"
            aria-invalid={error ? 'true' : undefined}
          />
          <button type="submit" class="primary">{t.lookUp}</button>
        </div>
        {#if error}
          <p class="error-text" role="alert">
            {error}
            {#if asTitle}<button type="button" class="linkbtn" onclick={searchAsTitle}>{t.searchAsTitle}</button>{/if}
          </p>
        {:else}<p id="isbn-help" class="muted small">{t.isbnHelp}</p>{/if}
      </form>

      <TitleResults />
    {:else}
      <Scanner onscan={(isbn) => scanSession.submit(isbn, 'camera')} />
    {/if}

    <section aria-label={t.addSettings}>
      <ul class="list">
        <li>
          <label class="list-row" for="wish-mode">
            <span class="grow">{t.addToWishlistMode}</span>
            <span class="end">
              <input id="wish-mode" class="switch" type="checkbox" checked={scanSession.wishlistMode} onchange={(e) => scanSession.setWishlistMode(e.currentTarget.checked)} />
            </span>
          </label>
        </li>
        <li>
          <label class="list-row" for="borrowed-mode">
            <span class="grow">{t.borrowedMode}</span>
            <span class="end">
              <input id="borrowed-mode" class="switch" type="checkbox" checked={scanSession.borrowedMode} onchange={(e) => scanSession.setBorrowedMode(e.currentTarget.checked)} />
            </span>
          </label>
          {#if scanSession.borrowedMode}
            <div class="inrow">
              <label for="borrowed-from">{t.borrowFrom}</label>
              <input id="borrowed-from" bind:value={scanSession.borrowedFrom} autocomplete="off" />
              <NamePicker bind:value={scanSession.borrowedFrom} />
            </div>
          {/if}
        </li>
        <li>
          <label class="list-row" for="auto-save">
            <span class="grow">{t.autoSave}</span>
            <span class="end">
              <input id="auto-save" class="switch" type="checkbox" checked={scanSession.autoSave} onchange={(e) => scanSession.setAutoSave(e.currentTarget.checked)} />
            </span>
          </label>
        </li>
        <!-- While title results are open, their own "Add by hand" row does this. -->
        {#if !titleSearch.open}
          <li>
            <a class="list-row" href="#/new"><span class="grow">{t.addWithoutIsbn}</span><span class="end chev" aria-hidden="true"></span></a>
          </li>
        {/if}
      </ul>
      {#if scanSession.wishlistMode}<p class="group-note">{t.wishlistModeOn}</p>{/if}
    </section>
  </div>

  <section class="cards" aria-live="polite" aria-labelledby={scanSession.cards.length ? 'scanned-title' : undefined}>
    {#if scanSession.cards.length}
      <div class="cards-head">
        <h2 class="group-title" id="scanned-title">{t.scannedTitle}</h2>
        {#if doneCount > 0}<button class="small ghost" onclick={() => scanSession.clearDone()}>{t.clearSaved(doneCount)}</button>{/if}
      </div>
    {/if}
    {#each scanSession.cards as card (card.key)}
      <ScanCardView {card} />
    {/each}
  </section>
</div>

<style>
  .inrow {
    display: flex;
    flex-direction: column;
    gap: var(--s2);
    padding: 0 var(--s4) var(--s4);
  }
  .add,
  .left {
    display: flex;
    flex-direction: column;
    gap: var(--s5);
  }
  .modes {
    display: inline-flex;
    align-self: flex-start;
    background: var(--surface-2);
    border-radius: 999px;
    padding: 3px;
  }
  .modes button {
    border: 0;
    background: transparent;
    min-height: 36px;
    padding: 0.25rem 1.1rem;
    font-size: 0.92rem;
  }
  .modes button.active {
    background: var(--surface);
    box-shadow: var(--shadow);
  }
  h1 {
    margin-bottom: 0;
  }
  .isbn-form p {
    margin: 0.35rem 0 0;
  }
  /* Its own line under the message, starting where the message starts. */
  .linkbtn:not(:focus-visible):hover {
    outline: none;
    text-decoration-thickness: 2px;
  }
  .linkbtn {
    display: block;
    border: 0;
    background: none;
    padding: 0;
    min-height: 0;
    margin: 0.35rem 0 0;
    color: var(--primary);
    font-weight: 600;
    font-size: inherit;
    text-decoration: underline;
  }
  .nowrap {
    flex-wrap: nowrap;
  }
  .nowrap input {
    flex: 1;
    font-size: 1.15rem;
    letter-spacing: 0.03em;
  }
  label.list-row {
    font-size: 1rem;
    cursor: pointer;
  }
  .cards-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--s2);
  }
  .cards-head h2 {
    margin: 0;
  }
  .cards {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }
  .cards:empty {
    display: none;
  }
  /* One centred column like the other pages; scanned cards come below. */
  .narrow {
    max-width: 640px;
  }
</style>
