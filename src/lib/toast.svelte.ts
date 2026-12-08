/** A short message at the bottom of the screen, optionally with one action (e.g. Undo). */
export interface ToastAction {
  label: string;
  run: () => unknown;
}

class Toast {
  message = $state('');
  action = $state<ToastAction | null>(null);
  private timer: ReturnType<typeof setTimeout> | undefined;

  show(message: string, ms = 2500, action: ToastAction | null = null) {
    this.message = message;
    this.action = action;
    clearTimeout(this.timer);
    // Give people time to reach an action button.
    this.timer = setTimeout(() => this.hide(), action ? Math.max(ms, 6000) : ms);
  }

  hide() {
    clearTimeout(this.timer);
    this.message = '';
    this.action = null;
  }

  /** Run the action once, then close. */
  async act() {
    const a = this.action;
    this.hide();
    await a?.run();
  }
}

export const toast = new Toast();
