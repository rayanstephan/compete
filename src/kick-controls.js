// How you take a free kick or a penalty, and how you dive for one: draw the shot and set the bar, or use the keys.
// For matches and the shootout alike. It never touches the game: it asks now() how things stand and hands back
// { kick: { z, y, power, curl, spin, wild } }, { cancel: true }, { dive: { z, y } } or { arms: true }, in metres on the goal line.
//   now(): { mine, set, run, stop, live, asked, d, plane } or null   mine: you take it   set: it waits to be taken   run: the run-up
//          stop: the kick has begun but can still be called off    live: a dive can be chosen    asked: you have dived already
//          powers: Ridiculous Mode, what can be chosen now, see sim/powers.js. Empty otherwise
//          d: +1 or -1, the way the kick goes    plane: x of the goalkeeper
import { POWER_NAMES, SPINS, STRENGTHS, bendOf, DT } from './sim/index.js';
import { KickPanel } from './ui/kickpanel.js';
import { followFinger, readStroke } from './input/swipe.js';
import { h } from './ui/dom.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const CHARGE = 0.9, AIM = 4.6; // seconds to full power, and how fast the arrow keys move the marker, m/s

export class KickControls {
  // opts(): { power, spin } as last chosen    setOpts(o): remember them    point(x, y, from, plane): a screen point on the goal line
  constructor({ hud, input, now, point, opts, setOpts }) {
    Object.assign(this, { input, now, point, opts, setOpts }); this.mark = this.want = null; this.fresh();
    this.panel = new KickPanel(hud, { onSpin: (id) => this.useSpin(id), onWild: (id) => this.useWild(id), onPower: (v) => { this.keys.on = false; this.setOpts({ power: Math.max(0.05, v) }); if (this.mark) this.mark.power = this.opts().power; } });
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline'), svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), el = (this.finger = h('div.finger')); svg.append(line); el.append(svg); hud.insertBefore(el, hud.firstChild);
    const clear = () => line.setAttribute('points', ''), aiming = () => { const n = this.now(); return n?.mine && n.set; };
    // Cancel: tap it, slide the drawing finger on to it, or press C.
    this.off = h('button.kickoff', { tabIndex: -1, onpointerdown: (e) => { e.preventDefault(); e.stopPropagation(); this.cancel(); } }, 'Cancel'); hud.append(this.off); this.clear = clear;
    const over = (p) => { const r = this.off.getBoundingClientRect(); return r.width > 0 && p.x > r.left - 8 && p.x < r.right + 8 && p.y > r.top - 8 && p.y < r.bottom + 8; };
    followFinger(el, {
      start: (p) => { const n = this.now(); if (!n) return; this.keys.on = false; this.drawing = n.mine && n.set; this.start = p; if (!n.mine && n.live && !n.asked) { const q = this.point(p.x, p.y, null, n.plane); if (q) this.want = { dive: q }; } },
      move: (ps) => { if (!this.drawing || !aiming()) return clear(); const p = ps[ps.length - 1]; this.long ||= Math.hypot(p.x - this.start.x, p.y - this.start.y) > 24; this.off.classList.toggle('over', over(p)); line.setAttribute('points', ps.map((p) => `${p.x | 0},${p.y | 0}`).join(' ')); this.stroke(ps); },
      end: (ps) => { clear(); const on = this.drawing && aiming(), no = over(ps[ps.length - 1]); this.drop(); if (!on) return; const k = no ? null : this.stroke(ps); if (k) this.want = { kick: k }; else this.mark = null; },
      cancel: () => { clear(); this.drop(); this.mark = null; },
    });
  }
  drop() { this.drawing = this.long = false; this.off.classList.remove('over'); }
  // Forget the shot being drawn or charged, or call off the one already on its way. Strength and spin stay as they were.
  cancel() {
    const n = this.now(); if (!n?.mine) return; this.clear(); this.drop(); this.mark = this.want = null; Object.assign(this.keys, { charge: -1, curl: 0, held: true });
    if (n.stop) this.want = { cancel: true };
  }
  fresh() { this.want = null; this.short = false; this.keys = { z: 0, y: 1.1, charge: -1, curl: 0, wait: 0, last: '', held: true, on: this.keys?.on ?? !this.input.usedTouch }; this.mark = null; }
  // The power chosen, if this kick can have it. Choosing it again turns it off.
  get wild() { const w = this.opts().wild; return this.now()?.powers?.includes(w) ? w : null; }
  useWild(id) { const n = this.now(); if (!n?.powers?.includes(id)) return; if (id === 'arms') this.want = { arms: true }; else { this.setOpts({ wild: this.wild === id ? null : id }); if (this.mark) this.mark.wild = this.wild; } }
  useSpin(id) { this.setOpts({ spin: id }); if (this.mark) this.mark.spin = id; }
  stroke(ps) {
    const r = readStroke(ps, Math.min(innerWidth, innerHeight)), n = this.now(), q = r && this.point(r.x, r.y, r.from, null); if (!q) { this.mark = null; return null; }
    return (this.mark = { z: clamp(q.z, -6, 6), y: clamp(q.y, 0.15, 4), power: this.opts().power, curl: r.curl * n.d, spin: this.opts().spin, ...(this.wild && { wild: this.wild }) });
  }
  // One reading per step of the game.
  read() {
    const n = this.now(), k = this.byKeys(n), w = this.want ?? k ?? {}; this.want = null;
    if (w.dive && n?.live && !n.asked) this.mark = w.dive;
    return w;
  }
  byKeys(n) { // keys and game controllers
    const i = this.input.read(), a = this.keys; if (i.through && !this.off1 && n?.mine) this.cancel(); this.off1 = i.through; if (i.pass) this.short = true; if (i.cross && !this.cross1 && n?.powers?.length) { const l = n.powers; this.useWild(n.mine ? l[l.indexOf(this.wild) + 1] ?? this.wild : l[0]); if (this.want?.arms) { this.cross1 = true; return null; } } this.cross1 = i.cross; if (a.held) { a.held = i.shoot || i.skill; if (a.held) return null; } // still down from before
    if (i.x || i.z || i.shoot || i.skill) a.on = true; if (!a.on || !n) return null;
    if (n.mine) {
      if (!n.set) return null; const spin = this.opts().spin;
      if (i.skill && !a.skill) this.useSpin(SPINS[(SPINS.findIndex((k) => k.id === spin) + 1) % SPINS.length].id); a.skill = i.skill;
      if (i.shoot) { a.charge = a.charge < 0 ? 0 : Math.min(1, a.charge + DT / CHARGE); a.curl = clamp(a.curl + i.x * n.d * DT * 2.2, -1, 1); }
      else if (a.charge >= 0) { const kick = { z: a.z, y: a.y, power: Math.max(0.08, a.charge), curl: a.curl, spin, ...(this.wild && { wild: this.wild }) }; a.charge = -1; return { kick }; }
      else { a.z = clamp(a.z + i.x * n.d * AIM * DT, -4, 4); a.y = clamp(a.y - i.z * AIM * 0.7 * DT, 0.2, 2.8); }
      this.mark = { z: a.z, y: a.y, power: Math.max(0, a.charge), curl: a.curl, spin: this.opts().spin, ...(this.wild && { wild: this.wild }) }; return null;
    }
    // In goal: a direction dives that way, with a moment to add up or down. Shoot alone jumps where you stand.
    if (n.asked || !n.live || !(Math.abs(i.x) > 0.4 || Math.abs(i.z) > 0.4 || i.shoot)) { a.wait = 0; a.last = ''; return null; }
    if ((a.wait += DT) < 0.055) return null;
    const x = Math.abs(i.x) > 0.3 ? -Math.sign(i.x) * n.d : 0, up = i.z < -0.3, down = i.z > 0.3; // seen from behind the goal
    const key = `${x}${up}${down}`; if (key === a.last) return null; a.last = key; // held down: once is enough
    return { dive: { z: x * 2.55, y: up ? 1.95 : down ? 0.3 : x ? 1 : 1.9 } };
  }
  // Every frame: the panel, and the words that tell you what to do.
  show(n) {
    const a = this.keys, o = this.opts(); this.finger.style.display = n ? '' : 'none';
    if (n?.mine && n.set) this.panel.show({ spin: o.spin, power: a.on ? Math.max(0, a.charge) : o.power, curl: bendOf(o.spin, this.mark?.curl ?? 0, n.d) * n.d, spins: SPINS, strengths: STRENGTHS }); else this.panel.hide();
    this.panel.powers((n?.mine ? n.set : n) ? n.powers ?? [] : [], this.wild, (id) => POWER_NAMES[id] ?? 'Eight arms');
    this.off.classList.toggle('on', !!n?.mine && (n.stop || (n.set && ((this.drawing && this.long) || a.charge >= 0))));
    if (n?.mine && (n.stop || (n.set && a.charge >= 0))) return a.on ? 'Changed your mind? Press C to cancel' : 'Changed your mind? Tap Cancel';
    if (!n || (n.mine ? !n.set : !(n.set || n.run))) return '';
    if (!n.mine && n.set) return !n.live ? 'Get ready to dive' : a.on ? 'Pick a side now, or wait to see where the ball is going' : 'Tap a side now, or wait to see where the ball is going';
    return n.mine ? (a.on ? 'Arrows aim, V changes the spin. Hold Space for strength, C cancels' : 'Pick strength and spin, then draw your shot from the ball') : a.on ? 'Dive: left or right, plus up or down' : 'Tap where the ball is going';
  }
  remove() { this.finger.remove(); this.panel.remove(); this.off.remove(); }
}
