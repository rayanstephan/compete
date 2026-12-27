// Real movement. assets/motion.bin holds recordings of real people running, turning, stopping and kicking
// (CMU motion capture library, fitted to our players by tools/art/motion.py). Many times a second each player
// looks for the recorded moment that best fits where they are heading and where their feet are now, and flows
// into it. The change is spread over a few frames with its speed kept, and a boot that is down stays put.
const { sin, cos, max, min, abs, hypot, sqrt, atan2, acos, exp, PI, floor } = Math;
const clamp = (v, a, b) => min(b, max(a, v)), ss = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const wrap = (a) => a - 2 * PI * Math.round(a / (2 * PI));

// --- turns, kept as x, y, z, w in flat arrays at an offset
export const qmul = (o, i, a, j, b, k) => {
  const ax = a[j], ay = a[j + 1], az = a[j + 2], aw = a[j + 3], bx = b[k], by = b[k + 1], bz = b[k + 2], bw = b[k + 3];
  o[i] = aw * bx + ax * bw + ay * bz - az * by; o[i + 1] = aw * by - ax * bz + ay * bw + az * bx; o[i + 2] = aw * bz + ax * by - ay * bx + az * bw; o[i + 3] = aw * bw - ax * bx - ay * by - az * bz;
};
const qinv = (o, i, a, j) => { o[i] = -a[j]; o[i + 1] = -a[j + 1]; o[i + 2] = -a[j + 2]; o[i + 3] = a[j + 3]; };
const turn = (o, q, i, x, y, z) => { // o = q applied to a point
  const a = q[i], b = q[i + 1], c = q[i + 2], w = q[i + 3], tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x);
  o[0] = x + w * tx + b * tz - c * ty; o[1] = y + w * ty + c * tx - a * tz; o[2] = z + w * tz + a * ty - b * tx; return o;
};
const qlog = (o, i, q, j) => { const s = q[j + 3] < 0 ? -1 : 1, l = hypot(q[j], q[j + 1], q[j + 2]), k = l < 1e-6 ? 2 * s : (2 * atan2(l, q[j + 3] * s) * s) / l; o[i] = q[j] * k; o[i + 1] = q[j + 1] * k; o[i + 2] = q[j + 2] * k; };
const qexp = (o, i, x, y, z) => { const a = hypot(x, y, z), k = a < 1e-6 ? 0.5 : sin(a / 2) / a; o[i] = x * k; o[i + 1] = y * k; o[i + 2] = z * k; o[i + 3] = cos(a / 2); };
const between = (o, ax, ay, az, bx, by, bz) => { // the shortest turn from one direction to another
  const l = hypot(ax, ay, az) * hypot(bx, by, bz) || 1; let x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, w = l + ax * bx + ay * by + az * bz; if (w < 1e-6) { x = 1; y = z = w = 0; }
  const n = hypot(x, y, z, w); o[0] = x / n; o[1] = y / n; o[2] = z / n; o[3] = w / n;
};

// --- the recordings
const J = 19, B = { hips: 0, spine: 1, chest: 2, neck: 3, head: 4, legL: 13, shinL: 14, footL: 15, legR: 16, shinR: 17, footR: 18 };
const SWAP = [0, 1, 2, 3, 4, 9, 10, 11, 12, 5, 6, 7, 8, 16, 17, 18, 13, 14, 15];
const A = { thigh: 0.4335, shin: 0.457, ankle: 0.0886, half: 0.1117, drop: 0.04 }, LEG = A.thigh + A.shin; // the body they were fitted to
async function load(name) {
  const r = await fetch(new URL(`../../assets/${name}.bin`, import.meta.url)); if (!r.ok) throw new Error(name + '.bin: ' + r.status);
  const buf = await r.arrayBuffer(), n = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), F = h.frames, at = 4 + n;
  return { ...h, Q: new Int16Array(buf, at, F * J * 3), R: new Int16Array(buf, at + F * J * 6, F * 6), C: new Uint8Array(buf, at + F * J * 6 + F * 12, F) };
}
const D = await load('motion'), MOVES = await load('moves'), FPS = D.fps, N = D.frames; // N: moments the search may use
// Goalkeepers' and scorers' movements, measured from real players: only ever played whole, so they go behind the others.
const EXTRA = MOVES.clips.map((c) => ({ ...c, at: c.at + N })), join = (a, b) => { const o = new a.constructor(a.length + b.length); o.set(a); o.set(b, a.length); return o; };
export const CLIPS = Object.fromEntries(EXTRA.map((c) => [c.kind, c]));
for (const k of ['Q', 'R', 'C']) D[k] = join(D[k], MOVES[k]);

// How high the hips are, t seconds into a whole movement.
export const hipsAt = (kind, t) => { const c = CLIPS[kind], f = clamp(t * FPS, 0, c.n - 1), i = min(floor(f), c.n - 2), y = (k) => D.R[(c.at + k) * 6 + 1] / 2000; return y(i) + (y(i + 1) - y(i)) * (f - i); };

// One recorded frame, or its mirror image, into q (all joints) and o (hips x y z, speed x z, turn).
function frame(q, o, f, mir) {
  const { Q, R } = D;
  for (let j = 0; j < J; j++) { const s = (f * J + (mir ? SWAP[j] : j)) * 3, x = Q[s] / 32767, y = Q[s + 1] / 32767, z = Q[s + 2] / 32767, k = j * 4, g = mir ? -1 : 1; q[k] = x; q[k + 1] = y * g; q[k + 2] = z * g; q[k + 3] = sqrt(max(0, 1 - x * x - y * y - z * z)); }
  for (let i = 0; i < 6; i++) o[i] = R[f * 6 + i] / 2000; if (mir) { o[0] *= -1; o[3] *= -1; o[5] *= -1; }
}
const contact = (f, mir) => { const c = D.C[f]; return mir ? ((c & 1) << 1) | ((c >> 1) & 1) : c & 3; };

const KIND = { move: 1, stand: 2, ready: 3 }; // what a moment can be used for: running about, standing at ease, standing ready on bent knees
// What each moment looks like to the search: path and facing 0.2, 0.4 and 0.6 s ahead, both feet and how they move.
const NF = 24, AHEAD = [6, 12, 18], FEAT = new Float32Array(N * 2 * NF), CLIP = new Uint16Array(N), OK = new Uint8Array(N); // OK: a number from KIND, or 0: too near the end, a kick or another whole movement
const SCALE = new Float32Array(NF), BIAS = new Float32Array(N); // BIAS: how odd a moment looks on a player: head bowed or leaning off the feet when slow, bent double, crouching, or about to run out of recording at any pace
{
  const q = new Float32Array(J * 4), o = new Float32Array(6), t = new Float32Array(4), u = new Float32Array(4), p = [0, 0, 0], feet = new Float32Array(N * 6);
  for (let f = 0; f < N; f++) { frame(q, o, f, false); qmul(t, 0, q, 0, q, 4); qmul(t, 0, t, 0, q, 8); const lean = abs(turn(p, t, 0, 0, 1, 0)[2]); let arms = 0; // hands held up, out in front or wide: fine in the hall, odd on a pitch
    for (const [c, g] of [[5, 1], [9, -1]]) { qmul(u, 0, t, 0, q, c * 4); qmul(u, 0, u, 0, q, c * 4 + 4); turn(p, u, 0, 0, -0.28, 0); let hx = p[0], hy = p[1], hz = p[2]; qmul(u, 0, u, 0, q, c * 4 + 8); turn(p, u, 0, 0, -0.26, 0); hx += p[0]; hy += p[1]; hz += p[2]; arms += max(0, hy + 0.12) * 9 + max(0, hz - 0.36) * 7 + max(0, hx * g - 0.3) * 6; } qmul(t, 0, t, 0, q, 12); qmul(t, 0, t, 0, q, 16); const bow = -turn(p, t, 0, 0, 0, 1)[1];
    for (const [i, s, g] of [[0, 'L', 1], [1, 'R', -1]]) { let x = o[0], y = o[1], z = o[2]; turn(p, q, 0, g * A.half, -A.drop, 0); x += p[0]; y += p[1]; z += p[2]; qmul(t, 0, q, 0, q, B['leg' + s] * 4); turn(p, t, 0, 0, -A.thigh, 0); x += p[0]; y += p[1]; z += p[2]; qmul(t, 0, t, 0, q, B['shin' + s] * 4); turn(p, t, 0, 0, -A.shin, 0); feet.set([x + p[0], y + p[1], z + p[2]], f * 6 + i * 3); }
    const off = abs((feet[f * 6 + 2] + feet[f * 6 + 5]) / 2 + 0.02), still = 1 - ss(0.4, 1.8, hypot(o[3], o[4])); BIAS[f] = still * (max(0, bow - 0.25) * 2 + max(0, lean - 0.15) * 3 + max(0, off - 0.06) * 6) + max(0, lean - 0.34) * 5 + max(0, 0.88 - o[1]) * 10 + arms;
    // Side steps in the hall were done low and wide, like a basketball defender: only for want of anything better.
    BIAS[f] += (1 - ss(3, 5, hypot(o[3], o[4]))) * (max(0, 0.92 - o[1]) * 45 + max(0, abs(feet[f * 6] - feet[f * 6 + 3]) - 0.4) * 14); }
  D.clips.forEach((c, ci) => {
    const X = new Float32Array(c.n + 19), Z = new Float32Array(c.n + 19), Y = new Float32Array(c.n + 19), e = c.at + c.n;
    for (let i = 1; i < c.n + 19; i++) { const f = min(c.at + i - 1, e - 1) * 6, a = Y[i - 1], vx = D.R[f + 3] / 2000 / FPS, vz = D.R[f + 4] / 2000 / FPS; X[i] = X[i - 1] + vx * cos(a) + vz * sin(a); Z[i] = Z[i - 1] - vx * sin(a) + vz * cos(a); Y[i] = a + (i < c.n ? D.R[f + 5] / 2000 / FPS : 0); }
    for (let i = 0; i < c.n; i++) {
      const f = c.at + i, a = Y[i], w = []; CLIP[f] = ci; BIAS[f] += max(0, 16 - (c.n - 5 - i)) * 0.09; OK[f] = i > c.n - 6 || (D.C[f] & 4) ? 0 : KIND[c.kind] ?? 0;
      for (const k of AHEAD) { const x = X[i + k] - X[i], z = Z[i + k] - Z[i]; w.push(x * cos(a) - z * sin(a), x * sin(a) + z * cos(a)); }
      for (const k of AHEAD) w.push(sin(Y[i + k] - a), cos(Y[i + k] - a));
      const n = i + 1 < c.n ? f + 1 : f, b = n > f ? f : f - 1; for (let s = 0; s < 2; s++) for (let d = 0; d < 3; d++) w.push(feet[f * 6 + s * 3 + d]); for (let s = 0; s < 2; s++) for (let d = 0; d < 3; d++) w.push((feet[(b + 1) * 6 + s * 3 + d] - feet[b * 6 + s * 3 + d]) * FPS);
      FEAT.set(w, f * NF); const g = (N + f) * NF; FEAT.set(w, g); for (const d of [0, 2, 4, 6, 8, 10]) FEAT[g + d] *= -1; for (const d of [12, 18]) for (let k = 0; k < 3; k++) { const m = k === 0 ? -1 : 1; FEAT[g + d + k] = w[d + 3 + k] * m; FEAT[g + d + 3 + k] = w[d + k] * m; }
    }
  });
  const W = [1.3, 1.3, 1.2, 1.2, 1, 1, 0.8, 0.8, 0.9, 0.9, 0.9, 0.9, 0.75, 0.6, 0.75, 0.75, 0.6, 0.75, 0.6, 0.45, 0.6, 0.6, 0.45, 0.6], group = [0, 0, 1, 1, 2, 2, 3, 3, 3, 3, 3, 3, 4, 5, 4, 4, 5, 4, 6, 6, 6, 6, 6, 6], sum = [0, 0, 0, 0, 0, 0, 0], cnt = [...sum], mean = new Float32Array(NF);
  for (let f = 0; f < N * 2; f++) for (let d = 0; d < NF; d++) mean[d] += FEAT[f * NF + d] / (N * 2);
  for (let f = 0; f < N * 2; f += 3) for (let d = 0; d < NF; d++) { sum[group[d]] += (FEAT[f * NF + d] - mean[d]) ** 2; cnt[group[d]]++; }
  for (let d = 0; d < NF; d++) SCALE[d] = W[d] / sqrt(sum[group[d]] / cnt[group[d]]);
  for (let f = 0; f < N * 2; f++) for (let d = 0; d < NF; d++) FEAT[f * NF + d] *= SCALE[d];
}
// How fast each moment is really going, evened out over a stride: a walk stretched into a run is no run.
const PACE = new Float32Array(N);
for (const c of D.clips) { let sum = 0; const v = (i) => hypot(D.R[(c.at + i) * 6 + 3], D.R[(c.at + i) * 6 + 4]) / 2000, w = 10; for (let i = 0; i < min(w, c.n); i++) sum += v(i); let n = min(w, c.n);
  for (let i = 0; i < c.n; i++) { if (i + w < c.n) { sum += v(i + w); n++; } if (i - w - 1 >= 0) { sum -= v(i - w - 1); n--; } PACE[c.at + i] = Math.log(max(sum / n, 0.35)); } }
const LISTS = [[], [], [], []]; for (let f = 0; f < N; f += 2) LISTS[OK[f]].push(f);
const LIST = { move: Int32Array.from(LISTS[1]), stand: Int32Array.from(LISTS[2]), ready: Int32Array.from(LISTS[3]) }, WHOLE = Object.fromEntries([...D.clips, ...EXTRA].filter((c) => !KIND[c.kind] && c.kind !== 'kick').map((c) => [c.kind, c])), KICKS = D.clips.filter((c) => c.kind === 'kick').map((c) => ({ ...c, v: hypot(D.R[(c.at + c.hit - 8) * 6 + 3], D.R[(c.at + c.hit - 8) * 6 + 4]) / 2000 }));
export const LEGS = { ...A, leg: LEG }, LENGTH = Object.fromEntries(Object.entries(WHOLE).map(([k, c]) => [k, (c.n - 2) / FPS])); // seconds of each whole movement
const CALM = 0.08, STAY = 0.62, GAIT = 30; // a new moment must fit this much better than carrying on: movement keeps its rhythm instead of being chopped up

const q1 = new Float32Array(J * 4), q2 = new Float32Array(J * 4), o1 = new Float32Array(6), o2 = new Float32Array(6), want = new Float32Array(NF);

export class Mover {
  constructor(seed = 0) {
    this.seed = seed; this.stand(seed);
    this.q = new Float32Array(J * 4); this.o = new Float32Array(6); this.vx = this.vz = this.ax = this.az = this.w = 0; this.rate = 1; this.stride = 1; this.steer = 0; this.jumped = false; this.pace = 0;
  }
  // Everyone starts at a different moment of standing about, and at another one in every new scene. at: 0..1
  stand(at) { this.f = LIST.stand[floor(at * LIST.stand.length) % LIST.stand.length]; this.mir = (at * 7) % 1 > 0.5; this.wait = at * 0.15; this.kick = null; }
  // vx, vz: speed to his left and forward, w: turn rate, all for a body the size of the recordings. Fills q, o. jumped: went to another moment.
  // stand: 'stand' at ease or 'ready' on bent knees, when he is not going anywhere. whole: { kind, t } plays a whole recorded movement, t seconds in.
  update(dt, vx, vz, w, { stand = false, kick = null, left = false, whole = null } = {}) {
    this.jumped = false; const g = dt > 0 ? min(1, dt * 9) : 0, rx = vx, rz = vz;
    // The match changes a player's speed many times a second. A runner keeps his rhythm and takes shorter or longer
    // steps instead: the recordings follow the steadied speed, the length of each step follows the real one.
    if (this.mx == null || dt <= 0) { this.mx = vx; this.mz = vz; } else { const c = cos(-w * dt), s = sin(-w * dt), x = this.mx * c + this.mz * s, z = this.mz * c - this.mx * s, k = 1 - exp(-dt / (kick ? 0.05 : CALM)); this.mx = x + (vx - x) * k; this.mz = z + (vz - z) * k; }
    vx = this.mx; vz = this.mz;
    if (dt > 0) { // what he is about to do: keep changing speed a moment longer, in a frame that turns with him
      const c = cos(-w * dt), s = sin(-w * dt), px = this.vx * c + this.vz * s, pz = this.vz * c - this.vx * s, ex = clamp((vx - px) / dt, -14, 14), ez = clamp((vz - pz) / dt, -14, 14);
      this.ax += (ex - this.ax) * g; this.az += (ez - this.az) * g; this.w += (clamp(w, -9, 9) - this.w) * g; this.vx = vx; this.vz = vz;
    }
    const speed = hypot(vx, vz), slow = (v) => v < 4.6 ? v : 4.6 + (v - 4.6) * 0.6; this.pace = speed; // few recordings are faster than 5 m/s: a sprint is a fast run played a little quicker with longer steps
    if (kick) return this.playKick(dt, kick, left, speed);
    if (whole && WHOLE[whole.kind]) { const c = WHOLE[whole.kind]; if (this.kick !== c) { this.kick = c; this.jumped = true; this.mir = !!whole.mirror; } this.f = clamp(c.at + whole.t * FPS, c.at, c.at + c.n - 2); this.sample(this.f, this.mir, c); this.rate = this.stride = 1; this.steer *= exp(-dt * 10); return; }
    const was = this.kick; this.kick = null;
    // Along the recording, a little faster or slower and with longer or shorter steps to fit the real speed.
    this.f += dt * FPS * this.rate; this.wait -= dt;
    const c = D.clips[CLIP[min(floor(this.f), N - 1)]], end = this.f >= c.at + c.n - 5 || this.f < c.at || (!OK[min(floor(this.f), N - 1)] && !was) || OK[min(floor(this.f), N - 1)] !== (stand ? KIND[stand] : 1);
    const now = min(floor(this.f), N - 1), cl = D.R[now * 6 + 3] ** 2 + D.R[now * 6 + 4] ** 2, off = abs(slow(speed) - sqrt(cl) / 2000);
    if (was || end || this.wait <= 0 || (off > 1.1 && this.wait < 0.09)) this.search(dt, slow, speed, stand, was || end);
    this.sample(this.f, this.mir);
    const cv = hypot(this.o[3], this.o[4]), R = cv > 0.5 && speed > 0.35 ? clamp(speed / cv, 0.55, 2) : 1, r = clamp(R ** 0.55, 0.8, 1.32), k = dt > 0 ? min(1, dt * 10) : 1, real = hypot(rx, rz);
    this.rate += (r - this.rate) * k; this.stride += (clamp((cv > 0.5 && real > 0.35 ? real / cv : 1) / this.rate, 0.55, 1.55) - this.stride) * (dt > 0 ? min(1, dt * 24) : 1);
    const st = cv > 0.7 && real > 0.7 ? clamp(wrap(atan2(rx, rz) - atan2(this.o[3], this.o[4])), -1, 1) : 0; this.steer += (st - this.steer) * min(1, dt * 8);
  }
  search(dt, slow, speed, stand, must) {
    this.wait = 0.16 + this.seed * 0.04; const k = speed > 0.01 ? slow(speed) / speed : 1, tau = 0.22; let x = 0, z = 0, a = 0, j = 0, vx = this.vx, vz = this.vz; const T = 0.6, n = 18, h = T / n;
    for (let i = 1; i <= n; i++) { const e = exp((-i * h) / tau); vx = this.vx + this.ax * tau * (1 - e); vz = this.vz + this.az * tau * (1 - e); const s = hypot(vx, vz), m = s > 0.01 ? slow(s) / s : 1; a += this.w * h * exp(-i * h / 0.5); x += (vx * m) * h * cos(a) + vz * m * h * sin(a); z += -vx * m * h * sin(a) + vz * m * h * cos(a); if (i === AHEAD[j]) { want[j * 2] = x; want[j * 2 + 1] = z; want[6 + j * 2] = sin(a); want[7 + j * 2] = cos(a); j++; } }
    const cur = min(floor(this.f), N - 1), at = (this.mir ? N + cur : cur) * NF; for (let d = 0; d < 12; d++) want[d] *= SCALE[d]; for (let d = 12; d < NF; d++) want[d] = FEAT[at + d];
    let best = 1e9, bf = -1, bm = false; const odd = 1 - 0.6 * min(1, hypot(this.ax, this.az) / 9), lw = Math.log(max(slow(speed), 0.35)), gait = speed > 0.7 && !stand ? GAIT : 0, calm = stand ? 2.5 : speed < 0.4 ? 0.9 : 0.45; const L = stand ? LIST[stand] : LIST.move, kind = stand ? KIND[stand] : 1;
    if (!must && OK[cur] === kind) { let e = 0; for (let d = 0; d < 12; d++) e += (FEAT[at + d] - want[d]) ** 2; e += (PACE[cur] - lw) ** 2 * gait; best = e * STAY - calm + BIAS[cur] * odd; bf = this.f; bm = this.mir; }
    for (let m = 0; m < 2; m++) for (let i = 0; i < L.length; i++) {
      const f = L[i]; if (speed < 0.4 && abs(f - cur) < 45) continue; const b = (m ? N + f : f) * NF; let e = BIAS[f] * odd + (PACE[f] - lw) ** 2 * gait; if (e >= best) continue; for (let d = 0; d < 12; d++) { const q = FEAT[b + d] - want[d]; e += q * q; } if (e >= best) continue;
      for (let d = 12; d < NF; d++) { const q = FEAT[b + d] - want[d]; e += q * q; } if (e < best) { best = e; bf = f; bm = !!m; }
    }
    if (bf < 0) { bf = this.f; bm = this.mir; }
    if (bf !== this.f || bm !== this.mir) { const near = bm === this.mir && abs(bf - this.f) < 4; if (!near) { this.f = bf; this.mir = bm; this.jumped = true; } }
    this.miss = best;
  }
  playKick(dt, a, left, speed) {
    if (this.kick !== a) { // the recorded kick whose run-up is nearest in pace, timed so boot meets ball when the match says so
      this.kick = a; const s = min(speed, 3); let b = KICKS[0]; for (const c of KICKS) if (abs(c.v - s) + ((c.at * 0.37 + this.seed * 5) % 1) * 0.5 < abs(b.v - s) + ((b.at * 0.37 + this.seed * 5) % 1) * 0.5) b = c; this.clip = b; this.mir = left; this.jumped = true;
    }
    const c = this.clip; this.f = clamp(c.at + c.hit + (a.t - a.hit) * FPS, c.at, c.at + c.n - 2); this.sample(this.f, this.mir);
    const cv = hypot(this.o[3], this.o[4]); this.rate = 1; this.stride += (clamp(speed / max(cv, 0.6), 0.6, 1.5) - this.stride) * min(1, dt * 12); this.steer *= exp(-dt * 10);
  }
  sample(f, mir, whole) {
    const c = whole ?? D.clips[CLIP[min(floor(f), N - 1)]], a = clamp(floor(f), 0, (whole ? c.at + c.n : N) - 1), b = min(a + 1, c.at + c.n - 1), t = f - a; frame(q1, o1, a, mir); frame(q2, o2, b, mir); const q = this.q;
    for (let j = 0; j < J * 4; j += 4) { const g = q1[j] * q2[j] + q1[j + 1] * q2[j + 1] + q1[j + 2] * q2[j + 2] + q1[j + 3] * q2[j + 3] < 0 ? -t : t, x = q1[j] * (1 - t) + q2[j] * g, y = q1[j + 1] * (1 - t) + q2[j + 1] * g, z = q1[j + 2] * (1 - t) + q2[j + 2] * g, w = q1[j + 3] * (1 - t) + q2[j + 3] * g, l = hypot(x, y, z, w) || 1; q[j] = x / l; q[j + 1] = y / l; q[j + 2] = z / l; q[j + 3] = w / l; }
    for (let i = 0; i < 6; i++) this.o[i] = o1[i] * (1 - t) + o2[i] * t; this.down = contact(a, mir);
  }
}

// Turns a jump between two movements into a smooth hand-over that keeps the speed each joint had.
export class Blend {
  constructor() { this.x = new Float32Array(J * 3 + 3); this.v = new Float32Array(J * 3 + 3); this.last = null; this.vel = new Float32Array(J * 3 + 3); this.raw = null; this.half = 0.1; this.t = new Float32Array(4); this.r = [0, 0, 0]; }
  // The frame everything is measured in turns by a, though the body stays as it is.
  turn(a) {
    if (!this.last) return; const { t, vel, hip } = this, c = cos(a), s = sin(a), n = J * 3; qexp(t, 0, 0, -a, 0); qmul(this.last, 0, t, 0, this.last, 0);
    for (const [v, i] of [[vel, 0], [vel, n], [hip, 0]]) { const x = v[i]; v[i] = x * c - v[i + 2] * s; v[i + 2] = x * s + v[i + 2] * c; }
  }
  // q, h: the pose wanted now, changed in place to the pose shown. jump: it comes from somewhere new.
  apply(dt, q, h, jump, half) {
    const { x, v, t, r } = this, n = J * 3;
    if (!this.last) { this.last = Float32Array.from(q); this.hip = [...h]; this.raw = Float32Array.from(q); this.rawHip = [...h]; return; }
    if (jump) { this.half = half;
      for (let j = 0; j < J; j++) { qinv(t, 0, q, j * 4); qmul(t, 0, this.last, j * 4, t, 0); qlog(r, 0, t, 0); for (let i = 0; i < 3; i++) { x[j * 3 + i] = r[i] + this.vel[j * 3 + i] * dt * 0.5; v[j * 3 + i] = clamp(this.vel[j * 3 + i] * 0.75, -9, 9); } }
      for (let i = 0; i < 3; i++) { x[n + i] = this.hip[i] - h[i]; v[n + i] = this.vel[n + i] * 0.6; }
    }
    const y = 1.386 / this.half, e = exp(-y * dt), step = dt > 0 ? 1 / dt : 0;
    for (let i = 0; i < n + 3; i++) { const j = v[i] + x[i] * y; x[i] = e * (x[i] + j * dt); v[i] = e * (v[i] - j * y * dt); }
    for (let j = 0; j < J; j++) { const k = j * 4, i = j * 3; qexp(t, 0, x[i], x[i + 1], x[i + 2]); qmul(q, k, t, 0, q, k); qinv(t, 0, this.last, k); qmul(t, 0, q, k, t, 0); qlog(r, 0, t, 0); if (step) for (let d = 0; d < 3; d++) this.vel[i + d] = r[d] * step; }
    for (let i = 0; i < 3; i++) { h[i] += x[n + i]; if (step) this.vel[n + i] = (h[i] - this.hip[i]) * step; this.hip[i] = h[i]; }
    this.last.set(q);
  }
}

// Boots: a planted one stays on its spot, steps stretch to the real speed, and none goes under the grass.
export class Feet {
  constructor(dims) { this.d = dims; this.x = this.z = this.yaw = 0; this.sh = [0, 0]; this.s = { L: { off: [0, 0], on: false, at: [0, 0], step: 1 }, R: { off: [0, 0], on: false, at: [0, 0], step: 1 } }; this.rest = 0; }
  move(dt, side, forward, w) { this.yaw += w * dt; const s = sin(this.yaw), c = cos(this.yaw); this.x += (side * c + forward * s) * dt; this.z += (forward * c - side * s) * dt; }
  // q: all joints, h: hips. down: bits for the feet on the ground. k: longer steps by this much along (dx, dz).
  // tilt: [forward, to his left] in radians: the whole body leans over its boots, which stay where they were. sit: hips this much lower, knees bent.
  fix(dt, q, h, down, k, dx, dz, still = false, tilt = null, sit = 0) {
    const d = this.d, W = new Float32Array(16), t = new Float32Array(4), p = [0, 0, 0], sn = sin(this.yaw), cs = cos(this.yaw), { L, R } = this.s, e = 1 - exp(-dt * 8);
    // Standing with the boots left behind or too far ahead: bring them back under him, one small step at a time.
    this.rest = still ? this.rest + dt : 0;
    if (this.rest > 0.12 && L.step >= 1 && R.step >= 1) { const a = hypot(L.off[0] + this.sh[0], L.off[1] + this.sh[1]), b = hypot(R.off[0] + this.sh[0], R.off[1] + this.sh[1]), S = a > b ? L : R; if (max(a, b) > 0.07) { S.step = 0; S.from = [...S.off]; } }
    // Rather than lean over boots that stayed behind, the whole body eases back over them.
    for (let i = 0; i < 2; i++) { const w = (L.on ? L.off[i] : 0) * (R.on ? 0.5 : 0.35) + (R.on ? R.off[i] : 0) * (L.on ? 0.5 : 0.35); this.sh[i] = clamp((this.sh[i] + w * e) * exp(-dt * (L.step < 1 || R.step < 1 ? 3 : still ? 0.25 : 4)), -0.22, 0.22); }
    h[0] += this.sh[0] * cs - this.sh[1] * sn; h[2] += this.sh[0] * sn + this.sh[1] * cs;
    const keep = {};
    if (tilt || sit) { // where the boots are before he leans
      for (const [S, g] of [['L', 1], ['R', -1]]) { const l = B['leg' + S] * 4, sh = B['shin' + S] * 4, f = B['foot' + S] * 4; turn(p, q, 0, g * d.half, -d.drop, 0); const E = [h[0] + p[0], h[1] + p[1], h[2] + p[2]]; qmul(W, 0, q, 0, q, l); turn(p, W, 0, 0, -d.thigh, 0); E[0] += p[0]; E[1] += p[1]; E[2] += p[2]; qmul(W, 4, W, 0, q, sh); turn(p, W, 4, 0, -d.shin, 0); E[0] += p[0]; E[1] += p[1]; E[2] += p[2]; qmul(W, 8, W, 4, q, f); keep[S] = { E, F: W.slice(8, 12) }; }
      if (tilt) { const a = hypot(tilt[0], tilt[1]); if (a > 1e-4) { qexp(t, 0, tilt[0], 0, tilt[1]); const y = h[1]; turn(p, t, 0, 0, y, 0); h[0] += p[0] * 0.8; h[2] += p[2] * 0.8; h[1] = y + (p[1] - y); qmul(q, 0, t, 0, q, 0); } }
      h[1] -= sit;
    }
    for (const [S, g, bit] of [['L', 1, 1], ['R', -1, 2]]) {
      const l = B['leg' + S] * 4, s = B['shin' + S] * 4, f = B['foot' + S] * 4, m = this.s[S];
      turn(p, q, 0, g * d.half, -d.drop, 0); const H = [h[0] + p[0], h[1] + p[1], h[2] + p[2]];
      qmul(W, 0, q, 0, q, l); turn(p, W, 0, 0, -d.thigh, 0); const K = [H[0] + p[0], H[1] + p[1], H[2] + p[2]]; qmul(W, 4, W, 0, q, s); turn(p, W, 4, 0, -d.shin, 0); const E = [K[0] + p[0], K[1] + p[1], K[2] + p[2]]; qmul(W, 8, W, 4, q, f);
      const G = keep[S] ? [...keep[S].E] : [...E]; if (keep[S]) W.set(keep[S].F, 8); if (k !== 1) { const a = (G[0] - h[0]) * dx + (G[2] - h[2]) * dz; G[0] += a * (k - 1) * dx; G[2] += a * (k - 1) * dz; }
      const ball = turn([0, 0, 0], W, 8, 0, -d.ankle, 0.11), bx = G[0] + ball[0], bz = G[2] + ball[2], wx = this.x + bx * cs + bz * sn, wz = this.z + bz * cs - bx * sn;
      let up = 0; if (m.step < 1) { m.step = min(1, m.step + dt / 0.3); const e = 1 - ss(0, 1, m.step); m.off = [m.from[0] * e, m.from[1] * e]; m.on = false; up = 0.07 * sin(PI * m.step); }
      else if (down & bit) { if (!m.on) { m.on = true; m.at = [wx + m.off[0], wz + m.off[1]]; } let ox = m.at[0] - wx, oz = m.at[1] - wz; const far = hypot(ox, oz), lim = 0.16; if (far > lim) { ox *= lim / far; oz *= lim / far; m.at = [wx + ox, wz + oz]; } m.off = [ox, oz]; } else { m.on = false; const e = exp(-dt * 13); m.off[0] *= e; m.off[1] *= e; }
      G[0] += m.off[0] * cs - m.off[1] * sn; G[2] += m.off[0] * sn + m.off[1] * cs;
      const toe = turn(p, W, 8, 0, -d.ankle, 0.15)[1], heel = turn(p, W, 8, 0, -d.ankle, -0.06)[1], floor = -min(toe, heel); if (G[1] < floor) G[1] = floor; else if (down & bit) G[1] += (floor - G[1]) * 0.6; G[1] += up;
      if (hypot(G[0] - E[0], G[1] - E[1], G[2] - E[2]) < 0.0015) continue;
      this.put(q, l, s, f, W, H, K, E, G);
    }
  }
  // Bend the knee to the new length, then swing the whole leg so the ankle E comes to G. The boot keeps its angle to the ground.
  put(q, l, s, f, W, H, K, E, G) {
    const d = this.d, t = new Float32Array(4), p = [0, 0, 0];
    let tx = G[0] - H[0], ty = G[1] - H[1], tz = G[2] - H[2]; const L = hypot(tx, ty, tz), R = clamp(L, abs(d.thigh - d.shin) + 0.05, (d.thigh + d.shin) * 0.997), ux = K[0] - H[0], uy = K[1] - H[1], uz = K[2] - H[2], vx = E[0] - K[0], vy = E[1] - K[1], vz = E[2] - K[2];
    const bend = (r) => PI - acos(clamp((d.thigh ** 2 + d.shin ** 2 - r * r) / (2 * d.thigh * d.shin), -1, 1)), was = acos(clamp((ux * vx + uy * vy + uz * vz) / (d.thigh * d.shin), -1, 1)), da = bend(R) - was;
    let ax = uy * vz - uz * vy, ay = uz * vx - ux * vz, az = ux * vy - uy * vx, al = hypot(ax, ay, az); turn(p, W, 0, 1, 0, 0); if (al < 0.012) { ax = p[0]; ay = p[1]; az = p[2]; al = 1; } else if (ax * p[0] + ay * p[1] + az * p[2] < 0 && was < 0.15) { ax = p[0]; ay = p[1]; az = p[2]; al = 1; }
    qexp(t, 0, (ax / al) * da, (ay / al) * da, (az / al) * da); const ns = new Float32Array(4); qmul(ns, 0, t, 0, W, 4); turn(p, ns, 0, 0, -d.shin, 0); const ex = ux + p[0], ey = uy + p[1], ez = uz + p[2]; between(t, ex, ey, ez, tx, ty, tz);
    const nl = new Float32Array(4); qmul(nl, 0, t, 0, W, 0); qmul(ns, 0, t, 0, ns, 0); qinv(t, 0, q, 0); qmul(q, l, t, 0, nl, 0); qinv(t, 0, nl, 0); qmul(q, s, t, 0, ns, 0); qinv(t, 0, ns, 0); qmul(q, f, t, 0, W, 8);
  }
  // The boot of leg S ('L' or 'R') goes to the point P, given like the hips h: the spot on the boot that strikes a ball ends up there.
  // w: how far to go, 0..1. Returns how far the point is out of the leg's reach, as [x, y, z], so the body can be moved after it.
  reach(q, h, S, P, w) {
    const d = this.d, W = new Float32Array(16), p = [0, 0, 0], g = S === 'L' ? 1 : -1, l = B['leg' + S] * 4, s = B['shin' + S] * 4, f = B['foot' + S] * 4;
    turn(p, q, 0, g * d.half, -d.drop, 0); const H = [h[0] + p[0], h[1] + p[1], h[2] + p[2]];
    qmul(W, 0, q, 0, q, l); turn(p, W, 0, 0, -d.thigh, 0); const K = [H[0] + p[0], H[1] + p[1], H[2] + p[2]]; qmul(W, 4, W, 0, q, s); turn(p, W, 4, 0, -d.shin, 0); const E = [K[0] + p[0], K[1] + p[1], K[2] + p[2]]; qmul(W, 8, W, 4, q, f);
    turn(p, W, 8, 0, -d.ankle * 0.45, 0.1); const A = [P[0] - p[0], P[1] - p[1], P[2] - p[2]], G = [E[0] + (A[0] - E[0]) * w, E[1] + (A[1] - E[1]) * w, E[2] + (A[2] - E[2]) * w];
    const x = A[0] - H[0], y = A[1] - H[1], z = A[2] - H[2], far = hypot(x, y, z), over = max(0, far - (d.thigh + d.shin) * 0.97) / (far || 1);
    this.put(q, l, s, f, W, H, K, E, G); return [x * over, y * over, z * over];
  }
}

// Turn the hips and legs toward the way he runs while chest and head keep facing where they were.
export function steer(q, h, a) {
  if (abs(a) < 0.01) return; const t = new Float32Array(4), u = new Float32Array(4), c = cos(a), s = sin(a), x = h[0]; h[0] = x * c + h[2] * s; h[2] = h[2] * c - x * s;
  qexp(t, 0, 0, a, 0); qmul(q, 0, t, 0, q, 0);
  for (const j of [B.spine, B.chest]) { qexp(t, 0, 0, -a / 2, 0); qmul(q, j * 4, t, 0, q, j * 4); }
}

// Players look at the play, not at their feet or away over a shoulder: lift a bowed head and bring a turned one back.
export function level(q, share) {
  const t = new Float32Array(4), p = [0, 0, 0]; qmul(t, 0, q, 0, q, 4); for (const j of [B.chest, B.neck, B.head]) qmul(t, 0, t, 0, q, j * 4); turn(p, t, 0, 0, 0, 1);
  const bow = -max(0, Math.asin(clamp(-p[1], -1, 1)) - 0.09) * share, side = -clamp(atan2(p[0], p[2]), -1.6, 1.6) * share * 0.8;
  qexp(t, 0, 0, side / 2, 0); for (const j of [B.neck, B.head]) qmul(q, j * 4, t, 0, q, j * 4);
  qexp(t, 0, bow / 2, 0, 0); for (const j of [B.neck, B.head]) qmul(q, j * 4, q, j * 4, t, 0);
}
