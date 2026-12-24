// Peter's ball tricks on the title page: a routine of about fifteen seconds that repeats.
//
// The ball decides everything. TOUCHES lists when it is touched and by which part of the body. The body is posed for
// each of those moments, the ball is put on that part, and between touches it simply flies under gravity. So ball and
// boot always meet, for a player of any height. Legs are solved from where the feet should be: a standing foot stays put.
// Units are metres on a player 1.6 m tall. x: his left, y: up, z: the way he faces. Angles as in anim.js.
import * as T from '../../vendor/three.js';

const { sin, cos, min, max, abs, PI, acos, atan2, hypot } = Math;
const clamp = (v, a, b) => min(b, max(a, v)), ss = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const ANKLE = 0.079, R = 0.11, G = 9.81;

// Where the middle of the ball sits when it touches, seen from the joint named first. Checked by tools/dev/tricks.html.
const SPOT = { foot: ['foot', 0, 0.114, 0.128], laces: ['foot', 0, 0.112, 0.125], thigh: ['leg', 0, -0.27, 0.205], head: ['head', 0, 0.196, 0.16] };

export const STRIKE = 11.75, LENGTH = 15.6;
const CATCH = 0.7, FLICK = 1.75;
const TOUCHES = [
  [FLICK, 'foot', 'R'], [2.35, 'foot', 'L'], [2.93, 'foot', 'R'], [3.51, 'foot', 'L'],
  [4.2, 'thigh', 'R'], [4.68, 'thigh', 'L'], [5.16, 'thigh', 'R'],
  [5.9, 'head'], [6.42, 'head'], [6.94, 'head'],
  [7.62, 'foot', 'R'], [8.15, 'foot', 'R'], [8.7, 'foot', 'R'], [9.25, 'foot', 'L'], [9.8, 'foot', 'R'], [10.42, 'foot', 'R'],
  [STRIKE, 'laces', 'R'],
];
const AROUND = [[8.15, 8.7], [9.8, 10.42]]; // the right foot goes once around the ball between these touches

// --- smooth curves through [time, [values]] that repeat, and never swing past a key
class Track {
  constructor(keys) {
    const k = keys.map(([t, v]) => [t, Array.isArray(v) ? v : [v]]).sort((a, b) => a[0] - b[0]);
    const wrap = (e, by) => [e[0] + by, e[1]]; this.k = [wrap(k[k.length - 1], -LENGTH), ...k, wrap(k[0], LENGTH)]; const n = this.k.length; this.n = k[0][1].length;
    this.m = this.k.map((_, i) => this.k[0][1].map((__, c) => {
      const a = this.k[i ? i - 1 : n - 3], b = this.k[i], d = this.k[i < n - 1 ? i + 1 : 2], h0 = i ? b[0] - a[0] : this.k[n - 2][0] - a[0], h1 = i < n - 1 ? d[0] - b[0] : d[0] - this.k[1][0];
      const s0 = (b[1][c] - a[1][c]) / (h0 || 1), s1 = (d[1][c] - b[1][c]) / (h1 || 1); return s0 * s1 <= 0 ? 0 : (3 * (h0 + h1)) / ((2 * h1 + h0) / s0 + (h1 + 2 * h0) / s1);
    }));
    this.out = new Array(this.n).fill(0);
  }
  at(t) {
    let i = 0; while (i < this.k.length - 2 && this.k[i + 1][0] <= t) i++;
    const [t0, a] = this.k[i], [t1, b] = this.k[i + 1], h = t1 - t0 || 1, u = clamp((t - t0) / h, 0, 1), u2 = u * u, u3 = u2 * u;
    for (let c = 0; c < this.n; c++) this.out[c] = (2 * u3 - 3 * u2 + 1) * a[c] + (u3 - 2 * u2 + u) * h * this.m[i][c] + (3 * u2 - 2 * u3) * b[c] + (u3 - u2) * h * this.m[i + 1][c];
    return this.out;
  }
}

// --- the routine, as keys for every part of the body
function routine() {
  const K = { hip: [], tilt: [], spine: [], chest: [], head: [], gaze: [], armL: [], foreL: [], armR: [], foreR: [], footL: [], turnL: [], footR: [], turnR: [], outL: [], outR: [] };
  const put = (c, t, v) => K[c].push([t, v]), S = STRIKE;
  const home = { L: [0.12, ANKLE, 0], R: [-0.12, ANKLE, 0] }, z = { L: 1, R: -1 }, other = { L: 'R', R: 'L' };
  const stand = (Q, t) => { put('foot' + Q, t, home[Q]); put('turn' + Q, t, [0, z[Q] * 0.22, 0]); put('out' + Q, t, z[Q] * 0.12); };
  const arms = (t, l, r, el = -0.7, er = -0.7) => { put('armL', t, l); put('armR', t, r); put('foreL', t, el); put('foreR', t, er); };

  // Catch it: the foot goes up to meet the ball, gives with it, and holds it there, arms out for balance.
  stand('L', 0); stand('R', 0.12);
  put('footR', 0.45, [-0.08, 0.3, 0.38]); put('footR', CATCH, [-0.07, 0.4, 0.44]); put('footR', CATCH + 0.22, [-0.07, 0.29, 0.42]); put('footR', 1.2, [-0.07, 0.34, 0.43]); put('footR', 1.48, [-0.07, 0.32, 0.43]); put('footR', 1.62, [-0.07, 0.24, 0.4]); put('footR', FLICK, [-0.07, 0.34, 0.44]); put('footR', FLICK + 0.07, [-0.07, 0.39, 0.45]);
  put('turnR', 0.45, [-0.05, 0, 0]); for (const t of [CATCH, 1.2, 1.62, FLICK]) put('turnR', t, [-0.12, 0, 0]); put('outR', CATCH, -0.2); put('outR', FLICK, -0.2);
  put('hip', 0, [0, 0.862, 0]); put('hip', 0.45, [0.07, 0.85, -0.02]); put('hip', CATCH, [0.085, 0.862, -0.04]); put('hip', 0.95, [0.09, 0.82, -0.05]); put('hip', 1.3, [0.09, 0.85, -0.05]); put('hip', 1.62, [0.085, 0.83, -0.04]); put('hip', FLICK + 0.05, [0.08, 0.862, -0.03]);
  put('tilt', 0, [0.03, 0, 0]); put('tilt', CATCH, [-0.06, 0, 0.07]); put('tilt', FLICK, [-0.05, 0, 0.07]);
  put('spine', 0, [0.03, 0, 0]); put('spine', 1, [0.16, 0, -0.1]); put('spine', FLICK, [0.12, 0, -0.07]); put('chest', 0, [0, 0, 0]); put('chest', 1, [0.05, 0, -0.05]);
  put('head', 0, [0, 0, 0]); put('head', 1, [0, 0, 0]); put('head', 1.2, [0, 0.2, 0]); put('head', 1.45, [0, 0.2, 0]); put('head', FLICK, [0, 0, 0]);
  put('gaze', 0, 1); put('gaze', 0.98, 1); put('gaze', 1.18, 0.12); put('gaze', 1.42, 0.12); put('gaze', 1.62, 1); // a quick look up at the camera while the ball sits still
  arms(0, [-0.15, 0, 0.35], [-0.15, 0, -0.35]); arms(0.95, [-0.2, 0, 1.25], [0.05, 0, -1.15], -0.35, -0.4); arms(1.45, [-0.15, 0, 1.15], [0, 0, -1.2], -0.4, -0.35);

  // Juggling. Each touch makes its own keys: swing up through the ball, weight over the other leg, arms against it.
  TOUCHES.forEach(([t, part, Q], i) => {
    if (t === FLICK || t === S) return;
    const next = TOUCHES[i + 1], prev = TOUCHES[i - 1], circles = AROUND.find((a) => a[0] === t), circled = AROUND.find((a) => a[1] === t), high = i === TOUCHES.length - 2;
    if (part === 'foot') {
      const O = other[Q], s = z[Q], x = s * 0.07, same = prev[2] === Q && prev[1] === 'foot' && t - prev[0] < 0.75;
      if (!circled) { if (!same) stand(Q, t - 0.27); put('foot' + Q, t - 0.12, [s * 0.09, 0.15, 0.26]); put('turn' + Q, t - 0.12, [0.3, s * 0.05, 0]); }
      put('foot' + Q, t, [x, 0.28, 0.41]); put('turn' + Q, t, [0.05, 0, 0]);
      if (!circles) { const up = high ? 0.2 : 0.06; put('foot' + Q, t + 0.07 + up * 0.3, [x, 0.28 + up, 0.42 + up * 0.4]); put('turn' + Q, t + 0.1, [0.08, 0, 0]); stand(Q, t + (high ? 0.42 : 0.31)); }
      put('hip', t, [-s * 0.065, 0.858, -0.03]); put('hip', t + 0.24, [-s * 0.02, 0.835, -0.01]); put('tilt', t, [-0.05, s * 0.08, -s * 0.05]); put('tilt', t + 0.26, [0.04, 0, 0]);
      put('spine', t, [0.16, 0, s * 0.05]); put('spine', t + 0.26, [0.08, 0, 0]); put('chest', t, [0.04, -s * 0.16, 0]);
      put('arm' + O, t, [-0.5, 0, -s * 0.75]); put('arm' + O, t + 0.26, [-0.15, 0, -s * 0.6]); put('arm' + Q, t, [0.35, 0, s * 0.8]); put('arm' + Q, t + 0.26, [0, 0, s * 0.62]);
      put('foreL', t, -0.75); put('foreR', t, -0.75); put('foreL', t + 0.26, -0.95); put('foreR', t + 0.26, -0.95); put('gaze', t, 1); put('head', t, [0, 0, 0]);
    } else if (part === 'thigh') {
      const s = z[Q], O = other[Q]; stand(Q, t - 0.26); put('foot' + Q, t - 0.09, [s * 0.1, 0.32, 0.1]); put('foot' + Q, t, [s * 0.1, 0.45, 0.2]); put('foot' + Q, t + 0.06, [s * 0.1, 0.49, 0.21]); put('turn' + Q, t, [0.45, 0, 0]); put('out' + Q, t, s * 0.05); stand(Q, t + 0.29);
      put('hip', t, [-s * 0.06, 0.862, -0.05]); put('hip', t + 0.22, [0, 0.84, -0.02]); put('tilt', t, [-0.1, 0, -s * 0.05]); put('spine', t, [0.02, 0, s * 0.04]); put('chest', t, [0, -s * 0.12, 0]); put('gaze', t, 1); put('head', t, [0, 0, 0]);
      put('arm' + O, t, [-0.35, 0, -s * 0.95]); put('arm' + Q, t, [0.2, 0, s * 1.0]); put('foreL', t, -0.65); put('foreR', t, -0.65);
    } else { // under it with the forehead: sink, then push up through the legs
      const dip = [0, 0.8, -0.05]; put('hip', t - 0.2, dip); put('hip', t, [0, 0.866, -0.02]); if (next[1] !== 'head') put('hip', t + 0.25, [0, 0.845, -0.02]);
      for (const Q2 of ['L', 'R']) { stand(Q2, t - 0.2); stand(Q2, t); }
      put('tilt', t - 0.2, [-0.05, 0, 0]); put('tilt', t, [-0.02, 0, 0]); put('spine', t - 0.2, [-0.12, 0, 0]); put('spine', t, [-0.05, 0, 0]); put('chest', t - 0.2, [-0.12, 0, 0]); put('chest', t, [-0.05, 0, 0]);
      put('head', t - 0.2, [-0.62, 0, 0]); put('head', t, [-0.5, 0, 0]); put('gaze', t - 0.22, 0); put('gaze', t + 0.05, 0);
      arms(t - 0.2, [-0.25, 0, 0.85], [-0.25, 0, -0.85], -1.05, -1.05); arms(t, [-0.05, 0, 0.7], [-0.05, 0, -0.7], -0.9, -0.9);
    }
  });
  put('gaze', 7.25, 1); put('head', 7.3, [0, 0, 0]); put('gaze', 5.45, 1); put('head', 5.45, [0, 0, 0]);

  // Under the high ball: sink, throw the left leg up, then whip the right one over the top of it.
  stand('L', S - 0.5); stand('R', S - 0.34);
  put('footL', S - 0.3, [0.13, 0.62, 0.42]); put('footL', S - 0.16, [0.13, 1.2, 0.5]); put('footL', S, [0.14, 1.12, 0.62]); put('footL', S + 0.2, [0.16, 0.85, 0.42]); put('footL', S + 0.47, [0.17, 0.42, 0.16]);
  put('turnL', S - 0.3, [0.2, 0, 0]); put('turnL', S - 0.16, [-0.9, 0, 0]); put('turnL', S, [-0.9, 0, 0]); put('turnL', S + 0.47, [-0.5, 0, 0]);
  put('footR', S - 0.24, [-0.12, 0.2, 0]); put('footR', S - 0.13, [-0.1, 0.72, 0.42]); put('footR', S - 0.06, [-0.08, 1.42, 0.5]); put('footR', S, [-0.07, 1.85, 0.0]); put('footR', S + 0.06, [-0.06, 1.83, -0.3]); put('footR', S + 0.16, [-0.05, 1.6, -0.5]); put('footR', S + 0.32, [-0.12, 1.1, 0]); put('footR', S + 0.47, [-0.16, 0.66, 0.1]);
  put('turnR', S - 0.24, [0.75, 0, 0]); put('turnR', S - 0.13, [0, 0, 0]); put('turnR', S - 0.06, [-1.1, 0, 0]); put('turnR', S, [-2.05, 0, 0]); put('turnR', S + 0.08, [-2.6, 0, 0]); put('turnR', S + 0.3, [-1.8, 0, 0]); put('turnR', S + 0.47, [-0.9, 0, 0]);
  put('hip', S - 0.75, [0, 0.85, -0.02]); put('hip', S - 0.46, [-0.02, 0.7, -0.06]); put('hip', S - 0.26, [-0.03, 0.87, -0.1]);
  for (const t of [-0.18, -0.08, 0.02, 0.12, 0.22, 0.32, 0.42]) put('hip', S + t, [-0.02, 1.13 - 0.5 * G * (t - 0.02) ** 2, -0.12 - 0.62 * (t + 0.2)]);
  put('hip', S + 0.47, [0, 0.105, -0.53]); put('hip', S + 0.72, [0, 0.1, -0.55]);
  put('tilt', S - 0.75, [0, 0, 0]); put('tilt', S - 0.46, [-0.12, 0, 0]); put('tilt', S - 0.26, [-0.6, 0, 0]); put('tilt', S - 0.1, [-1.2, 0, 0.05]); put('tilt', S, [-1.45, 0, 0.08]); put('tilt', S + 0.2, [-1.62, 0, 0.05]); put('tilt', S + 0.47, [-1.6, 0, 0]);
  put('spine', S - 0.46, [0.05, 0, 0]); put('spine', S - 0.2, [-0.15, 0, 0]); put('spine', S, [0.22, 0, 0]); put('spine', S + 0.47, [0.12, 0, 0]); put('chest', S - 0.2, [-0.08, 0, 0]); put('chest', S, [0.15, -0.15, 0]); put('chest', S + 0.47, [0.05, 0, 0]);
  put('gaze', S - 0.1, 1); put('gaze', S + 0.25, 0); put('head', S, [0, 0, 0]); put('head', S + 0.3, [0.45, 0, 0]);
  arms(S - 0.75, [-0.2, 0, 0.6], [-0.2, 0, -0.6], -0.9, -0.9); arms(S - 0.46, [0.6, 0, 0.5], [0.6, 0, -0.5], -0.6, -0.6); arms(S - 0.22, [-0.9, 0, 1.0], [-0.7, 0, -1.0], -0.7, -0.7); arms(S, [0.2, 0, 1.35], [0.2, 0, -1.35], -0.35, -0.35); arms(S + 0.3, [0.5, 0, 1.0], [0.5, 0, -1.0], -0.25, -0.25); arms(S + 0.47, [0.22, 0, 1.05], [0.22, 0, -1.05], -0.3, -0.3);

  // Down on his back, knees in, rock forward onto the feet and up.
  const D = S + 0.47;
  put('footL', D + 0.25, [0.15, 0.6, -0.1]); put('footR', D + 0.25, [-0.15, 0.66, -0.12]); put('turnL', D + 0.25, [-1.1, 0, 0]); put('turnR', D + 0.25, [-1.1, 0, 0]);
  put('footL', D + 0.55, [0.14, 0.34, 0]); put('footR', D + 0.55, [-0.14, 0.36, 0]); put('turnL', D + 0.55, [-0.4, 0, 0]); put('turnR', D + 0.55, [-0.4, 0, 0]);
  for (const Q of ['L', 'R']) { stand(Q, D + 0.72); stand(Q, 14.4); put('out' + Q, D + 0.85, z[Q] * 0.4); put('out' + Q, D + 1.5, z[Q] * 0.12); }
  put('hip', D + 0.55, [0, 0.107, -0.47]); put('hip', D + 0.75, [0, 0.185, -0.38]); put('hip', D + 0.95, [0, 0.34, -0.2]); put('hip', D + 1.2, [0, 0.55, -0.12]); put('hip', D + 1.6, [0, 0.86, -0.01]); put('hip', 14.4, [0, 0.862, 0]);
  put('tilt', D + 0.25, [-1.75, 0, 0]); put('tilt', D + 0.55, [-1.0, 0, 0]); put('tilt', D + 0.75, [-0.25, 0, 0]); put('tilt', D + 0.95, [0.42, 0, 0]); put('tilt', D + 1.2, [0.5, 0, 0]); put('tilt', D + 1.6, [0.02, 0, 0]);
  put('spine', D + 0.25, [0.35, 0, 0]); put('spine', D + 0.75, [0.45, 0, 0]); put('spine', D + 1.2, [0.2, 0, 0]); put('spine', D + 1.6, [-0.02, 0, 0]); put('chest', D + 0.55, [0.25, 0, 0]); put('chest', D + 1.6, [0, 0, 0]);
  put('head', D + 0.55, [0.35, 0, 0]); put('head', D + 1.1, [-0.35, 0, 0]);
  arms(D + 0.25, [0.1, 0, 0.9], [0.1, 0, -0.9], -0.3, -0.3); arms(D + 0.55, [-0.7, 0, 0.35], [-0.7, 0, -0.35], -0.4, -0.4); arms(D + 0.85, [-1.35, 0, 0.25], [-1.35, 0, -0.25], -0.4, -0.4); arms(D + 1.2, [-0.6, 0, 0.35], [-0.6, 0, -0.35], -0.9, -0.9);
  // One fist up, a look at the camera, and here comes the next ball.
  put('armR', D + 1.6, [-2.0, 0, -0.35]); put('armR', D + 1.8, [-2.75, 0, -0.3]); put('armR', D + 2.2, [-2.7, 0, -0.3]); put('foreR', D + 1.6, -1.6); put('foreR', D + 1.8, -0.35); put('foreR', D + 2.2, -0.45);
  put('armL', D + 1.7, [0.1, 0, 0.3]); put('armL', D + 2.2, [0.1, 0, 0.3]); put('foreL', D + 1.7, -1.1); put('foreL', D + 2.2, -1.1); put('head', D + 1.7, [-0.1, 0.35, 0]); put('head', D + 2.2, [-0.1, 0.35, 0]); put('gaze', D + 2.3, 0); put('gaze', D + 2.7, 1); put('head', D + 2.7, [0, 0, 0]);
  return Object.fromEntries(Object.entries(K).map(([n, k]) => [n, new Track(k)]));
}

// Where the camera stands: around him (0 = in front), how far, how high it looks, how far behind his heels.
// And how fast time runs.
const CAMERA = new Track([[0, [0.42, 5.3, 0.93, 0]], [4.5, [0.2, 5.0, 0.95, 0]], [8, [0.42, 4.9, 0.9, 0]], [10.3, [0.75, 5.3, 1.0, 0]], [STRIKE - 0.2, [1.4, 6.1, 1.18, 0.3]], [STRIKE + 0.4, [1.55, 6.0, 1.0, 0.62]], [STRIKE + 1, [1.5, 5.8, 0.9, 0.5]], [13.6, [1.15, 5.6, 0.88, 0]]]);
const PACE = new Track([[0, 1], [8.1, 1], [8.35, 0.72], [8.8, 1], [9.75, 1], [10, 0.72], [10.5, 1], [STRIKE - 0.36, 1], [STRIKE - 0.12, 0.34], [STRIKE + 0.12, 0.3], [STRIKE + 0.42, 1]]);

const E = new T.Euler(), X = new T.Vector3(1, 0, 0);
const wrap = (t) => ((t % LENGTH) + LENGTH) % LENGTH;

export class Tricks {
  // left: a left-footed player does the whole routine the other way round.
  constructor(mesh, at = 0, left = false) {
    this.m = mesh; this.s = left ? -1 : 1; this.side = left ? { L: 'R', R: 'L' } : { L: 'L', R: 'R' }; this.K = routine(); this.t = at; this.ball = new T.Vector3(); this.spot = new T.Vector3(); this.turn = new T.Quaternion(); this.view = { around: 0, far: 0, look: 0 };
    this.q = Array.from({ length: 6 }, () => new T.Quaternion()); this.v = Array.from({ length: 8 }, () => new T.Vector3()); this.mat = new T.Matrix4();
    this.g = G / mesh.size; this.r = R / mesh.size; // real gravity and a real ball, in his own units
    // Pose him at every touch once, to learn where the ball has to be.
    this.meet = [[CATCH, 'foot', 'R'], ...TOUCHES].map(([t, part, Q]) => { this.pose(t); return { t, p: this.touch(part, Q, new T.Vector3()) }; });
    this.seek(at);
  }
  // Which way the ball flies after touch i (0 is the catch): the push that brings it to the next one exactly on time.
  fly(i, t, out) {
    const a = this.meet[i], b = this.meet[i + 1], n = b.t - a.t, s = t - a.t;
    out.lerpVectors(a.p, b.p, s / n); out.y += 0.5 * this.g * s * (n - s); return out;
  }
  ballAt(t, out) {
    const M = this.meet, first = M[0], last = M[M.length - 1]; this.seen = true;
    if (t < first.t || t > LENGTH - 0.55) { // the next ball drops in from the pitch
      const n = first.t + 0.55, s = t < first.t ? t + 0.55 : t - LENGTH + 0.55; out.set(-1.1 * this.s, 0.5, 6.4).lerp(first.p, s / n); out.y += 0.5 * this.g * s * (n - s); return out;
    }
    if (t <= FLICK) return out.copy(this.held); // resting on the boot
    if (t >= last.t) { const s = t - last.t; this.seen = s < 1.2; return out.copy(last.p).add(this.v[7].set(0.9 * s * this.s, 1.6 * s - 0.5 * this.g * s * s, -13 * s)); }
    let i = 1; while (M[i + 1].t < t) i++; return this.fly(i, t, out);
  }
  touch(part, Q, out) { const [j, x, y, z] = SPOT[part]; out.set(x, y + (part === 'thigh' ? 0 : 1) * (this.r - R), z + (part === 'thigh' ? 1 : 0) * (this.r - R)); return this.from(part === 'head' ? 'head' : j + this.side[Q], out); }
  from(name, out) { const list = []; let b = this.m.bones[name]; while (b?.isBone) { list.push(b); b = b.parent; } for (const o of list) out.applyQuaternion(o.quaternion).add(o.position); return out; }

  pose(t) {
    const K = this.K, B = this.m.bones, [hq, inv, w, a, b, c] = this.q, [d, x, y, z] = this.v, s = this.s, N = this.side;
    for (const n in B) B[n].quaternion.identity();
    const rot = (n, [i, j, k]) => B[n].quaternion.setFromEuler(E.set(i, j * s, k * s));
    B.hips.position.fromArray(K.hip.at(t)); B.hips.position.x *= s; rot('hips', K.tilt.at(t)); rot('spine', K.spine.at(t)); rot('chest', K.chest.at(t));
    for (const Q of ['L', 'R']) { rot('arm' + N[Q], K['arm' + Q].at(t)); B['fore' + N[Q]].quaternion.setFromAxisAngle(X, K['fore' + Q].at(t)[0]); B['hand' + Q].quaternion.setFromAxisAngle(X, -0.12); }
    hq.copy(B.hips.quaternion); inv.copy(hq).invert();
    for (const Q of ['L', 'R']) {
      // Two bones and a knee that bends one way: find the angles that put the ankle where it should be.
      const J = N[Q]; this.footAt(Q, t, d); d.sub(B.hips.position).applyQuaternion(inv).sub(B['leg' + J].position);
      const A = B['shin' + J].position.length(), C = B['foot' + J].position.length(), l = clamp(d.length(), 0.2, (A + C) * 0.998), out = K['out' + Q].at(t)[0] * s; d.normalize();
      const knee = PI - acos(clamp((A * A + C * C - l * l) / (2 * A * C), -1, 1)), lift = acos(clamp((A * A + l * l - C * C) / (2 * A * l), -1, 1));
      y.copy(d).negate(); x.set(cos(out), 0, -sin(out)); x.addScaledVector(y, -x.dot(y)).normalize(); z.crossVectors(x, y); this.mat.makeBasis(x, y, z);
      a.setFromRotationMatrix(this.mat).multiply(b.setFromAxisAngle(X, -lift)); B['leg' + J].quaternion.copy(a); b.setFromAxisAngle(X, knee); B['shin' + J].quaternion.copy(b);
      const [p, yaw, roll] = K['turn' + Q].at(t); w.copy(hq).multiply(a).multiply(b).invert(); c.setFromEuler(E.set(p, yaw * s, roll * s, 'YXZ')); E.order = 'XYZ'; B['foot' + J].quaternion.copy(w).multiply(c); // the boot keeps its own angle to the ground
    }
    rot('head', K.head.at(t));
  }
  // Around the world: the boot leaves outwards, passes over the ball and comes back under it from the inside.
  footAt(Q, t, out) {
    out.fromArray(this.K['foot' + Q].at(t)); out.x *= this.s; const go = Q === 'R' && this.meet && AROUND.find((a) => t > a[0] && t < a[1]); if (!go) return out;
    const u = (t - go[0]) / (go[1] - go[0]), i = this.meet.findIndex((m) => m.t === go[0]), ball = this.fly(i, t, this.v[6]), k = 0.12 * u + 0.88 * ss(0.04, 0.96, u), an = 2 * PI * k, [, , sy, sz] = SPOT.foot;
    const over = 0.5 - 0.5 * cos(an), reach = 0.185 + (this.r - R); // over: 0 below the ball, 1 above it
    return out.set(ball.x - this.s * sin(an) * reach * 1.12, ball.y - cos(an) * (sy + (reach + 0.02 - sy) * over), ball.z - sz + 0.045 * over);
  }

  seek(t) {
    this.t = t = wrap(t); this.pose(t); this.held = this.touch('foot', 'R', this.spot); const b = this.ballAt(t, this.ball);
    const w = clamp(this.K.gaze.at(t)[0], 0, 1);
    if (w > 0.01) { // eyes on the ball
      const B = this.m.bones, v = this.v[4], q = this.q[4]; v.copy(b).sub(this.from('head', this.v[5].set(0, 0.1, 0.05))); q.copy(B.hips.quaternion).multiply(B.spine.quaternion).multiply(B.chest.quaternion).invert(); v.applyQuaternion(q);
      const yaw = clamp(atan2(v.x, max(0.15, v.z)), -0.8, 0.8) * w, tip = clamp(-atan2(v.y, max(0.15, hypot(v.x, v.z))), -0.95, 0.62) * w;
      B.neck.quaternion.setFromEuler(E.set(tip * 0.4, yaw * 0.4, 0)); B.head.quaternion.multiply(q.setFromEuler(E.set(tip * 0.6, yaw * 0.6, 0)));
    }
    const [around, far, look, back] = CAMERA.at(t); this.view.back = back; this.view.around = around * this.s; this.view.far = far; this.view.look = look;
    this.flash = t > STRIKE ? ss(0, 0.03, t - STRIKE) * Math.exp(-(t - STRIKE) * 9) : 0;
  }
  update(dt) {
    const before = this.t; this.seek(before + dt * clamp(PACE.at(before)[0], 0.25, 1));
    // Gentle backspin in the air, a hard spin off the big kick, none while it sits on the boot.
    const t = this.t, rate = t > CATCH && t < FLICK ? 0 : t > STRIKE && t < STRIKE + 2 ? 14 : 3.2; this.turn.premultiply(this.q[4].setFromAxisAngle(X, -rate * dt * PACE.at(before)[0]));
  }
}
