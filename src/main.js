// Starts everything and runs the clock. The parts stay separate:
//   sim/ rules and physics   render/ drawing   ui/ screens   input/ controls   audio/ sound and commentary   data/ teams
import * as T from '../vendor/three.js';
import { canCross, createMatch, subsLeft, DT, powerOf } from './sim/index.js';
import { findTeam, pickKits, pickLineup } from './data/teams.js';
import { loadStar, saveStar, starPlayer } from './data/peter.js';
import { MatchView } from './render/view.js';
import { Tape } from './render/tape.js';
import { Showroom } from './render/showroom.js';
import { Input, stopZoom, turned } from './input/input.js';
import { Sound } from './audio/sound.js';
import { withKicks } from './match-kicks.js';
import { Commentary } from './audio/commentary.js';
import { Hud } from './ui/hud.js';
import * as menus from './ui/menus.js';
import * as pick from './ui/pick.js';
import { Portraits } from './ui/portraits.js';
import { Music } from './audio/music.js';
import * as onlineScreens from './ui/online.js';
import * as cameraScreen from './ui/freecam.js';
import * as replayScreen from './ui/replay.js';
import { Tags } from './ui/tags.js';
import { SoloGame } from './net/games.js';
import { withFriends } from './net/play.js';
import * as shootoutScreens from './ui/shootout.js';
import { withShootout } from './shootout.js';
import { withPractice } from './practice.js';

const $ = (id) => document.getElementById(id);
const screens = { ...menus, ...pick, ...onlineScreens, camera: cameraScreen.camera, ...replayScreen, ...shootoutScreens };
const COVERS = new Set(['setup', 'teams', 'lineup', 'shootout']); // these hide the 3D view, so it is not drawn behind them
const SAVE = 'compete.match.v1';
const DEFAULTS = { mode: 'real', difficulty: 'easy', format: 5, half: 120, star: true, mine: 'al-nassr', theirs: 'real-madrid', voice: 'british', camera: 'side', ridiculous: false }; // camera: 'side' is from the stand, 'field' looks down the pitch

class App {
  constructor() {
    stopZoom();
    try { this.opts = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(SAVE)) }; } catch { this.opts = { ...DEFAULTS }; }
    this.star = loadStar(); this.sound = new Sound(); this.music = new Music();
    const r = (this.r = new T.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' }));
    r.outputColorSpace = T.SRGBColorSpace; r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.05; r.shadowMap.enabled = true; r.shadowMap.type = T.PCFShadowMap;
    const small = Math.min(screen.width, screen.height) < 500;
    this.quality = small ? 'low' : 'high'; this.maxRatio = Math.min(devicePixelRatio || 1, small ? 2 : 1.75); this.ratio = Math.min(this.maxRatio, 1.5);
    this.room = new Showroom(r); this.portraits = new Portraits(r, this.room); this.input = new Input($('touch')); this.input.onPause = () => this.pause();
    this.hud = new Hud($('hud'), () => this.pause(), () => this.changeView()); this.talk = new Commentary((c) => this.hud.caption(c), this.sound, this.opts.voice);
    this.mode = 'menu'; this.acc = 0; this.slow = 0; this.frames = 0; this.time = 0;
    addEventListener('resize', () => this.resize()); addEventListener('orientationchange', () => setTimeout(() => this.resize(), 250));
    for (const t of ['pointerup', 'keydown', 'touchend']) addEventListener(t, () => { this.sound.unlock(); this.music.unlock(); }, { capture: true, passive: true });
    addEventListener('keydown', () => { this.keys = true; }, true); addEventListener('pointerdown', () => { this.keys = false; }, true); // move focus for keyboard players only
    document.addEventListener('visibilitychange', () => { if (this.friends) this.friends.hidden(document.hidden); else if (document.hidden) this.pause(); });
    this.tags = new Tags($('hud'));
  }

  async init() {
    this.teams = await Promise.all([findTeam(this.opts.mine), findTeam(this.opts.theirs)]);
    if (!this.teams[0]) this.teams[0] = await findTeam(DEFAULTS.mine); if (!this.teams[1]) this.teams[1] = await findTeam(DEFAULTS.theirs);
    this.dress(); this.resize(); await this.go('home'); this.followLink(); this.talk.voice.load(this.teams.map((t) => t.id)); // early, so that the commentator is ready at kick-off
    $('loading').remove(); this.prev = performance.now(); if (!new URLSearchParams(location.search).has('still')) requestAnimationFrame((t) => this.frame(t)); document.title = 'ComPete';
  }

  // --- choices
  get format() { return this.opts.mode === 'arcade' ? 4 : this.opts.format; } // arcade is always three a side plus keepers
  set(o) { Object.assign(this.opts, o); if ('format' in o || 'mode' in o || 'mine' in o || 'star' in o) this.line = null; try { localStorage.setItem(SAVE, JSON.stringify(this.opts)); } catch { /* fine */ } }
  setTeam(side, t) { this.teams[side] = t; this.set(side ? { theirs: t.id } : { mine: t.id }); if (!side) this.dress(); }
  starInfo() { return (this._star ??= starPlayer(this.star)); }
  setStar(o, look) { this.star = { ...this.star, ...o, look: { ...this.star.look, ...look } }; this._star = null; if (this.line) this.line = this.line.map((p) => (p.star ? this.starInfo() : p)); saveStar(this.star); clearTimeout(this.dt); this.dt = setTimeout(() => this.dress(), 60); }
  dress() { this.room.show(this.starInfo(), this.teams[0].kits.home); }
  lineup(side) { return side ? pickLineup(this.teams[1], this.format) : (this.line ??= pickLineup(this.teams[0], this.format, this.opts.star ? this.starInfo() : null)); }
  setLineup(l) { this.line = l; }
  infoOf(i) { return i == null || i < 0 ? null : this.lineups[Math.floor(i / this.match.format)][i % this.match.format]; }
  toggleSound() { this.sound.setOn(!this.sound.on); if (this.mode === 'menu') this.go('home'); }

  // --- moving between screens
  async go(name, arg) { this.screen = name; if (this.mode === 'menu' || this.mode === 'result') this.music.play(); else this.music.stop(); if (name !== 'star') this.room.close = 0; this.room.play = name !== 'star'; $('menu').className = 'show ' + name; await screens[name](this, $('menu'), arg); this.frameHome(); if (this.keys) $('menu').querySelector('button.big')?.focus({ preventScroll: true }); }
  play() {
    const lineups = [[...this.lineup(0)], [...this.lineup(1)]];
    const plain = (p) => ({ id: p.id, ratings: p.ratings, height: p.height, foot: p.foot, star: p.star, pos: p.pos, overall: p.overall });
    const bench = (i) => { const all = [...this.teams[i].squad, ...(!i && this.opts.star ? [this.starInfo()] : [])], rest = all.filter((p) => !lineups[i].some((q) => q.id === p.id)).sort((a, b) => b.overall - a.overall); return [...rest.filter((p) => p.pos === 'GK').slice(0, 1), ...rest.filter((p) => p.pos !== 'GK').slice(0, 9)]; };
    const benches = [bench(0), bench(1)];
    const match = createMatch({ wild: this.opts.ridiculous === true, format: this.format, difficulty: this.opts.difficulty, half: this.opts.half, seed: (Math.random() * 2 ** 31) | 0, humans: [{ team: 0 }],
      lineups: lineups.map((l) => l.map(plain)), benches: benches.map((l) => l.map(plain)) });
    this.begin({ game: new SoloGame(match), lineups, benches, teams: this.teams, kits: pickKits(this.teams[0], this.teams[1]) });
  }
  begin({ game, lineups, benches = [], teams, kits }) { // any match, alone or with friends
    this.view?.dispose(); this.game = game; this.match = game.match; this.lineups = lineups; this.sides = [...teams]; this.slowT = 0;
    this.roster = new Map([...lineups, ...benches].flat().map((p) => [p.id, p])); // everyone who could appear, by id
    this.view = new MatchView(this.r, { match: this.match, lineups, kits, teams, quality: this.quality }); if (!game.online) this.view.tape = new Tape(this.view); this.look();
    this.hud.start(teams, kits, (i) => this.infoOf(i)); this.startKicks(); this.mode = 'match'; this.music.stop(); this.acc = 0; this.resize();
    $('menu').className = ''; this.input.setActive(true); document.activeElement?.blur(); this.sound.whistle(1); this.talk.start(teams, lineups);
  }
  pause() { if (this.mode !== 'match' || this.match.phase === 'full') return; if (this.game.online) { this.input.setActive(false); return this.go('pause'); } this.mode = 'paused'; this.input.setActive(false); this.sound.quiet(); this.talk.stop(); this.go('pause'); }
  // The camera down the field or from the side. Each device keeps its own choice.
  look() { this.view.look(this.opts.camera === 'field', Math.max(0, this.game.team ?? 0)); }
  setView(camera) { this.set({ camera }); if (this.view && !this.match.shootout) this.look(); }
  changeView() { if (this.mode !== 'match') return; const down = this.opts.camera !== 'field'; this.setView(down ? 'field' : 'side'); this.input.clear(); (this.match.practice ? this.trainHud : this.hud).yell(down ? 'Down the field' : 'Side view'); } // a held thumb starts afresh: its direction means something else now
  steer() { return turned(this.input.read(), this.view.heading); }
  resume() { this.mode = 'match'; $('menu').className = ''; this.input.setActive(true); this.prev = performance.now(); }
  endMatch() { if (this.match.shootout) return this.finishShootout(); this.endKicks(); this.mode = 'result'; this.tags.clear(); this.matchOver?.(); this.input.setActive(false); this.hud.hide(); this.go('result'); }
  quit() { this.leave(); if (this.friends) this.leaveRoom(); else this.go(this.match?.practice ? 'home' : this.match?.shootout ? 'shootout' : 'setup'); }
  leave() { if (this.match?.shootout && this.mode !== 'menu') this.endShootout(); if (this.match?.practice && this.mode !== 'menu') this.endPractice(); this.mode = 'menu'; this.tags.clear(); this.view?.dispose(); this.view = null; this.endKicks(); this.hud.hide(); this.input.setActive(false); this.sound.quiet(); this.talk.end(); }

  // Upright screens: tell the title page where the gap between the logo and the buttons is.
  frameHome() { const l = $('menu').querySelector('.homebox > .logo'), n = l?.nextElementSibling; if (n && innerHeight > innerWidth) this.room.band = [l.getBoundingClientRect().bottom / innerHeight, n.getBoundingClientRect().top / innerHeight]; }
  resize() { const w = innerWidth, h = innerHeight; this.r.setPixelRatio(this.ratio); this.r.setSize(w, h, false); this.room.resize(w, h); this.frameHome(); this.view?.resize(w, h); }

  // A change of player: new name, new body.
  onSubs(ev) { for (const e of ev) if (e.type === 'sub') { const p = this.roster.get(e.in); this.lineups[e.team][e.p % this.match.format] = p; this.view.swap(e.p, p); } }
  get canSub() { return this.match && !this.game.online && subsLeft(this.match, 0) > 0 && this.match.bench[0].length > 0; }
  // Arcade: a beat of slow motion for overhead kicks and big hits.
  pace(dt) { if (!(this.slowT > 0)) return 1; this.slowT -= dt; return this.slowK; }
  onBig(ev) { for (const e of ev) { if (e.type === 'overhead') { this.slowT = 0.75; this.slowK = 0.4; } else if (e.type === 'smash' && !(this.slowT > 0.1)) { this.slowT = 0.09; this.slowK = 0.12; } } }

  // --- every frame
  tick(dt) { // advance the match by dt seconds and draw it
    if (this.match.shootout) return this.tickShootout(dt); if (this.match.practice) return this.tickPractice(dt);
    const m = this.match, evs = [];
    if (this.mode === 'match') {
      const slow = !this.game.online; if (slow) dt *= this.pace(dt);
      this.acc = Math.min(this.acc + dt, 0.1);
      while (this.acc >= DT) {
        this.acc -= DT; this.view.beforeStep(); const ev = this.game.step(this.kickInput(m) ?? this.steer());
        if (ev.length) { evs.push(...ev); this.onSubs(ev); if (slow && m.arcade) this.onBig(ev); this.view.onEvents(ev); }
      }
      const c0 = m.controllers[0], b = m.ball; this.input.power(c0?.charge >= 0 ? c0.key : null, c0 ? powerOf(m, c0) : 0); const own = b.owner >= 0 ? m.players[b.owner].team : b.lastTeam; this.input.label(own === this.game.team, m.arcade); const wide = !!c0 && (canCross(m, m.players[c0.player]) || c0.key === 'cross'); this.input.crossing(wide); this.hud.tip = wide && !this.input.usedTouch ? 'Press U to cross' : ''; const kick = this.showKicks(m, evs);
      this.sound.onEvents(evs, m); this.hud.onEvents(evs, m); this.talk.onEvents(evs, (i) => this.infoOf(i), dt, m); this.hud.update(m, dt, kick, !!kick && this.canPass(m)); this.sound.level(this.view.joy);
      if (m.phase === 'full' && m.phaseT > 3) this.endMatch();
    }
    this.view.draw(this.mode === 'paused' ? 0 : dt, this.acc / DT);
    if (this.game.online && this.mode === 'match') { this.watchHost(); this.tags.draw(this); }
  }
  frame(t) {
    requestAnimationFrame((q) => this.frame(q));
    const raw = Math.max(0, (t - this.prev) / 1000), dt = Math.min(0.1, raw); this.prev = t;
    if (this.view && ['menu'].includes(this.mode) === false && !(this.mode === 'result' && !this.screen.toLowerCase().endsWith('result'))) this.tick(dt); else { this.portraits.work(); if (!COVERS.has(this.screen)) this.room.draw(dt); }
    this.adapt(raw);
  }
  // Trade sharpness for smoothness when a device struggles.
  adapt(dt) {
    if (dt > 0.25 || !dt) return; const boom = this.view?.blast; if (boom?.time.value < 1.6) return boom.pace(dt); // a short explosion must not blur the whole match
    this.time += dt; if (++this.frames < 50) return;
    const fps = this.frames / this.time; this.frames = this.time = 0; let r = this.ratio;
    if (fps < 45 && r <= 1 && this.view && this.r.film) { this.r.film = false; return; } // too much for this device: without the camera effects (render/film.js)
    if (fps < 48) r = Math.max(0.7, r * 0.87); else if (fps > 57 && ++this.slow > 6 && r < this.maxRatio && !this.dropped) { r = Math.min(this.maxRatio, r * 1.12); this.slow = 0; }
    if (r < this.ratio) this.dropped = true;
    if (Math.abs(r - this.ratio) > 0.02) { this.ratio = r; this.resize(); }
  }
}

withFriends(App.prototype); withKicks(App.prototype); withShootout(App.prototype); withPractice(App.prototype);
const app = new App(); globalThis.compete = app;
app.init().catch((e) => { console.error(e); const l = $('loading'); if (l) l.textContent = 'ComPete could not start. Check the internet connection, then reload the page.'; });
