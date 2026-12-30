// Ridiculous Mode: the ways a ball can fly that no real ball can. While b.fly is set, flyBall() follows this path instead of the
// laws of physics, in the match and in every prediction alike. A flight is plain data and never changes; b.flyT says how far along it is.
//   { kind, T, from, to, ... }   T: seconds from start to end    to: just behind the goal line
import { clamp, lerp } from './util.js';

export const FLIGHT = {
  behind: 0.35,                       // metres behind the line where a flight ends and the net takes over
  rocket: { start: 13, push: 46 },    // m/s off the foot, and m/s^2 after that
  super: { speed: 36, past: 11, rise: 0.3 }, // past: metres it goes on behind the line, through the net. rise: how steeply
  banana: { speed: 21, wide: 0.42, least: 3.5, most: 10, high: 1.3 }, // wide: how far out it swings, as a share of the distance
  moon: { up: 0.95, round: 1.5, down: 1.5, at: { x: 10, y: 112, z: -60 }, size: 14, orbit: 22 },
  meteor: { time: 0.62 },
};
const M = FLIGHT.moon, mix = (a, b, u) => ({ x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u), z: lerp(a.z, b.z, u) });
const arc = (a, c, b, u) => mix(mix(a, c, u), mix(c, b, u), u);
const orbit = (f, u) => { const a = 0.9 + u * Math.PI * 2; return { x: f.dir * M.at.x + Math.cos(a) * M.orbit, y: M.at.y + Math.sin(a) * 5, z: M.at.z + Math.sin(a) * M.orbit }; };

export const moonAt = (dir) => ({ x: dir * M.at.x, y: M.at.y, z: M.at.z });
export const moonStage = (t) => (t < M.up ? 0 : t < M.up + M.round ? 1 : 2);

export function flightAt(f, t) {
  const u = clamp(t / f.T, 0, 1), { from, to } = f;
  switch (f.kind) {
    case 'rocket': { const R = FLIGHT.rocket, s = Math.min(1, (R.start * t + (R.push * t * t) / 2) / f.L), p = mix(from, to, s); p.y += Math.sin(s * Math.PI) * 0.45; p.z += Math.sin(s * 14) * 0.22 * Math.sin(s * Math.PI); return p; }
    case 'super': { const d = FLIGHT.super.speed * t, p = mix(from, to, d / f.L); if (d > f.L) p.y = to.y + Math.max(0, d - f.L - 1.4) * FLIGHT.super.rise; return p; }
    case 'banana': { const p = mix(from, to, u), k = Math.sin(Math.PI * Math.pow(Math.min(1, u / f.line), 1.5)); p.z += f.swing * k; p.y += FLIGHT.banana.high * k; return p; }
    case 'meteor': return arc(from, { x: to.x - f.dir * 6, y: to.y + 7, z: to.z * 0.8 }, to, u * u * 0.6 + u * 0.4);
    case 'moon': {
      if (t < M.up) { const k = t / M.up, a = orbit(f, 0); return arc(from, { x: from.x, y: a.y * 0.6, z: from.z }, a, k * k * 0.7 + k * 0.3); }
      if (t < M.up + M.round) return orbit(f, (t - M.up) / M.round);
      const k = clamp((t - M.up - M.round) / M.down, 0, 1); // slower near the end, so that you see it go in
      return arc(orbit(f, 1), { x: to.x - f.dir * 7, y: to.y + 11, z: to.z * 0.6 }, to, 0.3 * k + 0.7 * (1 - (1 - k) ** 3));
    }
  }
}

/**
 * A ridiculous kick from b to a point on the goal line, in the same shape as launch() in spins.js: put v and spin on the ball.
 * to: { y, z }    dir: +1 or -1, the way to goal    P: the pitch    T: seconds to the goal line
 */
export function wildKick(kind, b, to, dir, P) {
  const X = P.length / 2, half = P.goalW / 2, from = { x: b.x, y: b.y, z: b.z };
  const end = { x: dir * (X + FLIGHT.behind), y: clamp(to.y, 0.3, P.goalH - 0.45), z: clamp(to.z, 0.5 - half, half - 0.5) };
  const L = Math.hypot(end.x - b.x, end.y - b.y, end.z - b.z), f = { kind, T: 1, from, to: end, dir, L };
  if (kind === 'rocket') { const { start: s, push: a } = FLIGHT.rocket; f.T = (Math.sqrt(s * s + 2 * a * L) - s) / a; }
  if (kind === 'super') f.T = (L + FLIGHT.super.past) / FLIGHT.super.speed;
  if (kind === 'meteor') f.T = FLIGHT.meteor.time;
  if (kind === 'moon') f.T = M.up + M.round + M.down;
  if (kind === 'banana') {
    const B = FLIGHT.banana, side = Math.sign(Math.abs(b.z) > half ? b.z : end.z) || 1; end.z = side * (half - 0.7); f.T = Math.max(0.85, L / B.speed);
    const room = Math.max(1, P.width / 2 - 0.8 - Math.max(side * from.z, side * end.z)); f.swing = side * Math.min(room, clamp(L * B.wide, B.least, B.most)); // it stays on the pitch
  }
  // The point asked for is on the goal line, not behind it.
  f.line = clamp((dir * X - b.x) / (end.x - b.x || dir), 0.1, 1); end.z = clamp(b.z + (end.z - b.z) / f.line, 0.15 - half, half - 0.15);
  const n = flightAt(f, 1 / 60), v = { vx: (n.x - b.x) * 60, vy: (n.y - b.y) * 60, vz: (n.z - b.z) * 60, fly: f, flyT: 0, wild: kind };
  return { v, spin: { sx: 0, sy: kind === 'banana' ? Math.sign(f.swing) * 25 : 0, sz: kind === 'banana' ? 0 : -dir * 25 }, T: kind === 'super' ? L / FLIGHT.super.speed : f.T, L };
}

// One step along the flight.
export function followFlight(b, dt) {
  const f = b.fly, was = flightAt(f, b.flyT), p = flightAt(f, (b.flyT += dt));
  b.vx = (p.x - was.x) / dt; b.vy = (p.y - was.y) / dt; b.vz = (p.z - was.z) / dt; b.x = p.x; b.y = p.y; b.z = p.z;
  if (b.flyT < f.T) return;
  b.fly = null; if (f.kind === 'super') { b.gone = true; b.vx = b.vy = b.vz = 0; } // somewhere in the stand
}
