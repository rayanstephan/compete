// Where players may stand at a restart, checked on every tick of whole matches.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, step, emptyInput } from '../src/sim/index.js';
import { foul, stopPlay } from '../src/sim/rules.js';
import { dirOf, release } from '../src/sim/kicks.js';

const side = (k, n) => Array.from({ length: n }, (_, i) => ({ id: k + i, height: 180, foot: 'R', ratings: { pac: 80, sho: 80, pas: 80, dri: 80, def: 70, phy: 75, gk: i ? 10 : 82 } }));
const game = (format, o = {}) => createMatch({ format, difficulty: 'medium', seed: 5, half: 60, humans: [], lineups: [side('a', format), side('b', format)], ...o });

function check(m, seen) {
  const r = m.restart, P = m.pitch, X = P.length / 2, d = dirOf(m, r.team), back = { 4: 3.5, 5: 5, 7: 5, 11: 9.15 }[m.format];
  const kind = r.shot ? 'shot' : r.type; seen[kind] = (seen[kind] ?? 0) + 1;
  for (const p of m.players) {
    if (p.off || p.i === r.taker) continue;
    const g = Math.hypot(p.x - r.x, p.z - r.z), mine = p.team === r.team, say = `${m.format} a side, ${kind}: ${mine ? 'teammate' : 'opponent'} ${p.i} at ${p.x.toFixed(2)},${p.z.toFixed(2)}, ball ${r.x.toFixed(2)},${r.z.toFixed(2)}`;
    const inBox = (s) => p.x * s > X - P.boxDepth && Math.abs(p.z) < P.boxHalf;
    assert.ok(Math.abs(p.x) <= X + 2.5 && Math.abs(p.z) <= P.width / 2 + 2, say);
    if (kind === 'kickoff') {
      assert.ok(p.x * dirOf(m, p.team) < 0, say); if (!mine) assert.ok(g >= P.circle, say);
      assert.equal(Math.hypot(p.vx, p.vz), 0, 'nobody runs before the kick-off: ' + say);
    } else if (kind === 'penalty') {
      if (p.gk && !mine) assert.ok(X - Math.abs(p.x) < 0.1 && Math.abs(p.z) <= P.goalW / 2, say);
      else assert.ok(!inBox(d) && p.x * d < r.x * d && g >= back - 0.01, say);
    } else if (!mine) {
      const own = -r.x * d > X - P.boxDepth && Math.abs(r.z) < P.boxHalf, onLine = X - p.x * d < 0.1 && Math.abs(p.z) <= P.goalW / 2;
      if (kind === 'goalkick' || (kind === 'freekick' && own)) assert.ok(!inBox(-d), say);
      const need = { throw: 2, goalkick: 0, corner: back + (m.format === 11 ? 0.8 : 0) }[kind] ?? back;
      assert.ok(g >= need || (onLine && r.type === 'freekick'), say + ` is ${g.toFixed(2)} away`);
    } else if (r.shot && r.men.length > 2) for (const i of r.men) assert.ok(Math.hypot(p.x - m.players[i].x, p.z - m.players[i].z) >= 0.95, say + ' stands in the wall');
  }
}
const push = (k, i) => ({ ...emptyInput(), x: Math.sin(i / 90 + k), z: Math.cos(i / 130 + k * 2), sprint: true, pass: (i + k * 40) % 240 < 5 });

for (const format of [4, 5, 7, 11]) test(`${format} a side: everyone stands where the rules allow at every restart`, () => {
  const seen = {};
  for (const [seed, humans] of [[1, []], [2, [{ team: 0 }]], [3, [{ team: 0 }, { team: 1 }, { team: 1 }]]]) {
    const m = game(format, { seed, humans });
    for (let i = 0; m.phase !== 'full'; i++) { assert.ok(i < 40000); step(m, m.controllers.map((_, k) => push(k, i))); if (m.phase === 'set') check(m, seen); }
  }
  assert.ok(seen.kickoff > 60);
  if (format === 4) return;
  // Awkward places for a free kick and a throw, both ways, plus penalties.
  for (const team of [0, 1]) for (const type of ['freekick', 'penalty', 'throw', 'kickin', 'goalkick', 'corner']) for (const fx of [-0.97, -0.8, -0.3, 0.1, 0.6, 0.72, 0.85]) for (const fz of [-0.96, -0.4, 0, 0.7]) for (const humans of [[], [{ team: 0 }, { team: 1 }]]) {
    const m = game(format, { seed: 9, humans }), P = m.pitch, X = P.length / 2, Z = P.width / 2, d = dirOf(m, team);
    if (type === 'freekick' && fx * X > X - P.boxDepth && Math.abs(fz * Z) < P.boxHalf) continue; // that would be a penalty
    if (type === 'goalkick' || type === 'penalty' || type === 'corner') if (fx > -0.9 || fz) continue;
    m.phase = 'play'; for (let i = 0; i < 90; i++) step(m, m.controllers.map((_, k) => push(k, i)));
    const at = { freekick: [d * fx * X, fz * Z], penalty: [d * (X - P.spot), 0], throw: [d * fx * X, Math.sign(fz || 1) * (Z + 0.05)], kickin: [d * fx * X, Math.sign(fz || 1) * (Z + 0.05)], goalkick: [-d * (X - 4), 2], corner: [d * (X - 0.3), Z - 0.3] }[type];
    stopPlay(m, { type, team, x: at[0], z: at[1], direct: type === 'freekick' && humans.length === 0 });
    let n = 0; for (let i = 0; i < 400 && !(n && m.phase === 'play'); i++) { step(m, m.controllers.map((_, k) => ({ ...push(k, i), pass: false }))); if (m.phase === 'set') { n++; check(m, seen); } }
    assert.ok(n > 30, `${type} was never taken`);
  }
  for (const k of ['corner', 'goalkick', 'freekick', 'penalty', 'shot', 'throw', 'kickin']) assert.ok(seen[k] > 0, `${k} never seen`);
});

test('whoever takes a restart cannot touch the ball again before someone else', () => {
  for (const format of [5, 11]) for (let seed = 1; seed < 4; seed++) {
    const m = game(format, { seed }); let taker = -1;
    while (m.phase !== 'full') {
      const was = m.phase === 'set' ? m.restart.taker : -1; step(m);
      if (was >= 0 && m.phase === 'play') taker = was;
      if (taker >= 0 && m.ball.last !== taker) taker = -1;
      if (m.phase !== 'play') taker = -1;
      assert.ok(taker < 0 || m.ball.owner !== taker, 'a second touch');
    }
  }
});
test('chasing your own kick-off does not get you the ball back', () => {
  const m = game(5, { humans: [{ team: 0 }] }); step(m, [emptyInput()]); const t = m.restart.taker;
  for (let i = 0; i < 60 && m.phase === 'set'; i++) step(m, [{ ...emptyInput(), x: -1, pass: i > 3 }]);
  m.players.forEach((q) => { if (q.i !== t) { q.x = 18; q.z = 12; } }); Object.assign(m.ball, { vx: 0, vy: 0, vz: 0, blockT: 0 });
  for (let i = 0; i < 40; i++) { Object.assign(m.players[t], { x: m.ball.x, z: m.ball.z }); step(m, [emptyInput()]); assert.notEqual(m.ball.owner, t); }
});
test('a throw-in or an offside free kick cannot go straight in, a direct free kick can', () => {
  const after = (type, direct, way) => {
    const m = game(11), r = { type, team: 0, x: 20, z: 5, direct, taker: 9 }, p = m.players[9];
    m.players.forEach((q) => { if (q !== p) { q.x = -30; q.z = 25; } });
    m.phase = 'set'; m.phaseT = 0; m.restart = r; Object.assign(p, { x: 20, z: 5, act: { type: 'pass', t: 0.06, dur: 0.3, hit: 0.07, order: { type: 'clear' } } }); Object.assign(m.ball, { x: 20, z: 5, owner: 9, last: 9, lastTeam: 0 });
    for (let i = 0; i < 20 && m.phase === 'set'; i++) step(m);
    Object.assign(m.ball, { x: way * 52, y: 1, z: 0, vx: way * 25, vy: 0, vz: 0, sx: 0, sy: 0, sz: 0 }); const ev = [];
    for (let i = 0; i < 20; i++) { step(m); ev.push(...m.events.map((e) => e.type)); }
    return [m.score.join('-'), m.restart?.type, ev.includes('nogoal')];
  };
  assert.deepEqual(after('throw', false, 1), ['0-0', 'goalkick', true]);
  assert.deepEqual(after('freekick', false, 1), ['0-0', 'goalkick', true]);
  assert.equal(after('freekick', true, 1)[0], '1-0');
  assert.deepEqual(after('freekick', true, -1), ['0-0', 'corner', true]);
});
test('a pass back to the keeper is played with the feet, whatever its height', () => {
  for (const vy of [0.3, 3, 5]) {
    const m = game(5); m.phase = 'play'; m.restart = null; const k = m.players[0], p = m.players[1], d = dirOf(m, 0);
    m.players.forEach((q) => { if (q !== k && q !== p) { q.x = d * 15; q.z = 10; } }); p.x = -d * 12; p.z = 0;
    Object.assign(m.ball, { x: p.x, z: 0, owner: -1 }); release(m, p, { vx: -d * 11, vy, vz: 0 }, { sx: 0, sy: 0, sz: 0 }, 0); m.ball.foot = true;
    for (let i = 0; i < 90; i++) { step(m); assert.ok(!m.ball.held, 'picked up a back pass'); if (m.phase !== 'play') break; }
  }
});
test('stopping a clear chance is a red card outside the box, a yellow and a penalty inside it', () => {
  const at = (x) => {
    const m = game(11); m.phase = 'play'; m.players.forEach((q) => { if (!q.gk) { q.x = -20; } });
    const p = m.players[13], on = m.players[9]; p.x = x - 1; on.x = x; p.z = on.z = 0; on.vx = 6; on.vz = 0; foul(m, p, on, { slide: true, behind: true });
    return [m.restart.type, m.events.find((e) => e.type === 'card')?.colour];
  };
  assert.deepEqual(at(30), ['freekick', 'red']); const [type, colour] = at(42); assert.equal(type, 'penalty'); assert.ok(colour === 'yellow');
});
test('nobody goes near a keeper who has the ball in their hands', () => {
  for (const format of [4, 5, 7, 11]) for (const humans of [[], [{ team: 1 }]]) {
    const m = game(format, { humans }), P = m.pitch, d = dirOf(m, 0), need = format === 11 ? 5 : 3.5; m.phase = 'play'; m.restart = null; m.once = -1;
    const k = m.players[0]; Object.assign(k, { x: -d * (P.length / 2 - 2), z: 0, holdT: humans.length ? -9 : 0 });
    m.players.filter((q) => q.team === 1 && !q.gk).forEach((q, i) => { q.x = k.x + d * (1 + i * 0.7); q.z = i % 2 ? 1 : -1; });
    Object.assign(m.ball, { owner: 0, held: true, last: 0, lastTeam: 0, x: k.x, z: 0, vx: 0, vz: 0 }); let t = 0;
    for (; t < 200 && m.ball.held; t++) {
      const p = m.players[m.controllers[0]?.player] ?? k, g = Math.hypot(k.x - p.x, k.z - p.z) || 1;
      step(m, humans.map(() => ({ ...emptyInput(), x: (k.x - p.x) / g, z: (k.z - p.z) / g, sprint: true, shoot: t % 30 < 3, through: t % 45 < 3 })));
      if (m.ball.held && t > 50) for (const q of m.players) if (q.team === 1) assert.ok(Math.hypot(q.x - k.x, q.z - k.z) > need - 0.4, `${format}: ${q.i} is ${Math.hypot(q.x - k.x, q.z - k.z).toFixed(2)} away`);
      assert.ok(m.ball.owner !== 0 || m.ball.held); assert.ok(!m.ball.held || m.ball.owner === 0);
    }
    assert.ok(t > 55, 'held for a while');
  }
});
test('a keeper someone steers cannot hold the ball for ever', () => {
  const m = game(5, { humans: [{ team: 0 }] }), k = m.players[0]; m.phase = 'play'; m.restart = null; m.once = -1; Object.assign(k, { x: -dirOf(m, 0) * 24, z: 0, holdT: 0 });
  Object.assign(m.ball, { owner: 0, held: true, last: 0, lastTeam: 0, x: k.x, z: 0 }); let t = 0; while (m.ball.held) { step(m, [emptyInput()]); assert.ok(++t < 480, 'eight seconds at most'); } assert.ok(t > 300);
});
