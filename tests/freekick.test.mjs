// Fouls, and lining up a free kick or a penalty.
import test from 'node:test';
import assert from 'node:assert/strict';
import { aimedKick, createMatch, emptyInput, flyBall, SPINS, step } from '../src/sim/index.js';
import { stopPlay } from '../src/sim/rules.js';

const side = (k, n) => Array.from({ length: n }, (_, i) => ({ id: k + i, height: 180, foot: 'R', ratings: { pac: 80, sho: 80, pas: 80, dri: 80, def: 70, phy: 75, gk: i ? 10 : 82 } }));
const game = (format, o = {}) => createMatch({ format, difficulty: 'easy', seed: 5, half: 120, humans: [{ team: 0 }], lineups: [side('a', format), side('b', format)], ...o });
const setUp = (format, type, ends = 1) => {
  const m = game(format), P = m.pitch, X = P.length / 2; m.ends = ends; m.phase = 'play'; step(m, [emptyInput()]);
  stopPlay(m, { type, team: 0, direct: true, x: ends * (X - (type === 'penalty' ? P.spot : P.boxDepth + 5)), z: type === 'penalty' ? 0 : 4 });
  while (m.phase !== 'set') step(m, [emptyInput()]);
  return m;
};

test('right on the stick moves the target to the right as you look at the goal, up moves it up', () => {
  for (const ends of [1, -1]) for (const type of ['freekick', 'penalty']) {
    const m = setUp(5, type, ends), a = { ...m.restart.aim }; for (let i = 0; i < 20; i++) step(m, [{ ...emptyInput(), x: 1, z: -1 }]);
    assert.ok((m.restart.aim.side - a.side) * ends > 0.2 || Math.abs(m.restart.aim.side) === 1); assert.ok(m.restart.aim.up > a.up);
    assert.equal(m.phase, 'set'); assert.equal(m.controllers[0].player, m.restart.taker);
  }
});
test('however it is bent, the ball is meant to arrive on the target, over or round the wall', () => {
  for (const format of [5, 7, 11]) for (const ends of [1, -1]) for (const [spin, bend] of [...SPINS.map((k) => [k.id, 0]), ['straight', -1], ['dip', 1], ['left', 1]]) for (const s of [-0.9, 0.9]) {
    const m = setUp(format, 'freekick', ends), P = m.pitch, r = m.restart, kicked = aimedKick(m, m.players[r.taker], { side: s, up: 0.7, bend, spin }, 0.8, r.men, r.wall), g = { ...m.ball, ...kicked.v, ...kicked.spin };
    let wide = 0; while (Math.abs(g.x) < P.length / 2) { flyBall(g, 1 / 60); wide = g.z; }
    assert.ok(Math.abs(wide - s * (P.goalW / 2 - 0.35)) < 0.35, `${format} ${spin} ${bend} ${wide}`); assert.ok(g.y > 0.5 && g.y < P.goalH, String(g.y));
  }
});
test('holding Shoot runs up and shoots, and Pass plays it short', () => {
  for (const type of ['freekick', 'penalty']) {
    const m = setUp(11, type), taker = m.restart.taker, from = Math.hypot(m.players[taker].x - m.ball.x, m.players[taker].z - m.ball.z); let shot = null;
    assert.ok(from > 2, 'starts behind the ball');
    for (let i = 0; i < 200 && !shot; i++) { step(m, [{ ...emptyInput(), shoot: i > 5 && i < 40, x: i > 20 ? 1 : 0 }]); shot = m.events.find((e) => e.type === 'shot'); }
    assert.equal(shot?.p, taker); assert.equal(m.phase, 'play');
  }
  const m = setUp(11, 'freekick'); let ev = []; for (let i = 0; i < 200 && m.phase === 'set'; i++) { step(m, [{ ...emptyInput(), pass: i === 5 }]); ev = m.events.map((e) => e.type); }
  assert.ok(ev.includes('pass'));
});
test('a free kick nobody takes is taken in the end', () => {
  const m = setUp(5, 'freekick'); let n = 0; while (m.phase === 'set') { step(m, [emptyInput()]); assert.ok(++n < 1200); }
});
test('there are fouls in a match, but not one after another', () => {
  let fouls = 0, reds = 0; for (let seed = 1; seed < 9; seed++) { const m = game(5, { seed, humans: [], difficulty: 'medium' }); while (m.phase !== 'full') { step(m); for (const e of m.events) if (e.type === 'foul') fouls++; else if (e.colour === 'red') reds++; } }
  assert.ok(fouls / 8 > 3 && fouls / 8 < 18, `${fouls / 8} a match`); assert.ok(reds / 8 < 1, `${reds / 8} red cards a match`);
});
test('Skill steps through the spins, and the ball leaves the way that was chosen', () => {
  for (const type of ['freekick', 'penalty']) for (const want of SPINS.map((s) => s.id)) {
    const m = setUp(11, type); let n = 0, shot = null;
    while (m.restart.aim.spin !== want) { step(m, [{ ...emptyInput(), skill: n % 2 === 0 }]); assert.ok(++n < 20, want); }
    step(m, [emptyInput()]); const still = { ...m.restart.aim };
    for (let i = 0; i < 200 && !shot; i++) { step(m, [{ ...emptyInput(), shoot: i < 60 }]); shot = m.events.find((e) => e.type === 'shot'); }
    assert.equal(shot.spin, want); assert.equal(still.spin, want); assert.equal(m.ball.kn > 0, want === 'knuckle');
  }
});
test('holding Shoot longer hits it harder', () => {
  const speed = (hold) => { const m = setUp(11, 'penalty'); let shot; for (let i = 0; i < 260 && !shot; i++) { step(m, [{ ...emptyInput(), shoot: i > 1 && i < hold }]); shot = m.events.find((e) => e.type === 'shot'); } return Math.hypot(m.ball.vx, m.ball.vz); };
  const v = [10, 40, 75].map(speed); assert.ok(v[0] + 3 < v[1] && v[1] + 3 < v[2], v.join(' '));
});
