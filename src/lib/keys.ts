/**
 * Keys for moving around (Esc, arrows) on a wide screen: only a plain press, not while typing,
 * and not while a pop-up is open (Esc is for that one first).
 */
export function isMoveKey(e: KeyboardEvent): boolean {
  if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return false;
  if ((e.target as Element).closest?.('input, textarea, select')) return false;
  return !document.querySelector('dialog[open], [popover]:popover-open');
}
