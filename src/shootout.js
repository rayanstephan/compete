// Joins the shootout to the game: adds it to the App in main.js. Rules are in sim/shootout.js, drawing in render/shootout-view.js.
import { createShootout, stepShootout, tellOf, kickPath, SHOOTOUT_LEVELS, SQUAD, DT } from './sim/index.js';
import { pickKits } from './data/teams.js';
import { ShootoutView } from './render/shootout-view.js';
import { Tape } from './render/tape.js';
import { ShootoutHud } from './ui/shootout.js';
import { KickControls } from './kick-controls.js';
import { ShootoutTalk } from './audio/shootout-talk.js';

const KEY = 'compete.shootout.v1', DEFAULTS = { kind: 'pens', kicker: 'star', keeper: 'star', power: 0.6, spin: 'straight' }; // power: the strength set on the bar

const extra = {
  shootOpts() { if (!this._shoot) { try { this._shoot = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY)) }; } catch { this._shoot = { ...DEFAULTS }; } } return this._shoot; },
  setShoot(o) { Object.assign(this.shootOpts(), o); try { localStorage.setItem(KEY, JSON.stringify(this._shoot)); } catch { /* fine without */ } },

  playShootout(drill) { // drill: 'pens' or 'free', to practise them on your own, see practice.js
    const o = drill ? { kind: drill, kicker: 'star' } : this.shootOpts(), on = !!drill || this.opts.star, star = this.starInfo(); // on: your own player is on the team
    const squad = (t, i) => {
      const by = (f) => [...t.squad].sort((a, b) => f(b) - f(a)), keep = by((p) => (p.pos === 'GK' ? 1000 : 0) + p.ratings.gk)[0], kick = by((p) => (p.pos === 'GK' ? -1000 : 0) + p.ratings.sho).slice(0, 5);
      if (i || !on) return [keep, ...kick];
      return [o.keeper === 'star' ? star : keep, star, ...kick.slice(0, 4)];
    };
    const lineups = this.teams.map(squad), plain = (p) => ({ id: p.id, ratings: p.ratings, height: p.height, foot: p.foot, star: p.star });
    const s = createShootout({ practice: !!drill, kind: o.kind, difficulty: this.opts.difficulty, seed: (Math.random() * 2 ** 31) | 0, humans: [0], takers: [on && o.kicker === 'star' ? 1 : 5, 5], lineups: lineups.map((l) => l.map(plain)) });
    const kits = pickKits(this.teams[0], this.teams[1]);
    this.view?.dispose(); this.game = { match: s, team: 0, online: false }; this.match = s; this.lineups = lineups; this.sides = [...this.teams]; this.slowT = 0; this.roster = new Map(lineups.flat().map((p) => [p.id, p]));
    this.view = new ShootoutView(this.r, { match: s, lineups, kits, teams: this.teams, quality: this.quality, team: 0 }); this.view.tape = new Tape(this.view);
    this.shootHud ??= new ShootoutHud(document.getElementById('hud'), () => this.pause()); this.shootTalk ??= new ShootoutTalk(this.talk); this.talk.show = (c) => this.shootHud.caption(c);
    this.shootHud.start(this.sides, kits, (i) => (i == null || i < 0 ? null : lineups[Math.floor(i / SQUAD)][i % SQUAD]));
    this.kicks = new KickControls({ hud: document.getElementById('hud'), input: this.input, now: () => this.shootNow(), point: (...a) => this.view.goalPoint(...a), opts: () => this.shootOpts(), setOpts: (o) => this.setShoot(o) });
    this.mode = 'match'; this.music.stop(); this.acc = 0; this.resize(); document.getElementById('menu').className = ''; document.body.classList.add('shooting');
    this.input.setActive(true); document.activeElement?.blur(); this.shootHud.results([{ type: 'so_turn', p: s.kicker, k: s.keeper, team: s.turn }], s, 0); if (drill) return; this.sound.whistle(1); this.shootTalk.start(this.sides, o.kind);
  },
  endShootout() { document.body.classList.remove('shooting'); this.talk.show = (c) => this.hud.caption(c); this.shootHud.hide(); this.kicks?.remove(); this.kicks = null; },

  // How things stand for the controls in kick-controls.js.
  shootNow() { const s = this.match; if (this.mode !== 'match' || !s?.shootout) return null; const run = s.phase === 'run'; return { mine: s.turn === 0, set: s.phase === 'set', run, live: s.phase === 'play' || (run && s.phaseT > 0.3), asked: !!(s.dive || s.asked), d: 1, plane: s.players[s.keeper].x }; },

  // --- every frame
  tickShootout(dt) {
    const s = this.match, v = this.view, evs = [], hud = this.shootHud;
    if (this.mode === 'match') {
      dt *= this.pace(dt); this.acc = Math.min(this.acc + dt, 0.1);
      while (this.acc >= DT) {
        this.acc -= DT; v.beforeStep(); stepShootout(s, [this.kicks.read()]); if (!s.events.length) continue;
        const ev = s.events.map((e) => ({ ...e })); evs.push(...ev); v.onEvents(ev);
        for (const e of ev) { if (e.type === 'so_turn') this.kicks.fresh(); if (e.type === 'save' || e.type === 'post') { this.slowT = 0.45; this.slowK = 0.35; } }
      }
      const mine = s.turn === 0, set = s.phase === 'set', lv = SHOOTOUT_LEVELS[s.difficulty], m = this.kicks.mark;
      v.kick.show({ aim: mine && (set || s.phase === 'run') ? m : null, guide: mine && set && m && lv.guide ? kickPath(s, { ...m, power: m.power || 0.55 }, lv.guide) : null, tell: mine ? null : tellOf(s), dive: !mine && (s.dive || s.asked) && s.phase !== 'dead' && s.phase !== 'goal' ? m : null });
      const p = s.players[mine ? s.kicker : s.keeper], q = hud.infoOf(p.i);
      hud.results(evs, s, 0); hud.show(s, { label: `${q.n}  ${q.name}`, power: 0, hint: this.kicks.show(this.shootNow()) }, dt);
      if (s.practice) this.quietKicks(evs); else { this.sound.onEvents(evs); this.shootTalk.onEvents(evs, hud.infoOf, dt); this.sound.level(v.joy); }
      if (s.phase === 'full' && s.phaseT > 2.2) return this.finishShootout();
    }
    v.draw(this.mode === 'paused' ? 0 : dt, this.acc / DT);
  },
  finishShootout() { this.mode = 'result'; this.input.setActive(false); this.endShootout(); this.go('shootoutResult'); },
};
export const withShootout = (proto) => Object.assign(proto, extra);
