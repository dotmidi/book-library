<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { listOf, router } from './lib/router.svelte';
  import { library } from './lib/store/library.svelte';
  import { toast } from './lib/toast.svelte';
  import { friends } from './lib/friends/store.svelte';
  import { titleSearch } from './lib/scan/titleSearch.svelte';
  import { t } from './lib/strings';
  import { config } from './lib/config';
  import StatusBanner from './components/StatusBanner.svelte';
  import Welcome from './routes/Welcome.svelte';
  import LibraryPage from './routes/Library.svelte';
  import Add from './routes/Add.svelte';
  import BookView from './routes/BookView.svelte';
  import BookPreview from './routes/BookPreview.svelte';
  import EditBook from './routes/EditBook.svelte';
  import SeriesPick from './routes/SeriesPick.svelte';
  import Stats from './routes/Stats.svelte';
  import More from './routes/More.svelte';
  import Import from './routes/Import.svelte';
  import WhatsNew from './routes/WhatsNew.svelte';
  import Friends from './routes/Friends.svelte';
  import FriendLibrary from './routes/FriendLibrary.svelte';

  const route = $derived(router.route);
  const tabs = [
    { href: '#/', name: 'library', label: t.navLibrary, icon: 'M3 4h4v16H3zM8.5 4h4v16h-4zM13.8 5l3.7-1 3.9 15-3.7 1z' },
    { href: '#/add', name: 'add', label: t.navAdd, icon: 'M3 4h2.5v16H3zM7 4h1v16H7zM9.5 4h2v16h-2zM13 4h1v16h-1zM15.5 4H18v16h-2.5zM19.5 4H21v16h-1.5z' },
    { href: '#/friends', name: 'friends', label: t.navFriends, icon: 'M9 11a4 4 0 1 1 0-8 4 4 0 0 1 0 8zm8 0a3 3 0 1 1 0-6 3 3 0 0 1 0 6zM1 20c0-3.3 3.6-6 8-6s8 2.7 8 6v1H1zm16.9 1H23v-1c0-2.6-2.4-4.8-5.6-5.4 1.5 1.4 2.5 3.3 2.5 5.4z' },
    { href: '#/stats', name: 'stats', label: t.navStats, icon: 'M4 11h4v9H4zM10 4h4v16h-4zM16 8h4v12h-4z' },
    { href: '#/more', name: 'more', label: t.navMore, icon: 'M4.5 9.8a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4zm7.5 0a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4zm7.5 0a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4z' },
  ];
  const activeTab = $derived(
    route.name === 'book' || route.name === 'edit' || route.name === 'preview' || route.name === 'shelf' || route.name === 'library'
      ? 'library'
      : route.name === 'new' || route.name === 'series'
        ? 'add'
        : route.name === 'import' || route.name === 'whatsnew'
          ? 'more'
          : route.name === 'friend' || route.name === 'friendBook' || route.name === 'friendShelf'
            ? 'friends'
            : route.name,
  );
  /** The bookcase of the library on screen: yours or a friend's. */
  const bookcaseHref = $derived.by(() => {
    const list = listOf(route);
    const books = list === '#/' ? library.books : list ? friends.libraries[route.params.code]?.books : undefined;
    return books?.length ? (list === '#/' ? '#/shelf' : `${list}/shelf`) : '';
  });

  // Each page's heading names the browser tab ("Dune – Shelfkeeper"), also when it changes later
  // (a book's title arriving). Moving to another page puts keyboard and screen-reader focus on its
  // heading, unless the page focused something itself (like the Add field).
  let mainEl = $state<HTMLElement>();
  function syncTitle() {
    // A book open in the panel names the tab, like its own page does.
    const root = mainEl ?? document;
    const h = (root.querySelector('[data-title]') ?? root.querySelector('h1'))?.textContent?.trim();
    document.title = h && h !== t.appName ? `${h} – ${t.appName}` : t.appName;
  }
  $effect(() => {
    if (!mainEl) return;
    const obs = new MutationObserver(syncTitle);
    obs.observe(mainEl, { subtree: true, childList: true, characterData: true });
    return () => obs.disconnect();
  });
  // Not on a fresh page load (screen readers start at the top); yes after signing in.
  let lastRoute = untrack(() => route);
  let sawWelcome = false;
  $effect(() => {
    // Opening or closing the book panel isn't another page: the Library moves the focus itself.
    const changedPage = route !== lastRoute && !(listOf(route) && listOf(route) === listOf(lastRoute));
    lastRoute = route;
    if (library.phase === 'welcome') sawWelcome = true;
    const signedIn = library.phase === 'ready' && sawWelcome;
    if (signedIn) sawWelcome = false;
    tick().then(() => {
      syncTitle();
      if (!changedPage && !signedIn) return;
      const active = document.activeElement;
      if (active && active !== document.body && mainEl?.contains(active)) return;
      const h = mainEl?.querySelector<HTMLElement>('[data-title]') ?? mainEl?.querySelector('h1');
      if (!h) return;
      h.tabIndex = -1;
      h.focus({ preventScroll: true });
    });
  });

  // After an update, offer the What's new page once (not on the very first visit).
  const SEEN_VERSION = 'shelfkeeper-seen-version';
  let checkedVersion = false;
  $effect(() => {
    if (library.phase !== 'ready' || checkedVersion) return;
    checkedVersion = true;
    const seen = localStorage.getItem(SEEN_VERSION);
    localStorage.setItem(SEEN_VERSION, config.version);
    if (seen && seen !== config.version) {
      toast.show(t.updatedTo(config.version), 10_000, { label: t.whatsNewTitle, run: () => (location.hash = '#/whats-new') });
    }
  });

  // Leaving the Add tab ends a title search: coming back shows an empty field, so no old results.
  // (A series page or the add-by-hand form opened from the results is still the Add tab.)
  $effect(() => {
    if (activeTab !== 'add' && titleSearch.open) titleSearch.close();
  });
</script>

{#if library.phase === 'starting'}
  <div class="center" role="status"><div class="spinner" aria-hidden="true"></div><span class="visually-hidden">{t.loadingShort}</span></div>
{:else if library.phase === 'welcome' || library.phase === 'connecting'}
  <Welcome />
{:else}
  <header class="topbar">
    <a class="brand" href="#/">
      <img src="./favicon.svg" alt="" width="28" height="28" />
      <span>{t.appName}</span>
    </a>
    <nav class="desktop-nav" aria-label="Main">
      {#each tabs as tab}
        <a href={tab.href} class="pill" class:active={activeTab === tab.name} aria-current={activeTab === tab.name ? 'page' : undefined}>{tab.label}</a>
      {/each}
    </nav>
    {#if bookcaseHref}
      <a class="bookcase pill" href={bookcaseHref}>
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 3h16v18H4zM4 12h16M8 6.5V12M11 6.5V12M14.5 7l2 5M8 15.5V21M11.5 15.5V21" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none" /></svg>
        {t.bookcaseTitle}
      </a>
    {/if}
  </header>

  <StatusBanner roomy={listOf(route) !== ''} />

  <main bind:this={mainEl}>
    {#if listOf(route) === '#/'}
      <LibraryPage openId={route.params.id ?? ''} />
    {:else if route.name === 'add'}
      <Add />
    {:else if route.name === 'series'}
      <SeriesPick />
    {:else if route.name === 'book'}
      {#key route.params.id}<BookView id={route.params.id} />{/key}
    {:else if route.name === 'preview'}
      {#key route.query.toString()}<BookPreview query={route.query} />{/key}
    {:else if route.name === 'edit'}
      {#key route.params.id}<EditBook id={route.params.id} />{/key}
    {:else if route.name === 'new'}
      <EditBook isbn={route.query.get('isbn') ?? ''} />
    {:else if route.name === 'shelf'}
      {#await import('./routes/Shelf.svelte') then { default: Shelf }}<Shelf />{/await}
    {:else if route.name === 'friendShelf'}
      {#key route.params.code}{#await import('./routes/Shelf.svelte') then { default: Shelf }}<Shelf friend={route.params.code} />{/await}{/key}
    {:else if route.name === 'stats'}
      <Stats />
    {:else if route.name === 'more'}
      <More />
    {:else if route.name === 'import'}
      <Import />
    {:else if route.name === 'whatsnew'}
      <WhatsNew />
    {:else if route.name === 'friends'}
      <Friends />
    {:else if route.name === 'friend' || route.name === 'friendBook'}
      {#key route.params.code}<FriendLibrary code={route.params.code} bookId={route.params.id ?? ''} />{/key}
    {:else}
      <div class="page"><p>{t.bookNotFound}</p><a class="button" href="#/">{t.backToLibrary}</a></div>
    {/if}
  </main>

  <nav class="tabbar" aria-label="Main">
    {#each tabs as tab}
      <a href={tab.href} class:active={activeTab === tab.name} aria-current={activeTab === tab.name ? 'page' : undefined}>
        <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d={tab.icon} fill="currentColor" /></svg>
        <span>{tab.label}</span>
      </a>
    {/each}
  </nav>
{/if}

<!-- Always in the page, so screen readers announce each new message. -->
<div class="toast-region" role="status">
  {#if toast.message}
    <div
      class="toast"
      role="presentation"
      onpointermove={(e) => e.pointerType === 'mouse' && toast.pause()}
      onpointerleave={(e) => e.pointerType === 'mouse' && toast.resume()}
      onfocusin={() => toast.pause()}
      onfocusout={() => toast.resume()}
    >
      {toast.message}
      {#if toast.action}<button class="toast-action" onclick={() => toast.act()}>{toast.action.label}</button>{/if}
    </div>
  {/if}
</div>

<style>
  .center {
    min-height: 100dvh;
    display: grid;
    place-items: center;
  }
  .spinner {
    width: 36px;
    height: 36px;
    border-radius: 50%;
    border: 3px solid var(--border);
    border-top-color: var(--primary);
    animation: spin 0.8s linear infinite;
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
  .topbar {
    position: sticky;
    top: 0;
    z-index: 20;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding: calc(0.5rem + var(--safe-top)) 16px 0.5rem;
    background: color-mix(in srgb, var(--bg) 92%, transparent);
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    border-bottom: 1px solid var(--border);
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-weight: 700;
    color: var(--text);
    text-decoration: none;
    font-size: 1.05rem;
  }
  .desktop-nav {
    display: none;
    gap: 0.25rem;
  }
  .desktop-nav a {
    padding: 0.45rem 0.9rem;
    border-radius: 999px;
    text-decoration: none;
    color: var(--muted);
    font-weight: 600;
  }
  .desktop-nav a.active {
    background: var(--primary-soft);
    color: var(--primary);
  }
  /* Phones: opposite the logo. Low enough not to make the bar higher; the tap area is finger-sized. */
  .bookcase {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 34px;
    margin-block: -3px;
    padding: 0 12px 0 10px;
    border-radius: 999px;
    background: var(--primary-soft);
    color: var(--primary);
    font-size: 0.875rem;
    font-weight: 600;
    text-decoration: none;
  }
  .bookcase::after {
    content: '';
    position: absolute;
    inset: -5px 0;
  }
  .tabbar {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 20;
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    height: calc(var(--nav-h) + var(--safe-bottom));
    padding-bottom: var(--safe-bottom);
    background: var(--surface);
    border-top: 1px solid var(--border);
  }
  .tabbar a {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    color: var(--muted);
    text-decoration: none;
    font-size: 0.75rem;
    font-weight: 600;
    -webkit-tap-highlight-color: transparent;
  }
  .tabbar a.active {
    color: var(--primary);
  }
  @media (min-width: 800px) {
    .desktop-nav {
      display: flex;
    }
    .tabbar,
    .bookcase {
      display: none;
    }
  }
</style>
