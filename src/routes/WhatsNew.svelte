<script lang="ts">
  import changelogText from '../../CHANGELOG.md?raw';
  import { groupReleases, parseChangelog } from '../lib/changelog';
  import { formatDay } from '../lib/readStatus';
  import { config } from '../lib/config';
  import { t } from '../lib/strings';

  const groups = groupReleases(parseChangelog(changelogText));
</script>

<div class="page narrow">
  <a href="#/more" class="backlink">‹ {t.moreTitle}</a>
  <h1>{t.whatsNewTitle}</h1>

  <!-- One row per version; tap it to see what changed. -->
  <ul class="list">
    {#each groups as g (g.version)}
      <li>
        <details>
          <summary class="list-row">
            <span class="grow">
              <span>{g.version}</span>
              <span class="sub">{formatDay(g.date)}</span>
            </span>
            <span class="end chev" aria-hidden="true"></span>
          </summary>
          <ul class="changes">
            {#each g.items as item}<li>{item}</li>{/each}
            {#if g.fixes}<li>{t.smallFixes}</li>{/if}
          </ul>
        </details>
      </li>
    {/each}
  </ul>

  <p class="muted small center foot">
    <a href={config.releasesUrl}>{t.allDetailsOnGitHub}</a>
  </p>
</div>

<style>
  .narrow {
    max-width: 640px;
  }
  .backlink {
    display: inline-block;
    margin-bottom: var(--s3);
    text-decoration: none;
    font-weight: 600;
  }
  h1 {
    margin-bottom: var(--s5);
  }
  summary {
    cursor: pointer;
    list-style: none;
  }
  summary::-webkit-details-marker {
    display: none;
  }
  @media (hover: hover) {
    summary:hover {
      background: var(--surface-2);
    }
  }
  summary:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: -2px;
  }
  .chev {
    transition: transform 0.15s;
  }
  details[open] .chev {
    transform: rotate(90deg);
  }
  .changes {
    margin: 0;
    padding: var(--s1) var(--s4) var(--s4) calc(var(--s4) + 1.1rem);
    list-style: disc;
    line-height: 1.45;
  }
  .changes li + li {
    margin-top: var(--s2);
  }
  .foot {
    margin-top: var(--s5);
  }
</style>
