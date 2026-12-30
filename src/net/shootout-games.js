// A shootout with friends. As in games.js the host's device runs the real one and tells the others about it.
// What a guest sees depends on their part in the kick, so that distance never costs anyone a goal or a save:
//   in goal    we play ahead, so a dive reaches the host at the very moment of the kick it was made for
//   otherwise  we follow the host closely, so the goalkeeper's dive is seen as soon as it is known
import { POWER_NAMES, SPINS, emptyInput, seatShootout, stepShootout } from '../sim/index.js';
import { FRAME } from './protocol.js';
import { GuestGame, HostGame } from './games.js';

const QUIET = 30;          // ticks without a word before we wait for someone
const WAIT = 15 * 60;      // ticks before the computer takes their place
const SOON = 180;          // ticks to wait for others in the same room before their first word: long enough to load
const AHEAD = 45, INPUT_EVERY = 4, SLACK = 3;
const id = (n) => 'p' + n;

// --- controls: one byte a tick when nothing is asked, else a kick (1) or a dive (2) with its numbers in thousandths, calling a kick off (3) or growing eight arms (4)
const SPIN_IDS = SPINS.map((s) => s.id);
const WILD_IDS = Object.keys(POWER_NAMES); // in the top bits of the spin
const near = (v, m) => Math.max(-m, Math.min(m, Number.isFinite(v) ? v : 0));
export function packAsk(i) {
  const a = i.kick ?? i.dive; if (!a) return [i.cancel ? 3 : i.arms ? 4 : 0];
  const b = new DataView(new ArrayBuffer(i.kick ? 10 : 5)); b.setUint8(0, i.kick ? 1 : 2); b.setInt16(1, near(a.z, 8) * 1000); b.setInt16(3, near(a.y, 8) * 1000);
  if (i.kick) { b.setInt16(5, near(a.power, 1) * 1000); b.setInt16(7, near(a.curl, 1) * 1000); b.setUint8(9, Math.max(0, SPIN_IDS.indexOf(a.spin)) | (WILD_IDS.indexOf(a.wild) + 1) << 5); }
  return [...new Uint8Array(b.buffer)];
}
export function unpackAsks(b, at) { // every tick in a message; what does not make sense ends it
  const out = [], v = new DataView(b.buffer, b.byteOffset, b.byteLength), n = (k) => v.getInt16(k) / 1000;
  while (at < b.length) {
    const t = b[at], size = [1, 10, 5, 1, 1][t]; if (!size || at + size > b.length) break;
    out.push(t === 0 ? {} : t === 3 ? { set: 1, cancel: true } : t === 4 ? { set: 1, arms: true } : t === 1 ? { set: 1, kick: { z: n(at + 1), y: n(at + 3), power: n(at + 5), curl: n(at + 7), spin: SPIN_IDS[b[at + 9] & 31] ?? 'straight', ...(b[at + 9] >> 5 ? { wild: WILD_IDS[(b[at + 9] >> 5) - 1] ?? null } : {}) } } : { set: 1, dive: { z: n(at + 1), y: n(at + 3) } }); at += size;
  }
  return out;
}

// What the screens need beside the shootout itself: everyone with a part in this kick, you first, for the name tags.
const seen = (s, me) => [{ name: me, player: -1 }, ...[0, 1].map((t) => ({ name: s.by[t], team: t, player: t === s.turn ? s.kicker : s.keeper })).filter((c) => c.name && c.name !== me)];
const sorted = (people) => [0, 1].map((t) => people.filter((p) => p.side === t).map((p) => id(p.id)));
const asks = (s, of) => s.humans.map((t) => of(s.by[t]) ?? {});

export class HostShootout extends HostGame {
  constructor(friends, match, acks) { super(friends, match, acks); this.match = Object.create(match, { tagged: { get: () => seen(match, id(friends.you)) } }); }
  // Someone who drops out keeps their place for a while: the next kick waits for them.
  seat() {
    const r = this.f.room.people, lost = (this.lost ??= new Map());
    for (const p of r) if (!lost.has(p.id)) lost.set(p.id, QUIET + 1);
    seatShootout(this.real, sorted(r.filter((p) => p.id === this.f.you || (lost.get(p.id) < WAIT))));
  }
  onInput(b) {
    const who = b[1]; if (!this.on.includes(who) || b.length < 7) return;
    let c = this.q.get(who); if (!c) this.q.set(who, (c = { list: [], last: emptyInput(), quiet: 0, low: 99, t: 0, top: this.acks[id(who)] ?? 0 }));
    let n = new DataView(b.buffer, b.byteOffset).getUint32(2);
    for (const i of unpackAsks(b, 6)) { if (n > c.top) { c.list.push({ n, i }); c.top = n; } n++; }
    if (c.list.length > 90) c.list.splice(0, c.list.length - 90);
    c.quiet = 0; const was = this.lost.get(who); this.lost.set(who, 0); if (!(was < WAIT)) this.seat();
  }
  step(input) {
    const s = this.real, ins = { [id(this.f.you)]: input }, away = [];
    for (const p of this.f.room.people) {
      if (p.id === this.f.you) continue;
      const c = this.q.get(p.id), i = this.next(p.id); if (c && i.set) c.last = emptyInput(); // a kick or a dive counts once
      ins[id(p.id)] = i; if (c && this.on.includes(p.id) && c.quiet <= QUIET) continue;
      const n = Math.max(QUIET, this.lost.get(p.id) ?? QUIET) + 1; this.lost.set(p.id, n); if (n === WAIT) this.seat(); if (n < WAIT) away.push(id(p.id));
    }
    // Before a kick, wait for whoever has a part in it, and before the first one for everybody.
    const first = !s.kicks[0].length && s.phase === 'set' && s.tick < SOON;
    s.hold = s.phase === 'set' ? away.find((n) => s.by.includes(n)) ?? (first ? away[0] : null) ?? null : null;
    stepShootout(s, asks(s, (n) => ins[n])); for (const e of s.events) this.told.push({ ...e });
    if (s.tick % 3 === 0) this.send();
    return s.events;
  }
  toGuest() { return new GuestShootout(this.f, this.real); }
}

export class GuestShootout extends GuestGame {
  constructor(friends, match) {
    super(friends, match); const g = this; this.asks = []; this.kicked = this.undone = -1; this.struck = -1; this.low = 99; this.beat = 0;
    this.match = Object.create(match, { players: { value: this.shown.players }, ball: { value: this.shown.ball }, tagged: { get: () => seen(g.pred, g.name) } });
  }
  newHost() { super.newHost(); this.kicked = this.undone = -1; this.last = null; }
  run(i) { stepShootout(this.pred, asks(this.pred, (n) => (n === this.name ? i : null))); }
  get keeping() { const s = this.last; return !!s && s.by[1 - s.turn] === this.name; }
  align() {
    const got = this.fresh, m = this.pred; this.fresh = null; if (!got) return;
    const ack = got.a[this.name] ?? 0, cut = m.cut, was = m.tick; while (this.pending.length && this.pending[0].n <= ack) this.pending.shift();
    this.last = got.m; if (got.m.hold) this.kicked = -1; const s = structuredClone(got.m); for (const k of Object.keys(m)) if (!(k in s)) delete m[k]; Object.assign(m, s, { events: [], pred: [] });
    if (this.undone === m.cut && m.phase === 'run') this.run({ cancel: true }); // called off here, and the host will agree in a moment
    if (this.keeping) for (const p of this.pending) this.run(p.i);
    else {
      let lead = Math.max(0, Math.min(AHEAD, was - m.tick)); if (m.phase === 'set') lead = Math.min(lead, SLACK); // nothing moves then, so nobody sees the clock put right
      this.low = Math.min(this.low, lead); if (++this.beat >= 20) { if (this.low > SLACK) lead--; this.beat = 0; this.low = 99; } // drifting ahead of the host: ease back
      for (let k = 0; k < lead; k++) this.run({});
    }
    const jump = m.cut !== cut, S = this.shown, B = m.ball, o = this.offBall;
    m.players.forEach((p, i) => { const d = this.off[i], q = S.players[i]; d.x = q.x - p.x; d.z = q.z - p.z; d.face = Math.atan2(Math.sin(q.face - p.face), Math.cos(q.face - p.face)); if (jump || Math.hypot(d.x, d.z) > 3) d.x = d.z = d.face = 0; });
    o.x = S.ball.x - B.x; o.y = S.ball.y - B.y; o.z = S.ball.z - B.z; if (jump || Math.hypot(o.x, o.y, o.z) > 5) o.x = o.y = o.z = 0;
  }
  step(input) {
    this.align(); const m = this.pred, ev = [], strike = (e) => { if (e.type === 'shot') { if (this.struck === m.cut) return; this.struck = m.cut; } ev.push({ ...e }); };
    if (input.kick || input.dive || input.cancel || input.arms) { if (input.kick) this.kicked = m.cut; if (input.cancel) { this.undone = m.cut; this.run(input); } this.asks.push(input); }
    if (this.synced && this.pending.length < AHEAD) {
      const b = packAsk(this.asks.shift() ?? {}), i = unpackAsks(Uint8Array.from(b), 0)[0]; this.pending.push({ n: ++this.seq, i, b });
      this.run(this.keeping ? i : {}); for (const e of m.events) if (e.type === 'shot') strike(e); // the thump of the kick comes with the picture, the rest when the host says so
      if (i.set || this.seq - Math.max(this.sent, this.pending[0].n - 1) >= INPUT_EVERY) this.sendInput();
    }
    this.told.forEach(strike); this.told = []; this.show(); return ev;
  }
  sendInput() {
    const out = this.pending.filter((p) => p.n > this.sent); if (!out.length) return; const body = out.flatMap((p) => p.b), b = new Uint8Array(5 + body.length);
    b[0] = FRAME.INPUT; new DataView(b.buffer).setUint32(1, out[0].n); b.set(body, 5); this.f.send(b); this.sent = this.seq;
  }
  toHost(friends = this.f) { this.align(); const { events, pred, ...s } = this.pred; return new HostShootout(friends, Object.assign(structuredClone(s), { events: [], pred: [] }), this.lastAcks()); }
}
