// What the game and the online server (server/worker.js) must agree on. Raise VERSION when an older
// copy of the game could no longer play with a newer one.
export const VERSION = 2;
export const MAX_PEOPLE = 8;
export const MAX_SIDE = 4;

// Room codes: no vowels, so no accidental words, and nothing that looks like something else (0/O, 1/I, 5/S, 2/Z, 8/B).
export const CODE_CHARS = 'CDFHJKMNPRTVWXY34679';
export const CODE_LENGTH = 6;
export const cleanCode = (s) => [...String(s ?? '').toUpperCase()].filter((c) => CODE_CHARS.includes(c)).join('').slice(0, CODE_LENGTH);

// People pick a name from this list. Nobody can type one, so nobody can type anything else either.
export const NICKS = ['Peter', 'Rocket', 'Tiger', 'Comet', 'Falcon', 'Turbo', 'Wizard', 'Shark', 'Thunder', 'Panther', 'Ninja', 'Captain', 'Dragon', 'Blaze', 'Cobra', 'Legend'];

// First byte of a binary message.
export const FRAME = { STATE: 1, INPUT: 3 };
export const MAX_STATE = 128 * 1024, MAX_INPUT = 1024, MAX_TEXT = 8192;

// Settings and looks travel as short words, numbers and colours only. Sentences do not get through.
const WORD = /^[a-zA-Z0-9#._-]{0,48}$/;
export function plainOnly(v, depth = 0) {
  if (v === null || typeof v === 'boolean') return true;
  if (typeof v === 'number') return Number.isFinite(v);
  if (typeof v === 'string') return WORD.test(v);
  if (typeof v !== 'object' || depth > 4) return false;
  const e = Object.entries(v);
  return e.length <= 40 && e.every(([k, x]) => WORD.test(k) && plainOnly(x, depth + 1));
}
