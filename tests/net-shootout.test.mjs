import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createShootout, stepShootout, SQUAD, PATIENCE } from '../src/sim/index.js';
import { HostShootout, GuestShootout, packAsk, unpackAsks } from '../src/net/shootout-games.js';

const side = (k) => Array.from({ length: SQUAD }, (_, i) => ({ id: k + i, height: 180, foot: 'R', ratings: { pac: 80, sho: 84, pas: 80, dri: 80, def: 70, phy: 75, gk: i ? 10 : 82 } }));
// Devices joined by a pretend server with a delay (in ticks) each way, and some jitter.
function party(n, delay, o = {}) {
  const room = { host: 1, people: Array.from({ length: n }, (_, i) => ({ id: i + 1, side: i % 2, nick: i, on: true, visit: 1 })) }, net = { t: 0, q: [], last: {}, jitter: 3 };
  const names = [0, 1].map((t) => room.people.filter((p) => p.side === t).map((p) => 'p' + p.id)), make = () => createShootout({ kind: 'pens', difficulty: 'hard', seed: 11, people: names, lineups: [side('a'), side('b')], ...o });
  const post = (from, to, b) => { const k = from + '>' + to, at = Math.max(net.last[k] ?? 0, net.t + delay + Math.floor(Math.random() * net.jitter)); net.last[k] = at; net.q.push({ at, to, b }); };
  const dev = room.people.map((p) => {
    const f = { you: p.id, room, get me() { return p; }, say() {}, again() { net.again = true; p.visit++; dev[0].game.people(); }, send(b) { if (b[0] === 1) { for (const q of room.people) if (q !== p) post(p.id, q.id, b); } else { const c = new Uint8Array(b.length + 1); c[0] = 3; c[1] = p.id; c.set(b.subarray(1), 2); post(p.id, room.host, c); } } };
    return { p, f, name: 'p' + p.id, game: p.id === room.host ? new HostShootout(f, make()) : new GuestShootout(f, make()), log: [] };
  });
  const tick = (act) => { net.t++; const now = net.q.filter((x) => x.at <= net.t); net.q = net.q.filter((x) => x.at > net.t); now.forEach((x) => { const d = dev.find((e) => e.p.id === x.to); if (!d.dead) d.game.onFrame(x.b); }); for (const d of dev) if (!d.dead) d.log.push(...d.game.step(act(d) ?? {}).map((e) => ({ ...e }))); };
  return { room, net, dev, tick, get real() { return dev.find((d) => d.p.id === room.host).game.real; } };
}
// What a person would do, going only by their own screen. dives: seconds after the strike, mostly to the ball, sometimes the wrong way.
const person = (late = () => -0.05, sure = false) => (d) => {
  const s = d.game.match, t = d.p.side, mine = s.turn === t, n = s.kicks[s.turn].length, way = sure || (n + t) % 3 ? 1 : -1; if (s.by[t] !== d.name || s.hold) return null;
  if (mine) return s.phase === 'set' && s.phaseT > 0.8 && d.game.kicked !== s.cut ? { kick: { z: s.kicks[t].length % 2 ? 2.4 : -2.4, y: 0.8, power: 0.5, curl: 0, spin: 'straight' } } : null;
  return s.shot && !s.dive && !s.asked && s.shot.t >= late(n) ? { dive: { z: s.shot.at.z * way, y: s.shot.at.y } } : null;
};
const finish = (P, act, most = 60 * 400) => { let n = 0; while (P.real.phase !== 'full') { P.tick(act); assert.ok(++n < most, 'never ended'); } for (let i = 0; i < 90; i++) P.tick(act); };

test('kicks and dives survive the trip', () => {
  const list = [{}, { set: 1, kick: { z: -2.5, y: 0.75, power: 0.6, curl: -0.5, spin: 'dip' } }, {}, { set: 1, dive: { z: 2.55, y: 1.95 } }], b = Uint8Array.from([9, ...list.flatMap(packAsk)]);
  assert.deepEqual(unpackAsks(b, 1), list); assert.deepEqual(unpackAsks(Uint8Array.from([0, 7, 1, 2]), 0), [{}], 'nonsense is dropped');
  const bad = unpackAsks(Uint8Array.from(packAsk({ kick: { z: NaN, y: 99, power: 9, curl: -9, spin: 'x' } })), 0)[0].kick; assert.deepEqual(bad, { z: 0, y: 8, power: 1, curl: -1, spin: 'straight' });
});
for (const [n, delay] of [[2, 2], [2, 9], [5, 6]]) for (const kind of ['pens', 'free']) test(`${n} devices, ${Math.round((delay * 1000) / 60)} ms each way, ${kind}: one result for all, everyone in turn`, () => {
  const P = party(n, delay, { kind }); finish(P, person());
  const s = P.real; assert.ok(s.winner >= 0); assert.ok(!P.net.again);
  for (const d of P.dev) { const m = d.game.match, of = (k) => d.log.filter((e) => e.type === k).length, all = s.kicks[0].length + s.kicks[1].length; assert.deepEqual([...m.score], s.score); assert.equal(m.winner, s.winner); assert.equal(m.phase, 'full'); assert.equal(of('shot'), all); assert.equal(of('so_result'), all); assert.equal(of('goal'), s.score[0] + s.score[1]); assert.equal(of('full'), 1); }
});
test('the same dive saves as often for a guest as for the host, however far away', () => {
  const rate = (delay) => { const got = [[0, 0], [0, 0]]; for (let seed = 1; seed < 26; seed++) { const P = party(2, delay, { seed }); const act = person((n) => -0.1 + ((n * 7 + seed * 3) % 8) * 0.05, true); while (P.real.kicks[1].length < 5 && P.real.phase !== 'full') P.tick(act); P.real.kicks.forEach((l, t) => l.forEach((k) => { got[1 - t][0] += k.how === 'save'; got[1 - t][1]++; })); } return got.map(([a, b]) => a / b); };
  const [host, guest] = rate(9); assert.ok(host > 0.5 && host < 0.95 && guest > 0.5, `${host} ${guest}`); assert.ok(Math.abs(host - guest) < 0.2, `host ${host.toFixed(2)}, guest ${guest.toFixed(2)}`);
});
test('the picture never jumps while the ball is in the air', () => {
  const P = party(2, 7); let most = 0, was = null; const g = P.dev[1].game;
  for (let i = 0; i < 6000 && P.real.phase !== 'full'; i++) { P.tick(person()); const m = g.match, now = { cut: m.cut, phase: m.phase, x: m.ball.x, y: m.ball.y, z: m.ball.z }; if (was && was.cut === now.cut && now.phase === 'play' && was.phase === 'play') most = Math.max(most, Math.hypot(now.x - was.x, now.y - was.y, now.z - was.z)); was = now; }
  assert.ok(most > 0.2 && most < 1.6, String(most));
});
test('nobody kicks until everyone is there, then the computer steps in for someone who never comes', () => {
  const P = party(2, 3), late = P.dev[1]; late.dead = true; for (let i = 0; i < 600; i++) P.tick(person()); assert.equal(P.real.hold, 'p2'); assert.equal(P.real.phase, 'set');
  late.dead = false; late.game.f.again(); for (let i = 0; i < 120; i++) P.tick(person()); assert.equal(P.real.hold, null); assert.notEqual(P.real.phase, 'set');
  late.dead = true; let n = 0; while (P.real.humans.length === 2) { P.tick(person()); assert.ok(++n < 1300); } finish(P, person());
  assert.deepEqual(P.real.people, [['p1'], []]);
});
test('when the host leaves, a guest carries on from the same score', () => {
  const P = party(3, 5); while (P.real.kicks[1].length < 2) P.tick(person()); for (let i = 0; i < 40; i++) P.tick(person()); const before = structuredClone(P.real.kicks);
  P.dev[0].dead = true; P.room.people[0].on = false; P.room.host = 2; P.dev[1].game = P.dev[1].game.toHost(); P.dev[2].game.newHost(); P.dev[1].game.people();
  assert.deepEqual(P.real.kicks.map((k) => k.length), before.map((k) => k.length)); finish(P, person()); assert.deepEqual([...P.dev[2].game.match.score], P.real.score); assert.ok(P.real.winner >= 0);
});
test('people on one side take turns, and someone who dawdles has the kick taken for them', () => {
  const s = createShootout({ kind: 'pens', difficulty: 'easy', seed: 2, people: [['a', 'b'], ['c']], lineups: [side('a'), side('b')] }), who = [];
  for (let i = 0; i < 60 * 260 && who.length < 4; i++) { stepShootout(s, []); if (s.phase === 'run' && s.phaseT === 0) { assert.ok(true); who.push(s.by.join()); } } assert.deepEqual(who, ['a,c', 'a,c', 'b,c', 'b,c']); assert.ok(s.tick / 60 > PATIENCE * 4);
});
test('the room’s choices build it: your own player shoots, and saves when alone on a side', async () => {
  const was = globalThis.fetch; globalThis.fetch = async (u) => new Response(await readFile(new URL(u, import.meta.url)));
  try {
    const { buildMatch, makeGo, packStar, cleanSettings } = await import('../src/net/setup.js'), { DEFAULT_STAR } = await import('../src/data/peter.js'), { plainOnly } = await import('../src/net/protocol.js');
    const who = (id, sd, plays) => ({ id, side: sd, nick: id, me: JSON.parse(JSON.stringify(packStar(DEFAULT_STAR, plays))) }), clubs = ['al-nassr', 'real-madrid'], build = (people, play = 'pens') => { const go = makeGo({ play, clubs }, people); assert.ok(plainOnly(go)); return buildMatch(go); };
    let b = await build([who(1, 0, true), who(2, 1, false)]); assert.equal(b.match.kind, 'pens'); assert.deepEqual(b.lineups[0].slice(0, 2).map((p) => p.id), ['star-1', 'star-1']); assert.ok(b.lineups[1].every((p) => !p.star)); assert.deepEqual(b.match.takers, [1, 5]); assert.deepEqual(b.match.by, ['p1', 'p2']);
    b = await build([who(1, 0, true), who(2, 1, true), who(3, 0, false), who(4, 0, true)], 'free'); assert.equal(b.match.kind, 'free'); assert.deepEqual(b.lineups[0].map((p) => p.star ? p.id : ''), ['', 'star-1', '', 'star-4', '', '']); assert.equal(b.match.takers[0], 3); for (const l of b.lineups) assert.equal(l.length, SQUAD);
    b = await build([who(1, 0, true)]); assert.deepEqual(b.match.humans, [0]); assert.equal(cleanSettings({}).play, 'match'); assert.equal(cleanSettings({ play: 'hack' }).play, 'match');
  } finally { globalThis.fetch = was; }
});
test('a friend far away can call a kick off and take it again, and everyone sees the same', () => {
  assert.deepEqual(unpackAsks(Uint8Array.from([0, ...packAsk({ cancel: true }), 0]), 0), [{}, { set: 1, cancel: true }, {}]);
  for (const delay of [2, 9]) for (const early of [0, 12, 25]) {
    const P = party(2, delay), act = person(), left = [2, 2], at = [0, 0], cuts = [];
    finish(P, (d) => {
      const s = d.game.match, t = d.p.side, mine = s.turn === t, sent = s.phase === 'run' || d.game.kicked === s.cut;
      if (mine && left[t] && sent && s.phase !== 'play') { if (at[t]++ >= early) { left[t]--; at[t] = 0; cuts.push(s.cut); return { cancel: true }; } return null; }
      return mine ? act(d) : s.shot?.t > -0.05 ? act(d) : null;
    });
    assert.deepEqual(left, [0, 0]); const s = P.real, all = s.kicks[0].length + s.kicks[1].length; assert.ok(s.cut >= all - 1 + 4, `${s.cut} ${all}`); assert.ok(!P.net.again);
    for (const d of P.dev) { assert.deepEqual([...d.game.match.score], s.score); assert.equal(d.log.filter((e) => e.type === 'shot').length, all); assert.equal(d.log.filter((e) => e.type === 'so_result').length, all); }
  }
});
