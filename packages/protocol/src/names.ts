// Player names: what is allowed, and the random ones offered by the dice.

/** Short enough to fit beside a belly bar on a phone. */
export const NAME_MAX = 16;

const FIRST = ['Spicy', 'Sneaky', 'Hungry', 'Mighty', 'Speedy', 'Sleepy', 'Fancy', 'Crispy', 'Sassy', 'Royal', 'Jolly', 'Greedy', 'Wild', 'Funky', 'Lucky', 'Turbo'];
const FOOD = ['Injera', 'Shiro', 'Kitfo', 'Tibs', 'Sambusa', 'Dabo', 'Kolo', 'Genfo', 'Firfir', 'Gomen', 'Ayib', 'Beyaynet', 'Chechebsa', 'Ambasha', 'Buna', 'Misir'];

/** A name like "Sneaky Sambusa", never the one passed in. */
export function randomName(not = '', random: () => number = Math.random): string {
  const pick = (list: string[]) => list[Math.floor(random() * list.length)]!;
  const name = `${pick(FIRST)} ${pick(FOOD)}`;
  return name === not ? randomName('', random) : name;
}

/** What a typed or received name becomes, or null if nothing is left of it. */
export function cleanName(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  // no control, invisible or text-direction characters; runs of spaces become one
  const plain = v.replace(/\s+/g, ' ').replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Co}]/gu, '').replace(/ {2,}/g, ' ').trim();
  return [...plain].slice(0, NAME_MAX).join('').trim() || null;
}
