import { makeArm } from './arm';
import { characterParts } from './characters-index';
import { light, pt, type Ctx, type Pt } from './draw';
import { gursha } from './gursha';
import { makeHand } from './hand';
import type { ArmPart, CharacterPart, CharacterProps, GurshaProps, HandPart, HandPoseName } from './parts';

/** The set of parts the game draws with. Swap any entry for an image-backed part with the same interface. */
export interface PartSet {
  gursha: typeof gursha;
  characters: Record<'selam' | 'dawit', CharacterPart>;
  hands: Record<'selam' | 'dawit', HandPart>;
  arms: Record<'selam' | 'dawit', ArmPart>;
}

const { selam, dawit } = characterParts;
export const PARTS: PartSet = {
  gursha,
  characters: { selam, dawit },
  hands: {
    selam: makeHand(selam.handView, selam.arm.skin, selam.arm.skinShade),
    dawit: makeHand(dawit.handView, dawit.arm.skin, dawit.arm.skinShade),
  },
  arms: { selam: makeArm(selam.arm), dawit: makeArm(dawit.arm) },
};

export interface FeedingArm {
  /** Wrist target in character space (authored facing right; mirroring is done here). Ignored if `foodCenter` is set. */
  wrist: Pt;
  /** Instead of the wrist: where the middle of the gursha must be. The wrist is solved from it. */
  foodCenter?: Pt;
  /** Hand angle in radians. Default: partly follows the forearm, or 0 when `foodCenter` is used. */
  handAngle?: number;
  pose: Partial<Record<HandPoseName, number>>;
  /** Gursha in the hand, or null for an empty hand. */
  food: GurshaProps | null;
  bend?: 1 | -1;
  time: number;
}

export const HAND_SCALE = 0.86;

/**
 * Draws one whole player in layers: stool + legs, [arm], torso + head, [arm], front cloth.
 * Characters are authored facing right; this mirrors them for the left-hand player and flips the
 * light so shadows still fall to the lower right. The gursha is drawn at its true size (the hand is
 * scaled, the food is not) so that its size on screen matches the hit rule.
 */
export function drawPlayer(c: Ctx, id: 'selam' | 'dawit', cp: CharacterProps, feed: FeedingArm, parts: PartSet = PARTS): void {
  const ch = parts.characters[id];
  c.save();
  if (ch.facing < 0) {
    c.scale(-1, 1);
    light.x = -1;
  }
  const arm = () => {
    const a = ch.anchors(cp);
    const hand = parts.hands[id];
    const hp = { pose: feed.pose, size: feed.food?.size ?? 0, time: feed.time };
    const ha = hand.anchors(hp);
    const rot = (p: Pt, ang: number): Pt => ({ x: p.x * Math.cos(ang) - p.y * Math.sin(ang), y: p.x * Math.sin(ang) + p.y * Math.cos(ang) });
    const ga = feed.food ? parts.gursha.anchors(feed.food) : null;

    let wrist = feed.wrist;
    let ang = feed.handAngle ?? 0;
    if (feed.food && feed.foodCenter && ga) {
      // centre = wrist + R*HS*hold - R*grip  =>  solve for the wrist
      const h = rot(pt(ha.hold.x * HAND_SCALE, ha.hold.y * HAND_SCALE), ang);
      const g = rot(ga.grip, ang);
      wrist = pt(feed.foodCenter.x - h.x + g.x, feed.foodCenter.y - h.y + g.y);
    }
    const { wristAngle } = parts.arms[id].draw(c, { shoulder: a.shoulder, wrist, bend: feed.bend ?? 1 });
    if (feed.handAngle === undefined && !feed.foodCenter) ang = wristAngle * 0.45; // keeps the food pointing at the mouth

    const handTransform = () => {
      c.translate(wrist.x, wrist.y);
      c.rotate(ang);
      c.scale(HAND_SCALE, HAND_SCALE);
    };
    c.save();
    handTransform();
    hand.drawBack(c, hp);
    c.restore();
    if (feed.food && ga) {
      const hold = rot(pt(ha.hold.x * HAND_SCALE, ha.hold.y * HAND_SCALE), ang);
      c.save();
      c.translate(wrist.x + hold.x, wrist.y + hold.y);
      c.rotate(ang);
      c.translate(-ga.grip.x, -ga.grip.y);
      parts.gursha.draw(c, feed.food);
      c.restore();
    }
    c.save();
    handTransform();
    hand.drawFront(c, hp);
    c.restore();
  };
  ch.drawBehind(c, cp);
  if (ch.armBehindTorso) arm();
  ch.drawBody(c, cp);
  if (!ch.armBehindTorso) arm();
  ch.drawFront(c, cp);
  light.x = 1;
  c.restore();
}

void pt;
