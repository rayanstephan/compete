// The shootout's screens and scoreboard. The kicking and diving controls are in src/shootout.js.
import { h, wipe } from './dom.js';
import { badge } from './badge.js';
import { Hud } from './hud.js';
import { seg } from './menus.js';
import { duel, starChoice, wildChoice } from './pick.js';
import { BEST_OF, LEVEL_NAMES } from '../sim/index.js';

export function shootout(app, el) {
  const o = app.shootOpts(), set = (k) => (v) => { app.setShoot({ [k]: v }); }, name = app.star.name, on = app.opts.star;
  duel(app, el, 'shootout', 'Shootout', [
    starChoice(app, name, () => shootout(app, el)),
    seg('Kicks', [['pens', 'Penalties'], ['free', 'Free kicks']], o.kind, set('kind')),
    on && seg('Who shoots', [['star', name], ['team', 'Whole team']], o.kicker, set('kicker')),
    on && seg('Who is in goal', [['star', name], ['team', 'Club keeper']], o.keeper, set('keeper')),
    seg('Difficulty', Object.entries(LEVEL_NAMES), app.opts.difficulty, (v) => app.set({ difficulty: v })),
    wildChoice(app),
    h('div.go', app.canPlayOnline() && h('button.mid.pals', { onclick: () => app.makeRoom(o.kind), 'aria-label': 'Play with friends' }, h('i', 'With '), 'friends'), h('button.big', { onclick: () => app.playShootout() }, 'Start'))]);
}

// One row of dots for each team: a tick for a goal, a cross for a miss.
export const dots = (kicks, now) => {
  const n = Math.max(BEST_OF, kicks.length + (now && kicks.length >= BEST_OF ? 1 : 0)), from = Math.max(0, n - BEST_OF);
  return h('span.dots', { role: 'img', 'aria-label': `${kicks.filter((k) => k.ok).length} scored from ${kicks.length}` }, Array.from({ length: BEST_OF }, (_, i) => { const k = kicks[from + i]; return h('i' + (k ? (k.ok ? '.in' : '.out') : now && from + i === kicks.length ? '.now' : ''), k ? (k.ok ? '✓' : '×') : ''); }));
};
const SAID = { goal: 'GOAL!', save: 'SAVED!', miss: 'MISSED!', post: 'OFF THE POST!', wall: 'HITS THE WALL!' };

export class ShootoutHud extends Hud {
  start(teams, kits, infoOf) {
    super.start(teams, kits, infoOf); this.el.classList.add('so');
    this.rows = teams.map((t, i) => h('div.so-row', badge(t, 26), h('i.so-kit', { style: { background: kits[i].shirt } }), h('b', t.short), this['d' + i] = h('span'), this['n' + i] = h('strong', '0')));
    this.el.querySelector('.board').replaceWith(h('div.so-board', this.rows));
  }
  hide() { super.hide(); this.el.classList.remove('so'); }
  // playing: is it your own go? With friends on your side it may be someone else's.
  results(ev, s, team, playing = true) {
    for (const e of ev) {
      const p = this.infoOf(e.p), k = this.infoOf(e.k), mine = e.team === team;
      if (e.type === 'so_result') this.yell(SAID[e.how], e.how === 'save' ? `by ${k.name}` : p.name, (e.how === 'goal') === mine ? 'good' : 'bad');
      if (e.type === 'so_turn' && !s.practice) this.yell(mine ? (e.chance === 'win' ? 'Score to win!' : e.sudden ? 'Sudden death' : playing ? 'Your kick' : 'Your side’s kick') : e.chance === 'win' ? 'Save it or lose!' : e.sudden ? 'Sudden death' : playing ? 'You’re in goal' : 'Your side is in goal', mine ? (e.chance === 'must' ? 'You must score this one' : p.name) : `against ${p.name}`);
    }
  }
  show(s, { hint = '', power = 0, label = '' }, dt) {
    for (const t of [0, 1]) { this.put('k' + t, s.kicks[t].map((k) => +k.ok).join('') + (s.turn === t && ['set', 'run', 'play'].includes(s.phase) ? '*' : ''), (v) => { wipe(this['d' + t], dots(s.kicks[t], v.endsWith('*'))); this.rows[t].classList.toggle('on', v.endsWith('*')); }); this.put('n' + t, String(s.score[t]), (v) => { this['n' + t].textContent = v; }); }
    this.put('who', label, (v) => { this.name.textContent = v; });
    this.put('p', Math.round(power * 50), (v) => { this.power.classList.toggle('on', v > 0); this.power.firstChild.style.width = v * 2 + '%'; this.power.classList.toggle('hot', v > 45); });
    this.put('h', hint, (v) => { this.hint.textContent = v; this.hint.classList.toggle('on', !!v); });
    if (this.capT > 0 && (this.capT -= dt) <= 0) this.cap.classList.remove('on');
  }
}

export function shootoutResult(app, el) {
  const s = app.match, [a, b] = app.sides, live = app.game.online, me = app.game.team, won = s.winner === me, saves = s.kicks[1 - me].filter((k) => k.how === 'save').length;
  wipe(el, h('div.panel.wide.result', h('h2', won ? 'You win the shootout!' : s.winner < 0 ? 'The shootout stopped early' : `${app.sides[1 - me].name} win the shootout`),
    h('div.score', h('div', badge(a, 60), h('strong', a.name)), h('b', `${s.score[0]} – ${s.score[1]}`), h('div', badge(b, 60), h('strong', b.name))),
    h('div.so-rows', [a, b].map((t, i) => h('div.so-long', badge(t, 28), h('b', t.short), h('span.dots', s.kicks[i].map((k) => h('i' + (k.ok ? '.in' : '.out'), { title: app.infoOf(k.by).name }, k.ok ? '✓' : '×')))))),
    h('p.note', `${live && s.people[me].length > 1 ? 'Your side' : 'You'} made ${saves === 1 ? '1 save' : saves + ' saves'}.`),
    h('div.row.end', live ? h('button.big', { onclick: () => app.toRoom() }, 'Back to the room') : [h('button.mid', { onclick: () => app.go('shootout') }, 'Change teams'), h('button.big', { onclick: () => app.playShootout() }, 'Play again')])));
}
