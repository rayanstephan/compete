// Joins the shootout to the game: adds it to the App in main.js. Rules are in sim/shootout.js, drawing in render/shootout-view.js.
import { createShootout, stepShootout, tellOf, kickPath, SHOOTOUT_LEVELS, SQUAD, DT, SPINS, STRENGTHS, bendOf } from './sim/index.js';
import { pickKits } from './data/teams.js';
import { ShootoutView } from './render/shootout-view.js';
import { Tape } from './render/tape.js';
import { ShootoutHud } from './ui/shootout.js';
import { KickPanel } from './ui/kickpanel.js';
import { ShootoutTalk } from './audio/shootout-talk.js';
import { followFinger, readStroke } from './input/swipe.js';
import { h } from './ui/dom.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const CHARGE = 0.9, AIM = 4.6; // seconds to full power, and how fast the arrow keys move the marker, m/s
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
    this.shootHud.start(this.sides, kits, (i) => (i == null || i < 0 ? null : lineups[Math.floor(i / SQUAD)][i % SQUAD])); this.buildFinger();
    this.kicks = new KickPanel(document.getElementById('hud'), { onSpin: (id) => this.useSpin(id), onPower: (v) => { this.keyAim.on = false; this.setShoot({ power: Math.max(0.05, v) }); if (this.mark) this.mark.power = this._shoot.power; } });
    this.mode = 'match'; this.music.stop(); this.acc = 0; this.resize(); document.getElementById('menu').className = ''; document.body.classList.add('shooting');
    this.input.setActive(true); document.activeElement?.blur(); this.newTurn(); this.shootHud.results([{ type: 'so_turn', p: s.kicker, k: s.keeper, team: s.turn }], s, 0); if (drill) return; this.sound.whistle(1); this.shootTalk.start(this.sides, o.kind);
  },
  endShootout() { document.body.classList.remove('shooting'); this.talk.show = (c) => this.hud.caption(c); this.shootHud.hide(); this.finger?.remove(); this.finger = null; this.kicks?.el.remove(); this.kicks = null; },

  // --- controls
  useSpin(id) { this.setShoot({ spin: id }); if (this.mark) this.mark.spin = id; },
  newTurn() { this.want = null; this.keyAim = { z: 0, y: 1.1, charge: -1, curl: 0, wait: 0, on: this.keyAim?.on ?? !this.input.usedTouch }; this.mark = null; },
  buildFinger() {
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline'), svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), el = (this.finger = h('div.finger')); svg.append(line); el.append(svg);
    const hud = document.getElementById('hud'); hud.insertBefore(el, hud.firstChild);
    const mine = () => this.mode === 'match' && this.match.turn === 0, clear = () => line.setAttribute('points', '');
    followFinger(el, {
      start: (p) => { if (this.mode !== 'match') return; this.keyAim.on = false; if (!mine()) { const g = this.match.players[this.match.keeper], q = this.view.goalPoint(p.x, p.y, null, g.x); if (q && !this.match.dive && !this.match.asked) { this.want = { dive: q }; } } },
      move: (ps) => { if (!mine() || this.match.phase !== 'set') return clear(); line.setAttribute('points', ps.map((p) => `${p.x | 0},${p.y | 0}`).join(' ')); this.stroke(ps); },
      end: (ps) => { clear(); if (!mine() || this.match.phase !== 'set') return; const k = this.stroke(ps); if (k) this.want = { kick: k }; else this.mark = null; },
      cancel: () => { clear(); this.mark = null; },
    });
  },
  stroke(ps) {
    const r = readStroke(ps, Math.min(innerWidth, innerHeight)), q = r && this.view.goalPoint(r.x, r.y, r.from); if (!q) { this.mark = null; return null; }
    return (this.mark = { z: clamp(q.z, -6, 6), y: clamp(q.y, 0.15, 4), power: this.shootOpts().power, curl: r.curl, spin: this.shootOpts().spin });
  },
  // Keys and game controllers: one reading per step.
  keysNow() {
    const i = this.input.read(), a = this.keyAim, s = this.match; if (i.x || i.z || i.shoot || i.skill) a.on = true; if (!a.on) return null;
    if (s.turn === 0) {
      if (s.phase !== 'set') return null; const spin = this.shootOpts().spin;
      if (i.skill && !a.skill) this.useSpin(SPINS[(SPINS.findIndex((k) => k.id === spin) + 1) % SPINS.length].id); a.skill = i.skill;
      if (i.shoot) { a.charge = a.charge < 0 ? 0 : Math.min(1, a.charge + DT / CHARGE); a.curl = clamp(a.curl + i.x * DT * 2.2, -1, 1); }
      else if (a.charge >= 0) { const kick = { z: a.z, y: a.y, power: Math.max(0.08, a.charge), curl: a.curl, spin }; a.charge = -1; return { kick }; }
      else { a.z = clamp(a.z + i.x * AIM * DT, -4, 4); a.y = clamp(a.y - i.z * AIM * 0.7 * DT, 0.2, 2.8); }
      this.mark = { z: a.z, y: a.y, power: Math.max(0, a.charge), curl: a.curl, spin: this.shootOpts().spin }; return null;
    }
    // In goal: a direction dives that way, with a moment to add up or down. Shoot alone jumps where you stand.
    if (s.dive || s.asked || !(s.phase === 'play' || (s.phase === 'run' && s.phaseT > 0.3))) { a.wait = 0; return null; }
    if (!(Math.abs(i.x) > 0.4 || Math.abs(i.z) > 0.4 || i.shoot)) { a.wait = 0; return null; }
    if ((a.wait += DT) < 0.055) return null;
    const x = Math.abs(i.x) > 0.3 ? -Math.sign(i.x) : 0, up = i.z < -0.3, down = i.z > 0.3; // seen from behind the goal, right on the screen is -z
    return { dive: { z: x * 2.55, y: up ? 1.95 : down ? 0.3 : x ? 1 : 1.9 } };
  },

  // --- every frame
  tickShootout(dt) {
    const s = this.match, v = this.view, evs = [], hud = this.shootHud;
    if (this.mode === 'match') {
      dt *= this.pace(dt); this.acc = Math.min(this.acc + dt, 0.1);
      while (this.acc >= DT) {
        this.acc -= DT; v.beforeStep(); const keys = this.keysNow(), i = this.want ?? keys ?? {}; this.want = null;
        if (i.dive && !s.dive && !s.asked && s.phase !== 'set') this.mark = i.dive;
        stepShootout(s, [i]); if (!s.events.length) continue;
        const ev = s.events.map((e) => ({ ...e })); evs.push(...ev); v.onEvents(ev);
        for (const e of ev) { if (e.type === 'so_turn') this.newTurn(); if (e.type === 'save' || e.type === 'post') { this.slowT = 0.45; this.slowK = 0.35; } }
      }
      const mine = s.turn === 0, set = s.phase === 'set', keys = this.keyAim.on, lv = SHOOTOUT_LEVELS[s.difficulty], m = this.mark;
      v.marks({ aim: mine && (set || s.phase === 'run') ? m : null, guide: mine && set && m && lv.guide ? kickPath(s, { ...m, power: m.power || 0.55 }, lv.guide) : null, tell: mine ? null : tellOf(s), dive: !mine && (s.dive || s.asked) && s.phase !== 'dead' && s.phase !== 'goal' ? m : null });
      const p = s.players[mine ? s.kicker : s.keeper], q = hud.infoOf(p.i);
      hud.results(evs, s, 0); hud.show(s, { label: `${q.n}  ${q.name}`, power: 0, hint: !set && !(s.phase === 'run' && !mine) ? '' : mine ? (keys ? 'Arrows aim, V changes the spin. Hold Space for strength' : 'Pick strength and spin, then draw your shot from the ball') : keys ? 'Dive: left or right, plus up or down' : 'Tap where the ball is going' }, dt);
      if (mine && set) this.kicks.show({ spin: this.shootOpts().spin, power: keys ? Math.max(0, this.keyAim.charge) : this.shootOpts().power, curl: bendOf(this.shootOpts().spin, m?.curl ?? 0), spins: SPINS, strengths: STRENGTHS }); else this.kicks.hide();
      if (s.practice) this.quietKicks(evs); else { this.sound.onEvents(evs); this.shootTalk.onEvents(evs, hud.infoOf, dt); this.sound.level(v.joy); }
      if (s.phase === 'full' && s.phaseT > 2.2) return this.finishShootout();
    }
    v.draw(this.mode === 'paused' ? 0 : dt, this.acc / DT);
  },
  finishShootout() { this.mode = 'result'; this.input.setActive(false); this.endShootout(); this.go('shootoutResult'); },
};
export const withShootout = (proto) => Object.assign(proto, extra);
