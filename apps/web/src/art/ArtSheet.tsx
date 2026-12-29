import type { ReactNode } from 'react';
import { light, pt, type Ctx } from './draw';
import { FACES, HEAD } from './face';
import { HAND_SCALE, PARTS, drawPlayer } from './registry';
import { IDS as SCENE_IDS, K, MOUTH_RANGE, SCENE, crouchForY, drawDuel, mouthRelY, toleranceCore, visualOverlap } from './scene';
import { VARIANT_NAMES } from './gursha-simple';
import { RULES } from '@gursha/core';
import { PHONE_K, Sprite } from './Sprite';
import type { CharacterProps, FaceName, GurshaProps, HandPoseName } from './parts';

const G = (size: number, o: Partial<GurshaProps> = {}, time = 0): GurshaProps => ({ size, time, wobble: 0, tear: 0, collapse: 0, ...o });
const IDS = SCENE_IDS;
const LARGE = 2;

function Item(p: { label: string; w: number; h: number; ox: number; oy: number; draw: (c: Ctx, t: number) => void; large?: number; bg?: string }) {
  return (
    <figure style={{ margin: 0 }}>
      <Sprite w={p.w} h={p.h} ox={p.ox} oy={p.oy} scale={p.large ?? LARGE} draw={p.draw} bg={p.bg} />
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8, marginTop: 6 }}>
        <Sprite w={p.w} h={p.h} ox={p.ox} oy={p.oy} scale={PHONE_K} draw={p.draw} bg={p.bg} />
        <figcaption style={{ fontSize: 12, opacity: 0.85 }}>
          {p.label}
          <br />
          phone size
        </figcaption>
      </div>
    </figure>
  );
}

const Section = ({ id, title, children, note }: { id: string; title: string; children: ReactNode; note?: string }) => (
  <section id={id} style={{ marginBottom: 28 }}>
    <h2 style={{ margin: '0 0 4px', font: "400 28px 'Lilita One', system-ui" }}>{title}</h2>
    {note && <p style={{ margin: '0 0 10px', opacity: 0.8, maxWidth: 80 + 'ch' }}>{note}</p>}
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-start' }}>{children}</div>
  </section>
);

const cp = (o: Partial<CharacterProps> = {}): CharacterProps => ({ crouch: 0.3, belly: 0, face: 'idle', time: 0, ...o });

/** Body drawn at the sprite origin, mirrored for the left-facing player. */
function player(id: 'selam' | 'dawit', props: CharacterProps, reach: boolean, pose: HandPoseName, size: number) {
  return (c: Ctx, t: number) => {
    const ch = PARTS.characters[id];
    const a = ch.anchors(props);
    const wrist = reach ? pt(a.shoulder.x + 118, a.mouth.y + 10) : a.restWrist;
    drawPlayer(c, id, { ...props, time: t }, { wrist, pose: { [pose]: 1 }, food: reach || pose === 'pinch' ? G(size, {}, t) : null, time: t });
  };
}

export function ArtSheet() {
  const sizes: [string, number][] = [['small: neat bite', 0.15], ['medium: plump, filling showing', 0.5], ['large: overstuffed, sagging, dripping', 1]];
  const growth = [0.15, 0.25, 0.4, 0.55, 0.7, 0.85, 1];
  const poses: HandPoseName[] = ['rest', 'pinch', 'reach', 'release', 'empty'];

  return (
    <div style={{ padding: 16, color: '#fff6df', font: '700 14px Nunito, system-ui', background: '#7d1f1c', minHeight: '100vh' }}>
      <h1 style={{ margin: '0 0 4px', font: "400 40px 'Lilita One', system-ui" }}>Gursha Fight: art sheet</h1>
      <p style={{ margin: '0 0 18px', maxWidth: '80ch' }}>
        Each item is shown large (2x) and at phone size: the scale used in the real 360px-wide layout ({PHONE_K.toFixed(3)}x of the 520-unit-wide logical scene), drawn
        sharply for this screen&rsquo;s pixel ratio.
      </p>

      <div id="review-gursha">
      <Section
        id="gursha-options"
        title="Gursha at phone size: three designs to choose from"
        note="Simplified on purpose (not the detailed one shrunk): about 1.5:1, light grey injera with a few dot eyes and 2-3 folds, glossy red wot over about a third of the shape at the front, a floppy torn flap that breaks the outline. Each shown in Selam's hand (pinch) at small, medium and large. Left = 2x, below = real phone size."
      >
        {([0, 1, 2] as const).flatMap((v) =>
          [0.15, 0.55, 1].map((s) => (
            <Item
              key={v + '-' + s}
              label={`${VARIANT_NAMES[v]} · ${s === 0.15 ? 'small' : s === 1 ? 'large' : 'medium'}`}
              w={150}
              h={125}
              ox={22}
              oy={88}
              large={2}
              draw={(c, t) => {
                const hp = { pose: { pinch: 1 }, size: s, time: t };
                const hand = PARTS.hands.selam;
                const ha = hand.anchors(hp);
                const food = G(s, { variant: v, lod: 'simple' }, t);
                const ga = PARTS.gursha.anchors(food);
                c.save();
                c.scale(HAND_SCALE, HAND_SCALE);
                hand.drawBack(c, hp);
                c.restore();
                c.save();
                c.translate(ha.hold.x * HAND_SCALE - ga.grip.x, ha.hold.y * HAND_SCALE - ga.grip.y);
                PARTS.gursha.draw(c, food);
                c.restore();
                c.save();
                c.scale(HAND_SCALE, HAND_SCALE);
                hand.drawFront(c, hp);
                c.restore();
              }}
            />
          )),
        )}
      </Section>
      <Section id="gursha-tear" title="Tearing opens a real gap" note="Chosen design shown with tear 0, 0.4, 0.7, 1 (the seam splits and the wot shows through), at phone size and large.">
        {([0, 1, 2] as const).flatMap((v) =>
          [0, 0.45, 1].map((k) => (
            <Item key={v + '-' + k} label={`${VARIANT_NAMES[v]} · tear ${k}`} w={130} h={100} ox={65} oy={50} large={2} draw={(c, t) => PARTS.gursha.draw(c, G(1, { variant: v, lod: 'simple', tear: k, wobble: k * 0.8 }, t))} />
          )),
        )}
      </Section>
      </div>

      <Section
        id="hit-vs-miss"
        title="Hit vs miss: what you see matches the rules"
        note={`Arm fully extended. The mouths move linearly with the rules' mouth height (${MOUTH_RANGE.travel.toFixed(0)} px of travel for ${RULES.maxY - RULES.minY} core units = ${K.toFixed(2)} px per unit). A hit needs |dy| < ${RULES.hitBaseTolerance} + ${RULES.hitSizeTolerance} x size. Three cases per size: 9 core units INSIDE (food touches the mouth), 10 units OUTSIDE (a near miss: it brushes the face, which the rules call a messy face, but not the mouth), and a FAR miss (clear of the whole face).`}
      >
        {([0, 1] as const).flatMap((thrower) =>
          [15 / 96, 1].flatMap((size) =>
            ([
              ['HIT: 9 units inside', toleranceCore(size) - 9],
              ['MISS: 10 units outside', toleranceCore(size) + 10],
              ['MISS: far (100 units)', 100],
            ] as [string, number][]).map(([what, dy]) => {
              const sign = thrower === 0 ? -1 : 1;
              const ys: [number, number] = [275, 275];
              ys[thrower] = 275 + sign * dy;
              const ov = visualOverlap(size, dy);
              return (
                <Item
                  key={`${thrower}-${size}-${what}`}
                  label={`${PARTS.characters[IDS[thrower]].name} feeds ${PARTS.characters[IDS[1 - thrower]].name} · ${size < 0.5 ? 'small' : 'full'} · ${what} (dy ${dy.toFixed(0)}, tolerance ${toleranceCore(size).toFixed(0)}) · food/mouth overlap ${ov >= 0 ? '+' : ''}${ov.toFixed(0)} px`}
                  w={SCENE.w}
                  h={SCENE.h}
                  ox={0}
                  oy={0}
                  large={1}
                  draw={(c, t) => drawDuel(c, { y: ys, thrower, size, faces: thrower === 0 ? ['focused', 'wide'] : ['wide', 'focused'], time: t })}
                />
              );
            }),
          ),
        )}
      </Section>

      <Section id="gursha-sizes" title="Gursha: three sizes" note="Injera wrapped around wot: gathered at the back, many small eyes, folds, a torn floppy edge, glossy red wot with kik and gomen at the open front.">
        {sizes.map(([l, s]) => (
          <Item key={l} label={l} w={190} h={150} ox={95} oy={72} draw={(c, t) => PARTS.gursha.draw(c, G(s, {}, t))} />
        ))}
      </Section>

      <Section id="gursha-growth" title="Gursha: growing while charging" note="size = clamp(charge / 1.6 s, 0.15, 1), smooth between the three.">
        {growth.map((s) => (
          <Item key={s} label={`size ${s}`} w={130} h={110} ox={65} oy={54} large={1.3} draw={(c, t) => PARTS.gursha.draw(c, G(s, {}, t))} />
        ))}
      </Section>

      <Section id="gursha-danger" title="Gursha: near overcharge, then falling apart" note="Wobble and tearing build up past 2 s. Past 2.3 s the injera opens, the filling drops, and only empty fingers remain.">
        {[0.35, 0.7, 1].map((k) => (
          <Item key={k} label={`wobble + tear ${k}`} w={190} h={150} ox={95} oy={72} draw={(c, t) => PARTS.gursha.draw(c, G(1, { wobble: k, tear: k }, t + k))} />
        ))}
        {[0.25, 0.55, 0.8, 1].map((k) => (
          <Item key={k} label={`falling apart ${k}`} w={190} h={190} ox={95} oy={72} draw={(c, t) => PARTS.gursha.draw(c, G(1, { collapse: k }, t))} />
        ))}
      </Section>

      {IDS.map((id) => (
        <Section
          key={id}
          id={`hand-${id}`}
          title={`Hand: ${PARTS.characters[id].name} (${PARTS.characters[id].handView === 'back' ? 'back of the right hand, near arm' : 'palm side of the right hand, far arm'})`}
        >
          {poses.map((p) => (
            <Item
              key={p}
              label={p}
              w={190}
              h={150}
              ox={PARTS.characters[id].facing > 0 ? 40 : 150}
              oy={100}
              draw={(c, t) => {
                const ch = PARTS.characters[id];
                c.save();
                if (ch.facing < 0) {
                  c.scale(-1, 1);
                  light.x = -1;
                }
                c.scale(1.25, 1.25);
                const hp = { pose: { [p]: 1 }, size: 0.55, time: t };
                const hand = PARTS.hands[id];
                hand.drawBack(c, hp);
                if (p === 'pinch' || p === 'reach') {
                  const ha = hand.anchors(hp);
                  const food = G(0.55, {}, t);
                  const ga = PARTS.gursha.anchors(food);
                  c.save();
                  c.translate(ha.hold.x - ga.grip.x, ha.hold.y - ga.grip.y);
                  PARTS.gursha.draw(c, food);
                  c.restore();
                }
                hand.drawFront(c, hp);
                light.x = 1;
                c.restore();
              }}
            />
          ))}
        </Section>
      ))}

      <Section id="arm" title="Arm: stretches like rubber, keeps a wrist and a smooth curve, outline never thickens" note="Same shoulder, wrist pulled further away. Top row Selam (near arm), bottom row Dawit (far arm, starting behind the chest).">
        {IDS.flatMap((id) =>
          [70, 110, 150, 210, 290].map((d) => (
            <Item
              key={id + d}
              label={`${PARTS.characters[id].name}: reach ${d}`}
              w={d + 150}
              h={160}
              ox={PARTS.characters[id].facing > 0 ? 70 : d + 80}
              oy={80}
              large={d > 200 ? 1 : 1.3}
              draw={(c, t) => {
                const ch = PARTS.characters[id];
                c.save();
                if (ch.facing < 0) {
                  c.scale(-1, 1);
                  light.x = -1;
                }
                const wrist = pt(d, 14 - d * 0.04);
                const { wristAngle } = PARTS.arms[id].draw(c, { shoulder: pt(0, 0), wrist, bend: 1 });
                c.save();
                c.translate(wrist.x, wrist.y);
                c.rotate(wristAngle);
                c.scale(1.12, 1.12);
                PARTS.hands[id].drawBack(c, { pose: { reach: 1 }, size: 0.5, time: t });
                PARTS.hands[id].drawFront(c, { pose: { reach: 1 }, size: 0.5, time: t });
                c.restore();
                light.x = 1;
                c.restore();
              }}
            />
          )),
        )}
      </Section>

      <div id="review-characters">
      <Section
        id="characters"
        title="Characters: the mouth travels 150+ px, from the waist"
        note={`Core heights ${RULES.minY}, 275, ${RULES.maxY} (left to right). The spine pivots at the hip, stretches when sitting up and folds when crouching; the head never slides. White lines mark the mouth at minY and maxY: ${MOUTH_RANGE.travel.toFixed(0)} px apart. Selam faces right with her right arm nearest us; Dawit faces left, his right arm coming from his far shoulder behind his chest.`}
      >
        {IDS.flatMap((id) =>
          [RULES.minY, 275, RULES.maxY].map((y) => (
            <Item
              key={id + y}
              label={`${PARTS.characters[id].name}, mouth height ${y}`}
              w={300}
              h={360}
              ox={PARTS.characters[id].facing > 0 ? 100 : 200}
              oy={250}
              large={1.2}
              draw={(c, t) => {
                c.save();
                c.strokeStyle = 'rgba(255,255,255,0.55)';
                c.lineWidth = 1.2;
                c.setLineDash([5, 4]);
                for (const yy of [RULES.minY, RULES.maxY]) {
                  c.beginPath();
                  c.moveTo(-100, mouthRelY(yy));
                  c.lineTo(250, mouthRelY(yy));
                  c.stroke();
                }
                c.setLineDash([]);
                c.restore();
                player(id, cp({ crouch: crouchForY(id, y), face: y === RULES.maxY ? 'focused' : 'idle' }), false, 'rest', 0.5)(c, t);
              }}
            />
          )),
        )}
      </Section>

      <Section id="reach" title="Characters: feeding" note="Hand holds the gursha from behind and below, thumb pressing, food pointing at the other mouth.">
        {IDS.flatMap((id) => [
          <Item
            key={id + 'p'}
            label={`${PARTS.characters[id].name}: charging (pinch)`}
            w={360}
            h={330}
            ox={PARTS.characters[id].facing > 0 ? 100 : 260}
            oy={228}
            large={1.2}
            draw={player(id, cp({ crouch: 0.5, face: 'focused' }), false, 'pinch', 0.55)}
          />,
          <Item
            key={id + 'r'}
            label={`${PARTS.characters[id].name}: reaching`}
            w={420}
            h={330}
            ox={PARTS.characters[id].facing > 0 ? 100 : 320}
            oy={228}
            large={1.2}
            draw={player(id, cp({ crouch: 0.6, face: 'focused' }), true, 'reach', 0.7)}
          />,
        ])}
      </Section>

      </div>

      <div id="review-faces">
      {IDS.map((id) => (
        <Section key={id} id={`faces-${id}`} title={`Faces: ${PARTS.characters[id].name} (8)`}>
          {FACES.map((f: FaceName) => (
            <Item
              key={f}
              label={f}
              w={150}
              h={150}
              ox={PARTS.characters[id].facing > 0 ? 65 : 85}
              oy={82}
              large={1.4}
              draw={(c, t) => {
                const ch = PARTS.characters[id];
                c.save();
                if (ch.facing < 0) {
                  c.scale(-1, 1);
                  light.x = -1;
                }
                const p = cp({ crouch: 0.3, face: f, time: t });
                const a = ch.anchors(p);
                c.translate(-a.head.x + 12, -a.head.y + 4);
                ch.drawBody(c, p);
                light.x = 1;
                c.restore();
              }}
            />
          ))}
        </Section>
      ))}

      </div>

      <Section id="belly" title="Belly: five visible stages" note="Stage thresholds at belly 0, 20, 45, 70, 92. Top Selam, bottom Dawit. Faces: idle, focused, chewing, stuffed, stuffed.">
        {IDS.flatMap((id) =>
          ([[0, 'idle'], [25, 'focused'], [50, 'chewing'], [75, 'stuffed'], [100, 'stuffed']] as [number, FaceName][]).map(([b, f]) => (
            <Item
              key={id + b}
              label={`${PARTS.characters[id].name}: belly ${b}`}
              w={300}
              h={330}
              ox={PARTS.characters[id].facing > 0 ? 100 : 200}
              oy={228}
              large={1}
              draw={player(id, cp({ crouch: 0.2, belly: b, face: f }), false, 'rest', 0.5)}
            />
          )),
        )}
      </Section>
    </div>
  );
}

void HEAD;
