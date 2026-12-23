// Checks an online server from the outside: rooms, codes, sides, passing the match on, and refusals.
//   node tools/room-check.mjs [http://localhost:8787] [origin]
import assert from 'node:assert/strict';
import { CODE_LENGTH, cleanCode, VERSION } from '../src/net/protocol.js';
const [url = 'http://localhost:8787', Origin = 'http://localhost:8080'] = process.argv.slice(2), base = url.replace(/\/$/, '');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
class Person {
  constructor(code, key, o = {}) {
    this.frames = []; this.ws = new WebSocket(base.replace(/^http/, 'ws') + '/rooms/' + code, { headers: { Origin } }); this.ws.binaryType = 'arraybuffer';
    this.ws.onopen = () => this.say({ t: 'hello', v: VERSION, key: key.padEnd(16, '0'), nick: 1, me: { n: 7 }, ...o }); this.ws.onclose = (e) => { this.closed = e.code; };
    this.ws.onmessage = (e) => { if (typeof e.data !== 'string') return this.frames.push([...new Uint8Array(e.data)]); if (e.data === 'pong') return (this.pong = true); const m = JSON.parse(e.data); if (m.t === 'sorry') this.sorry = m.why; else { this.room = m.room; this.id = m.you; } };
  }
  say(m) { this.ws.send(JSON.stringify(m)); }
  async until(f, what) { for (let i = 0; i < 250; i++) { if (f(this)) return; await wait(20); } throw new Error('Timed out: ' + what); }
}
const done = (s) => console.log('ok  ' + s), host = (p) => p.room.host, who = (p, q) => p.room.people.find((x) => x.id === q.id);

const make = async () => (await (await fetch(base + '/rooms', { method: 'POST', headers: { Origin } })).json()).code;
assert.equal((await fetch(base + '/rooms', { method: 'POST', headers: { Origin: 'https://example.com' } })).status, 403); done('other websites are turned away');
const code = await make(); assert.equal(cleanCode(code), code); assert.equal(code.length, CODE_LENGTH);
const lost = new Person(code === 'CCCCCC' ? 'DDDDDD' : 'CCCCCC', 'x'); await lost.until((p) => p.sorry === 'none', 'unknown code'); done('an unknown code is refused');
const old = new Person(code, 'o', { v: 0 }); await old.until((p) => p.sorry === 'old', 'old version'); done('an out-of-date game is told to reload');

const a = new Person(code, 'a'); await a.until((p) => p.room, 'join'); const b = new Person(code, 'b'); await b.until((p) => p.room?.people.length === 2, 'second'); const c = new Person(code, 'c'); await c.until((p) => p.room?.people.length === 3, 'third');
assert.equal(host(a), a.id); assert.notEqual(who(a, a).side, who(a, b).side); await a.until((p) => p.room.people.length === 3, 'all'); assert.equal(new Set(a.room.people.map((p) => p.nick)).size, 3); assert.ok(!JSON.stringify(a.room).includes('b000')); done('people join, get different names, and nobody sees another person’s key');
c.say({ t: 'side', side: 0 }); await a.until((p) => who(p, c).side === 0, 'side'); b.say({ t: 'settings', settings: { format: 11 } }); a.say({ t: 'settings', settings: { note: 'come and find me' } }); a.say({ t: 'settings', settings: { format: 7 } }); await b.until((p) => p.room.settings, 'settings'); assert.deepEqual(b.room.settings, { format: 7 }); done('only the leader changes settings, and sentences are refused');

a.say({ t: 'start', go: { seed: 1 } }); await b.until((p) => p.room.phase === 'match', 'start'); b.say({ t: 'synced' }); c.say({ t: 'synced' }); await wait(60);
a.ws.send(new Uint8Array([1, 9, 9])); b.ws.send(new Uint8Array([3, 5])); b.ws.send(new Uint8Array([1, 6, 6])); await b.until((p) => p.frames.length, 'state'); await c.until((p) => p.frames.length, 'state'); await a.until((p) => p.frames.length, 'input'); await wait(100);
assert.deepEqual([a.frames, b.frames, c.frames], [[[3, b.id, 5]], [[1, 9, 9]], [[1, 9, 9]]]); done('the match goes to everyone, controls go to the host only, and only the host sends the match');
a.say({ t: 'away' }); await c.until((p) => host(p) !== a.id, 'hand over'); assert.equal(who(c, a).on, false); done('a host who puts the device down hands over at once');
a.say({ t: 'back' }); await c.until((p) => who(p, a).on, 'back'); const h = host(c) === b.id ? b : c, g = h === b ? c : b; a.say({ t: 'synced' }); h.ws.close(); await g.until((p) => host(p) !== h.id && !who(p, h).on, 'drop'); done('a host who drops out is replaced');
const h2 = new Person(code, h === b ? 'b' : 'c'); await h2.until((p) => p.room, 'return'); assert.equal(h2.id, h.id); assert.equal(h2.room.people.length, 3); done('they get their place back');
const boss = [a, g, h2].find((p) => p.id === host(h2)), other = [a, g, h2].find((p) => p !== boss); await wait(2700); other.say({ t: 'nohost' }); await other.until((p) => host(p) === other.id, 'silent host'); done('a host who goes silent is replaced');
other.say({ t: 'lobby' }); await boss.until((p) => p.room.phase === 'lobby', 'lobby'); const out = [a, g, h2].find((p) => p !== boss && p !== other); other.say({ t: 'kick', id: out.id }); await out.until((p) => p.sorry === 'removed', 'kick'); const again = new Person(code, out === a ? 'a' : out === g ? (g === b ? 'b' : 'c') : h === b ? 'b' : 'c'); await again.until((p) => p.sorry === 'removed', 'kicked again'); done('the leader can take someone out, and they stay out');
const more = Array.from({ length: 6 }, (_, i) => new Person(code, 'm' + i)); await more[0].until(() => more.every((p) => p.room), 'six more'); const ninth = new Person(code, 'n'); await ninth.until((p) => p.sorry === 'full', 'full'); await more[0].until((p) => p.room.people.length === 8, '8'); assert.equal(more[0].room.people.filter((p) => p.side).length, 4); done('eight fit, four a side, the ninth is told the room is full');
other.ws.send('ping'); await other.until((p) => p.pong, 'pong'); for (let i = 0; i < 400; i++) more[5].say({ t: 'zzz' }); await more[5].until((p) => p.closed, 'flood'); done('a flood of messages is cut off');
for (const p of [boss, other, ...more]) if (!p.closed) p.say({ t: 'bye' }); await wait(300); const late = new Person(code, 'z'); await wait(500); console.log(late.sorry === 'none' ? 'ok  the room is gone when everyone leaves' : 'note: the room waits five minutes for people who dropped'); process.exit(0);
