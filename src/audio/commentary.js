// Words for what just happened. For now they appear as a caption. The commentary thread can play a
// recorded clip for the same moment: every call carries the kind of event, the player and the text.
const pick = (a) => a[(Math.random() * a.length) | 0];
const LINES = {
  goal: ['GOAL! {p} scores!', '{p} finds the net!', 'What a finish from {p}!', '{p} makes no mistake!'],
  own: ['Off a defender and in!', 'An own goal!'],
  save: ['Great save by {p}!', '{p} keeps it out!', 'Brilliant from {p}!'],
  post: ['Off the woodwork!', 'So close! It hits the frame!'],
  miss: ['{p} just misses!', 'Inches wide from {p}!'],
  tackle: ['{p} wins it back!', 'Lovely tackle from {p}!'],
  skill: ['{p} with the skill!', 'Look at the feet of {p}!'],
};
export class Commentary {
  constructor(show) { this.show = show; this.wait = 0; }
  say(kind, player) { const text = pick(LINES[kind]).replace('{p}', player?.name ?? ''); this.show({ kind, player, text }); this.wait = 2.2; }
  onEvents(ev, info, dt) {
    this.wait -= dt;
    for (const e of ev) {
      const p = info(e.p);
      if (e.type === 'goal') this.say(e.own ? 'own' : 'goal', p);
      else if (this.wait > 0) continue;
      else if (e.type === 'save' && e.shot && e.power > 14) this.say('save', p);
      else if (e.type === 'post') this.say('post', p);
      else if (e.type === 'miss' && e.close) this.say('miss', p);
      else if (e.type === 'tackle' && Math.random() < 0.3) this.say('tackle', p);
      else if (e.type === 'skill' && p?.star && Math.random() < 0.35) this.say('skill', p);
    }
  }
}
