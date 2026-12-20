<!--
  A button that asks for a second tap instead of the browser's confirm() popup
  (which some in-app browsers block, so the action silently never ran).
  First tap: the label changes to `confirmLabel` (plus an optional note), and a
  screen reader announces it. It stays armed until you tap or tab somewhere else,
  or press Escape (no time limit). Second tap: `onconfirm` runs.
-->
<script lang="ts">
  let {
    label,
    confirmLabel,
    note = '',
    onconfirm,
    class: cls = '',
    disabled = false,
    skip = false,
    ariaLabel,
    block = false,
  }: {
    label: string;
    confirmLabel: string;
    note?: string;
    onconfirm: () => unknown;
    class?: string;
    disabled?: boolean;
    /** Run straight away, no second tap (e.g. nothing would be lost). */
    skip?: boolean;
    ariaLabel?: string;
    /** Fill the width (a row in a grouped list). */
    block?: boolean;
  } = $props();

  let armed = $state(false);
  let wrap = $state<HTMLElement>();

  function disarm() {
    armed = false;
  }

  // Tapping anywhere else disarms it (Safari doesn't focus buttons on tap, so blur alone isn't enough).
  $effect(() => {
    if (!armed) return;
    const outside = (e: PointerEvent) => {
      if (!wrap?.contains(e.target as Node)) disarm();
    };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  });

  function click() {
    if (skip || armed) {
      disarm();
      onconfirm();
      return;
    }
    armed = true;
  }
</script>

<span
  class="confirm"
  class:block
  bind:this={wrap}
  onfocusout={(e) => !wrap?.contains(e.relatedTarget as Node) && disarm()}
  onkeydown={(e) => {
    if (e.key !== 'Escape' || !armed) return;
    e.stopPropagation(); // only this: a book panel around it stays open
    disarm();
  }}
  role="presentation"
>
  <button class={cls} class:armed {disabled} aria-label={armed ? confirmLabel : ariaLabel} onclick={click}>
    {armed ? confirmLabel : label}
  </button>
  {#if armed && note}<span class="note">{note}</span>{/if}
  <span class="visually-hidden" role="status">{armed ? [confirmLabel, note].filter(Boolean).join('. ') : ''}</span>
</span>

<style>
  .confirm {
    display: inline-flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.35rem;
  }
  .confirm.block {
    display: flex;
    align-items: stretch;
    gap: 0;
  }
  .confirm.block .note {
    padding: 0 var(--s4) var(--s3);
  }
  .note {
    font-size: 0.85rem;
    color: var(--muted);
    max-width: 22rem;
  }
</style>
