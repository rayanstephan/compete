// The choices for a free kick or penalty: how hard, and which spin. Used by matches and the shootout.
// It keeps no state of its own: give it plain values with show(), and it reports what is tapped.
//   const panel = new KickPanel(parent, { onSpin: (id) => {}, onPower: (0..1) => {} });   without onPower the bar only shows
//   panel.show({ spin, power, curl, spins, strengths });   curl: -1..1, + is to the right on the screen      panel.hide();
import { h, wipe } from './dom.js';

const NS = 'http://www.w3.org/2000/svg', svg = (tag, o) => { const e = document.createElementNS(NS, tag); for (const k in o) e.setAttribute(k, o[k]); return e; };
// The way of the ball seen from behind it (curls) or from the side (dip, float), ending in an arrow head.
const WAY = {
  straight: ['M16 28V7', 'M10 12l6-7 6 7'], left: ['M14 28C27 21 25 11 13 7', 'M19 3l-8 3 5 7'], right: ['M18 28C5 21 7 11 19 7', 'M13 3l8 3-5 7'],
  dip: ['M3 26C8 5 22 3 27 23', 'M20 19l7 6 3-9'], float: ['M3 25C9 10 18 9 28 10', 'M22 4l7 6-7 6'], knuckle: ['M16 29c-8-4-7-7 0-10s6-7 0-11', 'M11 12l4-7 7 4'],
};
const icon = (id) => { const e = svg('svg', { viewBox: '0 0 32 32', 'aria-hidden': 'true' }); for (const d of WAY[id] ?? WAY.straight) e.append(svg('path', { d })); return e; };

export class KickPanel {
  constructor(parent, { onSpin = null, onPower = null, onWild = null } = {}) {
    this.onSpin = onSpin; this.onWild = onWild; this.onPower = onPower; this.was = {};
    this.row = h('div.kp-spins', { role: 'group', 'aria-label': 'Spin' }); this.hint = h('div.kp-hint', { role: 'status' });
    this.fill = h('i'); this.knob = h('u'); this.marks = h('div.kp-marks'); this.said = h('b'); this.track = h('div.kp-track', this.fill, this.marks, this.knob);
    this.bar = h('div.kp-bar', onPower && { role: 'slider', tabIndex: -1, 'aria-label': 'Strength', 'aria-valuemin': 0, 'aria-valuemax': 100 }, h('span', 'Strength'), this.said, this.track);
    this.el = h('div.kickpanel', this.row, this.hint, this.bar); this.wild = h('div.kp-wild', { role: 'group', 'aria-label': 'Powers' }); parent.append(this.el, this.wild);
    if (onPower) { this.bar.classList.add('set'); this.drag(); }
  }
  drag() {
    let id = null; const at = (e) => { const r = this.track.getBoundingClientRect(), up = r.height > r.width; this.onPower(Math.min(1, Math.max(0, up ? (r.bottom - e.clientY) / r.height : (e.clientX - r.left) / r.width))); };
    this.bar.addEventListener('pointerdown', (e) => { if (id !== null || e.button > 0) return; e.preventDefault(); e.stopPropagation(); id = e.pointerId; try { this.bar.setPointerCapture(id); } catch { /* gone already */ } at(e); });
    this.bar.addEventListener('pointermove', (e) => { if (e.pointerId === id) at(e); });
    for (const k of ['pointerup', 'pointercancel']) this.bar.addEventListener(k, (e) => { if (e.pointerId === id) id = null; });
  }
  show({ spin, power = 0, curl = 0, spins, strengths }) {
    const w = this.was;
    if (w.spins !== spins) { w.spins = spins; w.spin = null; this.buttons = spins.map((s) => h('button', { 'data-spin': s.id, tabIndex: -1, onpointerdown: (e) => { e.preventDefault(); e.stopPropagation(); this.onSpin?.(s.id); } }, icon(s.id), h('span', s.label))); wipe(this.row, this.buttons); }
    if (w.strengths !== strengths) { w.strengths = strengths; w.power = null; wipe(this.marks, strengths.map((s, i) => h('s', { style: { flexGrow: (strengths[i + 1]?.from ?? 1) - s.from } }))); }
    if (w.spin !== spin) { w.spin = spin; this.buttons.forEach((b, i) => { const on = spins[i].id === spin; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); if (on) this.hint.textContent = spins[i].hint; }); }
    const p = Math.round(power * 100); if (w.power !== p) {
      w.power = p; this.el.style.setProperty('--p', p / 100); const s = strengths.findLast?.((q) => power >= q.from) ?? [...strengths].reverse().find((q) => power >= q.from) ?? strengths[0];
      this.said.textContent = s.label; this.bar.classList.toggle('hot', s === strengths[strengths.length - 1]); if (this.onPower) { this.bar.setAttribute('aria-valuenow', p); this.bar.setAttribute('aria-valuetext', s.label); }
    }
    const c = Math.round(curl * 20); if (w.curl !== c) { w.curl = c; this.el.style.setProperty('--c', c / 20); }
    this.el.classList.add('on');
  }
  // Ridiculous Mode: a button for each power that can be used now. on: the one chosen.
  powers(list, on, name) {
    const key = list.join() + '|' + on; if (this.was.wild === key) return; this.was.wild = key;
    wipe(this.wild, list.map((id) => h('button' + (id === on ? '.on' : ''), { 'data-power': id, tabIndex: -1, 'aria-pressed': String(id === on), onpointerdown: (e) => { e.preventDefault(); e.stopPropagation(); this.onWild?.(id); } }, name(id))));
  }
  remove() { this.el.remove(); this.wild.remove(); }
  hide() { this.el.classList.remove('on'); }
}
