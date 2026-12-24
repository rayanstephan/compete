import test from 'node:test';
import assert from 'node:assert/strict';
import { keepInside } from '../src/render/freecam.js';

// The five a side ground, as makeStadium reports it.
const S = { x: 33, far: 24, farR: 9, near: 31, nearR: 4, tiers: [{ o: 0, y: 1.25, n: 15, tread: 0.82, rise: 0.42 }, { o: 10.1, y: 10.65, n: 17, tread: 0.84, rise: 0.6 }], edge: 9.1, back: 24.38, roof: 27.35 };
const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`);

test('free camera: over the pitch it goes where it likes, but not under the grass', () => {
  const p = keepInside({ x: 5, y: 1, z: -3 }, S); near(p.x, 5); near(p.y, 1); near(p.z, -3);
  assert.ok(keepInside({ x: 0, y: -4, z: 0 }, S).y > 0.1);
});

test('free camera: flying hard in any direction never leaves the stadium or gets stuck', () => {
  for (const y0 of [0.3, 2, 9, 18, 26, 45]) for (let a = 0; a < 6.28; a += 0.13) for (const climb of [-0.3, 0, 0.3]) {
    const p = { x: 0, y: y0, z: 0 }, st = 0.35; keepInside(p, S);
    for (let i = 0; i < 400; i++) { const q = { ...p }; p.x += Math.cos(a) * st; p.z += Math.sin(a) * st; p.y += climb * st; keepInside(p, S); assert.ok(Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) < 1.6, 'no jumps'); }
    assert.ok(Math.abs(p.x) <= S.x + S.back - 2 && p.z <= S.near + S.back - 2 && p.z >= -S.far - S.back + 2, 'inside the back wall');
    if (p.y < 2) assert.ok(Math.abs(p.x) < S.x && p.z < S.near && p.z > -S.far, 'in front of the first row');
    if (p.y > S.roof - 2) assert.ok(Math.abs(p.x) < S.x + S.edge, 'in the opening of the roof');
    for (let i = 0; i < 400; i++) { const d = Math.hypot(p.x, p.z); if (d < 1) break; p.x -= (p.x / d) * st; p.z -= (p.z / d) * st; keepInside(p, S); }
    assert.ok(Math.hypot(p.x, p.z) < 1, 'and can come back');
  }
});
