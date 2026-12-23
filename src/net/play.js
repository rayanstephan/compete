// Joins the room to the game: adds "play with friends" to the App in main.js.
import { FORMATS } from '../sim/index.js';
import { findTeam } from '../data/teams.js';
import { cleanCode, CODE_LENGTH, NICKS } from './protocol.js';
import { server } from './config.js';
import { Friends, SORRY } from './friends.js';
import { GuestGame, HostGame } from './games.js';
import { buildMatch, cleanSettings, makeGo, packStar } from './setup.js';

const link = (code) => { const u = new URL(location.href); if (code) u.searchParams.set('join', code); else u.searchParams.delete('join'); return u.href; };
const remember = (code) => { try { history.replaceState(null, '', link(code)); } catch { /* fine without */ } };

const extra = {
  canPlayOnline() { return !!server(); },
  formats() { return [5, 7, 11, 4].filter((n) => FORMATS[n]).map((n) => [n, n === 4 ? 'Arcade' : String(n)]); },
  // A shared link opens the room straight away. Reloading the page comes back to it too.
  followLink() { const c = cleanCode(new URLSearchParams(location.search).get('join')); if (c.length === CODE_LENGTH && server()) this.joinRoom(c); },

  line2room() { return (this.friends = new Friends({ room: (r) => this.onRoom(r), frame: (b) => this.onFrame(b), end: (why) => this.roomEnded(why), link: (up) => { if (up && this.game instanceof GuestGame) this.game.newHost(); if (this.screen === 'room' && this.mode === 'menu') this.go('room'); } })); },
  makeRoom() { this.go('joining'); this.line2room().make(packStar(this.star, this.opts.star), 0); },
  joinRoom(code) { this.go('joining'); this.line2room().join(code, packStar(this.star, this.opts.star), Math.floor(Math.random() * (NICKS.length - 1)) + 1); },
  leaveRoom() { this.friends?.leave(); this.friends = null; this.playing = null; this.early = []; remember(null); if (this.mode !== 'menu') this.leave(); this.go('online'); },
  roomEnded(why) { this.friends = null; this.playing = null; this.early = []; remember(null); if (this.mode !== 'menu') this.leave(); this.go('online', SORRY[why]); },
  toRoom() { this.leave(); this.screen = 'room'; if (this.friends?.room) this.onRoom(this.friends.room); else this.go('online'); },

  // --- the lobby
  roomSettings() { const o = this.opts; return cleanSettings(this.friends?.room?.settings ?? { format: this.format, half: o.half, difficulty: o.difficulty, clubs: [this.teams[0].id, this.teams[1].id] }); },
  setRoom({ club, ...o }) { const s = { ...this.roomSettings(), ...o }; if (club) s.clubs = s.clubs.map((c, i) => (i === club[0] ? club[1] : c)); this.friends.room.settings = s; this.friends.say({ t: 'settings', settings: s }); },
  setNick(n) { document.activeElement?.blur(); this.friends.say({ t: 'nick', nick: n }); },
  tellStar() { this.friends.say({ t: 'me', me: packStar(this.star, this.opts.star) }); },
  async shareRoom(button) {
    const url = link(this.friends.room.code), text = `Play ComPete with me. The room code is ${this.friends.room.code}.`;
    try { if (navigator.share) return await navigator.share({ title: 'ComPete', text, url }); await navigator.clipboard.writeText(url); button.textContent = 'Link copied'; } catch (e) { if (e.name !== 'AbortError') button.textContent = 'Read out the code'; }
  },
  startRoom() { const f = this.friends, s = this.roomSettings(); f.say({ t: 'start', go: makeGo(s, f.room.people.filter((p) => p.on)) }); },

  // --- news from the server
  async onRoom(r) {
    const f = this.friends; remember(r.code);
    if (f.host && !r.settings) this.setRoom({});
    if (r.phase === 'match') { if (this.playing !== r.go.seed) await this.startOnline(r.go); else this.roles(); return; }
    this.playing = null;
    if (this.mode === 'match' && this.game.online) return this.endMatch();
    if (this.mode !== 'menu') return;
    const ids = this.roomSettings().clubs; this.roomClubs = await Promise.all(ids.map((id) => findTeam(id).catch(() => null)));
    if (this.friends !== f || this.mode !== 'menu' || !['room', 'joining', 'online', 'home'].includes(this.screen)) return;
    const a = document.activeElement; // do not close a list someone is choosing from
    if (this.screen === 'room' && a?.tagName === 'SELECT') a.addEventListener('blur', () => { if (this.screen === 'room' && this.mode === 'menu') this.go('room'); }, { once: true }); else this.go('room');
  },
  async startOnline(go) {
    const f = this.friends; this.playing = go.seed; this.early = []; this.building = true; let b;
    try { b = await buildMatch(go); } catch (e) { console.error(e); this.building = false; f.leave(); return this.roomEnded('net'); }
    this.building = false; if (this.friends !== f || this.playing !== go.seed) return;
    this.begin({ ...b, game: f.host ? new HostGame(f, b.match) : new GuestGame(f, b.match) }); this.epoch = f.room.epoch;
    for (const x of this.early) this.game.onFrame(x); this.early = [];
  },
  onFrame(b) { if (this.building) { if (this.early.length < 400) this.early.push(b); } else if (this.mode === 'match' && this.game.online) this.game.onFrame(b); },

  // Who runs the match can change while it is on.
  roles() {
    const f = this.friends, g = this.game; if (this.building || this.mode !== 'match' || !g?.online) return;
    if (g instanceof GuestGame && f.host) this.game = g.toHost();
    else if (g instanceof HostGame && !f.host) this.game = new GuestGame(f, g.real);
    else if (g instanceof GuestGame && this.epoch !== f.room.epoch) g.newHost();
    this.epoch = f.room.epoch; this.match = this.view.m = this.game.match; this.game.people();
  },
  watchHost() {
    const g = this.game, f = this.friends, now = performance.now(); if (!(g instanceof GuestGame) || !f?.up) return;
    if (now - g.heard > (g.synced ? 3000 : 9000) && now - (this.asked ?? 0) > 2000) { this.asked = now; f.say({ t: 'nohost' }); }
  },
  matchOver() { if (this.game instanceof HostGame) this.friends?.say({ t: 'lobby' }); },
};
export const withFriends = (proto) => Object.assign(proto, extra);
