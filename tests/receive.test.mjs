// After a pass, the player it is meant for goes to meet the ball, also while the thumb still points where the pass was aimed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, step, emptyInput } from '../src/sim/index.js';

const side = (k) => Array.from({ length: 5 }, (_, i) => ({ id: k + i, height: 180, foot: 'R', ratings: { pac: 80, sho: 80, pas: 80, dri: 80, def: 70, phy: 75, gk: i ? 10 : 82 } }));
// One pass from the middle to a teammate on the move, nobody else near. Seconds until they have it, or Infinity.
function pass(s, held) {
  const m = createMatch({ format: 5, difficulty: 'easy', seed: s * 31 + 3, half: 200, humans: [{ team: 0 }], lineups: [side('a'), side('b')] }); step(m, [emptyInput()]); m.phase = 'play'; m.restart = null;
  m.players.forEach((p) => { if (p.team) p.off = !p.gk; else if (!p.gk) Object.assign(p, { x: -m.ends * 18, z: 10 + p.i }); });
  const a = (s % 12) / 2, v = (s % 3) * 3, run = (s % 7) * 0.9, q = m.players[2], x = Math.sin(a), z = Math.cos(a); m.controllers[0].player = 1;
  Object.assign(m.players[1], { x: 0, z: 0, vx: 0, vz: 0, face: Math.atan2(x, z) }); Object.assign(q, { x: x * 11, z: z * 11, vx: Math.sin(run) * v, vz: Math.cos(run) * v }); Object.assign(m.ball, { owner: 1, x: x * 0.4, z: z * 0.4, y: 0.11, last: 1, lastTeam: 0 });
  let at = -1; for (let t = 0; t < 260; t++) { step(m, [{ ...emptyInput(), x: at < 0 || held ? x : 0, z: at < 0 || held ? z : 0, pass: t > 2 && t < 10 }]); if (at < 0) { if (m.events.some((e) => e.type === 'pass')) at = t; } else if (m.ball.owner >= 0) return m.ball.owner === 2 ? (t - at) / 60 : Infinity; }
  return Infinity;
}
test('the receiver meets the pass as soon with the thumb still held as with it let go', () => {
  const mean = (held) => { let sum = 0; for (let s = 0; s < 60; s++) sum += pass(s, held); return sum / 60; }, held = mean(true), free = mean(false);
  assert.ok(held < 1 && Math.abs(held - free) < 0.1, `held ${held}, let go ${free}`);
});
