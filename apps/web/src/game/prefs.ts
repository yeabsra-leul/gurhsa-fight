import { VARIANT_IDS, isVariantId, type VariantId } from '@gursha/core';
import { LEVELS, type Level } from '@gursha/ai';

export interface Prefs {
  difficulty: Level;
  variant: VariantId;
}

export const DEFAULT_PREFS: Prefs = { difficulty: 'medium', variant: 'classic' };
const KEY = 'gursha.prefs.v1';

/** Reads the last choices; anything missing or odd falls back to the defaults. */
export function loadPrefs(storage: Pick<Storage, 'getItem'> | undefined = safeStorage()): Prefs {
  try {
    const raw = JSON.parse(storage?.getItem(KEY) ?? 'null') as Partial<Prefs> | null;
    return {
      difficulty: LEVELS.includes(raw?.difficulty as Level) ? (raw!.difficulty as Level) : DEFAULT_PREFS.difficulty,
      variant: isVariantId(raw?.variant) ? raw!.variant : DEFAULT_PREFS.variant,
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function savePrefs(p: Prefs, storage: Pick<Storage, 'setItem'> | undefined = safeStorage()): void {
  try {
    storage?.setItem(KEY, JSON.stringify(p));
  } catch {
    // private mode or full: not worth failing for
  }
}

function safeStorage(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

export const VARIANT_INFO: Record<VariantId, { name: string; icon: string; blurb: string; hint: string }> = {
  classic: { name: 'Classic', icon: '🍲', blurb: 'The normal game.', hint: '' },
  spicy: { name: 'Spicy', icon: '🌶️', blurb: 'Get fed and your mouth is on fire: it sways, but you move and charge faster.', hint: 'Fed mouths catch fire!' },
  holiday: { name: 'Holiday', icon: '🥚', blurb: 'Throw through the floating golden egg for a double serving.', hint: 'Catch the egg: double serving!' },
  grandma: { name: 'Grandma', icon: '👵🏾', blurb: 'When Grandma looks in, stop charging, or she feeds you herself.', hint: 'Don’t charge while Grandma looks!' },
};
export const LEVEL_INFO: Record<Level, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
export { VARIANT_IDS, LEVELS };
