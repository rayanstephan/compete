import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createMatch, step, emptyInput, DT } from '../src/sim/index.js';
import { flyBall, newBall, rollSpeed, solveKick } from '../src/sim/ball.js';

const side = (k, n) => Array.from({ length: n }, (_, i) => ({ id: k + i, height: 180, foot: 'R', ratings: { pac: 80, sho: 80, pas: 80, dri: 80, def: 70, phy: 75, gk: i ? 10 : 82 } }));
const game = (o = {}) => createMatch({ format: 5, difficulty: 'medium', seed: 5, half: 30, lineups: [side('a', o.format ?? 5), side('b', o.format ?? 5)], ...o });

test('a solved kick lands where it was aimed, even with curl', () => {
  const b = { ...newBall(), x: 0, z: 0 }, t = { x: 20, y: 1.5, z: 4 }, spin = { sx: 0, sy: 25, sz: 5 };
  Object.assign(b, solveKick(b, t, 1, spin), spin); for (let i = 0; i < 60; i++) flyBall(b, DT);
  assert.ok(Math.hypot(b.x - t.x, b.y - t.y, b.z - t.z) < 0.15, JSON.stringify(b));
});
test('a ground pass arrives at about the speed asked for', () => {
  const b = { ...newBall(), vx: rollSpeed(15, 5) }; while (b.x < 15) flyBall(b, DT);
  assert.ok(Math.abs(b.vx - 5) < 0.6, String(b.vx));
});
for (const format of [5, 7, 11]) test(`${format} a side plays to full time with sane numbers`, () => {
  const m = game({ format }); let n = 0;
  while (m.phase !== 'full') {
    step(m); assert.ok(++n < 60 * 400, 'match never ended');
    for (const p of m.players) assert.ok(Number.isFinite(p.x + p.z + p.vx + p.vz + p.face));
    assert.ok(Number.isFinite(m.ball.x + m.ball.y + m.ball.z)); assert.ok(m.ball.y > 0 && Math.abs(m.ball.x) < 200);
  }
  assert.equal(m.scorers.length, m.score[0] + m.score[1]);
});
test('same seed and inputs give the same match', () => {
  const run = () => { const m = game({ humans: [{ team: 0 }] }); for (let i = 0; i < 2500; i++) step(m, [{ ...emptyInput(), x: Math.sin(i / 50), z: Math.cos(i / 70), pass: i % 90 < 5, shoot: i % 200 > 170 }]); return JSON.stringify([m.score, m.ball, m.players.map((p) => [p.x, p.z])]); };
  assert.equal(run(), run());
});
test('the player taking a kick-off is steered by the human, and a pass starts play', () => {
  const m = game({ humans: [{ team: 0 }] }); step(m, [emptyInput()]);
  assert.equal(m.controllers[0].player, m.ball.owner);
  for (let i = 0; i < 30 && m.phase === 'set'; i++) step(m, [{ ...emptyInput(), x: -1, pass: i > 3 }]);
  assert.equal(m.phase, 'play');
});
test('a shot from close range beats an empty goal', () => {
  const m = game({ humans: [{ team: 0 }], difficulty: 'easy' }); m.phase = 'play'; m.restart = null;
  m.players.forEach((p) => { if (p.i) { p.x = -20 + (p.i % 3); p.z = -12 + p.i; } });
  const p = m.players[4]; Object.assign(p, { x: 14, z: 0, face: Math.PI / 2 }); Object.assign(m.ball, { x: 14.5, z: 0, owner: 4 });
  let scored = false; for (let i = 0; i < 200 && !scored; i++) { step(m, [{ ...emptyInput(), x: 1, shoot: i > 2 && i < 25 }]); scored = m.score[0] === 1; }
  assert.ok(scored);
});
test('every team can field a side, and every number and colour is usable', () => {
  const ix = JSON.parse(fs.readFileSync(new URL('../data/index.json', import.meta.url))); let n = 0;
  for (const l of ix.leagues) for (const t of JSON.parse(fs.readFileSync(new URL(`../data/leagues/${l.id}.json`, import.meta.url))).teams) {
    n++; assert.ok(t.squad.filter((p) => p.pos === 'GK').length >= 1, t.id); assert.ok(t.squad.length >= 14, t.id);
    for (const k of Object.values(t.kits)) for (const c of ['shirt', 'shirt2', 'sleeves', 'shorts', 'socks', 'number']) assert.match(k[c], /^#[0-9a-fA-F]{6}$/, `${t.id} ${c}`);
    assert.equal(new Set(t.squad.map((p) => p.n)).size, t.squad.length, `${t.id} repeats a shirt number`);
  }
  assert.equal(n, 126);
});
