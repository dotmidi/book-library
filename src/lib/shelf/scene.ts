/**
 * The 3D bookcase. On the shelf a book is one small box whose spine comes from a shared picture
 * (so hundreds draw at once); the one you pull out gets its full front, back and spine.
 * Records stand on the wall above it, each on its own ledge.
 * Draws only while something moves.
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BAY, hangs, place, seeded, type Place, type ShelfBook, type ShelfRow, type Walls } from './arrange';
import { forgetArt, loadArt } from './art';
import { keepSheets, loadSheets, sheetsKey, type Kept } from './sheets';
import { lookOf, paintBack, paintCover, paintPages, paintRecord, paintSpine, paintWood, type Look } from './paint';

const DEPTH = 25;
const FRONT = -1.4; // the spines stand a little back from the edge
const FOV = 26;
const ATLAS = 2048;
/** Pixels per cm for a spine on the shelf. */
const PX = { full: 38, lite: 30 };

export interface ShelfEvents {
  onready: () => void;
  /** The graphics chip dropped everything and is back (a phone does that): start over. */
  onrestored: () => void;
  onopen: (index: number) => void;
  /** The book under the mouse or the keyboard, and where its top is on screen. */
  onpoint: (index: number, x: number, y: number) => void;
  labels: { pages: (n: number) => string };
  /** Pixels to keep free beside and below an opened item (the song list). */
  room: (index: number) => { right: number; bottom: number };
  /** Pixels a message above the bookcase takes ("connection timed out"): it comes and goes, so it doesn't count for the shape. */
  message: () => number;
}

/** The metal ledges: how deep, how high the lip and the back are; and the space from one row to the next. */
const LEDGE = {
  record: { depth: 3.2, lip: 1.5, back: 3, metal: 0.22, gap: 4.5 },
  cd: { depth: 2.4, lip: 1, back: 2, metal: 0.18, gap: 3.8 },
};
/** The wall behind them, and the extra space above the bookcase and between records and CDs. */
const WALL = { z: -6, above: 3.5, between: 1.5 };
/** The most you can zoom in. */
const CLOSEST = 3.5;
/** The bookcase: a post's width, and a shelf's thickness (cm). */
const POST = 1.4;
const RING = 1.6;
/** The gold name plates: how high (cm), and their lettering on a picture 72 high. */
const PLATE = 1.5;
const PLATE_FONT = '600 44px Georgia, serif';
const REST_TURN = -Math.PI / 2;

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const part = (t: number, from: number, to: number) => ease(clamp((t - from) / (to - from), 0, 1));

type Rect = [u0: number, v0: number, u1: number, v1: number];

/**
 * A book standing up: spine towards you (z = 0) with rounded edges, its foot at y = 0.
 * Faces, in order: spine, left side, right side, page edges.
 */
function bookGeometry(t: number, h: number, d: number, uv: { spine: Rect; left: Rect; right: Rect; pages: Rect }, groups: boolean, flat = false): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const tex: number[] = [];
  const idx: number[][] = [[], [], [], []];
  const quad = (face: number, p: number[][], n: number[][], r: Rect, at: number[][]) => {
    const i = pos.length / 3;
    p.forEach((v, k) => {
      pos.push(...v);
      nor.push(...n[k]);
      tex.push(r[0] + (r[2] - r[0]) * at[k][0], r[1] + (r[3] - r[1]) * at[k][1]);
    });
    // Which way round is outwards?
    const a = new THREE.Vector3(...(p[0] as [number, number, number]));
    const ab = new THREE.Vector3(...(p[1] as [number, number, number])).sub(a);
    const ac = new THREE.Vector3(...(p[2] as [number, number, number])).sub(a);
    const out = ab.cross(ac).dot(new THREE.Vector3(...(n[0] as [number, number, number]))) > 0;
    idx[face].push(...(out ? [i, i + 1, i + 2, i, i + 2, i + 3] : [i, i + 2, i + 1, i, i + 3, i + 2]));
  };
  const r = flat ? 0.04 : Math.min(0.28, t * 0.24);
  const x = t / 2;
  // Outline of the spine seen from above: left edge, round corner, flat, round corner, right edge.
  const edge: { x: number; z: number; nx: number; nz: number }[] = [];
  const STEPS = 3;
  for (let i = 0; i <= STEPS; i++) {
    const a = (i / STEPS) * (Math.PI / 2);
    edge.push({ x: -x + r - r * Math.cos(a), z: -r + r * Math.sin(a), nx: -Math.cos(a), nz: Math.sin(a) });
  }
  for (let i = STEPS; i >= 0; i--) edge.push({ x: -edge[i].x, z: edge[i].z, nx: -edge[i].nx, nz: edge[i].nz });
  for (let i = 0; i < edge.length - 1; i++) {
    const a = edge[i];
    const b = edge[i + 1];
    const ua = (a.x + x) / t;
    const ub = (b.x + x) / t;
    const na = [a.nx, 0, a.nz];
    const nb = [b.nx, 0, b.nz];
    quad(0, [[a.x, 0, a.z], [b.x, 0, b.z], [b.x, h, b.z], [a.x, h, a.z]], [na, nb, nb, na], uv.spine, [[ua, 0], [ub, 0], [ub, 1], [ua, 1]]);
    for (const y of [0, h]) {
      const n = [0, y ? 1 : -1, 0];
      quad(3, [[a.x, y, a.z], [b.x, y, b.z], [b.x, y, -r], [a.x, y, -r]], [n, n, n, n], uv.pages, [[ua, 0], [ub, 0], [ub, 0.02], [ua, 0.02]]);
    }
  }
  const L = [-1, 0, 0];
  const R = [1, 0, 0];
  const B = [0, 0, -1];
  quad(1, [[-x, 0, -d], [-x, 0, -r], [-x, h, -r], [-x, h, -d]], [L, L, L, L], uv.left, [[0, 0], [1, 0], [1, 1], [0, 1]]);
  quad(2, [[x, 0, -r], [x, 0, -d], [x, h, -d], [x, h, -r]], [R, R, R, R], uv.right, [[0, 0], [1, 0], [1, 1], [0, 1]]);
  quad(3, [[-x, 0, -d], [x, 0, -d], [x, h, -d], [-x, h, -d]], [B, B, B, B], uv.pages, [[0, 0], [1, 0], [1, 1], [0, 1]]);
  for (const y of [0, h]) {
    const n = [0, y ? 1 : -1, 0];
    quad(3, [[-x, y, -r], [x, y, -r], [x, y, -d], [-x, y, -d]], [n, n, n, n], uv.pages, [[0, 0], [1, 0], [1, 1], [0, 1]]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(tex, 2));
  g.setIndex(idx.flat());
  if (groups) {
    let from = 0;
    idx.forEach((list, i) => {
      g.addGroup(from, list.length, i);
      from += list.length;
    });
  }
  return g;
}

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return [c, c.getContext('2d')!];
}

/** A record's sleeve or a CD on its ledge: foot at y = 0, its front towards you; the other sides in its edge colour. */
function sleeveGeometry(w: number, h: number, t: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, t).translate(0, h / 2, -t / 2);
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  // Four corners per side; the fifth side is the front.
  for (let i = 0; i < uv.count; i++) if (Math.floor(i / 4) !== 4) uv.setXY(i, Math.floor(i / 4) === 2 ? uv.getX(i) : 0.01, 0.985);
  return g;
}

/** The bookcase is round: how many bays go around, and its radius at the shelves' edge. */
interface Ring {
  bays: number;
  radius: number;
}
/** The cover on a book's side, where no neighbour hides it. */
interface Side {
  item: number;
  right: boolean;
  mesh?: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  map?: THREE.CanvasTexture;
}
interface Sleeve {
  mesh?: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  map: THREE.CanvasTexture;
  /** A sharper picture, while you're zoomed in on it. */
  big?: THREE.CanvasTexture;
}

/** A book that is out of the shelf, or on its way. */
interface Mover {
  index: number;
  group: THREE.Group;
  mats: THREE.MeshStandardMaterial[];
  /** The record sliding out of its sleeve. */
  disc?: THREE.Object3D;
  /** 0 on the shelf … 1 in front of you. */
  t: number;
  to: 0 | 1;
  yaw: number;
  yawTo: number;
  pitch: number;
  /** Paint the back again (its summary came in). */
  /** Paint it again: the back for a summary or songs found late, everything for a late cover. */
  repaint: (img: ImageBitmap | null, all?: boolean) => void;
  free: () => void;
}

export class Bookcase {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 1, 1, 2000);
  private shade: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private light = new THREE.DirectionalLight('#fff1dc', 2.5);
  private furniture = new THREE.Group();
  private looks: Look[] = [];
  private blobs: (Blob | null)[] = [];
  private painting = false;
  private late = new Set<number>();
  private cells: { atlas: number; x: number; y: number; w: number; h: number }[] = [];
  /** The spines' sheets. ctx: only while something is painted on it; blob: how it's stored otherwise. */
  private atlases: { ctx?: CanvasRenderingContext2D; blob?: Blob; texture: THREE.Texture; mesh?: THREE.BatchedMesh }[] = [];
  private ids: number[] = [];
  private sleeves = new Map<number, Sleeve>();
  private sides = new Map<string, Side>();
  /** The item that should be open (its cover may still be on the way). */
  private wish = -1;
  private songs = new Map<number, string[]>();
  private places: Place[] = [];
  private rows: ShelfRow[] = [];
  private walls!: Walls;
  /** The bookcase (none when there are only records); it stands in the drum, which turns. */
  private ring?: Ring;
  private drum = new THREE.Group();
  /** Where the bookcase starts, below the records. */
  private caseTop = 0;
  private angle = 0;
  private angleTo = 0;
  private whirl = 0;
  private floors: number[] = [];
  private total = 0;
  private inner = 0;
  /** What you see: its width and height at the shelves' front, and how far away you are. */
  private view = { w: 1, h: 1, d: 100 };
  /** The same when not zoomed: as wide as the bookcase. */
  private whole = { w: 1, h: 1, d: 100 };
  private zoom = 1;
  private zoomTo = 1;
  /** The point that stays put while zooming: on screen (0..1), and on the shelves. */
  private hold = { sx: 0.5, sy: 0.5, x: 0, y: 0 };
  /** How far you've moved sideways, when zoomed in. */
  private side = 0;
  private lift: number[] = [];
  private liftTo = -1;
  private scroll = 0;
  private scrollTo = 0;
  private fling = 0;
  private sway = { x: 0, y: 0, tx: 0, ty: 0 };
  private movers: Mover[] = [];
  private frame = 0;
  private last = 0;
  private ray = new THREE.Raycaster();
  private gone = new AbortController();
  private readonly textures: { wood: THREE.CanvasTexture; dark: THREE.CanvasTexture };
  private ready = false;

  constructor(
    private el: HTMLCanvasElement,
    private items: ShelfBook[],
    /** lite: a phone's quality, lighter on its memory and battery. scope: whose books (for what's kept on the device). */
    private opts: { dark: boolean; still: boolean; lite: boolean; scope: string },
    private on: ShelfEvents,
  ) {
    // It's light enough for the frugal graphics chip; a phone is asked to save power.
    this.renderer = new THREE.WebGLRenderer({ canvas: el, antialias: true, powerPreference: opts.lite ? 'low-power' : 'default' });
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.shadowMap.enabled = true;
    // (Not PCFSoft: three.js swaps that for this one on the first frame, and builds every shader twice.)
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // Checking each shader makes the page wait for the graphics chip.
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV;
    this.renderer.shadowMap.autoUpdate = false;
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.32;
    pmrem.dispose();
    this.scene.background = new THREE.Color(opts.dark ? '#191613' : '#d9cfc0');
    this.scene.add(new THREE.HemisphereLight('#fff6e8', '#6b4a30', opts.dark ? 0.75 : 1), this.light, this.light.target, this.furniture);
    this.light.castShadow = true;
    this.light.shadow.radius = 5;
    this.light.shadow.bias = -0.0006;
    this.light.shadow.normalBias = 0.06;

    this.shade = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: '#0b0908', transparent: true, opacity: 0, depthWrite: false, depthTest: false, toneMapped: false }));
    this.shade.renderOrder = 1;
    this.shade.visible = false;
    this.scene.add(this.shade);

    const wood = (base: [number, number, number], seed: number) => {
      const [c, ctx] = canvas(1024, 512);
      paintWood(ctx, 1024, 512, base, seed);
      const tx = new THREE.CanvasTexture(c);
      tx.colorSpace = THREE.SRGBColorSpace;
      tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
      tx.anisotropy = 8;
      return tx;
    };
    this.textures = { wood: wood([150, 98, 58], 1), dark: wood([98, 62, 37], 2) };
    el.addEventListener('webglcontextlost', this.lost);
    el.addEventListener('webglcontextrestored', on.onrestored);
    this.shaders = this.prepare();
    this.start();
  }

  private lost = (e: Event) => e.preventDefault();

  /**
   * Every shader the bookcase needs, asked for before anything else: the graphics chip makes them
   * while the covers are being read. Stand-ins ask for them, including the shadows' own (which
   * three.js would only make on the first frame); resolves to a function that lets the stand-ins go.
   */
  private shaders: Promise<() => void>;
  private async prepare(): Promise<() => void> {
    const map = this.textures.wood;
    const box = new THREE.BoxGeometry(1, 1, 1);
    const things: THREE.Mesh[] = [];
    const add = (material: THREE.Material) => {
      const batch = new THREE.BatchedMesh(1, 24, 36, material);
      batch.addInstance(batch.addGeometry(box));
      things.push(new THREE.Mesh(box, material), batch);
    };
    const set = (materials: THREE.Material[]) => {
      const scene = new THREE.Scene();
      const from = things.length;
      materials.forEach(add);
      scene.add(...things.slice(from));
      return scene;
    };
    const seen = set([
      new THREE.MeshStandardMaterial({ map }),
      new THREE.MeshStandardMaterial({ map, transparent: true }),
      new THREE.MeshStandardMaterial(),
      this.shade.material.clone(),
    ]);
    const shadows = set([new THREE.MeshDepthMaterial({ map, side: THREE.BackSide }), new THREE.MeshDepthMaterial({ side: THREE.BackSide })]);
    const target = new THREE.WebGLRenderTarget(1, 1);
    const { renderer, scene, camera } = this;
    try {
      const first = renderer.compileAsync(seen, camera, scene);
      // Shadows are drawn into a picture of their own, which makes for a different shader.
      renderer.setRenderTarget(target);
      const second = renderer.compileAsync(shadows, camera, scene);
      renderer.setRenderTarget(null);
      await Promise.all([first, second]);
    } catch {
      /* they're made on the first frame then */
    }
    return () => {
      target.dispose();
      box.dispose();
      for (const t of things) {
        (t.material as THREE.Material).dispose();
        if (t instanceof THREE.BatchedMesh) t.dispose();
      }
    };
  }

  /** Covers first (a few seconds at most), then everything appears at once. */
  private async start() {
    const { signal } = this.gone;
    // Spines painted on an earlier visit, if nothing about them has changed since.
    const key = sheetsKey(this.items, `${this.opts.lite ? 'lite' : 'full'}-${ATLAS}`);
    const kept = await loadSheets(this.opts.scope, key);
    if (signal.aborted) return void kept?.sheets.forEach((s) => s.image.close());
    if (kept) kept.sizes.forEach(([w, h], i) => Object.assign(this.items[i], { width: w, height: h }));
    // The ones on the wall first: with kept spines, only they still wait for covers.
    const hung = this.items.flatMap((s, i) => (hangs(s) ? [i] : []));
    const queue = [...hung, ...this.items.flatMap((s, i) => (hangs(s) ? [] : [i]))];
    let left = hung.length;
    let hungDone = () => {};
    const hungIn = left ? new Promise<void>((r) => (hungDone = r)) : Promise.resolve();
    this.blobs = this.items.map(() => null);
    const load = async () => {
      for (let i = queue.shift(); i !== undefined && !signal.aborted; i = queue.shift()) {
        const art = await loadArt(this.items[i].book, signal, this.opts.scope);
        if (hangs(this.items[i]) && --left === 0) hungDone();
        if (signal.aborted) return;
        this.asked.add(i);
        if (art) this.blobs[i] = art.blob;
        for (const side of this.sidesOf(i)) this.paintSide(side);
        if (!art) continue;
        // Its size only while nothing has been laid out; after that a slow cover is painted in.
        if (!this.painting) {
          if (!kept) this.shape(this.items[i], art.aspect);
        } else if (!kept || !kept.covered[i] || hangs(this.items[i])) this.paintLater(i);
      }
    };
    // Kept covers come at once; on a first visit the rest are painted in as they arrive.
    const all = Promise.all(Array.from({ length: 8 }, load));
    all.then(() => {
      if (signal.aborted) return;
      forgetArt(this.opts.scope, this.items.map((s) => s.book));
      this.keep(key, !kept);
    });
    await Promise.race([kept ? hungIn : all, new Promise((r) => setTimeout(r, 2500))]);
    if (signal.aborted) return;
    this.painting = true;
    await (kept ? this.paintKept(kept) : this.paintAll());
    if (signal.aborted) return;
    this.ready = true;
    // Shaders are made and pictures sent to the graphics chip before it shows, so the first frame doesn't stall.
    this.warming = true;
    this.resize();
    const [done] = await Promise.all([this.shaders, this.paintSides()]);
    if (signal.aborted) return done();
    try {
      await this.renderer.compileAsync(this.scene, this.camera);
      for (const a of this.atlases) this.renderer.initTexture(a.texture);
    } catch {
      /* it's made on the first frame then */
    }
    if (signal.aborted) return;
    // The first frame (the shadows' shaders, the rest of the pictures) while it's still hidden.
    this.last = performance.now();
    const busy = this.step(this.last);
    done();
    this.warming = false;
    if (busy) this.wake();
    this.on.onready();
    // Covers that came while their place was being painted.
    this.drain();
  }

  /** The spines as they were painted, from an earlier visit. */
  private async paintKept(kept: Kept) {
    this.cells = kept.cells as typeof this.cells;
    kept.looks.forEach((l, i) => l && (this.looks[i] = l));
    // Straight to the graphics chip: a canvas in between would take most of the opening time, and stay in memory.
    for (const { image, blob } of kept.sheets) {
      const texture = new THREE.Texture(image);
      texture.flipY = false;
      texture.needsUpdate = true;
      texture.onUpdate = () => {
        texture.onUpdate = null;
        image.close();
      };
      this.atlases.push({ blob, texture: this.crisp(texture) });
    }
    // Painted without a cover then, and one has come since.
    this.items.forEach((s, i) => !hangs(s) && !kept.covered[i] && this.blobs[i] && this.late.add(i));
    await Promise.all(this.items.map((s, i) => (hangs(s) ? this.paintSleeve(i) : undefined)));
  }

  /** Once every cover is in and painted, the spines are kept for next time (when something changed). */
  private changed = false;
  private async keep(key: string, fresh: boolean) {
    const { signal } = this.gone;
    while (!signal.aborted && (!this.ready || this.draining || this.late.size)) await new Promise((r) => setTimeout(r, 300));
    if (signal.aborted || !(fresh || this.changed)) return;
    const covered = this.items.map((_, i) => !!this.blobs[i]);
    const sizes = this.items.map((s): [number, number] => [s.width, s.height]);
    const papers = await Promise.all(this.atlases.map((_, n) => this.paper(n)));
    const stored = await keepSheets(this.opts.scope, key, { cells: this.cells, looks: this.looks, sizes, covered }, papers.map((c) => c.canvas));
    if (signal.aborted || this.late.size || this.draining || this.flushing || !stored.length) return;
    // The canvases did their work: 16 MB each that a phone can use.
    stored.forEach((blob, n) => {
      const a = this.atlases[n];
      a.blob = blob;
      a.ctx = undefined;
      a.texture.image = null;
    });
  }

  /** Late covers are painted in one per frame, so scrolling never waits for them. */
  private paintLater(i: number) {
    this.late.add(i);
    if (this.ready) this.drain();
  }
  private draining = false;
  private async drain() {
    if (this.draining) return;
    this.draining = true;
    try {
      for (let i = this.late.values().next().value; i !== undefined && !this.gone.signal.aborted; i = this.late.values().next().value) {
        this.late.delete(i);
        await this.repaint(i);
        await new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
      }
    } finally {
      this.draining = false;
    }
  }

  /** A sheet of spines is sent to the graphics chip again at most a few times a second. */
  private dirty = new Set<number>();
  private flushing = 0;
  private upload(atlas: number) {
    this.dirty.add(atlas);
    this.flushing ||= window.setTimeout(() => {
      this.flushing = 0;
      for (const n of this.dirty) this.atlases[n].texture.needsUpdate = true;
      this.dirty.clear();
      this.wake();
    }, 300);
  }

  /** The cover's shape says how wide the thing is. */
  private shape(s: ShelfBook, aspect: number) {
    if (s.medium === 'book') s.width = s.height * clamp(aspect, 0.58, 0.86);
    else if (s.medium === 'box') s.width = s.height * clamp(aspect, 0.5, 1.2);
    else if (s.medium === 'cd' && (aspect < 0.94 || aspect > 1.06)) {
      // Not the usual square: a limited edition's own box.
      if (aspect < 1) s.height = 14.5;
      s.width = s.height * clamp(aspect, 0.6, 1.5);
    }
  }

  // ---------- Pictures ----------

  /** The cover, decoded no bigger than needed: width 0 for its full size. */
  private async picture(i: number, width = 0): Promise<ImageBitmap | null> {
    const blob = this.blobs[i];
    if (!blob) return null;
    return createImageBitmap(blob, width ? { resizeWidth: width, resizeQuality: 'medium' } : {}).catch(() => null);
  }

  private many?: boolean;
  /** How wide a cover has to be for what's on the shelf: a piece of it on a spine, or all of it on the wall. */
  private shelfWidth(i: number): number {
    const s = this.items[i];
    // On the wall the whole cover shows; a very big collection gets softer ones, for the memory.
    if (hangs(s)) {
      this.many ??= this.items.filter(hangs).length > 150;
      return (s.medium === 'record' ? (this.opts.lite ? 288 : 512) : this.opts.lite ? 208 : 320) / (this.many ? 2 : 1);
    }
    // Boxes only take their colours from it.
    return s.medium === 'book' ? (this.opts.lite ? 240 : 320) : 64;
  }

  private crisp<T extends THREE.Texture>(texture: T): T {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    return texture;
  }
  /** A picture that is never painted again: once the graphics chip has it, its canvas can go. */
  private printed(c: HTMLCanvasElement): THREE.CanvasTexture {
    const texture = this.crisp(new THREE.CanvasTexture(c));
    texture.onUpdate = () => {
      texture.onUpdate = null;
      c.width = c.height = 1;
    };
    return texture;
  }
  /** A sheet to paint on: a stored one is put back on a canvas first. */
  private async paper(n: number): Promise<CanvasRenderingContext2D> {
    const a = this.atlases[n];
    if (a.ctx) return a.ctx;
    const [c, ctx] = canvas(ATLAS, ATLAS);
    const image = await createImageBitmap(a.blob!);
    if (a.ctx) return a.ctx;
    ctx.drawImage(image, 0, 0);
    image.close();
    a.texture.image = c;
    a.texture.flipY = true;
    return (a.ctx = ctx);
  }

  private newAtlas() {
    const [c, ctx] = canvas(ATLAS, ATLAS);
    // One corner holds the page edges every book shares.
    paintPages(ctx, 0, 0, 64, 64);
    this.atlases.push({ ctx, texture: this.crisp(new THREE.CanvasTexture(c)) });
  }

  private async paintAll() {
    this.newAtlas();
    let x = 72;
    let y = 0;
    let line = 0;
    // A very big library gets slightly softer spines, so a phone isn't asked to hold dozens of sheets.
    const base = this.opts.lite ? PX.lite : PX.full;
    const area = this.items.reduce((a, s) => (hangs(s) ? a : a + (s.thickness * base + 8) * (s.height * base + 8)), 0);
    const sheets = area / (ATLAS * ATLAS * 0.7);
    const most = this.opts.lite ? 4 : 8;
    const px = sheets > most ? Math.max(base * 0.6, base * Math.sqrt(most / sheets)) : base;
    // The next few covers are decoded while this one is painted.
    const ahead = new Map<number, Promise<ImageBitmap | null>>();
    const next = (i: number) => {
      for (let k = i; k < Math.min(this.items.length, i + 8); k++) if (!ahead.has(k)) ahead.set(k, this.picture(k, this.shelfWidth(k)));
      const img = ahead.get(i)!;
      ahead.delete(i);
      return img;
    };
    const leftover = () => ahead.forEach((p) => p.then((img) => img?.close()));
    for (let i = 0; i < this.items.length; i++) {
      const s = this.items[i];
      const img = await next(i);
      if (this.gone.signal.aborted) return void (img?.close(), leftover());
      if (hangs(s)) {
        await this.paintSleeve(i, img);
        if (this.gone.signal.aborted) return;
        continue;
      }
      const w = Math.ceil(s.thickness * px);
      const h = Math.ceil(s.height * px);
      if (x + w + 8 > ATLAS) {
        x = 0;
        y += line + 8;
        line = 0;
      }
      if (y + h + 8 > ATLAS) {
        this.newAtlas();
        x = 72;
        y = line = 0;
      }
      this.cells[i] = { atlas: this.atlases.length - 1, x: x + 4, y: y + 4, w, h };
      x += w + 8;
      line = Math.max(line, h);
      await this.paintCell(i, img);
      if (this.gone.signal.aborted) return void leftover();
    }
  }

  private async paintCell(i: number, decoded?: ImageBitmap | null) {
    const s = this.items[i];
    const { atlas, x, y, w, h } = this.cells[i];
    this.looks[i] ??= lookOf(s, null);
    const img = decoded !== undefined ? decoded : await this.picture(i, this.shelfWidth(i));
    this.looks[i] = lookOf(s, img);
    const ctx = await this.paper(atlas);
    // A border in the spine's colour, so neighbours don't shine through from a distance.
    ctx.fillStyle = `rgb(${this.looks[i].back.map(Math.round).join(' ')})`;
    ctx.fillRect(x - 4, y - 4, w + 8, h + 8);
    paintSpine(ctx, s, this.looks[i], img, x, y, w, h);
    img?.close();
  }

  private sleeveTexture(i: number, img: ImageBitmap | null, size: number) {
    const s = this.items[i];
    const [c, ctx] = canvas(size, (size * s.height) / s.width);
    paintCover(ctx, s, this.looks[i], img, c.width, c.height);
    return this.printed(c);
  }

  private async paintSleeve(i: number, decoded?: ImageBitmap | null) {
    this.looks[i] ??= lookOf(this.items[i], null);
    const img = decoded !== undefined ? decoded : await this.picture(i, this.shelfWidth(i));
    this.looks[i] = lookOf(this.items[i], img);
    const old = this.sleeves.get(i);
    old?.map.dispose();
    old?.big?.dispose();
    const map = this.sleeveTexture(i, img, this.shelfWidth(i));
    img?.close();
    this.sleeves.set(i, { mesh: old?.mesh, map });
    if (old?.mesh) old.mesh.material.map = map;
  }

  /** Zoomed in, the records and CDs on screen get a sharper picture; the others give theirs back. */
  private sharpen() {
    const near = this.zoom > 1.3;
    for (const [i, sleeve] of this.sleeves) {
      const [x, y] = near ? this.screen(i, 0.5) : [-1, -1];
      const seen = near && x > -0.2 * this.el.clientWidth && x < 1.2 * this.el.clientWidth && y > -0.2 * this.el.clientHeight && y < 1.2 * this.el.clientHeight;
      if (!seen && sleeve.big) {
        sleeve.mesh!.material.map = sleeve.map;
        sleeve.big.dispose();
        sleeve.big = undefined;
      }
      if (!seen || sleeve.big || this.sharpening.has(i)) continue;
      this.sharpening.add(i);
      const size = (this.opts.lite ? 768 : 1200) / (this.items[i].medium === 'cd' ? 1.5 : 1);
      this.picture(i, size).then((img) => {
        this.sharpening.delete(i);
        if (img && !this.gone.signal.aborted && this.sleeves.get(i) === sleeve && sleeve.mesh) {
          sleeve.big = this.sleeveTexture(i, img, size);
          sleeve.mesh.material.map = sleeve.big;
          this.wake();
        }
        img?.close();
      });
    }
  }
  private sharpening = new Set<number>();

  /** A cover that came in late. */
  private async repaint(i: number) {
    if (hangs(this.items[i])) {
      await this.paintSleeve(i);
      await this.newBack(i, true);
      return;
    }
    await this.paintCell(i);
    if (this.gone.signal.aborted) return;
    this.changed = true;
    this.upload(this.cells[i].atlas);
    await this.newBack(i, true);
  }

  // ---------- Furniture ----------

  /** Boards are gathered and drawn together: one piece for the case, one for its back. */
  private boards = new Map<THREE.Texture, THREE.BufferGeometry[]>();
  private board(w: number, h: number, d: number, map: THREE.Texture, at: [number, number, number], turn: number) {
    const g = new THREE.BoxGeometry(w, h, d);
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    const shift = seeded(at.join(), 7);
    const sizes: [number, number][] = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let i = 0; i < uv.count; i++) {
      const [sx, sy] = sizes[Math.floor(i / 4)];
      const a = uv.getX(i) * sx;
      const b = uv.getY(i) * sy;
      // The grain follows the length of the board.
      uv.setXY(i, b / 70 + shift, a / 35 + shift * 3);
    }
    g.translate(...at).rotateY(turn);
    this.boards.set(map, [...(this.boards.get(map) ?? []), g]);
  }
  /** A round shelf. */
  private disc(radius: number, h: number, y: number, map: THREE.Texture) {
    const g = new THREE.CylinderGeometry(radius, radius, h, 128).translate(0, y, 0);
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    const at = g.getAttribute('position');
    const n = g.getAttribute('normal');
    for (let i = 0; i < uv.count; i++) {
      if (Math.abs(n.getY(i)) > 0.5) uv.setXY(i, at.getX(i) / 70 + y, at.getZ(i) / 35);
      else uv.setXY(i, (uv.getX(i) * 2 * Math.PI * radius) / 70 + y, (uv.getY(i) * h) / 35);
    }
    this.boards.set(map, [...(this.boards.get(map) ?? []), g]);
  }
  private nailBoards() {
    for (const [map, parts] of this.boards) {
      const mesh = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshStandardMaterial({ map, roughness: 0.62 }));
      for (const g of parts) g.dispose();
      mesh.castShadow = mesh.receiveShadow = true;
      this.drum.add(mesh);
    }
    this.boards.clear();
  }

  /** Name plates on the shelves' edges, gathered and drawn together: `at` is the angle of the left end. Returns the width. */
  private plates: { text: string; at: number; y: number; w: number }[] = [];
  private plate(text: string, at: number, y: number): number {
    const w = (this.plateWidth(text) / 72) * PLATE;
    this.plates.push({ text, at, y, w });
    return w;
  }
  private ink?: CanvasRenderingContext2D;
  private plateWidth(text: string): number {
    this.ink ??= canvas(1, 1)[1];
    this.ink.font = PLATE_FONT;
    // A single letter gets a small plate.
    return Math.ceil(this.ink.measureText(text).width + ([...text].length > 1 ? 70 : 34));
  }
  private nailPlates(radius: number) {
    if (!this.plates.length) return;
    // One picture with every different plate on it.
    const spots = new Map<string, { x: number; y: number; w: number }>();
    let [x, y] = [0, 0];
    for (const { text } of this.plates) {
      if (spots.has(text)) continue;
      const w = Math.min(1024, this.plateWidth(text));
      if (x + w > 1024) [x, y] = [0, y + 80];
      spots.set(text, { x, y, w });
      x += w + 8;
    }
    const [c, ctx] = canvas(1024, y + 80);
    const g = ctx.createLinearGradient(0, 0, 0, 72);
    g.addColorStop(0, '#e2c788');
    g.addColorStop(0.5, '#c9a660');
    g.addColorStop(1, '#a98544');
    ctx.font = PLATE_FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const [text, at] of spots) {
      ctx.setTransform(1, 0, 0, 1, at.x, at.y);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.roundRect(1, 1, at.w - 2, 70, 12);
      ctx.fill();
      ctx.fillStyle = '#33230c';
      ctx.fillText(text, at.w / 2, 38);
    }
    const parts = this.plates.map(({ text, at, y: up, w }) => {
      const p = new THREE.PlaneGeometry(w, PLATE);
      const s = spots.get(text)!;
      const uv = p.getAttribute('uv') as THREE.BufferAttribute;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, (s.x + uv.getX(k) * s.w) / c.width, 1 - (s.y + (1 - uv.getY(k)) * 72) / c.height);
      return p.translate(0, up, radius + 0.14).rotateY(at + w / 2 / radius);
    });
    this.drum.add(new THREE.Mesh(mergeGeometries(parts), new THREE.MeshStandardMaterial({ map: this.printed(c), transparent: true, roughness: 0.4, metalness: 0.15 })));
    for (const p of parts) p.dispose();
    this.plates = [];
  }

  /**
   * The smallest bookcase no higher than the screen: with more books it gets wider, not higher.
   */
  private ringFor(rows: ShelfRow[], high: number): Ring {
    let bays = 5;
    while (bays < rows.length && this.ringHeight(rows, bays) > high) bays++;
    return { bays, radius: (bays * (BAY + POST)) / (2 * Math.PI) - FRONT };
  }
  private tiers(rows: ShelfRow[], bays: number): number[] {
    return Array.from({ length: Math.ceil(rows.length / bays) }, (_, k) => Math.max(...rows.slice(k * bays, (k + 1) * bays).map((r) => r.height)) + 3.5);
  }
  private ringHeight(rows: ShelfRow[], bays: number): number {
    return this.tiers(rows, bays).reduce((a, h) => a + h + RING, RING + 3);
  }
  /** How deep a book may be: around a small ring there's less room inside. */
  private deep(): number {
    return Math.min(DEPTH + FRONT - 1, this.ring!.radius - 6);
  }

  /** The bookcase, its top `from` cm down. Returns where its foot is. */
  private buildCase(from: number, { bays, radius }: Ring): number {
    const { wood, dark } = this.textures;
    const tiers = this.tiers(this.rows, bays);
    let y = -from;
    this.disc(radius + 0.6, RING, y - RING / 2, wood);
    y -= RING;
    const turn = (2 * Math.PI) / bays;
    const back = this.deep() + 1.6;
    tiers.forEach((h, k) => {
      y -= h;
      for (let b = 0; b < bays; b++) {
        const row = this.rows[k * bays + b];
        this.board(POST, h, back, wood, [0, y + h / 2, radius - 0.3 - back / 2], (b - 0.5) * turn);
        if (!row) continue;
        this.floors.push(y);
        // Under the first book of each letter, or just after the plate before it when that's in the way.
        const along = (x: number) => (b + (x - BAY / 2) / (BAY + POST)) * turn;
        const edge = along(BAY);
        let free = along(0.6);
        const nail = (text: string, x: number) => {
          const at = Math.max(free, along(x));
          if (at + ((this.plateWidth(text) / 72) * PLATE) / radius > edge) return;
          free = at + (this.plate(text, at, y - RING / 2) + 0.25) / radius;
        };
        if (row.label) nail(row.label, 0.6);
        for (const { text, x } of row.letters) nail(text, x);
      }
      this.disc(radius, RING, y - RING / 2, wood);
      y -= RING;
    });
    const core = new THREE.CylinderGeometry(radius - back, radius - back, -y - from, 64, 1, true).translate(0, (y - from) / 2, 0);
    this.boards.set(dark, [core]);
    this.disc(radius - 2.5, 3, y - 1.5, wood);
    this.nailPlates(radius);
    return -y + 3;
  }

  /** The records and CDs, each on a black metal ledge. */
  private hang() {
    if (!this.items.some(hangs)) return;
    const metal: THREE.BufferGeometry[] = [];
    this.items.forEach((s, i) => {
      if (!hangs(s)) return;
      const wide = this.walls[s.medium].size * 0.9;
      const { x } = this.places[i];
      const y = this.floorOf(i);
      const { depth, lip, back, metal: thick } = LEDGE[s.medium];
      metal.push(
        new THREE.BoxGeometry(wide, thick, depth).translate(x, y - thick / 2, WALL.z + depth / 2),
        new THREE.BoxGeometry(wide, lip, thick).translate(x, y - thick + lip / 2, WALL.z + depth),
        new THREE.BoxGeometry(wide, back, thick).translate(x, y - thick + back / 2, WALL.z + thick / 2),
      );
      const sleeve = this.sleeves.get(i)!;
      const mesh = new THREE.Mesh(sleeveGeometry(s.width, s.height, s.thickness), new THREE.MeshStandardMaterial({ map: sleeve.big ?? sleeve.map, roughness: 0.85 }));
      mesh.userData.item = i;
      sleeve.mesh = mesh;
      this.furniture.add(mesh);
      this.pose(i);
    });
    const ledges = new THREE.Mesh(mergeGeometries(metal), new THREE.MeshStandardMaterial({ color: this.opts.dark ? '#2b2b2e' : '#1b1b1d', roughness: 0.5, metalness: 0.25 }));
    for (const g of metal) g.dispose();
    this.furniture.add(ledges);
  }

  /**
   * Around the ring books get narrower towards the middle, like slices of a cake: straight ones
   * would cut into each other at the back. A leaning one is leaned here, so that narrows along.
   */
  private bend(g: THREE.BufferGeometry, i: number) {
    const { lean } = this.places[i];
    if (lean) g.rotateZ(lean);
    const radius = this.ring!.radius + FRONT;
    const at = g.getAttribute('position') as THREE.BufferAttribute;
    for (let k = 0; k < at.count; k++) at.setX(k, at.getX(k) * (1 + at.getZ(k) / radius));
  }

  private sidesOf(i: number): Side[] {
    return [this.sides.get(`${i}l`), this.sides.get(`${i}r`)].filter((s) => !!s);
  }
  /** The first and last of every row show a side: that gets the cover (or the back) itself. */
  private placeSides() {
    const seen = new Set<string>();
    this.items.forEach((s, i) => {
      if (hangs(s)) return;
      const { shelf } = this.places[i];
      const alone = (k: number) => !this.items[k] || hangs(this.items[k]) || this.places[k].shelf !== shelf;
      if (alone(i - 1)) seen.add(`${i}l`);
      if (alone(i + 1)) seen.add(`${i}r`);
    });
    for (const [key, side] of this.sides) {
      side.mesh = undefined;
      if (seen.has(key)) continue;
      side.map?.dispose();
      this.sides.delete(key);
    }
    for (const key of seen) {
      const side: Side = this.sides.get(key) ?? { item: parseInt(key), right: key.endsWith('r') };
      this.sides.set(key, side);
      const s = this.items[side.item];
      const x = (s.thickness / 2 + 0.015) * (side.right ? 1 : -1);
      const [near, far] = [-0.1, -Math.min(s.width, this.deep())];
      // The spine's edge is on the left of a right side, and on the right of a left one.
      const [a, b] = side.right ? [near, far] : [far, near];
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([x, 0, a, x, 0, b, x, s.height, b, x, s.height, a], 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 2, 3].flatMap(() => [Math.sign(x), 0, 0]), 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
      g.setIndex([0, 1, 2, 0, 2, 3]);
      this.bend(g, side.item);
      side.mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: side.map ?? null, roughness: 0.5 }));
      side.mesh.receiveShadow = true;
      side.mesh.matrixAutoUpdate = false;
      side.mesh.visible = !!side.map;
      this.drum.add(side.mesh);
      this.pose(side.item);
    }
    if (!this.warming) this.paintSides();
  }
  /** Items whose cover has been looked for: before that, their side waits for it. */
  private asked = new Set<number>();
  /** Paint the sides that have no picture yet. */
  private async paintSides() {
    await Promise.all([...this.sides.values()].filter((side) => !side.map && this.asked.has(side.item)).map((side) => this.paintSide(side)));
  }
  private async paintSide(side: Side) {
    const { item: i } = side;
    const s = this.items[i];
    const many = this.sides.size > 60;
    const h = this.opts.lite ? (many ? 256 : 320) : many ? 384 : 640;
    const w = Math.round((h * s.width) / s.height);
    const img = await this.picture(i, w);
    if (this.gone.signal.aborted || ![...this.sides.values()].includes(side)) return img?.close();
    const [c, ctx] = canvas(w, h);
    if (side.right === s.rightBound) paintBack(ctx, s, this.looks[i], img, w, h, this.on.labels, this.songs.get(i));
    else paintCover(ctx, s, this.looks[i], img, w, h);
    img?.close();
    side.map?.dispose();
    side.map = this.printed(c);
    if (!side.mesh) return;
    side.mesh.material.map = side.map;
    side.mesh.material.needsUpdate = true;
    side.mesh.visible = !this.movers.some((m) => m.index === i);
    this.wake();
  }

  /** What an item stands on: its shelf, or its ledge. */
  private floorOf(i: number): number {
    const { shelf } = this.places[i];
    const s = this.items[i];
    if (!hangs(s)) return this.floors[shelf];
    const { gap } = LEDGE[s.medium];
    const above = s.medium === 'cd' ? this.wallHeight('record') : 0;
    return -above - (shelf + 1) * (this.walls[s.medium].high + gap) + gap;
  }

  /** How much of the wall a grid takes, with the space below it. */
  private wallHeight(medium: keyof Walls): number {
    const { rows, high } = this.walls[medium];
    return rows ? rows * (high + LEDGE[medium].gap) + (medium === 'record' && this.walls.cd.rows ? WALL.between : 0) : 0;
  }

  private build() {
    for (const m of this.movers) this.drop(m);
    this.movers = [];
    this.wish = -1;
    const { wood, dark } = this.textures;
    const keep = new Set<THREE.Texture>([wood, dark, ...this.atlases.map((a) => a.texture), ...[...this.sleeves.values()].flatMap((s) => [s.map, s.big ?? s.map]), ...[...this.sides.values()].flatMap((s) => (s.map ? [s.map] : []))]);
    this.furniture.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        const m = o.material as THREE.MeshStandardMaterial;
        if (m.map && !keep.has(m.map)) m.map.dispose();
        m.dispose();
      }
    });
    this.furniture.clear();

    ({ places: this.places, rows: this.rows, walls: this.walls } = place(this.items, this.inner));
    this.drum = new THREE.Group();
    this.drum.position.z = this.ring ? -this.ring.radius : 0;
    this.furniture.add(this.drum);
    this.floors = [];
    const hung = this.wallHeight('record') + this.wallHeight('cd');
    this.total = hung;
    this.caseTop = hung ? hung + WALL.above : 0;
    if (this.ring) this.total = this.buildCase(this.caseTop, this.ring);

    // Books: one mesh per shared picture.
    const quads = 7 * 3 + 5;
    this.atlases.forEach((a, n) => {
      a.mesh?.dispose();
      const count = this.cells.filter((c) => c?.atlas === n).length;
      if (!count) return void (a.mesh = undefined);
      const mesh = new THREE.BatchedMesh(count, count * quads * 4, count * quads * 6, new THREE.MeshStandardMaterial({ map: a.texture, roughness: 0.58 }));
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.sortObjects = false;
      mesh.frustumCulled = false;
      a.mesh = mesh;
      this.drum.add(mesh);
    });
    const u = (v: number) => v / ATLAS;
    this.items.forEach((s, i) => {
      this.lift[i] = 0;
      if (hangs(s)) return;
      const c = this.cells[i];
      const a = this.atlases[c.atlas];
      const v0 = 1 - u(c.y + c.h);
      const v1 = 1 - u(c.y);
      const mid = (v0 + v1) / 2;
      const g = bookGeometry(
        s.thickness,
        s.height,
        Math.min(s.width, this.deep()),
        {
          spine: [u(c.x), v0, u(c.x + c.w), v1],
          // One colour from the spine's edge: a whole strip of it would look streaky.
          left: [u(c.x + 1), mid, u(c.x + 2), mid],
          right: [u(c.x + c.w - 2), mid, u(c.x + c.w - 1), mid],
          pages: [u(2), 1 - u(62), u(62), 1 - u(2)],
        },
        false,
        s.medium !== 'book',
      );
      this.bend(g, i);
      this.ids[i] = a.mesh!.addInstance(a.mesh!.addGeometry(g));
      g.dispose();
      this.pose(i);
    });
    this.placeSides();
    this.hang();
    this.nailBoards();

    // Only the bookcase has shadows, so they're no bigger than that.
    const { light } = this;
    const half = this.ring?.radius ?? this.inner / 2;
    const high = Math.max(20, this.total - this.caseTop);
    const middle = -this.caseTop - high / 2;
    const reach = Math.max(half + 6, high / 2 + 6);
    light.target.position.set(0, middle, -DEPTH / 2);
    light.position.set(-reach * 0.5, middle + reach * 1.35, reach * 2);
    const cam = light.shadow.camera;
    cam.left = -half - 14;
    cam.right = half + 14;
    cam.top = high / 2 + 14;
    cam.bottom = -high / 2 - 14;
    cam.near = 1;
    cam.far = reach * 6;
    cam.updateProjectionMatrix();
    const most = Math.min(this.opts.lite ? 2048 : 4096, this.renderer.capabilities.maxTextureSize);
    const fine = this.opts.lite ? 12 : 18;
    light.shadow.mapSize.set(Math.min(most, Math.ceil((half * 2 + 28) * fine)), Math.min(most, Math.ceil((high + 28) * fine)));
    light.shadow.map?.dispose();
    light.shadow.map = null;
    this.renderer.shadowMap.needsUpdate = true;
  }

  /** Where a book stands: the middle of its spine's foot, turned when it leans. Records and CDs face you, smaller than life. */
  private spot(i: number): { x: number; y: number; z: number; lean: number; tilt: number; turn: number; size: number } {
    const p = this.places[i];
    const s = this.items[i];
    const y = this.floorOf(i);
    if (hangs(s)) {
      const wall = this.walls[s.medium];
      const { depth } = LEDGE[s.medium];
      const size = Math.min(wall.size / s.width, wall.high / s.height);
      // Its foot against the lip, its top against the wall.
      return { x: p.x, y, z: WALL.z + depth - 0.3, lean: 0, tilt: -Math.asin((depth - 0.45 - s.thickness * size) / (s.height * size)), turn: REST_TURN, size };
    }
    // Nobody lines them up perfectly.
    const z = FRONT - 0.5 * seeded(s.book.id, 9);
    const { radius } = this.ring!;
    const a = this.around(i) + this.angle;
    return { x: Math.sin(a) * (radius + z), y, z: Math.cos(a) * (radius + z) - radius, lean: p.lean, tilt: 0, turn: a, size: 1 };
  }

  /** Where a book stands around the ring, in radians from its first bay. */
  private around(i: number): number {
    const { bays } = this.ring!;
    const { shelf, x } = this.places[i];
    return (((shelf % bays) + (x + this.items[i].thickness / 2 - BAY / 2) / (BAY + POST)) * 2 * Math.PI) / bays;
  }
  /** Is this height on screen the bookcase (and not the records above it)? */
  private onRing(y: number): boolean {
    return !!this.ring && this.scroll - 3 + (y / this.el.clientHeight) * this.view.h > this.caseTop - 2;
  }

  private m4 = new THREE.Matrix4();
  private pose(i: number) {
    const at = this.spot(i);
    const sleeve = this.sleeves.get(i)?.mesh;
    if (sleeve) {
      // Straight up: forward would be through the ledge's lip.
      sleeve.position.set(at.x, at.y + this.lift[i], at.z);
      sleeve.scale.setScalar(at.size);
      sleeve.rotation.x = at.tilt;
      return;
    }
    // Within the drum, which does the turning.
    const a = this.around(i);
    const r = Math.hypot(at.x, at.z + this.ring!.radius) + this.lift[i];
    this.m4.makeRotationY(a).setPosition(Math.sin(a) * r, at.y, Math.cos(a) * r);
    this.atlases[this.cells[i].atlas].mesh!.setMatrixAt(this.ids[i], this.m4);
    for (const side of this.sidesOf(i)) {
      side.mesh?.matrix.copy(this.m4);
      if (side.mesh) side.mesh.matrixWorldNeedsUpdate = true;
    }
  }

  private show(i: number, visible: boolean) {
    const sleeve = this.sleeves.get(i)?.mesh;
    if (sleeve) sleeve.visible = visible;
    else this.atlases[this.cells[i].atlas].mesh!.setVisibleAt(this.ids[i], visible);
    for (const side of this.sidesOf(i)) if (side.mesh) side.mesh.visible = visible && !!side.map;
    this.renderer.shadowMap.needsUpdate = true;
  }

  // ---------- Size and camera ----------

  private message = 0;
  resize() {
    const w = this.el.clientWidth;
    const h = this.el.clientHeight;
    if (!this.ready || !w || !h) return;
    const aspect = w / h;
    this.pixels ||= Math.min(devicePixelRatio, this.opts.lite ? 1.5 : 2);
    this.renderer.setPixelRatio(this.pixels);
    this.renderer.setSize(w, h, false);
    const message = this.on.message();
    const usual = w / (h + message);
    const inner = usual > 1.15 ? 88 : usual > 0.8 ? 60 : 36;
    const tan = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const across = inner + (inner > 50 ? 12 : 7);
    this.whole = { w: across, h: across / aspect, d: across / aspect / 2 / tan };
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    const { rows } = place(this.items, inner);
    const ring = rows.length ? this.ringFor(rows, across / usual - 9) : undefined;
    if (inner !== this.inner || ring?.bays !== this.ring?.bays) {
      // The bookcase is what you see first; the records are above it.
      const at = this.total ? this.scroll / this.total : ring ? 1 : 0;
      this.inner = inner;
      this.ring = ring;
      this.build();
      this.scroll = this.scrollTo = at * this.total;
    }
    this.zoomTo = clamp(this.zoomTo, this.farthest(), CLOSEST);
    this.see(this.zoomTo);
    // What you're looking at stays where it is on the screen: the message only covers its top.
    this.setScroll(this.scrollTo + ((message - this.message) / h) * this.view.h, true);
    this.message = message;
    if (this.warming || this.drawing) return this.wake();
    // A new size empties the picture: draw it now, or it would blink.
    cancelAnimationFrame(this.frame);
    const now = performance.now();
    this.last = now - 16;
    this.drawn = 0;
    this.draw(now);
  }

  private setScroll(y: number, now = false) {
    const spare = this.view.h - this.total - 6;
    // A case that fits on screen stands in the middle of it.
    // (The camera looks 3 below the scroll.)
    this.scrollTo = spare > 0 ? (this.total - this.view.h) / 2 + 3 : clamp(y, 0, -spare);
    if (now || this.opts.still) this.scroll = this.scrollTo;
    this.wake();
  }

  /** Zoomed out this far, everything is in sight. */
  private farthest() {
    return Math.min(1, this.whole.h / (this.total + 6), this.ring ? this.whole.w / (this.ring.radius * 2.2) : 1);
  }
  private see(zoom: number) {
    this.zoom = zoom;
    this.view = { w: this.whole.w / zoom, h: this.whole.h / zoom, d: this.whole.d / zoom };
    this.setSide(this.side);
  }
  private setSide(x: number) {
    const most = Math.max(0, (this.whole.w - this.view.w) / 2);
    this.side = clamp(x, -most, most);
  }

  /** Zoom by this much, around a point on screen (the mouse, or between two fingers). */
  zoomAt(by: number, x: number, y: number, direct = false) {
    if (!this.ready) return;
    this.fling = this.whirl = 0;
    this.angleTo = this.angle;
    const sx = x / this.el.clientWidth;
    const sy = y / this.el.clientHeight;
    this.hold = { sx, sy, x: this.side + (sx - 0.5) * this.view.w, y: this.scroll - 3 + sy * this.view.h };
    this.scrollTo = this.scroll;
    this.zoomTo = clamp(this.zoomTo * by, this.farthest(), CLOSEST);
    if (direct) this.touched = performance.now();
    if (direct || this.opts.still) this.zoomStep(this.zoomTo);
    this.wake();
  }
  private zoomStep(zoom: number) {
    this.see(zoom);
    const { sx, sy, x, y } = this.hold;
    this.setSide(x - (sx - 0.5) * this.view.w);
    this.setScroll(y + 3 - sy * this.view.h, true);
  }

  /**
   * Move by screen pixels. Sideways turns the bookcase when that's what is at `at` (how far
   * down the screen); elsewhere it only does something when zoomed in.
   */
  pan(pixels: number, direct = false, sideways = 0, at = 0) {
    if (direct) this.touched = performance.now();
    this.fling = this.whirl = 0;
    this.zoomTo = this.zoom;
    const across = (sideways / this.el.clientWidth) * this.view.w;
    if (this.ring && this.onRing(at)) {
      this.angle = this.angleTo = this.angle - across / this.ring.radius;
      this.setSide(this.side * 0.92);
    } else this.setSide(this.side + across);
    this.setScroll(this.scrollTo + (pixels / this.el.clientHeight) * this.view.h, direct);
  }
  /** Let go while moving: pixels per second. */
  throw(speed: number, sideways = 0, at = 0) {
    if (this.opts.still) return;
    if (this.ring && this.onRing(at)) this.whirl = (-(sideways / this.el.clientWidth) * this.view.w) / this.ring.radius;
    this.fling = (speed / this.el.clientHeight) * this.view.h;
    this.wake();
  }

  /** The mouse moves your head a little, which shows the depth. */
  look(x: number, y: number) {
    if (this.opts.still) return;
    this.sway.tx = x;
    this.sway.ty = y;
    this.wake();
  }

  private reveal(i: number) {
    const high = this.items[i].height * this.spot(i).size;
    const foot = -this.floorOf(i);
    const margin = 5;
    const book = !hangs(this.items[i]);
    // Turn it to the front, the short way.
    if (book) {
      const off = this.spot(i).turn;
      this.angleTo = this.angle - Math.atan2(Math.sin(off), Math.cos(off));
      this.whirl = 0;
    }
    const x = book ? 0 : this.spot(i).x;
    const beside = this.view.w / 2 - margin;
    this.setSide(clamp(this.side, x - beside, x + beside));
    if (foot + margin > this.scrollTo + this.view.h) this.setScroll(foot + margin - this.view.h);
    else if (foot - high - margin < this.scrollTo) this.setScroll(foot - high - margin);
  }

  // ---------- Pointing and opening ----------

  private aim(x: number, y: number) {
    this.ray.setFromCamera(new THREE.Vector2((x / this.el.clientWidth) * 2 - 1, 1 - (y / this.el.clientHeight) * 2), this.camera);
  }

  /** A click or tap at this point. A finger is forgiving: a near miss still finds the book. */
  tapAt(x: number, y: number, finger: boolean) {
    let i = this.pick(x, y);
    const near = [[0, -10], [0, 10], [-10, 0], [10, 0], [-8, -14], [8, -14], [-8, 14], [8, 14]];
    for (let k = 0; finger && i < 0 && k < near.length; k++) i = this.pick(x + near[k][0], y + near[k][1]);
    if (i >= 0) this.open(i);
  }

  pick(x: number, y: number): number {
    if (!this.ready) return -1;
    this.aim(x, y);
    let best = -1;
    let near = Infinity;
    this.atlases.forEach((a, n) => {
      const hit = a.mesh ? this.ray.intersectObject(a.mesh, false)[0] : undefined;
      if (!hit || hit.distance >= near) return;
      // Through a gap, on the far side of the ring: that's behind its back wall.
      if (this.ring && hit.point.z < -this.ring.radius) return;
      near = hit.distance;
      best = this.ids.findIndex((id, i) => this.cells[i]?.atlas === n && id === hit.batchId);
    });
    const records = [...this.sleeves.values()].flatMap((s) => (s.mesh?.visible ? [s.mesh] : []));
    const hit = this.ray.intersectObjects<THREE.Mesh>(records, false)[0];
    if (hit && hit.distance < near) best = hit.object.userData.item as number;
    return best;
  }

  /** Nudge a book forward (mouse over it, or keyboard on it). */
  point(i: number, scroll = false) {
    if (scroll && i >= 0) this.reveal(i);
    this.liftTo = i;
    this.wake();
  }

  get opened(): number {
    return this.movers.find((m) => m.to === 1)?.index ?? -1;
  }

  async open(i: number) {
    if (!this.ready || this.opened === i || !this.items[i]) return;
    this.wish = i;
    for (const m of this.movers) m.to = 0;
    this.reveal(i);
    const back = this.movers.find((m) => m.index === i);
    if (back) {
      back.to = 1;
      back.yawTo = this.facing(i, true);
    } else {
      const img = await this.picture(i);
      if (this.gone.signal.aborted || this.wish !== i || this.movers.some((m) => m.to === 1 || m.index === i)) return img?.close();
      const full = this.fullBook(i, img);
      img?.close();
      this.scene.add(full.group);
      this.movers.push({ index: i, t: 0, to: 1, yaw: this.spot(i).turn, yawTo: this.facing(i, true), pitch: 0, ...full });
      this.show(i, false);
    }
    this.liftTo = -1;
    this.on.onopen(i);
    this.wake();
  }

  close() {
    this.wish = -1;
    for (const m of this.movers) m.to = 0;
    this.on.onopen(-1);
    this.wake();
  }

  /** The turn that shows the front or the back, a little of the spine still in sight. */
  private facing(i: number, front: boolean): number {
    const side = front === this.items[i].rightBound ? 1 : -1;
    return side * (Math.PI / 2 - (front ? 0.36 : 0.14));
  }

  private current() {
    return this.movers.find((m) => m.to === 1);
  }
  turn() {
    const m = this.current();
    if (!m) return;
    const front = this.facing(m.index, true);
    m.yawTo = this.facing(m.index, Math.cos(m.yawTo - front) < 0);
    m.pitch = 0;
    this.wake();
  }
  /** Turn it by hand. */
  spin(dx: number, dy: number) {
    const m = this.current();
    if (!m) return;
    m.yawTo += dx * 0.009;
    m.pitch = clamp(m.pitch + dy * 0.005, -0.5, 0.5);
    this.wake();
  }

  /** Is this point on the opened book? */
  onBook(x: number, y: number): boolean {
    const m = this.current();
    if (!m) return false;
    this.aim(x, y);
    return this.ray.intersectObject(m.group, true).length > 0;
  }

  private fullBook(i: number, img: ImageBitmap | null) {
    const s = this.items[i];
    const look = this.looks[i];
    const made: THREE.Texture[] = [];
    const skin = (w: number, h: number, paint: (c: CanvasRenderingContext2D) => void, roughness = 0.42) => {
      const [c, ctx] = canvas(w, h);
      paint(ctx);
      const map = new THREE.CanvasTexture(c);
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = 8;
      made.push(map);
      // "Transparent" only so it's drawn after the dimming of the room.
      return new THREE.MeshStandardMaterial({ map, roughness, transparent: true });
    };
    const px = this.opts.lite ? Math.min(60, 1100 / s.height) : Math.min(84, 1500 / s.height);
    const plastic = s.medium === 'cd' ? 0.22 : 0.42;
    const w = Math.round(s.width * px);
    const h = Math.round(s.height * px);
    const front = skin(w, h, (c) => paintCover(c, s, look, img, w, h), plastic);
    const back = skin(w, h, (c) => paintBack(c, s, look, img, w, h, this.on.labels, this.songs.get(i)), plastic);
    const spine = skin(s.thickness * px, h, (c) => paintSpine(c, s, look, img, 0, 0, c.canvas.width, h), plastic);
    const pages =
      s.medium === 'book'
        ? skin(256, 256, (c) => paintPages(c, 0, 0, 256, 256), 0.95)
        : skin(4, 4, (c) => {
            c.fillStyle = s.medium === 'record' ? '#1b1a1a' : '#3a3a3e';
            c.fillRect(0, 0, 4, 4);
          });
    const all: Rect = [0, 0, 1, 1];
    const g = bookGeometry(s.thickness, s.height, s.width, { spine: all, left: all, right: all, pages: all }, true, s.medium !== 'book');
    g.translate(0, -s.height / 2, s.width / 2);
    const mats = [spine, s.rightBound ? front : back, s.rightBound ? back : front, pages];
    const mesh = new THREE.Mesh(g, mats);
    mesh.renderOrder = 2;
    const group = new THREE.Group();
    group.add(mesh);
    let disc: THREE.Mesh | undefined;
    if (s.medium === 'record') {
      const size = this.opts.lite ? 640 : 900;
      const face = skin(size, size, (c) => paintRecord(c, look, img, size), 0.28);
      const round = new THREE.CylinderGeometry(15.1, 15.1, 0.14, 96).rotateZ(Math.PI / 2).rotateX(Math.PI / 2);
      disc = new THREE.Mesh(round, [pages, face, face]);
      disc.renderOrder = 1;
      group.add(disc);
      mats.push(face);
    }
    return {
      group,
      mats,
      disc,
      repaint: (picture: ImageBitmap | null, everything = false) => {
        const now = this.looks[i] ?? look;
        const on = (m: THREE.MeshStandardMaterial, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void) => {
          const c = m.map!.image as HTMLCanvasElement;
          draw(c.getContext('2d')!, c.width, c.height);
          m.map!.needsUpdate = true;
        };
        on(back, (c, w, h) => paintBack(c, this.items[i], now, picture, w, h, this.on.labels, this.songs.get(i)));
        if (!everything) return;
        on(front, (c, w, h) => paintCover(c, this.items[i], now, picture, w, h));
        on(spine, (c, w, h) => paintSpine(c, this.items[i], now, picture, 0, 0, w, h));
      },
      free: () => {
        g.dispose();
        disc?.geometry.dispose();
        for (const m of mats) m.dispose();
        for (const tx of made) tx.dispose();
      },
    };
  }

  /** A summary found while the book was open: it belongs on the back. */
  async setSummary(id: string, summary: string) {
    const i = this.items.findIndex((s) => s.book.id === id);
    if (i < 0) return;
    this.items[i] = { ...this.items[i], book: { ...this.items[i].book, summary } };
    await this.newBack(i);
  }

  /** The songs of a CD or record, for its back. */
  async setSongs(id: string, songs: string[]) {
    const i = this.items.findIndex((s) => s.book.id === id);
    if (i < 0 || !songs.length) return;
    this.songs.set(i, songs);
    await this.newBack(i);
  }

  private async newBack(i: number, everything = false) {
    const img = await this.picture(i);
    if (!this.gone.signal.aborted) this.movers.find((m) => m.index === i)?.repaint(img, everything);
    img?.close();
    for (const side of this.sidesOf(i)) this.paintSide(side);
    this.wake();
  }

  private drop(m: Mover) {
    this.scene.remove(m.group);
    m.free();
  }

  private pos = new THREE.Vector3();
  private moveBook(m: Mover, dt: number) {
    const s = this.items[m.index];
    const at = this.spot(m.index);
    const tan = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const aspect = this.camera.aspect;
    // Near enough to fill most of the window, with room for the buttons below it.
    const peek = m.disc ? (aspect > 1 ? 8.5 : 4.5) : 0;
    const keep = this.on.room(m.index);
    const freeX = 1 - keep.right / this.el.clientWidth;
    const freeY = 1 - keep.bottom / this.el.clientHeight;
    const near = Math.max(s.height / (0.78 * freeY) / 2 / tan, (s.width * 1.12 + peek) / (0.86 * freeX) / 2 / tan / aspect);
    const centre = -this.scroll - this.view.h / 2 + 3;
    const half = near * tan;
    // Facing the front, the record peeks out on the right; on the back, on the left.
    const shift = peek * 0.5 * Math.sin(m.yaw);
    const goal = { x: this.side - (1 - freeX) * half * aspect + shift, y: centre + half * (keep.bottom ? 1 - freeY : 0.07), z: this.view.d - near };
    m.yaw = this.opts.still ? m.yawTo : m.yaw + (m.yawTo - m.yaw) * (1 - Math.exp(-dt * 9));
    const out = part(m.t, 0, 0.45);
    const go = part(m.t, 0.25, 1);
    // From its foot on the shelf to the middle of the book.
    const mid = (s.height / 2) * at.size;
    const facing = hangs(s);
    // Straight out of the shelf, which may point sideways.
    // From the wall it first rises over its ledge's lip (but not into the ledge above), then comes forward.
    const rise = facing ? Math.max(this.lift[m.index], part(m.t, 0, 0.18) * 2.6) : 0;
    const forward = part(m.t, 0.14, 0.45) * 12;
    const pulled = facing ? 0 : -s.width / 2 + out * (s.width + 3);
    const fromX = at.x - Math.sin(at.lean) * mid + (facing ? 0 : Math.sin(at.turn) * pulled);
    const fromY = at.y + Math.cos(at.lean) * Math.cos(at.tilt) * mid + rise;
    const fromZ = facing ? at.z + Math.sin(at.tilt) * mid - (s.thickness / 2) * at.size + forward : at.z + Math.cos(at.turn) * pulled;
    this.pos.set(fromX + (goal.x - fromX) * go, fromY + (goal.y - fromY) * go, fromZ + (goal.z - fromZ) * go);
    m.group.position.copy(this.pos);
    m.group.rotation.set(at.tilt * (1 - go) + m.pitch * go, at.turn * (1 - go) + m.yaw * go, at.lean * (1 - go));
    m.group.scale.setScalar(at.size + (1 - at.size) * go);
    if (m.disc) m.disc.position.z = -peek * part(m.t, 0.6, 1);
  }

  // ---------- Drawing ----------

  /** Set while a frame is being drawn: asking for another then means "draw once more", not a second loop. */
  private drawing = false;
  private again = false;

  /**
   * A device that can't keep up gets fewer pixels: well under 25 frames a second while things move
   * (a phone saving its battery runs at 30, which is fine).
   */
  private gaps: number[] = [];
  private pixels = 0;
  private pace(gap: number) {
    this.gaps.push(gap);
    if (this.gaps.length < 40) return;
    const slow = [...this.gaps].sort((a, b) => a - b)[20] > 40;
    this.gaps = [];
    if (!slow || this.pixels <= 1) return;
    this.pixels = Math.max(1, this.pixels - 0.25);
    this.renderer.setPixelRatio(this.pixels);
    this.renderer.setSize(this.el.clientWidth, this.el.clientHeight, false);
  }

  /** When the last frame was drawn, and when a finger last moved something. */
  private drawn = 0;
  private touched = -Infinity;
  private warming = false;
  private wake() {
    if (this.drawing) return void (this.again = true);
    if (this.frame || this.gone.signal.aborted || !this.ready || this.warming) return;
    // After a rest the time starts again, as if one frame ago.
    if (performance.now() - this.last > 50) this.last = performance.now() - 16;
    this.frame = requestAnimationFrame(this.draw);
  }

  private draw = (now: number) => {
    // A phone with a 120 Hz screen draws every other time: twice the frames is twice the heat.
    if (this.opts.lite && now - this.drawn < 10) {
      this.frame = requestAnimationFrame(this.draw);
      return;
    }
    this.drawn = now;
    this.frame = 0;
    this.drawing = true;
    this.again = false;
    let busy = false;
    try {
      busy = this.step(now);
    } finally {
      this.drawing = false;
    }
    if ((busy || this.again) && !this.gone.signal.aborted) this.frame = requestAnimationFrame(this.draw);
  };

  /** One frame; true while something is still moving. */
  private step(now: number): boolean {
    this.pace(now - this.last);
    const dt = Math.min(0.05, Math.max(0.001, (now - this.last) / 1000));
    this.last = now;
    // Under a finger it keeps drawing between two movements, so none waits for the next frame.
    let busy = performance.now() - this.touched < 100;
    const follow = (from: number, to: number, speed: number, tiny: number) => {
      if (Math.abs(to - from) < tiny) return to;
      busy = true;
      return from + (to - from) * (1 - Math.exp(-dt * speed));
    };

    if (this.fling) {
      this.setScroll(this.scrollTo + this.fling * dt, true);
      this.fling *= Math.exp(-dt * 3.2);
      if (Math.abs(this.fling) < 1) this.fling = 0;
      busy = true;
    }
    if (this.whirl) {
      this.angle = this.angleTo = this.angle + this.whirl * dt;
      this.whirl *= Math.exp(-dt * 2.2);
      if (Math.abs(this.whirl) < 0.03) this.whirl = 0;
      busy = true;
    }
    this.angle = follow(this.angle, this.angleTo, 7, 0.0005);
    if (this.drum.rotation.y !== this.angle) {
      this.drum.rotation.y = this.angle;
      // Every frame, on a phone too: it costs little, and shadows that lag behind the books jump.
      this.renderer.shadowMap.needsUpdate = true;
    }
    if (this.zoom !== this.zoomTo) this.zoomStep(follow(this.zoom, this.zoomTo, 14, 0.002));
    this.scroll = follow(this.scroll, this.scrollTo, 11, 0.01);
    this.sway.x = follow(this.sway.x, this.opened >= 0 ? 0 : this.sway.tx, 5, 0.002);
    this.sway.y = follow(this.sway.y, this.opened >= 0 ? 0 : this.sway.ty, 5, 0.002);

    const y = -this.scroll - this.view.h / 2 + 3;
    const sway = 1 / Math.max(1, this.zoom);
    this.camera.position.set(this.side + this.sway.x * 7 * sway, y - this.sway.y * 4 * sway, this.view.d);
    this.camera.lookAt(this.side, y, 0);

    for (let i = 0; i < this.items.length; i++) {
      const to = i === this.liftTo ? 2 : 0;
      if (this.lift[i] === to) continue;
      this.lift[i] = this.opts.still ? to : follow(this.lift[i], to, 16, 0.01);
      this.pose(i);
    }

    let veil = 0;
    for (const m of [...this.movers]) {
      if (m.t !== m.to) {
        m.t = this.opts.still ? m.to : clamp(m.t + (m.to ? dt : -dt) / 0.95, 0, 1);
        busy = true;
      }
      if (!m.to) {
        const { turn } = this.spot(m.index);
        m.yawTo = turn + Math.PI * 2 * Math.round((m.yaw - turn) / (Math.PI * 2));
      }
      this.moveBook(m, dt);
      if (Math.abs(m.yawTo - m.yaw) > 0.001) busy = true;
      veil = Math.max(veil, part(m.t, 0.25, 1));
      if (!m.to && m.t === 0) {
        this.drop(m);
        this.movers.splice(this.movers.indexOf(m), 1);
        this.show(m.index, true);
        busy = true;
      }
    }
    this.shade.visible = veil > 0;
    for (const m of this.movers) {
      // In front of everything once it's clear of the shelf; dimmed with the room on its way back.
      const go = part(m.t, 0.25, 1);
      const bright = m.to ? 1 : (1 - 0.62 * veil * (1 - go)) ** 2.2;
      for (const mat of m.mats) mat.color.setScalar(bright);
      m.group.renderOrder = m.to ? 3 : 2;
      const first = m.disc ?? m.group.children[0];
      first.onBeforeRender = (r) => {
        if (go <= 0.15) return;
        r.state.buffers.depth.setMask(true);
        r.clearDepth();
      };
    }
    if (veil) {
      this.shade.material.opacity = veil * 0.62;
      this.shade.position.set(this.side, y, 6);
      this.shade.scale.set(this.view.w * 1.4, this.view.h * 1.4, 1);
    }

    this.renderer.render(this.scene, this.camera);
    this.tell();
    if (!busy) this.sharpen();
    return busy;
  }

  /** Where the pointed-at book is on screen, for its name. */
  private tell() {
    const i = this.liftTo;
    if (i < 0) return this.on.onpoint(-1, 0, 0);
    const [x, y] = this.screen(i, 1);
    this.on.onpoint(i, x, y);
  }

  /** A point on a book's spine in pixels: up = 0 at its foot, 1 at its top. */
  screen(i: number, up: number): [number, number] {
    const at = this.spot(i);
    const h = this.items[i].height * at.size * up;
    // A book comes out of its shelf, a record or CD goes up from its ledge.
    const hung = hangs(this.items[i]);
    const out = hung ? 0 : this.lift[i];
    const rise = hung ? this.lift[i] : 0;
    const side = hung ? 0 : at.turn;
    this.pos.set(at.x - Math.sin(at.lean) * h + Math.sin(side) * out, at.y + rise + Math.cos(at.lean) * Math.cos(at.tilt) * h, at.z + Math.sin(at.tilt) * h + Math.cos(side) * out).project(this.camera);
    return [((this.pos.x + 1) / 2) * this.el.clientWidth, ((1 - this.pos.y) / 2) * this.el.clientHeight];
  }

  /** For checking how it runs. */
  stats() {
    const { calls, triangles } = this.renderer.info.render;
    return { calls, triangles, textures: this.renderer.info.memory.textures, atlases: this.atlases.length, covers: this.blobs.filter(Boolean).length, rows: this.rows.length, moving: !!this.frame, scroll: this.scroll, maxScroll: Math.max(0, this.total + 6 - this.view.h) };
  }

  dispose() {
    if (this.gone.signal.aborted) return;
    this.gone.abort();
    cancelAnimationFrame(this.frame);
    this.el.removeEventListener('webglcontextlost', this.lost);
    this.el.removeEventListener('webglcontextrestored', this.on.onrestored);
    for (const m of this.movers) this.drop(m);
    for (const a of this.atlases) {
      a.mesh?.dispose();
      a.texture.dispose();
    }
    for (const s of this.sleeves.values()) {
      s.map.dispose();
      s.big?.dispose();
    }
    for (const side of this.sides.values()) side.map?.dispose();
    for (const tx of Object.values(this.textures)) tx.dispose();
    this.scene.environment?.dispose();
    this.renderer.dispose();
  }
  /** Leaving the page: the graphics chip gets its memory back now, not whenever the browser tidies up. */
  release() {
    this.dispose();
    this.renderer.forceContextLoss();
  }
}
