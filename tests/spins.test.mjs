import test from 'node:test';
import assert from 'node:assert/strict';
import { SPINS, flyBall, launch } from '../src/sim/index.js';
import { newBall } from '../src/sim/ball.js';

// Flies a 22 metre free kick and returns every point of it, seen as if the kick always went to +x.
const fly = (spin, { dir = 1, power = 0.7, luck = null, curl = 0 } = {}) => {
  const b = newBall(), f = launch(b, { x: dir * 22, y: 1.5, z: dir * 2 }, { spin, dir, power, luck, curl }), out = [{ x: 0, y: b.y, z: 0 }]; Object.assign(b, f.v, f.spin);
  while (b.x * dir < 22 && out.length < 300) { flyBall(b, 1 / 60); out.push({ x: b.x * dir, y: b.y, z: b.z * dir }); } return Object.assign(out, { T: f.T });
};
const end = (p) => p[p.length - 1], top = (p) => Math.max(...p.map((q) => q.y)), side = (p) => { const m = p[p.length >> 1]; return m.z - (m.x / 22) * 2; };

test('every spin arrives at the target, both ways along the pitch and at every strength', () => {
  for (const { id } of SPINS) for (const dir of [1, -1]) for (const power of [0, 0.5, 1]) { const e = end(fly(id, { dir, power })); assert.ok(Math.abs(e.z - 2) < 0.35 && Math.abs(e.y - 1.5) < 0.35, `${id} ${dir} ${power} ${JSON.stringify(e)}`); }
});
test('each spin flies in its own way, the same for both teams', () => {
  for (const dir of [1, -1]) {
    const p = Object.fromEntries(SPINS.map(({ id }) => [id, fly(id, { dir })]));
    assert.ok(side(p.left) > 0.5 && side(p.right) < -0.5 && Math.abs(side(p.straight)) < 0.1, 'curls swing out and come back');
    assert.ok(top(p.dip) > top(p.straight) + 0.5, 'a dipping kick goes higher first'); assert.ok(p.float.T > p.straight.T * 1.3, 'a floated kick takes longer');
  }
  assert.ok(fly('straight', { power: 1 }).T < fly('straight', { power: 0 }).T * 0.7, 'strength is speed');
});
test('a knuckleball weaves, differently each time but never far off, and the same luck gives the same flight', () => {
  const ends = Array.from({ length: 40 }, (_, i) => end(fly('knuckle', { luck: i / 40 })).z - 2), far = Math.max(...ends.map(Math.abs));
  assert.ok(far > 0.25 && far < 1.1, String(far)); assert.ok(Math.min(...ends) < -0.15 && Math.max(...ends) > 0.15);
  assert.deepEqual(end(fly('knuckle', { luck: 0.3 })), end(fly('knuckle', { luck: 0.3 })));
});
