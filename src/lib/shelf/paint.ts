/**
 * Draws what no source has pictures of: the spine, the back and the page edges of a book.
 * Colours and artwork come from its cover; the words from its details.
 */
import { isValidGtin } from '../barcode';
import { seeded, type ShelfBook } from './arrange';

export type Ctx = CanvasRenderingContext2D;
type RGB = [number, number, number];

export interface Look {
  back: RGB;
  ink: string;
  accent: string;
  /** Which spine design; the same for a whole series. */
  design: 'picture' | 'wrap' | 'plain';
  font: string;
}

const css = (c: RGB, a = 1) => `rgb(${c.map(Math.round).join(' ')} / ${a})`;
const linear = (v: number) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const luminance = ([r, g, b]: RGB) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
const contrast = (a: RGB, b: RGB) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const mix = (a: RGB, b: RGB, t: number): RGB => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t) as RGB;

function hslToRgb(h: number, s: number, l: number): RGB {
  const f = (n: number) => {
    const k = (n + h * 12) % 12;
    return 255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
  };
  return [f(0), f(8), f(4)];
}

const FONTS = [
  "'Arial Narrow', 'Roboto Condensed', 'Helvetica Neue', Arial, sans-serif",
  "Georgia, 'Times New Roman', serif",
  "'Trebuchet MS', 'Avenir Next', Roboto, sans-serif",
  "'Segoe UI', -apple-system, Roboto, 'Helvetica Neue', sans-serif",
];

const small = typeof document === 'undefined' ? null : document.createElement('canvas');

/** The spine's colours, taken from the cover (the side next to the spine counts most). */
export function lookOf(s: ShelfBook, cover: ImageBitmap | null): Look {
  const manga = s.kind.toLowerCase() === 'manga';
  const pick = seeded(s.family, 3);
  const design: Look['design'] = !cover || s.medium !== 'book' ? 'plain' : manga ? (pick < 0.55 ? 'picture' : pick < 0.8 ? 'wrap' : 'plain') : pick < 0.5 ? 'wrap' : 'plain';
  const font = FONTS[Math.floor(seeded(s.family, 4) * FONTS.length)];
  let back = hslToRgb(seeded(s.family, 5), 0.35, 0.28 + 0.3 * seeded(s.family, 6));
  let accent: RGB | null = null;

  if (cover && small) {
    const W = 24;
    const H = 36;
    small.width = W;
    small.height = H;
    const c = small.getContext('2d', { willReadFrequently: true })!;
    c.drawImage(cover, 0, 0, W, H);
    const px = c.getImageData(0, 0, W, H).data;
    const buckets = new Map<number, { n: number; sum: RGB }>();
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        const p: RGB = [px[i], px[i + 1], px[i + 2]];
        const fromSpine = s.rightBound ? W - 1 - x : x;
        const weight = fromSpine < 4 ? 4 : 1;
        const key = (p[0] >> 5) * 64 + (p[1] >> 5) * 8 + (p[2] >> 5);
        const b = buckets.get(key) ?? { n: 0, sum: [0, 0, 0] };
        b.n += weight;
        for (let k = 0; k < 3; k++) b.sum[k] += p[k] * weight;
        buckets.set(key, b);
      }
    const ranked = [...buckets.values()].sort((a, b) => b.n - a.n).map((b) => ({ n: b.n, c: b.sum.map((v) => v / b.n) as RGB }));
    back = ranked[0].c;
    // A colour from the same cover that stands out: for lines and the number.
    const vivid = (c: RGB) => Math.max(...c) - Math.min(...c);
    accent = ranked.slice(1, 24).filter((r) => contrast(r.c, back) >= 3).sort((a, b) => vivid(b.c) * Math.sqrt(b.n) - vivid(a.c) * Math.sqrt(a.n))[0]?.c ?? null;
  }
  const white: RGB = [255, 255, 255];
  const black: RGB = [22, 20, 18];
  const ink = design === 'wrap' || contrast(back, white) >= 3.2 ? white : black;
  return { back, ink: css(ink), accent: css(accent ?? ink), design, font };
}

// ---------- Text ----------

const CJK = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\uff00-\uffef]/;
const mostlyCjk = (t: string) => [...t].filter((c) => CJK.test(c)).length * 2 > [...t].filter((c) => /\S/.test(c)).length;

function widthAt(c: Ctx, text: string, size: number, font: string, weight: number) {
  c.font = `${weight} ${size}px ${font}`;
  return c.measureText(text).width;
}

/** Split in two lines as evenly as the words allow. */
function halves(text: string): string[] {
  const words = text.split(/\s+/);
  if (words.length < 2) return [text];
  let best = 1;
  const len = (a: number, b?: number) => words.slice(a, b).join(' ').length;
  for (let i = 1; i < words.length; i++) if (Math.max(len(0, i), len(i)) < Math.max(len(0, best), len(best))) best = i;
  return [words.slice(0, best).join(' '), words.slice(best).join(' ')];
}

function ellipsis(c: Ctx, text: string, max: number): string {
  if (c.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && c.measureText(`${t}…`).width > max) t = t.slice(0, -1).trimEnd();
  return `${t}…`;
}

/**
 * Text running down the spine, as large as fits in w × h (top-left x, y). English turns on its
 * side, Japanese stands upright one character under the other. Returns how far down it came.
 */
function downward(c: Ctx, text: string, x: number, y: number, w: number, h: number, o: { font: string; weight: number; max: number; min: number; twoLines?: boolean }): number {
  if (mostlyCjk(text)) {
    const chars = [...text.replace(/\s+/g, '')];
    const size = Math.max(o.min, Math.min(o.max, w * 0.82, h / (chars.length * 1.06)));
    const shown = chars.slice(0, Math.floor(h / (size * 1.06)));
    c.font = `${o.weight} ${size}px 'Yu Gothic', 'Hiragino Sans', 'Noto Sans JP', ${o.font}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    shown.forEach((ch, i) => {
      const cy = y + size * 1.06 * (i + 0.5);
      // Long-vowel marks, dashes and brackets lie on their side in vertical text.
      if (/[ー－―〜~()（）「」『』［］:：…-]/.test(ch)) {
        c.save();
        c.translate(x + w / 2, cy);
        c.rotate(Math.PI / 2);
        c.fillText(ch, 0, 0);
        c.restore();
      } else c.fillText(ch, x + w / 2, cy);
    });
    return size * 1.06 * shown.length;
  }
  const fit = (lines: string[]) => {
    const widest = Math.max(...lines.map((l) => widthAt(c, l, 100, o.font, o.weight)));
    return Math.min(o.max, (h / widest) * 100, (w / (lines.length * 1.12)) * (lines.length > 1 ? 1 : 0.92));
  };
  let lines = [text];
  let size = fit(lines);
  if (o.twoLines) {
    const two = halves(text);
    if (two.length > 1 && fit(two) > size * 1.08) {
      lines = two;
      size = fit(two);
    }
  }
  size = Math.max(o.min, size);
  c.font = `${o.weight} ${size}px ${o.font}`;
  c.textAlign = 'left';
  c.textBaseline = 'middle';
  let longest = 0;
  c.save();
  c.translate(x + w / 2, y);
  c.rotate(Math.PI / 2);
  lines.forEach((l, i) => {
    const line = ellipsis(c, l, h);
    longest = Math.max(longest, c.measureText(line).width);
    c.fillText(line, 0, ((lines.length - 1) / 2 - i) * -size * 1.12 + size * 0.04);
  });
  c.restore();
  return longest;
}

/** Text across the spine, shrunk to fit. False when it would be too small to read. */
function across(c: Ctx, text: string, cx: number, cy: number, w: number, o: { font: string; weight: number; max: number; min: number }): boolean {
  const size = Math.min(o.max, (w / widthAt(c, text, 100, o.font, o.weight)) * 100);
  if (size < o.min) return false;
  c.font = `${o.weight} ${size}px ${o.font}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, cx, cy);
  return true;
}

/** Fill w × h with the middle of the picture, cropping what doesn't fit. */
function crop(c: Ctx, img: ImageBitmap, x: number, y: number, w: number, h: number, fx = 0.5, fy = 0.35, zoom = 1) {
  const scale = Math.max(w / img.width, h / img.height) * zoom;
  const sw = w / scale;
  const sh = h / scale;
  c.drawImage(img, (img.width - sw) * fx, (img.height - sh) * fy, sw, sh, x, y, w, h);
}

const shortPublisher = (p: string) => p.replace(/,?\s+(llc|inc|ltd|co|b\.?v|gmbh|publishing group|publishing|publishers|publications|books)\b\.?/gi, '').split(/[,;/(]/)[0].trim();

// ---------- Spine ----------

/** A CD's narrow spine: title, then artist, behind clear plastic. */
function paintCaseSpine(c: Ctx, s: ShelfBook, look: Look, x: number, y: number, w: number, h: number) {
  const artist = s.book.authors[0] ?? '';
  const wide = w * 0.72;
  const left = x + (w - wide) / 2;
  const top = y + h * 0.045;
  const room = h * 0.91;
  c.fillStyle = look.ink;
  const used = downward(c, s.title, left, top, wide, artist ? room * 0.62 : room, { font: look.font, weight: 700, max: w * 0.6, min: h * 0.02 });
  if (artist) {
    c.globalAlpha = 0.8;
    const from = top + Math.min(used + h * 0.045, room * 0.68);
    downward(c, artist, left, from, wide, top + room - from, { font: look.font, weight: 500, max: w * 0.46, min: h * 0.018 });
    c.globalAlpha = 1;
  }
  // Light catches the edges of the plastic.
  const g = c.createLinearGradient(x, 0, x + w, 0);
  for (const [at, col] of [[0, 'rgb(0 0 0 / 0.45)'], [0.05, 'rgb(255 255 255 / 0.35)'], [0.12, 'rgb(255 255 255 / 0.06)'], [0.85, 'rgb(255 255 255 / 0)'], [0.94, 'rgb(255 255 255 / 0.2)'], [1, 'rgb(0 0 0 / 0.45)']] as const) g.addColorStop(at, col);
  c.fillStyle = g;
  c.fillRect(x, y, w, h);
}

/** The front as it's made: a book's whole cover; a sleeve's square one; a CD's booklet beside its hinge. */
export function paintCover(c: Ctx, s: ShelfBook, look: Look, cover: ImageBitmap | null, w: number, h: number) {
  if (!cover) return paintFront(c, s, look, w, h);
  c.imageSmoothingQuality = 'high';
  if (s.medium === 'record') return crop(c, cover, 0, 0, w, h, 0.5, 0.5);
  // Only the usual square case has the hinge; a box is all cover.
  const hinge = s.medium === 'cd' && s.width / s.height > 1.1 && cover.width / cover.height < 1.06 ? w * 0.085 : 0;
  c.fillStyle = '#17171a';
  c.fillRect(0, 0, w, h);
  if (hinge) {
    c.fillStyle = 'rgb(255 255 255 / 0.07)';
    for (let i = 0; i < 26; i++) c.fillRect(hinge * 0.28, h * (0.06 + i * 0.034), hinge * 0.4, h * 0.012);
    c.fillStyle = 'rgb(255 255 255 / 0.28)';
    c.fillRect(hinge * 0.94, 0, Math.max(1, w * 0.0016), h);
    crop(c, cover, hinge, 0, w - hinge, h, 0.5, 0.5);
  } else c.drawImage(cover, 0, 0, w, h);
}

/** The record itself: grooves, and a label in the colours of its sleeve. */
export function paintRecord(c: Ctx, look: Look, cover: ImageBitmap | null, size: number) {
  const r = size / 2;
  c.fillStyle = '#1c1c1f';
  c.fillRect(0, 0, size, size);
  for (let q = r * 0.36; q < r * 0.97; q += size / 420) {
    const v = seeded('groove', Math.round(q * 10));
    c.strokeStyle = v < 0.04 ? 'rgb(0 0 0 / 0.9)' : `rgb(255 255 255 / ${0.04 + v * 0.12})`;
    c.lineWidth = size / 900;
    c.beginPath();
    c.arc(r, r, q, 0, Math.PI * 2);
    c.stroke();
  }
  c.save();
  c.beginPath();
  c.arc(r, r, r * 0.33, 0, Math.PI * 2);
  c.clip();
  c.fillStyle = css(look.back);
  c.fillRect(0, 0, size, size);
  if (cover) crop(c, cover, r * 0.67, r * 0.67, r * 0.66, r * 0.66, 0.5, 0.5);
  c.restore();
  c.fillStyle = '#e9e4da';
  c.beginPath();
  c.arc(r, r, r * 0.024, 0, Math.PI * 2);
  c.fill();
}

/** Paint the spine into x, y, w, h. */
export function paintSpine(c: Ctx, s: ShelfBook, look: Look, cover: ImageBitmap | null, x: number, y: number, w: number, h: number) {
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  c.fillStyle = css(look.back);
  c.fillRect(x, y, w, h);
  if (s.medium !== 'book') {
    paintCaseSpine(c, s, look, x, y, w, h);
    c.restore();
    return;
  }
  const pad = Math.max(3, w * 0.1);
  let top = y + h * 0.025;
  let bottom = y + h * 0.975;

  if (cover && look.design === 'wrap') {
    // The cover's colours run on around the corner, soft, so no half letters show.
    const strip = Math.max(2, Math.min(cover.width * 0.5, (cover.height * w) / h));
    const sx = s.rightBound ? cover.width - strip : 0;
    c.save();
    c.translate(x + w, y);
    c.scale(-1, 1);
    if (small) {
      small.width = 5;
      small.height = 28;
      small.getContext('2d')!.drawImage(cover, sx, 0, strip, cover.height, 0, 0, 5, 28);
      c.imageSmoothingQuality = 'high';
      c.drawImage(small, 0.5, 0.5, 4, 27, 0, 0, w, h);
    }
    c.restore();
    c.fillStyle = 'rgb(12 12 16 / 0.34)';
    c.fillRect(x, y, w, h);
    c.shadowColor = 'rgb(0 0 0 / 0.8)';
    c.shadowBlur = w * 0.08;
  } else if (cover && look.design === 'picture') {
    // Like most manga: a piece of the cover at the top, then the number.
    const ph = Math.min(w * 1.75, h * 0.24);
    crop(c, cover, x, y, w, ph, 0.5, 0.32, 1.35);
    top = y + ph + w * 0.12;
  } else {
    c.fillStyle = look.accent;
    const line = Math.max(1.5, h * 0.004);
    for (const at of [0.03, 0.04, 0.955, 0.965]) c.fillRect(x, y + h * at, w, line);
    top = y + h * 0.065;
    bottom = y + h * 0.935;
  }

  c.fillStyle = look.ink;
  if (s.volume) {
    const size = Math.min(w * 0.78, h * 0.075);
    c.save();
    if (look.design !== 'wrap') c.fillStyle = look.accent;
    if (across(c, s.volume, x + w / 2, top + size * 0.55, w - pad * 1.4, { font: look.font, weight: 800, max: size, min: 5 })) top += size * 1.25;
    c.restore();
  }
  const publisher = shortPublisher(s.book.publisher);
  if (publisher && across(c, publisher, x + w / 2, bottom - h * 0.012, w - pad, { font: look.font, weight: 600, max: h * 0.02, min: h * 0.0095 })) bottom -= h * 0.032;

  const author = s.book.authors[0] ?? '';
  const room = bottom - top - h * 0.02;
  const forAuthor = author ? room * 0.27 : 0;
  const wide = w - pad * 2;
  const used = downward(c, s.title, x + pad, top + h * 0.005, wide, room - forAuthor, { font: look.font, weight: 700, max: h * 0.075, min: h * 0.012, twoLines: true });
  if (author) {
    c.globalAlpha = 0.86;
    const size = Math.min(wide * 0.5, h * 0.027);
    const from = Math.max(top + used + h * 0.025, bottom - Math.max(room * 0.12, widthAt(c, author, size, look.font, 500)) - h * 0.012);
    downward(c, author, x + pad, from, wide, bottom - from, { font: look.font, weight: 500, max: size, min: h * 0.01 });
    c.globalAlpha = 1;
  }

  // Rounding: the edges turn away from the light, with a fold line just inside them.
  c.shadowColor = 'transparent';
  const g = c.createLinearGradient(x, 0, x + w, 0);
  for (const [at, a] of [[0, 0.34], [0.09, 0.08], [0.2, 0], [0.8, 0], [0.91, 0.08], [1, 0.36]]) g.addColorStop(at, `rgb(0 0 0 / ${a})`);
  c.fillStyle = g;
  c.fillRect(x, y, w, h);
  c.restore();
}

// ---------- Back cover ----------

const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
/** The bars of an EAN-13 code as 95 ones and zeros. */
export function ean13(code: string): string {
  const d = [...code].map(Number);
  const r = (n: number) => [...L[n]].map((b) => (b === '1' ? '0' : '1')).join('');
  const g = (n: number) => [...r(n)].reverse().join('');
  const left = d.slice(1, 7).map((n, i) => (PARITY[d[0]][i] === 'L' ? L[n] : g(n)));
  return `101${left.join('')}01010${d.slice(7).map(r).join('')}101`;
}

function wrap(c: Ctx, text: string, max: number): string[] {
  const out: string[] = [];
  for (const para of text.split(/\n+/)) {
    // Japanese has no spaces to break at.
    const parts = mostlyCjk(para) ? [...para] : para.split(/(?<=\s)/);
    let line = '';
    for (const p of parts) {
      if (line && c.measureText((line + p).trimEnd()).width > max) {
        out.push(line.trimEnd());
        line = p.trimStart();
      } else line += p;
    }
    if (line.trim()) out.push(line.trimEnd());
    out.push('');
  }
  while (out.length && !out[out.length - 1]) out.pop();
  return out;
}

/** Paint the back cover: the summary (or what's known about the book) and its barcode. */
export function paintBack(c: Ctx, s: ShelfBook, look: Look, cover: ImageBitmap | null, w: number, h: number, labels: { pages: (n: number) => string }, songs: string[] = []) {
  c.fillStyle = css(look.back);
  c.fillRect(0, 0, w, h);
  if (cover) {
    // The artwork, very faint, so the back belongs to the front.
    c.save();
    c.globalAlpha = 0.16;
    c.filter = `blur(${Math.round(w * 0.02)}px)`;
    c.translate(w, 0);
    c.scale(-1, 1);
    crop(c, cover, 0, 0, w, h, 0.5, 0.5, 1.1);
    c.restore();
  }
  const dark = luminance(look.back) < 0.3;
  const base: RGB = dark ? [255, 255, 255] : [22, 20, 18];
  const ink = css(base);
  const m = w * 0.09;
  let y = h * 0.075;
  c.textAlign = 'left';
  c.textBaseline = 'alphabetic';
  c.fillStyle = ink;

  // Title, at most three lines.
  let size = w * 0.074;
  let lines: string[] = [];
  for (; size > w * 0.04; size *= 0.92) {
    c.font = `700 ${size}px ${look.font}`;
    lines = wrap(c, s.title, w - m * 2);
    if (lines.length <= 3) break;
  }
  for (const l of lines.slice(0, 3)) c.fillText(l, m, (y += size * 1.16));
  if (s.book.authors.length) {
    c.globalAlpha = 0.8;
    c.font = `500 ${w * 0.038}px ${look.font}`;
    c.fillText(ellipsis(c, s.book.authors.join(', '), w - m * 2), m, (y += w * 0.066));
    c.globalAlpha = 1;
  }
  y += h * 0.03;

  // A 12-digit barcode is the same bars as 13 with a 0 in front.
  const number = s.book.isbn13 || s.book.barcode;
  const code = isValidGtin(number) && number.length >= 12 ? number.padStart(13, '0') : '';
  const boxH = w * 0.19;
  const floor = h - h * 0.05 - boxH - h * 0.03;

  if (s.book.summary) {
    let body = w * 0.046;
    for (; ; body *= 0.95) {
      c.font = `400 ${body}px ${look.font}`;
      lines = wrap(c, s.book.summary, w - m * 2);
      if (lines.length * body * 1.42 <= floor - y || body < w * 0.033) break;
    }
    const fits = Math.max(1, Math.floor((floor - y) / (body * 1.42)));
    if (lines.length > fits) {
      lines = lines.slice(0, fits);
      lines[fits - 1] = `${lines[fits - 1].replace(/[\s.,;:]+$/, '')}…`;
    }
    for (const l of lines) c.fillText(l, m, (y += body * 1.42));
  } else if (songs.length) {
    // As many columns as it takes, like the back of a real one.
    const room = floor - y;
    c.font = `400 100px ${look.font}`;
    const longest = Math.max(...songs.map((s) => c.measureText(s).width)) / 100;
    let best = { cols: 1, size: 0 };
    for (let cols = 1; cols <= 4; cols++) {
      const high = Math.min(w * 0.042, room / Math.ceil(songs.length / cols) / 1.4);
      // Whole names when that doesn't make them tiny.
      const size = Math.min(high, Math.max(w * 0.02, (w - m * 2) / cols / (longest + 1)));
      if (size > best.size * 1.05) best = { cols, size };
    }
    const { cols, size } = best;
    const rows = Math.ceil(songs.length / cols);
    c.font = `400 ${size}px ${look.font}`;
    const wide = (w - m * 2) / cols;
    songs.forEach((song, i) => c.fillText(ellipsis(c, song, wide - size * 0.8), m + Math.floor(i / rows) * wide, y + ((i % rows) + 1) * size * 1.4));
  } else {
    const facts = [s.book.publisher, s.book.year ? String(s.book.year) : '', s.book.pages ? labels.pages(s.book.pages) : '', s.book.language].filter(Boolean);
    c.font = `400 ${w * 0.046}px ${look.font}`;
    for (const f of facts) c.fillText(ellipsis(c, f, w - m * 2), m, (y += w * 0.074));
  }

  if (code) {
    const bw = w * 0.38;
    const bx = w - m - bw;
    const by = h - h * 0.05 - boxH;
    c.fillStyle = '#fff';
    c.fillRect(bx, by, bw, boxH);
    c.fillStyle = '#111';
    const bars = ean13(code);
    const unit = (bw * 0.86) / 95;
    for (let i = 0; i < 95; i++) {
      const guard = i < 3 || i > 91 || (i > 44 && i < 50);
      if (bars[i] === '1') c.fillRect(bx + bw * 0.07 + i * unit, by + boxH * 0.1, unit + 0.3, boxH * (guard ? 0.7 : 0.63));
    }
    c.textAlign = 'center';
    c.font = `500 ${boxH * 0.145}px Arial, sans-serif`;
    c.fillText(code, bx + bw / 2, by + boxH * 0.93);
  }
  const publisher = shortPublisher(s.book.publisher);
  if (publisher && (s.book.summary || songs.length)) {
    c.textAlign = 'left';
    c.fillStyle = ink;
    c.font = `600 ${w * 0.036}px ${look.font}`;
    c.fillText(ellipsis(c, publisher, w * 0.4), m, h - h * 0.055);
  }
}

/** A front for a book whose cover can't be used: its colour, title and author. */
export function paintFront(c: Ctx, s: ShelfBook, look: Look, w: number, h: number) {
  const g = c.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, css(mix(look.back, [255, 255, 255], 0.1)));
  g.addColorStop(1, css(mix(look.back, [0, 0, 0], 0.25)));
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  c.fillStyle = look.ink;
  c.textAlign = 'center';
  c.textBaseline = 'alphabetic';
  let size = w * 0.13;
  let lines: string[] = [];
  for (; size > w * 0.05; size *= 0.92) {
    c.font = `700 ${size}px ${look.font}`;
    lines = wrap(c, s.volume ? `${s.title}\n${s.volume}` : s.title, w * 0.82).filter(Boolean);
    if (lines.length <= 5) break;
  }
  let y = h * 0.22;
  for (const l of lines.slice(0, 6)) c.fillText(l, w / 2, (y += size * 1.2));
  c.font = `500 ${w * 0.05}px ${look.font}`;
  if (s.book.authors[0]) c.fillText(ellipsis(c, s.book.authors[0], w * 0.82), w / 2, h * 0.9);
}

/** Page edges: cream paper with thin lines running along the book. */
export function paintPages(c: Ctx, x: number, y: number, w: number, h: number) {
  c.fillStyle = '#eae0cb';
  c.fillRect(x, y, w, h);
  for (let i = 0; i < w; i++) {
    const v = seeded('page', i);
    c.fillStyle = v < 0.5 ? `rgb(120 98 66 / ${0.05 + v * 0.3})` : `rgb(255 252 244 / ${(v - 0.5) * 0.6})`;
    c.fillRect(x + i, y, 1, h);
  }
}

/** Wood, with the grain running along x. */
export function paintWood(c: Ctx, w: number, h: number, base: RGB, seed: number) {
  c.fillStyle = css(base);
  c.fillRect(0, 0, w, h);
  const at = (n: number) => seeded('wood', seed * 100003 + n);
  for (let i = 0; i < h * 1.1; i++) {
    const y = at(i) * h;
    const dark = at(i + 5000) < 0.62;
    c.strokeStyle = dark ? `rgb(44 22 8 / ${0.02 + 0.07 * at(i + 9000)})` : `rgb(255 214 160 / ${0.015 + 0.045 * at(i + 9000)})`;
    c.lineWidth = 0.5 + 1.8 * at(i + 13000);
    c.beginPath();
    const a = 2 + 5 * at(i + 17000);
    const phase = at(i + 21000) * 6.28;
    // Whole waves over the width, so the texture repeats without a seam.
    for (let x = 0; x <= w; x += 16) {
      const t = (x / w) * Math.PI * 2;
      const py = y + a * Math.sin(t + phase) + a * 0.4 * Math.sin(t * 3 + phase * 2);
      if (x) c.lineTo(x, py);
      else c.moveTo(x, py);
    }
    c.stroke();
  }
}
