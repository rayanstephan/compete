// What the commentator says in a shootout. Uses the voice and lines of commentary.js; the so_ and star_ kinds are in
// tools/voice/script.json. A kind that has not been recorded is left out, or replaced by an ordinary one.
const isPeter = (p) => !!p?.star && p.name.trim().toLowerCase() === 'peter';
const chance = (x) => Math.random() < x;

export class ShootoutTalk {
  constructor(talk) { this.t = talk; }
  has(kind) { return !!this.t.voice.lines?.[kind]; }
  pick(...kinds) { return kinds.find((k) => k && this.has(k)); }
  async start(teams, kind) {
    const t = this.t; t.reset(); t.voice.stop(); t.teams = teams; const run = (t.run = {});
    await t.voice.load(teams.map((x) => x.id)); if (run !== t.run || !t.quiet) return;
    t.call([this.pick(kind === 'free' ? 'so_free' : 'so_intro', 'welcome')], 3);
  }
  onEvents(ev, info, dt) {
    const t = this.t; t.busy -= dt; this.wait = (this.wait ?? 0) - dt;
    if (this.next && t.quiet && (this.next.t -= dt) <= 0) { const { parts, level } = this.next; this.next = null; t.call(parts, level); }
    for (const e of ev) {
      const p = info(e.p), k = info(e.k);
      if (e.type === 'so_turn') {
        this.next = null; const big = e.sudden && this.has('so_sudden') ? 'so_sudden' : e.chance && this.pick(e.chance === 'win' ? 'so_win' : 'so_must');
        const who = isPeter(p) ? [this.pick('star_step', 'star_ball')] : t.name(p, false) ? [t.name(p, false), this.pick('so_step')] : [];
        if (!e.first) t.call(big ? [big] : who, 3);
      } else if (e.type === 'post') t.call(['post'], 7);
      else if (e.type === 'so_result') this.result(e, p, k);
    }
  }
  result(e, p, k) {
    const t = this.t;
    if (e.how === 'goal') t.call(['goal', isPeter(p) ? 'star_goal' : t.name(p, true), !isPeter(p) && chance(0.7) ? this.pick('so_scored', 'goal_after') : null], 9);
    else if (e.how === 'save') t.call(isPeter(k) && this.has('star_keep') ? ['star_keep'] : isPeter(k) && this.has('star_save') ? ['star_save'] : [t.name(k, true), 'save'], 9);
    else if (e.how === 'wall') t.call([this.pick('so_wall', 'miss')], 8);
    else if (e.how === 'miss') t.call([this.pick('miss')], 8);
    if (e.winner >= 0) this.next = { t: 0.2, level: 10, parts: [this.pick('so_won', 'full'), t.team(e.winner, 'win')] };
  }
}
