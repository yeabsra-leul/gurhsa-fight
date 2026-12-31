/**
 * Canvas drawing PORTED from reference/prototype-v2.html (the approved art). The shape numbers, colors
 * and line widths are the prototype's; only what TypeScript and "read core state" needed is changed:
 *  - the prototype's globals (c, W, top, time, P) are module variables set by drawScene();
 *  - P[i] is a PlayerView built from the core's PlayerState by viewOf() (1 core y unit = 1 logical px);
 *  - no screen shake, crumbs or DOM bars (those belong to the prototype's game loop, not to the art).
 */
import { RULES, type PlayerState, type Rules } from '@gursha/core';

export interface PlayerView {
  s: 1 | -1; // direction faced
  y: number; // mouth height
  ch: number; // seconds charged
  arm: '' | 'out' | 'back';
  e: number; // arm travel 0..1
  sz: number; // size of the thrown gursha
  belly: number;
  chew: number; // seconds left
  mess: number; // seconds left
  burn: number; // seconds left
  golden: boolean;
  say: string;
  sayT: number;
}

const TPS = 60;

/**
 * Charge in ticks -> the prototype's "seconds charged" that its drawing code expects (full gursha at 1.6 s,
 * spill wobble from 1.7 s, spill at 2.3 s). Piecewise linear, so a variant with a different full or
 * overcharge time (grandma) still draws the gursha at the size it will be thrown at. Identical to
 * charge / 60 for the classic rules.
 */
export function artSeconds(charge: number, r: Rules): number {
  const f = r.chargeFullTicks;
  if (charge <= f) return (charge / f) * 1.6;
  return 1.6 + ((charge - f) / Math.max(1, r.overchargeTicks - f)) * 0.7;
}

/** Core state -> what the prototype's drawing code reads. windup and out both draw as "out". */
export function viewOf(p: PlayerState, i: 0 | 1, say = '', k = 1, rules: Rules = RULES): PlayerView {
  const flying = p.arm === 'out' || p.arm === 'windup';
  return {
    s: i ? -1 : 1,
    y: p.y,
    ch: p.arm === 'idle' ? artSeconds(p.charge, rules) : 0,
    arm: flying ? 'out' : p.arm === 'back' ? 'back' : '',
    // drawn at travel^k (k from the layout, see game/layout.ts); travel 1 is still exactly the mouth
    e: flying || p.arm === 'back' ? Math.pow(p.travel, k) : 0,
    sz: p.size,
    belly: (p.belly * 100) / rules.bellyMax, // the art's belly runs 0..100 whatever the variant
    chew: p.chew / TPS,
    mess: p.mess / TPS,
    burn: p.burn / TPS,
    golden: p.golden,
    say,
    sayT: say ? 99 : 0,
  };
}

const INK = '#2b1210';
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

let c: CanvasRenderingContext2D;
let W = 520;
let top = 0;
let time = 0;
let P: [PlayerView, PlayerView];
let theme: Theme = 'classic';
let grandma: 'away' | 'warn' | 'watch' = 'away';
let stains: [readonly Stain[], readonly Stain[]] = [[], []];

/** Where player i sits, and where their hand is at arm extension e: shared with the game's layout maths. */
export const playerX = (W: number, i: number) => W / 2 + (i ? 1 : -1) * Math.min(W * 0.34, 350);
export const foodRadius = (sz: number) => 20 + 17 * sz;
export const handXAt = (W: number, i: number, e: number, sz: number) => {
  const s = i ? -1 : 1;
  const a = playerX(W, i) + s * 84;
  const b = playerX(W, 1 - i) - s * (42 + 24 + 17 * sz);
  return a + (b - a) * e;
};
const px = (i: number) => playerX(W, i);
const hand = (i: number) => handXAt(W, i, P[i]!.e, P[i]!.sz);

const ell = (x: number, y: number, a: number, b: number, f: string, st = 5) => {
  c.beginPath();
  c.ellipse(x, y, a, b, 0, 0, 7);
  c.fillStyle = f;
  c.fill();
  if (st) {
    c.lineWidth = st;
    c.strokeStyle = INK;
    c.stroke();
  }
};
const path = (f: string, fn: () => void, st = 5) => {
  c.beginPath();
  fn();
  if (f) {
    c.fillStyle = f;
    c.fill();
  }
  if (st) {
    c.lineWidth = st;
    c.strokeStyle = INK;
    c.stroke();
  }
};

// A gursha: injera gathered around wot. Drawn facing right, centred on x,y.
function food(x: number, y: number, r: number) {
  c.save();
  c.translate(x, y);
  c.lineJoin = 'round';
  // wot spilling out of the front, lumpy
  const lumps = [
    [0.62, -0.42, 0.42],
    [0.92, -0.02, 0.4],
    [0.66, 0.38, 0.4],
    [0.5, 0, 0.5],
  ];
  for (const [a, b, q] of lumps) ell(a * r, b * r, q * r + 3, q * r + 3, INK, 0);
  for (const [a, b, q] of lumps) ell(a * r, b * r, q * r - 1.5, q * r - 1.5, theme === 'spicy' ? '#8f0f06' : '#c9301c', 0);
  ell(0.82 * r, -0.36 * r, 0.17 * r, 0.13 * r, '#f0b429', 0);
  ell(0.98 * r, 0.16 * r, 0.14 * r, 0.12 * r, '#f0b429', 0);
  ell(0.72 * r, 0.5 * r, 0.2 * r, 0.1 * r, '#4d8b31', 0);
  c.beginPath();
  c.ellipse(0.96 * r, -0.12 * r, 0.13 * r, 0.07 * r, -0.5, 0, 7);
  c.fillStyle = '#ff9a7d';
  c.fill();
  if (r > 27)
    path(
      '#c9301c',
      () => {
        c.moveTo(0.62 * r, 0.72 * r);
        c.quadraticCurveTo(0.62 * r, 1.22 * r, 0.74 * r, 1.24 * r);
        c.quadraticCurveTo(0.88 * r, 1.22 * r, 0.84 * r, 0.66 * r);
      },
      3,
    );
  // injera wrap, open at the front with a soft wavy lip
  const wrap = () => {
    c.moveTo(0.42 * r, -0.98 * r);
    c.bezierCurveTo(-0.3 * r, -1.15 * r, -1.05 * r, -0.75 * r, -1.08 * r, -0.02 * r);
    c.bezierCurveTo(-1.08 * r, 0.75 * r, -0.35 * r, 1.08 * r, 0.4 * r, 0.98 * r);
    c.quadraticCurveTo(0.72 * r, 0.86 * r, 0.46 * r, 0.62 * r);
    c.quadraticCurveTo(0.2 * r, 0.42 * r, 0.38 * r, 0.2 * r);
    c.quadraticCurveTo(0.56 * r, 0, 0.3 * r, -0.2 * r);
    c.quadraticCurveTo(0.14 * r, -0.42 * r, 0.42 * r, -0.58 * r);
    c.quadraticCurveTo(0.74 * r, -0.8 * r, 0.42 * r, -0.98 * r);
    c.closePath();
  };
  path('#e3c79b', wrap, 4.5);
  c.save();
  c.beginPath();
  wrap();
  c.clip();
  ell(-0.25 * r, 1.0 * r, 1.1 * r, 0.42 * r, '#c9a673', 0);
  for (const [a, b] of [
    [-0.1, -0.72],
    [-0.48, -0.5],
    [-0.05, -0.3],
    [-0.75, -0.12],
    [-0.35, -0.05],
    [0.08, 0.1],
    [-0.6, 0.3],
    [-0.12, 0.45],
    [0.2, 0.75],
    [-0.4, 0.72],
    [0.25, -0.82],
  ])
    ell(a * r, b * r, 0.065 * r + 0.6, 0.05 * r + 0.5, '#9c7746', 0);
  c.restore();
  c.restore();
}

// chunky cartoon finger: a rounded stroke with an outline
function finger(p: number[], w: number, k: string) {
  for (const [q, f] of [
    [w + 8, INK],
    [w, k],
  ] as [number, string][]) {
    c.beginPath();
    c.moveTo(p[0]!, p[1]!);
    c.quadraticCurveTo(p[2]!, p[3]!, p[4]!, p[5]!);
    c.lineCap = 'round';
    c.lineWidth = q;
    c.strokeStyle = f;
    c.stroke();
  }
  c.lineCap = 'butt';
}
const nail = (x: number, y: number, a: number) => {
  c.beginPath();
  c.ellipse(x, y, 3.6, 2.8, a, 0, 7);
  c.fillStyle = '#f3cfae';
  c.fill();
};
const foodR = (p: PlayerView) => 20 + 17 * (p.arm === 'out' ? p.sz : clamp(p.ch / 1.6, 0, 1));

// x,y is the palm. pose: 'hold' | 'open' | 'rest'
function drawHand(x: number, y: number, s: number, skin: string, sh: string, pose: 'hold' | 'open' | 'rest', r: number, wob: number) {
  c.save();
  c.translate(x, y);
  c.scale(s, 1);
  if (pose === 'hold') {
    const F = r + 17;
    finger([6, 12, F * 0.6, r + 16, F + r * 0.22, r * 0.92], 11, sh); // little finger, behind the food
    ell(0, 3, 22, 20, skin, 4.5);
    food(F + wob, 0, r);
    const tips = [
      [0.0, 0.5],
      [-0.1, 0.8],
      [-0.3, 1.04],
    ];
    for (let n = 2; n >= 0; n--) {
      const ex = F + tips[n]![0]! * r,
        ey = tips[n]![1]! * r + 2;
      finger([2, 7 + n * 4, F * 0.42, ey + 9, ex, ey], 11.5, skin);
      nail(ex + 1.5, ey - 0.5, -0.2);
    }
    const tx = F - 0.42 * r,
      ty = -0.66 * r;
    finger([0, -7, F * 0.3, -r * 0.9 - 6, tx, ty], 12.5, skin);
    nail(tx + 1.5, ty + 0.5, 0.4);
    ell(-3, 3, 16.5, 14.5, skin, 0);
  } else {
    const o = pose === 'open',
      f = o
        ? [
            [-0.62, 34],
            [-0.2, 40],
            [0.2, 38],
            [0.62, 31],
          ]
        : [
            [-0.02, 28],
            [0.24, 31],
            [0.5, 29],
            [0.78, 24],
          ];
    const t = o ? [-1.35, 30] : [-0.75, 25];
    finger(
      [0, -6, Math.cos(t[0]! - 0.35) * t[1]! * 0.7, -6 + Math.sin(t[0]! - 0.35) * t[1]! * 0.7, 4 + Math.cos(t[0]!) * t[1]!, -6 + Math.sin(t[0]!) * t[1]!],
      12.5,
      skin,
    );
    ell(0, 3, 22, 20, skin, 4.5);
    for (let n = 3; n >= 0; n--) {
      const [a, l] = f[n]!,
        by = -8 + n * 7,
        bend = o ? 0 : 0.32,
        ex = 12 + Math.cos(a! + bend) * l!,
        ey = by + Math.sin(a! + bend) * l!;
      finger([8, by, 12 + Math.cos(a!) * l! * 0.6, by + Math.sin(a!) * l! * 0.6, ex, ey], 11, skin);
    }
    ell(-1, 3, 17, 15, skin, 0);
  }
  c.restore();
}

/** Each mode's wall, wall stripe, floor and floor pattern. */
const PALETTE: Record<Theme, [string, string, string, string]> = {
  classic: ['#12766d', '#0f675f', '#b5382b', '#93281f'],
  spicy: ['#7a1810', '#66120c', '#3d1a14', '#5a2117'],
  holiday: ['#1d2a5e', '#182350', '#3f7a34', '#346a2b'],
  grandma: ['#a8713f', '#976235', '#6b4a63', '#573a51'],
};

const triangle = (f: string, x1: number, y1: number, x2: number, y2: number, x3: number, y3: number, st = 3) =>
  path(f, () => {
    c.moveTo(x1, y1);
    c.lineTo(x2, y2);
    c.lineTo(x3, y3);
    c.closePath();
  }, st);

function flame(x: number, y: number, h: number, phase: number) {
  const sway = Math.sin(time * 9 + phase) * h * 0.14;
  for (const [k, q] of [['#e8452c', 1], ['#ff9a2e', 0.68], ['#ffe27a', 0.36]] as [string, number][]) {
    const w = h * 0.34 * q;
    path(k, () => {
      c.moveTo(x - w, y);
      c.quadraticCurveTo(x - w * 1.2, y - h * q * 0.5, x + sway * q, y - h * q);
      c.quadraticCurveTo(x + w * 1.2, y - h * q * 0.5, x + w, y);
      c.quadraticCurveTo(x, y + w * 0.7, x - w, y);
    }, q === 1 ? 3 : 0);
  }
}

/** What is outside the window. Clipped to it. */
function view(m: number) {
  if (theme === 'classic') {
    ell(m + 22, 104, 24, 24, '#fff3c4', 0);
    path('#d9793b', () => {
      c.moveTo(m - 80, 190);
      c.lineTo(m - 80, 150);
      c.lineTo(m - 45, 128);
      c.lineTo(m - 15, 130);
      c.quadraticCurveTo(m + 20, 165, m + 80, 140);
      c.lineTo(m + 80, 190);
    }, 0);
  } else if (theme === 'spicy') {
    // the pot on the fire, steaming
    for (let n = -2; n <= 2; n++) flame(m + n * 22, 192, 34 + Math.sin(time * 7 + n * 2) * 8, n);
    path('#2b1210', () => c.roundRect(m - 42, 122, 84, 46, [6, 6, 34, 34]), 4);
    ell(m, 122, 46, 10, '#8f0f06', 4);
    for (let n = 0; n < 3; n++) {
      const t = (time * 0.6 + n / 3) % 1;
      c.globalAlpha = 0.5 * (1 - t);
      ell(m - 22 + n * 22 + Math.sin(time * 3 + n) * 7, 112 - t * 64, 9 + t * 12, 9 + t * 10, '#fff6df', 0);
      c.globalAlpha = 1;
    }
  } else if (theme === 'holiday') {
    // the bonfire under the stars
    for (const [x, y] of [[-48, 68], [-20, 92], [30, 62], [52, 100], [8, 52], [-55, 112]] as [number, number][])
      ell(m + x, y, 2 + Math.sin(time * 4 + x), 2 + Math.sin(time * 4 + x), '#fff3c4', 0);
    for (const n of [-2, -1, 0, 1, 2]) triangle('#6b3f1f', m + n * 17 - 5, 188, m + n * 3, 112, m + n * 17 + 5, 188);
    for (const n of [-1, 1, 0]) flame(m + n * 20, 168 - (n ? 0 : 14), n ? 46 : 70, n);
  } else {
    // grandma's garden
    ell(m - 50, 196, 70, 46, '#5d8a3a', 3);
    ell(m + 54, 200, 72, 56, '#4d7830', 3);
  }
}

function grandmaHead(m: number) {
  if (theme !== 'grandma' || grandma === 'away') return;
  const watch = grandma === 'watch';
  // she comes up from the sill: first the top of her head, then all of her
  const y = watch ? 120 : 172;
  path('#fff6df', () => {
    c.moveTo(m - 70, 200);
    c.quadraticCurveTo(m - 66, y - 66, m, y - 68);
    c.quadraticCurveTo(m + 66, y - 66, m + 70, 200);
    c.closePath();
  }, 4);
  ell(m, y, 40, 46, '#8a5230', 4);
  ell(m, y - 34, 36, 16, '#d9d4cc', 3);
  for (const s of [-1, 1]) {
    ell(m + s * 16, y - 6, 12, 12, '#fff', 4);
    ell(m + s * 16, y - 5, watch ? 5 : 3, watch ? 6 : 3, INK, 0);
    path('', () => {
      c.moveTo(m + s * 30, y - 28);
      c.lineTo(m + s * 5, y - (watch ? 19 : 26));
    }, 5);
  }
  path('', () => {
    c.moveTo(m - 4, y - 8);
    c.lineTo(m + 4, y - 8);
  }, 4);
  if (watch) ell(m, y + 22, 13, 9 + Math.sin(time * 22) * 4, '#5a100e', 4);
  else path('', () => c.arc(m, y + 30, 10, 3.6, 5.8), 4);
}

/** Hangings along the top of the wall, clear of the window. */
function hangings(m: number) {
  if (theme === 'classic' || theme === 'grandma') {
    for (const s of [-1, 1]) {
      const x = m + s * Math.min(W * 0.34, 350);
      if (theme === 'classic')
        for (const [r, k] of [[44, '#e8452c'], [33, '#ffc72e'], [22, '#fff6df'], [11, '#e8452c']] as [number, string][]) ell(x, 66, r, r, k, 3);
      else {
        // framed family photos
        path('#ffc72e', () => c.roundRect(x - 36, 26, 72, 84, 8), 4);
        path('#fff6df', () => c.roundRect(x - 26, 36, 52, 64, 4), 3);
        ell(x, 62, 13, 15, '#8a5230', 3);
        path('#12766d', () => c.roundRect(x - 18, 76, 36, 24, [14, 14, 0, 0]), 3);
      }
    }
    return;
  }
  const sag = (x: number) => 16 + Math.abs(Math.sin((x / 150) * Math.PI)) * 22;
  path('', () => {
    for (let x = 0; x <= W; x += 10) c.lineTo(x, sag(x));
  }, 3);
  for (let x = 14, n = 0; x < W; x += 30, n++) {
    const y = sag(x);
    if (theme === 'holiday') triangle(['#e8452c', '#ffc72e', '#4d8b31'][n % 3]!, x - 12, y, x + 12, y, x, y + 28);
    else
      path(n % 3 ? '#d2381f' : '#ff7a1f', () => {
        c.moveTo(x - 6, y + 4);
        c.quadraticCurveTo(x + 14, y + 18, x - 2, y + 44);
        c.quadraticCurveTo(x - 12, y + 20, x - 6, y + 4);
      }, 3);
  }
}

function room() {
  const [wall, stripe, floor, weave] = PALETTE[theme];
  c.fillStyle = wall;
  c.fillRect(0, -top, W, 600 + top);
  c.fillStyle = stripe;
  for (let x = (W / 2) % 90 - 90; x < W; x += 90) c.fillRect(x, -top, 45, 600 + top);
  // window
  const m = W / 2;
  const sky = { classic: '#ffd66b', spicy: '#ff8a3d', holiday: '#0b1233', grandma: '#bfe3ef' }[theme];
  path(sky, () => c.roundRect(m - 72, 40, 144, 150, [72, 72, 8, 8]), 6);
  c.save();
  c.beginPath();
  c.roundRect(m - 69, 43, 138, 144, [69, 69, 6, 6]);
  c.clip();
  view(m);
  grandmaHead(m);
  c.restore();
  if (theme !== 'grandma' || grandma === 'away')
    path('', () => {
      c.moveTo(m, 40);
      c.lineTo(m, 190);
      c.moveTo(m - 72, 120);
      c.lineTo(m + 72, 120);
    }, 5);
  hangings(m);
  c.fillStyle = floor;
  c.fillRect(0, 500, W, 100);
  c.fillStyle = weave;
  for (let x = (W / 2) % 80 - 80; x < W; x += 80)
    path(weave, () => {
      c.moveTo(x, 600);
      c.lineTo(x + 40, 515);
      c.lineTo(x + 80, 600);
    }, 0);
  if (theme === 'holiday')
    for (let x = 18, n = 0; x < W; x += 47, n++) {
      const y = 520 + ((n * 29) % 60);
      for (let p = 0; p < 6; p++) ell(x + Math.cos(p) * 6, y + Math.sin(p) * 6, 4.5, 4.5, '#ffd21f', 0);
      ell(x, y, 3.5, 3.5, '#c9601c', 0);
    }
  c.fillStyle = INK;
  c.fillRect(0, 496, W, 5);
}

/** The golden egg of the holiday dish, floating between the two. */
function goldenEgg(y: number) {
  const x = W / 2,
    pulse = Math.sin(time * 6) * 3;
  c.globalAlpha = 0.3;
  ell(x, y, 36 + pulse, 36 + pulse, '#ffe27a', 0);
  c.globalAlpha = 1;
  ell(x, y, 17, 22, '#ffc72e', 4);
  ell(x - 6, y - 8, 4, 7, '#fff6df', 0);
}

/** Grandma's mood, over everything. */
function warning() {
  if (grandma === 'away') return;
  const watch = grandma === 'watch';
  if (watch) {
    c.fillStyle = '#e8452c2e';
    c.fillRect(0, -top, W, 600 + top);
  }
  c.font = '900 34px "Lilita One",Nunito,sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineWidth = 7;
  c.strokeStyle = INK;
  c.fillStyle = watch ? '#ff6a4d' : '#ffc72e';
  const text = watch ? 'HANDS OFF!' : 'Grandma’s coming…';
  c.strokeText(text, W / 2, 222);
  c.fillText(text, W / 2, 222);
}

function mesob() {
  const m = W / 2,
    w = Math.min(118, W * 0.2);
  ell(m, 578, w * 0.95, 16, '#6d1b16', 0);
  c.save();
  path('#f0b429', () => {
    c.moveTo(m - w, 462);
    c.quadraticCurveTo(m - w * 0.9, 515, m - w * 0.35, 522);
    c.lineTo(m - w * 0.75, 580);
    c.lineTo(m + w * 0.75, 580);
    c.lineTo(m + w * 0.35, 522);
    c.quadraticCurveTo(m + w * 0.9, 515, m + w, 462);
    c.closePath();
  });
  c.clip();
  for (let r = 0; r < 2; r++)
    for (let x = -6; x < 7; x++)
      path(
        r ? '#12766d' : '#e8452c',
        () => {
          const X = m + x * 34,
            Y = r ? 578 : 512;
          c.moveTo(X - 17, Y);
          c.lineTo(X, Y - 26);
          c.lineTo(X + 17, Y);
        },
        0,
      );
  c.restore();
  ell(m, 460, w * 1.08, 25, '#e8452c');
  ell(m, 455, w * 0.95, 19, '#c99b6d', 3);
  (
    [
      [-0.5, 0, '#d2381f'],
      [-0.1, -7, '#f0b429'],
      [0.35, -4, '#4d8b31'],
      [0.1, 7, '#8a2a14'],
      [0.62, 4, '#f0b429'],
    ] as [number, number, string][]
  ).forEach(([x, y, k]) => ell(m + x * w, 454 + y, w * 0.18, 6, k, 0));
}

function body(i: number) {
  const p = P[i]!,
    x = px(i),
    s = p.s,
    y = p.y - 22,
    f = p.belly / 100,
    skin = i ? '#8a5230' : '#a4683f',
    sh = i ? '#6f3f23' : '#875230';
  const lean = p.arm ? p.e * 16 * s : 0,
    hx = x + lean,
    bw = 62 + f * 42;
  // robe with a bulging belly
  c.save();
  path('#fff6df', () => {
    c.moveTo(hx - 30, y + 48);
    c.bezierCurveTo(x - 80, y + 80, x - bw - 10, 470, x - bw, 600);
    c.lineTo(x + bw, 600);
    c.bezierCurveTo(x + bw + (s > 0 ? f * 46 : 0), 470, x + 80, y + 80, hx + 30, y + 48);
    c.closePath();
  });
  c.clip();
  c.fillStyle = '#e6d6b4';
  c.fillRect(s > 0 ? x - 140 : x + 34, y + 40, 106, 600);
  const k = i ? ['#12766d', '#ffc72e', '#12766d'] : ['#e8452c', '#ffc72e', '#4d8b31'];
  k.forEach((q, n) => {
    c.fillStyle = q;
    c.fillRect(x - 9 + (n - 1) * 9, y + 40, 9, 600);
  });
  k.forEach((q, n) => {
    c.fillStyle = q;
    c.fillRect(x - 150, 566 + n * 9, 300, 9);
  });
  // still clipped to the robe: a splat never leaves the cloth
  for (const st of stains[i]!) splat(hx + st.dx * s, p.y + st.dy, st);
  c.restore();
  path('', () => {
    c.moveTo(x + bw, 600);
    c.moveTo(x - bw, 600);
  });
  // neck, hair behind, head
  path(skin, () => c.roundRect(hx - 17, y + 30, 34, 40, 10));
  if (!i) {
    path('#22130f', () => {
      c.ellipse(hx - 14 * s, y + 4, 66, 70, 0, 0, 7);
    });
    ell(hx - 58 * s, y + 62, 24, 28, '#22130f');
  } else ell(hx - 6 * s, y - 16, 60, 54, '#22130f');
  ell(hx, y, 56, 60, skin);
  c.save();
  c.beginPath();
  c.ellipse(hx, y, 53, 57, 0, 0, 7);
  c.clip();
  ell(hx - 52 * s, y + 14, 30, 66, sh, 0);
  if (!i) {
    path(
      '#22130f',
      () => {
        c.ellipse(hx - 8 * s, y - 50, 64, 30, 0, 0, 7);
      },
      0,
    );
    c.strokeStyle = '#5b382b';
    c.lineWidth = 3;
    for (let n = -3; n < 4; n++) {
      c.beginPath();
      c.moveTo(hx + n * 15, y - 62);
      c.quadraticCurveTo(hx + n * 17 - 8 * s, y - 40, hx + n * 16 - 14 * s, y - 24);
      c.stroke();
    }
  } else {
    path(
      '#22130f',
      () => {
        c.ellipse(hx - 6 * s, y - 52, 62, 26, 0, 0, 7);
      },
      0,
    );
    path(
      '#22130f',
      () => {
        c.moveTo(hx - 60, y + 10);
        c.quadraticCurveTo(hx, y + 40, hx + 60, y + 10);
        c.lineTo(hx + 60, y + 70);
        c.lineTo(hx - 60, y + 70);
      },
      0,
    );
  }
  c.restore();
  ell(hx - 46 * s, y + 6, 10, 14, skin, 4);
  if (!i) ell(hx - 46 * s, y + 26, 6, 8, '#ffc72e', 3);
  // eyes: widen when food is coming
  const scared = P[1 - i]!.arm === 'out',
    done = p.belly >= 100;
  for (const e of [-2, 30]) {
    const ex = hx + e * s,
      ey = y - 8;
    if (done) {
      path(
        '',
        () => {
          c.moveTo(ex - 8, ey - 7);
          c.lineTo(ex + 8, ey + 7);
          c.moveTo(ex + 8, ey - 7);
          c.lineTo(ex - 8, ey + 7);
        },
        5,
      );
    } else {
      ell(ex, ey, 11, scared ? 15 : 12, '#fff', 4);
      ell(ex + 4 * s, ey + clamp((P[1 - i]!.y - p.y) / 25, -5, 5), 5, 6, INK, 0);
    }
    path(
      '',
      () => {
        c.moveTo(ex - 11, ey - (scared ? 25 : 20));
        c.lineTo(ex + 11, ey - (scared ? 25 : 20) + (p.ch > 0 ? 6 * s : 0));
      },
      5,
    );
  }
  // mouth
  const mx = hx + 20 * s,
    my = y + 26;
  if (p.chew > 0) {
    const q = Math.sin(time * 30) * 4;
    ell(hx + 34 * s, my, 24, 20 + q, skin, 4);
    path(
      '',
      () => {
        c.moveTo(mx + 4 * s, my + q);
        c.lineTo(mx + 24 * s, my - q);
      },
      5,
    );
  } else if (done) path('', () => c.arc(mx, my + 10, 12, 3.4, 6), 5);
  else {
    const g = p.ch > 0 || scared ? 14 : 10;
    ell(mx, my, 17, g, '#5a100e', 4);
    ell(mx, my + g * 0.5, 9, g * 0.35, '#f0785f', 0);
  }
  if (p.mess > 0) {
    c.globalAlpha = Math.min(1, p.mess);
    ell(hx + 8 * s, y + 2, 22, 13, '#d2381f', 0);
    ell(hx + 34 * s, y - 22, 12, 9, '#f0b429', 0);
    ell(hx - 12 * s, y + 24, 10, 8, '#d2381f', 0);
    c.globalAlpha = 1;
  }
}

/** A mouth on fire: flames and steaming ears. */
function burning(i: number) {
  const p = P[i]!;
  if (p.burn <= 0) return;
  const x = px(i) + p.s * 20,
    y = p.y + 4;
  c.globalAlpha = Math.min(1, p.burn);
  for (let n = 0; n < 3; n++) flame(x + p.s * (14 + n * 13), y + 8 - n * 5, 26 + n * 6, i + n * 2);
  for (let n = 0; n < 3; n++) {
    const t = (time * 1.6 + n / 3) % 1;
    ell(x - p.s * (66 + t * 30), y - 30 - t * 46, 6 + t * 9, 6 + t * 8, '#fff6df', 0);
  }
  c.globalAlpha = 1;
}

function arm(i: number) {
  const p = P[i]!,
    x = px(i),
    X = hand(i),
    low = p.ch > 0 ? Math.max(0, 1 - p.ch / 0.12) : p.arm === 'out' ? 0 : p.arm ? 1 - p.e : 1,
    Y = p.y + low * 64,
    sy = p.y + 66,
    skin = i ? '#8a5230' : '#a4683f';
  c.lineCap = 'round';
  const line = (w: number, k: string, t = 1) => {
    c.beginPath();
    c.moveTo(x + p.s * 22, sy);
    const bx = lerp(x + p.s * 62, (x + X) / 2, p.e),
      by = sy + 30 * (1 - p.e);
    if (t < 1) {
      c.lineTo(x + p.s * 48, sy + 14 * (1 - p.e));
    } else c.quadraticCurveTo(bx, by, X - p.s * 14, Y + 8);
    c.strokeStyle = k;
    c.lineWidth = w;
    c.stroke();
  };
  line(32, INK);
  line(22, skin);
  line(42, INK, 0.5);
  line(32, '#fff6df', 0.5);
  c.lineCap = 'butt';
  const hold = p.arm === 'out' || p.ch > 0,
    r = foodR(p),
    wob = p.ch > 1.7 ? Math.sin(time * 50) * 3 : 0;
  if (p.ch > 0) {
    const g = X + p.s * (r * 2 + 26);
    c.setLineDash([4, 14]);
    c.strokeStyle = '#fff6dfaa';
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(g, Y);
    c.lineTo(g + p.s * W * 0.13, Y);
    c.stroke();
    c.setLineDash([]);
  }
  if (p.golden && p.arm) {
    c.globalAlpha = 0.55;
    ell(X + p.s * (r + 17), Y, r * 1.7, r * 1.5, '#ffe27a', 0);
    c.globalAlpha = 1;
  }
  drawHand(X, Y, p.s, skin, i ? '#6f3f23' : '#875230', hold ? 'hold' : p.arm === 'back' ? 'open' : 'rest', r, wob);
}

function bubble(i: number) {
  const p = P[i]!;
  if (p.sayT <= 0 || !p.say) return;
  const x = clamp(px(i) + p.s * 56, 100, W - 100),
    y = p.y - 122;
  c.font = '900 30px "Noto Sans Ethiopic",Nunito,sans-serif';
  const w = c.measureText(p.say).width / 2 + 20;
  path('#fff6df', () => {
    c.moveTo(x - p.s * 20, y + 22);
    c.lineTo(x - p.s * 34, y + 48);
    c.lineTo(x + p.s * 4, y + 22);
  });
  path('#fff6df', () => c.roundRect(x - w, y - 28, w * 2, 54, 18));
  c.fillStyle = '#fff6df';
  c.fillRect(Math.min(x - p.s * 18, x + p.s * 2), y + 16, 20, 8);
  c.fillStyle = '#c4281b';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(p.say, x, y);
}

/** Wot on a robe. It moves with its wearer and stays until the next round. */
export interface Stain {
  /** From the middle of the body toward the other player, and down from the mouth. */
  dx: number;
  dy: number;
  r: number;
  /** 0..1: fixes this splat's shape. */
  seed: number;
  /** Seconds since it landed: the drips run for a little. */
  age: number;
}

/** One splat: a ragged blot soaking into the cloth, flecks around it, bits of food in it and drips below. */
function splat(x: number, y: number, st: Stain) {
  let a = Math.floor(st.seed * 1e9) >>> 0;
  const rnd = () => {
    a = (a * 1664525 + 1013904223) >>> 0;
    return a / 4294967296;
  };
  const r = st.r;
  const wot = theme === 'spicy' ? '#8f0f06' : '#b92a17';
  // the greasy halo, wider than the sauce itself
  c.globalAlpha = 0.35;
  ell(x, y + r * 0.1, r * 1.45, r * 1.25, '#f08a2a', 0);
  c.globalAlpha = 1;
  const edge = Array.from({ length: 11 }, (_, n) => {
    const t = (n / 11) * Math.PI * 2;
    const d = r * (0.7 + rnd() * 0.55);
    return [x + Math.cos(t) * d, y + Math.sin(t) * d * 0.85] as const;
  });
  const mid = (i: number) => {
    const [p, q] = [edge[i % 11]!, edge[(i + 1) % 11]!];
    return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2] as const;
  };
  path(wot, () => {
    c.moveTo(...mid(0));
    for (let n = 1; n <= 11; n++) c.quadraticCurveTo(...edge[n % 11]!, ...mid(n));
  }, 0);
  // drips run down and end in a drop
  const run = Math.min(1, st.age / 1.2);
  for (let n = 0; n < 3; n++) {
    const dx = (n - 1) * r * 0.55 + (rnd() - 0.5) * r * 0.3;
    const len = r * (0.6 + rnd() * 1.6) * (0.25 + 0.75 * run);
    const wide = r * (0.16 + rnd() * 0.12);
    path(wot, () => c.roundRect(x + dx - wide / 2, y, wide, len + r * 0.5, wide / 2), 0);
    ell(x + dx, y + len + r * 0.5, wide * 0.75, wide * 0.9, wot, 0);
  }
  for (let n = 0; n < 7; n++) {
    const t = rnd() * Math.PI * 2;
    const d = r * (1.2 + rnd() * 0.9);
    ell(x + Math.cos(t) * d, y + Math.sin(t) * d, r * (0.07 + rnd() * 0.12), r * (0.07 + rnd() * 0.12), wot, 0);
  }
  ell(x - r * 0.15, y - r * 0.1, r * 0.42, r * 0.32, '#8a1c0e', 0);
  for (const k of ['#f0b429', '#4d8b31', '#f0b429', '#b98a5e']) ell(x + (rnd() - 0.5) * r, y + (rnd() - 0.5) * r * 0.8, r * 0.15, r * 0.1, k, 0);
}

export interface SceneOpts {
  stains?: [readonly Stain[], readonly Stain[]];
  /** Logical width (520 on the 360px phone layout) and the extra height above the 600-high scene. */
  W?: number;
  top?: number;
  /** Seconds, for the chew and wobble animation. */
  time: number;
  /** Crumbs, drawn over the arms (the prototype's particles). */
  bits?: Bit[];
  theme?: Theme;
  /** Height of the floating egg, if there is one. */
  egg?: number | null;
  grandma?: 'away' | 'warn' | 'watch';
}

export type Theme = 'classic' | 'spicy' | 'holiday' | 'grandma';

export interface Bit {
  x: number;
  y: number;
  r: number;
  k: string;
}

/** Draws the whole scene. The caller sets the transform (scale for DPR / fit); this uses logical units. */
export function drawScene(ctx: CanvasRenderingContext2D, views: [PlayerView, PlayerView], o: SceneOpts): void {
  c = ctx;
  W = o.W ?? 520;
  top = o.top ?? 0;
  time = o.time;
  P = views;
  theme = o.theme ?? 'classic';
  grandma = o.grandma ?? 'away';
  stains = o.stains ?? [[], []];
  room();
  body(0);
  body(1);
  mesob();
  arm(0);
  arm(1);
  burning(0);
  burning(1);
  if (o.egg != null) goldenEgg(o.egg);
  warning();
  for (const b of o.bits ?? []) ell(b.x, b.y, b.r, b.r * 0.8, b.k, 2);
  bubble(0);
  bubble(1);
}
