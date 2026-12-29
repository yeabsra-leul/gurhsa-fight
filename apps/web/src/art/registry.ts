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
  /** Wrist target in character space (authored facing right; mirroring is done here). */
  wrist: Pt;
  pose: Partial<Record<HandPoseName, number>>;
  /** Gursha in the hand, or null for an empty hand. */
  food: GurshaProps | null;
  bend?: 1 | -1;
  time: number;
}

/**
 * Draws one whole player in layers: stool + legs, [arm], torso + head, [arm], front cloth.
 * Characters are authored facing right; this mirrors them for the left-hand player and flips the
 * light so shadows still fall to the lower right.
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
    const { wristAngle } = parts.arms[id].draw(c, { shoulder: a.shoulder, wrist: feed.wrist, bend: feed.bend ?? 1 });
    c.save();
    c.translate(feed.wrist.x, feed.wrist.y);
    c.rotate(wristAngle * 0.45); // the hand keeps the food pointing at the mouth more than the forearm does
    c.scale(0.86, 0.86);
    const hp = { pose: feed.pose, size: feed.food?.size ?? 0, time: feed.time };
    const hand = parts.hands[id];
    hand.drawBack(c, hp);
    if (feed.food) {
      const ha = hand.anchors(hp);
      const ga = parts.gursha.anchors(feed.food);
      c.save();
      c.translate(ha.hold.x - ga.grip.x, ha.hold.y - ga.grip.y);
      parts.gursha.draw(c, feed.food);
      c.restore();
    }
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
