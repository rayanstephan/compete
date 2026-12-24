// The replay screen, opened from the pause menu: the last half minute again, with the free camera whenever you want it.
import { h, wipe } from './dom.js';
import { fly } from './freecam.js';

const SPEEDS = [[1, 'Normal'], [0.5, 'Slow'], [0.2, 'Slower']];

export function replay(app, el) {
  const tape = app.view.tape, off = new AbortController(), sharp = [app.ratio, app.dropped]; let cam = null, held = false, was = false;
  tape.open(); document.body.classList.add('freecam');
  const done = () => { off.abort(); cam?.close(); tape.close(); [app.ratio, app.dropped] = sharp; app.resize(); document.body.classList.remove('freecam'); app.go('pause'); };
  const run = (on) => { if (on && tape.t >= tape.end - 0.05) tape.seek(tape.start); tape.running = on; };
  const play = h('button.playbtn', { onclick: () => run(!tape.running) }, h('i'));
  const bar = h('input', { type: 'range', min: 0, max: 1000, step: 1, 'aria-label': 'Moment in the replay' }), rail = h('div.rail', bar, tape.goals.map((t) => h('span.goalmark', { style: { left: ((t - tape.start) / tape.length) * 100 + '%' } }, 'Goal')));
  const let_go = () => { if (!held) return; held = false; tape.running = was && tape.t < tape.end - 0.05; };
  bar.addEventListener('input', () => { if (!held) { held = true; was = tape.running; tape.running = false; } tape.seek(tape.start + (bar.value / 1000) * tape.length); });
  for (const t of ['change', 'pointerup', 'pointercancel']) bar.addEventListener(t, let_go);
  const speeds = SPEEDS.map(([k, t]) => h('button', { onclick: () => { tape.speed = k; speeds.forEach(mark); } }, t)), mark = (b, i) => { const on = tape.speed === SPEEDS[i][0]; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }; speeds.forEach(mark);
  const bottom = h('div.deck', play, rail, h('div.speeds', { role: 'group', 'aria-label': 'Speed' }, speeds));

  // The screen, with or without the free camera's controls.
  const show = () => {
    const follow = cam && h('button.mid', { onclick: () => { cam.cam.follow = !cam.cam.follow; if (cam.cam.follow) cam.cam.findBall(); paint(); } }, 'Follow ball'), paint = () => { follow.classList.toggle('on', cam.cam.follow); follow.setAttribute('aria-pressed', String(cam.cam.follow)); }; if (follow) paint();
    wipe(el, cam?.pad, h('b.replaytag', 'Replay'), h('div.camtop', follow, h('button.mid', { onclick: swap }, cam ? 'Match camera' : 'Free camera'), h('button.big', { onclick: done }, 'Done')), cam?.lifts, cam?.hint, bottom);
  };
  const swap = () => { if (cam) { cam.close(); cam = null; } else { cam = fly(app, el, null); cam.cam.follow = true; } show(); };
  show();

  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey) return; const k = e.code;
    if (k === 'Escape' || k === 'KeyP') { e.preventDefault(); if (!e.repeat) done(); } else if (k === 'Space') { e.preventDefault(); if (!e.repeat) run(!tape.running); }
    else if (k === 'KeyC') swap(); else if (!cam && (k === 'ArrowLeft' || k === 'ArrowRight')) { e.preventDefault(); tape.seek(tape.t + (k === 'ArrowLeft' ? -1 : 1)); }
  }, { signal: off.signal });
  addEventListener('keyup', (e) => { if (e.code === 'Space') e.preventDefault(); }, { signal: off.signal }); // or it would also press a focused button

  let on = null;
  const follow = () => { if (off.signal.aborted) return; requestAnimationFrame(follow); if (!held) bar.value = ((tape.t - tape.start) / tape.length) * 1000; if (on !== tape.running && !held) { on = tape.running; play.classList.toggle('playing', on); play.setAttribute('aria-label', on ? 'Pause the replay' : 'Play the replay'); } };
  follow();
}
