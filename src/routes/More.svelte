<script lang="ts">
  import Dots from '../components/Dots.svelte';
  import { library } from '../lib/store/library.svelte';
  import ConfirmButton from '../components/ConfirmButton.svelte';
  import { getAuthMode, setAuthMode } from '../lib/auth/google';
  import { sheetUrl, xlsxUrl } from '../lib/google/sheets';
  import { config } from '../lib/config';
  import { t } from '../lib/strings';

  let fullPage = $state(getAuthMode() === 'redirect');
  const lastLoaded = $derived(library.lastSync ? new Date(library.lastSync).toLocaleString() : '—');
  const guideUrl = 'https://github.com/dotmidi/book-library/blob/main/docs/user-guide.md';

  function toggleMode(on: boolean) {
    fullPage = on;
    setAuthMode(on ? 'redirect' : 'popup');
  }

  async function signOut() {
    await library.signOut();
  }
</script>

<div class="page narrow">
  <h1>{t.moreTitle}</h1>

  <div class="groups">
    {#if library.warnings.length}
      <section class="card warn">
        <h2>{t.warningsTitle}</h2>
        <ul>
          {#each library.warnings.slice(0, 30) as w}<li>{w}</li>{/each}
        </ul>
        {#if library.warnings.length > 30}<p class="muted small">+{library.warnings.length - 30}</p>{/if}
        <button class="small" onclick={() => library.dismissWarnings()}>{t.dismiss}</button>
      </section>
    {/if}

    <section aria-labelledby="more-sheet">
      <h2 class="group-title" id="more-sheet">{t.yourSheet}</h2>
      <ul class="list">
        {#if library.spreadsheetId}
          <li>
            <a class="list-row" href={sheetUrl(library.spreadsheetId)} target="_blank" rel="noopener">
              <span class="grow">{t.openSheet}</span><span class="end out" aria-hidden="true"></span>
            </a>
          </li>
          <li>
            <a class="list-row" href={xlsxUrl(library.spreadsheetId)} target="_blank" rel="noopener">
              <span class="grow">{t.downloadExcel}</span><span class="end out" aria-hidden="true"></span>
            </a>
          </li>
        {/if}
        <li>
          <button class="list-row" onclick={() => library.refresh()} disabled={library.refreshing} aria-busy={library.refreshing}>
            <span class="grow">
              {t.refreshFromSheet}
              <span class="sub">{#if library.refreshing}<Dots text={t.refreshing} />{:else}{t.lastSynced(lastLoaded)}{/if}</span>
            </span>
          </button>
        </li>
        {#if library.pending > 0}
          <li>
            <button class="list-row" onclick={() => (library.needsAuth ? library.reconnect() : library.retryNow())}>
              <span class="grow">
                {t.tryAgain}
                <span class="sub">{t.pendingChanges(library.pending)}</span>
              </span>
            </button>
          </li>
        {/if}
        <li>
          <a class="list-row" href="#/import">
            <span class="grow">{t.importCsv}</span><span class="end chev" aria-hidden="true"></span>
          </a>
        </li>
      </ul>
    </section>

    <section aria-labelledby="more-help">
      <h2 class="group-title" id="more-help">{t.help}</h2>
      <ul class="list">
        <li>
          <a class="list-row" href={guideUrl} target="_blank" rel="noopener">
            <span class="grow">{t.userGuide}</span><span class="end out" aria-hidden="true"></span>
          </a>
        </li>
        <li>
          <label class="list-row" for="full-page-signin">
            <span class="grow">
              {t.signInMethod}
              <span class="sub">{t.signInMethodHelp}</span>
            </span>
            <span class="end">
              <input id="full-page-signin" class="switch" type="checkbox" checked={fullPage} onchange={(e) => toggleMode(e.currentTarget.checked)} />
            </span>
          </label>
        </li>
      </ul>
    </section>

    <section aria-labelledby="more-account">
      <h2 class="group-title" id="more-account">{t.account}</h2>
      <ul class="list">
        {#if library.user?.email}
          <li class="list-row">
            <span class="grow">
              <span class="sub">{t.signedInAs}</span>
              {library.user.email}
            </span>
          </li>
        {/if}
        <li>
          <button class="list-row" onclick={() => library.signIn(true)}>
            <span class="grow">{t.switchAccount}</span>
          </button>
        </li>
        <li>
          <ConfirmButton
            block
            class="list-row danger"
            label={t.signOut}
            confirmLabel={t.confirmSignOut}
            note={t.signOutPendingNote(library.pending)}
            skip={library.pending === 0}
            onconfirm={signOut}
          />
        </li>
      </ul>
    </section>

    <p class="muted small center foot">
      <a href="./privacy.html">{t.privacyLink}</a> · <a href="#/whats-new">{t.version(config.version)}</a>
    </p>
  </div>
</div>

<style>
  .narrow {
    max-width: 640px;
  }
  h1 {
    margin-bottom: var(--s5);
  }
  .warn {
    background: var(--warn-soft);
  }
  .warn ul {
    padding-left: 1.2rem;
    margin: 0 0 0.75rem;
  }
  label.list-row {
    font-size: 1rem;
    cursor: pointer;
  }
  .center {
    text-align: center;
  }
  .foot {
    margin: 0;
  }
</style>
