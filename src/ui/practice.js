// The practice screen: a new ball, a goalkeeper if you want one, and the list of moves. Each move lights up when you do it.
import { h, wipe } from './dom.js';
import { Hud } from './hud.js';
import { feedCue } from '../sim/index.js';

// What you can practise: id (alone, a key of FEEDS in sim/practice.js, or a kind of shootout) and name.
export const DRILLS = [['alone', 'On your own'], ['header', 'Headers'], ['bicycle', 'Bicycle kicks'], ['volley', 'Volleys'], ['free', 'Free kicks'], ['pens', 'Penalties']];
export const drills = (now, pick) => h('div.drills', { role: 'group', 'aria-label': 'What to practise' }, DRILLS.map(([id, name], i) => h('button' + (id === now ? '.on' : ''), { 'aria-pressed': String(id === now), onclick: (e) => { e.currentTarget.blur(); pick(id); } }, name, h('kbd', i + 1))));
const TIPS = { header: 'Headers: hold Shoot as the ball comes to you', bicycle: 'Bicycle kicks: hold Shoot while the ball is high', volley: 'Volleys: hold Shoot as the ball comes to you' };

// id, name, on a touch screen, on a keyboard
const MOVES = [
  ['pass', 'Pass', 'Pass, hold for longer', 'J, hold for longer'], ['lob', 'Lob', 'Lob, hold for longer', 'L, hold for longer'], ['shot', 'Shot', 'Hold Shoot, let go', 'Hold K, let go'],
  ['curl', 'Curler', 'Hold Shoot, slide to Skill', 'Hold K, press I'], ['chip', 'Chip', 'Hold Shoot, slide to Lob', 'Hold K, press L'], ['fake', 'Fake shot', 'Hold Shoot, slide to Pass', 'Hold K, press J'],
  ['header', 'Header', 'High ball, then Shoot', 'High ball, then K'], ['bicycle', 'Bicycle kick', 'Back to goal, high ball, Shoot', 'Back to goal, high ball, K'], ['volley', 'Volley', 'Shoot before it lands', 'K before it lands'],
  ['stepover', 'Step-over', 'Run, then Skill', 'Run, then I'], ['cut', 'Cut', 'Stick sideways + Skill', 'Turn sideways + I'], ['elastico', 'Elastico', 'Sprint, sideways + Skill', 'Sprint, sideways + I'],
  ['roulette', 'Spin', 'Stick back + Skill', 'Turn back + I'], ['rainbow', 'Rainbow flick', 'Skill twice, fast', 'I twice, fast'],
];
const NAMES = Object.fromEntries(MOVES.map(([id, name]) => [id, name]));
const moveOf = (e) => (e.type === 'skill' ? e.kind : e.type === 'shot' ? (e.header ? 'header' : e.over ? 'bicycle' : e.volley ? 'volley' : e.style ?? 'shot') : e.type === 'pass' && e.p === 0 ? (e.lob ? 'lob' : 'pass') : null);

export class PracticeHud extends Hud {
  constructor(el, onPause, act, pick, onView) { super(el, onPause, onView); this.act = act; this.pick = pick; }
  start(teams, kits, infoOf) {
    super.start(teams, kits, infoOf); this.el.classList.add('practice');
    const b = (what, key) => { const t = h('span'), e = h('button.tool.' + what, { onclick: () => { this.act(what); e.blur(); } }, t, h('kbd', key)); this[what + 'Text'] = t; return e; };
    this.el.querySelector('.board').replaceWith(h('div.trainbar', h('strong', 'Practice'), b('ball', 'N'), b('keeper', 'G'), b('moves', 'H'), (this.tally = h('span.tally'))), (this.tabs = drills('alone', this.pick)), (this.cue = h('div.cue', 'Shoot!'))); this.ballText.textContent = 'New ball';
    this.rows = {}; this.list = h('div.movelist', { 'aria-label': 'Moves' }); this.el.append(this.list); this.lit = {};
  }
  hide() { super.hide(); this.el.classList.remove('practice', 'keys', 'drilling'); }
  drill(id) { this.el.classList.toggle('drilling', id !== 'alone'); const t = drills(id, this.pick); this.tabs.replaceWith(t); this.tabs = t; }
  moves(on) { this.list.classList.toggle('on', on); this.movesText.textContent = on ? 'Hide moves' : 'Moves'; }
  onEvents(ev) {
    for (const e of ev) {
      if (e.type === 'scored') this.yell('GOAL!', '', 'good');
      const id = moveOf(e); if (!id) continue;
      const row = this.rows[id]; if (row) { row.classList.add('did'); clearTimeout(this.lit[id]); this.lit[id] = setTimeout(() => row.classList.remove('did'), 1300); }
      if (e.type === 'skill' || ['curl', 'chip', 'header', 'bicycle', 'volley'].includes(id)) this.yell(NAMES[id]);
    }
  }
  update(m, dt, touch) {
    super.update(m, dt);
    this.put('keeper', m.players[1].off, (off) => { this.keeperText.textContent = off ? 'Add keeper' : 'Remove keeper'; });
    const w = m.practice; this.put('tally', w.tries ? `Goals ${w.goals} of ${w.tries}` : '', (t) => { this.tally.textContent = t; });
    this.put('cue', feedCue(m), (on) => { this.cue.classList.toggle('on', on); });
    this.put('tip', w.feed && m.ball.owner === 0 && w.stage === 'after' && w.t > 2.5 ? 'Shoot, or press New ball' : w.feed && w.tries < 4 ? TIPS[w.feed] : '', (t) => { this.hint.textContent = t; this.hint.className = 'hint' + (t ? ' on' : ''); });
    this.put('how', !!touch, (t) => { this.el.classList.toggle('keys', !t); wipe(this.list, MOVES.map(([id, name, a, b]) => (this.rows[id] = h('div', h('b', name), h('span', t ? a : b))))); });
  }
}
