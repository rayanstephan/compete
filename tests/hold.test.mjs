// Holding a button makes it stronger, and nothing happens until it is let go.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, step, emptyInput, powerOf } from '../src/sim/index.js';

const side = (k, n) => Array.from({ length: n }, (_, i) => ({ id: k + i, height: 180, foot: 'R', ratings: { pac: 80, sho: 85, pas: 90, dri: 80, def: 75, phy: 75, gk: i ? 10 : 80 } }));
// One person on the ball in the middle, nobody near them.
function onBall(format = 7, x = 0) {
  const m = createMatch({ format, difficulty: 'easy', seed: 5, half: 600, humans: [{ team: 0 }], lineups: [side('a', format), side('b', format)] });
  step(m, [emptyInput()]); m.phase = 'play'; m.restart = null; m.once = -1;
  const p = m.players[m.controllers[0].player];
  for (const q of m.players) if (q.team === 1 && !q.gk) { q.x = -m.ends * 20; q.z = 14; }
  p.x = x * m.ends; p.z = 0; p.face = Math.atan2(m.ends, 0); Object.assign(m.ball, { x: p.x + 0.3 * m.ends, z: 0, y: 0.11, owner: p.i, last: p.i, lastTeam: 0, held: false });
  return m;
}
// Hold a button for some steps, let go, and return the first event of a kind with the ball's speed at that moment.
function hold(m, key, steps, kind, more = {}) {
  for (let i = 0; i < steps + 40; i++) {
    step(m, [{ ...emptyInput(), ...more, [key]: i < steps }]);
    const e = m.events.find((q) => q.type === kind);
    if (e) return { ...e, at: i, v: Math.hypot(m.ball.vx, m.ball.vz) };
  }
}

test('a pass waits until the button is let go, and a longer hold is stronger', () => {
  const ways = [4, 25, 60].map((n) => { const m = onBall(), e = hold(m, 'pass', n, 'pass'); assert.ok(e && e.at >= n, `held ${n}: ${JSON.stringify(e)}`); return { v: e.v, far: Math.hypot(m.players[e.to].x - m.players[e.p].x, m.players[e.to].z - m.players[e.p].z), loft: e.loft }; });
  assert.ok(ways[2].far >= ways[0].far, JSON.stringify(ways)); assert.ok(ways[2].v > ways[0].v + 2, JSON.stringify(ways));
});
test('through balls, shots and clearances get stronger too', () => {
  const v = (key, n, kind, x, f) => hold(onBall(f, x), key, n, kind)?.v;
  assert.ok(v('through', 55, 'pass', 0) > v('through', 4, 'pass', 0));
  assert.ok(v('shoot', 45, 'shot', 24) > v('shoot', 4, 'shot', 24) + 4); assert.ok(v('shoot', 4, 'shot', 24) > 18, 'a tapped shot is a real shot');
  assert.ok(v('shoot', 50, 'clear', -25) > v('shoot', 4, 'clear', -25));
  assert.ok(hold(onBall(), 'skill', 40, 'skill').at >= 40);
});
test('strength stops at the top and stays there', () => {
  const m = onBall(); for (let i = 0; i < 200; i++) { step(m, [{ ...emptyInput(), shoot: true }]); assert.ok(!m.events.some((e) => e.type === 'shot')); if (m.controllers[0].charge < 0) return; }
  assert.equal(powerOf(m, m.controllers[0]), 1);
});
test('a tackle goes on release and lunges further after a hold', () => {
  const run = (n) => {
    const m = onBall(), p = m.players[m.controllers[0].player], q = m.players.find((o) => o.team === 1 && !o.gk);
    q.x = p.x + 9 * m.ends; q.z = p.z; Object.assign(m.ball, { x: q.x, z: q.z, owner: q.i, last: q.i, lastTeam: 1 }); let top = 0;
    for (let i = 0; i < n + 6; i++) { step(m, [{ ...emptyInput(), shoot: i > 0 && i <= n }]); const me = m.players[m.controllers[0].player]; if (i <= n) assert.notEqual(me.act?.type, 'tackle'); else if (me.act?.type === 'tackle') top = Math.max(top, Math.hypot(me.vx, me.vz)); }
    return top;
  };
  assert.ok(run(3) > 4); assert.ok(run(40) > run(3) + 0.8, `${run(3)} ${run(40)}`);
});
test('the ball goes back in with a throw at every size, from the hands and no further than arms can throw', () => {
  for (const format of [5, 7, 11]) for (const n of [4, 60]) {
    const m = onBall(format), Z = m.pitch.width / 2;
    m.ball.owner = -1; m.ball.lastTeam = 1; m.ball.last = m.players.find((q) => q.team === 1).i; Object.assign(m.ball, { x: 3, z: Z + 0.3, vx: 0, vz: 2 });
    step(m, [emptyInput()]); assert.equal(m.restart?.type, 'throw'); assert.equal(m.restart.team, 0);
    for (let i = 0; i < 200 && m.phase !== 'set'; i++) step(m, [emptyInput()]);
    assert.ok(m.ball.held && Math.abs(m.players[m.restart.taker].z) >= Z);
    const e = hold(m, n > 10 ? 'shoot' : 'pass', n, 'pass'); assert.ok(e, 'thrown'); assert.equal(m.players[e.p].act.type, 'throw'); assert.ok(e.loft);
    const from = { x: m.ball.x, z: m.ball.z }; for (let i = 0; i < 240 && m.ball.y > 0.3 && m.ball.owner < 0; i++) step(m, [emptyInput()]);
    const far = Math.hypot(m.ball.x - from.x, m.ball.z - from.z); assert.ok(far < 29, `${format} ${n}: ${far}`);
  }
});
test('from a kick-off Pass and Through always reach a teammate, wherever the stick points and however long they are held', () => {
  for (const format of [4, 5, 7, 11]) for (const difficulty of ['easy', 'hard', 'extreme']) for (const key of ['pass', 'through']) for (const n of [4, 40]) for (let way = 0; way < 9; way++) {
    const m = createMatch({ format, difficulty, seed: way * 17 + n, half: 60, humans: [{ team: 0 }], lineups: [side('a', format), side('b', format)] });
    for (let i = 0; i < 9000 && !(m.phase === 'set' && m.restart.type === 'kickoff' && m.restart.team === 0); i++) step(m, [emptyInput()]);
    const by = m.restart.taker, a = way * Math.PI / 4, push = way === 8 ? {} : { x: Math.cos(a), z: Math.sin(a) }; let to = null;
    for (let i = 0; i < 300 && to === null; i++) { step(m, [{ ...emptyInput(), ...push, [key]: i > 5 && i < 5 + n }]); const e = m.events.find((q) => (q.type === 'control' && q.p !== by) || q.type === 'block' || q.type === 'out'); if (e) to = m.players[e.p]?.team ?? 'out'; }
    assert.equal(to, 0, `${format} a side, ${difficulty}, ${key}, held ${n}, way ${way}`);
  }
});
