import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../vendor/three.js';
import { fieldView, FIELD } from '../src/render/field-view.js';
import { turned } from '../src/input/input.js';
import { FORMATS } from '../src/sim/index.js';

const SCREENS = [1024 / 768, 1133 / 744, 844 / 390, 390 / 844];
const onScreen = (v, aspect, x, y, z) => { const c = new T.PerspectiveCamera(v.fov, aspect, 0.5, 400); c.position.set(...v.pos); c.lookAt(...v.look); c.updateMatrixWorld(); c.updateProjectionMatrix(); return new T.Vector3(x, y, z).project(c); };

test('field camera: the ball is always in the picture, wherever it is and whoever has it', () => {
  for (const P of Object.values(FORMATS)) for (const aspect of SCREENS) for (const d of [1, -1]) for (const own of [0, 1]) for (let u = -1; u <= 1; u += 0.1) for (let w = -1; w <= 1; w += 0.25) {
    const b = { x: (u * P.length) / 2, z: (w * P.width) / 2 }, v = fieldView({ P, d, b, aspect, own }), q = onScreen(v, aspect, b.x, 0.1, b.z);
    assert.ok(q.z < 1 && Math.abs(q.x) < 0.95 && Math.abs(q.y) < 0.95, `${P.length} m, screen ${aspect.toFixed(2)}, d ${d}, own ${own}, ball ${u.toFixed(1)} ${w}: ${q.x.toFixed(2)} ${q.y.toFixed(2)}`);
    assert.ok(v.pos[0] * d >= -P.length / 2 - FIELD.stand - 1e-9, 'never in the seats behind your goal');
  }
});

test('field camera: up the screen is the way you attack, and right is right', () => {
  for (const d of [1, -1]) for (const [x, z, sx, sy] of [[0, -1, 0, 1], [0, 1, 0, -1], [1, 0, 1, 0], [-1, 0, -1, 0]]) {
    const i = turned({ x, z }, d), v = fieldView({ P: FORMATS[5], d, b: { x: 0, z: 0 }, aspect: 1.33 }), a = onScreen(v, 1.33, 0, 0, 0), b = onScreen(v, 1.33, i.x * 2, 0, i.z * 2);
    if (sx) assert.equal(Math.sign(b.x - a.x), sx); else assert.ok(Math.abs(b.x - a.x) < 0.02);
    if (sy) { assert.equal(Math.sign(b.y - a.y), sy); assert.equal(Math.sign(i.x), sy * d, 'up is towards their goal'); }
  }
  assert.deepEqual(turned({ x: 0.3, z: -0.4 }, 0), { x: 0.3, z: -0.4 }, 'from the side nothing turns');
});
