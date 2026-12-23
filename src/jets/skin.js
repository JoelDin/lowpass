// The skin of a jet: a texture atlas with four flat views of the aircraft (top, bottom, left,
// right). Vertices are projected into the view they face, so liveries are painted like on a
// technical drawing, in metres, and flow over wings, body and moving surfaces without seams.
import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, SRGBColorSpace } from 'three';

export const VIEWS = ['top', 'bottom', 'left', 'right'];
// Vertical share of the atlas for each view.
const ROWS = [[0, 0.42], [0.42, 0.6], [0.6, 0.8], [0.8, 1]];
const WIDTH = 2048;
const HEIGHT = 3072;
const PAD = 0.12; // metres of spare paint around every view, so mipmaps never bleed

export function createCanvas(w, h) {
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  return null;
}

export class SkinLayout {
  /** bounds: { x: half span, y0, y1, z0, z1 } in metres. */
  constructor({ x, y0, y1, z0, z1 }) {
    this.x = x + PAD;
    this.y0 = y0 - PAD;
    this.y1 = y1 + PAD;
    this.z0 = z0 - PAD;
    this.z1 = z1 + PAD;
  }

  /** Atlas coordinates (v grows downwards, textures use flipY = false). */
  unwrap(view, x, y, z) {
    const [a, b] = ROWS[view];
    const along = (z - this.z0) / (this.z1 - this.z0);
    const across = view < 2 ? (x + this.x) / (2 * this.x) : (this.y1 - y) / (this.y1 - this.y0);
    return [view === 3 ? 1 - along : along, a + (b - a) * across];
  }

  /**
   * Prepares a context to draw one view in metres: (x, z) on top and bottom, (z, y) on the
   * sides. Drawing is clipped to that view.
   */
  enter(ctx, view, scale) {
    const w = WIDTH * scale;
    const h = HEIGHT * scale;
    const [a, b] = ROWS[view];
    const y = a * h;
    const height = (b - a) * h;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.beginPath();
    ctx.rect(0, y, w, height);
    ctx.clip();
    const sz = w / (this.z1 - this.z0);
    if (view < 2) {
      const sx = height / (2 * this.x);
      ctx.setTransform(0, sx, sz, 0, -this.z0 * sz, y + this.x * sx);
    } else {
      const sy = height / (this.y1 - this.y0);
      if (view === 2) ctx.setTransform(sz, 0, 0, -sy, -this.z0 * sz, y + this.y1 * sy);
      else ctx.setTransform(-sz, 0, 0, -sy, this.z1 * sz, y + this.y1 * sy);
    }
  }
}

/** Pair of canvases (colour, and height/roughness/metalness packed in RGB) for one livery. */
export class SkinCanvas {
  constructor(layout, scale) {
    this.layout = layout;
    this.scale = scale;
    this.detailScale = scale * 0.5;
    this.color = createCanvas(WIDTH * scale, HEIGHT * scale);
    this.detail = createCanvas(WIDTH * this.detailScale, HEIGHT * this.detailScale);
    this.c = this.color.getContext('2d');
    this.d = this.detail.getContext('2d');
  }

  /** Runs fn(c, d, view) for each view index; `views` is 'all' | 'plan' | 'sides' | index. */
  on(views, fn) {
    const list = views === 'all' ? [0, 1, 2, 3] : views === 'plan' ? [0, 1] : views === 'sides' ? [2, 3] : [views];
    for (const view of list) {
      this.layout.enter(this.c, view, this.scale);
      this.layout.enter(this.d, view, this.detailScale);
      fn(this.c, this.d, view);
      this.c.restore();
      this.d.restore();
    }
  }

  textures(anisotropy = 8) {
    const make = (canvas, space) => {
      const t = new CanvasTexture(canvas);
      t.flipY = false;
      t.colorSpace = space;
      t.anisotropy = anisotropy;
      t.minFilter = LinearMipmapLinearFilter;
      t.magFilter = LinearFilter;
      return t;
    };
    return { map: make(this.color, SRGBColorSpace), detail: make(this.detail, NoColorSpace) };
  }
}

/** Text drawn upright for whoever looks at that view; size is the letter height in metres. */
export function text(ctx, view, str, a, b, size, { align = 'center', slant = 0, color, stroke, width = 0.08, weight = 900, rotate = 0 } = {}) {
  ctx.save();
  ctx.translate(a, b);
  const k = size / 74;
  if (view === 0) ctx.scale(k, k);
  else if (view === 1) ctx.scale(-k, k);
  else if (view === 2) ctx.scale(k, -k);
  else ctx.scale(-k, -k);
  if (rotate) ctx.rotate(rotate);
  if (slant) ctx.transform(1, 0, -slant, 1, 0, 0);
  ctx.font = `${weight} 100px "Arial Narrow", "Helvetica Neue", "Liberation Sans Narrow", Arial, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 100 * width;
    ctx.lineJoin = 'round';
    ctx.strokeText(str, 0, 4);
  }
  if (color) {
    ctx.fillStyle = color;
    ctx.fillText(str, 0, 4);
  }
  ctx.restore();
}
