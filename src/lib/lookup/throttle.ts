import { HttpError, sleep } from './provider';
import { todayIso } from '../types';

/**
 * A service's daily allowance (Google Books: about 1,000 requests a day, shared by everyone using
 * the app). Once the service says it's used up, the app stops asking until tomorrow, on this device.
 */
export class DailyQuota {
  constructor(
    private storageKey: string,
    /** Recognises the service's "used up for today" answer in a refused response's body. */
    private pattern: RegExp,
  ) {}

  usedUp(): boolean {
    try {
      return localStorage.getItem(this.storageKey) === todayIso();
    } catch {
      return false;
    }
  }

  /** True (and remembered for today) when a refused response says the day's allowance is gone. */
  check(body: string): boolean {
    if (!this.pattern.test(body)) return false;
    try {
      localStorage.setItem(this.storageKey, todayIso());
    } catch {
      /* private mode: just try again next time */
    }
    return true;
  }
}

/** Thrown without a request when a service's daily allowance is used up. */
export class QuotaUsedUpError extends HttpError {
  constructor(host: string) {
    super(429, `${host}: daily limit reached, try again tomorrow`);
  }
}

/**
 * One per service, shared by every part of the app that calls it (see limits.ts). Serialises
 * requests so at most one starts every `intervalMs`, and retries 429 / 5xx with exponential
 * backoff (honouring Retry-After). A backoff pauses the whole service, not just the request
 * that was refused, so a busy moment (a bulk add, a long series shelf) doesn't keep hammering it.
 */
export class Throttle {
  private last = -Infinity;
  private pausedUntil = -Infinity;
  private chain: Promise<unknown> = Promise.resolve();

  constructor(
    private intervalMs: number,
    private maxRetries = 3,
    private now: () => number = () => Date.now(),
    private wait: (ms: number, signal?: AbortSignal) => Promise<void> = sleep,
    private daily?: DailyQuota,
  ) {}

  /** Wait for a free slot (and the end of any pause), then run fn. */
  schedule<T>(fn: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    const run = async () => {
      const delay = Math.max(this.last + this.intervalMs, this.pausedUntil) - this.now();
      if (delay > 0) await this.wait(delay, signal);
      this.last = this.now();
      return fn();
    };
    const p = this.chain.then(run, run);
    this.chain = p.catch(() => undefined);
    return p;
  }

  /** fetch() through the throttle with retries. Returns the Response for 2xx and 404. */
  async fetch(url: string, init: RequestInit = {}, signal?: AbortSignal, retries = this.maxRetries): Promise<Response> {
    const host = new URL(url).hostname;
    for (let attempt = 0; ; attempt++) {
      if (this.daily?.usedUp()) throw new QuotaUsedUpError(host);
      const res = await this.schedule(() => fetch(url, { ...init, signal }), signal);
      if (res.ok || res.status === 404) return res;
      if (this.daily && (res.status === 429 || res.status === 403) && this.daily.check(await res.clone().text().catch(() => ''))) {
        throw new QuotaUsedUpError(host);
      }
      const retryable = res.status === 429 || res.status >= 500;
      if (!retryable || attempt >= retries) throw new HttpError(res.status, `HTTP ${res.status} from ${host}`);
      const retryAfter = Number(res.headers.get('Retry-After'));
      const backoff = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 1000 * 2 ** attempt;
      this.pausedUntil = Math.max(this.pausedUntil, this.now() + Math.min(backoff, 30_000));
    }
  }
}
