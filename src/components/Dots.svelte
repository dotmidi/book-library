<!-- "Searching…" with moving dots (1, 2, 3, again), so a slow lookup doesn't look stuck. -->
<script lang="ts">
  let { text }: { text: string } = $props();
  const base = $derived(text.replace(/(…|\.\.\.)$/, ''));
</script>

<span class="busy">{base}<span class="dots" aria-hidden="true"><span>.</span><span>.</span><span>.</span></span></span>

<style>
  .busy {
    white-space: nowrap;
  }
  /* The dots keep their place, so the text never shifts. */
  .dots span:nth-child(2) {
    animation: two 1.2s infinite;
  }
  .dots span:nth-child(3) {
    animation: three 1.2s infinite;
  }
  @keyframes two {
    0%,
    32% {
      opacity: 0;
    }
    33%,
    100% {
      opacity: 1;
    }
  }
  @keyframes three {
    0%,
    65% {
      opacity: 0;
    }
    66%,
    100% {
      opacity: 1;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .dots span {
      animation: none !important;
    }
  }
</style>
