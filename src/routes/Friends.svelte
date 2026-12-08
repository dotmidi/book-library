<script lang="ts">
  import Dots from '../components/Dots.svelte';
  import { onMount } from 'svelte';
  import { countKinds } from '../lib/categories';
  import ConfirmButton from '../components/ConfirmButton.svelte';
  import { friends } from '../lib/friends/store.svelte';
  import { shareLink } from '../lib/friends/sharing';
  import type { SharedLibrary } from '../lib/friends/publicRead';
  import { go, router } from '../lib/router.svelte';
  import { library } from '../lib/store/library.svelte';
  import { toast } from '../lib/toast.svelte';
  import { t } from '../lib/strings';

  let name = $state('');
  let renaming = $state(false);
  let addInput = $state('');
  let adding = $state(false);
  let addError = $state('');
  let candidate = $state<SharedLibrary | null>(null);

  const link = $derived(friends.myCode ? shareLink(friends.myCode) : '');

  onMount(async () => {
    await friends.load();
    // Fetch every friend's library in the background so the list shows book counts right away.
    friends.preloadAll();
    name = friends.displayName;
    // Opened from a friend's share link: #/friends?add=CODE
    const code = router.route.query.get('add');
    if (code) {
      addInput = code;
      await check();
      go('/friends', { replace: true });
    }
  });

  async function check(e?: Event) {
    e?.preventDefault();
    addError = '';
    candidate = null;
    adding = true;
    const r = await friends.preview(addInput);
    adding = false;
    if (r.error) addError = r.error;
    else candidate = r.lib ?? null;
  }

  async function confirmAdd() {
    if (!candidate) return;
    await friends.add(candidate);
    if (!friends.error) {
      toast.show(t.friendAdded(candidate.name || '?'));
      candidate = null;
      addInput = '';
    }
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.show(t.copied);
    } catch {
      prompt(t.copyThis, text);
    }
  }

  async function shareNative() {
    try {
      await navigator.share({ title: t.appName, text: t.shareText(friends.displayName), url: link });
    } catch {
      /* cancelled */
    }
  }

  async function startSharing(e: Event) {
    e.preventDefault();
    if (!name.trim()) return;
    await friends.share(name);
  }

  async function stopSharing() {
    await friends.unshare();
  }
</script>

<div class="page narrow">
  <h1>{t.friendsTitle}</h1>

  <div class="groups">
    {#if friends.error}<p class="card error">{friends.error}</p>{/if}

    <!-- Your friends' libraries first: that's what this page is for. -->
    <section aria-labelledby="friends-libs">
      <h2 class="group-title" id="friends-libs">{t.friendsLibraries}</h2>
      <ul class="list">
        {#each friends.friends as f (f.code)}
          <li class="friend">
            <a class="list-row" href="#/friends/{f.code}">
              <span class="avatar" aria-hidden="true">{(f.name || '?').slice(0, 1).toUpperCase()}</span>
              <span class="grow">
                {t.friendLibraryName(f.name || '?')}
                <span class="sub">
                  {#if friends.libraries[f.code]}
                    {t.kindCount(countKinds(friends.libraries[f.code].books.filter((b) => !b.wishlist)))}
                  {:else if friends.libraryErrors[f.code]}
                    {t.notSharedShort}
                  {:else}
                    <Dots text={t.loadingShort} />
                  {/if}
                </span>
              </span>
              <span class="end chev" aria-hidden="true"></span>
            </a>
            <span class="remove">
              <ConfirmButton class="small ghost" ariaLabel={t.removeFriend} label="✕" confirmLabel={t.confirmRemove} onconfirm={() => friends.remove(f.code)} />
            </span>
          </li>
        {:else}
          <li class="list-row muted">{t.noFriendsYet}</li>
        {/each}
        <li>
          <form class="addrow" onsubmit={check}>
            <label for="add-friend">{t.addFriendLabel}</label>
            <div class="row nowrap">
              <input id="add-friend" bind:value={addInput} placeholder={t.addFriendPlaceholder} autocomplete="off" />
              <button type="submit" disabled={!addInput.trim() || adding} aria-busy={adding}>{#if adding}<Dots text={t.loadingShort} />{:else}{t.lookUp}{/if}</button>
            </div>
            {#if addError}<p class="error-text" role="alert">{addError}</p>{/if}
          </form>
        </li>
      </ul>
      {#if candidate}
        <div class="candidate" role="status">
          <p>{t.addFriendQuestion(candidate.name || '?', t.kindCount(countKinds(candidate.books.filter((b) => !b.wishlist))))}</p>
          <div class="row">
            <button class="primary" disabled={friends.busy} onclick={confirmAdd}>{t.addFriend}</button>
            <a class="button" href="#/friends/{candidate.code}">{t.view}</a>
            <button class="ghost" onclick={() => (candidate = null)}>{t.cancel}</button>
          </div>
        </div>
      {/if}
    </section>

    <section aria-labelledby="friends-share">
      <h2 class="group-title" id="friends-share">{t.shareMyLibrary}</h2>
      {#if !friends.loaded && friends.loading}
        <ul class="list"><li class="list-row muted"><Dots text={t.loadingShort} /></li></ul>
      {:else if !friends.sharing}
        <ul class="list">
          <li>
            <form class="addrow" onsubmit={startSharing}>
              <p class="intro">{t.shareIntro}</p>
              <label for="share-name">{t.yourNameForFriends}</label>
              <div class="row nowrap">
                <input id="share-name" bind:value={name} autocomplete="nickname" maxlength="40" required />
                <button type="submit" class="primary" disabled={!name.trim() || friends.busy || !library.spreadsheetId}>{t.startSharing}</button>
              </div>
            </form>
          </li>
        </ul>
      {:else}
        <ul class="list">
          <li class="list-row">
            {#if renaming}
              <span class="grow">
                <label for="rename">{t.yourNameForFriends}</label>
                <span class="row nowrap">
                  <input id="rename" bind:value={name} maxlength="40" />
                  <button class="small primary" disabled={!name.trim() || friends.busy} onclick={async () => ((await friends.rename(name)), (renaming = false))}>{t.save}</button>
                </span>
              </span>
            {:else}
              <span class="grow">
                <span class="sub">{t.sharingAs}</span>
                {friends.displayName}
              </span>
              <span class="end"><button class="small ghost" onclick={() => ((name = friends.displayName), (renaming = true))}>{t.edit}</button></span>
            {/if}
          </li>
          <li class="list-row">
            <span class="grow">
              <span class="sub">{t.sendThisLink}</span>
              <code class="link">{link}</code>
            </span>
          </li>
          <li><button class="list-row" onclick={() => copy(link)}><span class="grow">{t.copyLink}</span></button></li>
          {#if typeof navigator !== 'undefined' && 'share' in navigator}
            <li><button class="list-row" onclick={shareNative}><span class="grow">{t.shareEllipsis}</span></button></li>
          {/if}
          <li><button class="list-row" onclick={() => copy(friends.myCode)}><span class="grow">{t.copyCodeOnly}</span></button></li>
          <li>
            <ConfirmButton block class="list-row danger" disabled={friends.busy} label={t.stopSharing} confirmLabel={t.confirmStopSharing} note={t.stopSharingNote} onconfirm={stopSharing} />
          </li>
        </ul>
      {/if}
      <p class="group-note">{t.shareWarning}</p>
    </section>
  </div>
</div>

<style>
  .narrow {
    max-width: 640px;
  }
  h1 {
    margin-bottom: var(--s5);
  }
  .error {
    background: var(--danger-soft);
  }
  .friend {
    display: flex;
    align-items: center;
  }
  .friend .list-row {
    flex: 1;
    min-width: 0;
  }
  .remove {
    padding-right: var(--s2);
  }
  .avatar {
    width: 36px;
    height: 36px;
    flex-shrink: 0;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: var(--primary-soft);
    color: var(--primary);
    font-weight: 700;
  }
  .addrow {
    padding: var(--s3) var(--s4);
  }
  .addrow p {
    margin: var(--s2) 0 0;
  }
  .addrow .intro {
    margin: 0 0 var(--s3);
  }
  .nowrap {
    flex-wrap: nowrap;
  }
  .nowrap input {
    flex: 1;
    min-width: 0;
  }
  .link {
    font-size: 0.85rem;
    overflow-wrap: anywhere;
    color: var(--text);
  }
  .candidate {
    margin-top: var(--s3);
    background: var(--ok-soft);
    border-radius: var(--radius);
    padding: var(--s3) var(--s4);
  }
  .candidate p {
    margin-bottom: var(--s2);
  }
</style>
