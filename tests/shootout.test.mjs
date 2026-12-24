import test from 'node:test';
import assert from 'node:assert/strict';
import { createShootout, stepShootout, kickPath, tellOf, canCallOff, patient, SQUAD } from '../src/sim/index.js';
import { chanceNow, decided } from '../src/sim/shootout.js';
import { readStroke } from '../src/input/swipe.js';

const side = (k) => Array.from({ length: SQUAD }, (_, i) => ({ id: k + i, height: 180, foot: i % 2 ? 'R' : 'L', ratings: { pac: 80, sho: 84, pas: 80, dri: 80, def: 70, phy: 75, gk: i ? 10 : 82 } }));
const make = (o = {}) => createShootout({ kind: 'pens', difficulty: 'medium', seed: 3, humans: [0], lineups: [side('a'), side('b')], ...o });
const kicks = (t) => [...t].map((c) => ({ ok: c === 'x' })), state = (a, b, turn = 0) => ({ kicks: [kicks(a), kicks(b)], score: [a, b].map((t) => [...t].filter((c) => c === 'x').length), turn });

test('best of five stops as soon as it is decided, then goes to sudden death', () => {
  for (const [a, b, who] of [['xxx', 'ooo', 0], ['xxx', 'oo', -1], ['xxxx', 'xoo', 0], ['xxxx', 'xxo', -1], ['ooo', 'xxx', 1], ['xxxxx', 'xxxxx', -1], ['xxxxx', 'xxxxo', 0], ['xxxxxx', 'xxxxx', -1], ['xxxxxo', 'xxxxxx', 1], ['xxxxxo', 'xxxxxo', -1]]) assert.equal(decided(state(a, b)), who, `${a} ${b}`);
  assert.equal(chanceNow(state('xx', 'oo')), null);
  assert.equal(chanceNow(state('xxxo', 'xxxx', 0)), 'must'); assert.equal(chanceNow(state('xxxxo', 'xxxx', 1)), 'win');
});
for (const kind of ['pens', 'free']) for (const difficulty of ['easy', 'medium', 'hard', 'extreme']) test(`${kind} on ${difficulty} play to a winner, one kick each in turn`, () => {
  for (let seed = 1; seed < 9; seed++) {
    const s = make({ kind, difficulty, seed, humans: [] }); let n = 0;
    while (s.phase !== 'full') { stepShootout(s); assert.ok(++n < 60 * 600, 'never ended'); for (const p of s.players) assert.ok(Number.isFinite(p.x + p.z + p.vx + p.vz + p.face)); assert.ok(Number.isFinite(s.ball.x + s.ball.y + s.ball.z)); }
    assert.ok(s.winner >= 0 && s.score[s.winner] > s.score[1 - s.winner]); assert.ok(Math.abs(s.kicks[0].length - s.kicks[1].length) <= 1);
    assert.deepEqual(s.score, s.kicks.map((k) => k.filter((q) => q.ok).length));
  }
});
test('nothing happens until the person shoots, and an unread corner goes in', () => {
  const s = make({ difficulty: 'easy' }); for (let i = 0; i < 300; i++) stepShootout(s, [{}]); assert.equal(s.phase, 'set');
  stepShootout(s, [{ kick: { z: 3, y: 0.6, power: 0.8, curl: 0 } }]); assert.equal(s.phase, 'run'); s.plan = null;
  for (let i = 0; i < 200 && !s.kicks[0].length; i++) stepShootout(s, [{}]); assert.equal(s.kicks[0][0].how, 'goal');
});
test('diving to where the ball goes, in good time, nearly always saves it; diving the other way never does', () => {
  for (const way of [1, -1]) {
    let saved = 0, all = 0;
    for (let seed = 1; seed < 80; seed++) {
      const s = make({ kind: 'free', difficulty: 'easy', seed }); stepShootout(s, [{ kick: { z: 0, y: 9, power: 1, curl: 0 } }]); let far = false;
      for (let k = 0; k < 3000 && !s.kicks[1].length; k++) { const a = s.shot?.at, i = {}; if (a && s.turn === 1) { far = Math.abs(a.z) > 1.3; if (s.shot.t > a.t - 0.2 - Math.abs(a.z - s.players[0].z) / 7.6) i.dive = { z: a.z * way, y: a.y }; } stepShootout(s, [i]); }
      const { how } = s.kicks[1][0]; if (far && (how === 'save' || how === 'goal')) { all++; saved += how === 'save'; }
    }
    assert.ok(all > 30); assert.ok(way > 0 ? saved / all > 0.85 : saved === 0, `${way}: ${saved} of ${all}`);
  }
});
test('curl bends out to its own side and still arrives', () => {
  const s = make({ kind: 'pens', difficulty: 'easy' }), p = kickPath(s, { z: 0, y: 1, power: 0.3, curl: 1 }), end = p[p.length - 1], mid = p[p.length >> 1];
  assert.ok(mid.z > 0.4, String(mid.z)); assert.ok(Math.abs(end.z) < 0.25 && Math.abs(end.y - 1) < 0.25, JSON.stringify(end));
});
test('a wall stops a low straight kick when nothing lifts it', () => {
  const s = make({ kind: 'free', difficulty: 'hard' }), w = s.players[s.wall[1]], b = s.spot, z = b.z + ((w.z - b.z) * (42 - b.x)) / (w.x - b.x);
  stepShootout(s, [{ kick: { z, y: 0.5, power: 1, curl: 0 } }]); for (let i = 0; i < 400 && !s.kicks[0].length; i++) stepShootout(s, [{}]);
  assert.ok(['wall', 'save'].includes(s.kicks[0][0].how), s.kicks[0][0].how);
});
test('strokes: target, curl from the bend, and taps ignored', () => {
  const draw = (ms, bow) => Array.from({ length: 11 }, (_, i) => ({ x: 400 + i * 20 + Math.sin((i / 10) * Math.PI) * bow, y: 700 - i * 40, t: (i * ms) / 10 }));
  const slow = readStroke(draw(700, 0), 800), bent = readStroke(draw(300, 90), 800), other = readStroke(draw(300, -90), 800);
  assert.equal(slow.x, 600); assert.equal(slow.y, 300); assert.equal(slow.curl, 0); assert.ok(bent.curl > 0.2 && other.curl < -0.2);
  assert.equal(readStroke([{ x: 1, y: 1, t: 0 }, { x: 2, y: 1, t: 9 }], 800), null); assert.equal(readStroke(draw(300, 0).reverse().map((p, i) => ({ ...p, t: i * 30 })), 800), null);
});
test('a kick can be called off until the ball is struck, with nothing used up, and then taken another way', () => {
  for (const kind of ['pens', 'free']) for (const wait of [1, 30, 55]) {
    const s = createShootout({ kind, difficulty: 'medium', seed: 4, lineups: [side('a'), side('b')] }), k = s.players[s.kicker], g = s.players[s.keeper], was = [k.x, k.z, k.face, g.x, g.z, g.face], b = { ...s.ball }, cut = s.cut;
    stepShootout(s, [{ kick: { z: 2, y: 1, power: 0.9, curl: 0, spin: 'dip' } }]); for (let i = 0; i < wait; i++) stepShootout(s, [{}]); assert.equal(s.phase, 'run'); assert.ok(canCallOff(s));
    stepShootout(s, [{ cancel: true }]); assert.equal(s.phase, 'set'); assert.deepEqual([k.x, k.z, k.face, g.x, g.z, g.face], was); assert.deepEqual({ ...s.ball }, b); assert.deepEqual(s.kicks, [[], []]); assert.equal(s.cut, cut + 1); assert.ok(!k.act && !s.shot && !s.plan && !s.dive);
    stepShootout(s, [{ kick: { z: -2, y: 1, power: 0.4, curl: 0, spin: 'float' } }]); assert.equal(s.shot.spin, 'float'); assert.ok(s.shot.z < 0);
    while (s.phase === 'run') stepShootout(s, [{}]); stepShootout(s, [{ cancel: true }]); assert.equal(s.phase, 'play', 'too late'); while (s.phase === 'play') stepShootout(s, [{}]); assert.equal(s.kicks[0].length, 1);
  }
});
test('calling it off does not buy more time online, nor a look at which way a friend dives', () => {
  const s = createShootout({ kind: 'pens', difficulty: 'easy', seed: 4, people: [['a'], ['b']], lineups: [side('a'), side('b')] }), kick = { z: 2, y: 1, power: 0.5, curl: 0 };
  let n = 0; while (s.phase !== 'play') { stepShootout(s, [s.phase === 'set' ? { kick } : s.phaseT > 0.7 ? { cancel: true } : {}, {}]); assert.ok(++n < 60 * 30); }
  const r = createShootout({ kind: 'pens', difficulty: 'easy', seed: 4, people: [['a'], ['b']], lineups: [side('a'), side('b')] }); stepShootout(r, [{ kick }, {}]); for (let i = 0; i < 25; i++) stepShootout(r, [{}, { dive: { z: 2, y: 1 } }]); stepShootout(r, [{ cancel: true }, {}]); assert.equal(r.phase, 'run');
});
test('the goalkeeper moves at once when a side is chosen, before the marker shows, and another choice can still be made', () => {
  for (const difficulty of ['easy', 'medium', 'hard', 'extreme']) for (const kind of ['pens', 'free']) {
    const s = createShootout({ kind, difficulty, seed: 9, humans: [1], lineups: [side('a'), side('b')] }), g = s.players[s.keeper]; while (s.phase === 'set') stepShootout(s, [{}]); while (s.shot.t < -0.6) stepShootout(s, [{}]);
    const z = g.z; assert.equal(tellOf(s), null); stepShootout(s, [{ dive: { z: 2.5, y: 1 } }]); for (let i = 0; i < 8; i++) stepShootout(s, [{}]); assert.ok(g.z > z + 0.02, `${difficulty} ${kind} ${g.z - z}`);
    if (patient(s)) { stepShootout(s, [{ dive: { z: -2.5, y: 1 } }]); while (!s.dive) stepShootout(s, [{}]); assert.equal(s.dive.dir, -1); }
  }
});
test('on easy a side picked before the run-up is remembered, and saves as well as one picked late', () => {
  for (const difficulty of ['easy', 'medium']) { const got = [0, 0]; for (const late of [0, 1]) for (let seed = 1; seed < 40; seed++) {
    const s = createShootout({ kind: 'pens', difficulty, seed, humans: [1], lineups: [side('a'), side('b')] }), twin = structuredClone(s); while (!twin.shot) stepShootout(twin, [{}]); const { z, y } = twin.shot.at; let asked = false;
    while (!s.kicks[0].length) { const go = !asked && (late ? s.phase === 'run' && s.shot.t > -0.1 : s.phaseT > 0.5); asked ||= go; stepShootout(s, [go ? { dive: { z, y } } : {}]); } got[late] += !s.kicks[0][0].ok; }
    assert.ok(got[0] > 28 && got[1] - got[0] < 6, `${difficulty} ${got}`); }
});
