import { h, wipe } from './dom.js';
import { badge } from './badge.js';
import { clockMinute, CHARGE_TIME } from '../sim/index.js';

export class Hud {
  constructor(el, onPause) { this.el = el; this.onPause = onPause; }
  start(teams, kits, infoOf) {
    this.infoOf = infoOf; const side = (t, k) => h('span.side', h('i', { style: { background: `linear-gradient(90deg, ${k.shirt} 50%, ${k.pattern === 'plain' ? k.shorts : k.shirt2} 50%)` } }), t.short);
    this.score = h('b.nums', '0 – 0'); this.clock = h('span.clock', '1′');
    this.name = h('strong'); this.stam = h('i'); this.power = h('div.power', h('i')); this.cap = h('div.caption', { role: 'status' }); this.banner = h('div.banner'); this.hint = h('div.hint');
    wipe(this.el, h('div.board', side(teams[0], kits[0]), this.score, side(teams[1], kits[1]), this.clock), h('button.pausebtn', { onclick: this.onPause, 'aria-label': 'Pause' }, h('i'), h('i')),
      h('div.who', this.name, h('div.stam', this.stam), this.power), this.cap, this.banner, this.hint);
    this.teams = teams; this.last = {}; this.capT = 0; this.el.classList.add('show');
  }
  hide() { this.el.classList.remove('show'); }
  caption({ text, time = 2.4 }) { this.cap.textContent = text; this.cap.classList.add('on'); this.capT = time + 0.2; }
  put(k, v, f) { if (this.last[k] !== v) { this.last[k] = v; f(v); } }
  onEvents(ev, m) {
    for (const e of ev) {
      if (e.type === 'goal') {
        const p = this.infoOf(e.p), as = e.assist >= 0 ? this.infoOf(e.assist) : null;
        wipe(this.banner, badge(this.teams[e.team], 74), h('div', h('b', 'GOAL!'), h('strong', e.own ? 'Own goal' : `${p.n}  ${p.name}`), as && h('small', `Set up by ${as.name}`)));
        this.banner.classList.add('on'); clearTimeout(this.bt); this.bt = setTimeout(() => this.banner.classList.remove('on'), 3900);
      }
      if (e.type === 'half') { wipe(this.banner, h('div', h('b', 'Half-time'), h('strong', `${this.teams[0].short} ${e.score[0]} – ${e.score[1]} ${this.teams[1].short}`))); this.banner.classList.add('on'); clearTimeout(this.bt); this.bt = setTimeout(() => this.banner.classList.remove('on'), 4000); }
    }
  }
  update(m, dt, touch) {
    this.put('s', `${m.score[0]} – ${m.score[1]}`, (v) => { this.score.textContent = v; }); this.put('c', clockMinute(m) + '′', (v) => { this.clock.textContent = v; });
    const c = m.controllers[0], p = c && m.players[c.player];
    if (p) {
      const q = this.infoOf(c.player); this.put('n', `${q.n}  ${q.name}`, (v) => { this.name.textContent = v; });
      this.put('st', Math.round(p.stamina * 25), (v) => { this.stam.style.width = v * 4 + '%'; this.stam.classList.toggle('low', v < 7); });
      const ch = c.charge >= 0 ? Math.min(1, c.charge / CHARGE_TIME) : 0; this.put('p', Math.round(ch * 50), (v) => { this.power.classList.toggle('on', v > 0); this.power.firstChild.style.width = v * 2 + '%'; this.power.classList.toggle('hot', v > 43); });
    }
    let t = '';
    if (m.phase === 'set' && c && m.restart.team === c.team) t = { kickoff: 'Kick-off: aim and pass', corner: 'Corner: aim and pass', throw: 'Throw-in: aim and pass', kickin: 'Kick-in: aim and pass', goalkick: 'Goal kick: aim and pass' }[m.restart.type];
    this.put('h', t, (v) => { this.hint.textContent = v; this.hint.classList.toggle('on', !!v); });
    if (this.capT > 0 && (this.capT -= dt) <= 0) this.cap.classList.remove('on');
  }
}
