import { RULES } from '@gursha/core';
import { describe, expect, it } from 'vitest';
import { PARTS } from './registry';
import { IDS, K, MOUTH_RANGE, crouchForY, mouthRelY, toleranceCore, visualOverlap } from './scene';

const mouth = (id: 'selam' | 'dawit', crouch: number) => PARTS.characters[id].anchors({ crouch, belly: 0, face: 'idle', time: 0 }).mouth;

describe('what you see matches the rules', () => {
  it('the mouth visibly travels at least 150 logical px between minY and maxY', () => {
    expect(MOUTH_RANGE.travel).toBeGreaterThanOrEqual(150);
    for (const id of IDS) expect(mouth(id, 1).y - mouth(id, 0).y).toBeGreaterThanOrEqual(150);
  });

  it('mouth height is monotonic in crouch, and crouchForY puts the mouth exactly where the core height says', () => {
    for (const id of IDS) {
      let prev = -Infinity;
      for (let c = 0; c <= 1.0001; c += 0.05) {
        const y = mouth(id, c).y;
        expect(y).toBeGreaterThan(prev);
        prev = y;
      }
      for (const y of [RULES.minY, 200, 275, 350, RULES.maxY]) {
        expect(mouth(id, crouchForY(id, y)).y).toBeCloseTo(mouthRelY(y), 3);
      }
    }
  });

  it('the visual mouth range is linear in core y, the same factor for both players', () => {
    expect(mouthRelY(RULES.maxY) - mouthRelY(RULES.minY)).toBeCloseTo(210 * K, 6);
  });

  it.each([15 / 96, 0.5, 1])('size %f: food clearly touches the mouth just inside the hit range and clearly misses just outside', (size) => {
    const tol = toleranceCore(size);
    // food and mouth overlap by at least 5 px 9 core units inside the rule...
    expect(visualOverlap(size, tol - 9)).toBeGreaterThanOrEqual(5);
    // ...and are at least 5 px apart 10 core units outside it
    expect(visualOverlap(size, tol + 10)).toBeLessThanOrEqual(-5);
    // and the visible edge is close to the rule's edge (within 4 px)
    expect(Math.abs(visualOverlap(size, tol))).toBeLessThan(4);
  });

  it('gursha is longer than tall, about 1.5 : 1', () => {
    for (const s of [0.15, 0.5, 1]) {
      const a = PARTS.gursha.anchors({ size: s, time: 0, wobble: 0, tear: 0, collapse: 0 });
      expect(a.length / a.height).toBeCloseTo(1.5, 5);
    }
  });
});
