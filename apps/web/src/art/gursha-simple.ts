import { INK, LINE, PAL, ellipsePath, lerp, polygon, shape, shaded, smoothClosed, smoothstep, type Ctx, type Pt } from './draw';
import { gurshaDims } from './metrics';
import type { GurshaProps } from './parts';

/**
 * The phone-size gursha. NOT the detailed one shrunk: a few bold shapes that survive at ~50 px.
 *  - about 1.5 : 1, longer than tall
 *  - light grey injera, a few small dot "eyes", only 2-3 folds
 *  - glossy red wot covering about a third of the visible shape, at the front
 *  - a floppy torn flap that clearly breaks the outline
 * Three alternative designs (variant 0, 1, 2) for the art review.
 */
export type SimpleVariant = 0 | 1 | 2;
export const VARIANT_NAMES = ['A: bun', 'B: cone', 'C: purse'] as const;

const EYES: [number, number][] = [
  [-0.3, -0.12],
  [-0.12, 0.18],
  [-0.38, 0.14],
  [-0.02, -0.28],
  [0.04, 0.3],
  [-0.22, 0.34],
  [-0.16, -0.34],
];

function eyes(c: Ctx, L: number, H: number, css: number, n: number): void {
  const r = Math.max(1.7, 1.3 / css);
  c.fillStyle = PAL.injeraEye;
  c.beginPath();
  for (const [u, v] of EYES.slice(0, n)) ellipsePath(c, u * L, v * H, r * 1.15, r * 0.85, u * 7);
  c.fill();
}

function folds(c: Ctx, paths: [number, number, number, number, number, number][], L: number, H: number): void {
  c.save();
  c.strokeStyle = PAL.injeraShade;
  c.lineWidth = 3;
  c.lineCap = 'round';
  for (const [x0, y0, cx, cy, x1, y1] of paths) {
    c.beginPath();
    c.moveTo(x0 * L, y0 * H);
    c.quadraticCurveTo(cx * L, cy * H, x1 * L, y1 * H);
    c.stroke();
  }
  c.restore();
}

function gloss(c: Ctx, x: number, y: number, rx: number, ry: number): void {
  c.fillStyle = PAL.wotGloss;
  c.beginPath();
  ellipsePath(c, x, y, rx, ry, -0.3);
  c.fill();
  c.fillStyle = '#ffe9de';
  c.beginPath();
  ellipsePath(c, x - rx * 0.35, y - ry * 0.1, rx * 0.28, ry * 0.3, -0.3);
  c.fill();
}

/** Green gomen leaf poking out from behind the wot's edge (drawn BEFORE the wot). */
function gomen(c: Ctx, x: number, y: number, r: number, rot: number, k: number): void {
  if (k < 0.3) return;
  c.save();
  c.translate(x, y);
  c.rotate(rot);
  shape(c, () => {
    c.moveTo(0, 0);
    c.quadraticCurveTo(r * 0.8, -r * 1.4, r * 2.2, -r * 0.2);
    c.quadraticCurveTo(r * 1.0, r * 0.8, 0, 0);
  }, PAL.gomen, LINE * 0.6);
  c.restore();
}

/** A chunk of kik (yellow) sitting on the wot's lower edge (drawn AFTER the wot). */
function kik(c: Ctx, x: number, y: number, r: number, k: number): void {
  if (k < 0.3) return;
  shape(c, () => smoothClosed(c, [{ x: x - r, y: y - r * 0.5 }, { x: x + r * 0.2, y: y - r * 0.8 }, { x: x + r, y: y - r * 0.1 }, { x: x + r * 0.4, y: y + r * 0.7 }, { x: x - r * 0.7, y: y + r * 0.6 }]), PAL.kik, LINE * 0.6);
}

/** An irregular dollop: radii vary so it never looks like an egg. */
function dollop(cx: number, cy: number, rx: number, ry: number, bumps: number[]): Pt[] {
  return bumps.map((b, i) => {
    const a = (i / bumps.length) * Math.PI * 2 - Math.PI / 2;
    return { x: cx + Math.cos(a) * rx * b, y: cy + Math.sin(a) * ry * b };
  });
}

/** A real gap in the injera: the seam splits and the filling shows. `tear` 0..1. */
export function tearGap(c: Ctx, x0: number, x1: number, y: number, H: number, tear: number): void {
  if (tear < 0.08) return;
  const w = Math.max(2, H * 0.3 * smoothstep(0.08, 1, tear));
  const m = (x0 + x1) / 2;
  const gap = () => {
    c.moveTo(x0, y + 1);
    c.quadraticCurveTo(m, y - w * 1.15, x1, y - 1);
    // jagged lower lip of the tear
    const n = 5;
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const px = x1 + (x0 - x1) * t;
      const py = y + w * 0.9 * Math.sin(Math.PI * t) + (i % 2 ? 2.2 : -1.2);
      c.lineTo(px, py);
    }
    c.closePath();
  };
  shape(c, gap, PAL.wot, LINE * 0.85);
  c.save();
  c.beginPath();
  gap();
  c.clip();
  c.fillStyle = PAL.wotShade;
  c.fillRect(x0, y + w * 0.1, x1 - x0, w);
  c.restore();
  c.beginPath();
  gap();
  c.lineWidth = LINE * 0.85;
  c.strokeStyle = INK;
  c.stroke();
}

/** A torn, floppy tab. Drawn last so it overlaps and breaks the silhouette. */
function flap(c: Ctx, x: number, y: number, w: number, h: number, rot: number, time: number): void {
  c.save();
  c.translate(x, y);
  c.rotate(rot + Math.sin(time * 3.4) * 0.06);
  const pts: Pt[] = [
    { x: -w, y: 0 },
    { x: w * 0.9, y: -2 },
    { x: w * 1.05, y: h * 0.45 },
    { x: w * 0.8, y: h * 0.62 },
    { x: w * 0.95, y: h * 0.95 }, // torn teeth
    { x: w * 0.35, y: h * 0.74 },
    { x: w * 0.1, y: h * 1.05 },
    { x: -w * 0.35, y: h * 0.7 },
    { x: -w * 0.85, y: h * 0.86 },
    { x: -w * 0.8, y: h * 0.4 },
  ];
  shaded(c, () => polygon(c, pts), PAL.injera, PAL.injeraShade, 2.5, LINE);
  c.restore();
}

// ------------------------------------------------------------------ A: bun
function bun(c: Ctx, p: GurshaProps, L: number, H: number, e: number, css: number): void {
  const sag = smoothstep(0.65, 1, e) * 0.1;
  const body: Pt[] = [
    { x: -0.5 * L, y: 0.03 * H },
    { x: -0.37 * L, y: -0.3 * H },
    { x: -0.05 * L, y: -0.5 * H },
    { x: 0.28 * L, y: -0.47 * H },
    { x: 0.5 * L, y: -0.22 * H },
    { x: 0.5 * L, y: 0.24 * H },
    { x: 0.28 * L, y: (0.5 + sag) * H },
    { x: -0.06 * L, y: (0.55 + sag) * H },
    { x: -0.38 * L, y: 0.3 * H },
  ];
  // gathered back: two little ruffles
  for (const [a, r] of [[-2.7, 0.2], [3.3, 0.24]] as const) {
    c.save();
    c.translate(-0.46 * L, 0.04 * H);
    c.rotate(a);
    shaded(c, () => smoothClosed(c, [{ x: 0, y: -4 }, { x: r * L * 0.6, y: -7 }, { x: r * L, y: -1 }, { x: r * L * 0.55, y: 6 }, { x: 0, y: 4 }]), PAL.injera, PAL.injeraShade, 2, LINE * 0.9);
    c.restore();
  }
  shaded(c, () => smoothClosed(c, body), PAL.injera, PAL.injeraShade, Math.max(3, H * 0.1), LINE);
  c.save();
  c.beginPath();
  smoothClosed(c, body);
  c.clip();
  folds(c, [[-0.46, 0.03, -0.2, -0.4, 0.1, -0.36], [-0.46, 0.05, -0.2, 0.42, 0.12, 0.4]], L, H);
  eyes(c, L, H, css, 6);
  c.restore();
  // wot: the front third, with the injera lips curling over its back edge
  const cx = 0.38 * L;
  gomen(c, cx + 0.12 * L, -0.38 * H, Math.max(3, 0.045 * L), -0.6, smoothstep(0.1, 0.5, e));
  shaded(c, () => smoothClosed(c, dollop(cx + 0.04 * L, 0.0, 0.25 * L, 0.4 * H, [0.95, 1.1, 0.9, 1.08, 0.95, 1.12, 0.88, 1.02])), PAL.wot, PAL.wotShade, 3.5, LINE);
  gloss(c, cx + 0.0 * L, -0.2 * H, 0.1 * L, 0.07 * H);
  kik(c, cx + 0.15 * L, 0.3 * H, Math.max(3, 0.05 * L), smoothstep(0.1, 0.5, e));
  for (const s of [-1, 1]) {
    shape(c, () => smoothClosed(c, [{ x: cx - 0.25 * L, y: s * 0.12 * H }, { x: cx - 0.1 * L, y: s * 0.3 * H }, { x: cx - 0.08 * L, y: s * 0.46 * H }, { x: cx - 0.26 * L, y: s * 0.4 * H }]), PAL.injera, LINE * 0.8);
  }
  flap(c, 0.18 * L, (0.46 + sag) * H, 0.13 * L, 0.46 * H * (0.6 + 0.4 * e), 0.35, p.time);
  tearGap(c, -0.22 * L, 0.2 * L, -0.45 * H, H, p.tear);
}

// ----------------------------------------------------------------- B: cone
function cone(c: Ctx, p: GurshaProps, L: number, H: number, e: number, css: number): void {
  const body: Pt[] = [
    { x: -0.52 * L, y: -0.04 * H },
    { x: -0.3 * L, y: -0.3 * H },
    { x: 0.02 * L, y: -0.5 * H },
    { x: 0.34 * L, y: -0.5 * H },
    { x: 0.55 * L, y: -0.3 * H },
    { x: 0.56 * L, y: 0.2 * H },
    { x: 0.36 * L, y: 0.5 * H },
    { x: 0.0 * L, y: 0.5 * H },
    { x: -0.34 * L, y: 0.28 * H },
  ];
  shaded(c, () => smoothClosed(c, body), PAL.injera, PAL.injeraShade, Math.max(3, H * 0.1), LINE);
  c.save();
  c.beginPath();
  smoothClosed(c, body);
  c.clip();
  // one big overlapping fold across the top, two small ones
  folds(c, [[-0.5, -0.02, -0.1, -0.5, 0.3, -0.3], [-0.45, 0.04, -0.15, 0.1, 0.18, 0.0], [-0.4, 0.1, -0.15, 0.5, 0.1, 0.44]], L, H);
  eyes(c, L, H, css, 6);
  c.restore();
  // filling bulges out of the open front end
  const cx = 0.46 * L;
  gomen(c, cx + 0.0 * L, -0.4 * H, Math.max(3, 0.045 * L), -0.9, smoothstep(0.1, 0.5, e));
  shaded(c, () => smoothClosed(c, dollop(cx + 0.02 * L, 0.02 * H, 0.2 * L, 0.42 * H, [0.95, 1.08, 0.92, 1.1, 0.93, 1.1, 0.9, 1.05])), PAL.wot, PAL.wotShade, 3.5, LINE);
  gloss(c, cx + 0.0 * L, -0.22 * H, 0.08 * L, 0.07 * H);
  kik(c, cx + 0.06 * L, 0.32 * H, Math.max(3, 0.05 * L), smoothstep(0.1, 0.5, e));
  // rolled edge hugging the top of the opening
  shape(c, () => smoothClosed(c, [{ x: cx - 0.3 * L, y: -0.4 * H }, { x: cx - 0.05 * L, y: -0.52 * H }, { x: cx + 0.05 * L, y: -0.4 * H }, { x: cx - 0.14 * L, y: -0.28 * H }]), PAL.injera, LINE * 0.85);
  // a dog-eared torn tab sticking up from the top, well clear of the hand
  flap(c, 0.05 * L, -0.46 * H, 0.1 * L, -0.5 * H * (0.6 + 0.4 * e), 0.15, p.time);
  tearGap(c, -0.08 * L, 0.3 * L, -0.48 * H, H, p.tear);
}

// ---------------------------------------------------------------- C: purse
function purse(c: Ctx, p: GurshaProps, L: number, H: number, e: number, css: number): void {
  const body: Pt[] = [
    { x: -0.46 * L, y: -0.02 * H },
    { x: -0.36 * L, y: -0.36 * H },
    { x: -0.05 * L, y: -0.52 * H },
    { x: 0.3 * L, y: -0.44 * H },
    { x: 0.5 * L, y: -0.16 * H },
    { x: 0.5 * L, y: 0.28 * H },
    { x: 0.26 * L, y: 0.52 * H },
    { x: -0.1 * L, y: 0.56 * H },
    { x: -0.4 * L, y: 0.32 * H },
  ];
  // topknot of gathered injera: three pleats rising from the back
  for (const [a, r] of [[-1.9, 0.2], [-1.4, 0.25], [-0.95, 0.19]] as const) {
    c.save();
    c.translate(-0.3 * L, -0.4 * H);
    c.rotate(a);
    shaded(c, () => smoothClosed(c, [{ x: 0, y: -5 }, { x: r * L * 0.6, y: -6 }, { x: r * L, y: 0 }, { x: r * L * 0.6, y: 6 }, { x: 0, y: 5 }]), PAL.injera, PAL.injeraShade, 2, LINE * 0.9);
    c.restore();
  }
  shaded(c, () => smoothClosed(c, body), PAL.injera, PAL.injeraShade, Math.max(3, H * 0.1), LINE);
  c.save();
  c.beginPath();
  smoothClosed(c, body);
  c.clip();
  folds(c, [[-0.3, -0.4, -0.2, 0.0, -0.2, 0.4], [-0.1, -0.5, 0.0, -0.1, -0.05, 0.5]], L, H);
  eyes(c, L, H, css, 6);
  c.restore();
  // filling spilling over the lower front lip, with a drip
  const cx = 0.36 * L;
  gomen(c, cx + 0.1 * L, -0.12 * H, Math.max(3, 0.045 * L), -0.7, smoothstep(0.1, 0.5, e));
  const dr = 0.1 * H + 0.3 * H * smoothstep(0.5, 1, e);
  shape(c, () => {
    c.moveTo(cx + 0.0 * L, 0.5 * H);
    c.quadraticCurveTo(cx - 0.01 * L, 0.5 * H + dr * 0.6, cx + 0.04 * L, 0.52 * H + dr);
    c.quadraticCurveTo(cx + 0.11 * L, 0.5 * H + dr * 0.6, cx + 0.1 * L, 0.5 * H);
    c.closePath();
  }, PAL.wot, LINE * 0.85);
  shaded(c, () => smoothClosed(c, dollop(cx + 0.06 * L, 0.2 * H, 0.22 * L, 0.38 * H, [0.95, 1.1, 0.92, 1.1, 0.95, 1.08, 0.9, 1.04])), PAL.wot, PAL.wotShade, 3.5, LINE);
  gloss(c, cx + 0.04 * L, 0.04 * H, 0.09 * L, 0.07 * H);
  kik(c, cx + 0.16 * L, 0.4 * H, Math.max(3, 0.05 * L), smoothstep(0.1, 0.5, e));
  // lid-like flap flopping over the top front
  flap(c, 0.3 * L, -0.44 * H, 0.15 * L, 0.42 * H * (0.6 + 0.4 * e), -0.55, p.time);
  tearGap(c, -0.25 * L, 0.1 * L, -0.5 * H, H, p.tear);
}

export function drawSimple(c: Ctx, p: GurshaProps, variant: SimpleVariant, cssScale: number): void {
  const { L, H, e } = gurshaDims(p.size);
  c.save();
  if (p.wobble > 0) {
    c.rotate(0.07 * p.wobble * Math.sin(p.time * 29));
    c.scale(1 + 0.06 * p.wobble * Math.sin(p.time * 37), 1 - 0.06 * p.wobble * Math.sin(p.time * 37 + 1));
  }
  (variant === 0 ? bun : variant === 1 ? cone : purse)(c, p, L, H, e, cssScale);
  c.restore();
}

void lerp;
