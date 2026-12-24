// Walking, jogging and sprinting. Feet come first: while a boot is down it moves back under the body at
// exactly the running speed, so it never slides. The knees and hips follow from where the feet are.
// Stride rates, ground contact and trunk lean follow measured running at each speed.
const { sin, cos, max, min, abs, PI, sqrt, atan2, asin, acos, hypot } = Math;
const clamp = (v, a, b) => min(b, max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
const ss = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// speed m/s: strides per second, share of the stride a foot is down, how far ahead it lands (share of contact
// length), heel lift in the swing, hip drop, hip bounce, trunk lean, shoulder swing, elbow bend
const G = [
  [0.0, 0.55, 0.74, 0.50, 0.03, 0.012, 0.004, 0.02, 0.05, 0.28],
  [0.8, 0.72, 0.66, 0.50, 0.08, 0.018, 0.012, 0.03, 0.2, 0.3],
  [1.6, 0.98, 0.60, 0.50, 0.13, 0.026, 0.018, 0.05, 0.38, 0.42],
  [2.6, 1.28, 0.42, 0.44, 0.24, 0.05, 0.035, 0.09, 0.45, 1.25],
  [4.0, 1.4, 0.34, 0.42, 0.38, 0.062, 0.042, 0.13, 0.58, 1.5],
  [6.0, 1.6, 0.27, 0.40, 0.53, 0.06, 0.04, 0.17, 0.78, 1.55],
  [8.0, 1.95, 0.225, 0.39, 0.62, 0.055, 0.032, 0.2, 1.0, 1.52],
  [10., 2.2, 0.205, 0.38, 0.66, 0.05, 0.028, 0.22, 1.08, 1.5],
];
export function gaitAt(v) { let i = 1; while (i < G.length - 1 && G[i][0] < v) i++; const a = G[i - 1], b = G[i], t = clamp((v - a[0]) / (b[0] - a[0]), 0, 1); return a.map((x, k) => lerp(x, b[k], t)); }

// Smooth curve through [time, value] points (monotone enough for swinging feet).
function curve(t, k) {
  let i = 0; while (i < k.length - 2 && k[i + 1][0] < t) i++;
  const p1 = k[i], p2 = k[i + 1], p0 = k[i - 1] ?? p1, p3 = k[i + 2] ?? p2, h = p2[0] - p1[0], u = clamp((t - p1[0]) / h, 0, 1), m1 = ((p2[1] - p0[1]) / (p2[0] - p0[0] || 1)) * h, m2 = ((p3[1] - p1[1]) / (p3[0] - p1[0] || 1)) * h, u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * p1[1] + (u3 - 2 * u2 + u) * m1 + (-2 * u3 + 3 * u2) * p2[1] + (u3 - u2) * m2;
}

// One foot at phase p (0 = it lands). Returns [along the run, height of the ankle, pitch of the foot].
function foot(p, g, v, fwd) {
  const [, f, duty, ahead, lift] = g, len = (v * duty) / f, x0 = len * ahead, run = ss(2, 3.4, v), slow = min(1, v / 1.2);
  if (p < duty) {
    const t = p / duty, heel = ss(lerp(0.62, 0.5, run), 1, t); // heel comes up, weight rolls onto the toes
    const land = (1 - ss(0, lerp(0.18, 0.1, run), t)) * lerp(0.3, 0.1 - 0.15 * ss(6, 8, v), run) * fwd * slow; // heel first at a walk, flatter at speed
    const pitch = heel * lerp(0.62, 0.85, run) * slow - land;
    return [x0 - len * t + 0.09 * heel * slow * fwd, 0.15 * sin(max(0, pitch)) * 0.95 + 0.04 * sin(max(0, -pitch)), pitch];
  }
  const t = (p - duty) / (1 - duty), x1 = x0 - len + 0.09 * slow * fwd, h1 = 0.15 * sin(lerp(0.62, 0.85, run) * slow) * 0.95;
  // Behind and up, folded through under the body, reaching out, then pulled back a touch before landing.
  const reach = lerp(0.03, 0.12, run) * slow, x = curve(t, [[0, x1], [0.22, lerp(x1 * 0.72, x1 * 1.02, run)], [0.55, lerp(0.02, 0.06, run) + x1 * 0.05], [0.86, x0 + reach], [1, x0]]);
  const y = curve(t, run > 0.02 ? [[0, h1], [0.16, lerp(h1, h1 + lift * 0.62, run)], [0.38, lift], [0.62, lift * lerp(0.35, 0.68, run)], [0.86, lerp(0.05, 0.14 + 0.05 * ss(6, 8, v), run)], [1, 0]] : [[0, h1], [0.25, max(h1, lift)], [0.55, lift * 0.45], [0.82, lift * 0.45], [1, 0.01]]);
  const pitch = curve(t, [[0, lerp(0.62, 0.85, run) * slow], [0.25, lerp(0.7, 1.35, run) * slow], [0.55, lerp(0.1, 0.75, run) * slow], [0.85, -lerp(0.28, 0.12, run) * slow * fwd], [1, -lerp(0.3, 0.1 - 0.15 * ss(6, 8, v), run) * slow * fwd]]);
  return [x, max(0, y), pitch];
}

// Bend a leg so the ankle sits at (x, y, z) from the hip joint. Writes leg, shin and foot angles.
export function bend(W, S, x, y, z, pitch, dims, tilt = 0) {
  const { thigh: A, shin: B } = dims, d = clamp(hypot(x, y, z), abs(A - B) + 0.02, (A + B) * 0.9985), k = PI - acos(clamp((A * A + B * B - d * d) / (2 * A * B), -1, 1)), a = acos(clamp((A * A + d * d - B * B) / (2 * A * d), -1, 1));
  const side = asin(clamp(x / d, -1, 1)), lean = atan2(-z, -y), L = W['leg' + S], K = W['shin' + S], F = W['foot' + S];
  L[0] = lean - a - tilt; L[1] = 0; L[2] = side; K[0] = k; F[0] = clamp(pitch - (lean - a + k), -0.75, 0.95); F[2] = -side * 0.8;
}

// st: { phase, run direction } kept by the animator. Fills W (joint angles) and returns the height of the hips.
export function gait(W, st, dt, s, dims, t) {
  const v = s.speed, g = gaitAt(v), move = ss(0.12, 0.5, v), run = ss(2, 3.4, v), sprint = ss(5.5, 8, v);
  st.phase = (st.phase + dt * g[1] * (v > 0.12 ? 1 : 0)) % 1;
  const want = v > 0.2 ? atan2(s.side, s.forward) : 0; let q = want - st.dir; q = atan2(sin(q), cos(q)); st.dir += q * min(1, dt * 9); // travel direction against where the body faces
  const fx = sin(st.dir), fz = cos(st.dir), fwd = fz, ph = st.phase, two = 2 * PI, sw = sin(two * (ph + 0.02));
  const breath = sin(t * (1.6 + (1 - (s.stamina ?? 1)) * 2.4)), lean = clamp(s.lean, -1, 1);
  const L = dims.thigh + dims.shin, bounce = g[6] * cos(2 * two * (ph - g[2] * 0.5)) * (run > 0.5 ? -1 : 1) , rest = 1 - move;
  const hip = dims.ankle + L * (0.992 - 0.012 * rest) - g[5] * (dims.thigh / 0.42) + (run ? -abs(g[6]) * 0.2 : 0) + bounce * lerp(-1, 1, run) * move * (run > 0.5 ? 1 : -1) * 0.5;
  const twist = 0.13 * sw * lerp(0.6, 1, run) * move * fwd, drop = 0.055 * cos(two * ph) * move * (0.6 + 0.4 * run), pitch = 0.05 + 0.07 * run + 0.05 * sprint + st.push * 0.5;
  W.hips[0] = pitch * fwd; W.hips[1] = -twist; W.hips[2] = drop + lean * 0.3;
  const wide = dims.half * lerp(1.18, 0.35, max(run, move * 0.6)); // feet land closer to the middle the faster you go
  for (const [S, z, o] of [['L', 1, 0], ['R', -1, 0.5]]) {
    const [a, h, tip] = foot((ph + o) % 1, g, v, fwd), k = move;
    let x = a * fx * k + z * (wide + 0.02 * rest) - z * dims.half, y = dims.ankle + h * k - hip, zz = a * fz * k + 0.02 * rest * z;
    x += lean * 0.12 * run; const c = cos(twist), n = sin(twist), xx = x * c + zz * n, z2 = -x * n + zz * c; // into the turned hips
    const cr = cos(W.hips[2]), sr = sin(W.hips[2]); bend(W, S, xx * cr + y * sr, -xx * sr + y * cr, z2, tip * k * max(0.2, abs(fwd)), dims, W.hips[0]);
    // Arms swing against the legs, elbows closing in front and opening behind.
    const sg = -z * sw * sin(1), as = sin(two * (ph + o + 0.52)), am = g[8] * (0.65 + 0.35 * abs(fwd));
    W['arm' + S][0] = -as * am + lerp(-0.02, 0.16, run); W['arm' + S][2] = z * (0.1 + 0.1 * run + 0.06 * rest + 0.12 * (1 - abs(fwd)) * run + abs(sg) * 0); W['arm' + S][1] = -z * (0.12 + 0.3 * run) * (0.6 + 0.4 * as);
    W['fore' + S][0] = -g[9] - as * lerp(0.12, 0.42, run) * move; W['fore' + S][1] = 0; W['hand' + S][0] = -0.1; W['hand' + S][2] = -z * 0.06;
    W['clav' + S][1] = z * as * 0.09 * run; W['clav' + S][2] = z * 0.05 * run;
  }
  W.spine[0] = g[7] * 0.45 * fwd + st.push * 0.35; W.chest[0] = g[7] * 0.5 * fwd + st.push * 0.25 + breath * 0.012; W.spine[1] = twist * 0.9; W.chest[1] = twist * 1.25 + 0.05 * sw * sprint; W.spine[2] = -W.hips[2] * 0.55; W.chest[2] = -drop * 0.6 - lean * 0.06;
  W.neck[0] = -0.25 * (W.hips[0] + W.spine[0] + W.chest[0]); W.head[0] = -0.45 * (W.hips[0] + W.spine[0] + W.chest[0]); W.neck[1] = -twist * 0.6; W.head[2] = -lean * 0.1;
  return hip;
}
