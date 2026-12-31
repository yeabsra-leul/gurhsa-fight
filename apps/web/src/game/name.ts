// The player's own name, kept on this device. A first visit gets a random one.
import { cleanName, randomName } from '@gursha/protocol';

const KEY = 'gursha.name.v1';

export function loadName(): string {
  try {
    const saved = cleanName(localStorage.getItem(KEY));
    if (saved) return saved;
  } catch {
    // no storage: a new name each visit
  }
  const name = randomName();
  saveName(name);
  return name;
}

export function saveName(name: string): void {
  try {
    localStorage.setItem(KEY, name);
  } catch {
    // private mode or full: not worth failing for
  }
}
