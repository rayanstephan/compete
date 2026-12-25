// Draws a match. It only reads the match state; it never changes it.
import * as T from '../../vendor/three.js';
import { makePlayerMesh } from './body.js';
import { Animator } from './anim.js';
import { makeStadium, makeSky } from './stadium.js';
import { aimed, clockMinute, dirOf } from '../sim/index.js';
import { makeBall } from './ball.js';
import { KickMarks, aimCamera, behindBall, behindGoal, goalPoint, guard, stance } from './kick-view.js';
import { fieldView } from './field-view.js';
import { Arcade } from './arcade.js';
import { Blast } from './blast.js';
import { GoalSign, SIGN } from './goal-sign.js';
import { LampShadows } from './lamp-shadows.js';
import { Officials } from './officials.js';

const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
// The side camera, as television has it: far back with a long lens, so the stand fills the top and near and far players are
// much the same size. TILT: how far it looks down, radians.
const SIDE_FOV = 21, TILT = 0.275;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const KEEPER_KITS = [
  { shirt: '#39c06c', shirt2: '#39c06c', pattern: 'plain', sleeves: '#39c06c', shorts: '#1c5c38', socks: '#39c06c', number: '#0d1a14' },
  { shirt: '#f08a2c', shirt2: '#f08a2c', pattern: 'plain', sleeves: '#f08a2c', shorts: '#2a1a0c', socks: '#f08a2c', number: '#1a0f06' },
];

export class MatchView {
  constructor(renderer, { match, lineups, kits, teams, quality }) {
    this.r = renderer; this.m = match; this.quality = quality;
    const s = (this.scene = new T.Scene()), P = match.pitch;
    this.cam = new T.PerspectiveCamera(30, 1, 0.5, 400);
    const { sky, map } = makeSky(renderer); s.add(sky); s.environment = map; s.environmentIntensity = 0.8; this.env = map;
    s.fog = new T.Fog('#2b3547', 70, 330);
    s.add(new T.HemisphereLight('#dbe6ff', '#4a5236', 1.3));
    const sun = (this.sun = new T.DirectionalLight('#fff8ec', 3.15)); sun.castShadow = true; sun.shadow.intensity = 0.72;
    const area = 17; Object.assign(sun.shadow.camera, { left: -area * 1.25, right: area * 1.25, top: area, bottom: -area, near: 5, far: 80 });
    sun.shadow.mapSize.setScalar(quality === 'low' ? 1024 : 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03; s.add(sun, sun.target);
    const rim = new T.DirectionalLight('#bcd4ff', 1.1); rim.position.set(-20, 24, -30); s.add(rim);
    this.stadium = makeStadium(P, teams[0], teams[1], quality); s.add(this.stadium.group); this.kits = kits; this.keeperKits = KEEPER_KITS.map((k, i) => ({ ...k, club: kits[i].club }));
    if (match.arcade) { this.arcade = new Arcade(s, P); this.sign = new GoalSign(s, teams); }
    this.blast = new Blast(s, P, { low: quality === 'low', arcade: match.arcade, seats: this.stadium.seats }); this.colours = kits.map((k) => [k.shirt, k.shirt2, k.number]);

    this.players = match.players.map((p, i) => {
      const info = lineups[Math.floor(i / match.format)][i % match.format];
      const mesh = makePlayerMesh(info, p.gk ? this.keeperKits[p.team] : kits[p.team], { keeper: p.gk, detail: info.star ? 1024 : 512 });
      s.add(mesh.group);
      return { mesh, anim: new Animator(mesh, (i * 0.37) % 1), prev: { x: p.x, z: p.z, face: p.face }, info };
    });
    if (!match.arcade && !match.practice && !match.shootout) this.officials = new Officials(s, match, [...kits, ...this.keeperKits]);
    this.people = [...this.players, ...(this.officials?.list ?? [])]; this.lamps = new LampShadows(s, this.people.length);
    this.ball = makeBall(); s.add(this.ball); this.prevBall = { ...match.ball };

    // Marker under the player you are steering, and an arrow at whoever a pass would find.
    const ring = (a, b, c) => { const m = new T.Mesh(new T.RingGeometry(a, b, 40).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.9, depthWrite: false })); m.position.y = 0.025; m.visible = false; s.add(m); return m; };
    this.rings = match.controllers.map((_, i) => ring(0.42, 0.54, ['#ffd23c', '#4cc9ff', '#ff6bd0', '#7dff6b'][i % 4]));
    this.tri = new T.Mesh(new T.ConeGeometry(0.16, 0.26, 4).rotateX(Math.PI), new T.MeshBasicMaterial({ color: '#ffd23c' })); s.add(this.tri);
    this.drop = ring(0.1, 0.17, '#ffffff');

    this.kick = new KickMarks(s, P.length / 2); this.foul = null;
    this.nets = this.stadium.group.children.filter((o) => o.isMesh && o.material.transparent && (!o.frustumCulled || Math.abs(o.position.x) === P.length / 2)); // the backs and sides of both goals
    this.focus = new T.Vector3(); this.cut = -1; this.joy = 0.15; this.shake = 0; this.zoom = 1;
    this.warm = 0; this.side = 0; this.down = false; // side: your team. down: look down the field (field-view.js) instead of from the side
  }

  // A substitute comes on: give player i a new body.
  swap(i, info) {
    const v = this.players[i], p = this.m.players[i]; v.mesh.dispose();
    v.mesh = makePlayerMesh(info, p.gk ? this.keeperKits[p.team] : this.kits[p.team], { keeper: p.gk, detail: info.star ? 1024 : 512 }); v.anim = new Animator(v.mesh, (i * 0.37) % 1); v.info = info; this.scene.add(v.mesh.group);
  }

  resize(w, h) {
    this.cam.aspect = w / h; this.w = w; this.h = h;
    // Show a steady width of pitch: a phone held upright sees taller, not tiny players.
    const P = this.m.pitch, want = P.length > 80 ? 41 : P.length > 60 ? 30 : 25.5;
    const vis = this.cam.aspect > 1.2 ? want : want * lerp(0.55, 1, clamp((this.cam.aspect - 0.45) / 0.75, 0, 1));
    this.dist = vis / 2 / (Math.tan((SIDE_FOV * Math.PI) / 360) * this.cam.aspect);
    this.dist = clamp(this.dist, 24, 90);
    this.cam.updateProjectionMatrix();
  }

  // Remember where everything was before a simulation step, to glide between steps.
  beforeStep() {
    this.m.players.forEach((p, i) => { const q = this.players[i].prev; q.x = p.x; q.z = p.z; q.face = p.face; });
    const b = this.m.ball; Object.assign(this.prevBall, { x: b.x, y: b.y, z: b.z });
  }

  onEvents(ev) {
    this.tape?.note(ev); // render/tape.js, for replays
    this.arcade?.onEvents(ev, this.m);
    for (const e of ev) {
      if (e.type === 'goal') { this.joy = 1; this.explode(e.team, ev); this.sign?.show(e.own ? 'Own goal' : this.players[e.p].info.name, e.team, this.colours[e.team], this.blast.at); }
      if (e.type === 'offside' || e.type === 'control') this.foul = null;
      if (e.type === 'post') this.shake = 0.12;
      if (e.type === 'smash') { this.shake = 0.22; this.joy = Math.max(this.joy, 0.7); }
      if (e.type === 'super') this.shake = Math.max(this.shake, 0.14);
      if (e.type === 'overhead') this.joy = 0.9;
      if (e.type === 'foul') { this.joy = Math.max(this.joy, 0.4); this.foul = e.on; }
      if (e.type === 'shot' && e.power > 0.7) this.shake = Math.max(this.shake, 0.05);
      if (e.type === 'save' && e.shot) this.joy = Math.max(this.joy, 0.5);
      if (e.type === 'miss') this.joy = Math.max(this.joy, 0.45);
    }
  }

  // Every goal sets off an explosion in the scorers' colours. In arcade it is bigger, and biggest while they are on fire.
  explode(team, ev = []) {
    if (this.spot?.keep) return this.boomNear(team, true, this.spot.d);
    const m = this.m, b = m.ball, hot = m.arcade && (m.fire === team || ev.some((e) => e.type === 'fireout' && e.team === team)), c = this.colours[team];
    this.blast.go({ side: Math.sign(b.x) || 1, y: b.y, z: b.z, colours: hot ? ['#ff6a14', '#ffc22e', ...c] : c, flags: c, power: hot ? 1.6 : m.arcade ? 1.25 : 1 });
  }

  // Right beside the goalkeeper's camera the explosion is smaller, dimmer and without the bubble, which would turn the whole screen white.
  boomNear(team, near, side = 1) {
    const b = this.m.ball, B = this.blast; B.go({ side, y: b.y, z: b.z, colours: this.colours[team], power: near ? 0.4 : 1 });
    B.bubble.material.visible = !near; if (near) B.colour.multiplyScalar(0.3);
  }

  // Seen from behind the goal, the net is in the way until the ball is in it.
  veil(on) { if (this.veiled !== on) { this.veiled = on; for (const n of this.nets) n.visible = !on; } }
  // A point on the screen as a point on the goal line. Used to draw a shot or tap a dive.
  goalPoint(x, y, from = null, plane = null) { return goalPoint(this.cam, this.w, this.h, x, y, from, plane ?? (this.spot?.d ?? 1) * (this.m.pitch.length / 2)); }

  // Down the field or from the side. team: whose attack to stand behind.
  look(down, team = this.side) {
    this.side = team; if (this.down === down) return; this.down = down; this.behind = null; // null: go straight there
    const c = this.sun.shadow.camera, k = down ? 1.35 : 1; Object.assign(c, { left: -21.25 * k, right: 21.25 * k, top: 17 * k, bottom: -17 * k }); c.updateProjectionMatrix();
  }
  // The way up the screen is along the pitch, +1 or -1, or 0 when seen from the side. The controls follow it.
  get heading() { return this.down ? dirOf(this.m, this.side) : 0; }
  // The stand on the side camera's side. Only there when a camera looks that way.
  stand(on) { if (on !== !!this.fourth) this.stadium.fourthSide((this.fourth = on)); }

  // Is the person on this device taking a free kick or penalty, or in goal for one? this.spot says how it looks until it is over.
  kicking(dt) {
    const m = this.m, r = m.restart, c = m.controllers[0], mine = m.phase === 'set' && aimed(r) && r.taker === c?.player, keep = m.phase === 'set' && aimed(r) && !!c && m.duel?.k === c.player;
    if (mine || keep) this.spot = { x: r.x, z: r.z, d: dirOf(m, r.team), keep, free: !!r.shot, taker: r.taker, k: m.duel?.k ?? -1, t: 0, wait: 1.7 };
    else if (this.spot && !this.free) { const s = this.spot; s.t += dt; if (m.cut !== this.spotCut || m.phase === 'set' || (m.phase === 'play' && !m.ball.shot ? (s.wait -= dt * 2.2) <= 0 : (s.wait -= m.phase === 'play' ? dt * 0.4 : dt) <= 0)) this.spot = null; }
    this.spotCut = m.cut; const s = this.free ? null : this.spot, keeping = !!s?.keep; if (!this.free) this.stand(keeping || (this.down && !this.tv));
    this.veil(keeping && !m.net); if (!s) this.kick.show(); this.kick.streak(m.ball, !!s && ((m.phase === 'play' && !!m.ball.shot) || (m.phase === 'goal' && !m.net)), dt);
    if (!s) { if (this.lens) { this.lens = null; this.cam.fov = SIDE_FOV; this.cam.near = 0.5; this.resize(this.w, this.h); } return false; }
    const P = m.pitch, o = { d: s.d, X: P.length / 2, goalW: P.goalW, aspect: this.cam.aspect };
    aimCamera(this.cam, (this.lens = keeping ? behindGoal({ ...o, ballZ: m.ball.z }) : behindBall({ ...o, x: s.x, z: s.z, free: s.free, left: m.players[s.taker].left, t: s.t })), this.shake);
    this.star(-1); const f = s.d * (o.X - 7); this.sun.position.set(f + 6 * s.d, 30, 13); this.sun.target.position.set(f, 0, 0);
    return true;
  }
  // Goalkeeper on bent knees, wall with hands in front.
  brace(p, i, dt) {
    const s = this.spot, m = this.m; if (!s || this.free) return; const act = p.act?.type;
    if (i === s.k) { const want = (act && act !== 'block') || m.ball.held || m.phase === 'goal' ? 0 : 1, k = (s.bend = lerp(s.bend ?? 1, want, Math.min(1, dt * (want ? 6 : 22)))); if (k > 0.01) stance(this.players[i].mesh, k, act === 'block' && p.act.low ? 1 : 0, i); }
    else if (s.free && !act && m.phase === 'set' && m.restart.men?.includes(i)) guard(this.players[i].mesh.bones);
  }

  // a: how far we are between the last two simulation steps, 0..1
  draw(dt, a) {
    if (this.tape?.playing) return this.tape.draw();
    const m = this.m, b = m.ball, P = m.pitch, jump = m.cut !== this.cut; this.cut = m.cut; if (jump) { this.blast.end(); this.sign?.end(); this.kick.clear(); }
    const bx = jump ? b.x : lerp(this.prevBall.x, b.x, a), by = jump ? b.y : lerp(this.prevBall.y, b.y, a), bz = jump ? b.z : lerp(this.prevBall.z, b.z, a);
    this.ball.position.set(bx, by, bz); this.ball.spin(b.sx, b.sy, b.sz, dt);

    this.tv = this.down && m.phase === 'goal' && Math.sign(b.x) !== this.heading; // a goal at your own end would blow up in the camera's face: show it from the side

    m.players.forEach((p, i) => {
      const v = this.players[i], q = v.prev, g = v.mesh.group;
      g.visible = !p.off; if (p.off) return;
      const far = jump || Math.hypot(p.x - q.x, p.z - q.z) > 1.5; let x = far ? p.x : lerp(q.x, p.x, a), z = far ? p.z : lerp(q.z, p.z, a), vx = p.vx, vz = p.vz;
      // The computer's players change speed several times a second. Nobody runs like that: show the run they are making,
      // never more than a step from where the match has them. The player you steer, anyone with the ball and anyone kicking, tackling or diving is shown exactly.
      const exact = far || v.x == null || dt <= 0 || p.act || p.gk || b.owner === i || m.phase !== 'play' || m.controllers.some((c) => c.player === i);
      if (far || v.x == null) { v.x = x; v.z = z; v.vx = vx; v.vz = vz; }
      else if (dt > 0) {
        const k = 1 - Math.exp(-dt / (exact ? 0.03 : 0.22)), pull = 1 - Math.exp(-dt / (exact ? 0.05 : 0.3)); v.vx += (vx - v.vx) * k; v.vz += (vz - v.vz) * k;
        const nx = v.x + v.vx * dt + (x - v.x - v.vx * dt) * pull, nz = v.z + v.vz * dt + (z - v.z - v.vz * dt) * pull; vx = (nx - v.x) / dt; vz = (nz - v.z) / dt; v.x = nx; v.z = nz;
        const e = Math.hypot(x - nx, z - nz); if (e > 0.45) { v.x = x + (nx - x) * 0.45 / e; v.z = z + (nz - z) * 0.45 / e; }
        x = v.x; z = v.z;
      }
      let face = far ? p.face : q.face + wrap(p.face - q.face) * a;
      if (p.act?.type === 'celebrate') face -= wrap(face - (this.tv ? 0 : -this.heading * Math.PI / 2)) * clamp((p.act.t - 1.8) / 0.35, 0, 1); // turn to the camera to celebrate
      // The match may turn a player on the spot in one step, into a tackle or a header: show the turn, quick but whole.
      // A body cannot spin as fast as the match turns it: the shoulders come round after the feet have changed
      // direction, slower the faster he runs. For a moment he steps sideways or backwards, as real players do.
      const sp = Math.hypot(vx, vz), own = b.owner === i, quick = p.act || p.gk, top = quick ? 14 : lerp(own ? 11 : 9.5, own ? 7 : 5, clamp((sp - 2.5) / 4.5, 0, 1)), w = quick ? 20 : own ? 13 : 9.5;
      if (far || v.yaw == null || dt <= 0) { v.yaw = face; v.turn = 0; }
      else { const e = wrap(face - v.yaw); v.turn = clamp(v.turn + (w * w * e - 2 * w * v.turn) * dt, -top, top); if (Math.abs(v.turn * dt) > Math.abs(e) && Math.abs(e) < 0.02) { v.yaw = face; v.turn *= 0.5; } else v.yaw += v.turn * dt; }
      face = v.yaw;
      g.position.set(x, 0, z); g.rotation.y = face;
      const sn = Math.sin(face), cs = Math.cos(face), fwd = vx * sn + vz * cs, side = vx * cs - vz * sn;
      const holding = b.held && b.owner === i;
      let act = p.act;
      if (act?.type === 'dive') act = act; else if (holding && m.phase === 'set' && !act) act = { type: 'ready', t: 1, dur: 2 };
      v.anim.update(dt, {
        speed: Math.hypot(vx, vz), forward: fwd, side, lean: p.lean, act, holding: holding && !act, stamina: p.stamina, left: p.left,
        diveSide: act?.type === 'dive' ? Math.sign(-sn * act.dir) || 1 : 0,
        lookAt: wrap(Math.atan2(bx - x, bz - z) - face), idle: m.phase !== 'play' && !act && Math.hypot(p.vx, p.vz) < 0.3, reset: far,
        ready: m.phase !== 'play' ? 0 : p.gk ? 2 : Math.hypot(bx - x, bz - z) < 16 ? 1 : 0,
        ball: (b.owner === i && !b.held) || (p.act?.at && p.act.t <= p.act.hit) ? [((bx - x) * cs - (bz - z) * sn) / v.mesh.size, by / v.mesh.size, ((bx - x) * sn + (bz - z) * cs) / v.mesh.size] : null,
      });
      this.brace(p, i, dt);
      if (holding && act?.type !== 'throw') { const h = v.mesh.bones; h.handL.getWorldPosition(_a); h.handR.getWorldPosition(_b); this.ball.position.copy(_a.add(_b).multiplyScalar(0.5)); this.ball.position.y += act?.type === 'ready' ? 0.06 : 0.02; this.ball.position.x += sn * 0.06; this.ball.position.z += cs * 0.06; }
    });

    this.officials?.update(dt); this.lamps.update(this.people);

    // Markers
    let lead = null;
    m.controllers.forEach((c, i) => {
      const r = this.rings[i], p = m.players[c.player], on = p && (m.phase === 'play' || m.phase === 'set');
      r.visible = !!on; if (on) { const g = this.players[c.player].mesh.group.position; r.position.x = g.x; r.position.z = g.z; if (i === 0) lead = [p, g]; }
    });
    this.tri.visible = !!lead;
    if (lead) { this.tri.position.set(lead[1].x, (lead[0].height / 100) * 1.0 + 0.42 + Math.sin(performance.now() / 260) * 0.04, lead[1].z); this.tri.rotation.y += dt * 2; }
    // Landing spot of a high ball
    const at = m.practice?.at, high = at || (b.owner < 0 && by > 1.6 && m.phase === 'play' && m.pred.length);
    this.drop.visible = !!high; if (high) { const s = at ?? m.pred.find((q) => q.t > 0.05 && q.y < 0.4) ?? m.pred[m.pred.length - 1]; this.drop.position.set(s.x, 0.03, s.z); }

    const spot = this.kicking(dt), behind = spot ? 9 : this.tv ? 0 : this.heading, turn = behind !== this.behind; this.behind = behind;
    if (this.free) { this.free.place(this); this.kick.hide(); } // render/freecam.js, while paused
    else if (spot) { this.shake *= Math.exp(-dt * 7); this.tri.visible = this.drop.visible = this.rings[0].visible = false; }
    else this.moveCamera(dt, bx, by, bz, jump || turn);
    this.joy = lerp(this.joy, m.phase === 'goal' ? 1 : Math.abs(b.x) > P.length * 0.3 && m.phase === 'play' ? 0.3 : 0.12, Math.min(1, dt * 0.8));
    const hit = m.net && m.tick - m.net.t < 200 ? { ...m.net, age: (m.tick - m.net.t) / 60 } : null;
    this.blast.update(dt); this.sign?.update(dt, this.cam); this.stadium.update(dt, this.joy, hit, this.blast); if (m.score) this.stadium.score(m.score, m.period && !m.practice ? `${clockMinute(m)}'` : '');
    this.arcade?.update(dt, m, this.ball.position, this.r.domElement.height, this.cam.fov);
    this.r.render(this.scene, this.cam); this.tape?.record(dt);
  }

  moveCamera(dt, bx, by, bz, jump) {
    const m = this.m, P = m.pitch, b = m.ball;
    if (m.phase !== 'goal') this.star(-1);
    let tx = bx + clamp(b.vx * 0.22, -3.5, 3.5), tz = bz * 0.62, near = 1, low = 0;
    if (m.practice) tx += 5 * clamp(bx / 12, 0, 1); // alone on the pitch: leave room to see the goal
    if (m.practice?.feed) { const p = m.players[0]; tx = lerp(bx, p.x, 0.65) + Math.min(6, this.dist * this.cam.aspect * 0.13); tz = lerp(bz, p.z, 0.6) * 0.8; near = 0.8; } // someone sets the ball up: closer, and on you
    if (m.phase === 'goal') {
      const h = m.scorers[m.scorers.length - 1], s = m.players[h.by], go = this.sign ? SIGN : 1.5;
      // Stay on the goal while it blows up, then go to the scorer.
      if (m.phaseT < go) { tx = Math.sign(b.x) * (P.length / 2 - 2.5); tz = bz * 0.4 - 1.5; } if (m.phaseT > go - 0.2) this.star(h.by); if (m.phaseT > go) { tx = s.x; tz = s.z; near = 0.42; low = 1; }
    } else if (m.phase === 'out' && ['freekick', 'penalty'].includes(m.restart.type) && this.foul !== null && m.phaseT > 0.25) { const s = m.players[this.foul]; tx = s.x; tz = s.z; near = 0.5; low = 0.45; } // a closer look at the foul
    else if (m.phase === 'full' || m.phase === 'half') near = 0.85;
    if (this.down && !this.tv) return this.downField(dt, bx, bz, tx, tz, near, low, jump);
    if (this.cam.fov !== SIDE_FOV) { this.cam.fov = SIDE_FOV; this.cam.updateProjectionMatrix(); }
    const half = (this.dist * Math.tan((this.cam.fov * Math.PI) / 360) * this.cam.aspect), lim = Math.max(0, P.length / 2 + 3.5 - half * 0.95 * (m.practice ? near : 1));
    if (near === 1 || m.practice) tx = clamp(tx, -lim, lim);
    tz = clamp(tz, -P.width / 2 + 5, P.width / 2 - 5);
    const k = jump ? 1 : 1 - Math.exp(-dt * (near < 0.6 ? 3 : 4.2));
    this.focus.x += (tx - this.focus.x) * k; this.focus.z += (tz - this.focus.z) * k; this.zoom += (near - this.zoom) * (jump ? 1 : 1 - Math.exp(-dt * 2.2));
    this.tilt = lerp(this.tilt ?? 0, low, jump ? 1 : 1 - Math.exp(-dt * 2.2));
    const d = this.dist * this.zoom, up = lerp(TILT, 0.17, this.tilt);
    this.shake *= Math.exp(-dt * 7); const n = (this.clock = (this.clock ?? 0) + dt * 1000), shake = this.shake + this.blast.quake * 0.008 * d;
    this.cam.position.set(this.focus.x * 0.94 + Math.sin(n * 0.05) * shake, d * Math.sin(up) + 0.8 + Math.cos(n * 0.061) * shake, this.focus.z + d * Math.cos(up));
    this.cam.lookAt(this.focus.x, 0.7 + this.tilt * 0.35, this.focus.z - (1 - this.tilt) * this.dist * 0.05);
    this.sun.position.set(this.focus.x + 13, 30, this.focus.z + 15); this.sun.target.position.set(this.focus.x, 0, this.focus.z - 1);
  }

  // From behind your team's attack. tx, tz, near and low are what the side camera would show: used when it goes to one player.
  downField(dt, bx, bz, tx, tz, near, low, jump) {
    const m = this.m, b = m.ball, d = this.heading, i = m.controllers[0]?.player ?? -1, me = this.players[i]?.mesh.group.position, open = m.phase === 'play' || m.phase === 'set';
    const has = b.owner >= 0 ? m.players[b.owner].team : b.lastTeam, own = m.practice || m.phase === 'kickoff' || has === this.side ? 1 : 0; this.own = jump ? own : this.own + (own - this.own) * (1 - Math.exp(-dt * 1.3));
    const close = low > 0, at = close || m.phase === 'goal' ? { x: tx, z: tz } : { x: bx + clamp(b.vx * 0.22, -3.5, 3.5), z: bz };
    const to = fieldView({ P: m.pitch, d, b: at, me: open ? me : null, aspect: this.cam.aspect, own: m.phase === 'goal' ? 1 : this.own, near: close ? near : 1, low });
    const L = (this.eye = jump || !this.eye ? to : this.eye), k = 1 - Math.exp(-dt * (close ? 3 : 3.8)), slow = 1 - Math.exp(-dt * 2.2);
    if (L !== to) { L.fov = to.fov; for (let j = 0; j < 3; j++) { L.pos[j] += (to.pos[j] - L.pos[j]) * (j === 1 ? slow : k); L.look[j] += (to.look[j] - L.look[j]) * k; } }
    this.shake *= Math.exp(-dt * 7); this.clock = (this.clock ?? 0) + dt * 1000; this.focus.set(at.x, 0, at.z); this.zoom = near; this.tilt = low;
    aimCamera(this.cam, L, this.shake + this.blast.quake * 0.2);
    const f = L.look[0] + d * (close ? 0 : 2); this.sun.position.set(f + 13, 30, L.look[2] + 15); this.sun.target.position.set(f, 0, L.look[2] - 1);
  }

  // The camera is about to go close to one player: give them the detailed model, and only them.
  star(i) {
    if (this.near === i) return; const was = this.players[this.near]; if (was) was.mesh.closeUp(false);
    this.near = i; this.players[i]?.mesh.closeUp(true);
  }

  dispose() { this.players.forEach((p) => p.mesh.dispose()); this.officials?.dispose(); this.lamps.dispose(); this.stadium.dispose(); this.arcade?.dispose(); this.blast.dispose(); this.kick.dispose(); this.sign?.dispose(); this.env.dispose(); this.sun.shadow.dispose?.(); this.scene.clear(); }
}
const _a = new T.Vector3(), _b = new T.Vector3();
