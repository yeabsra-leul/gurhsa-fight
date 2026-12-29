import { makeArm, type ArmStyle } from './arm';
import { INK, LINE, PAL, clamp, ellipsePath, inkStroke, lerp, pt, shape, shaded, smoothClosed, smoothOpen, type Ctx, type Pt } from './draw';
import { MOUTH, drawFeatures, drawHeadBase, type FaceStyle } from './face';
import type { CharacterAnchors, CharacterPart, CharacterProps } from './parts';
import { FLOOR_Y, bellyBulge, posture, stoolPath, type Posture, type RigDims } from './rig';

// --------------------------------------------------------------------------- shared helpers
function line(c: Ctx, a: Pt, b: Pt, w: number, color: string): void {
  c.beginPath();
  c.moveTo(a.x, a.y);
  c.lineTo(b.x, b.y);
  c.lineCap = 'round';
  c.lineWidth = w;
  c.strokeStyle = color;
  c.stroke();
}

function drawStool(c: Ctx): void {
  const { seat, legs } = stoolPath();
  for (const [a, b] of legs) {
    line(c, a, b, 10 + LINE, INK);
    line(c, a, b, 10 - 1, PAL.woodShade);
    line(c, pt(a.x - 1.5, a.y), pt(b.x - 1.5, b.y), 4, PAL.wood);
  }
  shaded(c, () => smoothClosed(c, [seat[0], pt(-4, 22), seat[1], seat[2], pt(-4, 39), seat[3]]), PAL.wood, PAL.woodShade, 4, LINE);
  // a pale grain line so the stool reads as wood
  c.strokeStyle = PAL.woodShade;
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(-30, 31);
  c.quadraticCurveTo(-4, 28, 26, 31);
  c.stroke();
}

interface TorsoWidths {
  backSh: number;
  frontSh: number;
  backCh: number;
  frontCh: number;
  backWa: number;
  frontWa: number;
}

function torso(po: Posture, w0: TorsoWidths, bulge: number): { outline: Pt[]; front: Pt[] } {
  const k = po.wScale;
  const w: TorsoWidths = { backSh: w0.backSh * k, frontSh: w0.frontSh * k, backCh: w0.backCh * k, frontCh: w0.frontCh * k, backWa: w0.backWa * k, frontWa: w0.frontWa * k };
  const S = po.S;
  const at = po.at;
  const F3 = at(0.92 * S, w.frontSh);
  const F2 = at(0.7 * S, w.frontCh + bulge * 0.3);
  const F1 = at(0.42 * S, w.frontWa + bulge);
  const F0p = at(0.2 * S, w.frontWa * 0.95 + bulge * 1.02);
  const F0 = at(0, w.frontWa * 0.85 + bulge * 0.55);
  const outline = [
    at(0, -w.backWa * 0.95),
    at(0.3 * S, -w.backWa),
    at(0.62 * S, -w.backCh),
    at(0.92 * S, -w.backSh),
    at(1.0 * S, -w.backSh * 0.55),
    at(1.03 * S, w.frontSh * 0.3),
    F3,
    F2,
    F1,
    F0p,
    F0,
  ];
  return { outline, front: [F3, F2, F1, F0p, F0] };
}

function neck(c: Ctx, po: Posture, skin: string, shade: string, width: number): void {
  const a = po.at(po.S * 0.94, 2);
  const b = pt(po.headC.x - Math.sin(po.headAngle) * 6, po.headC.y + 14);
  line(c, a, b, width + LINE, INK);
  line(c, a, b, width - 0.5, shade);
  line(c, pt(a.x - 2, a.y), pt(b.x - 2, b.y), width - 6, skin);
}

function withHead(c: Ctx, po: Posture, fn: () => void): void {
  c.save();
  c.translate(po.headC.x, po.headC.y);
  c.rotate(po.headAngle);
  fn();
  c.restore();
}

function mouthAnchor(po: Posture): Pt {
  const mx = MOUTH.x;
  const my = MOUTH.y;
  const ca = Math.cos(po.headAngle);
  const sa = Math.sin(po.headAngle);
  return pt(po.headC.x + mx * ca - my * sa, po.headC.y + mx * sa + my * ca);
}

// --------------------------------------------------------------------------- SELAM
const SELAM_DIMS: RigDims = { spine: 92, neck: 15, headR: 36 };
const SELAM_SKIN = '#a4683f';
const SELAM_SHADE = '#875230';
const HAIR = '#22130f';
const HAIR_LINE = '#5b382b';
const SELAM_FACE: FaceStyle = { skin: SELAM_SKIN, skinShade: SELAM_SHADE, lashes: true };
const SELAM_W: TorsoWidths = { backSh: 20, frontSh: 22, backCh: 22, frontCh: 25, backWa: 19, frontWa: 20 };
const KEMIS = PAL.cream;
const KEMIS_SHADE = PAL.creamShade;
const TIBEB_S = [PAL.red, PAL.gold, PAL.green];

function tibebAlong(c: Ctx, front: Pt[], stripes: string[], margin: number, each: number, base: string): void {
  // coloured bands running down the front edge, clipped to the garment by the caller
  const n = stripes.length;
  for (let i = n - 1; i >= 0; i--) {
    c.beginPath();
    smoothOpen(c, front);
    c.lineWidth = 2 * (margin + each * (i + 1));
    c.strokeStyle = stripes[i];
    c.lineCap = 'butt';
    c.stroke();
  }
  c.beginPath();
  smoothOpen(c, front);
  c.lineWidth = 2 * margin;
  c.strokeStyle = base;
  c.stroke();
}

function selamHair(c: Ctx): void {
  // volume gathered at the back of the head
  shape(c, () => ellipsePath(c, -26, -14, 24, 26, 0.25), HAIR, LINE);
  shape(c, () => ellipsePath(c, -6, -30, 30, 12, -0.1), HAIR, LINE * 0.01);
}

function selamBraids(c: Ctx, po: Posture, time: number): void {
  c.save();
  c.translate(po.headC.x, po.headC.y);
  c.rotate(po.headAngle);
  c.translate(-28, 8);
  c.rotate(-po.headAngle - po.th * 0.2); // braids hang with gravity, not with the head tilt
  const braids: [number, number, number][] = [
    [-0.34, 66, 0],
    [-0.08, 78, 1],
    [0.2, 60, 2],
  ];
  for (const [ang, len, k] of braids) {
    c.save();
    c.rotate(ang + Math.sin(time * 1.8 + k) * 0.03);
    const n = Math.round(len / 9);
    // plait: alternating lobes, tip tied with a gold bead
    for (let i = n; i >= 0; i--) {
      const y = i * 9;
      const x = (i % 2 ? 1.6 : -1.6) * (1 - i / (n * 1.4));
      shape(c, () => ellipsePath(c, x, y, 6.2 - i * 0.12, 6.2), HAIR, LINE * 0.7);
      c.strokeStyle = HAIR_LINE;
      c.lineWidth = 1.6;
      c.beginPath();
      c.moveTo(x - 3.2, y - 2.4);
      c.lineTo(x + 3.2, y + 2.4);
      c.stroke();
    }
    shape(c, () => ellipsePath(c, 0, n * 9 + 7, 3.6, 3.6), PAL.gold, LINE * 0.6);
    c.restore();
  }
  c.restore();
}

function selamHairFront(c: Ctx): void {
  // braided-back cap: shuruba lines sweep from the hairline to the crown
  shape(
    c,
    () => {
      smoothClosed(c, [pt(34, -18), pt(26, -33), pt(4, -41), pt(-22, -36), pt(-38, -12), pt(-32, 2), pt(-22, -10), pt(-8, -21), pt(10, -24), pt(26, -22)]);
    },
    HAIR,
    LINE,
  );
  c.save();
  c.strokeStyle = HAIR_LINE;
  c.lineWidth = 2.4;
  c.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    const x0 = 28 - i * 7;
    const y0 = -24 - i * 1.1;
    c.beginPath();
    c.moveTo(x0, y0);
    c.quadraticCurveTo(x0 - 20, -37 + i * 1.5, -28 + i * 1.2, -22 + i * 3.2);
    c.stroke();
  }
  c.restore();
  // loose baby hairs at the temple
  c.strokeStyle = HAIR;
  c.lineWidth = 2.6;
  c.beginPath();
  c.moveTo(30, -17);
  c.quadraticCurveTo(33, -9, 31, -3);
  c.stroke();
}

function selamEarring(c: Ctx): void {
  c.beginPath();
  c.arc(-12, 19, 6.4, 0, Math.PI * 2);
  c.lineWidth = 5.4;
  c.strokeStyle = INK;
  c.stroke();
  c.lineWidth = 2.6;
  c.strokeStyle = PAL.gold;
  c.stroke();
  shape(c, () => ellipsePath(c, -12, 26.5, 2.8, 2.8), PAL.gold, LINE * 0.55);
}

function drawSelamHead(c: Ctx, po: Posture, p: CharacterProps): void {
  withHead(c, po, () => {
    selamHair(c);
    drawHeadBase(c, SELAM_FACE, p.face);
    drawFeatures(c, { face: p.face, style: SELAM_FACE, time: p.time });
    // lashes
    c.strokeStyle = INK;
    c.lineWidth = 2.6;
    c.lineCap = 'round';
    for (const [x, y] of [[13.5, -12], [29, -12]] as const) {
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + 3.4, y - 3);
      c.stroke();
    }
    selamHairFront(c);
    selamEarring(c);
  });
}

function drawSelamTorso(c: Ctx, po: Posture, belly: number): void {
  const bulge = bellyBulge(belly) * 1.6; // her near arm crosses the belly, so it has to stick out further to read
  const { outline, front } = torso(po, SELAM_W, bulge);
  shaded(c, () => smoothClosed(c, outline), KEMIS, KEMIS_SHADE, 5, LINE);
  c.save();
  c.beginPath();
  smoothClosed(c, outline);
  c.clip();
  // tibeb panel running down the front of the kemis
  tibebAlong(c, front, TIBEB_S, 5, 3.6, KEMIS);
  // collar: a coloured band round the neck
  const nb = po.at(po.S * 0.99, 2);
  c.beginPath();
  c.ellipse(nb.x, nb.y, 17, 8, po.th + 0.1, 0, Math.PI * 2);
  c.lineWidth = 7;
  c.strokeStyle = PAL.red;
  c.stroke();
  c.lineWidth = 2.6;
  c.strokeStyle = PAL.gold;
  c.stroke();
  c.restore();
  c.beginPath();
  smoothClosed(c, outline);
  inkStroke(c, LINE);
  // strained fabric at the bigger belly stages
  if (belly >= 70) {
    c.strokeStyle = KEMIS_SHADE;
    c.lineWidth = 2.4;
    c.lineCap = 'round';
    const a = po.at(po.S * 0.4, 10 + bulge * 0.4);
    for (let i = 0; i < 3; i++) {
      c.beginPath();
      c.moveTo(a.x + po.F.x * i * 3 + po.U.x * (i * 6 - 6), a.y + po.F.y * i * 3 + po.U.y * (i * 6 - 6));
      c.quadraticCurveTo(a.x + po.F.x * (10 + i * 3), a.y + po.F.y * (10 + i * 3) + po.U.y * (i * 6 - 4), a.x + po.F.x * (22 + bulge * 0.3), a.y + po.F.y * (22 + bulge * 0.3) + po.U.y * (i * 6 - 9));
      c.stroke();
    }
  }
}

function selamSkirt(c: Ctx): void {
  const hemY = FLOOR_Y - 6;
  const pts: Pt[] = [pt(-30, -2), pt(0, -14), pt(40, -15), pt(78, -9), pt(92, 26), pt(100, hemY), pt(-30, hemY), pt(-36, 42)];
  // feet first, so the hem covers the ankles
  shaded(c, () => ellipsePath(c, 104, FLOOR_Y - 2, 15, 7), SELAM_SKIN, SELAM_SHADE, 3, LINE * 0.9);
  shaded(c, () => smoothClosed(c, [pts[0], pts[1], pts[2], pts[3], pt(88, 8), pts[4], pts[5], pts[6], pts[7]]), KEMIS, KEMIS_SHADE, 6, LINE);
  c.save();
  c.beginPath();
  smoothClosed(c, [pts[0], pts[1], pts[2], pts[3], pt(88, 8), pts[4], pts[5], pts[6], pts[7]]);
  c.clip();
  // hem tibeb
  for (const [i, col] of TIBEB_S.entries()) {
    c.fillStyle = col;
    c.fillRect(-60, hemY - 7 - (2 - i) * 6.2, 190, 6.2);
  }
  // soft folds
  c.strokeStyle = KEMIS_SHADE;
  c.lineWidth = 2.6;
  c.lineCap = 'round';
  for (const [x0, x1] of [[20, 14], [52, 58], [80, 90]] as const) {
    c.beginPath();
    c.moveTo(x0, -8);
    c.quadraticCurveTo((x0 + x1) / 2 + 6, 40, x1, hemY - 24);
    c.stroke();
  }
  c.restore();
  c.beginPath();
  smoothClosed(c, [pts[0], pts[1], pts[2], pts[3], pt(88, 8), pts[4], pts[5], pts[6], pts[7]]);
  inkStroke(c, LINE);
}

const SELAM_ARM: ArmStyle = {
  skin: SELAM_SKIN,
  skinShade: SELAM_SHADE,
  sleeve: KEMIS,
  sleeveShade: KEMIS_SHADE,
  cuff: TIBEB_S,
  upper: 62,
  fore: 60,
  sleeveEnd: 0.42,
  shoulderW: 24,
};

export const selam: CharacterPart = {
  id: 'selam',
  name: 'Selam',
  facing: 1,
  handView: 'back',
  armBehindTorso: false,
  arm: SELAM_ARM,
  anchors(p): CharacterAnchors {
    const po = posture(p.crouch, SELAM_DIMS);
    return { shoulder: po.at(po.S * 0.9, 5), mouth: mouthAnchor(po), head: po.headC, restWrist: po.at(po.S * 0.44, SELAM_W.frontWa * po.wScale + bellyBulge(p.belly) * 1.6 + 7) };
  },
  drawBehind(c) {
    drawStool(c);
    selamSkirt(c);
  },
  drawBody(c, p) {
    const po = posture(p.crouch, SELAM_DIMS);
    selamBraids(c, po, p.time);
    neck(c, po, SELAM_SKIN, SELAM_SHADE, 17);
    drawSelamTorso(c, po, p.belly);
    drawSelamHead(c, po, p);
  },
  drawFront() {
    /* her feeding arm is the near one: nothing sits in front of it */
  },
};

// --------------------------------------------------------------------------- DAWIT
const DAWIT_DIMS: RigDims = { spine: 96, neck: 13, headR: 37 };
const DAWIT_SKIN = '#8a5230';
const DAWIT_SHADE = '#6f3f23';
const DAWIT_FACE: FaceStyle = { skin: DAWIT_SKIN, skinShade: DAWIT_SHADE, lashes: false };
const DAWIT_W: TorsoWidths = { backSh: 31, frontSh: 33, backCh: 32, frontCh: 35, backWa: 28, frontWa: 29 };
const SHIRT = '#fffdf6';
const SHIRT_SHADE = '#ddd6c4';
const NETELA = '#ece2c4';
const NETELA_SHADE = '#cdbf98';
const TIBEB_D = [PAL.teal, PAL.gold, PAL.teal];
const TROUSERS = '#6a4b3a';
const TROUSERS_SHADE = '#4a3225';
const BEARD = '#1f120e';

function dawitLegs(c: Ctx): void {
  const hemY = FLOOR_Y - 8;
  // shoe, then shin, then thigh
  shaded(c, () => smoothClosed(c, [pt(76, FLOOR_Y - 12), pt(100, FLOOR_Y - 10), pt(116, FLOOR_Y - 2), pt(110, FLOOR_Y + 3), pt(74, FLOOR_Y + 3)]), '#3b2a22', '#26190f', 3, LINE);
  shaded(c, () => polygon4(c, [pt(66, 16), pt(92, 12), pt(98, hemY), pt(72, hemY)]), TROUSERS, TROUSERS_SHADE, 4, LINE);
  shaded(
    c,
    () => smoothClosed(c, [pt(-28, -6), pt(8, -20), pt(60, -20), pt(88, -10), pt(92, 14), pt(70, 26), pt(10, 30), pt(-28, 24)]),
    TROUSERS,
    TROUSERS_SHADE,
    5,
    LINE,
  );
  c.strokeStyle = TROUSERS_SHADE;
  c.lineWidth = 2.4;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(50, -12);
  c.quadraticCurveTo(70, -4, 82, 8);
  c.stroke();
}
function polygon4(c: Ctx, p: Pt[]): void {
  c.moveTo(p[0].x, p[0].y);
  for (const q of p.slice(1)) c.lineTo(q.x, q.y);
  c.closePath();
}

function dawitShirtAndNetela(c: Ctx, po: Posture, belly: number): void {
  const bulge = bellyBulge(belly);
  const { outline, front } = torso(po, DAWIT_W, bulge);
  shaded(c, () => smoothClosed(c, outline), SHIRT, SHIRT_SHADE, 5, LINE);
  // collar + buttons
  const nb = po.at(po.S * 0.99, 4);
  for (const s of [-1, 1]) {
    shape(
      c,
      () => {
        c.moveTo(nb.x, nb.y);
        c.lineTo(nb.x + po.F.x * s * 16 - po.U.x * 14, nb.y + po.F.y * s * 16 - po.U.y * 14);
        c.lineTo(nb.x + po.F.x * s * 4 - po.U.x * 20, nb.y + po.F.y * s * 4 - po.U.y * 20);
        c.closePath();
      },
      SHIRT,
      LINE * 0.8,
    );
  }
  for (let i = 0; i < 4; i++) {
    const b = po.at(po.S * (0.82 - i * 0.17), DAWIT_W.frontCh - 5 + (i > 1 ? bulge * (i - 1) * 0.35 : 0));
    shape(c, () => ellipsePath(c, b.x, b.y, 2.3, 2.3), '#fff', LINE * 0.5);
  }
  // strained buttons: wrinkles pulling at the bigger belly stages
  if (belly >= 70) {
    c.strokeStyle = SHIRT_SHADE;
    c.lineWidth = 2.4;
    c.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const a = po.at(po.S * (0.5 - i * 0.12), DAWIT_W.frontWa + bulge - 4);
      c.beginPath();
      c.moveTo(a.x, a.y);
      c.lineTo(a.x - po.F.x * 14 + po.U.x * 3, a.y - po.F.y * 14 + po.U.y * 3);
      c.stroke();
    }
  }
  // netela: thin cotton shawl over both shoulders. A cape over the shoulders, and the two ends hang down
  // the front with the tibeb border running along them.
  const S = po.S;
  const at = po.at;
  const cape = [
    at(0.58 * S, -DAWIT_W.backCh - 2),
    at(0.92 * S, -DAWIT_W.backSh - 4),
    at(1.05 * S, 0),
    at(0.96 * S, DAWIT_W.frontSh + 3),
    at(0.74 * S, DAWIT_W.frontCh + 5),
    at(0.52 * S, DAWIT_W.frontCh - 8),
    at(0.5 * S, -8),
  ];
  const hangFront = [at(0.96 * S, DAWIT_W.frontSh + 3), at(0.72 * S, DAWIT_W.frontCh + 4), at(0.44 * S, DAWIT_W.frontWa + bulge + 3), at(0.2 * S, DAWIT_W.frontWa * 0.95 + bulge * 0.85 + 2)];
  shaded(c, () => smoothClosed(c, cape), NETELA, NETELA_SHADE, 4, LINE);
  c.save();
  c.beginPath();
  smoothClosed(c, outline);
  c.clip();
  // the front end: a netela-coloured band down the front, border stripes inside it
  c.beginPath();
  smoothOpen(c, hangFront);
  c.lineWidth = 2 * 19;
  c.strokeStyle = NETELA;
  c.lineCap = 'butt';
  c.stroke();
  tibebAlong(c, hangFront, TIBEB_D, 20, 4.6, NETELA);
  c.restore();
  // re-ink where the band meets the shirt and keep the cape on top
  c.beginPath();
  smoothOpen(c, front);
  inkStroke(c, LINE);
  shaded(c, () => smoothClosed(c, cape), NETELA, NETELA_SHADE, 4, LINE);
  c.save();
  c.beginPath();
  smoothClosed(c, cape);
  c.clip();
  const lower = [cape[6], cape[5], cape[4]];
  for (const [w, col] of [[26, TIBEB_D[0]], [17, TIBEB_D[1]], [8, TIBEB_D[2]]] as const) {
    c.beginPath();
    smoothOpen(c, lower);
    c.lineWidth = w;
    c.lineCap = 'butt';
    c.strokeStyle = col;
    c.stroke();
  }
  c.beginPath();
  smoothOpen(c, lower);
  c.lineWidth = 2 * 5;
  c.strokeStyle = NETELA;
  c.stroke();
  c.restore();
  c.beginPath();
  smoothClosed(c, cape);
  inkStroke(c, LINE);
  // soft fold lines in the cape
  c.strokeStyle = NETELA_SHADE;
  c.lineWidth = 2.2;
  c.lineCap = 'round';
  for (const k of [-0.5, 0.2]) {
    const a = at(0.98 * S, k * 20);
    const b = at(0.62 * S, k * 26 + 4);
    c.beginPath();
    c.moveTo(a.x, a.y);
    c.quadraticCurveTo((a.x + b.x) / 2 + po.F.x * 4, (a.y + b.y) / 2 + po.F.y * 4, b.x, b.y);
    c.stroke();
  }
}

function dawitHair(c: Ctx): void {
  shape(
    c,
    () => smoothClosed(c, [pt(35, -16), pt(29, -31), pt(8, -40), pt(-18, -37), pt(-37, -15), pt(-34, -1), pt(-22, -12), pt(-6, -20), pt(14, -23), pt(30, -20)]),
    HAIR,
    LINE,
  );
  // short curly texture
  c.fillStyle = HAIR_LINE;
  for (const [x, y] of [[8, -33], [-8, -34], [-22, -28], [20, -29], [-30, -16]] as const) {
    c.beginPath();
    ellipsePath(c, x, y, 3.4, 2);
    c.fill();
  }
  // sideburn
  shape(c, () => smoothClosed(c, [pt(-24, -8), pt(-16, -8), pt(-15, 8), pt(-22, 12)]), HAIR, LINE * 0.7);
}

function dawitBeard(c: Ctx, face: string): void {
  // trimmed: a neat band along the jaw and a short moustache, leaving the mouth clear
  const open = face === 'wide' ? 4 : 0;
  shape(
    c,
    () =>
      smoothClosed(c, [
        pt(-21, 4),
        pt(-30, 18),
        pt(-14, 34),
        pt(8, 40 + open),
        pt(24, 36 + open),
        pt(36, 24),
        pt(33, 29),
        pt(22, 31 + open * 1.5),
        pt(4, 33 + open * 1.5),
        pt(-14, 24),
        pt(-18, 10),
      ]),
    BEARD,
    LINE * 0.9,
  );
  shape(c, () => smoothClosed(c, [pt(17, 10.5), pt(28, 9.5), pt(37, 14), pt(28, 14.5), pt(18, 14)]), BEARD, LINE * 0.7);
}

function drawDawitHead(c: Ctx, po: Posture, p: CharacterProps): void {
  withHead(c, po, () => {
    drawHeadBase(c, DAWIT_FACE, p.face);
    dawitBeard(c, p.face);
    // a patch of bare skin round the mouth so it stands out of the beard, even tiny
    c.fillStyle = DAWIT_SKIN;
    c.beginPath();
    ellipsePath(c, MOUTH.x + 1, MOUTH.y - 1, 15, 13);
    c.fill();
    drawFeatures(c, { face: p.face, style: DAWIT_FACE, time: p.time });
    dawitHair(c);
  });
}

const DAWIT_ARM: ArmStyle = {
  skin: DAWIT_SKIN,
  skinShade: DAWIT_SHADE,
  sleeve: SHIRT,
  sleeveShade: SHIRT_SHADE,
  cuff: [],
  upper: 66,
  fore: 64,
  sleeveEnd: 0.45,
  shoulderW: 27,
};

// his near (left) arm is wrapped in the netela and rests along his thigh: a soft drape with a tibeb border
const nearArm = makeArm({
  ...DAWIT_ARM,
  sleeve: NETELA,
  sleeveShade: NETELA_SHADE,
  cuff: [PAL.teal, PAL.gold, PAL.teal],
  sleeveEnd: 0.98,
  upper: 60,
  fore: 54,
  shoulderW: 25,
});

export const dawit: CharacterPart = {
  id: 'dawit',
  name: 'Dawit',
  facing: -1,
  handView: 'palm',
  armBehindTorso: true,
  arm: DAWIT_ARM,
  anchors(p): CharacterAnchors {
    const po = posture(p.crouch, DAWIT_DIMS);
    return { shoulder: po.at(po.S * 0.9, -3), mouth: mouthAnchor(po), head: po.headC, restWrist: pt(86 + 18 * p.crouch, -34 + 26 * p.crouch) };
  },
  drawBehind(c) {
    drawStool(c);
    dawitLegs(c);
  },
  drawBody(c, p) {
    const po = posture(p.crouch, DAWIT_DIMS);
    neck(c, po, DAWIT_SKIN, DAWIT_SHADE, 20);
    dawitShirtAndNetela(c, po, p.belly);
    drawDawitHead(c, po, p);
  },
  drawFront(c, p) {
    const po = posture(p.crouch, DAWIT_DIMS);
    const sh = po.at(po.S * 0.86, 4);
    nearArm.draw(c, { shoulder: sh, wrist: pt(50, -4), bend: 1 });
  },
};

void clamp;
void lerp;
