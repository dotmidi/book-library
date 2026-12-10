/** A short message at the bottom of the screen, optionally with one action (e.g. Undo). */
export interface ToastAction {
  label: string;
  run: () => unknown;
}

class Toast {
  message = $state('');
  action = $state<ToastAction | null>(null);
  private timer: ReturnType<typeof setTimeout> | undefined;
  private left = 0;
  private startedAt = 0;
  private paused = false;

  /** At least 5 s to read it, 10 s when there's a button to reach (e.g. Undo). */
  show(message: string, ms = 5000, action: ToastAction | null = null) {
    this.message = message;
    this.action = action;
    this.left = Math.max(ms, action ? 10_000 : 5000);
    if (!this.paused) this.start();
  }

  /** While the pointer or keyboard focus is on it, it stays. */
  pause() {
    if (this.paused) return;
    this.paused = true;
    clearTimeout(this.timer);
    this.left = Math.max(0, this.left - (Date.now() - this.startedAt));
  }

  resume() {
    this.paused = false;
    // A moment to move on after leaving it.
    if (this.message) this.start(Math.max(this.left, 2000));
  }

  private start(ms = this.left) {
    clearTimeout(this.timer);
    this.left = ms;
    this.startedAt = Date.now();
    this.timer = setTimeout(() => this.hide(), ms);
  }

  hide() {
    clearTimeout(this.timer);
    this.paused = false;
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
