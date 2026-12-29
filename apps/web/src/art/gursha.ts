import {
  INK, LINE, PAL, clamp, ellipsePath, inkStroke, jagged, lerp, seeded, shape, shaded, smoothClosed, smoothOpen, smoothstep,
  type Ctx, type Pt,
} from './draw';
import { gurshaDims } from './metrics';
import type { GurshaAnchors, GurshaPart, GurshaProps } from './parts';

const dims = gurshaDims;

// Fixed, hand-placed injera "eyes": [u, v, radius, rotation]; u,v in -1..1 across the body.
const EYES: [number, number, number, number][] = (() => {
  const r = seeded(11);
  const out: [number, number, number, number][] = [];
  for (let i = 0; i < 34; i++) out.push([r() * 1.7 - 0.85, r() * 1.5 - 0.75, 0.018 + r() * 0.03, r() * 3]);
  return out;
})();
function outline(L: number, H: number, sag: number, wob: number, time: number, tearOpen: number): Pt[] {
  // Slightly uneven on purpose. The back (left) is gathered; the front (right) is scooped open:
  // two curling lip tips with the filling pushing out between them.
  const u = [0.02, -0.03, 0.04, -0.02, 0.03, 0, -0.03, 0.02, -0.04, 0.03, -0.02, 0.02];
  const base: [number, number][] = [
    [-0.5, 0.05],
    [-0.4, -0.28],
    [-0.14, -0.5],
    [0.14, -0.53],
    [0.35, -0.42],
    [0.43, -0.23], // upper lip tip
    [0.29, -0.13],
    [0.27, 0.12],
    [0.4, 0.3], // lower lip tip
    [0.28, 0.5 + sag * 0.16],
    [-0.04, 0.58 + sag * 0.3],
    [-0.36, 0.38 + sag * 0.06],
  ];
  return base.map(([x, y], i) => {
    const j = wob * 0.045 * H * Math.sin(time * 31 + i * 1.9);
    const t = i === 3 || i === 4 ? -tearOpen * H * 0.1 : 0;
    return { x: x * L + u[i] * L + j * 0.4, y: y * H + u[i] * H + j + t };
  });
}

function drawHoles(c: Ctx, L: number, H: number, scale: number, px: number): void {
  c.save();
  c.fillStyle = PAL.injeraEye;
  for (const [u, v, r, rot] of EYES) {
    const x = u * L * 0.5 + L * 0.04;
    const y = v * H * 0.72;
    // keep them out of the pinched neck where the pleats are
    const rad = Math.max(1.15 / px, r * H * (0.8 + scale * 0.25));
    c.beginPath();
    ellipsePath(c, x, y, rad * 1.25, rad * 0.8, rot);
    c.fill();
  }
  c.restore();
}

function drawPleats(c: Ctx, L: number, H: number): void {
  // Folds radiate from the gathered neck. Shadow-tone lines, not ink, so the outline stays the boldest thing.
  c.save();
  c.strokeStyle = PAL.injeraShade;
  c.lineCap = 'round';
  c.lineWidth = 2.6;
  const n = -0.5 * L + 3;
  const lines: [number, number, number, number, number, number][] = [
    [n, 0.04 * H, -0.1 * L, -0.46 * H, 0.2 * L, -0.34 * H],
    [n, 0.04 * H, -0.05 * L, -0.1 * H, 0.32 * L, -0.12 * H],
    [n, 0.04 * H, -0.12 * L, 0.2 * H, 0.26 * L, 0.3 * H],
    [n, 0.04 * H, -0.2 * L, 0.46 * H, 0.0 * L, 0.5 * H],
  ];
  for (const [x0, y0, cx, cy, x1, y1] of lines) {
    c.beginPath();
    c.moveTo(x0, y0);
    c.quadraticCurveTo(cx, cy, x1, y1);
    c.stroke();
  }
  // two decisive folds in a darker line so the wrapping reads even tiny
  c.strokeStyle = PAL.injeraEye;
  c.lineWidth = 2.4;
  c.beginPath();
  c.moveTo(n + 2, 0.02 * H);
  c.bezierCurveTo(-0.2 * L, -0.5 * H, 0.1 * L, -0.4 * H, 0.27 * L, -0.12 * H);
  c.moveTo(n + 2, 0.08 * H);
  c.bezierCurveTo(-0.2 * L, 0.5 * H, 0.1 * L, 0.5 * H, 0.26 * L, 0.1 * H);
  c.stroke();
  c.restore();
}

/** Ragged flap of injera flopping down from the lower front: the "torn, floppy edge". */
function drawFlap(c: Ctx, L: number, H: number, amount: number, time: number): void {
  if (amount <= 0.02) return;
  const s = Math.min(1.15, amount);
  const sway = Math.sin(time * 3.2) * 0.07 * s;
  const w = 0.13 * L;
  const h = 0.62 * H * s;
  c.save();
  c.translate(0.12 * L, 0.5 * H);
  c.rotate(0.42 + sway); // flops forward and down
  const pts: Pt[] = [
    { x: -w, y: -3 },
    { x: w * 0.2, y: -5 },
    { x: w * 1.15, y: h * 0.1 },
    { x: w * 1.3, y: h * 0.45 },
    { x: w * 1.05, y: h * 0.7 },
    { x: w * 1.2, y: h * 0.88 }, // torn teeth
    { x: w * 0.7, y: h * 0.76 },
    { x: w * 0.55, y: h * 1.0 },
    { x: w * 0.1, y: h * 0.8 },
    { x: -w * 0.35, y: h * 0.96 },
    { x: -w * 0.5, y: h * 0.66 },
    { x: -w * 1.0, y: h * 0.5 },
    { x: -w * 0.8, y: h * 0.2 },
  ];
  shaded(c, () => smoothClosedSharp(c, pts, [5, 6, 7, 8, 9, 10]), PAL.injera, PAL.injeraShade, 3, LINE * 0.85);
  c.fillStyle = PAL.injeraEye;
  c.beginPath();
  ellipsePath(c, w * 0.3, h * 0.3, 1.9, 1.3, 0.4);
  ellipsePath(c, -w * 0.2, h * 0.55, 1.5, 1.1, 0.2);
  c.fill();
  c.restore();
}

/** Smooth curve, except the listed points stay sharp (torn teeth). */
function smoothClosedSharp(c: Ctx, pts: Pt[], sharp: number[]): void {
  const n = pts.length;
  const mid = (a: Pt, b: Pt) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  c.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i <= n; i++) {
    const p = pts[i % n];
    if (sharp.includes(i % n)) c.lineTo(p.x, p.y);
    else {
      const m = mid(p, pts[(i + 1) % n]);
      if (sharp.includes((i + 1) % n)) c.quadraticCurveTo(p.x, p.y, pts[(i + 1) % n].x, pts[(i + 1) % n].y);
      else c.quadraticCurveTo(p.x, p.y, m.x, m.y);
    }
  }
  c.closePath();
}

/** Filling goes BEHIND the body so the scooped injera lips overlap it. */
function drawWot(c: Ctx, L: number, H: number, show: number, tear: number): void {
  const bulge = lerp(0.02, 0.12, show) * L + tear * 0.05 * L;
  const cx = 0.4 * L;
  const a = 0.15 * L + bulge * 0.7;
  const b = H * lerp(0.2, 0.32, show);
  const cy = 0.03 * H;
  // a slumped dollop: round on top, wide at the base where it spreads over the lower lip
  const pts: Pt[] = [
    { x: cx - a * 0.55, y: cy - b * 0.95 },
    { x: cx + a * 0.15, y: cy - b * 1.08 },
    { x: cx + a * 0.8, y: cy - b * 0.72 },
    { x: cx + a * 1.12, y: cy - b * 0.15 },
    { x: cx + a * 1.3, y: cy + b * 0.55 },
    { x: cx + a * 0.5, y: cy + b * 1.02 },
    { x: cx - a * 0.5, y: cy + b * 0.95 },
    { x: cx - a * 0.95, y: cy + b * 0.2 },
  ];
  const rx = a;
  const ry = b;
  shaded(c, () => smoothClosed(c, pts), PAL.wot, PAL.wotShade, 4, LINE * 0.9);

  // kik (yellow) and gomen (green) bits, only once there is enough filling to show them
  const bits = smoothstep(0.3, 0.7, show);
  if (bits > 0.05) {
    c.save();
    c.globalAlpha = Math.min(1, bits * 1.4);
    shape(c, () => ellipsePath(c, cx + rx * 0.55, cy + ry * 0.45, rx * 0.3, ry * 0.2, 0.35), PAL.kik, LINE * 0.5);
    shape(c, () => ellipsePath(c, cx + rx * 1.0, cy - ry * 0.1, rx * 0.17, ry * 0.14, -0.5), PAL.kik, LINE * 0.45);
    c.strokeStyle = PAL.gomen;
    c.lineWidth = 3.6;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(cx + rx * 0.05, cy - ry * 0.7);
    c.quadraticCurveTo(cx + rx * 0.4, cy - ry * 1.05, cx + rx * 0.85, cy - ry * 0.55);
    c.stroke();
    c.restore();
  }
  // glossy highlight, light from the upper left
  c.fillStyle = PAL.wotGloss;
  c.beginPath();
  ellipsePath(c, cx + rx * 0.05, cy - ry * 0.55, rx * 0.36, ry * 0.16, -0.3);
  c.fill();
  c.fillStyle = '#ffe3d6';
  c.beginPath();
  ellipsePath(c, cx - rx * 0.1, cy - ry * 0.58, rx * 0.1, ry * 0.06, -0.3);
  c.fill();

}

/** The filling slumping over the lower lip, in FRONT of the injera, with drips for the big ones. */
function drawSpill(c: Ctx, L: number, H: number, e: number, time: number): void {
  const k = smoothstep(0.62, 0.95, e);
  if (k < 0.05) return;
  const x = 0.4 * L;
  const y = 0.34 * H;
  const r = (0.07 * L + 2) * (0.7 + 0.5 * k);
  const glob: Pt[] = [
    { x: x - r * 1.1, y: y - r * 0.5 },
    { x: x - r * 0.2, y: y - r * 0.8 },
    { x: x + r * 0.9, y: y - r * 0.5 },
    { x: x + r * 1.2, y: y + r * 0.3 },
    { x: x + r * 0.3, y: y + r * 0.95 },
    { x: x - r * 0.8, y: y + r * 0.7 },
  ];
  const drip = smoothstep(0.55, 0.95, e);
  const slide = 0.5 + 0.5 * Math.sin(time * 2.2);
  const drops: [number, number, number][] = [
    [x + r * 0.55, 1.0, 5.6],
    [x - r * 0.45, 0.6, 4.2],
  ];
  for (const [dx, kk, wd] of drops) {
    if (drip <= 0.01) break;
    const len = (7 + 26 * drip * kk) * (0.92 + 0.16 * slide);
    shape(
      c,
      () => {
        c.moveTo(dx - wd * 0.55, y + r * 0.2);
        c.quadraticCurveTo(dx - wd * 0.5, y + r + len * 0.45, dx - wd, y + r + len);
        c.quadraticCurveTo(dx, y + r + len + wd * 1.1, dx + wd, y + r + len);
        c.quadraticCurveTo(dx + wd * 0.5, y + r + len * 0.45, dx + wd * 0.55, y + r * 0.2);
        c.closePath();
      },
      PAL.wot,
      LINE * 0.75,
    );
    c.fillStyle = PAL.wotGloss;
    c.beginPath();
    ellipsePath(c, dx - wd * 0.4, y + r + len * 0.85, 1.1, 2.4, 0);
    c.fill();
  }
  shaded(c, () => smoothClosed(c, glob), PAL.wot, PAL.wotShade, 3, LINE * 0.8);
  c.fillStyle = PAL.wotGloss;
  c.beginPath();
  ellipsePath(c, x - r * 0.35, y - r * 0.25, r * 0.38, r * 0.2, -0.4);
  c.fill();
}

/** Cracks across the top seam when the food is about to fall apart. */
function drawTear(c: Ctx, L: number, H: number, tear: number): void {
  if (tear <= 0.02) return;
  c.save();
  c.strokeStyle = INK;
  c.lineWidth = LINE * 0.6;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  const crack = (x: number, y: number, dx: number, dy: number, n: number) => {
    c.beginPath();
    c.moveTo(x, y);
    for (let i = 1; i <= n; i++) c.lineTo(x + dx * i + (i % 2 ? 3 : -3), y + dy * i + (i % 2 ? -2 : 2));
    c.stroke();
  };
  const n = Math.ceil(tear * 3);
  crack(0.18 * L, -0.45 * H, -0.08 * L, 0.1 * H, n + 1);
  if (tear > 0.4) crack(-0.15 * L, -0.5 * H, 0.05 * L, 0.12 * H, n);
  if (tear > 0.7) crack(0.3 * L, 0.42 * H, -0.06 * L, -0.1 * H, n);
  c.restore();
}

function drawBody(c: Ctx, L: number, H: number, e: number, p: GurshaProps, px: number): void {
  const sag = smoothstep(0.6, 1, e);
  const open = p.tear * 0.6;
  const pts = outline(L, H, sag, p.wobble, p.time, open);
  const body = () => smoothClosed(c, pts);

  // the gathered back: three little ruffled petals around the pinch point
  const t = lerp(0.8, 1.5, e);
  const neck = { x: -0.46 * L, y: 0.05 * H };
  const petals: [number, number, number][] = [
    [-2.55, 11, 4.6],
    [3.05, 13, 5.2],
    [-3.5, 9, 4.2],
  ];
  for (const [ang, len, wid] of petals) {
    const r = len * t;
    const w = wid * t;
    c.save();
    c.translate(neck.x, neck.y);
    c.rotate(ang);
    shaded(
      c,
      () => {
        c.moveTo(0, -w * 0.6);
        c.quadraticCurveTo(r * 0.55, -w * 1.5, r, -w * 0.2);
        c.quadraticCurveTo(r * 0.8, w * 1.1, 0, w * 0.6);
        c.closePath();
      },
      PAL.injera,
      PAL.injeraShade,
      1.6,
      LINE * 0.8,
    );
    c.restore();
  }

  shaded(c, body, PAL.injera, PAL.injeraShade, Math.max(3, H * 0.09), LINE);
  c.save();
  c.beginPath();
  body();
  c.clip();
  drawPleats(c, L, H);
  drawHoles(c, L, H, e, px);
  // inside face of the two lips (shadow tone) so the scoop reads as thick folded injera
  c.fillStyle = PAL.injeraShade;
  c.beginPath();
  ellipsePath(c, 0.37 * L, -0.2 * H, 0.1 * L, 0.05 * H, -0.7);
  ellipsePath(c, 0.36 * L, 0.22 * H, 0.1 * L, 0.06 * H, 0.75);
  c.fill();
  c.restore();
}

function wholeGursha(c: Ctx, p: GurshaProps, px: number): void {
  const { L, H, e } = dims(p.size);
  const show = clamp(smoothstep(0.1, 0.5, p.size) * 0.85 + 0.15 + p.tear * 0.1, 0, 1);
  c.save();
  if (p.wobble > 0) {
    const w = p.wobble;
    c.rotate(0.06 * w * Math.sin(p.time * 29));
    c.scale(1 + 0.05 * w * Math.sin(p.time * 37), 1 - 0.05 * w * Math.sin(p.time * 37 + 1));
  }
  drawWot(c, L, H, show, p.tear);
  drawBody(c, L, H, e, p, px);
  drawFlap(c, L, H, smoothstep(0.3, 0.95, e) + p.tear * 0.3, p.time);
  drawSpill(c, L, H, e, p.time);
  drawTear(c, L, H, p.tear);
  c.restore();
}

/** Injera opens into two limp pieces, the filling drops and splats. `k` is 0..1. */
function fallingApart(c: Ctx, p: GurshaProps, px: number): void {
  const { L, H, e } = dims(p.size);
  const k = clamp(p.collapse, 0, 1);
  const ease = k * k;
  const pts = outline(L, H, 0.5, 0, 0, 0);
  const rnd = seeded(99);

  // Filling falls first and ends as a splat.
  const fall = Math.min(ease * (H * 1.6 + 50), H * 0.95 + 26); // lands on the floor and stays
  const squash = smoothstep(0.55, 0.9, k);
  const blob = () => {
    const rx = L * 0.2 * (1 + squash * 1.3);
    const ry = H * 0.3 * (1 - squash * 0.62);
    const x0 = L * 0.16;
    // a lumpy dollop that flattens into a splat with a couple of splashes
    smoothClosed(c, [
      { x: x0 - rx, y: fall + ry * 0.3 },
      { x: x0 - rx * 0.55, y: fall - ry * 0.7 },
      { x: x0 + rx * 0.1, y: fall - ry * (1.0 - squash * 0.2) },
      { x: x0 + rx * 0.7, y: fall - ry * 0.55 },
      { x: x0 + rx * (1.15 + squash * 0.3), y: fall + ry * 0.35 },
      { x: x0 + rx * 0.45, y: fall + ry * 0.9 },
      { x: x0 - rx * 0.3, y: fall + ry * 0.7 },
    ]);
  };

  const piece = (idx: number[], dirY: number, rot: number, tuck: number) => {
    const sel = idx.map((i) => pts[i]);
    const a = sel[0];
    const b = sel[sel.length - 1];
    const edge = jagged(b, a, 4, 0.06 * H, rnd);
    const loop = [...sel, ...edge.slice(1, -1)];
    c.save();
    c.translate(-0.3 * L, 0);
    c.rotate(rot * Math.min(1, ease * 1.6));
    c.translate(0.3 * L, dirY * (ease * H * 0.42) + tuck * ease);
    shaded(c, () => smoothClosed(c, loop), PAL.injera, PAL.injeraShade, 3, LINE);
    c.save();
    c.beginPath();
    smoothClosed(c, loop);
    c.clip();
    drawHoles(c, L, H, e, px);
    c.restore();
    c.restore();
  };

  shaded(c, blob, PAL.wot, PAL.wotShade, 3, LINE * 0.8);
  c.fillStyle = PAL.wotGloss;
  c.beginPath();
  ellipsePath(c, L * 0.1, fall - H * 0.12, L * 0.06, H * 0.04, -0.2);
  c.fill();
  // loose bits tumbling after it
  c.save();
  shape(c, () => ellipsePath(c, L * 0.3, fall * 0.8 + 6, 5, 3.5, 0.4), PAL.kik, LINE * 0.5);
  c.strokeStyle = PAL.gomen;
  c.lineWidth = 3;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(L * 0.0, fall * 0.7);
  c.quadraticCurveTo(L * 0.05, fall * 0.7 - 7, L * 0.12, fall * 0.7 - 3);
  c.stroke();
  c.restore();

  piece([0, 1, 2, 3, 4, 5, 6], -1, -0.4, -2); // top half peels up and back
  piece([7, 8, 9, 10, 11], 1, 0.5, 10); // bottom half flops down
}

export const gursha: GurshaPart = {
  draw(c, p) {
    const px = Math.max(0.2, Math.abs(c.getTransform().a)); // device pixels per logical unit, for tiny details
    if (p.collapse > 0.001) fallingApart(c, p, px);
    else wholeGursha(c, p, px);
  },
  anchors(p): GurshaAnchors {
    const { L, H } = dims(p.size);
    return {
      grip: { x: -0.24 * L, y: 0.2 * H },
      thumb: { x: -0.12 * L, y: -0.42 * H },
      front: { x: 0.62 * L, y: 0 },
      length: L,
      height: H,
    };
  },
};

// Silence "unused" for helpers kept for future parts.
void inkStroke;
void smoothOpen;
