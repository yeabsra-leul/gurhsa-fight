/**
 * Every game-rule number lives here, in human units (seconds, pixels-of-mouth-height).
 * `deriveRules` converts seconds to whole ticks exactly once; `step` only sees `Rules`.
 */
export interface GameConfig {
  tickRate: number;

  // Mouth height (y). Only a logical coordinate; the renderer decides pixels.
  minY: number;
  maxY: number;
  startY: number; // both players start every round here (keeps the mirror symmetric)

  // Movement
  moveSpeed: number; // y units / second
  chargeSlowdown: number; // at full size, speed is reduced by this fraction
  chewSlowdown: number; // while chewing, speed is reduced by this fraction

  // Charging
  chargeFullSeconds: number; // size = clamp(charge / this, minSize, 1)
  minSize: number;
  /** A release before this much charge keeps charging by itself, then throws exactly here. */
  minChargeSeconds: number;
  overchargeSeconds: number; // charge beyond this and the food falls apart

  // Throwing. Arm travel is 0..1; the renderer maps it to pixels.
  windupSeconds: number; // 0.2 in every mode: a visible, fair wind-up before the arm flies
  travelBaseSeconds: number;
  travelSizeSeconds: number; // total = base + size * this
  retractSeconds: number;

  // Hits
  hitBaseTolerance: number; // hit if |dy| < base + size * sizeTolerance
  hitSizeTolerance: number;
  messyTolerance: number; // a near miss under this is a messy face (visual only)
  bellyBase: number; // belly += base + size * size
  bellySize: number;
  chewSeconds: number; // chewing = immune, loses charge, cannot charge
  messSeconds: number; // visual only
  spillSeconds: number; // visual only: how long the "falling apart" pose shows

  // Clash
  clashCombinedTravel: number;
  clashMinTravel: number; // BOTH arms must have travelled at least this far
  clashTolerance: number; // |dy| < this

  // Match
  bellyMax: number;
  winsNeeded: number; // best of 3
  countdownSeconds: number;
  roundOverSeconds: number;
}

export const CONFIG: GameConfig = {
  tickRate: 60,

  minY: 170,
  maxY: 380,
  startY: 275,

  moveSpeed: 430,
  chargeSlowdown: 0.4,
  chewSlowdown: 0.4,

  chargeFullSeconds: 1.6,
  minSize: 0.15,
  minChargeSeconds: 0.25,
  overchargeSeconds: 2.3,

  windupSeconds: 0.2,
  travelBaseSeconds: 0.36,
  travelSizeSeconds: 0.2,
  retractSeconds: 0.28,

  hitBaseTolerance: 28,
  hitSizeTolerance: 20,
  messyTolerance: 85,
  bellyBase: 4,
  bellySize: 28,
  chewSeconds: 0.75,
  messSeconds: 2.5,
  spillSeconds: 0.6,

  clashCombinedTravel: 0.9,
  clashMinTravel: 0.15,
  clashTolerance: 48,

  bellyMax: 100,
  winsNeeded: 2,
  countdownSeconds: 3,
  roundOverSeconds: 2,
};

/** Config converted for the simulation: timers are whole ticks. */
export interface Rules {
  tickRate: number;
  minY: number;
  maxY: number;
  startY: number;
  speedPerTick: number;
  chargeSlowdown: number;
  chewSlowdown: number;
  chargeFullTicks: number;
  minSize: number;
  minChargeTicks: number;
  overchargeTicks: number;
  windupTicks: number;
  retractTicks: number;
  chewTicks: number;
  messTicks: number;
  spillTicks: number;
  countdownTicks: number;
  roundOverTicks: number;
  hitBaseTolerance: number;
  hitSizeTolerance: number;
  messyTolerance: number;
  bellyBase: number;
  bellySize: number;
  clashCombinedTravel: number;
  clashMinTravel: number;
  clashTolerance: number;
  bellyMax: number;
  winsNeeded: number;
  /** Whole ticks the arm takes to reach the target for a gursha of this size. */
  outTicks(size: number): number;
}

export function deriveRules(c: GameConfig): Rules {
  const ticks = (seconds: number) => Math.round(seconds * c.tickRate);
  return {
    tickRate: c.tickRate,
    minY: c.minY,
    maxY: c.maxY,
    startY: c.startY,
    speedPerTick: c.moveSpeed / c.tickRate,
    chargeSlowdown: c.chargeSlowdown,
    chewSlowdown: c.chewSlowdown,
    chargeFullTicks: ticks(c.chargeFullSeconds),
    minSize: c.minSize,
    minChargeTicks: Math.max(1, ticks(c.minChargeSeconds)),
    overchargeTicks: ticks(c.overchargeSeconds),
    windupTicks: ticks(c.windupSeconds),
    retractTicks: Math.max(1, ticks(c.retractSeconds)),
    chewTicks: ticks(c.chewSeconds),
    messTicks: ticks(c.messSeconds),
    spillTicks: ticks(c.spillSeconds),
    countdownTicks: ticks(c.countdownSeconds),
    roundOverTicks: ticks(c.roundOverSeconds),
    hitBaseTolerance: c.hitBaseTolerance,
    hitSizeTolerance: c.hitSizeTolerance,
    messyTolerance: c.messyTolerance,
    bellyBase: c.bellyBase,
    bellySize: c.bellySize,
    clashCombinedTravel: c.clashCombinedTravel,
    clashMinTravel: c.clashMinTravel,
    clashTolerance: c.clashTolerance,
    bellyMax: c.bellyMax,
    winsNeeded: c.winsNeeded,
    outTicks: (size) => Math.max(1, ticks(c.travelBaseSeconds + c.travelSizeSeconds * size)),
  };
}

export const RULES: Rules = deriveRules(CONFIG);

/**
 * Game variants are plain config overrides, used the same way by solo and online play.
 * Every one must pass the balance test (test/rules.test.ts).
 */
export const VARIANTS = {
  classic: {},
  quick: { bellyMax: 60 },
  feast: { bellyMax: 160 },
  grandma: { chargeFullSeconds: 1.0, overchargeSeconds: 1.4 },
} as const satisfies Record<string, Partial<GameConfig>>;

export type VariantId = keyof typeof VARIANTS;
export const VARIANT_IDS = Object.keys(VARIANTS) as VariantId[];

export function isVariantId(v: unknown): v is VariantId {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(VARIANTS, v);
}

export function rulesForVariant(id: VariantId): Rules {
  return deriveRules({ ...CONFIG, ...VARIANTS[id] });
}
