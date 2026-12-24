// How you take a free kick or a penalty, and how you dive for one: draw the shot and set the bar, or use the keys.
// For matches and the shootout alike. It never touches the game: it asks now() how things stand and hands back
// { kick: { z, y, power, curl, spin } } or { dive: { z, y } }, in metres on the goal line.
//   now(): { mine, set, live, asked, d, plane } or null   mine: you take it   set: it waits to be taken   live: a dive may start
//          asked: you have dived already    d: +1 or -1, the way the kick goes    plane: x of the goalkeeper
import { SPINS, STRENGTHS, bendOf, DT } from './sim/index.js';
import { KickPanel } from './ui/kickpanel.js';
import { followFinger, readStroke } from './input/swipe.js';
import { h } from './ui/dom.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const CHARGE = 0.9, AIM = 4.6; // seconds to full power, and how fast the arrow keys move the marker, m/s

export class KickControls {
  // opts(): { power, spin } as last chosen    setOpts(o): remember them    point(x, y, from, plane): a screen point on the goal line
  constructor({ hud, input, now, point, opts, setOpts }) {
    Object.assign(this, { input, now, point, opts, setOpts }); this.mark = this.want = null; this.fresh();
    this.panel = new KickPanel(hud, { onSpin: (id) => this.useSpin(id), onPower: (v) => { this.keys.on = false; this.setOpts({ power: Math.max(0.05, v) }); if (this.mark) this.mark.power = this.opts().power; } });
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline'), svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), el = (this.finger = h('div.finger')); svg.append(line); el.append(svg); hud.insertBefore(el, hud.firstChild);
    const clear = () => line.setAttribute('points', ''), aiming = () => { const n = this.now(); return n?.mine && n.set; };
    followFinger(el, {
      start: (p) => { const n = this.now(); if (!n) return; this.keys.on = false; if (!n.mine && !n.asked) { const q = this.point(p.x, p.y, null, n.plane); if (q) this.want = { dive: q }; } },
      move: (ps) => { if (!aiming()) return clear(); line.setAttribute('points', ps.map((p) => `${p.x | 0},${p.y | 0}`).join(' ')); this.stroke(ps); },
      end: (ps) => { clear(); if (!aiming()) return; const k = this.stroke(ps); if (k) this.want = { kick: k }; else this.mark = null; },
      cancel: () => { clear(); this.mark = null; },
    });
  }
  fresh() { this.want = null; this.short = false; this.keys = { z: 0, y: 1.1, charge: -1, curl: 0, wait: 0, held: true, on: this.keys?.on ?? !this.input.usedTouch }; this.mark = null; }
  useSpin(id) { this.setOpts({ spin: id }); if (this.mark) this.mark.spin = id; }
  stroke(ps) {
    const r = readStroke(ps, Math.min(innerWidth, innerHeight)), n = this.now(), q = r && this.point(r.x, r.y, r.from, null); if (!q) { this.mark = null; return null; }
    return (this.mark = { z: clamp(q.z, -6, 6), y: clamp(q.y, 0.15, 4), power: this.opts().power, curl: r.curl * n.d, spin: this.opts().spin });
  }
  // One reading per step of the game.
  read() {
    const n = this.now(), k = this.byKeys(n), w = this.want ?? k ?? {}; this.want = null;
    if (w.dive && n && !n.asked && !n.set) this.mark = w.dive;
    return w;
  }
  byKeys(n) { // keys and game controllers
    const i = this.input.read(), a = this.keys; if (i.pass) this.short = true; if (a.held) { a.held = i.shoot || i.skill; if (a.held) return null; } // still down from before
    if (i.x || i.z || i.shoot || i.skill) a.on = true; if (!a.on || !n) return null;
    if (n.mine) {
      if (!n.set) return null; const spin = this.opts().spin;
      if (i.skill && !a.skill) this.useSpin(SPINS[(SPINS.findIndex((k) => k.id === spin) + 1) % SPINS.length].id); a.skill = i.skill;
      if (i.shoot) { a.charge = a.charge < 0 ? 0 : Math.min(1, a.charge + DT / CHARGE); a.curl = clamp(a.curl + i.x * n.d * DT * 2.2, -1, 1); }
      else if (a.charge >= 0) { const kick = { z: a.z, y: a.y, power: Math.max(0.08, a.charge), curl: a.curl, spin }; a.charge = -1; return { kick }; }
      else { a.z = clamp(a.z + i.x * n.d * AIM * DT, -4, 4); a.y = clamp(a.y - i.z * AIM * 0.7 * DT, 0.2, 2.8); }
      this.mark = { z: a.z, y: a.y, power: Math.max(0, a.charge), curl: a.curl, spin: this.opts().spin }; return null;
    }
    // In goal: a direction dives that way, with a moment to add up or down. Shoot alone jumps where you stand.
    if (n.asked || !n.live) { a.wait = 0; return null; }
    if (!(Math.abs(i.x) > 0.4 || Math.abs(i.z) > 0.4 || i.shoot)) { a.wait = 0; return null; }
    if ((a.wait += DT) < 0.055) return null;
    const x = Math.abs(i.x) > 0.3 ? -Math.sign(i.x) * n.d : 0, up = i.z < -0.3, down = i.z > 0.3; // seen from behind the goal
    return { dive: { z: x * 2.55, y: up ? 1.95 : down ? 0.3 : x ? 1 : 1.9 } };
  }
  // Every frame: the panel, and the words that tell you what to do.
  show(n) {
    const a = this.keys, o = this.opts(); this.finger.style.display = n ? '' : 'none';
    if (n?.mine && n.set) this.panel.show({ spin: o.spin, power: a.on ? Math.max(0, a.charge) : o.power, curl: bendOf(o.spin, this.mark?.curl ?? 0, n.d) * n.d, spins: SPINS, strengths: STRENGTHS }); else this.panel.hide();
    if (!n || (n.mine ? !n.set : !(n.set || n.run))) return '';
    return n.mine ? (a.on ? 'Arrows aim, V changes the spin. Hold Space for strength' : 'Pick strength and spin, then draw your shot from the ball') : a.on ? 'Dive: left or right, plus up or down' : 'Tap where the ball is going';
  }
  remove() { this.finger.remove(); this.panel.el.remove(); }
}
