import { INK, LINE, clamp, lerp, pt, shaded, type Pt } from './draw';
import type { ArmPart } from './parts';

export interface ArmStyle {
  skin: string;
  skinShade: string;
  sleeve: string;
  sleeveShade: string;
  cuff: string[]; // stripe colours at the sleeve end (tibeb)
  upper: number; // rest length of upper arm
  fore: number; // rest length of forearm
  /** Where the sleeve ends along the arm (0..1). Keeps the elbow bare. */
  sleeveEnd: number;
  shoulderW: number; // thickness at the shoulder
}

/**
 * Shoulder, sleeve, elbow, forearm and wrist, tapering toward the wrist. When the wrist is further
 * away than the arm is long, every length stretches like rubber but a gentle curve and a real wrist
 * remain. Outline width is a constant `LINE` however much it stretches.
 */
export function makeArm(s: ArmStyle): ArmPart {
  const reach = s.upper + s.fore;
  return {
    draw(c, { shoulder, wrist, bend }) {
      const dx = wrist.x - shoulder.x;
      const dy = wrist.y - shoulder.y;
      const d = Math.max(1, Math.hypot(dx, dy));
      const ux = dx / d;
      const uy = dy / d;
      const nx = -uy * bend; // bend=+1: elbow ends up below a left-to-right arm
      const ny = ux * bend;

      // elbow position: two-bone IK while reachable, rubber stretch beyond
      const stretch = Math.max(1, d / reach);
      const l1 = s.upper * stretch;
      const l2 = s.fore * stretch;
      let a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
      a = clamp(a, 0, d);
      let h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
      h = Math.max(h, 0.07 * d); // never perfectly straight: keeps a smooth, living curve
      const elbow = pt(shoulder.x + ux * a + nx * h, shoulder.y + uy * a + ny * h);

      // centreline: a quadratic that passes through the elbow
      const ctrl = pt(2 * elbow.x - (shoulder.x + wrist.x) / 2, 2 * elbow.y - (shoulder.y + wrist.y) / 2);
      const N = 30;
      const P: Pt[] = [];
      const T: Pt[] = [];
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        const m = 1 - t;
        P.push(pt(m * m * shoulder.x + 2 * m * t * ctrl.x + t * t * wrist.x, m * m * shoulder.y + 2 * m * t * ctrl.y + t * t * wrist.y));
        const tx = 2 * m * (ctrl.x - shoulder.x) + 2 * t * (wrist.x - ctrl.x);
        const ty = 2 * m * (ctrl.y - shoulder.y) + 2 * t * (wrist.y - ctrl.y);
        const l = Math.hypot(tx, ty) || 1;
        T.push(pt(tx / l, ty / l));
      }
      const thin = clamp(1 / Math.sqrt(stretch), 0.78, 1); // a stretched arm gets a little thinner
      const width = (t: number) => {
        // shoulder -> elbow (slight bump) -> wrist
        const w = t < 0.5 ? lerp(s.shoulderW, 19, t / 0.5) : lerp(19, 11.5, Math.pow((t - 0.5) / 0.5, 0.8));
        const elbowBump = Math.exp(-Math.pow((t - 0.5) / 0.07, 2)) * 1.6;
        return Math.max(11.5, (w + elbowBump) * (t > 0.9 ? 1 : thin));
      };
      const side = (i0: number, i1: number, k: number, grow = 0) => {
        const out: Pt[] = [];
        for (let i = i0; i <= i1; i++) {
          const w = width(i / N) / 2 + grow;
          out.push(pt(P[i].x + -T[i].y * w * k, P[i].y + T[i].x * w * k));
        }
        return out;
      };
      const poly = (i0: number, i1: number, grow = 0) => () => {
        const l = side(i0, i1, 1, grow);
        const r = side(i0, i1, -1, grow).reverse();
        c.moveTo(l[0].x, l[0].y);
        for (const q of l) c.lineTo(q.x, q.y);
        for (const q of r) c.lineTo(q.x, q.y);
        // rounded shoulder cap
        if (i0 === 0) {
          const rad = width(0) / 2 + grow;
          for (let k = 8; k >= 0; k--) {
            const th = (k / 8) * Math.PI;
            const nxl = -T[0].y;
            const nyl = T[0].x;
            c.lineTo(P[0].x + (Math.cos(th) * nxl - Math.sin(th) * T[0].x) * rad, P[0].y + (Math.cos(th) * nyl - Math.sin(th) * T[0].y) * rad);
          }
        }
        c.closePath();
      };

      const sEnd = Math.round(s.sleeveEnd * N);
      // skin: whole arm (the sleeve covers its top)
      shaded(c, poly(0, N), s.skin, s.skinShade, 3.2, LINE);
      // wrist: a visible little bone bump so the hand clearly attaches to a wrist
      c.fillStyle = s.skinShade;
      c.beginPath();
      c.arc(P[N - 1].x - T[N - 1].y * 3.5, P[N - 1].y + T[N - 1].x * 3.5, 1.6, 0, Math.PI * 2);
      c.fill();
      // sleeve
      shaded(c, poly(0, sEnd, 3.5), s.sleeve, s.sleeveShade, 3.2, LINE);
      // tibeb stripes at the cuff
      const stripes = s.cuff;
      const sw = 3.4;
      stripes.forEach((col, k) => {
        const i = Math.max(1, sEnd - Math.round(((stripes.length - 1 - k) * sw * N) / (d * 1.05)));
        const w = width(i / N) / 2 + 3.5;
        const p = P[i];
        const tt = T[i];
        c.save();
        c.strokeStyle = col;
        c.lineWidth = sw;
        c.lineCap = 'butt';
        c.beginPath();
        c.moveTo(p.x - tt.y * w, p.y + tt.x * w);
        c.lineTo(p.x + tt.y * w, p.y - tt.x * w);
        c.stroke();
        c.restore();
      });
      // re-ink the cuff edge so the sleeve end is crisp
      const e1 = P[sEnd];
      const te = T[sEnd];
      const we = width(sEnd / N) / 2 + 3.5;
      c.beginPath();
      c.moveTo(e1.x - te.y * we, e1.y + te.x * we);
      c.lineTo(e1.x + te.y * we, e1.y - te.x * we);
      c.lineWidth = LINE * 0.8;
      c.strokeStyle = INK;
      c.lineCap = 'round';
      c.stroke();

      return { wristAngle: Math.atan2(T[N].y, T[N].x), elbow };
    },
  };
}
