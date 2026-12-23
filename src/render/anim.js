// Poses a body from what the match says a player is doing. All movement is made here from joint
// angles; there are no animation files. Angles in radians: for a leg or arm, negative x swings it
// forward; positive x bends a knee, negative x bends an elbow; positive z leans or lifts to their left.
const { sin, cos, max, min, abs, PI } = Math;
const clamp = (v, a, b) => min(b, max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
const ss = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
// Keyframes: key(t, [[time, value], ...]) with eased steps.
const key = (t, ks) => { if (t <= ks[0][0]) return ks[0][1]; for (let i = 1; i < ks.length; i++) if (t < ks[i][0]) return lerp(ks[i - 1][1], ks[i][1], ss(ks[i - 1][0], ks[i][0], t)); return ks[ks.length - 1][1]; };

const JOINTS = ['hips', 'spine', 'chest', 'neck', 'head', 'armL', 'foreL', 'handL', 'armR', 'foreR', 'handR', 'legL', 'shinL', 'footL', 'legR', 'shinR', 'footR'];
const THIGH = 0.435, SHIN = 0.42, HIP = 0.94;

export class Animator {
  constructor(mesh, seed = 0) {
    this.m = mesh; this.phase = seed * 6.28; this.seed = seed; this.t = seed * 10;
    this.cur = {}; this.want = {};
    for (const j of JOINTS) { this.cur[j] = [0, 0, 0]; this.want[j] = [0, 0, 0]; }
    this.off = [0, 0, 0]; this.wantOff = [0, 0, 0]; // whole-body offset: sideways, up, forward
    this.look = 0; this.speed = 0;
  }

  // s: { speed, forward, side, lean, act, holding, stamina, lookAt, idle } all in the player's own frame
  update(dt, s) {
    this.t += dt;
    const W = this.want;
    for (const j of JOINTS) { W[j][0] = W[j][1] = W[j][2] = 0; }
    this.wantOff[0] = this.wantOff[1] = this.wantOff[2] = 0;
    this.speed = lerp(this.speed, s.speed, min(1, dt * 12));
    let snap = 16;
    this.move(dt, s);
    if (s.holding) this.hold();
    if (s.act) snap = this.act(s) ?? snap;
    // Eyes on the ball.
    if (s.lookAt != null) { const a = clamp(s.lookAt, -1.1, 1.1); this.look = lerp(this.look, a, min(1, dt * 6)); W.head[1] += this.look * 0.6; W.neck[1] += this.look * 0.35; }

    const k = 1 - Math.exp(-dt * snap);
    for (const j of JOINTS) {
      const c = this.cur[j], w = W[j], b = this.m.bones[j];
      for (let i = 0; i < 3; i++) c[i] += (w[i] - c[i]) * k;
      b.rotation.set(c[0], c[1], c[2]);
    }
    for (let i = 0; i < 3; i++) this.off[i] += (this.wantOff[i] - this.off[i]) * k;
    this.ground(s);
  }

  // Put the lower foot on the grass, whatever the legs are doing.
  ground(s) {
    const c = this.cur, legLen = (S) => {
      const a = c['leg' + S][0] + c.hips[0], b = a + c['shin' + S][0], f = b + c['foot' + S][0];
      const side = cos(c['leg' + S][2] + c.hips[2]);
      return (THIGH * cos(a) + SHIN * cos(b)) * side + max(0.085 * cos(f), 0.085 * cos(f) + 0.17 * sin(f));
    };
    const free = s.act && (s.act.type === 'dive' || s.act.type === 'slide' || s.act.type === 'down' || s.act.type === 'overhead' || s.act.type === 'flung');
    const h = free ? HIP : max(legLen('L'), legLen('R'));
    const hips = this.m.bones.hips;
    hips.position.set(this.off[0], 0.98 - (HIP - h) + this.off[1], this.off[2]);
  }

  move(dt, s) {
    const W = this.want, v = this.speed / this.m.scale, back = s.forward < -0.3 ? -1 : 1;
    const run = ss(2.2, 5, v), sprint = ss(5.4, 8, v), walk = ss(0.15, 1.2, v);
    const cycle = clamp(1.05 + v * 0.36, 1.2, 3.8);
    this.phase += ((v * dt) / cycle) * 2 * PI * back;
    const ph = this.phase, br = sin(this.t * (1.6 + (1 - (s.stamina ?? 1)) * 2.4));
    const amp = lerp(lerp(0, 0.42, walk), lerp(0.66, 0.98, sprint), run);
    const sideways = clamp(s.side / 3, -1, 1) * (1 - run * 0.7);

    // Ready stance when still, then a gait that lengthens and lifts with speed.
    const rest = 1 - walk;
    for (const [S, o, z] of [['L', 0, 1], ['R', PI, -1]]) {
      const a = ph + o, f = sin(a);
      const drive = f > 0 ? f * 1.12 : f * 0.86;
      W['leg' + S][0] = -amp * drive - 0.1 * run - 0.14 * rest;
      W['leg' + S][2] = z * (0.085 * rest + 0.01) + sideways * 0.3 * cos(a);
      const swing = max(0, cos(a + 0.45));
      W['shin' + S][0] = 0.12 + 0.1 * run + lerp(0.72, lerp(1.35, 1.85, sprint), run) * walk * Math.pow(swing, 1.25) + 0.22 * run * max(0, -cos(a)) + 0.14 * rest;
      W['foot' + S][0] = -0.1 * rest - 0.02 + walk * (0.5 * max(0, -sin(a - 0.3)) * lerp(0.6, 1, run) - 0.22 * max(0, f) * (1 - sprint));
      // Arms swing against the legs with bent elbows.
      const g = sin(ph + o + PI);
      W['arm' + S][0] = -g * lerp(0.4 * walk, lerp(0.62, 0.95, sprint), run) + 0.08 * run;
      W['arm' + S][2] = z * (0.1 + 0.1 * run + 0.1 * rest);
      W['arm' + S][1] = -z * 0.15 * run;
      W['fore' + S][0] = -lerp(0.32 + 0.12 * rest, 1.45, run) - g * 0.28 * run;
      W['hand' + S][0] = -0.12;
    }
    W.hips[1] = -sin(ph) * lerp(0.05, 0.16, run) * walk;
    W.chest[1] = sin(ph) * lerp(0.08, 0.3, run) * walk;
    W.spine[0] = 0.03 + 0.05 * rest + 0.06 * run + 0.11 * sprint; W.chest[0] = 0.03 + 0.05 * sprint + br * 0.012;
    W.head[0] = -0.06 - 0.14 * sprint; W.neck[0] = 0.02;
    W.hips[2] = clamp(s.lean, -1, 1) * 0.3 + sin(ph) * 0.03 * walk;
    W.spine[2] = -clamp(s.lean, -1, 1) * 0.1;
    this.wantOff[1] = abs(sin(ph + 0.6)) * 0.05 * run; // both feet leave the ground when running
    if (s.idle) { // relaxed, for menus and before kick-off
      const w = sin(this.t * 0.6 + this.seed * 9);
      W.hips[2] += w * 0.03; W.legL[2] += -w * 0.03; W.legR[2] += -w * 0.03; W.chest[1] += w * 0.05; W.head[1] += sin(this.t * 0.43 + this.seed * 5) * 0.25;
    }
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
        const p = 0.6 + 0.4 * (a.power ?? 0.6), h = a.hit;
        set('leg' + S, key(t, [[0, 0.45], [h * 0.55, 0.85 * p], [h, -0.35], [h + 0.12, -1.35 * p], [h + 0.42, -0.1]]), 0, z * 0.18);
        W['shin' + S][0] = key(t, [[0, 0.9], [h * 0.55, 1.75], [h, 0.22], [h + 0.14, 0.08], [h + 0.42, 0.4]]);
        W['foot' + S][0] = 0.55;
        set('leg' + O, -0.12, 0, -z * 0.12); W['shin' + O][0] = 0.32;
        set('arm' + O, key(t, [[0, -0.2], [h, -0.75], [h + 0.2, 0.5]]), 0, -z * key(t, [[0, 1.0], [h, 1.35], [h + 0.35, 0.5]])); W['fore' + O][0] = -0.35;
        set('arm' + S, key(t, [[0, 0.2], [h, 0.7], [h + 0.2, -0.5]]), 0, z * 0.6); W['fore' + S][0] = -0.6;
        W.chest[1] = key(t, [[0, z * 0.4], [h, -z * 0.1], [h + 0.15, -z * 0.45]]); W.hips[1] = key(t, [[0, z * 0.35], [h + 0.1, -z * 0.35], [h + 0.4, 0]]);
        W.spine[0] = key(t, [[0, -0.05], [h, 0.18], [h + 0.15, 0.32]]); W.hips[2] = -z * 0.14; W.head[0] = 0.25;
        this.wantOff[1] = key(t, [[h, 0], [h + 0.15, 0.07 * p], [h + 0.36, 0]]);
        return 34;
      }
      case 'pass': {
        const h = a.hit;
        set('leg' + S, key(t, [[0, 0.5], [h, -0.15], [h + 0.1, -0.7], [h + 0.26, -0.1]]), z * 0.55, z * 0.12);
        W['shin' + S][0] = key(t, [[0, 0.85], [h, 0.35], [h + 0.26, 0.25]]);
        W['shin' + O][0] = 0.3; W['arm' + O][2] = -z * 0.6; W['arm' + S][2] = z * 0.45;
        return 30;
      }
      case 'tackle': {
        const k = sin(clamp(t / a.dur, 0, 1) * PI);
        set('leg' + S, -1.05 * k, 0, z * 0.1); W['shin' + S][0] = 0.15; W['foot' + S][0] = -0.35 * k;
        set('leg' + O, 0.25 * k); W['shin' + O][0] = 0.75 * k + 0.1;
        set('arm' + O, -0.4, 0, -z * 0.95 * k); set('arm' + S, 0.5, 0, z * 0.8 * k); W.spine[0] = 0.24 * k;
        return 30;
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
        set('armL', -1.9 * k, 0, 0.45); set('armR', -1.9 * k, 0, -0.45); W.foreL[0] = W.foreR[0] = -0.7;
        set('legL', -0.15, 0, 0.12); set('legR', 0.12, 0, -0.12); W.shinL[0] = 0.5; W.shinR[0] = 0.9;
        return 20;
      }
      case 'dive': {
        // Sideways: tip the body over towards the ball with both arms stretched out.
        const d = s.diveSide, up = a.high, k = key(t, [[0, 0], [0.06, 0.25], [0.3, 1], [0.7, 1], [a.dur, 0.55]]);
        W.hips[2] = -d * 1.42 * k; this.wantOff[0] = d * 0.32 * k;
        this.wantOff[1] = key(t, [[0, 0], [0.24, lerp(-0.62, 0.28, up)], [0.46, lerp(-0.76, -0.25, up)], [0.58, -0.8], [a.dur, -0.62]]);
        const reach = 2.75;
        set('armL', -reach * k, 0, 0.12 + d * 0.1); set('armR', -reach * k, 0, -0.12 + d * 0.1); W.foreL[0] = W.foreR[0] = -0.15;
        set(d > 0 ? 'legL' : 'legR', 0.15, 0, 0); set(d > 0 ? 'legR' : 'legL', -0.55 * k, 0, -d * 0.35 * k);
        W[d > 0 ? 'shinR' : 'shinL'][0] = 0.95 * k; W[d > 0 ? 'shinL' : 'shinR'][0] = 0.3;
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
        set('armL', 0.35, 0, 0.9 * k + 0.2); set('armR', 0.35, 0, -0.9 * k - 0.2); W.shinL[0] = W.shinR[0] = 0.85 * k;
        return 28;
      }
      case 'throw': {
        const q = key(t, [[0, -2.7], [a.hit, -1.5], [a.dur, -0.6]]);
        set('armL', q, 0, -0.05); set('armR', q, 0, 0.05); W.foreL[0] = W.foreR[0] = key(t, [[0, -1.0], [a.hit, -0.1], [a.dur, -0.3]]); W.spine[0] = key(t, [[0, -0.2], [a.hit, 0.28], [a.dur, 0.1]]);
        return 30;
      }
      case 'ready': { set('armL', -2.75, 0, 0.0); set('armR', -2.75, 0, 0.0); W.foreL[0] = W.foreR[0] = -0.75; return 12; }
      case 'celebrate': {
        const k = ss(0, 0.35, t), jump = t > 2 ? max(0, sin((t - 2) * 6.5)) : 0, spread = t < 2 ? 1 : 0;
        // Arms out like a plane on the run, then leaping with fists up.
        for (const [Q, zz] of [['L', 1], ['R', -1]]) { set('arm' + Q, spread ? -0.1 : -2.5, 0, zz * (spread ? 1.45 : 0.35) * k); W['fore' + Q][0] = spread ? -0.12 : -0.5 - jump * 0.3; }
        W.head[0] = -0.3; W.spine[0] = -0.06; this.wantOff[1] = jump * 0.36;
        if (jump > 0) W.shinL[0] = W.shinR[0] = 0.75 * jump;
        return 14;
      }
    }
  }
}
