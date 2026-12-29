import { INK, LINE, PAL, deg, lerp, light, pt, shaded, smoothClosed, type Ctx, type Pt } from './draw';
import { gurshaDims } from './metrics';
import type { HandAnchors, HandPart, HandPoseName, HandProps, HandView } from './parts';

/**
 * A real cartoon hand built from joints, drawn in local space: wrist at the origin, fingers point +x,
 * thumb on the top (-y) side, fingertips curl up (-y) towards the food.
 * Angles are degrees from "straight forward"; negative = curl upward.
 */
interface Pose {
  fingers: [number, number, number][]; // index, middle, ring, pinky
  fan: number; // degrees between neighbouring fingers
  thumb: [number, number];
  palmLift: number; // tiny lift of the whole hand (adds life)
}

const FINGER_LEN = [
  [17, 13, 10.5],
  [19, 14.5, 11],
  [17.5, 13, 10.5],
  [14, 10.5, 9],
];
const FINGER_W = [
  [13, 12, 11],
  [13, 12, 11],
  [12.5, 11.5, 10.5],
  [11.5, 10.5, 9.5],
];
const FINGER_BASE: Pt[] = [pt(38, -12), pt(41, -4), pt(40, 4), pt(36, 11)];
const THUMB_BASE = pt(13, -15);
const THUMB_LEN = [17, 14];
const THUMB_W = [15, 13.5];

const lerpPose = (a: Pose, b: Pose, t: number): Pose => ({
  fingers: a.fingers.map((f, i) => f.map((v, j) => lerp(v, b.fingers[i][j], t)) as [number, number, number]),
  fan: lerp(a.fan, b.fan, t),
  thumb: [lerp(a.thumb[0], b.thumb[0], t), lerp(a.thumb[1], b.thumb[1], t)],
  palmLift: lerp(a.palmLift, b.palmLift, t),
});
/** Four fingers from one set of angles; `bunch` curls the lower fingers more so the tips gather together. */
const allFingers = (a: number, b: number, c: number, bunch = -1.5): [number, number, number][] =>
  [0, 1, 2, 3].map((k) => [a - bunch * k * 1.6, b - bunch * k, c - bunch * k * 0.6] as [number, number, number]);

/** Pose for a gursha of this size (0..1): bigger food = hand opens wider so the claw still fits. */
function poseFor(name: HandPoseName, size: number, time: number): Pose {
  const s = Math.max(0, Math.min(1, size));
  switch (name) {
    case 'rest':
      return { fingers: allFingers(-6, -18, -16), fan: 9, thumb: [-34, -10], palmLift: 0 };
    case 'pinch': {
      // fingertips bunched under/behind the food; the thumb is solved below to press from the top
      const small: Pose = { fingers: allFingers(-6, -24, -30, 5), fan: 3, thumb: [0, 0], palmLift: 0 };
      const large: Pose = { fingers: allFingers(0, -16, -26, 4), fan: 5, thumb: [0, 0], palmLift: 0 };
      return withThumb(lerpPose(small, large, s), s, 0.62);
    }
    case 'reach': {
      const small: Pose = { fingers: allFingers(-4, -14, -22, 3), fan: 4, thumb: [0, 0], palmLift: 0 };
      const large: Pose = { fingers: allFingers(2, -10, -20, 3), fan: 6, thumb: [0, 0], palmLift: 0 };
      return withThumb(lerpPose(small, large, s), s, 0.7);
    }
    case 'release':
      return { fingers: allFingers(0, -8, -6), fan: 15, thumb: [-52, -14], palmLift: 0 };
    case 'empty': {
      const tremble = Math.sin(time * 38) * 1.6;
      return {
        fingers: allFingers(-14 + tremble, -24 + tremble, -20),
        fan: 22,
        thumb: [-64 + tremble, -24],
        palmLift: 0,
      };
    }
  }
}

/** Two-bone IK: place the thumb tip over the fingertips with a gap that fits the food. */
function withThumb(pose: Pose, size: number, gapK: number): Pose {
  const f = [0, 1, 2, 3].map((k) => fingerChain(pose, k).pts[3]);
  const fx = (f[0].x + f[1].x + f[2].x + f[3].x) / 4;
  const fy = (f[0].y + f[1].y + f[2].y + f[3].y) / 4;
  const { H } = gurshaDims(size);
  const target = pt(fx - 5, fy - H * gapK - 5);
  const [l1, l2] = THUMB_LEN;
  const dx = target.x - THUMB_BASE.x;
  const dy = target.y - THUMB_BASE.y;
  const d = Math.min(l1 + l2 - 0.5, Math.max(Math.abs(l1 - l2) + 0.5, Math.hypot(dx, dy)));
  const base = Math.atan2(dy, dx);
  const bend = Math.acos((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d));
  const a1 = base - bend; // knuckle bows upward
  const ex = THUMB_BASE.x + Math.cos(a1) * l1;
  const ey = THUMB_BASE.y + Math.sin(a1) * l1;
  const a2 = Math.atan2(target.y - ey, target.x - ex) - a1;
  return { ...pose, thumb: [(a1 * 180) / Math.PI, (a2 * 180) / Math.PI] };
}

function blend(p: HandProps): Pose {
  const names = Object.keys(p.pose) as HandPoseName[];
  const w = names.map((n) => Math.max(0, p.pose[n] ?? 0));
  const sum = w.reduce((a, b) => a + b, 0) || 1;
  let out: Pose | null = null;
  let acc = 0;
  names.forEach((n, i) => {
    if (w[i] <= 0) return;
    const pose = poseFor(n, p.size, p.time);
    acc += w[i];
    out = out ? lerpPose(out, pose, w[i] / acc) : pose;
  });
  void sum;
  return out ?? poseFor('rest', p.size, p.time);
}

interface Chain {
  pts: Pt[]; // joint positions: base, j1, j2, tip
  w: number[];
}
function fingerChain(pose: Pose, k: number): Chain {
  const base = FINGER_BASE[k];
  const spread = (k - 1.5) * pose.fan;
  const pts = [base];
  let a = deg(pose.fingers[k][0] + spread);
  let cur = base;
  for (let j = 0; j < 3; j++) {
    if (j > 0) a += deg(pose.fingers[k][j]);
    cur = pt(cur.x + Math.cos(a) * FINGER_LEN[k][j], cur.y + Math.sin(a) * FINGER_LEN[k][j]);
    pts.push(cur);
  }
  return { pts, w: FINGER_W[k] };
}
function thumbChain(pose: Pose): Chain {
  const pts = [THUMB_BASE];
  let a = deg(pose.thumb[0]);
  let cur = THUMB_BASE;
  for (let j = 0; j < 2; j++) {
    if (j > 0) a += deg(pose.thumb[1]);
    cur = pt(cur.x + Math.cos(a) * THUMB_LEN[j], cur.y + Math.sin(a) * THUMB_LEN[j]);
    pts.push(cur);
  }
  return { pts, w: THUMB_W };
}

function strokeChain(c: Ctx, ch: Chain, extra: number, color: string, ox = 0, oy = 0): void {
  c.strokeStyle = color;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  for (let i = 0; i < ch.pts.length - 1; i++) {
    c.lineWidth = Math.max(1, ch.w[i] + extra);
    c.beginPath();
    c.moveTo(ch.pts[i].x + ox, ch.pts[i].y + oy);
    c.lineTo(ch.pts[i + 1].x + ox, ch.pts[i + 1].y + oy);
    c.stroke();
  }
}

/** Ink outline, shadow tone, then the lit skin pushed to the upper left. */
function drawDigit(c: Ctx, ch: Chain, skin: string, shade: string): void {
  strokeChain(c, ch, 0, INK); // outline = true width; ink pass is LINE wider than the skin
  strokeChain(c, ch, -LINE, shade);
  strokeChain(c, ch, -LINE - 3.4, skin, -1.7 * light.x, -1.7);
}

function drawNail(c: Ctx, ch: Chain): void {
  const a = ch.pts[ch.pts.length - 2];
  const b = ch.pts[ch.pts.length - 1];
  const ang = Math.atan2(b.y - a.y, b.x - a.x);
  c.save();
  c.translate(b.x - Math.cos(ang) * 2.2, b.y - Math.sin(ang) * 2.2);
  c.rotate(ang);
  c.beginPath();
  c.ellipse(0, -1.2, 3.6, 2.6, 0, 0, Math.PI * 2);
  c.fillStyle = '#f7e3cf';
  c.fill();
  c.lineWidth = 1.4;
  c.strokeStyle = INK;
  c.stroke();
  c.restore();
}

function drawPad(c: Ctx, ch: Chain, shade: string): void {
  const a = ch.pts[ch.pts.length - 2];
  const b = ch.pts[ch.pts.length - 1];
  const ang = Math.atan2(b.y - a.y, b.x - a.x);
  c.save();
  c.translate((a.x + b.x) / 2, (a.y + b.y) / 2);
  c.rotate(ang);
  c.beginPath();
  c.ellipse(0, 1.5, 3.8, 2.2, 0, 0, Math.PI * 2);
  c.fillStyle = shade;
  c.fill();
  c.restore();
}

function crease(c: Ctx, ch: Chain, shade: string): void {
  c.save();
  c.strokeStyle = shade;
  c.lineWidth = 1.8;
  c.lineCap = 'round';
  for (const j of [1, 2]) {
    const p = ch.pts[j];
    c.beginPath();
    c.moveTo(p.x - 2, p.y - 3);
    c.lineTo(p.x + 1.5, p.y + 3.2);
    c.stroke();
  }
  c.restore();
}

function palmPath(c: Ctx): void {
  smoothClosed(c, [
    pt(-6, -8),
    pt(4, -19),
    pt(16, -25), // thenar mound under the thumb
    pt(30, -21),
    pt(42, -15),
    pt(45, -2),
    pt(43, 12),
    pt(32, 20),
    pt(12, 19),
    pt(-6, 9),
  ]);
}

export function makeHand(view: HandView, skin: string, skinShade: string): HandPart {
  // Far-to-near finger order differs by view: we see the back of Selam's right hand but the palm side of Dawit's.
  const farFingers = view === 'back' ? [3, 2] : [0, 1];
  const nearFingers = view === 'back' ? [1, 0] : [2, 3];

  function tips(p: HandProps): HandAnchors {
    const pose = blend(p);
    const f = [0, 1, 2, 3].map((k) => fingerChain(pose, k).pts[3]);
    const th = thumbChain(pose).pts[2];
    const fx = (f[0].x + f[1].x + f[2].x + f[3].x) / 4;
    const fy = (f[0].y + f[1].y + f[2].y + f[3].y) / 4;
    return {
      wrist: pt(0, 0),
      fingertips: pt(fx, fy),
      thumbTip: th,
      hold: pt((fx + th.x) / 2 - 1, (fy + th.y) / 2),
    };
  }

  return {
    anchors: tips,
    drawBack(c, p) {
      const pose = blend(p);
      c.save();
      c.translate(0, pose.palmLift);
      shaded(c, () => palmPath(c), skin, skinShade, 4, LINE);
      for (const k of farFingers) {
        const ch = fingerChain(pose, k);
        drawDigit(c, ch, skin, skinShade);
        if (view === 'back') drawNail(c, ch);
        else drawPad(c, ch, skinShade);
      }
      c.restore();
    },
    drawFront(c, p) {
      const pose = blend(p);
      c.save();
      c.translate(0, pose.palmLift);
      for (const k of nearFingers) {
        const ch = fingerChain(pose, k);
        drawDigit(c, ch, skin, skinShade);
        if (view === 'back') {
          drawNail(c, ch);
          crease(c, ch, skinShade);
        } else drawPad(c, ch, skinShade);
      }
      const th = thumbChain(pose);
      drawDigit(c, th, skin, skinShade);
      if (view === 'back') drawNail(c, th);
      else {
        // palm side: a crease across the palm and a soft pad at the thumb tip
        drawPad(c, th, skinShade);
      }
      if (view === 'palm') {
        c.strokeStyle = skinShade;
        c.lineWidth = 1.8;
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(14, -6);
        c.quadraticCurveTo(24, 4, 36, 2);
        c.stroke();
      }
      c.restore();
    },
  };
}

void PAL;
