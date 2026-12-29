import { INK, LINE, PAL, ellipsePath, inkStroke, shape, shaded, smoothClosed, type Ctx, type Pt } from './draw';
import type { FaceName } from './parts';

/**
 * Faces are drawn in HEAD space: origin = middle of the head, +x = the way the character looks,
 * the head is about 70 units tall. Three-quarter view: a near eye, a smaller far eye, a nose in profile.
 */
export const HEAD = { rx: 34, ry: 37 };
/** Where the mouth is, in head space. Food is aimed here. */
export const MOUTH: Pt = { x: 27, y: 19 };

export interface FaceStyle {
  skin: string;
  skinShade: string;
  lashes: boolean;
}

const P = (x: number, y: number): Pt => ({ x, y });

function skullPoints(face: FaceName, puff: number): Pt[] {
  const cheek = puff; // full cheeks push the lower face out
  return [
    P(-2, -37),
    P(22, -33),
    P(34, -17),
    P(36, 0),
    P(33 + cheek * 0.6, 12 + cheek * 0.5),
    P(30 + cheek, 22 + cheek * 0.5),
    P(22 + cheek * 0.5, 33 + cheek * 0.2),
    P(6, 38 + cheek * 0.2),
    P(-14, 33),
    P(-31, 18),
    P(-37, -4),
    P(-27, -27),
  ].map((p) => (face === 'stuffed' ? p : p));
}

export function puffOf(face: FaceName): number {
  return face === 'chewing' ? 12 : face === 'stuffed' ? 9 : 0;
}

/** Skull, nose, ear. Hair and beard are drawn by the character around this. */
export function drawHeadBase(c: Ctx, s: FaceStyle, face: FaceName): void {
  const puff = puffOf(face);
  const pts = skullPoints(face, puff);
  // ear (behind the face edge, on the near side)
  shaded(c, () => ellipsePath(c, -12, 4, 8, 11, 0.1), s.skin, s.skinShade, 2.5, LINE * 0.9);
  c.strokeStyle = s.skinShade;
  c.lineWidth = 2;
  c.beginPath();
  c.arc(-12, 4, 3.6, 0.3, 4.6);
  c.stroke();
  shaded(c, () => smoothClosed(c, pts), s.skin, s.skinShade, 4.5, LINE);
  // nose in profile at the front edge
  shaded(
    c,
    () => {
      c.moveTo(33, -6);
      c.quadraticCurveTo(46, 0, 40 + puff * 0.1, 7);
      c.quadraticCurveTo(36, 10, 31, 8);
      c.closePath();
    },
    s.skin,
    s.skinShade,
    2,
    LINE * 0.85,
  );
}

function eye(c: Ctx, x: number, y: number, rx: number, ry: number, look = 0.4): void {
  shape(c, () => ellipsePath(c, x, y, rx, ry), '#fffdf5', LINE * 0.7);
  c.fillStyle = INK;
  c.beginPath();
  ellipsePath(c, x + look * rx * 0.55, y + ry * 0.1, Math.min(rx, ry) * 0.62, Math.min(rx, ry) * 0.7);
  c.fill();
  c.fillStyle = '#fff';
  c.beginPath();
  ellipsePath(c, x + look * rx * 0.55 - 1.2, y - ry * 0.3, 1.5, 1.5);
  c.fill();
}

function closedEye(c: Ctx, x: number, y: number, w: number, up: boolean): void {
  c.beginPath();
  c.moveTo(x - w, y + (up ? 2 : -2));
  c.quadraticCurveTo(x, y + (up ? -9 : 9), x + w, y + (up ? 2 : -2));
  c.lineWidth = LINE * 0.85;
  c.strokeStyle = INK;
  c.lineCap = 'round';
  c.stroke();
}

function brow(c: Ctx, x: number, y: number, w: number, tilt: number, thick = 4.4): void {
  c.beginPath();
  c.moveTo(x - w, y - tilt);
  c.quadraticCurveTo(x, y - Math.abs(tilt) * 0.6 - 2, x + w, y + tilt);
  c.lineWidth = thick;
  c.strokeStyle = INK;
  c.lineCap = 'round';
  c.stroke();
}

function sweat(c: Ctx, x: number, y: number, k = 1): void {
  shape(
    c,
    () => {
      c.moveTo(x, y - 7 * k);
      c.quadraticCurveTo(x + 5 * k, y + 1 * k, x, y + 5 * k);
      c.quadraticCurveTo(x - 5 * k, y + 1 * k, x, y - 7 * k);
    },
    '#cfeef5',
    LINE * 0.6,
  );
}

function sparkle(c: Ctx, x: number, y: number, r: number): void {
  c.beginPath();
  c.moveTo(x, y - r);
  c.quadraticCurveTo(x, y, x + r, y);
  c.quadraticCurveTo(x, y, x, y + r);
  c.quadraticCurveTo(x, y, x - r, y);
  c.quadraticCurveTo(x, y, x, y - r);
  c.fillStyle = PAL.gold;
  c.fill();
  inkStroke(c, 2.2);
}

function teethMouth(c: Ctx, cx: number, cy: number, rx: number, ry: number, tongue = true): void {
  shape(c, () => ellipsePath(c, cx, cy, rx, ry, 0.15), '#5a100e', LINE * 0.9);
  c.save();
  c.beginPath();
  ellipsePath(c, cx, cy, rx, ry, 0.15);
  c.clip();
  if (tongue) {
    c.fillStyle = '#f0785f';
    c.beginPath();
    ellipsePath(c, cx + rx * 0.1, cy + ry * 0.7, rx * 0.8, ry * 0.5);
    c.fill();
  }
  c.fillStyle = '#fffdf5';
  c.fillRect(cx - rx, cy - ry, rx * 2, ry * 0.38);
  c.restore();
  c.beginPath();
  ellipsePath(c, cx, cy, rx, ry, 0.15);
  inkStroke(c, LINE * 0.9);
}

/** A full cheek: round, outlined, and unmistakable even through a beard. */
function cheek(c: Ctx, s: FaceStyle, x: number, y: number, rx: number, ry: number): void {
  shaded(c, () => ellipsePath(c, x, y, rx, ry, 0.2), s.skin, s.skinShade, 3, LINE * 0.9);
  c.fillStyle = 'rgba(232,69,44,0.35)';
  c.beginPath();
  ellipsePath(c, x - 1, y + 1, rx * 0.5, ry * 0.45);
  c.fill();
}

export interface FaceOpts {
  face: FaceName;
  style: FaceStyle;
  time: number;
  /** Which way the eyes look, -1..1 (mostly forward). */
  look?: number;
}

/** Eyes, brows, mouth and extras for one of the eight expressions. */
export function drawFeatures(c: Ctx, o: FaceOpts): void {
  const { face, time } = o;
  const look = o.look ?? 0.5;
  const ex1 = 8; // near eye
  const ex2 = 25; // far eye, smaller
  const ey = -7;
  const my = MOUTH.y;
  const mx = MOUTH.x;

  // blush for the soft faces; full cheeks bulge out for chewing and stuffed
  if (face === 'chewing') cheek(c, o.style, 17, 19, 17, 14);
  else if (face === 'stuffed') cheek(c, o.style, 15, 21, 15, 12);
  else if (face === 'victorious') {
    c.fillStyle = 'rgba(232,69,44,0.35)';
    c.beginPath();
    ellipsePath(c, 12, 14, 8, 5);
    c.fill();
  }

  switch (face) {
    case 'idle':
      eye(c, ex1, ey, 6.2, 7.2, look);
      eye(c, ex2, ey, 4.6, 7, look);
      brow(c, ex1, ey - 13, 7, 0.5);
      brow(c, ex2, ey - 13, 5.5, 0.8);
      c.beginPath();
      c.moveTo(mx - 7, my - 1);
      c.quadraticCurveTo(mx + 2, my + 7, mx + 9, my - 2);
      c.lineWidth = LINE * 0.9;
      c.strokeStyle = INK;
      c.lineCap = 'round';
      c.stroke();
      break;

    case 'focused':
      // narrowed eyes, brows down and in, small determined mouth
      eye(c, ex1, ey + 1, 6.4, 4.2, look + 0.3);
      eye(c, ex2, ey + 1, 4.8, 4.2, look + 0.3);
      brow(c, ex1, ey - 8, 8, -3.2, 5);
      brow(c, ex2, ey - 8, 6, -3.8, 5);
      c.beginPath();
      c.moveTo(mx - 6, my + 1);
      c.quadraticCurveTo(mx + 2, my - 1, mx + 9, my + 2);
      c.lineWidth = LINE;
      c.strokeStyle = INK;
      c.lineCap = 'round';
      c.stroke();
      // tiny tongue tip of concentration
      shape(c, () => ellipsePath(c, mx + 4, my + 4.4, 3.4, 2.4), '#f0785f', LINE * 0.5);
      break;

    case 'scared':
      eye(c, ex1, ey - 1, 7.6, 10.4, look - 0.2);
      eye(c, ex2, ey - 1, 5.6, 9.4, look - 0.2);
      c.fillStyle = INK;
      for (const x of [ex1, ex2]) {
        c.beginPath();
        ellipsePath(c, x + 1.5, -6, 2.1, 2.4);
        c.fill();
      }
      brow(c, ex1, ey - 19, 7, 3.4);
      brow(c, ex2, ey - 18, 5.5, 3.2);
      c.beginPath();
      c.moveTo(mx - 6, my + 2);
      c.bezierCurveTo(mx - 3, my - 3, mx, my + 6, mx + 3, my + 1);
      c.bezierCurveTo(mx + 5, my - 3, mx + 7, my + 4, mx + 9, my);
      c.lineWidth = LINE * 0.9;
      c.strokeStyle = INK;
      c.stroke();
      sweat(c, -24 + Math.sin(time * 9), -22 + ((time * 14) % 4), 1.4);
      sweat(c, 40, -26, 1.1);
      break;

    case 'wide':
      // mouth wide open, ready to receive; eyes bright and fixed on the food
      eye(c, ex1, ey, 6.4, 8, look + 0.3);
      eye(c, ex2, ey, 4.8, 7.6, look + 0.3);
      brow(c, ex1, ey - 14, 7, 2.2);
      brow(c, ex2, ey - 14, 5.5, 2.4);
      teethMouth(c, mx + 1, my + 2, 10, 14);
      break;

    case 'chewing': {
      // cheeks full, eyes closed and content, crumbs and chew marks
      closedEye(c, ex1, ey + 1, 6.4, false);
      closedEye(c, ex2, ey + 1, 4.8, false);
      brow(c, ex1, ey - 10, 7, 0.4);
      brow(c, ex2, ey - 10, 5.5, 0.7);
      const t = Math.sin(time * 22);
      c.beginPath();
      c.moveTo(mx - 6, my + 1);
      c.quadraticCurveTo(mx + 3, my + 4 + t * 2.4, mx + 10, my);
      c.lineWidth = LINE * 0.9;
      c.strokeStyle = INK;
      c.lineCap = 'round';
      c.stroke();
      c.strokeStyle = INK;
      c.lineWidth = 2.4;
      for (const k of [0, 1]) {
        c.beginPath();
        c.arc(22 + k * 4, 22, 9 + k * 4, -0.5, 0.6);
        c.stroke();
      }
      c.fillStyle = PAL.injera;
      c.beginPath();
      ellipsePath(c, mx + 8, my + 8, 2, 1.5);
      c.fill();
      break;
    }

    case 'messy':
      // sauce all over, one eye squeezed shut, laughing it off
      closedEye(c, ex1, ey + 1, 6.4, true);
      eye(c, ex2, ey, 4.8, 7.6, look);
      brow(c, ex1, ey - 12, 7, 1.4);
      brow(c, ex2, ey - 14, 5.5, 2.4);
      teethMouth(c, mx, my + 1, 9, 8);
      c.fillStyle = PAL.wot;
      for (const [x, y, rx, ry, r] of [
        [10, 16, 9, 5, 0.3],
        [30, -16, 6, 4, -0.4],
        [-4, 26, 6, 4, 0.1],
        [37, 14, 4, 3, 0],
      ] as const) {
        c.beginPath();
        ellipsePath(c, x, y, rx, ry, r);
        c.fill();
        inkStroke(c, 1.8);
      }
      c.fillStyle = PAL.kik;
      c.beginPath();
      ellipsePath(c, 16, -22, 3.4, 2.6, 0.5);
      c.fill();
      inkStroke(c, 1.6);
      break;

    case 'victorious':
      // proud grin, eyes shut in joy, sparkles
      closedEye(c, ex1, ey + 2, 6.4, true);
      closedEye(c, ex2, ey + 2, 4.8, true);
      brow(c, ex1, ey - 12, 7, 1.8);
      brow(c, ex2, ey - 12, 5.5, 2);
      shape(
        c,
        () => {
          c.moveTo(mx - 10, my - 4);
          c.quadraticCurveTo(mx + 1, my + 2, mx + 12, my - 4);
          c.quadraticCurveTo(mx + 9, my + 16, mx + 1, my + 16);
          c.quadraticCurveTo(mx - 8, my + 16, mx - 10, my - 4);
        },
        '#5a100e',
        LINE * 0.9,
      );
      c.save();
      c.beginPath();
      c.moveTo(mx - 10, my - 4);
      c.quadraticCurveTo(mx + 1, my + 2, mx + 12, my - 4);
      c.lineTo(mx + 12, my - 7);
      c.lineTo(mx - 10, my - 7);
      c.closePath();
      c.fillStyle = '#fffdf5';
      c.fill();
      c.restore();
      sparkle(c, -26 + Math.sin(time * 5) * 2, -40, 6);
      sparkle(c, 44, -26, 5);
      break;

    case 'stuffed':
      // completely stuffed: heavy lids, round cheeks, a small groan, a bead of sweat
      eye(c, ex1, ey + 2, 6.2, 6.4, -0.1);
      eye(c, ex2, ey + 2, 4.6, 6.2, -0.1);
      // heavy lids over the top half of each eye
      c.fillStyle = o.style.skin;
      for (const [x, rx] of [[ex1, 6.6], [ex2, 5]] as const) {
        c.beginPath();
        c.moveTo(x - rx - 0.6, ey + 2);
        c.lineTo(x - rx - 0.6, ey - 6);
        c.lineTo(x + rx + 0.6, ey - 6);
        c.lineTo(x + rx + 0.6, ey + 2);
        c.closePath();
        c.fill();
        c.beginPath();
        c.moveTo(x - rx - 0.8, ey + 2);
        c.lineTo(x + rx + 0.8, ey + 2);
        c.lineWidth = LINE * 0.8;
        c.strokeStyle = INK;
        c.stroke();
      }
      brow(c, ex1, ey - 12, 7, 2.6, 4);
      brow(c, ex2, ey - 12, 5.5, 2.2, 4);
      // a little burp puff
      for (const [dx, dy, r] of [[18, -2 - Math.sin(time * 4) * 2, 4.2], [26, -9 - Math.sin(time * 4 + 1) * 2, 3]] as const) {
        shape(c, () => ellipsePath(c, mx + dx, my + dy, r, r), '#fffdf5', LINE * 0.6);
      }
      c.beginPath();
      c.moveTo(mx - 7, my + 2);
      c.bezierCurveTo(mx - 3, my - 3, mx, my + 6, mx + 4, my + 1);
      c.bezierCurveTo(mx + 6, my - 2, mx + 8, my + 3, mx + 10, my);
      c.lineWidth = LINE * 0.9;
      c.strokeStyle = INK;
      c.lineCap = 'round';
      c.stroke();
      sweat(c, -26, -20, 1.4);
      break;
  }
}

/** All eight, for the art sheet and the renderer. */
export const FACES: FaceName[] = ['idle', 'focused', 'scared', 'wide', 'chewing', 'messy', 'victorious', 'stuffed'];
