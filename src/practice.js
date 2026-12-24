// Joins practice to the game: adds it to the App in main.js. Rules are in sim/practice.js, the screen in ui/practice.js, the boards in render/boards.js.
import { Tape } from './render/tape.js';
import { createPractice, stepPractice, freshBall, useKeeper, setFeed, powerOf, DT } from './sim/index.js';
import { MatchView } from './render/view.js';
import { addBoards } from './render/boards.js';
import { PracticeHud, drills, DRILLS } from './ui/practice.js';
import { h } from './ui/dom.js';

const $ = (id) => document.getElementById(id);
const KEY = 'compete.practice.v1', CODES = { KeyN: 'ball', KeyG: 'keeper', KeyH: 'moves' };
const KICKS = { free: 1, pens: 1 }; // these are the shootout's, see shootout.js
const HEARD = new Set(['pass', 'shot', 'clear', 'bounce', 'wall']); // the stands are empty, so none of the crowd's sounds

const extra = {
  practiceOpts() { if (!this._practice) { this._practice = { moves: Math.min(innerWidth, innerHeight) > 500 }; try { Object.assign(this._practice, JSON.parse(localStorage.getItem(KEY))); } catch { /* fine without */ } } return this._practice; },

  // One of DRILLS in ui/practice.js: on your own, a teammate setting you up, or free kicks and penalties.
  drill(id) {
    if (this.mode !== 'match') return; const from = this.match.shootout ? this.match.kind : null; if (from === id) return;
    if (from) this.endShootout();
    if (KICKS[id]) {
      this.endPractice(); this.playShootout(id); this.view.stadium.empty();
      this.kickBar = drills(id, (d) => this.drill(d)); this.shootHud.el.querySelector('.so-board').replaceWith(h('div.trainbar', h('strong', 'Practice'), (this.kickScore = h('span.tally'))), this.kickBar); this.shootHud.el.classList.add('practice'); this.kickTally();
      return;
    }
    if (from) this.startPractice();
    setFeed(this.match, id === 'alone' ? null : id); this.trainHud.drill(id);
  },
  kickTally() { const k = this.match.kicks[0]; this.kickScore.textContent = k.length ? `Goals ${this.match.score[0]} of ${k.length}` : ''; },
  quietKicks(evs) { this.quietSounds(evs); if (evs.some((e) => e.type === 'so_result')) this.kickTally(); },
  quietSounds(evs) { const s = this.sound; s.onEvents(evs.filter((e) => HEARD.has(e.type)), this.match); if (s.c) for (const e of evs) if (e.type === 'scored' || e.type === 'goal') s.play('net', { v: 0.7 }); else if (e.type === 'post') s.play('post', { v: 0.7 }); else if (e.type === 'save') s.kick(0.5, 1.25); },

  startPractice() {
    const star = this.starInfo(), team = this.teams[0], kit = team.kits.home, plain = (p) => ({ id: p.id, ratings: p.ratings, height: p.height, foot: p.foot, star: p.star });
    const keeper = [...team.squad].sort((a, b) => b.ratings.gk - a.ratings.gk)[0], mate = team.squad.filter((p) => p.pos !== 'GK').sort((a, b) => b.overall - a.overall)[0], lineups = [[star], [keeper], [mate]];
    const m = createPractice({ player: plain(star), keeper: plain(keeper), mate: plain(mate), difficulty: this.opts.difficulty, seed: (Math.random() * 2 ** 31) | 0 });
    this.view?.dispose(); this.game = { match: m, team: 0, online: false }; this.match = m; this.lineups = lineups; this.sides = [team, team]; this.slowT = 0; this.roster = new Map(lineups.flat().map((p) => [p.id, p]));
    this.view = new MatchView(this.r, { match: m, lineups, kits: [kit, kit], teams: this.sides, quality: this.quality }); this.view.tape = new Tape(this.view); this.look(); this.view.stadium.empty(); addBoards(this.view.scene, m.practice.boards, kit);
    this.trainHud ??= new PracticeHud($('hud'), () => this.pause(), (what) => this.practiceDo(what), (id) => this.drill(id), () => this.changeView()); this.trainHud.start(this.sides, [kit, kit], (i) => this.infoOf(i)); this.trainHud.moves(this.practiceOpts().moves);
    this.practiceKeys ??= addEventListener('keydown', (e) => { if (e.repeat || e.metaKey || e.ctrlKey || this.mode !== 'match' || !this.match.practice) return; const w = CODES[e.code], d = DRILLS[/^Digit\d$/.test(e.code) ? e.code[5] - 1 : -1]; if (d) this.drill(d[0]); else if (w && !this.match.shootout) this.practiceDo(w); }) ?? true;
    this.mode = 'match'; this.music.stop(); this.acc = 0; this.resize(); $('menu').className = ''; this.input.setActive(true); document.activeElement?.blur();
  },
  practiceDo(what) {
    if (this.mode !== 'match') return; const m = this.match, o = this.practiceOpts();
    if (what === 'ball') freshBall(m); else if (what === 'keeper') useKeeper(m, m.players[1].off);
    else { o.moves = !o.moves; this.trainHud.moves(o.moves); try { localStorage.setItem(KEY, JSON.stringify(o)); } catch { /* fine without */ } }
  },
  endPractice() { this.trainHud?.hide(); },

  tickPractice(dt) {
    const m = this.match, v = this.view, evs = [];
    if (this.mode === 'match') {
      this.acc = Math.min(this.acc + dt, 0.1);
      while (this.acc >= DT) { this.acc -= DT; v.beforeStep(); stepPractice(m, [this.steer()]); if (m.events.length) { evs.push(...m.events); v.onEvents(m.events); } }
      const c = m.controllers[0]; this.input.power(c.charge >= 0 ? c.key : null, powerOf(m, c)); this.input.label(true, true); // you always attack here, and a through ball becomes a lob
      this.quietSounds(evs);
      this.trainHud.onEvents(evs, m); this.trainHud.update(m, dt, this.input.usedTouch);
    }
    v.draw(this.mode === 'paused' ? 0 : dt, this.acc / DT);
  },
};
export const withPractice = (proto) => Object.assign(proto, extra);
