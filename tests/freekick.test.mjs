// Fouls, and lining up a free kick or a penalty.
import test from 'node:test';
import assert from 'node:assert/strict';
import { aimedKick, createMatch, emptyInput, flyBall, kickInputs, cancelInputs, diveInputs, SPINS, step } from '../src/sim/index.js';
import { stopPlay } from '../src/sim/rules.js';

const side = (k, n) => Array.from({ length: n }, (_, i) => ({ id: k + i, height: 180, foot: 'R', ratings: { pac: 80, sho: 80, pas: 80, dri: 80, def: 70, phy: 75, gk: i ? 10 : 82 } }));
const game = (format, o = {}) => createMatch({ format, difficulty: 'easy', seed: 5, half: 120, humans: [{ team: 0 }], lineups: [side('a', format), side('b', format)], ...o });
const setUp = (format, type, ends = 1) => {
  const m = game(format), P = m.pitch, X = P.length / 2; m.ends = ends; m.phase = 'play'; step(m, [emptyInput()]);
  stopPlay(m, { type, team: 0, direct: true, x: ends * (X - (type === 'penalty' ? P.spot : P.boxDepth + 5)), z: type === 'penalty' ? 0 : 4 });
  while (m.phase !== 'set') step(m, [emptyInput()]);
  step(m, [emptyInput()]); return m;
};

// Sends a whole kick the way a device does, and runs on until the ball is struck.
const kick = (m, k, on = () => {}) => {
  const todo = kickInputs(m, { z: 1, y: 1, power: 0.5, curl: 0, spin: 'straight', ...k }); let shot = null;
  for (let i = 0; i < 240 && !shot; i++) { step(m, [todo.shift() ?? emptyInput()]); on(i); shot = m.events.find((e) => e.type === 'shot'); }
  return shot;
};

test('a kick goes where it was aimed, whichever way the team attacks', () => {
  for (const ends of [1, -1]) for (const type of ['freekick', 'penalty']) for (const z of [-1.5, 1.5]) {
    const m = setUp(5, type, ends); assert.equal(m.controllers[0].player, m.restart.taker); m.pitch = { ...m.pitch };
    const shot = kick(m, { z, y: 1.2 }); assert.equal(shot?.p, m.once); const g = { ...m.ball }; while (Math.abs(g.x) < m.pitch.length / 2) flyBall(g, 1 / 60);
    assert.ok(Math.sign(g.x) === ends && Math.abs(g.z - z) < 1, `${ends} ${type} ${z}: ${g.z}`);
  }
});
test('however it is bent, the ball is meant to arrive on the target, over or round the wall', () => {
  for (const format of [5, 7, 11]) for (const ends of [1, -1]) for (const [spin, bend] of [...SPINS.map((k) => [k.id, 0]), ['straight', -1], ['dip', 1], ['left', 1]]) for (const s of [-0.9, 0.9]) {
    const m = setUp(format, 'freekick', ends), P = m.pitch, r = m.restart, kicked = aimedKick(m, m.players[r.taker], { side: s, up: 0.7, bend, spin }, 0.8, r.men, r.wall), g = { ...m.ball, ...kicked.v, ...kicked.spin };
    let wide = 0; while (Math.abs(g.x) < P.length / 2) { flyBall(g, 1 / 60); wide = g.z; }
    assert.ok(Math.abs(wide - s * (P.goalW / 2 - 0.35)) < 0.35, `${format} ${spin} ${bend} ${wide}`); assert.ok(g.y > 0.5 && g.y < P.goalH, String(g.y));
  }
});
test('the taker runs up before the kick, and Pass plays a free kick short', () => {
  for (const type of ['freekick', 'penalty']) {
    const m = setUp(11, type), taker = m.restart.taker, p = m.players[taker]; assert.ok(Math.hypot(p.x - m.ball.x, p.z - m.ball.z) > 2, 'starts behind the ball');
    assert.equal(kick(m, {})?.p, taker); assert.equal(m.phase, 'play');
  }
  const m = setUp(11, 'freekick'); let ev = []; for (let i = 0; i < 200 && m.phase === 'set'; i++) { step(m, [{ ...emptyInput(), pass: i === 5 }]); ev = m.events.map((e) => e.type); }
  assert.ok(ev.includes('pass'));
});
test('a free kick nobody takes is taken in the end', () => {
  const m = setUp(5, 'freekick'); let n = 0; while (m.phase === 'set') { step(m, [emptyInput()]); assert.ok(++n < 2400); }
});
test('there are fouls in a match, but not one after another', () => {
  let fouls = 0, reds = 0; for (let seed = 1; seed < 9; seed++) { const m = game(5, { seed, humans: [], difficulty: 'medium' }); while (m.phase !== 'full') { step(m); for (const e of m.events) if (e.type === 'foul') fouls++; else if (e.colour === 'red') reds++; } }
  assert.ok(fouls / 8 > 3 && fouls / 8 < 18, `${fouls / 8} a match`); assert.ok(reds / 8 < 1, `${reds / 8} red cards a match`);
});
test('the ball leaves with the spin and the strength that were chosen', () => {
  for (const type of ['freekick', 'penalty']) for (const { id } of SPINS) { const m = setUp(11, type); assert.equal(kick(m, { spin: id, power: 0.7 }).spin, id); assert.equal(m.ball.kn > 0, id === 'knuckle'); }
  const v = [0.1, 0.5, 0.95].map((power) => { const m = setUp(11, 'penalty'); kick(m, { power }); return Math.hypot(m.ball.vx, m.ball.vz); });
  assert.ok(v[0] + 3 < v[1] && v[1] + 3 < v[2], v.join(' '));
});

// The computer takes one against you: you are the goalkeeper.
const against = (format, type, o = {}) => {
  const m = game(format, o), P = m.pitch, X = P.length / 2; m.phase = 'play'; step(m, [emptyInput()]);
  stopPlay(m, { type, team: 1, direct: true, x: -(X - (type === 'penalty' ? P.spot : P.boxDepth + 5)), z: type === 'penalty' ? 0 : 4 }); while (m.phase !== 'set') step(m, [emptyInput()]);
  step(m, [emptyInput()]); return m;
};
test('when the computer takes one you are the goalkeeper, and it is your dive that saves it', () => {
  for (const difficulty of ['easy', 'medium']) for (const type of ['penalty', 'freekick']) for (const format of [5, 11]) {
    const saves = [0, 0], n = 24;
    for (const well of [0, 1]) for (let seed = 1; seed <= n; seed++) {
      const m = against(format, type, { seed, difficulty }), k = m.duel.k; assert.equal(m.controllers[0].player, k); assert.ok(m.players[k].gk && m.players[k].team === 0); let out = null, asked = false;
      for (let i = 0; i < 600 && !out; i++) {
        const D = m.duel, at = D?.at; let inp = emptyInput(); if (at && !asked && D.t > -0.1) { asked = true; inp = diveInputs(m, well ? { z: at.z, y: at.y } : { z: -Math.sign(at.z) * 2, y: 1 })[0]; }
        step(m, [inp]); out = m.events.find((e) => ['save', 'goal', 'miss', 'out', 'block'].includes(e.type)); if (!D && m.phase === 'play' && i > 200) out = { type: 'over' };
      }
      if (out?.type === 'save') saves[well]++;
    }
    assert.ok(saves[1] > saves[0] + n * 0.25, `${difficulty} ${type} ${format}: wrong way ${saves[0]}, right way ${saves[1]} of ${n}`);
  }
});
test('after the kick you are back in the match with an outfield player', () => {
  const m = against(5, 'penalty'); for (let i = 0; i < 900 && !(m.phase === 'play' && !m.duel && m.ball.owner >= 0 && !m.players[m.ball.owner].gk); i++) step(m, [emptyInput()]);
  assert.equal(m.duel, null); assert.ok(!m.players[m.controllers[0].player].gk);
});
test('a free kick or a penalty can be called off during the run-up and lined up again', () => {
  for (const type of ['freekick', 'penalty']) for (const wait of [2, 20]) {
    const m = setUp(11, type), r = m.restart, p = m.players[r.taker], k = m.players[m.duel.k], was = [p.x, p.z, p.face, k.z]; let todo = kickInputs(m, { z: 1, y: 1, power: 0.9, curl: 0, spin: 'dip' }); while (todo.length) step(m, [todo.shift()]);
    for (let i = 0; i < wait; i++) step(m, [emptyInput()]); assert.ok(r.go); step(m, cancelInputs()); assert.ok(!r.go && !r.ran && m.phase === 'set' && m.duel.at === null); assert.deepEqual([p.x, p.z, p.face, k.z], was);
    for (let i = 0; i < 60; i++) step(m, [emptyInput()]); assert.equal(m.phase, 'set', 'it waits'); assert.equal(kick(m, { spin: 'float', power: 0.3 }).spin, 'float');
  }
});
test('a pass from a free kick can be called off too', () => {
  const m = setUp(11, 'freekick'); step(m, [{ ...emptyInput(), pass: true }]); assert.ok(m.restart.go); step(m, [emptyInput()]); step(m, cancelInputs()); assert.ok(!m.restart.go); assert.ok(kick(m, {}));
});
test('in goal in a match your keeper sets off as soon as you choose', () => {
  for (const difficulty of ['easy', 'medium', 'hard']) { const m = against(11, 'penalty', { difficulty }), k = m.players[m.duel.k], z = k.z; while (!(m.duel.t > -0.6)) step(m, [emptyInput()]); step(m, diveInputs(m, { z: 2.4, y: 1 })); for (let i = 0; i < 8; i++) step(m, [emptyInput()]); assert.ok(k.z > z + 0.02, difficulty); }
});
