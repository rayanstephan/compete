// Poses a body from what the match says a player is doing. Standing, running, kicking, tackling, jumping for a header and
// tumbling after a foul come from recordings of real people (motion.js). Dives, slides and tricks are made here from joint angles, on top of gait.js. Angles in radians: for a leg or arm, negative x swings it
// forward; positive x bends a knee, negative x bends an elbow; positive z leans or lifts to their left.
import { gait, bend } from './gait.js';
import { Face } from './moods.js';
import { Mover, Blend, Feet, LEGS, LENGTH, steer, level, qmul } from './motion.js';
const { sin, cos, max, min, abs, PI } = Math;
const clamp = (v, a, b) => min(b, max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
const ss = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
// Keyframes: key(t, [[time, value], ...]) with eased steps.
const key = (t, ks) => { if (t <= ks[0][0]) return ks[0][1]; for (let i = 1; i < ks.length; i++) if (t < ks[i][0]) return lerp(ks[i - 1][1], ks[i][1], ss(ks[i - 1][0], ks[i][0], t)); return ks[ks.length - 1][1]; };

const v3 = (p, s) => ss(1.5, 5, s.speed) * p; // only a running shot lifts off the ground
const FLOOR = /^(dive|slide|down|overhead|flung)$/; // movements that leave the feet
const JOINTS = ['hips', 'spine', 'chest', 'neck', 'head', 'clavL', 'clavR', 'armL', 'foreL', 'handL', 'armR', 'foreR', 'handR', 'legL', 'shinL', 'footL', 'legR', 'shinR', 'footR'];

// Movements made by hand, joint by joint.
class Poser {
  constructor(mesh, seed = 0) {
    this.m = mesh; this.seed = seed; this.t = seed * 10; this.g = { phase: seed % 1, dir: 0, push: 0 };
    this.cur = {}; this.want = {}; this.gap = {}; // gap: what is left of the jump from the last movement to this one
    for (const j of JOINTS) { this.cur[j] = [0, 0, 0]; this.want[j] = [0, 0, 0]; this.gap[j] = [0, 0, 0]; }
    this.off = [0, 0, 0]; this.wantOff = [0, 0, 0]; // whole-body offset: sideways, up, forward
    this.look = 0; this.speed = 0; this.vel = 0; this.high = null; this.doing = null;
    this.dims = { ...mesh.dims, half: mesh.bones.legL.position.x };
  }

  // s: { speed, forward, side, lean, act, holding, stamina, lookAt, idle } all in the player's own frame
  update(dt, s, again = false) { // again: the same movement started over
    this.t += dt;
    const W = this.want, size = this.m.size;
    for (const j of JOINTS) { W[j][0] = W[j][1] = W[j][2] = 0; }
    this.wantOff[0] = this.wantOff[1] = this.wantOff[2] = 0;
    // A body cannot change speed at once: lean into the push, sit back into the brake.
    const was = this.speed; this.speed = lerp(this.speed, s.speed, min(1, dt * 14)); const gain = dt > 0 ? (this.speed - was) / dt : 0;
    this.g.push = lerp(this.g.push, clamp(gain * 0.045, -0.3, 0.32) * (s.forward >= 0 ? 1 : -1), min(1, dt * 7));
    const v = this.speed / size, k0 = v / (s.speed || 1);
    this.plan = null; // height of the hips, when an action sets it itself
    let snap = 11, hip = gait(W, this.g, dt, { ...s, speed: v, forward: s.forward * k0, side: s.side * k0 }, this.dims, this.t);
    if (s.idle) this.relax();
    if (s.holding) this.hold();
    if (s.act) snap = (this.act(s) ?? 16) * 0.75;
    // Eyes on the ball.
    if (s.lookAt != null) { const a = clamp(s.lookAt, -1.1, 1.1); this.look = lerp(this.look, a, min(1, dt * 6)); W.head[1] += this.look * 0.5; W.neck[1] += this.look * 0.3; W.chest[1] += this.look * 0.12; }

    // Changing movement: start from the pose we are in and let the difference fade.
    const doing = (s.act?.type ?? (s.holding ? 'hold' : 'run')) + (s.act?.kind ?? ''), fresh = doing !== this.doing || again; if (fresh) this.free = 0; this.doing = doing;
    const keep = Math.exp(-dt * snap);
    for (const j of JOINTS) {
      const c = this.cur[j], w = W[j], g = this.gap[j];
      for (let i = 0; i < 3; i++) { if (fresh && this.high !== null) g[i] = c[i] - w[i]; g[i] *= keep; if (abs(g[i]) < 1e-4) g[i] = 0; c[i] = w[i] + g[i]; }
    }
    for (let i = 0; i < 3; i++) this.off[i] += (this.wantOff[i] - this.off[i]) * (1 - keep);
    const want = s.act ? this.plan ?? this.ground(s) : hip; if (fresh && this.high !== null) this.sink = this.high - want; this.sink = (this.sink ?? 0) * keep;
    this.high = want + this.sink;
    // Never let a boot sink into the grass.
    if (!s.act) this.high = max(this.high, this.ground(s) - 0.012);
    const floor = s.act && FLOOR.test(s.act.type); let lift = 0;
    if (floor) lift = max(0, max(this.depth('L'), this.depth('R')) - this.high - this.off[1]);
    else if (s.act) for (const S of ['L', 'R']) this.clear(S, this.high + max(0, this.off[1]));
    this.at = [this.off[0], this.high + this.dims.drop + this.off[1] + lift, this.off[2]];
  }

  // The standing foot of a kick or tackle: it comes down beside the ball and stays on that spot while the
  // body travels over it, then rolls off the toes. from, to: seconds it is down. at: when the hips pass it.
  plant(s, O, { from = 0, at, to, wide = 0.1, crouch = 0.05 }) {
    const W = this.want, d = this.dims, z = O === 'L' ? 1 : -1, v = this.speed / this.m.size, t = s.act.t, L = d.thigh + d.shin, reach = L * 0.62;
    const fz = v > 0.3 ? s.forward / (s.speed || 1) : 1, sx = v > 0.3 ? s.side / (s.speed || 1) : 0, go = max(v, 0.25);
    let along = clamp((at - t) * go, -reach, reach * 0.8), up = 0, tip = 0;
    if (t < from) up = 0.1 * (1 - t / from);
    const late = ss(-reach * 0.35, -reach, along); tip = 0.95 * late; up += 0.13 * late;
    if (t > to) { const k = ss(to, s.act.dur, t); along = lerp(along, 0.12, k); up += 0.2 * sin(k * PI); tip *= 1 - k; }
    const hip = d.ankle + L * 0.985 - crouch - 0.10 * (along / reach) ** 2 * min(1, v / 3);
    const x = along * sx + z * (wide - d.half), y = d.ankle + up - hip, f = along * fz, n = W.hips[1], cx = x * cos(n) - f * sin(n), cf = x * sin(n) + f * cos(n), a = W.hips[2], bx = cx * cos(a) + y * sin(a), by = -cx * sin(a) + y * cos(a);
    bend(W, O, bx, by, cf, tip, d, W.hips[0]);
    return hip;
  }

  // How far below the hip joint the lowest point of a boot is.
  depth(S) {
    const { thigh: A, shin: B, ankle } = this.dims, c = this.cur, a = c['leg' + S][0] + c.hips[0], b = a + c['shin' + S][0], f = b + c['foot' + S][0];
    return (A * cos(a) + B * cos(b)) * cos(c['leg' + S][2] + c.hips[2]) + max(ankle * cos(f) + 0.17 * sin(f), ankle * cos(f) - 0.07 * sin(f));
  }

  // Fold a swinging leg just enough that its boot skims the grass and never cuts into it.
  clear(S, room) {
    const c = this.cur;
    for (let i = 0; i < 14; i++) { const over = this.depth(S) - room - 0.006; if (over <= 0) break; const q = clamp(over * 2.2, 0.01, 0.12); c['shin' + S][0] += q * 1.5; c['leg' + S][0] -= q * 0.75; c['foot' + S][0] -= q * 0.6; }
  }

  // Put the lower foot on the grass, whatever the legs are doing.
  ground(s) {
    const { thigh, shin, ankle } = this.dims;
    const free = s.act && FLOOR.test(s.act.type);
    return free ? thigh + shin + ankle : max(this.depth('L'), this.depth('R'));
  }

  relax() { // for menus and before kick-off: weight on one leg, a slow look around
    const W = this.want, w = sin(this.t * 0.55 + this.seed * 9), q = sin(this.t * 0.31 + this.seed * 4);
    W.hips[2] += w * 0.025; W.spine[2] -= w * 0.02; W.legL[2] -= w * 0.025; W.legR[2] -= w * 0.025; W.chest[1] += w * 0.04; W.head[1] += q * 0.22; W.head[0] += 0.02 * w;
    W.armL[0] += 0.03 * w; W.armR[0] -= 0.03 * w;
  }

  hold() {
    const W = this.want;
    W.armL[0] = W.armR[0] = -0.65; W.armL[2] = 0.05; W.armR[2] = -0.05; W.armL[1] = -0.35; W.armR[1] = 0.35; W.foreL[0] = W.foreR[0] = -1.25;
  }

  act(s) {
    const W = this.want, a = s.act, t = a.t, S = s.left ? 'L' : 'R', O = s.left ? 'R' : 'L', z = s.left ? 1 : -1;
    const set = (j, x, y = 0, zz = 0) => { W[j][0] = x; W[j][1] = y; W[j][2] = zz; };
    switch (a.type) {
      case 'shot': case 'clear': {
        // Long last step, hips open, heel up behind, then hip, knee and foot whip through one after the other.
        const p = 0.6 + 0.4 * (a.power ?? 0.6), h = a.hit, e = a.dur;
        W.hips[1] = z * key(t, [[0, -0.5 * p], [h * 0.5, -0.42 * p], [h + 0.02, 0.12], [h + 0.16, 0.5 * p], [e, 0.1]]);
        W.hips[0] = key(t, [[0, -0.06], [h, -0.1], [h + 0.14, 0.1], [e, 0.08]]); W.hips[2] = -z * 0.2 * key(t, [[0, 0.6], [h, 1], [h + 0.2, 0.5], [e, 0]]);
        this.plan = this.plant(s, O, { from: h * 0.35, at: h + 0.015, to: h + 0.2, wide: 0.16, crouch: key(t, [[0, 0.05], [h, 0.075], [h + 0.18, 0.012]]) });
        set('leg' + S, key(t, [[0, 0.5], [h * 0.45, 0.78 * p], [h, -0.28], [h + 0.1, -1.15 * p], [h + 0.2, -1.35 * p], [e, -0.35]]), 0, z * key(t, [[0, 0.3], [h, 0.34], [h + 0.18, -0.1], [e, 0]]));
        W['shin' + S][0] = key(t, [[0, 1.1], [h * 0.5, 1.95 * p], [h, 0.42], [h + 0.06, 0.08], [h + 0.2, 0.2], [e, 0.7]]);
        W['foot' + S][0] = key(t, [[0, 0.5], [h + 0.1, 0.7], [e, 0.1]]);
        // The far arm is thrown out for balance and swings across; the near arm trails.
        set('arm' + O, key(t, [[0, 0.35], [h * 0.6, 0.1], [h + 0.16, -0.9], [e, -0.2]]), 0, -z * key(t, [[0, 0.9], [h * 0.6, 1.4], [h + 0.16, 0.75], [e, 0.25]])); W['fore' + O][0] = key(t, [[0, -0.25], [h + 0.16, -0.7], [e, -0.8]]);
        set('arm' + S, key(t, [[0, -0.45], [h, 0.35], [h + 0.18, 0.75], [e, 0.1]]), 0, z * 0.45); W['fore' + S][0] = -0.7;
        W.chest[1] = z * key(t, [[0, 0.5 * p], [h, 0.25], [h + 0.18, -0.35 * p], [e, 0]]); W.spine[0] = key(t, [[0, -0.12], [h, 0.12], [h + 0.16, 0.34 * p], [e, 0.08]]); W.spine[2] = z * 0.1; W.head[0] = key(t, [[0, 0.32], [h + 0.1, 0.36], [e, 0]]);
        this.wantOff[1] = v3(p, s) * key(t, [[h, 0], [h + 0.17, 0.07 * p], [h + 0.34, 0]]);
        return 34;
      }
      case 'pass': {
        // Side of the foot: hip turned out, ankle locked, a short even swing.
        const h = a.hit, e = a.dur, p = 0.7 + 0.5 * (a.power ?? 0.4);
        W.hips[1] = z * key(t, [[0, -0.25], [h, 0.05], [h + 0.14, 0.22], [e, 0.05]]); W.hips[2] = -z * 0.1; W.hips[0] = 0.04;
        this.plan = this.plant(s, O, { from: h * 0.3, at: h + 0.02, to: h + 0.14, wide: 0.13, crouch: 0.06 });
        set('leg' + S, key(t, [[0, 0.45 * p], [h, -0.22], [h + 0.1, -0.75 * p], [e, -0.15]]), z * key(t, [[0, 0.5], [h, 0.95], [h + 0.12, 0.8], [e, 0]]), z * 0.16);
        W['shin' + S][0] = key(t, [[0, 0.95], [h, 0.38], [h + 0.1, 0.2], [e, 0.5]]); W['foot' + S][0] = -0.12;
        set('arm' + O, key(t, [[0, 0.2], [h + 0.1, -0.55], [e, -0.2]]), 0, -z * key(t, [[0, 0.75], [h + 0.1, 0.5], [e, 0.2]])); W['fore' + O][0] = -0.5; set('arm' + S, key(t, [[0, -0.3], [h + 0.1, 0.4], [e, 0.1]]), 0, z * 0.35); W['fore' + S][0] = -0.6;
        W.chest[1] = z * key(t, [[0, 0.2], [h + 0.1, -0.2], [e, 0]]); W.spine[0] = 0.12; W.head[0] = key(t, [[0, 0.3], [h, 0.3], [e, 0]]);
        return 30;
      }
      case 'tackle': {
        // Sink onto the standing leg and stab the other foot through the ball.
        const q = clamp(t / a.dur, 0, 1), k = key(q, [[0, 0], [0.38, 1], [0.6, 0.9], [1, 0]]);
        W.hips[1] = z * 0.4 * k; W.hips[0] = 0.12 * k; W.hips[2] = z * 0.1 * k;
        this.plan = this.plant(s, O, { at: a.dur * 0.35, to: a.dur * 0.7, wide: 0.17, crouch: 0.03 + 0.15 * k });
        set('leg' + S, -1.02 * k - 0.05, z * 0.35 * k, z * 0.1); W['shin' + S][0] = 0.22 + 0.2 * (1 - k); W['foot' + S][0] = -0.3 * k;
        set('arm' + O, -0.35 * k, 0, -z * (0.2 + 0.75 * k)); set('arm' + S, 0.55 * k, 0, z * (0.2 + 0.55 * k)); W['fore' + O][0] = W['fore' + S][0] = -0.6; W.spine[0] = 0.3 * k; W.chest[1] = -z * 0.25 * k; W.head[0] = 0.15 * k;
        return 26;
      }
      case 'slide': {
        const k = key(t, [[0, 0], [0.13, 1], [0.68, 1], [a.dur, 0]]);
        W.hips[0] = -1.05 * k; W.hips[2] = z * -0.35 * k; W.spine[0] = 0.42 * k; W.chest[0] = 0.25 * k; W.head[0] = 0.4 * k;
        set('leg' + S, -0.42 * k, 0, z * 0.12); W['shin' + S][0] = 0.1; W['foot' + S][0] = 0.25;
        set('leg' + O, -1.0 * k, -z * 0.5 * k, 0); W['shin' + O][0] = 1.95 * k;
        set('arm' + O, 0.95 * k, 0, -z * 0.75 * k); W['fore' + O][0] = -0.35; set('arm' + S, -0.5 * k, 0, z * 1.15 * k);
        this.wantOff[1] = -0.73 * k; this.wantOff[2] = -0.2 * k;
        return 26;
      }
      case 'down': {
        const deep = a.fall ? 1 : 0.35, k = key(t, [[0, 0], [0.2, 1], [a.dur * 0.6, 1], [a.dur, 0]]) * deep;
        W.hips[0] = 1.35 * k; W.spine[0] = 0.12; W.head[0] = -0.5 * k; this.wantOff[1] = -0.78 * k; this.wantOff[2] = 0.15 * k;
        set('armL', -2.35 * k, 0, 0.5); set('armR', -2.35 * k, 0, -0.5); W.foreL[0] = W.foreR[0] = -0.7 + 0.3 * k;
        set('legL', -0.15, 0, 0.12); set('legR', 0.12, 0, -0.12); W.shinL[0] = 0.5; W.shinR[0] = 0.9;
        return 20;
      }
      case 'dive': {
        // Load the near leg, push off, stretch, land on the side and slide.
        const d = s.diveSide, up = a.high, Q = d > 0 ? 'L' : 'R', F = d > 0 ? 'R' : 'L', e = a.dur, k = key(t, [[0, 0], [0.09, 0.22], [0.3, 1], [0.72, 1], [e, 0.72]]), push = key(t, [[0, 0], [0.07, 1], [0.24, 0.1], [0.3, 0]]);
        W.hips[2] = -d * key(t, [[0, 0], [0.09, 0.3], [0.28, lerp(1.35, 1.1, up)], [0.5, 1.52], [0.72, 1.5], [e, 1.3]]); W.chest[2] = -d * 0.16 * k; W.hips[1] = d * 0.22 * k; this.wantOff[0] = d * 0.34 * k;
        const low = -this.dims.hips + 0.2; this.wantOff[1] = key(t, [[0, 0], [0.07, -0.16], [0.26, lerp(low * 0.8, 0.22, up)], [0.46, lerp(low, low * 0.35, up)], [0.6, low], [e, low]]);
        // Both hands go to the ball; the lower arm leads.
        const r = lerp(2.35, 2.9, up) * k;
        set('arm' + Q, -r, 0, d * lerp(0.1, 0.28, k)); set('arm' + F, -r * 1.02, 0, d * 0.3 * k); W.foreL[0] = W.foreR[0] = key(t, [[0, -1.3], [0.24, -0.12], [0.6, -0.3], [e, -1.0]]); W.handL[0] = W.handR[0] = -0.3; W.clavL[2] = 0.25 * k; W.clavR[2] = -0.25 * k;
        W['leg' + Q][0] = key(t, [[0, -0.2], [0.07, -0.75], [0.26, 0.12], [0.6, -0.2], [e, -0.5]]); W['shin' + Q][0] = key(t, [[0, 0.3], [0.07, 1.2], [0.26, 0.12], [0.6, 0.45], [e, 0.9]]); W['leg' + Q][2] = -d * 0.05 * k; W['foot' + Q][0] = 0.6 * k;
        W['leg' + F][0] = key(t, [[0, -0.2], [0.26, -0.95], [0.6, -0.65], [e, -0.8]]); W['shin' + F][0] = key(t, [[0, 0.3], [0.26, 1.35], [0.6, 0.9], [e, 1.2]]); W['leg' + F][2] = -d * 0.02 * k; W['foot' + F][0] = 0.4;
        W.head[2] = d * 0.35 * k; W.spine[0] = 0.12 * push;
        return 30;
      }
      case 'skill': {
        const k = sin(clamp(t / a.dur, 0, 1) * PI);
        if (a.kind === 'stepover') {
          const q = t / a.dur;
          W['leg' + S][2] = z * 0.85 * sin(q * PI * 2) * 0.9; W['leg' + S][0] = -0.65 * k; W['shin' + S][0] = 0.5 * k + 0.2;
          W.chest[2] = -z * 0.28 * sin(q * PI * 2); W.hips[2] = z * 0.16 * sin(q * PI * 2);
        } else if (a.kind === 'cut' || a.kind === 'elastico') { W.hips[2] += -a.side * 0.42 * k; W.chest[2] = a.side * 0.2 * k; W['arm' + O][2] = -z * 1.1 * k; W['arm' + S][2] = z * 1.0 * k; }
        else if (a.kind === 'rainbow') { const q = clamp(t / 0.22, 0, 1); W['leg' + S][0] = lerp(-0.2, 0.75, q) * k; W['shin' + S][0] = 1.7 * k; W['shin' + O][0] = 0.5 * k; W.spine[0] = 0.4 * k; W.armL[2] = 0.9 * k; W.armR[2] = -0.9 * k; }
        else { W['leg' + S][0] = -0.6 * k; W['shin' + S][0] = 0.85 * k; W.armL[2] = 1.0 * k; W.armR[2] = -1.0 * k; W.spine[0] = 0.2; }
        return 26;
      }
      case 'overhead': {
        // Bicycle kick: up and over backwards, scissor the legs, land on the back, get up.
        const h = a.hit, k = key(t, [[0, 0], [h * 0.8, 1], [h + 0.3, 1], [a.dur, 0]]);
        W.hips[0] = key(t, [[0, 0], [h, -1.45], [h + 0.3, -1.5], [a.dur, -0.2]]); W.spine[0] = 0.22 * k; W.head[0] = 0.5 * k;
        this.wantOff[1] = key(t, [[0, -0.16], [0.08, -0.2], [h, 0.5], [h + 0.12, 0.42], [h + 0.34, -0.78], [h + 0.44, -0.78], [h + 0.6, -0.34], [a.dur, 0]]);
        set('leg' + S, key(t, [[0, 0.3], [h * 0.6, 0.35], [h, -1.55], [h + 0.14, -2.1], [h + 0.35, -0.7], [a.dur, 0]]), 0, z * 0.08);
        W['shin' + S][0] = key(t, [[0, 0.6], [h * 0.65, 1.7], [h, 0.08], [h + 0.35, 0.8], [a.dur, 0.2]]); W['foot' + S][0] = 0.35 * k;
        set('leg' + O, key(t, [[0, -0.2], [h * 0.55, -1.9], [h, -0.55], [h + 0.35, -0.9], [a.dur, 0]]), 0, -z * 0.12); W['shin' + O][0] = key(t, [[0, 0.3], [h * 0.55, 1.5], [h, 1.1], [a.dur, 0.2]]);
        set('armL', 0.85 * k, 0, 1.15 * k); set('armR', 0.85 * k, 0, -1.15 * k); W.foreL[0] = W.foreR[0] = -0.4;
        return 34;
      }
      case 'smash': {
        const k = key(t, [[0, 0], [0.1, 1], [0.32, 1], [a.dur, 0]]);
        W.spine[0] = 0.42 * k; W.chest[1] = -z * 0.75 * k; W.chest[2] = z * 0.25 * k; W.head[0] = -0.35 * k; this.wantOff[1] -= 0.1 * k;
        set('arm' + S, -0.35 * k, 0, z * 0.25); W['fore' + S][0] = -2.0 * k; set('arm' + O, 0.7 * k, 0, -z * 0.7 * k); W['fore' + O][0] = -1.1 * k;
        return 30;
      }
      case 'flung': {
        // Knocked off their feet, flat on the back, then a slow climb up.
        const e = a.dur, k = key(t, [[0, 0], [0.16, 1], [e * 0.62, 1], [e, 0]]), fly = key(t, [[0, 0], [0.12, 1], [0.34, 1], [0.48, 0]]), kick = sin(t * 22) * fly;
        W.hips[0] = -1.5 * k; W.hips[2] = (a.spin ?? 1) * 0.4 * fly; W.spine[0] = lerp(0.12, 0.45, fly) * k; W.head[0] = 0.45 * k;
        this.wantOff[1] = key(t, [[0, 0], [0.17, 0.35], [0.42, -0.76], [e * 0.62, -0.78], [e * 0.8, -0.32], [e, 0]]); const up = key(t, [[e * 0.6, 0], [e * 0.78, 1], [e, 0]]);
        set('armL', -0.6 * fly + kick * 0.5, 0, 1.35 * k); set('armR', -0.6 * fly - kick * 0.5, 0, -1.35 * k); W.foreL[0] = W.foreR[0] = -0.5;
        set('legL', -0.75 * fly - 0.15 * k + kick * 0.35, 0, 0.22 * k); set('legR', -0.95 * fly - 0.3 * k - kick * 0.35, 0, -0.22 * k); W.shinL[0] = 0.45 * k + 1.5 * up; W.shinR[0] = 0.7 * k + 1.1 * up; W.legL[0] -= 0.9 * up; W.legR[0] -= 0.5 * up;
        return 28;
      }
      case 'header': {
        const k = key(t, [[0, 0.3], [0.1, 1], [0.24, 0.4], [a.dur, 0]]);
        this.wantOff[1] = 0.32 * sin(clamp(t / a.dur + 0.12, 0, 1) * PI);
        W.spine[0] = key(t, [[0, -0.35], [0.1, 0.4], [0.3, 0.1]]); W.neck[0] = W.head[0] = key(t, [[0, -0.3], [0.1, 0.4], [0.3, 0]]);
        set('armL', 0.35, 0, 0.9 * k + 0.2); set('armR', 0.35, 0, -0.9 * k - 0.2); { const f = key(t, [[0, 0.4], [0.1, 1], [a.dur, 0.25]]); set('legL', 0.22 * f, 0, 0.08); set('legR', -0.3 * f, 0, -0.08); W.shinL[0] = 1.0 * f; W.shinR[0] = 0.75 * f; W.footL[0] = W.footR[0] = 0.45 * f; }
        return 28;
      }
      case 'throw': {
        if (a.in) { // a throw-in: both hands take the ball back behind the head, the back arches, then everything comes through and lets go above the forehead
          const h = a.hit, e = a.dur, p = 0.6 + 0.4 * (a.power ?? 0.6), q = key(t, [[0, -2.85], [h * 0.55, -3.3 - 0.15 * p], [h, -2.75], [h + 0.12, -1.9], [e, -0.9]]);
          set('armL', q, 0, -0.08); set('armR', q, 0, 0.08); W.foreL[0] = W.foreR[0] = key(t, [[0, -1.0], [h * 0.55, -1.75], [h, -0.35], [h + 0.12, -0.15], [e, -0.4]]); W.handL[0] = W.handR[0] = key(t, [[0, -0.2], [h, 0.1], [h + 0.1, 0.5], [e, 0.1]]);
          W.spine[0] = key(t, [[0, -0.05], [h * 0.55, -0.26 * p], [h, 0.1], [h + 0.14, 0.34 * p], [e, 0.12]]); W.chest[0] = key(t, [[0, 0], [h * 0.55, -0.2 * p], [h, 0.08], [h + 0.14, 0.22 * p], [e, 0.06]]);
          return 30;
        }
        const q = key(t, [[0, -2.7], [a.hit, -1.5], [a.dur, -0.6]]);
        set('armL', q, 0, -0.05); set('armR', q, 0, 0.05); W.foreL[0] = W.foreR[0] = key(t, [[0, -1.0], [a.hit, -0.1], [a.dur, -0.3]]); W.spine[0] = key(t, [[0, -0.2], [a.hit, 0.28], [a.dur, 0.1]]);
        return 30;
      }
      case 'ready': { set('armL', -2.75, 0, 0.0); set('armR', -2.75, 0, 0.0); W.foreL[0] = W.foreR[0] = -0.75; return 12; }
    }
  }
}

// Which joints a hand-made movement takes over; the rest keep moving as recorded. No list: all of them.
const ARMS = ['clavL', 'armL', 'foreL', 'handL', 'clavR', 'armR', 'foreR', 'handR'];
const PARTS = { hold: ARMS, ready: ARMS, throw: [...ARMS, 'spine', 'chest'], smash: [...ARMS, 'spine', 'chest', 'head'] };
const ORDER = ['hips', 'spine', 'chest', 'neck', 'head', 'clavL', 'armL', 'foreL', 'handL', 'clavR', 'armR', 'foreR', 'handR', 'legL', 'shinL', 'footL', 'legR', 'shinR', 'footR'];
const euler = (o, k, [x, y, z]) => { const a = cos(x / 2), b = cos(y / 2), c = cos(z / 2), d = sin(x / 2), e = sin(y / 2), f = sin(z / 2); o[k] = d * b * c + a * e * f; o[k + 1] = a * e * c - d * b * f; o[k + 2] = a * b * f + d * e * c; o[k + 3] = a * b * c - d * e * f; };

// Whole recorded movements: how the seconds of the match's action map onto the seconds of the recording.
const WHOLE = {
  // leaves the grass as the action starts, lands as it ends. If the match says when the head meets the ball (hit), he is at the top of the jump then.
  header: (a) => ({ kind: 'jump', t: a.hit != null ? Math.max(0, 0.65 + (a.t - a.hit) * 1.3) : 0.28 + (a.t / a.dur) * 0.74 }),
  down: (a) => a.fall ? { kind: 'roll', t: (a.t / a.dur) * 1.62, travel: 0.35 } : null, // fouled at a run: over the shoulder and back onto the feet
};
// A recording comes to rest over its last half second and then moves a little to and fro, instead of freezing.
const tail = (t, end, k = 0.5) => { const x = t - end + k * 2; return x < 0 ? t : end - k * 2 + k * 1.9 * (1 - Math.exp(-x / (k * 1.9))) - k * 0.12 * (1 - cos(x * 1.7)) * min(1, x / 2); };
const mulL = (q, j, x, y, z, tmp) => { euler(tmp, 0, [x, y, z]); qmul(q, j * 4, tmp, 0, q, j * 4); };

export class Animator {
  constructor(mesh, seed = 0) {
    this.face = new Face(mesh, seed); this.m = mesh; const half = mesh.bones.legL.position.x, d = { ...mesh.dims, half }; this.leg = (d.thigh + d.shin) / LEGS.leg;
    this.hand = new Poser(mesh, seed); this.move = new Mover(seed % 1); this.blend = new Blend(); this.feet = new Feet(d); this.q = new Float32Array(76); this.h = [0, 0, 0]; this.look = 0; this.yaw = null; this.src = ''; this.tmp = new Float32Array(4); this.lean = this.wide = 0;
    this.tilt = [0, 0]; this.acc = [0, 0]; this.wv = null; this.sit = 0; this.still = true; this.carry = [0, 0]; this.from = null; this.stag = 0; this.pump = this.loose = 0; this.aim = null; this.aimW = 0; this.push = [0, 0, 0];
  }

  // A whole movement has carried the body away from where it began, and turned it: from now on it stands here. Returns how far, to its
  // left and ahead, and the turn. The caller moves the group by as much.
  land() {
    const q = this.q, x = 2 * (q[0] * q[2] + q[3] * q[1]), z = 1 - 2 * (q[0] ** 2 + q[1] ** 2), a = Math.hypot(x, z) > 0.3 ? Math.atan2(x, z) : 0, out = { x: this.carry[0] + this.h[0], z: this.carry[1] + this.h[2], a };
    this.blend.hip && (this.blend.hip[0] = this.blend.hip[2] = 0); this.blend.turn(a); this.carry = [0, 0]; this.from = null; this.src = ''; this.yaw += a; this.feet.yaw += a; return out;
  }

  // s: { speed, forward, side, lean, act, holding, stamina, lookAt, idle, ready, left, diveSide } all in the player's own frame.
  // ball: where the ball is while he has it at his feet, [to his left, up, ahead] in the body's own units, or null.
  // idle: play has stopped. ready: play is on and the ball is near, or he keeps goal.
  update(dt, s) {
    this.face.update(dt, s); const size = this.m.size, u = size * this.leg, yaw = this.m.group.rotation.y, d = yaw - (this.yaw ?? yaw), w = dt > 0 ? clamp((d - 2 * PI * Math.round(d / (2 * PI))) / dt, -14, 14) : 0; this.yaw = yaw;
    const type = s.act?.type, whole = s.act?.clip ? { ...s.act, kind: s.act.clip, t: s.act.loop ? s.act.t : tail(s.act.t, LENGTH[s.act.clip], s.act.rest), travel: 1 } : type && WHOLE[type] ? WHOLE[type](s.act) : null, lunge = type === 'tackle', kick = type === 'shot' || type === 'pass' || type === 'clear' || lunge, stumble = type === 'down' && !whole;
    const part = whole ? null : s.act ? PARTS[type] : s.holding ? PARTS.hold : null, full = s.act && !part && !kick && !whole && !stumble, M = this.move, q = this.q, h = this.h, tmp = this.tmp;
    this.feet.move(dt, s.side / size, s.forward / size, w);
    // Weight: a body leans the way it is being pushed. Into the run when it speeds up, back when it brakes, into
    // the bend when it turns, and further forward the faster it goes.
    const v = s.speed / size;
    if (dt > 0) {
      const sy = sin(yaw), cy = cos(yaw), wx = s.side * cy + s.forward * sy, wz = s.forward * cy - s.side * sy, g = min(1, dt * 30), k = min(1, dt * 5.5);
      if (this.wv) { const ax = clamp((wx - this.wv[0]) / dt, -30, 30), az = clamp((wz - this.wv[1]) / dt, -30, 30); this.acc[0] += (ax - this.acc[0]) * g; this.acc[1] += (az - this.acc[1]) * g; } else this.acc = [0, 0];
      this.wv = [wx, wz]; const af = this.acc[0] * sy + this.acc[1] * cy, as = this.acc[0] * cy - this.acc[1] * sy;
      const fwd = clamp(af * 0.02, -0.17, 0.24) + ss(5, 8, v) * 0.1 * (s.forward >= 0 ? 1 : 0), side = clamp(as * 0.024, -0.3, 0.3) * ss(1, 3.5, v);
      this.tilt[0] += (fwd - this.tilt[0]) * k; this.tilt[1] += (-side - this.tilt[1]) * k;
    }
    // Not going anywhere: at ease when play has stopped, on bent knees when it is on.
    this.still = s.speed < (this.still ? 0.5 : 0.3) && !s.act; const keeper = s.ready === 2;
    const stand = this.still ? (keeper && !s.idle && !s.holding ? 'ready' : 'stand') : false;
    // A tackle is a real kick, cut short and low: the foot goes for the ball, the body sinks over the standing leg.
    const strike = lunge ? { t: s.act.t, hit: s.act.dur * 0.42, dur: s.act.dur } : kick ? s.act : null;
    M.update(dt, s.side / u, s.forward / u, w, { stand, kick: strike, left: !!s.left, whole });
    let jump = M.jumped, half = kick ? 0.05 : whole ? 0.07 : 0.085; q.set(M.q); h[0] = M.o[0] * this.leg; h[1] = M.o[1] * this.leg; h[2] = M.o[2] * this.leg;
    const src = full || part ? type ?? 'hold' : whole ? whole.kind : 'real', again = s.act && !s.act.clip && type === this.last && s.act.t < this.when - 0.08; // online, the time may step back a little
    this.last = type; this.when = s.act?.t ?? 0;
    if (src !== this.src || again) { jump = true; half = full ? 0.065 : 0.09; if (full || part) this.hand.high = null; if (whole) this.from = [this.feet.x, this.feet.z, this.feet.yaw]; }
    if (full || part) {
      this.hand.update(dt, { ...s, lookAt: full ? s.lookAt : null }, again); const c = this.hand.cur;
      for (const j of part ?? ORDER) euler(q, ORDER.indexOf(j) * 4, c[j]);
      if (full) for (let i = 0; i < 3; i++) h[i] = this.hand.at[i];
    } else this.look = this.hand.look;
    this.src = src;
    if (whole?.wide) h[0] *= whole.wide; if (whole?.lift) h[1] += whole.lift; if (whole?.roll) mulL(q, 0, 0, 0, whole.roll, tmp); // a dive fitted to where the ball goes
    // A tumble covers ground the match does not give it. It is shown part of the way; what is left stays until he runs on.
    if (whole?.travel && this.from) {
      const F = this.feet, dx = F.x - this.from[0], dz = F.z - this.from[1], a = F.yaw, c0 = cos(this.from[2]), s0 = sin(this.from[2]), k = whole.travel;
      const wx = (h[0] * c0 + h[2] * s0) * k - dx, wz = (h[2] * c0 - h[0] * s0) * k - dz; this.carry[0] = wx * cos(a) - wz * sin(a); this.carry[1] = wx * sin(a) + wz * cos(a); h[0] = h[2] = 0;
    } else if (this.carry[0] || this.carry[1]) { const k = Math.exp(-dt * (0.25 + s.speed * 0.8)); this.carry[0] *= k; this.carry[1] *= k; if (Math.hypot(this.carry[0], this.carry[1]) < 0.01 || s.reset) this.carry[0] = this.carry[1] = 0; }
    if (!full && !whole) {
      steer(q, h, M.steer); level(q, kick ? 0.25 : 0.75);
      // Standing about: boots as wide as the hips.
      this.wide += ((s.speed < 0.5 && !kick && stand !== 'ready' ? 0.055 : 0) - this.wide) * min(1, dt * 5); if (this.wide > 0.002) for (const [S, g] of [['L', 1], ['R', -1]]) for (const [j, k] of [['leg', g], ['foot', -g]]) { const i = ORDER.indexOf(j + S) * 4; euler(tmp, 0, [0, 0, k * this.wide]); qmul(q, i, tmp, 0, q, i); }
      // A pass swings less than a shot, a tackle less again. Quicker than any recording: lean in a little more.
      if (type === 'pass' || lunge) { const S = s.left ? 'L' : 'R', a = (lunge ? 0.38 : 0.3) * ss(strike.hit * 0.5, strike.hit + 0.08, strike.t); for (const j of ['leg' + S, 'spine', 'chest']) { const k = ORDER.indexOf(j) * 4; q[k] *= 1 - a; q[k + 1] *= 1 - a; q[k + 2] *= 1 - a; const l = Math.hypot(q[k], q[k + 1], q[k + 2], q[k + 3]); for (let i = 0; i < 4; i++) q[k + i] /= l; } }
      // Sprinting: the arms drive harder than in the recorded runs, which are slower.
      this.pump += (ss(5.6, 7.6, v) * (s.forward > 0 ? 1 : 0) - this.pump) * min(1, dt * 4);
      if (this.pump > 0.02 && !part && !kick) { const sw = q[ORDER.indexOf('legR') * 4] - q[ORDER.indexOf('legL') * 4]; mulL(q, ORDER.indexOf('armL'), -sw * 0.55 * this.pump, 0, 0, tmp); mulL(q, ORDER.indexOf('armR'), sw * 0.55 * this.pump, 0, 0, tmp); mulL(q, ORDER.indexOf('foreL'), -0.3 * this.pump, 0, 0, tmp); mulL(q, ORDER.indexOf('foreR'), -0.3 * this.pump, 0, 0, tmp); }
      // Walking and jogging: arms hang looser than on the recorded runners, and the shoulders turn against the hips.
      this.loose += (ss(0.6, 1.6, v) * (1 - ss(4.6, 6, v)) - this.loose) * min(1, dt * 4);
      if (this.loose > 0.02 && !part && !kick) { const k = this.loose, sw = q[ORDER.indexOf('legR') * 4] - q[ORDER.indexOf('legL') * 4]; mulL(q, ORDER.indexOf('chest'), 0, -sw * 0.16 * k, 0, tmp); mulL(q, ORDER.indexOf('armL'), -sw * 0.32 * k, 0, 0, tmp); mulL(q, ORDER.indexOf('armR'), sw * 0.32 * k, 0, 0, tmp); const open = 0.32 * k * (1 - ss(2.5, 4.5, v) * 0.6); mulL(q, ORDER.indexOf('foreL'), open, 0, 0, tmp); mulL(q, ORDER.indexOf('foreR'), open, 0, 0, tmp); }
      // Knocked off balance by a tackle: the legs keep going while the body pitches forward, the arms fly out and the knees give.
      this.stag += ((stumble ? key(s.act.t / s.act.dur, [[0, 0], [0.3, 1], [0.6, 0.85], [1, 0]]) : 0) - this.stag) * min(1, dt * 16);
      if (this.stag > 0.01) { const k = this.stag, z = s.left ? 1 : -1; mulL(q, ORDER.indexOf('spine'), 0.28 * k, 0, z * 0.1 * k, tmp); mulL(q, ORDER.indexOf('chest'), 0.2 * k, z * 0.25 * k, 0, tmp); mulL(q, ORDER.indexOf('armL'), -0.35 * k, 0, 0.75 * k, tmp); mulL(q, ORDER.indexOf('armR'), 0.25 * k, 0, -0.6 * k, tmp); mulL(q, ORDER.indexOf('head'), -0.25 * k, 0, 0, tmp); }
      if (s.lookAt != null) { const a = clamp(s.lookAt, -1.1, 1.1); this.look = lerp(this.look, a, min(1, dt * 6)); for (const [j, k] of [['head', 0.45], ['neck', 0.3], ['chest', 0.1]]) { const i = ORDER.indexOf(j) * 4; euler(tmp, 0, [0, this.look * k, 0]); qmul(q, i, tmp, 0, q, i); } }
      this.hand.look = this.look;
    } else if (type === 'header') { const k = key(s.act.t / s.act.dur, [[0, -0.5], [0.22, 1], [0.6, 0.2], [1, 0]]); mulL(q, ORDER.indexOf('spine'), 0.2 * k, 0, 0, tmp); mulL(q, ORDER.indexOf('neck'), 0.25 * k, 0, 0, tmp); mulL(q, ORDER.indexOf('head'), 0.25 * k, 0, 0, tmp); } // the neck snaps the head through the ball
    this.blend.apply(dt, q, h, jump, half);
    h[0] += this.push[0]; h[1] += this.push[1]; h[2] += this.push[2];
    // Knees: a little bent whenever play is on and he is waiting, more for a low tackle or a stagger.
    const sit = (this.still && s.ready === 1 ? 0.035 : 0) + (lunge ? 0.09 * key(s.act.t / s.act.dur, [[0, 0], [0.42, 1], [1, 0]]) : 0) + 0.13 * this.stag;
    this.sit += (sit - this.sit) * min(1, dt * (lunge ? 14 : 6));
    if (!full && !(whole && (whole.kind === 'roll' || whole.travel === 1))) {
      const sp = s.speed || 1, air = !!whole, lean = [this.tilt[0] * (kick ? 0.4 : 1) + (this.still && s.ready === 1 ? 0.05 : 0) + (lunge ? 0.16 * this.sit / 0.09 : 0) + 0.3 * this.stag, this.tilt[1] * (kick ? 0.4 : 1)];
      this.feet.fix(dt, q, h, air ? 0 : M.down, whole ? 1 : M.stride, s.speed > 0.3 ? s.side / sp : 0, s.speed > 0.3 ? s.forward / sp : 1, s.speed < 0.6, whole ? null : lean, whole ? 0 : this.sit * size);
    } else this.feet.s.L.on = this.feet.s.R.on = false;
    // The boot meets the ball. Whatever the swing, in the last moments the striking foot goes to where the ball really is,
    // and the body moves after it when the leg alone cannot get there. Once the ball has gone the foot swings on through that spot.
    const touch = (kick && !lunge) || type === 'overhead';
    if (touch) {
      const a = s.act, up = type === 'overhead';
      if (s.ball) { this.aim = up ? [s.ball[0], s.ball[1] - 0.07 / size, s.ball[2] + 0.07 / size] : [s.ball[0], max(0.05 / size, s.ball[1] - 0.03 / size), s.ball[2] - 0.09 / size]; this.aimW = ss(a.hit - (up ? 0.16 : 0.2), a.hit - 0.03, a.t); }
      else this.aimW = max(0, this.aimW - dt / (up ? 0.07 : 0.1));
      if (this.aim && this.aimW > 0.001) {
        const out = this.feet.reach(q, h, s.left ? 'L' : 'R', this.aim, this.aimW), k = this.aimW * 0.7; if (!up) out[1] = 0;
        for (let i = 0; i < 3; i++) this.push[i] = clamp(this.push[i] + out[i] * k, -0.5, 0.5);
      }
    } else { this.aim = null; this.aimW = 0; }
    if (!touch || !s.ball) { const k = Math.exp(-dt * (touch ? 4 : 9)); for (let i = 0; i < 3; i++) this.push[i] = abs(this.push[i]) < 0.002 ? 0 : this.push[i] * k; }
    ORDER.forEach((j, i) => this.m.bones[j].quaternion.set(q[i * 4], q[i * 4 + 1], q[i * 4 + 2], q[i * 4 + 3]));
    this.m.bones.hips.position.set(h[0] + this.carry[0], h[1], h[2] + this.carry[1]);
  }
}
