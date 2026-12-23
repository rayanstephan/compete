// Online play: a room per match, found by a short code. The server introduces the devices and passes
// moves between them. It does not play the match (the host's device does, see src/net/), keeps no
// accounts, and stores only the open room. It never sends one person's internet address to another.
import { DurableObject } from 'cloudflare:workers';
import { CODE_CHARS, CODE_LENGTH, cleanCode, FRAME, MAX_INPUT, MAX_PEOPLE, MAX_SIDE, MAX_STATE, MAX_TEXT, NICKS, plainOnly, VERSION } from '../src/net/protocol.js';

const GONE_FOR = 5 * 60_000;  // a dropped person's place is kept this long
const HOST_QUIET = 2500;      // ms without a word from the host before someone else may take over

const newCode = () => {
  const out = []; // even odds: skip bytes past the last whole multiple of the alphabet
  while (out.length < CODE_LENGTH) for (const b of crypto.getRandomValues(new Uint8Array(12))) if (b < 240 && out.length < CODE_LENGTH) out.push(CODE_CHARS[b % CODE_CHARS.length]);
  return out.join('');
};

export default {
  async fetch(req, env) {
    const url = new URL(req.url), origin = req.headers.get('Origin') ?? '';
    const ok = (env.ORIGINS ?? '').split(' ').includes(origin) || (env.LOCAL === 'yes' && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin));
    const cors = ok ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST', Vary: 'Origin' } : {};
    if (url.pathname === '/') return new Response('ComPete online play is running.', { headers: { 'Content-Type': 'text/plain' } });
    if (!ok) return new Response('Open the game to play.', { status: 403 });
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (url.pathname === '/rooms' && req.method === 'POST') {
      for (let i = 0; i < 5; i++) {
        const code = newCode();
        if (await env.ROOMS.get(env.ROOMS.idFromName(code), { locationHint: 'oc' }).open(code)) return Response.json({ code }, { headers: cors });
      }
      return new Response('Try again', { status: 503, headers: cors });
    }
    const code = url.pathname.match(/^\/rooms\/([^/]+)$/)?.[1];
    if (code && cleanCode(code) === code && code.length === CODE_LENGTH && req.headers.get('Upgrade') === 'websocket') return env.ROOMS.get(env.ROOMS.idFromName(code), { locationHint: 'oc' }).fetch(req);
    return new Response('Not found', { status: 404, headers: cors });
  },
};

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.live = new Map(); this.budget = new WeakMap(); this.hostAt = 0; this.room = null;
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong')); // answered without waking the room
    ctx.blockConcurrencyWhile(async () => {
      this.room = (await ctx.storage.get('room')) ?? null;
      for (const ws of ctx.getWebSockets()) { const id = ws.deserializeAttachment()?.id; if (id) this.live.set(id, ws); }
      if (this.room) for (const p of this.room.people) if (!this.live.has(p.id) && p.here) { p.here = false; p.left = Date.now(); }
    });
  }

  async open(code) {
    if (this.room) return false;
    this.room = { code, phase: 'lobby', epoch: 1, host: 0, next: 1, settings: null, go: null, people: [], out: [] };
    await this.save(); await this.ctx.storage.setAlarm(Date.now() + GONE_FOR); return true;
  }
  save() { return this.ctx.storage.put('room', this.room); }

  async fetch() {
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    if (!this.room) this.refuse(server, 'none');
    return new Response(null, { status: 101, webSocket: client });
  }
  refuse(ws, why) { try { ws.send(JSON.stringify({ t: 'sorry', why })); ws.close(4000, why); } catch { /* already gone */ } }

  // --- who is here
  present(p) { return p.here && !p.away; }
  person(ws) { const id = ws.deserializeAttachment()?.id; return this.live.get(id) === ws ? this.room?.people.find((p) => p.id === id) : null; }
  tell() {
    const { code, phase, epoch, host, settings, go, people } = this.room;
    const room = { code, phase, epoch, host, settings, go, people: people.map((p) => ({ id: p.id, nick: p.nick, side: p.side, me: p.me, on: this.present(p), visit: p.visit })) };
    for (const [id, ws] of this.live) try { ws.send(JSON.stringify({ t: 'room', you: id, room })); } catch { /* its close event follows */ }
    return this.save();
  }
  // Hand the match to someone who already has it on their device.
  pass(to = null) {
    const r = this.room, can = r.people.filter((p) => p.id !== r.host && this.present(p));
    const p = to ?? can.find((q) => q.synced) ?? (r.people.some((q) => q.id === r.host) ? null : can[0] ?? r.people[0]);
    if (p) { r.host = p.id; r.epoch++; this.hostAt = Date.now(); }
  }
  drop(p) { const r = this.room; r.people = r.people.filter((q) => q !== p); if (r.host === p.id) this.pass(); }
  freeNick(n, me = 0) { const used = new Set(this.room.people.filter((p) => p.id !== me).map((p) => p.nick)); if (Number.isInteger(n) && n >= 0 && n < NICKS.length && !used.has(n)) return n; const free = NICKS.map((_, i) => i).filter((i) => i && !used.has(i)); return free[Math.floor(Math.random() * free.length)]; }
  count(side) { return this.room.people.filter((p) => p.side === side).length; }

  async webSocketMessage(ws, msg) {
    if (!this.room) return this.refuse(ws, 'none');
    // Enough for 60 messages a second. Anything far past that is not this game.
    const now = Date.now(), b = this.budget.get(ws) ?? { n: 240, at: now };
    b.n = Math.min(240, b.n + (now - b.at) * 0.08) - 1; b.at = now; this.budget.set(ws, b);
    if (b.n < 0) return ws.close(4008, 'busy');
    const r = this.room, p = this.person(ws);

    if (typeof msg !== 'string') { // the match itself, passed on unread
      if (!p || r.phase !== 'match' || !msg.byteLength) return;
      const kind = new Uint8Array(msg, 0, 1)[0];
      if (p.id === r.host) {
        if (kind !== FRAME.STATE || msg.byteLength > MAX_STATE) return;
        this.hostAt = now;
        for (const q of r.people) if (q !== p && this.present(q)) try { this.live.get(q.id)?.send(msg); } catch { /* its close event follows */ }
      } else if (kind === FRAME.INPUT && msg.byteLength <= MAX_INPUT) {
        const out = new Uint8Array(msg.byteLength + 1); out[0] = FRAME.INPUT; out[1] = p.id; out.set(new Uint8Array(msg, 1), 2);
        try { this.live.get(r.host)?.send(out); } catch { /* its close event follows */ }
      }
      return;
    }
    if (msg === 'ping') return;
    let m; try { m = msg.length <= MAX_TEXT ? JSON.parse(msg) : null; } catch { m = null; }
    if (!m || typeof m !== 'object') return ws.close(4002, 'bad message');
    if (m.t === 'hello') return this.hello(ws, m);
    if (!p) return;
    const host = p.id === r.host;
    switch (m.t) {
      case 'nick': p.nick = this.freeNick(m.nick, p.id) ?? p.nick; break;
      case 'side': if (r.phase !== 'lobby' || (m.side !== 0 && m.side !== 1) || p.side === m.side || this.count(m.side) >= MAX_SIDE) return; p.side = m.side; break;
      case 'me': if (!plainOnly(m.me)) return; p.me = m.me; break;
      case 'settings': if (!host || r.phase !== 'lobby' || !plainOnly(m.settings)) return; r.settings = m.settings; break;
      case 'start': if (!host || r.phase !== 'lobby' || !plainOnly(m.go)) return; r.phase = 'match'; r.go = m.go; r.epoch++; this.hostAt = now; for (const q of r.people) q.synced = q === p; break;
      case 'lobby': if (!host || r.phase !== 'match') return; r.phase = 'lobby'; r.go = null; break;
      case 'synced': p.synced = true; return;
      case 'away': if (p.away) return; p.away = true; p.synced = false; if (host && r.phase === 'match') this.pass(); break;
      case 'back': if (!p.away) return; p.away = false; p.visit++; break;
      case 'nohost': { // "I have stopped hearing from the host"
        const h = r.people.find((q) => q.id === r.host), gone = !h || !this.present(h) || (r.phase === 'match' && now - this.hostAt > HOST_QUIET);
        if (host || !gone) return; if (h && this.present(h)) { h.away = true; h.synced = false; } this.pass(p); break;
      }
      case 'kick': { const q = r.people.find((x) => x.id === m.id); if (!host || !q || q === p) return; r.out.push(q.key); const s = this.live.get(q.id); this.live.delete(q.id); this.drop(q); if (s) this.refuse(s, 'removed'); break; }
      case 'bye': this.live.delete(p.id); this.drop(p); ws.close(1000, 'bye'); break;
      default: return;
    }
    if (!r.people.length) return this.close();
    return this.tell();
  }

  async hello(ws, m) {
    const r = this.room;
    if (this.person(ws)) return;
    if (m.v !== VERSION) return this.refuse(ws, 'old');
    if (typeof m.key !== 'string' || !/^[\w-]{16,64}$/.test(m.key) || !plainOnly(m.me ?? null)) return this.refuse(ws, 'bad');
    if (r.out.includes(m.key)) return this.refuse(ws, 'removed');
    let p = r.people.find((q) => q.key === m.key);
    if (p) { const old = this.live.get(p.id); this.live.delete(p.id); if (old && old !== ws) try { old.close(4001, 'moved'); } catch { /* gone */ } }
    else {
      if (r.people.length >= MAX_PEOPLE) { const idle = r.people.find((q) => !q.here); if (!idle) return this.refuse(ws, 'full'); this.drop(idle); }
      p = { id: r.next = (r.next % 250) + 1, key: m.key, nick: this.freeNick(m.nick), side: this.count(1) < this.count(0) ? 1 : 0 };
      r.people.push(p); if (!r.host) r.host = p.id;
    }
    Object.assign(p, { here: true, away: !!m.away, synced: false, me: m.me ?? null, visit: (p.visit ?? 0) + 1 });
    ws.serializeAttachment({ id: p.id }); this.live.set(p.id, ws);
    if (p.id === r.host) this.hostAt = Date.now();
    return this.tell();
  }

  async webSocketClose(ws) {
    const p = this.person(ws); try { ws.close(); } catch { /* already closed */ }
    if (!p) return;
    this.live.delete(p.id); p.here = false; p.synced = false; p.left = Date.now();
    if (p.id === this.room.host && this.room.phase === 'match') this.pass();
    await this.ctx.storage.setAlarm(Date.now() + GONE_FOR); return this.tell();
  }
  webSocketError(ws) { return this.webSocketClose(ws); }

  // Give up places nobody came back to, then the room itself.
  async alarm() {
    if (!this.room) return;
    const old = this.room.people.filter((p) => !p.here && Date.now() - (p.left ?? 0) >= GONE_FOR - 1000);
    old.forEach((p) => this.drop(p));
    if (!this.room.people.length) return this.close();
    if (this.room.people.some((p) => !p.here)) await this.ctx.storage.setAlarm(Date.now() + GONE_FOR);
    if (old.length) await this.tell();
  }
  async close() { this.room = null; await this.ctx.storage.deleteAlarm(); await this.ctx.storage.deleteAll(); }
}
