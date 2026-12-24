// Peter, the star. His choices stay on this device.
import { makeRatings } from './teams.js';
const KEY = 'compete.star.v1', OLD_SKIN = '#cf9a72'; // OLD_SKIN: the first default, too dark; devices that saved it move to the new one
export const DEFAULT_STAR = {
  name: 'Peter', number: 7, height: 160, foot: 'L', feet: 2, boots: '#f2c230', // feet: 2 since Peter became left-footed; devices that saved the first default move over once
  look: { skin: '#e6bc92', hair: '#2b1c13', style: 'curlytop', beard: 0, eyes: '#4a2b17', face: 0.5, smile: 1, young: 1 },
};
export function loadStar() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s?.look?.skin === OLD_SKIN) s.look.skin = DEFAULT_STAR.look.skin;
    if (s?.look && !s.feet) { s.foot = DEFAULT_STAR.foot; s.feet = DEFAULT_STAR.feet; }
    if (s?.look) return { ...DEFAULT_STAR, ...s, look: { ...DEFAULT_STAR.look, ...s.look } };
  } catch { /* first visit, or storage is off */ }
  return structuredClone(DEFAULT_STAR);
}
export function saveStar(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* fine without */ } }
export const starPlayer = (s) => ({
  id: 'star', star: true, n: s.number, name: s.name, shirt: s.name.toUpperCase(), pos: 'FW', role: 'RW',
  height: s.height, foot: s.foot, overall: 90, ratings: { ...makeRatings(90, 'W', 'star'), pac: 93, dri: 92, sho: 89, pas: 86 },
  look: s.look, boots: s.boots,
});
