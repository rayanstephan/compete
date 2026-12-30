// Ridiculous Mode: the powers do what they say, only for people, and only when it is on.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, createShootout, stepShootout, step, emptyInput, kickInputs, armsInputs, saveMatch, FORMATS, SQUAD } from '../src/sim/index.js';
import { stopPlay } from '../src/sim/rules.js';
import { flightAt, wildKick } from '../src/sim/flights.js';
import { newBall } from '../src/sim/ball.js';
import { cleanSettings } from '../src/net/setup.js';
import { packAsk, unpackAsks } from '../src/net/shootout-games.js';
import { pack, unpack } from '../src/net/games.js';

const side = (k, n) => Array.from({ length: n }, (_, i) => ({ id: k + i, height: 180, foot: 'R', ratings: { pac: 80, sho: 85, pas: 90, dri: 80, def: 75, phy: 75, gk: i ? 10 : 95 } }));
const make = (format = 7, o = {}) => createMatch({ wild: true, format, difficulty: 'extreme', seed: 5, half: 600, humans: [{ team: 0 }], lineups: [side('a', format), side('b', format)], ...o });
function onBall(format, seed, o, out = 0.28) {
  const m = make(format, { seed, ...o }); step(m, [emptyInput()]); m.phase = 'play'; m.restart = null; m.once = -1; m.duel = null;
  const p = m.players[m.controllers[0].player], L = m.pitch.length / 2;
  p.x = m.ends * (L - m.pitch.length * out); p.z = (seed % 5 - 2) * 3; p.vx = p.vz = 0; p.face = Math.atan2(m.ends, 0); Object.assign(m.ball, newBall(), { x: p.x + 0.3 * m.ends, z: p.z, owner: p.i, last: p.i, lastTeam: 0 });
  let k = 0; for (const q of m.players) if (q.team === 1 && !q.gk) { q.x = p.x + m.ends * (5 + (k % 2)); q.z = p.z * 0.6 + (k++ - 2) * 1.6; } return { m, p };
}
// Hold Shoot for n steps, with another button tapped on the way, then see what happens.
function shoot(m, n, extra = null, most = 420) {
  const seen = []; for (let i = 0; i < n + most; i++) { step(m, [{ ...emptyInput(), shoot: i < n, ...(extra && i > 8 && i < 14 ? { [extra]: true } : {}) }]); m.controllers[0].charge >= 0 && m.players.forEach((q) => { if (q.team === 1) { q.vx = q.vz = 0; q.tackleCd = 1; } }); seen.push(...m.events.map((e) => ({ ...e }))); if (m.phase === 'goal' && i > n + 5) break; } return seen;
}

for (const format of [4, 5, 7, 11]) test(`rocket, banana and moon shot end in the goal, ${format} a side`, () => {
  for (const [kind, n, extra] of [['rocket', 60, null], ['banana', 30, 'skill'], ['moon', 30, 'through']]) for (let seed = 1; seed < 7; seed++) {
    const { m } = onBall(format, seed), seen = shoot(m, n, extra), what = `${kind} ${seed}: ${seen.map((e) => e.type)}`;
    assert.ok(seen.some((e) => e.type === 'power' && e.kind === kind), what); assert.ok(seen.some((e) => e.type === 'goal' && e.team === 0), what); assert.equal(m.scorers[0].own, false);
    if (kind !== 'rocket') assert.ok(!seen.some((e) => e.type === 'bowled'), what);
  }
});
test('the rocket takes out whoever is in its way, and they get up again', () => {
  const { m, p } = onBall(7, 3); const q = m.players.find((o) => o.team === 1 && !o.gk); let hit = 0;
  for (let i = 0; i < 400; i++) { if (!m.ball.fly && m.phase === 'play') Object.assign(q, { x: p.x + m.ends * 4, z: p.z * 0.8, vx: 0, vz: 0, act: null, tackleCd: 1 }); step(m, [{ ...emptyInput(), shoot: i < 60 }]); hit += m.events.filter((e) => e.type === 'bowled').length; }
  assert.ok(hit >= 1); assert.ok(m.players.every((o) => o.act?.type !== 'flung')); assert.equal(m.score[0], 1);
});
test('mega header: up over the stadium and down into the goal', () => {
  for (let seed = 1; seed < 6; seed++) {
    const { m, p } = onBall(7, seed, {}, 0.2); Object.assign(m.ball, { owner: -1, x: p.x - m.ends * 4, y: 4, z: p.z, vx: m.ends * 5, vy: 0, blockT: 0, block: -1, target: p.i }); let top = 0; const seen = [];
    for (let i = 0; i < 400 && m.phase === 'play'; i++) { step(m, [{ ...emptyInput(), shoot: true }]); top = Math.max(top, m.ball.y); seen.push(...m.events.map((e) => e.kind ?? e.type)); }
    assert.ok(seen.includes('mega') && seen.includes('meteor'), seen.join()); assert.ok(top > 40); assert.equal(m.score[0], 1, `${seed} ${seen}`);
    for (let i = 0; i < 260; i++) step(m, [emptyInput()]); assert.ok(m.players.every((q) => q.act?.type !== 'mega'));
  }
});
test('eight arms save one shot each half', () => {
  const m = make(7, { seed: 8, lineups: [side('a', 7).map((p) => ({ ...p, ratings: { ...p.ratings, gk: 20 } })), side('b', 7)] }), g = m.players[0], d = -m.ends; let saves = 0, goals = 0;
  for (let n = 0; n < 6; n++) {
    m.phase = 'play'; m.restart = m.duel = null; m.once = -1; const s = m.players.find((q) => q.team === 1 && !q.gk), left = m.octo[0]; g.octo = null; g.act = null; g.late = 0;
    for (const q of m.players) { q.act = null; if (!q.gk) { q.x = 0; q.z = 15 + q.i; } } g.x = d * (m.pitch.length / 2 - 1); g.z = 0;
    Object.assign(m.ball, newBall(), { x: d * (m.pitch.length / 2 - 15), z: 0, vx: d * 29, vy: 3, vz: 4.9, last: s.i, lastTeam: 1 }); m.ball.shot = { by: s.i, team: 1, t: 0, dist: 15 }; m.predT = 0; const was = m.score[1];
    for (let i = 0; i < 80 && m.phase === 'play'; i++) { step(m, [emptyInput()]); if (left && m.events.some((e) => e.type === 'save')) { saves++; assert.equal(m.ball.owner, g.i); break; } } goals += m.score[1] - was;
  }
  assert.equal(saves, 1); assert.equal(m.octo[0], 0); assert.ok(goals > 0, 'the next ones are ordinary');
});
test('lined-up kicks in a match', () => {
  for (const [type, wild, power, kind] of [['penalty', 'super', 0.4, 'super'], ['penalty', 'moon', 0.4, 'moon'], ['penalty', 'banana', 0.4, null], ['penalty', null, 1, 'rocket'], ['freekick', 'banana', 0.5, 'banana'], ['freekick', null, 1, 'rocket']]) {
    const m = make(7, { seed: 11 }); step(m, [emptyInput()]); const X = m.ends * m.pitch.length / 2;
    m.phase = 'play'; stopPlay(m, type === 'penalty' ? { type, team: 0, x: X - m.ends * m.pitch.spot, z: 0, direct: true } : { type, team: 0, x: X - m.ends * 18, z: 4, shot: true, direct: true });
    for (let i = 0; i < 400 && m.phase !== 'set'; i++) step(m, [emptyInput()]); assert.equal(m.phase, 'set'); const seen = [], todo = kickInputs(m, { z: 1.5, y: 0.8, power, curl: 0, spin: 'straight', wild }).map((i) => unpack(pack(i)));
    for (let i = 0; i < 500 && m.phase !== 'goal' && m.phase !== 'out'; i++) { step(m, [todo.shift() ?? emptyInput()]); seen.push(...m.events.map((e) => ({ ...e }))); }
    for (let i = 0; i < 12; i++) step(m, [emptyInput()]);
    const got = seen.find((e) => e.type === 'power' && e.kind !== 'octopus'); assert.equal(got?.kind ?? null, kind, `${type} ${wild} ${power}: ${seen.map((e) => e.type)}`); if (kind) assert.equal(m.score[0], 1, `${type} ${kind} ${seen.map((e) => e.type)}`); assert.equal(!!m.hole, kind === 'super');
  }
});
test('eight arms at a penalty in a match, when asked for', () => {
  for (let seed = 1; seed < 6; seed++) {
    const m = make(7, { seed }); step(m, [emptyInput()]); m.phase = 'play'; stopPlay(m, { type: 'penalty', team: 1, x: -m.ends * (m.pitch.length / 2 - m.pitch.spot), z: 0, direct: true });
    for (let i = 0; i < 400 && m.phase !== 'set'; i++) step(m, [emptyInput()]); const todo = armsInputs(), seen = []; for (let i = 0; i < 400 && !seen.some((t) => ['save', 'goal', 'miss', 'post'].includes(t)); i++) { step(m, [todo.shift() ?? emptyInput()]); seen.push(...m.events.map((e) => e.type)); }
    assert.ok(!seen.includes('goal'), seen.join()); assert.equal(m.octo[0], seen.includes('save') ? 0 : 1);
  }
});
const shootout = (o) => createShootout({ kind: 'pens', difficulty: 'extreme', seed: 3, humans: [0], wild: true, lineups: [side('a', SQUAD), side('b', SQUAD)], ...o });
function kickOnce(s, ask) { const seen = []; let n = 0; while (s.phase !== 'goal' && s.phase !== 'dead' && n++ < 900) { stepShootout(s, [s.phase === 'set' ? ask : {}]); seen.push(...s.events.map((e) => ({ ...e }))); } return seen; }
test('shootout: every power scores, and the super kick goes through the net', () => {
  for (const [kind, wild, power, want] of [['pens', 'super', 0.3, 'super'], ['pens', 'moon', 0.3, 'moon'], ['pens', null, 1, 'rocket'], ['free', 'banana', 0.6, 'banana'], ['free', 'moon', 0.6, 'moon'], ['free', null, 1, 'rocket']]) for (let seed = 1; seed < 8; seed++) {
    const s = shootout({ kind, seed }), seen = kickOnce(s, { kick: { z: (seed - 4) * 0.8, y: 0.9, power, curl: 0, spin: 'straight', wild } }); assert.equal(seen.find((e) => e.type === 'power')?.kind, want); assert.equal(s.score[0], 1, `${kind} ${want} ${seed} ${seen.map((e) => e.type)}`);
    for (let i = 0; i < 100; i++) stepShootout(s, [{}]); assert.equal(!!s.hole, want === 'super'); assert.equal(s.ball.gone, want === 'super');
    while (s.phase !== 'set') stepShootout(s, [{}]); assert.ok(!s.ball.gone && !s.ball.fly && s.players.every((p) => !p.act)); // nothing left over for the next kick
  }
});
test('shootout: eight arms save one kick', () => {
  for (let seed = 1; seed < 8; seed++) { const s = shootout({ humans: [1], seed }), seen = kickOnce(s, { arms: true }); assert.ok(!seen.some((e) => e.type === 'goal'), seen.map((e) => e.type).join()); assert.equal(s.octo[1], seen.some((e) => e.type === 'save') ? 0 : 1); }
});
test('off means off: nothing about a match or shootout changes', () => {
  const run = (o) => { const m = make(5, { ...o, difficulty: 'medium', half: 60 }), seen = []; for (let i = 0; i < 5000; i++) { step(m, [{ ...emptyInput(), x: Math.sin(i / 40), z: Math.cos(i / 55), shoot: i % 150 > 80, through: i % 300 > 280 }]); seen.push(...m.events.map((e) => e.type)); } return { m, seen }; };
  const { m, seen } = run({ wild: false }); assert.ok(!seen.includes('power')); assert.ok(!('wild' in saveMatch(m)) && !('octo' in saveMatch(m)));
  const s = shootout({ wild: undefined }), got = kickOnce(s, { kick: { z: 2, y: 1, power: 1, curl: 0, spin: 'straight', wild: 'super' } }); assert.ok(!got.some((e) => e.type === 'power')); assert.ok(!('wild' in s));
  assert.equal(cleanSettings({}).wild, false); assert.equal(cleanSettings({ wild: 'yes' }).wild, false);
});
test('the computer has no powers', () => { const m = make(5, { humans: [], half: 60 }); for (let i = 0; i < 6000; i++) { step(m, []); assert.ok(!m.events.some((e) => e.type === 'power')); } });
test('powers travel online', () => {
  for (const wild of ['super', 'banana', 'moon']) { const k = { z: 1, y: 1, power: 0.5, curl: 0.25, spin: 'knuckle', wild }; assert.deepEqual(unpackAsks(Uint8Array.from(packAsk({ kick: k })), 0), [{ set: 1, kick: k }]); }
  assert.deepEqual(unpackAsks(Uint8Array.from([...packAsk({ arms: true }), 0]), 0), [{ set: 1, arms: true }, {}]);
});
test('flights end inside the goal and never below the grass', () => {
  for (const f of [4, 5, 7, 11]) { const P = FORMATS[f]; for (const kind of ['rocket', 'banana', 'moon', 'super', 'meteor']) for (const z of [-P.width / 2 + 1, 0, 9]) for (const to of [-9, 0, 9]) { const b = { x: P.length / 2 - 12, y: kind === 'meteor' ? 48 : 0.11, z }, k = wildKick(kind, b, { y: 1, z: to }, 1, P); let was = b; for (let t = 0; t <= k.v.fly.T + 0.02; t += 1 / 60) { const p = flightAt(k.v.fly, t); assert.ok(p.y > 0.05); if (p.y < 30 && was.x < P.length / 2 && p.x >= P.length / 2) assert.ok(p.y < P.goalH && was.y < P.goalH + (kind === 'moon' || kind === 'meteor' ? 1.6 : 0) && Math.abs(p.z) < P.goalW / 2, `${kind} ${JSON.stringify(p)}`); was = p; } } }
});
