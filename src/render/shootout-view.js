// Draws a shootout: the match view with its own two cameras, one behind the kicker and one behind the goalkeeper.
// The cameras, marks and trail are in kick-view.js, shared with matches. Like the match view it only reads the state.
import { MatchView } from './view.js';
import { aimCamera, behindBall, behindGoal, guard, stance, wideEnough } from './kick-view.js';
import { showFamilyAds } from './family-ads.js';
import { SQUAD } from '../sim/index.js';

const lerp = (a, b, t) => a + (b - a) * t;

export class ShootoutView extends MatchView {
  constructor(renderer, o) {
    super(renderer, o); this.team = o.team ?? 0; const X = (this.X = this.m.pitch.length / 2);
    // Seen from behind the goal, the side a match leaves open needs its stand, and it stays when the free camera closes.
    this.stadium.fourthSide(true); this.stadium.fourthSide = () => {}; this.ads = showFamilyAds(this.stadium.screens);
    this.players.forEach((v, i) => { const u = v.anim.update.bind(v.anim); v.anim.update = (dt, s) => { u(dt, s); if (i % SQUAD === 0) this.crouch(this.m.players[i], dt, i); else if (this.m.wall.includes(i) && !this.m.players[i].act) guard(v.mesh.bones); }; });
    this.set = {};
  }
  crouch(p, dt, i) {
    const act = p.act?.type, want = this.m.phase === 'full' || (act && act !== 'block') || this.m.ball.held ? 0 : 1, k = (this.set[i] = lerp(this.set[i] ?? 1, want, Math.min(1, dt * (want ? 6 : 22))));
    if (k >= 0.01) stance(this.players[i].mesh, k, act === 'block' && p.act.low ? 1 : 0, i);
  }

  explode(team) { this.boomNear(team, this.keeping); }
  dispose() { this.ads.dispose(); super.dispose(); }
  get keeping() { return this.m.turn !== this.team; }
  resize(w, h) { this.cam.aspect = w / h; this.w = w; this.h = h; this.dist = 10; this.lens = null; }

  moveCamera(dt, bx, by, bz, jump) {
    const m = this.m, X = this.X, s = m.spot, aspect = this.cam.aspect, goalW = m.pitch.goalW; let to;
    const hero = m.phase === 'goal' ? m.kicker : m.shot?.how === 'save' ? m.keeper : -1, after = m.phase === 'goal' || m.phase === 'dead' || m.phase === 'full' ? m.phaseT + (m.phase === 'full' ? 9 : 0) : 0, close = hero >= 0 && after > 1.05;
    if (close) {
      // Go to whoever won that one.
      const p = m.players[hero], tall = p.height / 180; if (this.near !== hero) this.star(hero);
      to = { pos: [p.x - (hero === m.keeper ? 3.4 : 0.6), 1.35 * tall, p.z + (hero === m.keeper ? 2.2 : 4.6)], look: [p.x, 1.12 * tall, p.z], fov: wideEnough(3.4, 4.6, aspect), near: 0.5 }; if (this.heroCut !== m.cut) { this.heroCut = m.cut; jump = true; }
    } else { this.star(-1); to = this.keeping ? behindGoal({ d: 1, X, goalW, aspect, ballZ: bz }) : behindBall({ x: s.x, z: s.z, d: 1, X, goalW, free: m.kind === 'free', left: m.players[m.kicker].left, aspect, t: m.phase === 'play' || after ? m.shot.t : 0 }); }
    this.veil(this.keeping && !close && !m.net);
    const k = jump || !this.lens ? 1 : 1 - Math.exp(-dt * 5), L = (this.lens ??= { pos: [...to.pos], look: [...to.look], fov: to.fov });
    for (let i = 0; i < 3; i++) { L.pos[i] = lerp(L.pos[i], to.pos[i], k); L.look[i] = lerp(L.look[i], to.look[i], k); } L.fov = lerp(L.fov, to.fov, k);
    this.shake *= Math.exp(-dt * 7); aimCamera(this.cam, { ...L, near: to.near }, this.shake);
    const f = close ? L.look[0] : X - 7; this.sun.position.set(f + 6, 30, 13); this.sun.target.position.set(f, 0, 0);
  }
  toScreen(x, y, z) { const v = this.cam.position.clone().set(x, y, z).project(this.cam); return { x: ((v.x + 1) / 2) * this.w, y: ((1 - v.y) / 2) * this.h }; }

  kicking(dt) { const m = this.m; if (this.free) { this.kick.show(); this.veil(false); } this.kick.streak(m.ball, m.phase === 'play' || (m.phase === 'goal' && !m.net), dt); }
}
