// Turns keyboard, touch and gamepad into the small input object the match understands.
import { emptyInput } from '../sim/index.js';

export const KEYS = {
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  ShiftLeft: 'sprint', ShiftRight: 'sprint',
  KeyJ: 'pass', KeyZ: 'pass', KeyK: 'shoot', KeyX: 'shoot', Space: 'shoot', KeyL: 'through', KeyC: 'through', KeyI: 'skill', KeyV: 'skill', KeyU: 'cross', KeyB: 'cross',
};
const BUTTONS = ['pass', 'through', 'shoot', 'skill', 'cross', 'sprint'];

// The match counts +x as screen right, as seen from the side. Looking along the pitch (d: +1 or -1, view.heading) up the screen is d along x.
export const turned = (i, d) => { if (d) [i.x, i.z] = [-i.z * d || 0, i.x * d || 0]; return i; };

export class Input {
  constructor(layer) {
    this.held = {}; this.tapped = {}; this.stick = { x: 0, z: 0, far: false }; this.touch = {}; this.active = false; this.onPause = () => {}; this.usedTouch = matchMedia('(pointer: coarse)').matches;
    addEventListener('keydown', (e) => {
      if (!this.active) return;
      if (e.code === 'Escape' || e.code === 'KeyP') { if (!e.repeat) this.onPause(); return e.preventDefault(); }
      const k = KEYS[e.code]; if (!k || e.metaKey || e.ctrlKey) return;
      e.preventDefault(); if (!e.repeat) { this.held[k] = true; this.tapped[k] = true; this.setTouch(false); }
    });
    addEventListener('keyup', (e) => { const k = KEYS[e.code]; if (k) this.held[k] = false; });
    addEventListener('blur', () => this.clear());
    this.layer = layer; this.buildTouch();
  }
  setTouch(on) { if (this.usedTouch !== on) { this.usedTouch = on; this.layer.classList.toggle('show', on && this.active); } }
  setActive(on) { this.active = on; this.clear(); this.layer.classList.toggle('show', on && this.usedTouch); }
  clear() { this.held = {}; this.tapped = {}; this.touch = {}; this.rolled = null; this.stick = { x: 0, z: 0, far: false }; this.stickId = null; this.base?.classList.remove('on'); this.btns && Object.values(this.btns).forEach((b) => b.classList.remove('down')); }

  buildTouch() {
    const L = this.layer;
    L.innerHTML = '<div class="stickzone"><div class="stick"><i></i></div></div><div class="pads"></div>';
    const zone = L.querySelector('.stickzone'), base = (this.base = L.querySelector('.stick')), nub = base.querySelector('i'), pads = L.querySelector('.pads');
    let ox = 0, oy = 0; const R = 52;
    zone.addEventListener('pointerdown', (e) => {
      if (this.stickId != null) return; e.preventDefault(); this.stickId = e.pointerId; zone.setPointerCapture(e.pointerId);
      ox = e.clientX; oy = e.clientY; base.style.left = ox + 'px'; base.style.top = oy + 'px'; base.classList.add('on'); nub.style.transform = '';
    });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.stickId) return; e.preventDefault();
      let x = e.clientX - ox, y = e.clientY - oy; const d = Math.hypot(x, y);
      if (d > R * 1.5) { ox += x * (1 - (R * 1.5) / d); oy += y * (1 - (R * 1.5) / d); base.style.left = ox + 'px'; base.style.top = oy + 'px'; x = e.clientX - ox; y = e.clientY - oy; } // the stick follows a wandering thumb
      const n = Math.min(1, d / R), k = d > 7 ? n / Math.max(d, 1) : 0;
      this.stick = { x: x * k, z: y * k, far: d > R * 1.18 }; base.classList.toggle('sprint', this.stick.far);
      nub.style.transform = `translate(${x * 0.8}px,${y * 0.8}px)`;
    });
    const end = (e) => { if (e.pointerId !== this.stickId) return; this.stickId = null; this.stick = { x: 0, z: 0, far: false }; base.classList.remove('on', 'sprint'); };
    zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end);
    this.btns = {};
    for (const k of BUTTONS) {
      const b = document.createElement('div'); b.className = 'pad ' + k; b.innerHTML = '<b></b>'; pads.append(b); this.btns[k] = b;
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); this.touch[k] = true; this.tapped[k] = true; b.classList.add('down'); });
      // Slide the thumb from Shoot on to Skill, Through or Pass to change the shot while it charges.
      if (k === 'shoot') b.addEventListener('pointermove', (e) => { if (!this.touch.shoot) return; const o = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.pad'), q = BUTTONS.find((n) => this.btns[n] === o); if (q && q !== 'shoot' && q !== 'cross' && q !== 'sprint' && this.slid !== q) { this.slid = q; this.tapped[q] = true; o.classList.add('down'); setTimeout(() => o.classList.remove('down'), 160); } });
      // One thumb can sprint and shoot: slide it from Sprint on to another button and that one is held too, until the thumb leaves it.
      if (k === 'sprint') b.addEventListener('pointermove', (e) => { if (!this.touch.sprint) return; const o = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.pad'); this.roll(BUTTONS.find((n) => n !== 'sprint' && this.btns[n] === o) ?? null); });
      const up = (e) => { e.preventDefault(); this.touch[k] = false; if (k === 'shoot') this.slid = null; if (k === 'sprint') this.roll(null); b.classList.remove('down'); };
      b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
    }
    addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') this.setTouch(true); }, true);
    this.label(true);
  }
  // The button the sprinting thumb has slid on to, or null.
  roll(k) {
    if (this.rolled === k) return; const was = this.rolled; this.rolled = k;
    if (was) { this.touch[was] = false; this.btns[was].classList.remove('down'); }
    if (k) { this.touch[k] = true; this.tapped[k] = true; this.btns[k].classList.add('down'); }
  }
  // A ring round the button being held fills up with its strength.
  power(key, v) {
    if (this.ringed && this.ringed !== key) this.btns[this.ringed].style.setProperty('--power', 0);
    this.ringed = key; if (key) this.btns[key].style.setProperty('--power', v.toFixed(2));
  }
  // The Cross button is only there when it can be used. canCross: ball out wide near their goal.
  crossing(on) { if (this.wide === on) return; this.wide = on; this.layer.classList.toggle('wide', on); if (!on) { this.touch.cross = false; this.btns.cross.classList.remove('down'); } }
  label(attack, arcade = false) {
    if (this.attack === attack && this.arcade === arcade) return; this.attack = attack; this.arcade = arcade;
    const t = attack ? { pass: 'Pass', through: arcade ? 'Lob' : 'Through', shoot: 'Shoot', skill: 'Skill', cross: 'Cross', sprint: 'Sprint' } : { cross: 'Cross', sprint: 'Sprint', pass: 'Switch', through: arcade ? 'Smash' : 'Slide', shoot: 'Tackle', skill: arcade ? 'Smash' : 'Slide' };
    for (const k of BUTTONS) this.btns[k].firstChild.textContent = t[k];
    this.layer.classList.toggle('defend', !attack);
  }

  read() {
    const o = emptyInput(), h = this.held;
    o.x = (h.right ? 1 : 0) - (h.left ? 1 : 0); o.z = (h.down ? 1 : 0) - (h.up ? 1 : 0);
    if (o.x && o.z) { o.x *= Math.SQRT1_2; o.z *= Math.SQRT1_2; }
    if (this.stickId != null) { o.x = this.stick.x; o.z = this.stick.z; }
    o.sprint = !!h.sprint || this.stick.far;
    for (const k of BUTTONS) o[k] ||= !!h[k] || !!this.touch[k];
    const g = navigator.getGamepads?.().find?.((p) => p?.connected && p.mapping === 'standard');
    if (g) {
      if (Math.hypot(g.axes[0], g.axes[1]) > 0.2) { o.x = g.axes[0]; o.z = g.axes[1]; }
      const d = (i) => g.buttons[i]?.pressed; o.pass ||= d(0); o.shoot ||= d(1) || d(2); o.through ||= d(3); o.skill ||= d(4); o.sprint ||= d(5) || d(7); o.cross ||= d(6);
    }
    // A tap that began and ended between two steps still counts.
    for (const k of BUTTONS) if (this.tapped[k]) { o[k] = true; }
    this.tapped = {};
    return o;
  }
}

// iPhone and iPad zoom on fast double taps and pinches even when told not to. Stop both.
export function stopZoom() {
  const no = (e) => e.preventDefault(), opt = { passive: false };
  for (const t of ['gesturestart', 'gesturechange', 'gestureend', 'dblclick']) document.addEventListener(t, no, opt);
  document.addEventListener('touchmove', (e) => { if (e.touches.length > 1) e.preventDefault(); }, opt);
  let last = 0, sx = 0, sy = 0;
  document.addEventListener('touchstart', (e) => { sx = e.changedTouches[0].clientX; sy = e.changedTouches[0].clientY; if (e.target.closest?.('#touch, canvas')) e.preventDefault(); }, opt);
  document.addEventListener('touchend', (e) => {
    const now = Date.now(), fast = now - last < 400, t = e.changedTouches[0], moved = Math.hypot(t.clientX - sx, t.clientY - sy) > 10; last = now;
    if (!fast || moved || !e.cancelable) return;
    if (e.target.closest?.('input, select')) return;
    e.preventDefault(); // cancels the zoom, and the click with it, so press the button ourselves
    e.target.closest?.('button, a, [data-tap]')?.click();
  }, opt);
}
