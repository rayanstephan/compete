// The ways to strike a free kick or penalty, for matches and the shootout alike. Every kick is worked out to arrive at
// its target on the goal line; the spin decides the way there, how fast it goes and how it fools the goalkeeper.
import { clamp, hyp, lerp } from './util.js';
import { solveKick, steady } from './ball.js';

//  turn: bend that comes with it, as the kicker sees it (+1 swings out to the right and comes back)
//  roll: rad/s, plus is topspin (drops), minus is backspin (hangs)     pace: share of the usual speed
//  wobble: m/s^2 of a ball without spin, when hit hard    wild: how much harder it is to place
//  rise: metres higher (+) or lower (-) than it will arrive that a goalkeeper expects it
export const SPINS = [
  { id: 'straight', label: 'Straight', hint: 'Straight and true', turn: 0, roll: 5, pace: 1, wobble: 0, wild: 1, rise: 0 },
  { id: 'left', label: 'Curl left', hint: 'Starts out right, bends left', turn: 0.75, roll: 5, pace: 0.95, wobble: 0, wild: 1, rise: 0 },
  { id: 'right', label: 'Curl right', hint: 'Starts out left, bends right', turn: -0.75, roll: 5, pace: 0.95, wobble: 0, wild: 1, rise: 0 },
  { id: 'dip', label: 'Dip', hint: 'Topspin: goes up, then drops late', turn: 0, roll: 75, pace: 0.96, wobble: 0, wild: 1.45, rise: 0.35 },
  { id: 'float', label: 'Float', hint: 'Backspin: slow, hangs in the air', turn: 0, roll: -42, pace: 0.66, wobble: 0, wild: 0.8, rise: -0.32 },
  { id: 'knuckle', label: 'Knuckle', hint: 'Knuckleball: no spin. Hit it hard and it wobbles', turn: 0, roll: 0, pace: 1.03, wobble: 24, wild: 1, rise: 0 },
];
export const spinOf = (id) => SPINS.find((s) => s.id === id) ?? SPINS[0];
// Names for the strengths, and where each begins on the 0 to 1 scale. Past the last one the ball gets hard to keep down.
export const STRENGTHS = [{ label: 'Soft', from: 0 }, { label: 'Medium', from: 0.35 }, { label: 'Hard', from: 0.65 }, { label: 'Blast', from: 0.9 }];

// Bend of the whole kick, -1..1 along z: what the person added plus what the spin brings. dir: the way the kick goes, +1 or -1.
export const bendOf = (id, curl = 0, dir = 1) => { const s = spinOf(id); return s.wobble ? 0 : clamp(curl + s.turn * dir, -1, 1); };

/**
 * How the ball leaves the foot. b: the ball (x, y, z). to: { x, y, z }, where it should cross the line.
 *   power 0..1, curl -1..1 along z (added to the spin's own bend), spin: an id from SPINS, dir: +1 or -1 along x
 *   slow, fast: m/s at power 0 and 1     bend: rad/s at full curl     ease: over 1 takes that much longer, to clear a wall
 *   luck: 0..1, picks how a knuckleball wobbles. Leave it out to get the path it would take without wobbling.
 * Returns { v, spin, T, L }: put v and spin on the ball with Object.assign. T: seconds to the target, L: metres.
 */
export function launch(b, to, { power, curl = 0, spin: id = 'straight', dir = 1, slow = 17, fast = 30, bend = 70, ease = 1, luck = null }) {
  const k = spinOf(id), L = hyp(to.x - b.x, to.z - b.z), T = (L / (lerp(slow, fast, clamp(power, 0, 1)) * k.pace)) * 1.03 * ease;
  const spin = { sx: 0, sy: bendOf(id, curl, dir) * dir * bend, sz: -dir * k.roll }, v = solveKick(b, to, T, spin);
  const h = hyp(v.vx, v.vz), kp = (luck ?? 0) * Math.PI * 2, kn = luck == null ? 0 : k.wobble * clamp((h - 14) / 12, 0, 1);
  if (kn) { const { side, up } = steady(kn, kp), { vx, vz } = v; v.vx -= (side * vz) / h; v.vz += (side * vx) / h; v.vy += up; }
  return { v, spin: { ...spin, kn, kp }, T, L };
}
