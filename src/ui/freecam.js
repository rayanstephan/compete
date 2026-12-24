// The free camera screen, opened from the pause menu: the controls around the frozen match.
// Touch: left thumb moves, dragging anywhere else looks round, two fingers zoom. Laptop: keys, mouse and wheel.
import { h, wipe } from './dom.js';
import { FreeCam } from '../render/freecam.js';

const MOVE = { KeyW: [0, 0, 1], ArrowUp: [0, 0, 1], KeyS: [0, 0, -1], ArrowDown: [0, 0, -1], KeyA: [-1, 0, 0], ArrowLeft: [-1, 0, 0], KeyD: [1, 0, 0], ArrowRight: [1, 0, 0], KeyE: [0, 1, 0], KeyQ: [0, -1, 0] };
const R = 52;

// The camera and its controls, without a screen round them: the replay uses them too. done: what Escape does.
export function fly(app, el, done) {
  const cam = new FreeCam(app.view), off = new AbortController(), on = (t, k, f, o) => t.addEventListener(k, f, { signal: off.signal, ...o });
  const keys = new Set(), lift = { up: false, down: false }, fingers = new Map(); let stick = null, sx = 0, sz = 0, pinch = 0;
  const nub = h('i'), base = h('div.stick', nub), hint = h('p.camhint', { role: 'status' });
  const say = (touch) => { hint.textContent = touch ? 'Left thumb moves. Drag to look round. Pinch to zoom.' : 'Drag to look. WASD or arrows move, E up, Q down, Shift faster, wheel zooms.'; el.classList.toggle('keys', !touch); };
  const send = () => { let x = sx, y = +lift.up - +lift.down, z = sz; for (const k of keys) if (MOVE[k]) { x += MOVE[k][0]; y += MOVE[k][1]; z += MOVE[k][2]; } const d = Math.max(1, Math.hypot(x, z)); cam.push(x / d, Math.max(-1, Math.min(1, y)), z / d, keys.has('ShiftLeft') || keys.has('ShiftRight') || !!stick?.far); };
  const hold = (k, text) => { const b = h('button.lift', { 'aria-label': `Move ${k}` }, text), set = (v) => { lift[k] = v; b.classList.toggle('down', v); send(); };
    on(b, 'pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); b.setPointerCapture(e.pointerId); set(true); }); for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) on(b, t, () => set(false)); return b; };

  const pad = h('div.campad', base), lifts = h('div.lifts', hold('up', 'Up'), hold('down', 'Down')); say(app.input.usedTouch);

  const drop = () => { stick = null; sx = sz = 0; base.classList.remove('on', 'sprint'); base.style.left = base.style.top = nub.style.transform = ''; send(); };
  const gap = () => { const [a, b] = [...fingers.values()]; return Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)); };
  on(pad, 'touchstart', (e) => e.preventDefault(), { passive: false }); // no page zoom, no text loupe
  on(pad, 'pointerdown', (e) => {
    e.preventDefault(); pad.setPointerCapture(e.pointerId); const touch = e.pointerType !== 'mouse'; say(touch);
    const f = { id: e.pointerId, x: e.clientX, y: e.clientY, ox: e.clientX, oy: e.clientY, t: e.timeStamp };
    // Two fingers landing together, or a second one beside a finger that looks round, are a pinch.
    const fresh = stick && !stick.moved && f.t - stick.t < 250, left = touch && f.x < innerWidth * 0.45;
    const alone = !fingers.size || (fingers.size === 1 && f.t - [...fingers.values()][0].t > 250);
    if (fresh) { fingers.set(stick.id, stick); drop(); } else if (left && !stick && alone) { stick = f; base.style.left = f.x + 'px'; base.style.top = f.y + 'px'; base.classList.add('on'); return; }
    if (fingers.size < 2) fingers.set(f.id, f); if (fingers.size === 2) pinch = gap();
  });
  on(pad, 'pointermove', (e) => {
    if (stick && e.pointerId === stick.id) {
      const x = e.clientX - stick.ox, y = e.clientY - stick.oy, d = Math.hypot(x, y), k = d > 7 ? Math.min(1, d / R) / d : 0; stick.moved ||= d > 12; stick.x = e.clientX; stick.y = e.clientY;
      sx = x * k; sz = -y * k; stick.far = d > R * 1.3; base.classList.toggle('sprint', stick.far); const n = Math.min(1, (R * 1.2) / (d || 1)); nub.style.transform = `translate(${x * n * 0.8}px,${y * n * 0.8}px)`; return send();
    }
    const f = fingers.get(e.pointerId); if (!f) return; const dx = e.clientX - f.x, dy = e.clientY - f.y; f.x = e.clientX; f.y = e.clientY;
    if (fingers.size === 2) { const g = gap(); cam.zoomBy(g / pinch); pinch = g; } else cam.turn(dx, dy);
  });
  const up = (e) => { if (stick?.id === e.pointerId) drop(); fingers.delete(e.pointerId); };
  for (const t of ['pointerup', 'pointercancel']) on(pad, t, up);
  on(el, 'wheel', (e) => { e.preventDefault(); cam.zoomBy(Math.exp(-Math.max(-120, Math.min(120, e.deltaY * (e.deltaMode ? 30 : 1))) * 0.002)); }, { passive: false });
  on(window, 'keydown', (e) => {
    if (e.metaKey || e.ctrlKey) return; if (e.code === 'Escape' || e.code === 'KeyP') { if (!done) return; e.preventDefault(); return e.repeat || done(); }
    if (e.code === 'KeyF') return cam.findBall(); if (!MOVE[e.code] && !e.code.startsWith('Shift')) return;
    e.preventDefault(); if (!e.repeat) { say(false); keys.add(e.code); send(); }
  });
  on(window, 'keyup', (e) => { if (keys.delete(e.code)) send(); });
  on(window, 'blur', () => { keys.clear(); lift.up = lift.down = false; fingers.clear(); drop(); });
  return { cam, pad, lifts, hint, close() { off.abort(); cam.close(); } };
}

export function camera(app, el) {
  const sharp = [app.ratio, app.dropped]; // a slow moment here must not blur the match afterwards
  const done = () => { f.close(); [app.ratio, app.dropped] = sharp; app.resize(); document.body.classList.remove('freecam'); app.go('pause'); }, f = fly(app, el, done);
  document.body.classList.add('freecam');
  wipe(el, f.pad, h('div.camtop', h('button.mid', { onclick: () => f.cam.findBall() }, 'Find the ball'), h('button.big', { onclick: done }, 'Done')), f.lifts, f.hint);
}
