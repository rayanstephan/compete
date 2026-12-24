import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createMatch, step, emptyInput, requestSub, DT } from '../src/sim/index.js';
import { foul, isOffside, noteOffside } from '../src/sim/rules.js';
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
  for (let i = 0; i < 30 && m.phase === 'set'; i++) step(m, [{ ...emptyInput(), x: -1, pass: i > 3 && i < 8 }]);
  assert.equal(m.phase, 'play');
});
test('an arcade goal knocks over defenders near it, nobody else, and all are up again for the kick-off', () => {
  const m = game({ format: 4, half: 120 }); let n = 0, seen = 0;
  while (seen < 3 && n++ < 60 * 400 && m.phase !== 'full') {
    step(m); const e = m.events.find((q) => q.type === 'goal'); if (!e) continue; seen++;
    const X = Math.sign(m.ball.x) * m.pitch.length / 2;
    for (const p of m.players) if (p.act?.type === 'flung' && p.act.t < 0.02) { assert.notEqual(p.team, e.team); assert.ok(Math.hypot(p.x - X, p.z) < 9.5); }
    while (m.phase === 'goal') step(m); assert.ok(m.players.every((p) => p.act?.type !== 'flung' && Math.abs(p.x) <= m.pitch.length / 2 && Math.abs(p.z) <= m.pitch.width / 2));
  }
  assert.ok(seen > 0);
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
test('arcade: the ball stays inside the walls and nobody commits a foul', () => {
  const m = game({ format: 4 }), P = m.pitch;
  while (m.phase !== 'full') { step(m); assert.ok(m.tick < 60 * 400); if (m.phase === 'play') { assert.ok(Math.abs(m.ball.z) <= P.width / 2 + 0.01); assert.ok(Math.abs(m.ball.x) <= P.length / 2 + 2); } assert.ok(!m.events.some((e) => ['out', 'foul', 'offside', 'card'].includes(e.type))); }
});
test('arcade: three goals in a row set the ball on fire, and a goal against puts it out', () => {
  const m = game({ format: 4 }), seen = []; const score = (team) => {
    while (m.phase !== 'set') step(m); m.phase = 'play'; m.restart = null; const d = team ? -1 : 1;
    m.players.forEach((p) => { p.x = -d * 10; p.act = null; }); Object.assign(m.ball, { owner: -1, x: d * 19.5, y: 1, z: 0, vx: d * 20, vy: 0, vz: 0, lastTeam: team, last: team ? 5 : 1 });
    for (let i = 0; i < 20 && m.phase === 'play'; i++) { step(m); seen.push(...m.events.map((e) => e.type)); } };
  score(0); score(0); assert.equal(m.fire, -1); score(0); assert.equal(m.fire, 0); assert.ok(m.players[2].hot && !m.players[6].hot);
  score(1); assert.equal(m.fire, -1); assert.ok(seen.includes('fire') && seen.includes('fireout'));
});
test('offside: a pass to someone beyond the last defender is stopped, but not from a throw', () => {
  const run = (free) => {
    const m = game({ format: 11, humans: [{ team: 0 }] }); m.phase = 'play'; m.restart = null;
    m.players.forEach((p) => { if (!p.gk) { p.x = p.team ? 8 : -30; p.z = 24 + (p.i % 5); } }); const a = m.players[8], q = m.players[10];
    Object.assign(a, { x: 5, z: 0 }); Object.assign(q, { x: 25, z: 0 }); Object.assign(m.ball, { x: 5.5, z: 0, owner: a.i, last: a.i, lastTeam: 0 }); m.freeKick = free;
    noteOffside(m, a); return isOffside(m, q); };
  assert.equal(run(false), true); assert.equal(run(true), false);
});
test('a foul in the box is a penalty, two yellows are a red, and the player leaves', () => {
  const m = game({ format: 11 }); m.phase = 'play'; m.restart = null; const on = m.players[10], p = m.players[14];
  Object.assign(on, { x: 45, z: 2, vx: 6, vz: 0 }); Object.assign(p, { x: 44, z: 2, yellow: 1 }); m.players.filter((q) => q.team === 1 && q !== p && !q.gk).forEach((q) => { q.x = 0; });
  foul(m, p, on, { slide: false, behind: false }); assert.equal(m.restart.type, 'penalty'); assert.ok(m.events.some((e) => e.type === 'card' && e.colour === 'red'));
  m.events.length = 0; for (let i = 0; i < 1200; i++) step(m); assert.ok(p.off); assert.notEqual(m.phase, 'out');
});
test('a substitution happens at the next break and uses up one change', () => {
  const sub = { id: 'new', height: 170, foot: 'L', pos: 'FW', overall: 80, ratings: side('x', 2)[1].ratings }, m = game({ benches: [[sub], []] });
  assert.ok(!requestSub(m, 0, 0, 'new')); assert.ok(requestSub(m, 0, 4, 'new')); let ev = null;
  while (!ev && m.phase !== 'full') { step(m); ev = m.events.find((e) => e.type === 'sub'); }
  assert.equal(ev.in, 'new'); assert.equal(m.players[4].id, 'new'); assert.equal(m.bench[0].length, 0); assert.equal(m.subsUsed[0], 1);
});

test('a device that saved Peter with the first skin tone moves to the new one, and other choices stay', async () => {
  const { loadStar, DEFAULT_STAR } = await import('../src/data/peter.js'), save = (look) => { globalThis.localStorage = { getItem: () => JSON.stringify({ number: 9, look }) }; };
  save({ skin: '#cf9a72', style: 'afro' }); assert.equal(loadStar().look.skin, DEFAULT_STAR.look.skin); assert.equal(loadStar().look.style, 'afro'); assert.equal(loadStar().number, 9);
  save({ skin: '#a87250' }); assert.equal(loadStar().look.skin, '#a87250'); delete globalThis.localStorage;
});
