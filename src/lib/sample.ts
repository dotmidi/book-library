/**
 * Plays one song sample at a time. It goes through the browser's mixer, because an iPhone
 * ignores the volume of an <audio> element, and closing a record fades its sample out.
 */
const FADE = 0.8; // seconds

interface Playing {
  audio: HTMLAudioElement;
  gain: GainNode;
  source: MediaElementAudioSourceNode;
  timer?: ReturnType<typeof setTimeout>;
}

let mixer: AudioContext | undefined;
let now: Playing | undefined;

/** An iPhone on silent plays an <audio> element, but not the mixer, unless it's told this is music. */
function session(type: 'playback' | 'auto') {
  const s = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  if (s) s.type = type;
}

function end(p: Playing) {
  clearTimeout(p.timer);
  p.audio.ontimeupdate = p.audio.onended = p.audio.onerror = null;
  p.audio.pause();
  p.source.disconnect();
  p.gain.disconnect();
  if (now !== p) return;
  now = undefined;
  session('auto');
  // A mixer that keeps running uses the battery.
  mixer?.suspend().catch(() => {});
}

/** Call from a click. Whatever still plays, or fades out, is cut off. `done`: it's over, or it can't be played. */
export function playSample(url: string, progress: (part: number) => void, done: () => void): void {
  if (now) end(now);
  mixer ??= new AudioContext();
  session('playback');
  const audio = new Audio();
  audio.crossOrigin = 'anonymous'; // the mixer is silent without it
  audio.src = url;
  const source = mixer.createMediaElementSource(audio);
  const gain = mixer.createGain();
  source.connect(gain).connect(mixer.destination);
  const p: Playing = { audio, gain, source };
  now = p;
  const over = () => {
    if (now !== p) return;
    const leaving = p.timer !== undefined;
    end(p);
    if (!leaving) done();
  };
  audio.ontimeupdate = () => p.timer === undefined && progress(audio.duration ? audio.currentTime / audio.duration : 0);
  audio.onended = audio.onerror = over;
  mixer.resume().catch(() => {});
  audio.play().catch(over);
}

/** Stop at once, or fade out. */
export function stopSample(fade = false): void {
  const p = now;
  if (!p) return;
  if (!fade || !mixer) return end(p);
  if (p.timer !== undefined) return;
  const t = mixer.currentTime;
  p.gain.gain.setValueAtTime(1, t);
  p.gain.gain.linearRampToValueAtTime(0, t + FADE);
  p.timer = setTimeout(() => end(p), FADE * 1000 + 50);
}
