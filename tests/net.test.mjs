import test from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, step, saveMatch, loadMatch, setHumans, emptyInput, kickInputs, diveInputs } from '../src/sim/index.js';
import { stopPlay } from '../src/sim/rules.js';
import { Encoder, Decoder, tidy } from '../src/net/codec.js';
import { HostGame, GuestGame, pack, unpack } from '../src/net/games.js';
import { cleanCode, plainOnly, NICKS } from '../src/net/protocol.js';

const side = (k, n) => Array.from({ length: n }, (_, i) => ({ id: k + i, height: 180, foot: 'R', ratings: { pac: 80, sho: 80, pas: 80, dri: 80, def: 70, phy: 75, gk: i ? 10 : 82 } }));
const game = (format = 5, o = {}) => createMatch({ format, difficulty: 'medium', seed: 5, half: 40, humans: [], lineups: [side('a', format), side('b', format)], ...o });

// Several devices joined by a pretend server with a delay (in ticks) each way.
function party(n, delay, format = 5) {
  const room = { host: 1, people: Array.from({ length: n }, (_, i) => ({ id: i + 1, side: i % 2, nick: i, on: true, visit: 1 })) }, net = { t: 0, q: [], bytes: 0, frames: 0 };
  const dev = room.people.map((p) => {
    const f = { you: p.id, room, get me() { return p; }, say() {}, again() { net.again = true; p.visit++; dev[0].game.people(); }, send(b) {
      const at = net.t + delay + (net.jitter ? Math.floor(Math.random() * net.jitter) : 0);
      if (b[0] === 1) { net.bytes += b.length; net.frames++; for (const q of room.people) if (q !== p) net.q.push({ at: Math.max(at, net.last ?? 0), to: q.id, b }); net.last = Math.max(at, net.last ?? 0); }
      else { const c = new Uint8Array(b.length + 1); c[0] = 3; c[1] = p.id; c.set(b.subarray(1), 2); p.last = Math.max(at, p.last ?? 0); net.q.push({ at: p.last, to: room.host, b: c }); } // a socket keeps the order
    } };
    return { p, f, game: p.id === room.host ? new HostGame(f, game(format)) : new GuestGame(f, game(format)), log: [] };
  });
  const tick = (inputs) => { net.t++; const now = net.q.filter((x) => x.at <= net.t); net.q = net.q.filter((x) => x.at > net.t); now.sort((a, b) => a.at - b.at).forEach((x) => dev.find((d) => d.p.id === x.to && !d.dead)?.game.onFrame(x.b)); dev.forEach((d, i) => { if (!d.dead) d.log.push(...d.game.step(inputs(i, net.t)).map((e) => ({ ...e }))); }); };
  return { room, net, dev, tick };
}
const play = (i, t) => ({ ...emptyInput(), x: Math.sin(t / 40 + i * 2), z: Math.cos(t / 55 + i), sprint: t % 200 > 120, pass: (t + i * 30) % 110 < 6, shoot: (t + i * 50) % 260 > 235 });

test('a match sent as changes arrives the same, and is small', () => {
  for (const [format, most] of [[5, 900], [11, 2200]]) {
    const m = game(format, { humans: [{ team: 0, name: 'p1' }, { team: 1, name: 'p2' }] }), e = new Encoder(), d = new Decoder(); let bytes = 0, n = 0;
    for (let i = 0; i < 6000 && m.phase !== 'full'; i++) { step(m, [play(0, i), play(1, i)]); if (i % 3) continue; const b = e.encode(saveMatch(m)), got = d.decode(b); if (i) { bytes += b.length; n++; } assert.deepEqual(got, tidy(saveMatch(m))); }
    assert.ok(bytes / n < most, `${format} a side: ${Math.round(bytes / n)} bytes`);
  }
});
test('odd values survive, functions and tricks do not', () => {
  const e = new Encoder(), d = new Decoder(), v = [{ a: 1, b: null, c: 'é', d: [1, [2]], f: true, g: Infinity }, { a: -2.5, b: { x: 1 }, c: 'é', d: [1, [3]], f: false, g: 4 }, { z: undefined }, { z: 4294967296.123 }];
  for (const x of v) assert.deepEqual(d.decode(e.encode(x)), x);
  assert.deepEqual(tidy({ a: () => 1, b: NaN }), { b: 0 }); e.encode({ z: 1 }); assert.equal(d.decode(e.encode({ z: 2 })), null, 'a gap is noticed'); assert.throws(() => new Decoder().decode(new Uint8Array([0, 7, 200])));
});
test('a loaded copy carries on like the original', () => {
  const m = game(7, { humans: [{ team: 0, name: 'p1' }] }); for (let i = 0; i < 900; i++) step(m, [play(0, i)]);
  const c = loadMatch(saveMatch(m)); m.predT = 0; for (let i = 0; i < 300; i++) { step(m, [play(0, i)]); step(c, [play(0, i)]); }
  assert.deepEqual(saveMatch(c), saveMatch(m));
});
test('controls fit in three bytes', () => { const i = { ...emptyInput(), x: -0.71, z: 1, shoot: true, sprint: true }; assert.deepEqual(unpack(pack(i)), i); });
test('people can join and leave while the match runs', () => {
  const m = game(); for (let n = 0; n < 9; n++) { setHumans(m, Array.from({ length: n }, (_, i) => ({ team: i % 2, name: 'p' + i }))); for (let i = 0; i < 120; i++) step(m, m.controllers.map((_, k) => play(k, i))); const s = m.controllers.map((c) => c.player).filter((p) => p >= 0); assert.equal(new Set(s).size, s.length, 'one person each'); }
  setHumans(m, []); assert.deepEqual(m.human, [false, false]);
});
for (const [n, delay, format, off] of [[2, 3, 5, 0.6], [4, 6, 5, 1], [8, 12, 11, 1.6], [4, 6, 4, 1.6]]) test(`${n} devices with ${Math.round((delay * 1000) / 60)} ms each way see the same match`, () => {
  const { dev, tick, net } = party(n, delay, format); net.jitter = 3; const gaps = []; let far = 0, seen = 0, same = 0, count = 0;
  for (let t = 0; t < 3000; t++) {
    tick(play); if (t < 100) continue; const H = dev[0].game.real;
    for (const d of dev.slice(1)) { const m = d.game.pred; count++; if (m.cut === H.cut) { H.players.forEach((p, i) => { seen++; const g = Math.hypot(p.x - m.players[i].x, p.z - m.players[i].z); gaps.push(g); if (g > 6) far++; }); } if (m.score.join() === H.score.join()) same++; }
  }
  const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length; assert.ok(mean < off, `mean gap ${mean.toFixed(2)} m`); assert.ok(far / seen < 0.02, `far apart ${far / seen}`); assert.ok(same / count > 0.95); assert.ok(!net.again);
  const goals = (d) => d.log.filter((e) => e.type === 'goal').length; for (let i = 0; i < 40; i++) tick(play); dev.forEach((d) => assert.ok(Math.abs(goals(d) - goals(dev[0])) <= 1));
});
test('your own player answers at once, however far away the host is', () => {
  const { dev, tick } = party(2, 12); for (let t = 0; t < 400 && dev[1].game.match?.phase !== 'play'; t++) tick((i) => ({ ...emptyInput(), pass: !i && t > 60 })); // nobody moves before the kick-off
  for (let t = 0; t < 30; t++) tick(() => emptyInput());
  const g = dev[1].game, c = g.pred.controllers.find((x) => x.name === 'p2'); let moved = 0; for (let t = 0; t < 12; t++) { const p = { ...g.match.players[c.player] }; tick((i) => ({ ...emptyInput(), z: i ? 1 : 0 })); const q = g.match.players[c.player]; moved = Math.max(moved, Math.hypot(q.vx, q.vz)); assert.ok(Math.hypot(q.x - p.x, q.z - p.z) < 1.5, 'no jump'); }
  assert.ok(moved > 0.7, String(moved));
});
test('when the host leaves, another device carries the match on', () => {
  const { dev, tick, room } = party(3, 5); for (let t = 0; t < 900; t++) tick(play); const before = { ...dev[0].game.real, score: [...dev[0].game.real.score] };
  dev[0].dead = true; room.people[0].on = false; room.host = 2; dev[1].game = dev[1].game.toHost(); dev[2].game.newHost();
  const m = dev[1].game.real; assert.ok(Math.abs(m.time - before.time) < 0.5); assert.deepEqual(m.score, before.score); const at = m.tick; for (let t = 0; t < 300; t++) tick(play);
  assert.equal(m.tick, at + 300); assert.ok(dev[2].game.synced); assert.ok(Math.abs(dev[2].game.pred.tick - m.tick) < 25); assert.equal(m.controllers.length, 2);
  assert.ok(dev[1].game.acks.p3 > 1000, 'and still hears the others');
});
test('a silent player is let go, then replaced by the computer until they return', () => {
  const { dev, tick } = party(2, 3); for (let t = 0; t < 200; t++) tick(play); dev[1].dead = true; for (let t = 0; t < 260; t++) tick(play); assert.equal(dev[0].game.real.controllers.length, 1); dev[1].dead = false; for (let t = 0; t < 60; t++) tick(play); assert.equal(dev[0].game.real.controllers.length, 2);
});
test('codes are forgiving and only short plain values pass', () => {
  assert.equal(cleanCode(' ab-cdf hj9x'), 'CDFHJ9'); assert.ok(plainOnly({ a: 1, b: '#fff', c: ['x-y'] })); assert.ok(!plainOnly({ a: 'hello there' })); assert.ok(!plainOnly({ a: 'x'.repeat(60) })); assert.equal(new Set(NICKS).size, NICKS.length);
});

test('a player who sits out leaves the club’s real squad on the pitch, and the others still join in', async () => {
  const { readFile } = await import('node:fs/promises'), was = globalThis.fetch;
  globalThis.fetch = async (u) => new Response(await readFile(new URL(u, import.meta.url)));
  try {
    const { buildMatch, makeGo, packStar } = await import('../src/net/setup.js'), { DEFAULT_STAR } = await import('../src/data/peter.js');
    const person = (id, side, plays) => ({ id, side, nick: id, me: JSON.parse(JSON.stringify(packStar(DEFAULT_STAR, plays))) });
    for (const format of [4, 5, 11]) {
      const b = await buildMatch(makeGo({ format, clubs: ['al-nassr', 'real-madrid'] }, [person(1, 0, false), person(2, 0, true), person(3, 1, false)]));
      assert.deepEqual(b.lineups.map((l) => l.filter((p) => p.star).map((p) => p.id)), [['star-2'], []]);
      for (const l of b.lineups) assert.equal(new Set(l.map((p) => p.id)).size, format);
      assert.ok(plainOnly(person(1, 0, false).me));
    }
  } finally { globalThis.fetch = was; }
});
test('a shared link is the plain game address, plus the room when there is one', async () => {
  const { shareLink, message } = await import('../src/ui/share.js'), at = 'https://example.com/compete/index.html?join=ZZZZZZ&x=1#a';
  assert.equal(shareLink(at), 'https://example.com/compete/'); assert.equal(shareLink(at, 'CDFHJK'), 'https://example.com/compete/?join=CDFHJK');
  assert.equal(shareLink('http://localhost:8080/?server=http://a', 'CDFHJK', ['server']), 'http://localhost:8080/?server=http%3A%2F%2Fa&join=CDFHJK'); assert.ok(message('CDFHJK').includes('CDFHJK'));
});

test('a guest takes a penalty where they aimed it, and dives where they tapped, with a slow connection', () => {
  for (const mine of [true, false]) for (let n = 0; n < 4; n++) {
    const { dev, tick, net } = party(2, 9); net.jitter = 4; const H = () => dev[0].game.real, G = () => dev[1].game.match, idle = () => emptyInput(); for (let t = 0; t < 200; t++) tick(idle);
    const m = H(), P = m.pitch, d = (mine ? -1 : 1) * m.ends; m.phase = 'play'; m.restart = null; stopPlay(m, { type: 'penalty', team: mine ? 1 : 0, direct: true, x: d * (P.length / 2 - P.spot), z: 0 });
    for (let t = 0; t < 400 && !(m.phase === 'set' && t > 200); t++) tick(idle);
    assert.equal(G().restart?.type, 'penalty'); const z = n % 2 ? 1.4 : -1.4, w = mine ? 1 : 0, kick = () => kickInputs(w ? G() : m, { z, y: 1.1, power: 0.5, curl: 0, spin: 'straight' }); let todo = kick(), dive = [], asked = null;
    for (let t = 0; t < 160 && !(asked && m.phase === 'play' && !m.duel); t++) {
      if (!asked && m.restart?.go && w) asked = m.restart.go.aim ?? true;
      if (!w && !asked && G().duel?.at) { asked = G().duel.at; dive = diveInputs(G(), asked); }
      tick((i) => (i === w ? todo.shift() : dive.shift()) ?? emptyInput()); if (m.duel?.ask && !w) { assert.ok(Math.abs(m.duel.ask.z - z) < 0.9, `dive ${m.duel.ask.z}`); asked = { got: true }; }
      if (w && m.ball.shot) { assert.ok(Math.sign(m.ball.vz) === Math.sign(z)); asked = { got: true }; break; }
    }
    assert.ok(asked?.got, mine ? 'the kick arrived' : 'the dive arrived');
  }
});
