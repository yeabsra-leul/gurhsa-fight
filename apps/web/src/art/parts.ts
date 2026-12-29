/**
 * Every visible thing is a "part" behind a small interface. The game only calls these;
 * a part can be redrawn from canvas code today and replaced by an image-based one later
 * without touching game or renderer code.
 */
import type { ArmStyle } from './arm';
import type { Ctx, Pt } from './draw';

// ----------------------------------------------------------------- gursha
export interface GurshaProps {
  /** 0..1 continuous (small .15 ... large 1). Charging grows it smoothly. */
  size: number;
  /** Seconds, for wobble/drip animation only. */
  time: number;
  /** 0..1, near overcharge: wobbling. */
  wobble: number;
  /** 0..1, near overcharge: tearing. */
  tear: number;
  /** 0..1, falling apart: injera opens, filling drops. 0 = whole. */
  collapse: number;
  /** Phone-size design (0 bun, 1 cone, 2 purse). Default 0. */
  variant?: 0 | 1 | 2;
  /** 'auto' picks the simplified drawing when it would be drawn small on screen. */
  lod?: 'auto' | 'detailed' | 'simple';
}
export interface GurshaAnchors {
  /** Point on the gursha the fingertips hold (back-lower). */
  grip: Pt;
  /** Point the thumb presses (top, towards the back). */
  thumb: Pt;
  /** Front: where it meets the mouth. */
  front: Pt;
  length: number;
  height: number;
}
export interface GurshaPart {
  /** Local origin = centre of the body, +x = towards the opponent's mouth. */
  draw(c: Ctx, p: GurshaProps): void;
  anchors(p: GurshaProps): GurshaAnchors;
}

// ------------------------------------------------------------------- hand
export type HandPoseName = 'rest' | 'pinch' | 'reach' | 'release' | 'empty';
export interface HandProps {
  /** Blend between named poses. Weights need not sum to 1; they are normalised. */
  pose: Partial<Record<HandPoseName, number>>;
  /** Gursha size 0..1: opens the pinch to fit it. */
  size: number;
  time: number;
}
export interface HandAnchors {
  wrist: Pt;
  /** Fingertips bunched under/behind the food. */
  fingertips: Pt;
  thumbTip: Pt;
  /** Where the gursha's `grip` point should be placed. */
  hold: Pt;
}
export type HandView = 'back' | 'palm';
export interface HandPart {
  /** Local origin = wrist, +x = forward. Which fingers are "far" depends on the view. */
  anchors(p: HandProps): HandAnchors;
  /** Palm + far fingers. Draw the gursha after this. */
  drawBack(c: Ctx, p: HandProps): void;
  /** Thumb + near fingers. Draw after the gursha. */
  drawFront(c: Ctx, p: HandProps): void;
}

// -------------------------------------------------------------------- arm
export interface ArmProps {
  shoulder: Pt;
  /** Where the wrist must end up. The arm stretches like rubber to reach it. */
  wrist: Pt;
  /** Bend direction hint: +1 elbow below the line, -1 above. */
  bend: 1 | -1;
}
export interface ArmPart {
  /** Draws sleeve, elbow, forearm, wrist. Returns the direction the forearm leaves the wrist (radians). */
  draw(c: Ctx, p: ArmProps): { wristAngle: number; elbow: Pt };
}

// -------------------------------------------------------------- character
export type FaceName =
  | 'idle'
  | 'focused'
  | 'scared'
  | 'wide'
  | 'chewing'
  | 'messy'
  | 'victorious'
  | 'stuffed';

export interface CharacterProps {
  /** 0 = stretched tall (mouth high) .. 1 = crouched forward (mouth low). */
  crouch: number;
  /** 0..100 */
  belly: number;
  face: FaceName;
  time: number;
}
export interface CharacterAnchors {
  /** Right-hand shoulder (the feeding arm), in character space. */
  shoulder: Pt;
  mouth: Pt;
  head: Pt;
  /** Rest position for the feeding wrist (hand relaxed on the lap). */
  restWrist: Pt;
}
export interface CharacterPart {
  readonly id: 'selam' | 'dawit';
  readonly name: string;
  /** Which way the character faces in the scene: +1 right, -1 left. */
  readonly facing: 1 | -1;
  /** Which view of the hand the viewer sees. */
  readonly handView: HandView;
  anchors(p: CharacterProps): CharacterAnchors;
  /**
   * Layer 1, behind everything: stool, legs and anything on the far side.
   * Local origin = hip on the stool; already in the character's own facing (no outside mirroring).
   */
  drawBehind(c: Ctx, p: CharacterProps): void;
  /**
   * Layer 2: torso, clothes, neck, head, hair, face. The feeding arm is drawn BEFORE this layer when
   * `armBehindTorso` is true (Dawit: his right arm starts at his far shoulder, behind his chest),
   * and AFTER it otherwise (Selam: her right arm is the one nearest the viewer).
   */
  drawBody(c: Ctx, p: CharacterProps): void;
  /** Layer 3, over the arm: near-side cloth, hair strands, the resting hand. */
  drawFront(c: Ctx, p: CharacterProps): void;
  /** Skin, sleeve and arm lengths for the feeding arm. */
  arm: ArmStyle;
  /** Whether the feeding arm is drawn before (behind) the torso. */
  armBehindTorso: boolean;
}

export const BELLY_STAGES = [0, 20, 45, 70, 92] as const;
export function bellyStage(belly: number): 0 | 1 | 2 | 3 | 4 {
  let s = 0;
  for (let i = 0; i < BELLY_STAGES.length; i++) if (belly >= BELLY_STAGES[i]) s = i;
  return s as 0 | 1 | 2 | 3 | 4;
}
