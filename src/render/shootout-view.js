// Draws a shootout: the match view with its own two cameras, one behind the kicker and one behind the goalkeeper.
// The cameras, marks and trail are in kick-view.js, shared with matches. Like the match view it only reads the state.
import { MatchView } from './view.js';
import { aimCamera, behindBall, behindGoal, guard, stance, wideEnough } from './kick-view.js';
import { CLIPS, Dive, KICKS, Party, Stay, Strike } from './moves.js';
import { showFamilyAds } from './family-ads.js';
import { SQUAD } from '../sim/index.js';

const _h = { x: 0, y: 0, z: 0 };
const lerp = (a, b, t) => a + (b - a) * t;

export class ShootoutView extends MatchView {
  constructor(renderer, o) {
    super(renderer, o); this.team = o.team ?? 0; const X = (this.X = this.m.pitch.length / 2);
    // Seen from behind the goal, the side a match leaves open needs its stand, and it stays when the free camera closes.
    this.stadium.fourthSide(true); this.stadium.fourthSide = () => {}; this.ads = showFamilyAds(this.stadium.screens);
    this.players.forEach((v, i) => { const u = v.anim.update.bind(v.anim); v.anim.update = (dt, s) => { u(dt, s); if (i % SQUAD === 0) this.crouch(this.m.players[i], dt, i); else if (this.m.wall.includes(i) && !this.m.players[i].act) guard(v.mesh.bones); }; });
    this.set = {};
  }
  get beat() { return (this.m.phase === 'goal' || this.m.phase === 'dead') && this.m.phaseT > 0.45; } // it is over: up from the knees, without hurry
  crouch(p, dt, i) {
    if (this.players[i].show) return void (this.set[i] = 0);
    const act = p.act?.type, want = this.m.phase === 'full' || (act && act !== 'block') || this.m.ball.held || this.beat ? 0 : 1, k = (this.set[i] = lerp(this.set[i] ?? 1, want, Math.min(1, dt * (want ? 6 : this.beat ? 4.5 : 22))));
    if (k >= 0.01) stance(this.players[i].mesh, k, act === 'block' && p.act.low ? 1 : 0, i);
  }

  cast(p, i, v, at, dt) {
    const m = this.m, now = v.show;
    const t = m.shot ? m.shot.t : -9, n = m.kicks[0].length + m.kicks[1].length, over = m.phase === 'goal' || m.phase === 'dead', won = (m.phase === 'goal') === (p.team === m.turn);
    if (p.act?.type === 'flung') return null;
    if (m.phase === 'full') return super.cast(p, i, v, at, dt);
    if (i === m.kicker) {
      if (m.phase === 'goal' && t > 1.38) return now instanceof Party ? now : this.party(i, at, n, p.left ? -0.35 : Math.PI + 0.35, 0.25); // on round the way the kick turned them
      if (m.phase === 'dead' && t > 1) return this.stay(now, at, 'sad');
      const s = now instanceof Strike && now.cut === m.cut ? now : Object.assign(new Strike({ ball: m.spot, dir: Math.atan2(this.X - m.spot.x, -m.spot.z), size: v.mesh.size, left: p.left, clip: KICKS[(n + (n >> 1) + (m.seed >>> 0)) % KICKS.length] }), { cut: m.cut }); s.time = t; return s;
    }
    if (i === m.keeper) {
      if (p.octo) return p.octo.got ? null : this.stay(now, at, 'wait', this.sway());
      if (now instanceof Dive && now.cut === m.cut && m.phase === 'goal' && !now.beaten) { now.beaten = true; now.linger = ((n * 3 + i) % 4) * 0.3; }
      if (now instanceof Dive && now.cut === m.cut) return !now.done || !over ? now : m.ball.held ? null : this.stay(now, at, won ? 'roar' : 'sad');
      if (m.ball.held && this.dived === m.cut) return null; // up again, ball in hand
      if (now instanceof Stay && now.clip !== 'wait' && over) return now;
      if (p.act?.type === 'dive') return this.dived = m.cut, Object.assign(this.dive(i, at, m.dive.z - m.dive.z0, m.dive.y), { cut: m.cut });
      if (!p.act && !over && Math.abs(p.vz) < 0.3) return this.stay(now, at, 'wait', this.sway());
      if (over && m.phaseT > 0.7 && (this.set[i] ?? 0) < 0.06 && !m.ball.held && p.act?.type !== 'ready') return this.stay(now, at, won ? 'roar' : 'sad');
      return null;
    }
    if (over && !m.wall.includes(i)) return this.stay(now, at, won ? 'roar' : 'sad', { wait: 0.35 + ((i * 7) % 5) * 0.14, mirror: i % 2 === 1 }); // the others, watching from half-way
    return super.cast(p, i, v, at, dt);
  }

  explode(team) { this.boomNear(team, this.keeping); }
  dispose() { this.ads.dispose(); super.dispose(); }
  get keeping() { return this.m.turn !== this.team; }
  resize(w, h) { this.cam.aspect = w / h; this.w = w; this.h = h; this.dist = 10; this.lens = null; }

  moveCamera(dt, bx, by, bz, jump) {
    const m = this.m, X = this.X, s = m.spot, aspect = this.cam.aspect, goalW = m.pitch.goalW; let to;
    const hero = m.phase === 'goal' ? m.kicker : m.shot?.how === 'save' ? m.keeper : -1, after = m.phase === 'goal' || m.phase === 'dead' || m.phase === 'full' ? m.phaseT + (m.phase === 'full' ? 9 : 0) : 0, close = hero >= 0 && (m.phase === 'goal' ? this.players[hero].show instanceof Party : after > 1.05);
    if (close) {
      // Go to whoever won that one.
      const p = m.players[hero], tall = p.height / 180, show = this.players[hero].show, party = show instanceof Party && show; if (this.near !== hero) this.star(hero);
      if (party) { // a camera on the grass ahead of the scorer, giving way as they come
        const b = this.hips(hero, _h), a = party.aim + (CLIPS[party.clip].face ?? 0) * (party.mirror ? -1 : 1) * 0.55, k = this.follow && this.heroCut === m.cut ? 1 - Math.exp(-dt * 6) : 1, f = (this.follow = k === 1 ? { ...b } : { x: lerp(this.follow.x, b.x, k), y: 0, z: lerp(this.follow.z, b.z, k) }), s = Math.sin(a), c = Math.cos(a);
        to = { pos: [f.x + s * 6.4 - c * 2.2, 1.15 * tall, f.z + c * 6.4 + s * 2.2], look: [f.x, 1.02 * tall, f.z], fov: wideEnough(3.3, 6.8, aspect), near: 0.5 };
      } else { const b = this.hips(hero, _h), up = 0.72 + 0.4 * Math.min(1, b.y / 0.9); to = { pos: [b.x - (hero === m.keeper ? 3.4 : 0.6), 1.35 * tall, b.z + (hero === m.keeper ? 2.2 : 4.6)], look: [b.x, up * tall, b.z], fov: wideEnough(3.4, 4.6, aspect), near: 0.5 }; }
      if (this.heroCut !== m.cut) { this.heroCut = m.cut; jump = true; }
    } else { this.heroCut = -1; this.star(-1); to = this.keeping ? behindGoal({ d: 1, X, goalW, aspect, ballZ: bz }) : behindBall({ x: s.x, z: s.z, d: 1, X, goalW, free: m.kind === 'free', left: m.players[m.kicker].left, aspect, t: m.phase === 'play' || after ? m.shot.t : 0 }); }
    this.veil(this.keeping && !close && !m.net);
    const k = jump || !this.lens ? 1 : 1 - Math.exp(-dt * 5), L = (this.lens ??= { pos: [...to.pos], look: [...to.look], fov: to.fov });
    for (let i = 0; i < 3; i++) { L.pos[i] = lerp(L.pos[i], to.pos[i], k); L.look[i] = lerp(L.look[i], to.look[i], k); } L.fov = lerp(L.fov, to.fov, k);
    this.shake *= Math.exp(-dt * 7); aimCamera(this.cam, { ...L, near: to.near }, this.shake);
    const f = close ? L.look[0] : X - 7; this.sun.position.set(f + 6, 30, 13); this.sun.target.position.set(f, 0, 0);
  }
  toScreen(x, y, z) { const v = this.cam.position.clone().set(x, y, z).project(this.cam); return { x: ((v.x + 1) / 2) * this.w, y: ((1 - v.y) / 2) * this.h }; }

  kicking(dt) { const m = this.m; if (this.free) { this.kick.show(); this.veil(false); } this.kick.streak(m.ball, m.phase === 'play' || (m.phase === 'goal' && !m.net), dt); }
}
