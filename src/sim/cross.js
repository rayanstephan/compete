// Crosses: a high ball into the box from out wide, for a header, a volley or a bicycle kick.
import { CROSS } from './constants.js';
import { clamp, dist, hyp, lerp, rndN } from './util.js';
import { dirOf, release } from './kicks.js';
import { solveKick } from './ball.js';

// Out wide in the last part of the pitch with the ball: the button shows, and teammates start running in.
export function canCross(m, p) {
  if (!p || m.practice || m.ball.owner !== p.i || m.ball.held || m.phase !== 'play') return false;
  const P = m.pitch; return p.x * dirOf(m, p.team) > P.length * (0.5 - CROSS.deep) && Math.abs(p.z) > P.width * CROSS.wide;
}

// far 0: the near post, 1: beyond the far post.
const across = (P, side, far) => side * lerp(0.35, -0.75, far) * P.goalW;

// Two teammates attack the near and the far post while the ball is out wide.
export function fillBox(m, p) {
  const free = m.players.filter((q) => q.team === p.team && q !== p && !q.gk && !q.off && !m.steered[q.i] && !q.act?.lock), d = dirOf(m, p.team), P = m.pitch;
  for (const far of [0.75, 0.2]) {
    const s = { x: d * (P.length / 2 - P.boxDepth * CROSS.drop[1]), z: across(P, Math.sign(p.z) || 1, far) }, q = free.sort((a, b) => dist(a, s) - dist(b, s)).shift(); if (!q) return;
    q.runT = 0.3; q.runX = s.x - d * CROSS.wait; q.runZ = s.z; // a few steps short, to arrive with the ball
  }
}

// power 0..1: near post to far post. It drops close to there, where a teammate can meet it and defenders are furthest away.
export function doCross(m, p, { power = 0.5, err = 1 }) {
  const b = m.ball, P = m.pitch, d = dirOf(m, p.team), time = (L) => CROSS.time + L * CROSS.perMetre, on = (q) => !q.off && !q.gk && q !== p && !(q.stun > 0);
  const mates = m.players.filter((q) => q.team === p.team && on(q)), others = m.players.filter((q) => q.team !== p.team && on(q)), side = Math.sign(p.z) || 1; let to = null, best = -1e9;
  for (const shift of [-0.3, -0.15, 0, 0.15, 0.3]) for (const out of CROSS.drop) {
    const s = { x: d * (P.length / 2 - P.boxDepth * out), z: across(P, side, power + shift) }, T = time(dist(b, s));
    const late = (q, v) => Math.max(0, hyp(q.x + q.vx * 0.3 - s.x, q.z + q.vz * 0.3 - s.z) - v * T), guard = Math.min(3, ...others.map((q) => hyp(q.x + q.vx * 0.3 - s.x, q.z + q.vz * 0.3 - s.z)));
    for (const q of mates) { const g = late(q, CROSS.run), v = guard * 0.8 - g * 1.5 - Math.abs(shift) * 2; if (v > best) { best = v; to = { q, g, ...s }; } }
  }
  if (!to) return;
  // If nobody can get there in time, it is pulled back towards whoever is closest.
  const { q, g } = to, G = hyp(q.x - to.x, q.z - to.z), k = g > 0 ? g / G : 0, off = err * CROSS.err * clamp((100 - p.r.pas) / 60, 0.15, 1);
  const x = clamp(lerp(to.x, q.x, k) + rndN(m) * off, -P.length / 2 + 1, P.length / 2 - 1), z = clamp(lerp(to.z, q.z, k) + rndN(m) * off, -P.width / 2 + 1, P.width / 2 - 1), L = hyp(x - b.x, z - b.z) || 1;
  const T = time(L), spin = { sx: -((z - b.z) / L) * 12, sy: 0, sz: ((x - b.x) / L) * 12 };
  release(m, p, solveKick(b, { x, y: CROSS.high, z }, T, spin), spin, q.i);
  q.runT = T; q.runX = x; q.runZ = z; b.foot = false; b.sure = false; b.cross = true;
  m.events.push({ type: 'pass', p: p.i, to: q.i, loft: true, through: false, lob: true, cross: true });
}
