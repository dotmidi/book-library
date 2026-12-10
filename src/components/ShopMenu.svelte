<script lang="ts">
  import type { ShopLink } from '../lib/shops';
  import { t } from '../lib/strings';

  // A "Shop" button with a short list of shops. It's a native popover, so it sits above
  // everything (also outside a scrolling series shelf) and Escape or a tap elsewhere closes it.
  let { links, small = false, label = '' }: { links: ShopLink[]; small?: boolean; label?: string } = $props();

  const id = `shop-${Math.random().toString(36).slice(2, 9)}`;
  let button = $state<HTMLButtonElement>();
  let menu = $state<HTMLElement>();

  // Under the button, kept on screen; above it when there's no room below.
  function place(e: Event) {
    if ((e as ToggleEvent).newState !== 'open' || !button || !menu) return;
    const b = button.getBoundingClientRect();
    const m = menu.getBoundingClientRect();
    const gap = 6;
    const left = Math.min(Math.max(8, b.left), window.innerWidth - m.width - 8);
    const below = b.bottom + gap + m.height <= window.innerHeight - 8;
    menu.style.left = `${left}px`;
    menu.style.top = `${below ? b.bottom + gap : Math.max(8, b.top - gap - m.height)}px`;
  }
</script>

{#if links.length}
  <!-- A cart icon; its name ("Shop", or "Shop: Vol. 3" on a series shelf) is for screen readers. -->
  <button bind:this={button} class="cart" class:small popovertarget={id} aria-label={label || t.shop} title={t.shop}>
    <svg viewBox="0 0 24 24" width={small ? 18 : 20} height={small ? 18 : 20} aria-hidden="true">
      <path d="M2.5 4h2.6l2.3 10.5h10.4L20.5 7H6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none" />
      <circle cx="9" cy="19" r="1.6" fill="currentColor" />
      <circle cx="17" cy="19" r="1.6" fill="currentColor" />
    </svg>
  </button>
  <ul bind:this={menu} {id} popover="auto" class="shopmenu list" ontoggle={place}>
    {#each links as link (link.url)}
      <li>
        <a class="list-row" href={link.url} target="_blank" rel="noopener noreferrer" onclick={() => menu?.hidePopover()}>
          <span class="grow">{link.name}</span><span class="end out" aria-hidden="true"></span>
        </a>
      </li>
    {/each}
  </ul>
{/if}

<style>
  .cart {
    width: 46px;
    padding: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }
  .cart.small {
    width: 30px;
  }
  .shopmenu {
    position: fixed;
    inset: auto;
    margin: 0;
    min-width: 12rem;
    max-width: calc(100vw - 16px);
    box-shadow: 0 8px 24px rgb(0 0 0 / 0.18);
  }
</style>
