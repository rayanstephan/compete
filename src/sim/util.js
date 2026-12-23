export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const hyp = (a, b) => Math.sqrt(a * a + b * b);
export const dist = (a, b) => hyp(a.x - b.x, a.z - b.z);
export const wrap = (a) => {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
};
// Distance from point p to segment a-b, plus how far along (0..1) the nearest point is.
export function segDist(p, a, b) {
  const dx = b.x - a.x, dz = b.z - a.z;
  const l2 = dx * dx + dz * dz || 1e-6;
  const t = clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / l2, 0, 1);
  return { d: hyp(p.x - a.x - dx * t, p.z - a.z - dz * t), t };
}
// Seeded random numbers. The seed is part of the match state, so a match can be replayed
// or kept in step across devices.
export function rnd(m) {
  m.seed = (m.seed + 0x6d2b79f5) | 0;
  let t = Math.imul(m.seed ^ (m.seed >>> 15), 1 | m.seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const rndN = (m) => rnd(m) + rnd(m) + rnd(m) - 1.5; // roughly bell shaped, about -1.5..1.5
