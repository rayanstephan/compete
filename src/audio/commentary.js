// The commentator. Turns match events into recorded speech and a caption with the same words.
// The recordings are in data/voice, in a folder for each voice: small files with the lines, and one file per club with its players' names.
// A call is a list of parts played one after another, such as a goal shout, the scorer's name and a line about the finish.
// A club without a recording gets the same match, only without its names.
// To change what is said or how a name sounds, see tools/voice/README.md.
import { clockMinute, dirOf } from '../sim/index.js';
import { Voice } from './voice.js';
const LATE = 80; // the minute from which "not long left" fits
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const chance = (x) => Math.random() < x;
const isPeter = (p) => !!p?.star && p.name.trim().toLowerCase() === 'peter'; // his own lines say his name, so they only fit while the star is called that
const scoreline = (s) => `score_${Math.max(...s)}_${Math.min(...s)}`;

export class Commentary {
  constructor(show, sound, who) { this.show = show; this.voice = new Voice(sound, who); this.bags = {}; this.reset(); }
  reset() { this.wait = 0; this.busy = 0; this.level = 0; this.idle = 0; this.after = null; this.goals = []; this.lastName = -1; this.saidLate = false; this.phase = null; }

  // Changes the commentator, also in the middle of a match, and lets him say something.
  async use(who) {
    this.stop(); this.voice.use(who); const v = this.voice, { files } = v; this.bags = {}; await v.load(this.run ? this.teams.map((t) => t.id) : []);
    if (files === v.files && v.lines) v.play(['goal', 'goal_after'].map((k) => this.line(k)), 1);
  }
  // --- a match begins and ends
  async start(teams, lineups) {
    this.reset(); this.voice.stop(); this.teams = teams; const run = (this.run = {});
    await this.voice.load(teams.map((t) => t.id)); if (run !== this.run || !this.quiet) return;
    this.call([lineups.flat().some(isPeter) ? 'star_intro' : 'welcome', ...(this.team(1, 'name') ? [this.team(0, 'name'), 'against', this.team(1, 'name')] : [])], 1);
  }
  get quiet() { return this.busy <= 0; }
  stop() { this.voice.stop(); this.busy = 0; }
  end() { this.run = null; this.stop(); }

  // --- saying things
  line(kind) { // the next line of a kind, in a shuffled order so that none repeats too soon
    const all = this.voice.lines?.[kind]; if (!all) { if (!this.voice.lines) this.voice.job('lines.json'); return null; }
    const b = (this.bags[kind] ??= { left: [], last: -1 });
    if (!b.left.length) b.left = all.map((_, i) => i).filter((i) => all.length === 1 || i !== b.last);
    const file = (i) => 'lines-' + all[i][3], heard = (l) => l.filter((i) => this.voice.has(file(i))); let from = heard(b.left); // while some recordings are missing, use the ones that are here
    if (!from.length) from = heard(all.map((_, i) => i)); if (!from.length) from = b.left;
    b.last = from[(Math.random() * from.length) | 0]; b.left = b.left.filter((i) => i !== b.last); const [s, d, text] = all[b.last]; return { file: file(b.last), s, d, text };
  }
  team(side, kind) { const id = this.teams[side].id, c = this.voice.teams[id]?.team[kind]; return c && { file: id, s: c[0], d: c[1], text: c[2] }; }
  name(p, loud) {
    const c = p && this.voice.teams[p.team]?.names[`${p.n}-${p.name}`]; if (!c) return null;
    return { file: p.team, s: c[loud ? 2 : 0], d: c[loud ? 3 : 1], text: p.name + (loud ? '!' : '.') };
  }
  // A bigger moment (level) cuts off a smaller one. Nothing waits in a queue: late commentary is wrong commentary.
  call(parts, level, caption = true) {
    if (!this.quiet && level <= this.level) return;
    const clips = parts.map((p) => (typeof p === 'string' ? this.line(p) : p)).filter(Boolean); if (!clips.length) return;
    // A goal shout waits a moment, so that the roar lands first and the shout rides on it.
    this.busy = this.voice.play(clips, Math.min(1, level / 6), parts[0] === 'goal' ? 0.35 : 0); this.level = level; this.idle = 0;
    if (caption) this.show({ text: clips.map((c) => c.text).join(' '), time: this.busy });
  }
  // Peter has lines of his own. Everyone else gets their name and a general line.
  about(p, kind, level, { loud = true, last = false } = {}) {
    if (isPeter(p) && this.voice.lines?.['star_' + kind]) return this.call(['star_' + kind], level);
    const n = this.name(p, loud); this.call(last ? [kind, n] : [n, kind], level);
  }

  goal(e, p, m) {
    const score = e.score ?? m.score, total = score[0] + score[1], lead = score[e.team] - score[1 - e.team], far = e.dist > 24;
    // What the goal means, for when the shouting is over.
    this.after = { t: 0, parts: [lead === 1 ? this.team(e.team, 'lead') : lead === 0 ? this.team(e.team, 'level') : null, scoreline(score)] };
    if (e.own) return this.call(['own'], 9);
    const n = this.goals.push(p) && this.goals.filter((q) => q?.id === p?.id).length, how = e.over ? 'goal_over' : far ? 'goal_long' : null, helper = e.assist >= 0 ? this.info(e.assist) : null;
    if (isPeter(p)) return this.call(['goal', n === 2 ? 'star_two' : n === 3 ? 'star_hat' : 'star_goal', how], 9);
    const why = n === 3 ? 'goal_hat' : how ?? (isPeter(helper) ? 'star_assist' : n === 2 ? 'goal_two' : clockMinute(m) >= LATE && Math.abs(lead) <= 1 ? 'goal_late' : lead > 3 ? 'goal_many' : total === 1 && clockMinute(m) >= 30 && chance(0.6) ? 'goal_first' : 'goal_after');
    this.call(['goal', this.name(p, true), why], 9);
  }

  onEvents(ev, info, dt, m) {
    this.info = info; this.busy -= dt; this.wait -= dt; this.idle = this.quiet ? this.idle + dt : 0; // idle: seconds of silence
    for (const e of ev) this.on(e, info(e.p), m);
    if (this.after && this.quiet && (this.after.t += dt) > 0.35) { const { parts } = this.after; this.after = null; this.call(parts, 2); }
    if (this.phase === 'half' && m.phase !== 'half') this.call(['second'], 2);
    this.phase = m.phase; if (m.phase !== 'play' || !this.quiet) return;
    if (!this.saidLate && clockMinute(m) >= LATE) { this.saidLate = true; this.call(['late'], 2); }
    else if (this.idle > 6) this.call([Math.abs(m.ball.x) > m.pitch.length * 0.3 ? 'pressure' : 'patient'], 1);
  }
  on(e, p, m) {
    switch (e.type) {
      case 'goal': return this.goal(e, p, m);
      case 'post': return this.call(['post'], 7);
      case 'save': return e.shot && e.power > 14 && this.about(p, 'save', 6);
      case 'miss': return e.close ? this.about(p, 'miss', 5, { last: true }) : chance(0.4) && this.call(['wild'], 3);
      case 'shot': return !e.header && (p?.star || e.power > 0.55) && this.about(p, 'shot', 4);
      case 'super': case 'overhead': return this.about(p, e.type, 5);
      case 'smash': return this.about(p, 'smash', 5, { last: true });
      case 'fire': this.after = null; return this.call(['fire'], 10);
      case 'fireout': return this.call(['fireout'], 3);
      case 'tackle': return chance(0.45) && this.about(p, 'tackle', 3);
      case 'skill': return chance(p?.star ? 0.6 : 0.3) && this.about(p, 'skill', 3);
      case 'pass': return e.through && chance(0.35) && this.about(p, 'through', 2, { loud: false });
      case 'foul': return this.call(['foul'], 5);
      case 'card': return this.call([e.colour === 'red' ? 'red' : 'yellow', this.name(p, false)], 7);
      case 'offside': return this.call(['offside'], 5);
      case 'penalty': return this.call(['penalty'], 8);
      case 'sub': { const who = isPeter(p) ? 'star_ball' : this.name(p, false); return who && this.call(['sub', who], 4); }
      case 'out': return e.kind === 'corner' ? this.call(['corner'], 3) : e.kind === 'freekick' && chance(0.5) && this.call(['freekick'], 3);
      case 'half': this.after = null; return this.call(['half', scoreline(m.score)], 8);
      case 'full': return this.full(m);
      case 'control': return this.wait <= 0 && this.touch(e.p, p, m);
    }
  }
  // Says who has the ball, but not on every touch.
  // The nearer the ball is to the goal, the faster and the more excited it gets.
  touch(i, p, m) {
    if (!p || i === this.lastName || !this.quiet) return; this.lastName = i;
    const near = clamp((m.ball.x * dirOf(m, m.players[i].team)) / (m.pitch.length / 2), 0, 1), hot = near > 0.35; this.wait = (1.6 + Math.random() * 2) * (1 - 0.75 * near);
    if (isPeter(p)) this.call([chance(hot ? 0.6 : 0.2) ? 'star_run' : 'star_ball'], hot ? 2 : 1, false);
    else this.call([this.name(p, hot), chance(hot ? 0.3 : 0.08) ? 'run' : null], hot ? 2 : 1, false);
  }
  full(m) {
    const [a, b] = m.score; this.after = null;
    this.call(['full', a === b ? 'draw' : this.team(a > b ? 0 : 1, 'win'), this.goals.some(isPeter) ? 'star_full' : null], 9);
  }
}
