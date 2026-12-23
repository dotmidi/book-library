import { beforeEach, describe, expect, it, vi } from 'vitest';

const audios: FakeAudio[] = [];
const ramps: number[] = [];
class FakeAudio {
  paused = true;
  src = '';
  crossOrigin = '';
  duration = 30;
  currentTime = 0;
  ontimeupdate: (() => void) | null = null;
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor() {
    audios.push(this);
  }
  play() {
    this.paused = false;
    return Promise.resolve();
  }
  pause() {
    this.paused = true;
  }
}
const node = () => ({ connect: (to: unknown) => to, disconnect: () => {} });
class FakeMixer {
  currentTime = 5;
  destination = {};
  createMediaElementSource = node;
  createGain = () => ({ ...node(), gain: { setValueAtTime: () => {}, linearRampToValueAtTime: (to: number) => ramps.push(to) } });
  resume = async () => {};
  suspend = async () => {};
}

describe('song samples', () => {
  let play: typeof import('../src/lib/sample').playSample;
  let stop: typeof import('../src/lib/sample').stopSample;
  beforeEach(async () => {
    audios.length = ramps.length = 0;
    vi.resetModules();
    vi.useFakeTimers();
    vi.stubGlobal('Audio', FakeAudio);
    vi.stubGlobal('AudioContext', FakeMixer);
    ({ playSample: play, stopSample: stop } = await import('../src/lib/sample'));
    return () => {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    };
  });
  const start = (url: string, done = () => {}) => (play(url, () => {}, done), audios.at(-1)!);

  it('another song cuts the first one off', () => {
    const a = start('a');
    const b = start('b');
    expect([a.paused, b.paused, ramps.length]).toEqual([true, false, 0]);
  });

  it('closing fades out, and stops after it', () => {
    const a = start('a');
    stop(true);
    expect([a.paused, ramps]).toEqual([false, [0]]);
    vi.advanceTimersByTime(900);
    expect(a.paused).toBe(true);
  });

  it('a song started during the fade cuts it off, and keeps playing', () => {
    const a = start('a');
    stop(true);
    const b = start('b');
    expect(a.paused).toBe(true);
    vi.advanceTimersByTime(2000);
    expect(b.paused).toBe(false);
  });

  it('says when a song is over, but not after closing', () => {
    const done = vi.fn();
    start('a', done).onended!();
    expect(done).toHaveBeenCalledTimes(1);
    const b = start('b', done);
    stop(true);
    b.onended!();
    expect(done).toHaveBeenCalledTimes(1);
  });
});
