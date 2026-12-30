// Free kicks at goal and penalties inside a match: the shootout's view and controls, for whoever takes it or is in goal.
// Adds them to the App in main.js. Rules are in sim/duel.js, the picture in render/view.js and render/kick-view.js.
import { SET_POWERS, setPower, armsInputs, SHOOTOUT_LEVELS, aimAt, aimed, aimedKick, canCallOffMatch, cancelInputs, dirOf, diveInputs, duelScene, emptyInput, flyBall, kickInputs, patient, tellOf } from './sim/index.js';
import { KickControls } from './kick-controls.js';

const SAID = { save: 'SAVED!', miss: 'MISSED!', post: 'OFF THE POST!', block: 'HITS THE WALL!' };

const extra = {
  startKicks() {
    this.endKicks(); this.todo = []; this.was = null;
    this.kicks = new KickControls({ hud: document.getElementById('hud'), input: this.input, now: () => this.kickNow(), point: (...a) => this.view.goalPoint(...a), opts: () => this.shootOpts(), setOpts: (o) => this.setShoot(o) });
    this.hud.onPass = () => { this.kicks.short = true; };
  },
  endKicks() { if (this.match?.shootout || !this.kicks) return; this.kicks.remove(); this.kicks = null; document.body.classList.remove('shooting'); },

  // How things stand for the controls. Null when this person has no part in it.
  kickNow() {
    const m = this.match, r = m?.restart, D = m?.duel, me = m?.controllers?.[0]?.player, set = m?.phase === 'set' && aimed(r); if (this.mode !== 'match' || !(me >= 0)) return null;
    if (set && r.taker === me) return { mine: true, set: !r.go && !r.ran, stop: canCallOffMatch(m), powers: m.wild ? SET_POWERS[r.type === 'penalty' ? 'pens' : 'free'] : [], d: dirOf(m, r.team) };
    if (D && D.k === me && (set || m.phase === 'play')) return { mine: false, set: !D.at, run: set && !!D.at, live: !!D.at || patient(m), asked: !!D.dive || !!D.arms, powers: m.wild && m.octo[D.team] > 0 && !D.arms && !D.dive ? ['arms'] : [], picked: !!D.ask, d: dirOf(m, 1 - D.team), plane: m.players[D.k].x };
    return null;
  },
  canPass(m) { const n = this.kickNow(); return !!n?.mine && n.set && m.restart.type !== 'penalty'; },

  // Called for every step. Null: the ordinary controls are in charge.
  kickInput(m) {
    const n = this.kickNow(), role = n && (n.mine ? 'take' : 'keep');
    if (role !== this.was) {
      this.was = role; if (role) document.body.classList.add('shooting'); this.input.clear(); this.todo.length = 0; // no thumb may be left holding a button that is gone; they come back with the ordinary view
      if (role) { this.kicks.fresh(); const r = m.restart, by = this.infoOf(r.taker), pen = r.type === 'penalty'; this.last = { role, t: performance.now() }; this.hud.yell(n.mine ? (pen ? 'Your penalty' : 'Your free kick') : 'You’re in goal', n.mine ? by.name : `against ${by.name}`); }
    }
    if (!n) { if (!this.view.spot && document.body.classList.contains('shooting')) { document.body.classList.remove('shooting'); this.input.clear(); } return null; }
    const w = this.kicks.read(); if (w.cancel) this.todo = this.todo.length ? [] : cancelInputs(); else if (!this.todo.length) { if (w.kick && n.set) this.todo = kickInputs(m, w.kick); else if (w.arms) this.todo = armsInputs(); else if (w.dive) this.todo = diveInputs(m, w.dive); }
    const pass = this.kicks.short; this.kicks.short = false; return this.todo.shift() ?? { ...emptyInput(), pass };
  },

  // Called for every frame, before drawing. Returns the hint for the screen, or null.
  showKicks(m, evs) {
    const n = this.kickNow(), K = this.kicks, k = K.mark, lv = SHOOTOUT_LEVELS[m.difficulty], hint = K.show(n);
    if (n) this.view.kick.show({ aim: n.mine ? k : null, guide: n.mine && n.set && k && lv.guide ? this.kickPath(m, k, lv.guide) : null, tell: n.mine || !m.duel.at ? null : tellOf(duelScene(m)), dive: n.picked ? k : null }, n.d);
    const e = this.view.spot && this.last && evs.find((q) => SAID[q.type] && (q.type !== 'save' || q.shot)); // what came of it
    if (e) { const good = (this.last.role === 'keep') === true; this.hud.yell(SAID[e.type], e.type === 'save' ? `by ${this.infoOf(e.p).name}` : '', good ? 'good' : 'bad'); this.last = null; if (!this.game.online && (e.type === 'save' || e.type === 'post')) { this.slowT = 0.45; this.slowK = 0.35; } }
    return n ? hint : null;
  },
  // Points along the kick as it is aimed now. share: how much of it to show.
  kickPath(m, k, share) {
    const r = m.restart, wild = m.wild ? setPower(r.type === 'penalty' ? 'pens' : 'free', k.wild, k.power) : null; if (wild === 'moon') return [];
    const p = m.players[r.taker], { v, spin, T } = aimedKick(m, p, { ...aimAt(m, k), bend: k.curl, spin: k.spin, wild }, k.power || 0.55, r.shot ? r.men : null, r.wall), b = { ...m.ball, ...v, ...spin }, out = [];
    for (let i = 0; i < T * 60 * share; i++) { flyBall(b, 1 / 60); out.push({ x: b.x, y: b.y, z: b.z }); }
    return out;
  },
};
export const withKicks = (proto) => Object.assign(proto, extra);
