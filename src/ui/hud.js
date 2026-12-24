import { h, wipe } from './dom.js';
import { badge } from './badge.js';
import { KickPanel } from './kickpanel.js';
import { aimed, bendOf, clockMinute, dirOf, powerOf, SPINS, STRENGTHS, strengthOf } from '../sim/index.js';

export class Hud {
  constructor(el, onPause) { this.el = el; this.onPause = onPause; }
  start(teams, kits, infoOf) {
    this.infoOf = infoOf; const side = (t, k) => h('span.side', badge(t, 26), h('i', { style: { background: `linear-gradient(90deg, ${k.shirt} 50%, ${k.pattern === 'plain' ? k.shorts : k.shirt2} 50%)` } }), t.short);
    this.score = h('b.nums', '0 – 0'); this.clock = h('span.clock', '1′');
    this.name = h('strong'); this.stam = h('i'); this.power = h('div.power', h('i')); this.cap = h('div.caption', { role: 'status' }); this.banner = h('div.banner'); this.shout = h('div.shout'); this.flames = h('span.flames'); this.hint = h('div.hint'); this.ref = h('div.ref', { role: 'status' });
    wipe(this.el, h('div.board', side(teams[0], kits[0]), this.score, side(teams[1], kits[1]), this.clock, this.flames), h('button.pausebtn', { onclick: this.onPause, 'aria-label': 'Pause' }, h('i'), h('i')),
      h('div.who', this.name, h('div.stam', this.stam), this.power), this.cap, this.banner, this.shout, this.hint, this.ref);
    this.kick = new KickPanel(this.el, { onSpin: (id) => { this.want = id; } }); this.want = null;
    this.teams = teams; this.last = {}; this.capT = 0; this.el.classList.add('show'); this.el.classList.remove('lining');
  }
  hide() { this.el.classList.remove('show'); }
  caption({ text, time = 2.4 }) { this.cap.textContent = text; this.cap.classList.add('on'); this.capT = time + 0.2; }
  put(k, v, f) { if (this.last[k] !== v) { this.last[k] = v; f(v); } }
  // Big words in the middle for a moment. kind picks the colour.
  yell(text, small, kind = '') { this.shout.className = 'shout'; void this.shout.offsetWidth; wipe(this.shout, h('b', text), small && h('small', small)); this.shout.className = 'shout on ' + kind; clearTimeout(this.st); this.st = setTimeout(() => { this.shout.className = 'shout'; }, kind === 'fire' ? 2300 : 1500); }
  // The referee's decision: what happened, any card, and who gets the kick.
  decide(foul, ev) {
    const card = ev.find((e) => e.type === 'card'), pen = ev.some((e) => e.type === 'penalty'), by = this.infoOf(foul.p), on = this.infoOf(foul.on), team = this.teams[ev.find((e) => e.type === 'out')?.team ?? 0];
    const what = !card ? (pen ? 'Penalty!' : 'Foul!') : card.colour === 'yellow' ? 'Yellow card' : card.second ? 'Second yellow: off!' : 'Red card!';
    wipe(this.ref, card ? h('i.card.' + card.colour, card.second && h('i.card.yellow')) : h('i.arm'), h('div', h('b', what), h('strong', `${by.name} fouled ${on.name}`), h('small', `${pen ? 'Penalty' : 'Free kick'} to ${team.name}`)));
    this.ref.className = 'ref on'; clearTimeout(this.rt); this.rt = setTimeout(() => { this.ref.className = 'ref'; }, card ? 3300 : 2500);
  }
  onEvents(ev, m) {
    const foul = ev.find((e) => e.type === 'foul'); if (foul) this.decide(foul, ev);
    for (const e of ev) {
      const who = this.infoOf(e.p)?.name;
      if (e.type === 'smash') this.yell('BOOM!', '', 'hit'); else if (e.type === 'super') this.yell('SUPER SHOT!', '', 'super'); else if (e.type === 'overhead') this.yell(m.arcade ? 'OVERHEAD KICK!' : 'BICYCLE KICK!', who, 'super');
      else if (e.type === 'fire') setTimeout(() => this.yell('ON FIRE!', `${this.teams[e.team].name}: three in a row`, 'fire'), 2100);
      else if (e.type === 'offside') this.yell('Offside', who);
      else if (e.type === 'nogoal') this.yell('No goal', 'Someone else has to touch it first');
      else if (e.type === 'sub') this.yell('Substitution', `${who} comes on`);
      if (e.type === 'goal') {
        const p = this.infoOf(e.p), as = e.assist >= 0 ? this.infoOf(e.assist) : null;
        wipe(this.banner, badge(this.teams[e.team], 74), h('div', h('b', e.over ? (m.arcade ? 'OVERHEAD GOAL!' : 'BICYCLE KICK GOAL!') : e.dist > m.pitch.length * 0.25 && !m.arcade ? 'WHAT A GOAL!' : 'GOAL!'), h('strong', e.own ? 'Own goal' : `${p.n}  ${p.name}`), as && h('small', `Set up by ${as.name}`)));
        clearTimeout(this.bt); const show = () => { this.banner.classList.add('on'); this.bt = setTimeout(() => this.banner.classList.remove('on'), m.arcade ? 1500 : 3900); };
        if (m.arcade) { this.banner.classList.remove('on'); this.bt = setTimeout(show, 2200); } else show(); // in arcade the name and badge burst out of the explosion first (render/goal-sign.js)
      }
      if (e.type === 'half') { wipe(this.banner, badge(this.teams[0], 56), h('div', h('b', 'Half-time'), h('strong', `${this.teams[0].short} ${e.score[0]} – ${e.score[1]} ${this.teams[1].short}`)), badge(this.teams[1], 56)); this.banner.classList.add('on'); clearTimeout(this.bt); this.bt = setTimeout(() => this.banner.classList.remove('on'), 4000); }
    }
  }
  lining(m, c, kind) { return m.restart.go || m.restart.ran || m.restart.taker !== c.player ? '' : c.charge >= 0 ? 'Let go to shoot. Left or right bends it more' : `${kind}: aim, pick a spin, then hold Shoot`; }
  // Strength and spin for the person taking a free kick or penalty.
  choices(m, c, touch) {
    const r = m.restart, on = m.phase === 'set' && aimed(r) && r.taker === c?.player && !r.go && !r.ran;
    this.el.classList.toggle('lining', on); if (!on) { this.want = null; return this.kick.hide(); }
    this.kick.el.classList.toggle('corners', !!touch);
    this.kick.show({ spin: r.aim.spin, power: strengthOf(c), curl: bendOf(r.aim.spin, r.aim.bend, dirOf(m, r.team)) * dirOf(m, r.team), spins: SPINS, strengths: STRENGTHS });
  }
  // A tapped spin reaches the match as presses of Skill, so that it works online like any other button.
  press(m, input) {
    const a = m.phase === 'set' && m.restart?.aim; if (!this.want || !a) return input;
    if (a.spin === this.want) { this.want = null; return input; }
    this.beat = !this.beat; return { ...input, skill: this.beat };
  }
  update(m, dt, touch) {
    this.put('s', `${m.score[0]} – ${m.score[1]}`, (v) => { this.score.textContent = v; }); this.put('c', clockMinute(m) + '′', (v) => { this.clock.textContent = v; });
    const c = m.controllers[0], p = c && m.players[c.player];
    if (p) {
      const q = this.infoOf(c.player); this.put('n', `${q.n}  ${q.name}`, (v) => { this.name.textContent = v; });
      this.put('st', Math.round(p.stamina * 25), (v) => { this.stam.style.width = v * 4 + '%'; this.stam.classList.toggle('low', v < 7); });
      const ch = powerOf(m, c), k = c.key ?? ''; this.put('p', `${Math.round(ch * 50)} ${k}`, () => { this.power.classList.toggle('on', ch > 0); this.power.firstChild.style.width = ch * 100 + '%'; this.power.classList.toggle('hot', k === 'shoot' && ch > 0.88); });
    }
    this.put('f', m.arcade ? (m.fire >= 0 ? `f${m.fire}` : `s${m.streak[0]},${m.streak[1]}`) : '', () => { const t = m.fire >= 0 ? m.fire : m.streak[1] > m.streak[0] ? 1 : 0, n = m.fire >= 0 ? 3 : m.streak[t]; this.flames.className = 'flames' + (m.fire >= 0 ? ' lit' : ''); wipe(this.flames, n > 0 && [h('em', this.teams[t].short), ...[1, 2, 3].map((k) => h('i' + (k <= n ? '.on' : '')))]); });
    let t = '';
    if (m.phase === 'set' && c && m.restart.team === c.team) t = { kickoff: 'Kick-off: aim and pass', corner: 'Corner: aim, hold Pass for a longer one', throw: 'Throw-in: aim, hold Pass for a longer one', goalkick: 'Goal kick: aim, hold Pass for a longer one', penalty: this.lining(m, c, 'Penalty'), freekick: m.restart.shot ? this.lining(m, c, 'Free kick') : 'Free kick: aim and pass' }[m.restart.type];
    this.choices(m, c, touch); this.put('h', t, (v) => { this.hint.textContent = v; this.hint.className = 'hint' + (v ? ' on' : '') + (/Shoot$|more$/.test(v) ? ' up' : ''); });
    if (this.capT > 0 && (this.capT -= dt) <= 0) this.cap.classList.remove('on');
  }
}
