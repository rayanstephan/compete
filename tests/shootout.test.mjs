import test from 'node:test';
import assert from 'node:assert/strict';
import { createShootout, stepShootout, kickPath, SQUAD } from '../src/sim/index.js';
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
for (const kind of ['pens', 'free']) for (const difficulty of ['easy', 'medium', 'hard']) test(`${kind} on ${difficulty} play to a winner, one kick each in turn`, () => {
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
test('strokes: target, power from speed, curl from the bend, and taps ignored', () => {
  const draw = (ms, bow) => Array.from({ length: 11 }, (_, i) => ({ x: 400 + i * 20 + Math.sin((i / 10) * Math.PI) * bow, y: 700 - i * 40, t: (i * ms) / 10 }));
  const slow = readStroke(draw(700, 0), 800), fast = readStroke(draw(130, 0), 800), bent = readStroke(draw(300, 90), 800), other = readStroke(draw(300, -90), 800);
  assert.equal(slow.x, 600); assert.equal(slow.y, 300); assert.ok(fast.power > slow.power + 0.4); assert.equal(slow.curl, 0); assert.ok(bent.curl > 0.2 && other.curl < -0.2);
  assert.equal(readStroke([{ x: 1, y: 1, t: 0 }, { x: 2, y: 1, t: 9 }], 800), null); assert.equal(readStroke(draw(300, 0).reverse().map((p, i) => ({ ...p, t: i * 30 })), 800), null);
});
