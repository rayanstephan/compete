// The Cross button: when it can be used, and that the ball reaches a teammate in the box, high enough to head.
import test from 'node:test';
import assert from 'node:assert/strict';
import { canCross, createMatch, emptyInput, step } from '../src/sim/index.js';
import { pack, unpack } from '../src/net/games.js';

const side = (k, n) => Array.from({ length: n }, (_, i) => ({ id: k + i, height: 180, foot: 'R', ratings: { pac: 80, sho: 80, pas: 80, dri: 80, def: 70, phy: 75, gk: i ? 10 : 82 } }));
function wide(format, seed, ends, z) {
  const m = createMatch({ format, difficulty: 'easy', seed, half: 120, humans: [{ team: 0 }], lineups: [side('a', format), side('b', format)] }), P = m.pitch;
  m.ends = ends; for (let i = 0; i < 5; i++) step(m, [emptyInput()]); m.phase = 'play'; m.restart = null;
  for (const p of m.players) if (!p.gk) { p.x *= ends === 1 ? 1 : -1; p.x += ends * P.length * 0.22; }
  const c = m.controllers[0], p = m.players[c.player]; Object.assign(p, { x: ends * P.length * 0.36, z: z * P.width * 0.38, vx: 0, vz: 0, act: null }); Object.assign(m.ball, { owner: p.i, x: p.x + ends * 0.4, z: p.z, y: 0.11, last: p.i, lastTeam: 0, held: false, shot: null });
  return m;
}

test('a cross comes in high, near a teammate, in front of goal, whichever way they attack', () => {
  let n = 0, met = 0, heads = 0;
  for (const format of [5, 7, 11, 4]) for (const ends of [1, -1]) for (const z of [1, -1]) for (let s = 1; s <= 10; s++) {
    const m = wide(format, s * 13, ends, z), P = m.pitch, from = m.controllers[0].player; assert.ok(canCross(m, m.players[from])); let e = null, out = false;
    for (let t = 0; t < 200 && !out; t++) {
      step(m, [{ ...emptyInput(), cross: t < 4 + (s % 4) * 8, shoot: !!e && t % 40 > 5 }]); e ??= m.events.find((q) => q.cross);
      if (!e) continue; const b = m.ball, q = m.players[e.to]; assert.ok(!m.players[e.to].gk && q.team === 0);
      if (m.events.some((v) => v.type === 'shot' && (v.header || v.over || v.volley))) { heads++; met++; out = true; } else if (b.y < 2.2 && b.vy < 0 && Math.hypot(b.x - q.x, b.z - q.z) < 1.8) { met++; out = true; } else if (m.phase !== 'play') out = true;
    }
    assert.ok(e, 'it was kicked'); n++;
  }
  console.log(`${met} of ${n} reached a teammate, ${heads} hit first time`); assert.ok(met / n > 0.6, `${met} of ${n}`);
});
test('only from out wide near their goal, and it fits in the online controls', () => {
  const m = wide(7, 3, 1, 1), p = m.players[m.controllers[0].player]; p.z = 1; assert.ok(!canCross(m, p)); p.z = m.pitch.width * 0.4; p.x = 0; assert.ok(!canCross(m, p));
  const i = { ...emptyInput(), cross: true, x: 1 }; assert.deepEqual(unpack(pack(i)), i);
});
