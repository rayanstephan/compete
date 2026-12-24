// Goalkeepers: how many shots they stop and catch, and that better levels have better goalkeepers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, step, emptyInput } from '../src/sim/index.js';

const squad = (k) => Array.from({ length: 5 }, (_, i) => ({ id: k + i, height: 180, foot: 'R', ratings: { pac: 80, sho: 80, pas: 80, dri: 80, def: 70, phy: 75, gk: i ? 10 : 83 } }));
// The same shots at each level: { stopped, caught } as shares, for hard ones from seven metres.
function shots(difficulty, far = 7) {
  let stopped = 0, caught = 0, n = 0;
  for (let i = 0; i < 80; i++) {
    const m = createMatch({ format: 5, difficulty, seed: 50 + i * 37, half: 120, humans: [{ team: 0 }], lineups: [squad('a'), squad('b')] }), X = m.pitch.length / 2;
    m.phase = 'play'; m.restart = null; for (const p of m.players) if (!p.gk) { p.x = -X + 3; p.z = (p.i % 5) * 2 - 5; }
    const k = m.players[5], d = Math.sign(k.x), b = m.ball, z = ((i % 9) / 8 - 0.5) * m.pitch.goalW * 0.9, v = 30;
    Object.assign(b, { owner: -1, held: false, x: d * (X - far), y: 0.2, z: 0, vx: d * v, vy: (2 + (i % 4)) * (far > 7 ? 0.9 : 1), vz: (z * v) / far, sx: 0, sy: 0, sz: 0, last: 1, lastTeam: 0, block: 1, blockT: 0.3, target: -1, shot: { by: 1 } }); m.once = -1; m.predT = 0;
    n++; for (let t = 0; t < 90; t++) { step(m, [emptyInput()]); const e = m.events.find((q) => q.type === 'save'); if (e) { stopped++; if (e.held) caught++; break; } }
  }
  return { stopped: stopped / n, caught: caught / n };
}

test('goalkeepers stop most shots even from close, catch many, and get better with the level', () => {
  const r = ['easy', 'medium', 'hard', 'extreme'].map((l) => shots(l));
  assert.ok(r[0].stopped > 0.8 && r[0].caught > 0.3);
  assert.ok(r[3].stopped >= r[0].stopped && r[3].caught > r[0].caught + 0.1);
});

test('nobody is unbeatable: some hard, well placed shots from fifteen metres go in, fewest on Extreme', () => {
  const r = ['easy', 'extreme'].map((l) => shots(l, 15)); assert.ok(r[0].stopped > 0.6 && r[0].stopped < 0.97, `${r[0].stopped}`); assert.ok(r[1].stopped >= r[0].stopped, `${r[1].stopped}`);
});
