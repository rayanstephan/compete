// Joins practice to the game: adds it to the App in main.js. Rules are in sim/practice.js, the screen in ui/practice.js, the boards in render/boards.js.
import { Tape } from './render/tape.js';
import { createPractice, stepPractice, freshBall, useKeeper, powerOf, DT } from './sim/index.js';
import { MatchView } from './render/view.js';
import { addBoards } from './render/boards.js';
import { PracticeHud } from './ui/practice.js';

const $ = (id) => document.getElementById(id);
const KEY = 'compete.practice.v1', CODES = { KeyN: 'ball', KeyG: 'keeper', KeyH: 'moves' };
const HEARD = new Set(['pass', 'shot', 'clear', 'bounce', 'wall']); // the stands are empty, so none of the crowd's sounds

const extra = {
  practiceOpts() { if (!this._practice) { this._practice = { moves: Math.min(innerWidth, innerHeight) > 500 }; try { Object.assign(this._practice, JSON.parse(localStorage.getItem(KEY))); } catch { /* fine without */ } } return this._practice; },

  startPractice() {
    const star = this.starInfo(), team = this.teams[0], kit = team.kits.home, plain = (p) => ({ id: p.id, ratings: p.ratings, height: p.height, foot: p.foot, star: p.star });
    const keeper = [...team.squad].sort((a, b) => b.ratings.gk - a.ratings.gk)[0], lineups = [[star], [keeper]];
    const m = createPractice({ player: plain(star), keeper: plain(keeper), difficulty: this.opts.difficulty, seed: (Math.random() * 2 ** 31) | 0 });
    this.view?.dispose(); this.game = { match: m, team: 0, online: false }; this.match = m; this.lineups = lineups; this.sides = [team, team]; this.slowT = 0; this.roster = new Map(lineups.flat().map((p) => [p.id, p]));
    this.view = new MatchView(this.r, { match: m, lineups, kits: [kit, kit], teams: this.sides, quality: this.quality }); this.view.tape = new Tape(this.view); this.view.stadium.empty(); addBoards(this.view.scene, m.practice.boards, kit);
    this.trainHud ??= new PracticeHud($('hud'), () => this.pause(), (what) => this.practiceDo(what)); this.trainHud.start(this.sides, [kit, kit], (i) => this.infoOf(i)); this.trainHud.moves(this.practiceOpts().moves);
    this.practiceKeys ??= addEventListener('keydown', (e) => { const w = CODES[e.code]; if (w && !e.repeat && !e.metaKey && !e.ctrlKey && this.mode === 'match' && this.match.practice) this.practiceDo(w); }) ?? true;
    this.mode = 'match'; this.music.stop(); this.acc = 0; this.resize(); $('menu').className = ''; this.input.setActive(true); document.activeElement?.blur();
  },
  practiceDo(what) {
    if (this.mode !== 'match') return; const m = this.match, o = this.practiceOpts();
    if (what === 'ball') freshBall(m); else if (what === 'keeper') useKeeper(m, m.players[1].off);
    else { o.moves = !o.moves; this.trainHud.moves(o.moves); try { localStorage.setItem(KEY, JSON.stringify(o)); } catch { /* fine without */ } }
  },
  endPractice() { this.trainHud.hide(); },

  tickPractice(dt) {
    const m = this.match, v = this.view, evs = [];
    if (this.mode === 'match') {
      this.acc = Math.min(this.acc + dt, 0.1);
      while (this.acc >= DT) { this.acc -= DT; v.beforeStep(); stepPractice(m, [this.input.read()]); if (m.events.length) { evs.push(...m.events); v.onEvents(m.events); } }
      const c = m.controllers[0]; this.input.power(c.charge >= 0 ? c.key : null, powerOf(m, c)); this.input.label(true, true); // you always attack here, and a through ball becomes a lob
      this.sound.onEvents(evs.filter((e) => HEARD.has(e.type)), m); for (const e of evs) if (this.sound.c && e.type === 'scored') this.sound.play('net', { v: 0.7 }); else if (this.sound.c && e.type === 'post') this.sound.play('post', { v: 0.7 }); else if (this.sound.c && e.type === 'save') this.sound.kick(0.5, 1.25);
      this.trainHud.onEvents(evs, m); this.trainHud.update(m, dt, this.input.usedTouch);
    }
    v.draw(this.mode === 'paused' ? 0 : dt, this.acc / DT);
  },
};
export const withPractice = (proto) => Object.assign(proto, extra);
