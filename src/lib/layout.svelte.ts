import { MediaQuery } from 'svelte/reactivity';

/**
 * Wide screens (1100px and up) get the desktop Library: shelves and filters in a sidebar,
 * and a book opens in a panel beside the covers. Keep in step with the same width in the CSS.
 */
export const roomy: { readonly current: boolean } = typeof matchMedia === 'undefined' ? { current: false } : new MediaQuery('min-width: 1100px', false);
