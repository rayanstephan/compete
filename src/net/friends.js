// The line to the room: joining, staying connected, and saying what changed.
import { VERSION, cleanCode, CODE_LENGTH } from './protocol.js';
import { server } from './config.js';

const store = { get: (k) => { try { return sessionStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { sessionStorage.setItem(k, v); } catch { /* fine: a reload then joins as someone new */ } } };
// A random secret that gives this tab its place back after a dropped connection. Not a person's id.
const secret = () => { let k = store.get('compete.key'); if (!k) { k = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join(''); store.set('compete.key', k); } return k; };

export const SORRY = {
  none: 'No room has that code. Check it with whoever made the room.', full: 'That room is full. Eight people can play together.',
  old: 'This game has been updated. Reload the page, then join again.', removed: 'You were taken out of that room.', bad: 'That did not work. Reload the page and try again.',
  net: 'Could not reach the online server. Check the internet connection and try again.', lost: 'The connection to the room was lost.',
};

export class Friends {
  // on: { room(room, before), frame(bytes), end(why), link(isUp) }
  constructor(on) { this.on = on; this.room = null; this.you = 0; this.up = false; }
  get me() { return this.room?.people.find((p) => p.id === this.you); }
  get host() { return !!this.room && this.room.host === this.you; }

  async make(me, nick) {
    let r; try { r = await fetch(server() + '/rooms', { method: 'POST' }); if (!r.ok) throw new Error(r.status); r = await r.json(); } catch { return this.on.end('net'); }
    this.join(r.code, me, nick);
  }
  join(code, me, nick) { this.leave(); this.code = cleanCode(code); if (this.code.length !== CODE_LENGTH) return this.on.end('none'); this.hi = { me, nick }; this.tries = 0; this.dropped = 0; this.open(); }

  open() {
    clearTimeout(this.retry); const ws = (this.ws = new WebSocket(server().replace(/^http/, 'ws') + '/rooms/' + this.code)); ws.binaryType = 'arraybuffer';
    const late = setTimeout(() => this.lose(ws), 9000);
    ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', v: VERSION, key: secret(), away: document.hidden, ...this.hi }));
    ws.onmessage = (e) => {
      if (ws !== this.ws) return; this.heard = performance.now();
      if (typeof e.data !== 'string') return this.on.frame(new Uint8Array(e.data));
      if (e.data === 'pong') return;
      const m = JSON.parse(e.data);
      if (m.t === 'sorry') { this.leave(); return this.on.end(m.why in SORRY ? m.why : 'bad'); }
      if (m.t !== 'room') return;
      clearTimeout(late); const before = this.room; this.room = m.room; this.you = m.you; this.tries = 0; this.dropped = 0;
      if (!this.up) { this.up = true; this.on.link(true); }
      if (this.me && !this.me.on && !document.hidden) this.say({ t: 'back' });
      this.on.room(m.room, before);
    };
    ws.onclose = (e) => { clearTimeout(late); if (e.code === 4001 && ws === this.ws) { this.leave(); return this.on.end('lost'); } this.lose(ws); };
    clearInterval(this.beat); this.beat = setInterval(() => this.check(), 1000); this.heard = performance.now();
  }
  // Quiet for a while: ask "still there?", and start again if there is no answer.
  check() {
    if (!this.up || document.hidden) return; const quiet = performance.now() - this.heard, w = this.room?.phase === 'match' ? 2500 : 20000;
    if (quiet > w + 4000) return this.lose(this.ws);
    if (quiet > w && performance.now() - (this.asked ?? 0) > w) { this.asked = performance.now(); try { this.ws.send('ping'); } catch { /* lose() follows */ } }
  }
  lose(ws) {
    if (ws !== this.ws || !ws) return; this.ws = null; ws.onclose = null; try { ws.close(); } catch { /* gone */ }
    if (this.up) { this.up = false; this.on.link(false); }
    this.dropped ||= performance.now();
    if (!this.room && ++this.tries > 2) { this.leave(); return this.on.end('net'); }
    if (performance.now() - this.dropped > 180000) { this.leave(); return this.on.end('lost'); }
    this.retry = setTimeout(() => this.open(), Math.min(5000, 400 * 1.7 ** (this.room ? this.tries++ : this.tries)));
  }
  again() { this.lose(this.ws); }

  say(m) { if (m.t === 'me') this.hi.me = m.me; if (m.t === 'nick') this.hi.nick = m.nick; if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m)); }
  send(b) { if (this.ws?.readyState === 1 && this.ws.bufferedAmount < 400000) this.ws.send(b); else if (this.ws?.readyState === 1) this.again(); }
  hidden(yes) { if (!this.ws && !this.room) return; if (yes) this.say({ t: 'away' }); else if (this.ws?.readyState === 1) { this.say({ t: 'back' }); this.heard = performance.now() - 2600; this.asked = 0; this.check(); } else if (this.room) { clearTimeout(this.retry); if (!this.ws) this.open(); } }
  leave() { this.say({ t: 'bye' }); const ws = this.ws; this.ws = null; this.room = null; this.you = 0; this.up = false; clearTimeout(this.retry); clearInterval(this.beat); if (ws) { ws.onclose = ws.onmessage = null; if (ws.readyState !== 0) ws.close(1000); else ws.onopen = () => ws.close(1000); } }
}
