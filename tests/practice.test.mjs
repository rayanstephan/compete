// Practice: alone with a ball. Nothing may stop play, and there must always be a ball to play with.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPractice, stepPractice, freshBall, useKeeper, setFeed, feedCue, createMatch, step, createShootout, stepShootout, emptyInput, FORMATS } from '../src/sim/index.js';

const one = (id, gk = 10) => ({ id, height: 170, foot: 'R', ratings: { pac: 85, sho: 85, pas: 80, dri: 88, def: 50, phy: 60, gk } });
const make = (seed = 1, difficulty = 'easy') => createPractice({ player: one('peter'), keeper: one('keeper', 82), difficulty, seed });
const run = (m, n, input = () => ({})) => { const seen = []; for (let i = 0; i < n; i++) { stepPractice(m, [{ ...emptyInput(), ...input(i) }]); seen.push(...m.events.map((e) => ({ ...e, i }))); } return seen; };
const types = (ev) => new Set(ev.map((e) => e.type));

test('you start alone, with the ball at your feet', () => {
  const m = make(); assert.deepEqual(m.players.filter((p) => !p.off).map((p) => p.id), ['peter']); assert.equal(m.ball.owner, 0);
});

test('nothing stops play: no clock, score, whistle or restart, whatever you do', () => {
  for (let seed = 1; seed <= 4; seed++) {
    const m = make(seed, ['easy', 'medium', 'hard', 'easy'][seed - 1]); let away = 0, most = 0; useKeeper(m, seed > 2);
    const stop = ['goal', 'out', 'half', 'full', 'foul', 'offside', 'card', 'penalty', 'nogoal'];
    for (let i = 0; i < 9000; i++) {
      const t = i + seed * 77; if (i % 900 === 899) useKeeper(m, m.players[1].off);
      stepPractice(m, [{ x: Math.sin(t / 70), z: Math.cos(t / 47), sprint: t % 300 < 150, pass: t % 170 < 4, through: t % 410 < 4, shoot: t % 260 < 30, skill: t % 130 < 4 }]);
      assert.equal(m.phase, 'play'); assert.deepEqual(m.score, [0, 0]); assert.ok(!m.events.some((e) => stop.includes(e.type)));
      const b = m.ball, p = m.players[0]; for (const v of [b.x, b.y, b.z, p.x, p.z]) assert.ok(Number.isFinite(v));
      away = Math.abs(b.x) > m.pitch.length / 2 + 0.2 || Math.abs(b.z) > m.pitch.width / 2 + 0.2 ? away + 1 : 0; if (b.owner < 0) most = Math.max(most, away);
    }
    assert.ok(most < 100, `a ball stayed off the pitch for ${most} steps`);
  }
});

test('a shot at the empty goal goes in, and a new ball comes to your feet', () => {
  let goals = 0;
  for (let seed = 1; seed <= 10; seed++) { const m = make(seed), ev = run(m, 240, (i) => ({ shoot: i > 20 && i < 45 })); if (types(ev).has('scored')) { goals++; assert.equal(m.ball.owner, 0); } }
  assert.ok(goals >= 7, `${goals} of 10`);
});

test('a goalkeeper saves some, then gives the ball back', () => {
  let saves = 0, held = 0, back = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const m = make(seed, 'hard'); useKeeper(m, true); const ev = run(m, 500, (i) => ({ shoot: i > 20 && i < 45 }));
    if (types(ev).has('save')) saves++;
    if (ev.some((e) => e.type === 'save' && e.held)) { held++; if (m.ball.owner === 0) back++; }
  }
  assert.ok(saves >= 5 && held >= 2, `${saves} saves, ${held} held`); assert.equal(back, held);
  const m = make(); useKeeper(m, true); useKeeper(m, false); assert.equal(m.players[1].off, true);
});

test('a pass at a board comes back to you', () => {
  for (const s of [-1, 1]) {
    const m = make(3), p = m.players[0]; p.x = 17; p.z = s * 10; p.face = s > 0 ? 0 : Math.PI; freshBall(m);
    const ev = run(m, 260, (i) => ({ z: i < 12 ? s : 0, pass: i === 10 })); assert.ok(types(ev).has('pass')); assert.ok(types(ev).has('wall')); assert.equal(m.ball.owner, 0);
  }
});

test('every skill move works without anyone to beat', () => {
  const kinds = new Set();
  for (const [x, z, sprint] of [[1, 0], [0, 1], [-1, 0], [0.7, 0.7, true]]) for (const e of run(make(2), 110, (i) => (i < 60 ? { x: 1, sprint: !!sprint } : { x, z, sprint: !!sprint, skill: i === 60 }))) if (e.type === 'skill') kinds.add(e.kind);
  for (const e of run(make(2), 90, (i) => ({ x: 1, skill: i === 40 || i === 50 }))) if (e.type === 'skill') kinds.add(e.kind);
  for (const e of run(make(2), 90, (i) => ({ x: 1, shoot: i > 40 && i < 60, pass: i === 50 }))) if (e.type === 'skill') kinds.add(e.kind);
  assert.deepEqual([...kinds].sort(), ['cut', 'elastico', 'fake', 'rainbow', 'roulette', 'stepover']);
});

test('a skill move goes the way you point, however long the tap', () => {
  const at = (deg, tap, early, sprint) => { const m = make(2); m.players[0].x = -20; freshBall(m); const a = (deg * Math.PI) / 180; return run(m, 150, (i) => { const t = i >= 90 - early && i < 90 + tap + 5; return { x: t ? Math.cos(a) : 1, z: t ? Math.sin(a) : 0, sprint, skill: i >= 90 && i < 90 + tap }; }).find((e) => e.type === 'skill')?.kind; };
  for (const tap of [1, 4, 6, 8, 10, 14]) for (const early of [0, 5]) {
    const say = `a tap of ${tap} steps, stick ${early} steps earlier`;
    assert.equal(at(90, tap, early, false), 'cut', say); assert.equal(at(90, tap, early, true), 'elastico', say); assert.equal(at(180, tap, early, false), 'roulette', say); assert.equal(at(0, tap, early, false), 'stepover', say);
  }
});

test('a new ball comes to your feet from anywhere', () => {
  const m = make(), P = FORMATS[7], p = m.players[0]; p.x = -P.length / 2 - 2; p.z = P.width / 2 + 2; freshBall(m);
  assert.ok(Math.abs(m.ball.x) < P.length / 2 && Math.abs(m.ball.z) < P.width / 2); run(m, 200); assert.equal(m.ball.owner, 0);
});

// A minute of a drill, pressing Shoot a third of a second after being told to.
const drill = (kind, seed, press = true) => {
  const m = make(seed), seen = []; setFeed(m, kind); let on = 0;
  for (let i = 0; i < 3600; i++) { on = feedCue(m) ? on + 1 : 0; stepPractice(m, [{ ...emptyInput(), shoot: press && on > 20 && on < 32 }]); seen.push(...m.events.map((e) => ({ ...e }))); }
  return { m, seen, shots: seen.filter((e) => e.type === 'shot') };
};
test('a teammate sets you up for headers, bicycle kicks and volleys, again and again', () => {
  for (const [kind, is] of [['header', (e) => e.header], ['bicycle', (e) => e.over], ['volley', (e) => e.volley]]) for (const seed of [1, 2]) {
    const { m, shots } = drill(kind, seed), good = shots.filter(is).length;
    assert.ok(m.practice.tries >= 9, `${kind}: only ${m.practice.tries} balls in a minute`); assert.ok(good >= m.practice.tries * 0.75, `${kind}: ${good} from ${m.practice.tries}`); assert.ok(m.practice.goals >= good * 0.5 && m.practice.goals <= m.practice.tries);
    run(m, 1); setFeed(m, null); m.controllers[0].buffer = null; assert.equal(m.players[2].off, true); run(m, 60); assert.equal(m.ball.owner, 0);
  }
});
test('holding Shoot down until the ball arrives works too, and not pressing it does nothing', () => {
  for (const kind of ['header', 'bicycle', 'volley']) {
    const m = make(4); setFeed(m, kind); assert.ok(run(m, 300, () => ({ shoot: !!m.practice.at })).some((e) => e.type === 'shot'), kind);
    assert.equal(drill(kind, 3, false).shots.length, 0);
  }
});
test('in a match, a high ball with your back to goal and Shoot is a bicycle kick, and a header when you face it', () => {
  const eleven = (k) => Array.from({ length: 5 }, (_, i) => ({ ...one(k + i, i ? 10 : 80) }));
  const go = (face, seed) => {
    const m = createMatch({ format: 5, difficulty: 'easy', seed, half: 120, humans: [{ team: 0 }], lineups: [eleven('a'), eleven('b')] }), p = m.players[4], X = m.pitch.length / 2, seen = [];
    m.phase = 'play'; m.restart = null; for (const q of m.players) if (q !== p && !q.gk) { q.x = -15; q.z = q.i * 2 - 10; }
    Object.assign(p, { x: X - 8, z: 0, vx: 0, vz: 0, act: null, face }); const T = 1, b = m.ball;
    Object.assign(b, { x: X - 14, y: 2, z: 0, vx: 6.1, vy: 4.9, vz: 0, owner: -1, last: 3, lastTeam: 0, target: 4, shot: null, freeT: 0, held: false, block: -1 }); m.controllers[0].player = 4; m.predT = 0;
    for (let i = 0; i < 75; i++) { p.face = p.act ? p.face : face; step(m, [{ ...emptyInput(), shoot: i > 5 && i < 25 }]); seen.push(...m.events.map((e) => ({ ...e }))); }
    return seen.filter((e) => e.type === 'shot' && e.p === 4);
  };
  let over = 0, head = 0; for (let s = 1; s <= 6; s++) { over += go(-Math.PI / 2, s).some((e) => e.over); head += go(Math.PI / 2, s).some((e) => e.header); }
  assert.ok(over >= 4, `${over} bicycle kicks of 6`); assert.ok(head >= 4, `${head} headers of 6`);
});
test('free kick and penalty practice: only you kick, it counts goals and never ends', () => {
  const six = (k) => Array.from({ length: 6 }, (_, i) => one(k + i, i ? 10 : 80));
  for (const kind of ['free', 'pens']) {
    const s = createShootout({ practice: true, kind, seed: 5, humans: [0], takers: [1, 5], lineups: [six('a'), six('b')] }); let wait = 0;
    for (let i = 0; i < 60 * 50; i++) { stepShootout(s, [{}]); assert.equal(s.phase, 'set'); } // it waits for you
    for (let i = 0; i < 60 * 80; i++) { wait = s.phase === 'set' ? wait + 1 : 0; stepShootout(s, [wait > 20 ? { kick: { z: 2.5, y: 1.4, power: 0.6, curl: 0, spin: 'straight' } } : {}]); assert.equal(s.turn, 0); assert.notEqual(s.phase, 'full'); }
    assert.ok(s.kicks[0].length > 12); assert.equal(s.kicks[1].length, 0); assert.equal(s.score[0], s.kicks[0].filter((k) => k.ok).length); assert.equal(s.winner, -1);
  }
});
