/** Shared canvas helpers + palette. Bold retro cartoon: thick dark ink, flat colours, ONE shadow tone, light from the upper left. */
export type Ctx = CanvasRenderingContext2D;
export type Pt = { x: number; y: number };

export const INK = '#2b1210';
export const LINE = 5; // the outline width in logical units. Never scaled with stretch.

export const PAL = {
  cream: '#fff6df',
  creamShade: '#e6d6b4',
  red: '#e8452c',
  gold: '#ffc72e',
  green: '#4d8b31',
  teal: '#12766d',
  tealDark: '#0f675f',
  brick: '#b5382b',
  // food
  // injera: soft, thin, GREY-tan, lighter than either skin tone
  injera: '#d3cbb9',
  injeraShade: '#a7a08d',
  injeraEye: '#7c7463',
  wot: '#a82219',
  wotShade: '#76150f',
  wotGloss: '#f6826b',
  kik: '#f0b429',
  gomen: '#4d8b31',
  // wood
  wood: '#c98a3a',
  woodShade: '#9b6528',
} as const;

/**
 * Light comes from the upper left of the SCREEN. When a character is mirrored to face left, the
 * renderer flips this so shadows still fall to the lower right.
 */
export const light = { x: 1 };

export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const deg = (d: number) => (d * Math.PI) / 180;
export const pt = (x: number, y: number): Pt => ({ x, y });
const mid = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** Closed blob that flows smoothly around the control points. */
export function smoothClosed(c: Ctx, pts: Pt[]): void {
  const n = pts.length;
  const m0 = mid(pts[n - 1], pts[0]);
  c.moveTo(m0.x, m0.y);
  for (let i = 0; i < n; i++) {
    const m = mid(pts[i], pts[(i + 1) % n]);
    c.quadraticCurveTo(pts[i].x, pts[i].y, m.x, m.y);
  }
  c.closePath();
}

/** Open curve through the points (first and last are exact). */
export function smoothOpen(c: Ctx, pts: Pt[]): void {
  c.moveTo(pts[0].x, pts[0].y);
  if (pts.length === 2) {
    c.lineTo(pts[1].x, pts[1].y);
    return;
  }
  for (let i = 1; i < pts.length - 1; i++) {
    const m = mid(pts[i], pts[i + 1]);
    c.quadraticCurveTo(pts[i].x, pts[i].y, i === pts.length - 2 ? pts[i + 1].x : m.x, i === pts.length - 2 ? pts[i + 1].y : m.y);
  }
}

export function polygon(c: Ctx, pts: Pt[]): void {
  c.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) c.lineTo(pts[i].x, pts[i].y);
  c.closePath();
}

export function ellipsePath(c: Ctx, x: number, y: number, rx: number, ry: number, rot = 0): void {
  c.moveTo(x + rx * Math.cos(rot), y + rx * Math.sin(rot));
  c.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), rot, 0, Math.PI * 2);
}

export function inkStroke(c: Ctx, w = LINE): void {
  c.lineJoin = 'round';
  c.lineCap = 'round';
  c.lineWidth = w;
  c.strokeStyle = INK;
  c.stroke();
}

/** Flat fill + ink outline for the path built by `build`. */
export function shape(c: Ctx, build: () => void, fill: string | null, lw = LINE): void {
  c.beginPath();
  build();
  if (fill) {
    c.fillStyle = fill;
    c.fill();
  }
  if (lw > 0) inkStroke(c, lw);
}

/**
 * Flat fill with ONE shadow tone crescent on the lower right (light from the upper left),
 * then the ink outline. `d` is how far the lit shape is pushed to the upper left.
 */
export function shaded(c: Ctx, build: () => void, base: string, shadow: string, d = 4, lw = LINE, dx = d, dy = d): void {
  c.beginPath();
  build();
  c.fillStyle = shadow;
  c.fill();
  c.save();
  c.clip();
  c.translate(-dx * light.x, -dy);
  c.beginPath();
  build();
  c.fillStyle = base;
  c.fill();
  c.restore();
  if (lw > 0) {
    c.beginPath();
    build();
    inkStroke(c, lw);
  }
}

/** Tiny deterministic PRNG for static decoration (hole positions etc.). Never used by game rules. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Jagged line from a to b, used for torn edges. */
export function jagged(a: Pt, b: Pt, teeth: number, amp: number, rnd: () => number): Pt[] {
  const out: Pt[] = [a];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  for (let i = 1; i < teeth * 2; i++) {
    const t = i / (teeth * 2);
    const o = (i % 2 ? 1 : -0.6) * amp * (0.6 + rnd() * 0.8);
    out.push({ x: a.x + dx * t + nx * o, y: a.y + dy * t + ny * o });
  }
  out.push(b);
  return out;
}
