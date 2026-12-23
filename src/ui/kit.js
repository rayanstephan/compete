// Dresses part of a screen in a club's own shirt: its colours, its stripes or hoops, and ink that reads on them.
const rgb = (h) => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const lum = (h) => { const [r, g, b] = rgb(h).map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return r * 0.2126 + g * 0.7152 + b * 0.0722; };
const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
export const mix = (a, b, t) => '#' + rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * t).toString(16).padStart(2, '0')).join('');
export const NIGHT = '#0d1016', CHALK = '#ffffff';

export function dress(el, kit) {
  let c1 = kit.shirt; const L = () => lum(c1), dark = () => ratio(L(), lum(NIGHT)), light = () => ratio(L(), 1);
  const on = light() >= 3.2 || light() > dark() ? CHALK : NIGHT;
  for (let i = 0; i < 12 && ratio(L(), lum(on)) < 4.6; i++) c1 = mix(c1, on === CHALK ? '#000000' : '#ffffff', 0.09); // nudge mid-tones until words are easy to read
  const c2 = kit.pattern !== 'plain' && kit.shirt2 !== kit.shirt ? kit.shirt2 : mix(c1, on === CHALK ? '#000000' : '#5b6472', 0.16);
  const band = mix(c1, c2, kit.pattern === 'plain' ? 1 : 0.2); // stripes stay faint, so names can sit on top of them
  const S = { '--c1': c1, '--c2': band, '--on': on, '--deep': mix(c1, '#000000', on === CHALK ? 0.42 : 0.16), '--wall': {
    stripes: `repeating-linear-gradient(90deg, ${c1} 0 64px, ${band} 64px 128px)`, hoops: `repeating-linear-gradient(0deg, ${c1} 0 64px, ${band} 64px 128px)`,
    half: `linear-gradient(90deg, ${c1} 50%, ${band} 50%)`, sash: `linear-gradient(115deg, ${c1} 38%, ${band} 38% 58%, ${c1} 58%)`,
  }[kit.pattern] ?? `linear-gradient(115deg, ${c1} 62%, ${band} 62%)` };
  for (const k in S) el.style.setProperty(k, S[k]);
  el.classList.add('dressed'); return el;
}
