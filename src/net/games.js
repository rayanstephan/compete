// The three ways a match can run. Each has `match` to draw, `team` (which side you are on) and
// step(input), which moves on by one tick and returns what happened.
//   SoloGame   you against the computer, on this device only
//   HostGame   this device runs the real match and tells the others about it
//   GuestGame  another device runs it. We play ahead with our own copy so the controls feel instant,
//              and slide into line each time the host's version arrives
// Penalties and free kicks with friends build on these: shootout-games.js
import { step, saveMatch, loadMatch, setHumans, emptyInput, DT } from '../sim/index.js';
import { Encoder, Decoder } from './codec.js';
import { FRAME, MAX_PEOPLE } from './protocol.js';

const BUTTONS = ['sprint', 'pass', 'through', 'shoot', 'skill'];
const SEND_EVERY = 3;       // ticks between updates from the host: 20 a second
const INPUT_EVERY = 4;      // ticks of controls per message, sent sooner when a button changes
const AHEAD = 45;           // most ticks a guest plays ahead before waiting for the host
const LET_GO = 30, GONE = 180; // ticks without a word before a player's stick is released, then given to the computer

export class SoloGame {
  constructor(match) { this.match = match; this.team = 0; this.online = false; }
  step(input) { step(this.match, [input]); return this.match.events; }
}

// --- controls as three bytes a tick
export const pack = (i) => [Math.round(Math.max(-1, Math.min(1, i.x)) * 100) + 100, Math.round(Math.max(-1, Math.min(1, i.z)) * 100) + 100, BUTTONS.reduce((n, k, b) => n | (i[k] ? 1 << b : 0), 0) | (i.set ?? 0) << 5 | (i.cross ? 128 : 0)];
export const unpack = (a, at = 0) => { const o = emptyInput(); o.x = Math.max(-1, Math.min(1, (a[at] - 100) / 100)); o.z = Math.max(-1, Math.min(1, (a[at + 1] - 100) / 100)); BUTTONS.forEach((k, b) => { o[k] = !!(a[at + 2] & (1 << b)); }); o.set = (a[at + 2] >> 5) & 3; o.cross = !!(a[at + 2] & 128); return o; };
const merge = (a, b) => { const o = { ...b }; for (const k of BUTTONS) o[k] = a[k] || b[k]; o.cross = a.cross || b.cross; return o; };
const id = (n) => 'p' + n;
const EMPTY = Array.from({ length: MAX_PEOPLE }, () => ({ team: -1, name: '', player: -1, charge: -1 }));
// Screens treat the first controller as "you", and there is always room for everyone.
const youFirst = (list, me) => { const a = list.find((c) => c.name === me) ?? EMPTY[0]; return [a, ...list.filter((c) => c !== a), ...EMPTY].slice(0, MAX_PEOPLE); };
const LOCAL = new Set(['pass', 'shot', 'clear', 'skill']); // sounds of your own kicks: made at once, not when the host agrees

export class HostGame {
  constructor(friends, match, acks = {}) {
    this.f = friends; this.real = match; this.online = true; this.enc = new Encoder(); this.told = []; this.q = new Map(); this.acks = { ...acks }; this.key = true;
    const me = id(friends.you); this.match = Object.create(match, { controllers: { get: () => youFirst(match.controllers, me) } });
    this.people();
  }
  get team() { return this.f.me?.side ?? 0; }
  // Someone joined, left, or put their device down.
  people() {
    const on = this.f.room.people.filter((p) => p.on || p.id === this.f.you), was = this.on ?? [];
    for (const p of on) if (!was.includes(p.id) || this.visits[p.id] !== p.visit) { this.key = true; this.q.delete(p.id); }
    this.on = on.map((p) => p.id); this.visits = Object.fromEntries(on.map((p) => [p.id, p.visit])); this.list = on; this.seat();
  }
  seat() { setHumans(this.real, this.list.filter((p) => !this.q.get(p.id)?.gone).map((p) => ({ team: p.side, name: id(p.id) }))); }
  onInput(b) { // [INPUT, who, first number (4 bytes), x z buttons, x z buttons, ...]
    const who = b[1]; if (!this.on.includes(who) || b.length < 6) return;
    let c = this.q.get(who); if (!c) this.q.set(who, (c = { list: [], last: emptyInput(), quiet: 0, low: 99, t: 0, top: this.acks[id(who)] ?? 0 }));
    const first = new DataView(b.buffer, b.byteOffset).getUint32(2);
    for (let at = 6, n = first; at + 2 < b.length; at += 3, n++) if (n > c.top) { c.list.push({ n, i: unpack(b, at) }); c.top = n; }
    if (c.list.length > 90) c.list.splice(0, c.list.length - 90);
    c.quiet = 0; if (c.gone) { c.gone = false; this.seat(); }
  }
  // The next tick of someone's controls. Late ones: assume no change. A pile-up: catch up without losing a press.
  next(who) {
    const c = this.q.get(who); if (!c) return emptyInput();
    if (!c.list.length) { if (++c.quiet > LET_GO) c.last = emptyInput(); if (c.quiet === GONE) { c.gone = true; this.reseat = true; } c.low = 0; return { ...c.last }; }
    c.low = Math.min(c.low, c.list.length - 1); let e = c.list.shift();
    const spare = ++c.t >= 60 ? c.low : 0; if (c.t >= 60) { c.t = 0; c.low = 99; }
    if (c.list.length && !e.i.set && !c.list[0].i.set && (spare > 2 || c.list.length > 14)) { const f = c.list.shift(); e = { n: f.n, i: merge(e.i, f.i) }; }
    this.acks[id(who)] = e.n; c.last = e.i; return e.i;
  }
  step(input) {
    const m = this.real, mine = id(this.f.you);
    if (this.reseat) { this.reseat = false; this.seat(); }
    const ins = m.controllers.map((c) => (c.name === mine ? input : this.next(+c.name.slice(1))));
    step(m, ins);
    for (const e of m.events) this.told.push(e.p >= 0 && m.steered[e.p] ? { ...e, by: m.controllers[m.steered[e.p] - 1].name } : { ...e });
    if (m.tick % SEND_EVERY === 0) this.send();
    return m.events;
  }
  send() {
    if (this.on.length > 1) {
      if (this.key) { this.enc.reset(); this.key = false; }
      const b = this.enc.encode({ a: this.acks, e: this.told, m: saveMatch(this.real) }, 1); b[0] = FRAME.STATE; this.f.send(b);
    }
    this.told = [];
  }
  onFrame(b) { if (b[0] === FRAME.INPUT) this.onInput(b); }
  toGuest() { return new GuestGame(this.f, this.real); }
}

export class GuestGame {
  constructor(friends, match) {
    this.f = friends; this.online = true; this.pred = match; this.name = id(friends.you); this.dec = new Decoder(); this.pending = []; this.sent = 0; this.seq = 0; this.fresh = null; this.told = []; this.synced = false; this.heard = performance.now(); this.held = null; this.due = []; this.buttons = 0;
    const g = this; this.shown = { players: match.players.map((p) => ({ ...p })), ball: { ...match.ball } };
    this.match = Object.create(match, { players: { value: this.shown.players }, ball: { value: this.shown.ball }, controllers: { get: () => youFirst(g.pred.controllers, g.name) } });
    this.off = match.players.map(() => ({ x: 0, z: 0, face: 0 })); this.offBall = { x: 0, y: 0, z: 0 };
  }
  get team() { return this.f.me?.side ?? 0; }
  get waiting() { return !this.synced || performance.now() - this.heard > 900; }
  people() {}
  // A new host starts counting again.
  newHost() { this.dec = new Decoder(); this.synced = false; this.heard = performance.now(); }
  onFrame(b) {
    if (b[0] !== FRAME.STATE) return;
    let s; try { s = this.dec.decode(b.subarray(1)); } catch (e) { console.warn(e); s = null; this.dec = new Decoder(); }
    if (!s) { if (this.synced) { this.synced = false; this.f.again(); } return; }
    this.heard = performance.now(); this.fresh = s; this.told.push(...s.e);
    if (!this.synced) { this.synced = true; this.seq = Math.max(this.seq, s.a[this.name] ?? 0); this.pending = this.pending.filter((p) => p.n > (s.a[this.name] ?? 0)); this.sent = 0; this.f.say({ t: 'synced' }); }
  }
  run(i) { const p = this.pred; step(p, p.controllers.map((c) => (c.name === this.name ? i : undefined))); }
  // Start again from the host's version and replay the controls it has not seen yet.
  align() {
    const s = this.fresh, m = this.pred, cut = m.cut; this.fresh = null; if (!s) return;
    const ack = s.a[this.name] ?? 0; while (this.pending.length && this.pending[0].n <= ack) this.pending.shift();
    loadMatch(s.m, m); for (const p of this.pending) this.run(p.i);
    const jump = m.cut !== cut, S = this.shown;
    m.players.forEach((p, i) => { const o = this.off[i], q = S.players[i]; o.x = q.x - p.x; o.z = q.z - p.z; o.face = Math.atan2(Math.sin(q.face - p.face), Math.cos(q.face - p.face)); if (jump || Math.hypot(o.x, o.z) > 5) o.x = o.z = o.face = 0; });
    const b = m.ball, o = this.offBall; o.x = S.ball.x - b.x; o.y = S.ball.y - b.y; o.z = S.ball.z - b.z; if (jump || Math.hypot(o.x, o.y, o.z) > 9) o.x = o.y = o.z = 0;
  }
  step(input) {
    this.align();
    const ev = this.told.filter((e) => !(LOCAL.has(e.type) && e.by === this.name)); this.told = [];
    if (input.set) { this.due.push(input); input = emptyInput(); } // parts of a free kick or a dive (kickInputs): all of them, in order
    if (this.held) { input = merge(this.held, input); this.held = null; }
    if (!this.synced || this.pending.length >= AHEAD) { this.held = input; this.show(); return ev; }
    if (this.due.length) input = this.due.shift();
    const b = pack(input), i = unpack(b); this.pending.push({ n: ++this.seq, i, b }); this.run(i);
    for (const e of this.pred.events) if (LOCAL.has(e.type) && e.p >= 0 && this.pred.controllers[this.pred.steered[e.p] - 1]?.name === this.name) ev.push({ ...e });
    if (b[2] !== this.buttons || this.seq - Math.max(this.sent, this.pending[0].n - 1) >= INPUT_EVERY) { this.buttons = b[2]; this.sendInput(); }
    this.show(); return ev;
  }
  sendInput() {
    const out = this.pending.filter((p) => p.n > this.sent); if (!out.length) return;
    const b = new Uint8Array(5 + out.length * 3); b[0] = FRAME.INPUT; new DataView(b.buffer).setUint32(1, out[0].n); out.forEach((p, k) => b.set(p.b, 5 + k * 3)); this.f.send(b); this.sent = this.seq;
  }
  show() {
    const m = this.pred, k = Math.exp(-DT * 9), S = this.shown;
    m.players.forEach((p, i) => { const o = this.off[i], q = S.players[i]; o.x *= k; o.z *= k; o.face *= k; Object.assign(q, p); q.x += o.x; q.z += o.z; q.face += o.face; });
    const o = this.offBall; o.x *= k; o.y *= k; o.z *= k; Object.assign(S.ball, m.ball); S.ball.x += o.x; S.ball.y = Math.max(0.1, S.ball.y + o.y); S.ball.z += o.z;
  }
  // The host has gone and the server picked this device: carry on from here.
  toHost(friends = this.f) { this.align(); return new HostGame(friends, loadMatch(saveMatch(this.pred)), this.lastAcks()); }
  lastAcks() { return { ...(this.dec.last?.a ?? {}) }; }
}
