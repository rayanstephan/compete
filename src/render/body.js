// Builds the player body: one skinned mesh per player, shaped from smooth cross-sections, with a
// single texture for skin and kit so each player costs one draw call.
//
// To replace the bodies with modelled ones, keep the shape of what makePlayerMesh returns:
// { group, bones, root, setKit(kit), dispose() } with the bone names in BONES. anim.js needs nothing else.
import * as T from '../../vendor/three.js';
import { UV, paintAtlas } from './atlas.js';

export const BONES = { // name: [parent, x, y, z] for a 1.80 m player facing +z; +x is their left
  hips: [null, 0, 0.98, 0], spine: ['hips', 0, 1.1, -0.005], chest: ['spine', 0, 1.28, -0.01],
  neck: ['chest', 0, 1.5, -0.015], head: ['neck', 0, 1.585, 0.005],
  armL: ['chest', 0.182, 1.462, -0.015], foreL: ['armL', 0.232, 1.165, -0.02], handL: ['foreL', 0.262, 0.92, 0],
  armR: ['chest', -0.182, 1.462, -0.015], foreR: ['armR', -0.232, 1.165, -0.02], handR: ['foreR', -0.262, 0.92, 0],
  legL: ['hips', 0.092, 0.94, 0], shinL: ['legL', 0.098, 0.505, 0.008], footL: ['shinL', 0.1, 0.085, -0.012],
  legR: ['hips', -0.092, 0.94, 0], shinR: ['legR', -0.098, 0.505, 0.008], footR: ['shinR', -0.1, 0.085, -0.012],
};
const NAMES = Object.keys(BONES), ID = Object.fromEntries(NAMES.map((n, i) => [n, i]));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const ss = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const g2 = (x, y, sx, sy) => Math.exp(-(x * x) / (2 * sx * sx) - (y * y) / (2 * sy * sy));

class Builder {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.si = []; this.sw = []; this.idx = []; }
  // rings: [{ x, y, z, a, b, p }] centre, half sizes and squareness. axis 'y' stacks upward, 'z' stacks forward.
  // tile: UV rectangle. weigh(x,y,z) returns [[bone, weight], ...]. mod(v, ang, k) may move a vertex.
  loft(rings, seg, tile, weigh, { axis = 'y', mod = null, capA = true, capB = true, v = null } = {}) {
    const P = [], n = rings.length, base = this.pos.length / 3;
    const IN = 0.001, ux = tile[0] + IN, uy = tile[1], uw = tile[2] - 2 * IN, uh = tile[3];
    const list = [...rings];
    if (capA) list.unshift({ ...rings[0], a: 1e-4, b: 1e-4 });
    if (capB) list.push({ ...rings[n - 1], a: 1e-4, b: 1e-4 });
    let run = 0; const V = list.map((r, i) => { if (i) { const q = list[i - 1]; run += Math.hypot(r.x - q.x, r.y - q.y, r.z - q.z) + 1e-3; } return run; });
    list.forEach((r, i) => {
      const e = 2 / (r.p ?? 2);
      for (let j = 0; j <= seg; j++) {
        // Angle 0 is at the back, so the texture seam sits there; half way round is the front.
        const an = (j / seg) * Math.PI * 2, s = -Math.sin(an), c = -Math.cos(an);
        const ca = Math.sign(s) * Math.pow(Math.abs(s), e) * r.a, cb = Math.sign(c) * Math.pow(Math.abs(c), e) * r.b;
        const q = axis === 'y' ? { x: r.x + ca, y: r.y, z: r.z + cb } : { x: r.x + ca, y: r.y + cb, z: r.z };
        if (mod) mod(q, an, i);
        P.push(q.x, q.y, q.z);
        const vv = v ? v(q.y, i, list.length) : V[i] / run;
        this.uv.push(ux + (j / seg) * uw, 1 - (uy + (1 - vv) * uh));
        const w = weigh(q.x, q.y, q.z).filter((o) => o[1] > 0.001).slice(0, 4), t = w.reduce((k, o) => k + o[1], 0);
        for (let k = 0; k < 4; k++) { this.si.push(w[k] ? ID[w[k][0]] : 0); this.sw.push(w[k] ? w[k][1] / t : 0); }
      }
    });
    const W = seg + 1, tri = [];
    for (let i = 0; i < list.length - 1; i++) for (let j = 0; j < seg; j++) {
      const a = i * W + j, b = a + 1, c = a + W, d = c + 1;
      axis === 'y' ? tri.push(a, b, c, b, d, c) : tri.push(a, c, b, b, c, d);
    }
    // Smooth normals, joined across the seam.
    const N = new Float32Array(P.length);
    for (let t = 0; t < tri.length; t += 3) {
      const [a, b, c] = [tri[t] * 3, tri[t + 1] * 3, tri[t + 2] * 3];
      const e1 = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], e2 = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
      const nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
      for (const k of [a, b, c]) { N[k] += nx; N[k + 1] += ny; N[k + 2] += nz; }
    }
    for (let i = 0; i < list.length; i++) for (let k = 0; k < 3; k++) {
      const a = (i * W) * 3 + k, b = (i * W + seg) * 3 + k, s = N[a] + N[b];
      N[a] = N[b] = s;
    }
    for (const [on, i, dir] of [[capA, 0, -1], [capB, list.length - 1, 1]]) if (on) for (let j = 0; j < W; j++) {
      const a = (i * W + j) * 3; N[a] = 0; N[a + 1] = axis === 'y' ? dir : 0; N[a + 2] = axis === 'y' ? 0 : dir;
    }
    for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; this.nor.push(N[i] / l, N[i + 1] / l, N[i + 2] / l); }
    for (const p of P) this.pos.push(p);
    for (const t of tri) this.idx.push(t + base);
  }
  blob(x, y, z, a, b, c, tile, bone, seg = 7, rows = 5) {
    const r = [];
    for (let i = 0; i < rows; i++) { const t = ((i + 0.5) / rows) * Math.PI; r.push({ x, y: y - Math.cos(t) * b, z, a: Math.sin(t) * a, b: Math.sin(t) * c }); }
    this.loft(r, seg, tile, () => [[bone, 1]]);
  }
  build() {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('skinIndex', new T.Uint8BufferAttribute(this.si, 4));
    g.setAttribute('skinWeight', new T.Float32BufferAttribute(this.sw, 4));
    g.setIndex(this.idx);
    return g;
  }
}

const R = (x, y, z, a, b = a, p = 2) => ({ x, y, z, a, b, p });

// Head outline from chin to crown: height, half width, half depth, how far forward.
const HEAD = [
  [1.566, 0.026, 0.03, 0.05], [1.574, 0.04, 0.045, 0.043], [1.588, 0.052, 0.062, 0.03], [1.604, 0.06, 0.074, 0.02], [1.622, 0.0655, 0.083, 0.012],
  [1.64, 0.0695, 0.088, 0.008], [1.658, 0.0722, 0.091, 0.005], [1.675, 0.074, 0.0935, 0.002], [1.69, 0.0748, 0.0955, 0], [1.705, 0.0752, 0.097, -0.002], [1.72, 0.0755, 0.0978, -0.004],
  [1.738, 0.0752, 0.0978, -0.006], [1.754, 0.0735, 0.096, -0.008], [1.768, 0.0692, 0.091, -0.009], [1.78, 0.062, 0.082, -0.01], [1.79, 0.05, 0.067, -0.01], [1.797, 0.034, 0.046, -0.01], [1.8, 0.015, 0.02, -0.01],
];
export const HEAD_Y = [1.52, 1.8];

function shapeFace(q, young) {
  if (q.z < 0.02) return;
  const x = Math.abs(q.x), y = q.y, f = ss(0.02, 0.06, q.z);
  let z = 0;
  z += (young ? 0.0165 : 0.0215) * g2(x, y - 1.652, 0.0085, 0.0085) + (young ? 0.007 : 0.012) * g2(x, y - 1.668, 0.0065, 0.013) + 0.006 * g2(x, y - 1.69, 0.007, 0.012); // nose
  z += 0.006 * g2(x - 0.012, y - 1.648, 0.006, 0.006); // nostrils
  z -= 0.0095 * g2(x - 0.031, y - 1.692, 0.012, 0.008);  // eye sockets
  z += 0.0048 * g2(x - 0.031, y - 1.691, 0.009, 0.0055); // eyeball
  z += 0.004 * g2(x - 0.028, y - 1.712, 0.018, 0.005) * (young ? 0.4 : 1); // brow
  z += 0.0065 * g2(x, y - 1.627, 0.018, 0.0042) + 0.0068 * g2(x, y - 1.617, 0.015, 0.0045) - 0.004 * g2(x, y - 1.622, 0.022, 0.0016); // lips
  z -= 0.003 * g2(x, y - 1.606, 0.018, 0.005);
  z += 0.006 * g2(x, y - 1.584, 0.016, 0.01) * (young ? 0.6 : 1); // chin
  z += 0.0035 * g2(x - 0.043, y - 1.66, 0.014, 0.014) * (young ? 1.7 : 1); // cheeks
  q.z += z * f;
}

function headRings(grow = 0, from = 0) {
  return HEAD.slice(from).map(([y, a, b, z]) => R(0, y + (y > 1.76 ? grow * ((y - 1.76) / 0.04) : 0), z, a * 1.05 + grow, b + grow, 2.15));
}
const noise = (x, y, z) => Math.sin(x * 171 + y * 93) * Math.cos(y * 143 + z * 121) * 0.5 + Math.sin(z * 211 + x * 67 + 1.3) * 0.5;

function addHair(B, style) {
  const H = UV.hair, on = () => [['head', 1]];
  // The hairline: high over the forehead, lower at the temples, low at the back.
  const line = (z, x, hi, lo) => lo + (hi - lo) * ss(-0.03, 0.055, z - Math.abs(x) * 0.25);
  const cap = (thick, hi, lo, rough, seg = 26, extra = null) => {
    B.loft(headRings(0, 4), seg, H, on, { capA: false, mod: (q, an, k) => {
      const edge = line(q.z, q.x, hi, lo), up = ss(edge - 0.004, edge + 0.014, q.y);
      const cy = 1.7, len = Math.hypot(q.x, q.y - cy, q.z) || 1;
      let t = up > 0 ? thick * up * (0.75 + 0.25 * ss(1.72, 1.79, q.y)) + rough * noise(q.x, q.y, q.z) * up : -0.012;
      if (extra) t += extra(q, up);
      q.x += (q.x / len) * t; q.y += ((q.y - cy) / len) * t; q.z += (q.z / len) * t;
    } });
  };
  const curls = (n, r, minY, hi, size) => {
    // Golden-angle scatter over the scalp, each spot a small clump.
    for (let i = 0; i < n; i++) {
      const v = 1 - (i + 0.5) / n * 1.05, a = i * 2.39996, s = Math.sqrt(Math.max(0, 1 - v * v));
      const x = Math.cos(a) * s * 0.0755, z = Math.sin(a) * s * 0.0975 - 0.006, y = 1.7 + v * 0.1;
      if (y < Math.max(minY, line(z, x, hi, minY))) continue;
      const k = size * (0.8 + 0.45 * Math.abs(Math.sin(i * 7.3)));
      const l = Math.hypot(x, y - 1.7, z), rr = r * (0.75 + 0.6 * Math.abs(Math.sin(i * 3.7)));
      B.blob(x + (x / l) * rr, y + ((y - 1.7) / l) * rr, z + (z / l) * rr, k, k * 0.95, k, H, 'head', 6, 4);
    }
  };
  if (style === 'short') cap(0.013, 1.752, 1.645, 0.0025, 26, (q, up) => 0.007 * up * ss(1.75, 1.79, q.y) * ss(-0.04, 0.06, q.z));
  else if (style === 'fade') cap(0.011, 1.757, 1.735, 0.002);
  else if (style === 'afro') cap(0.05, 1.752, 1.66, 0.006);
  else if (style === 'curly') { cap(0.012, 1.752, 1.65, 0.004); curls(150, 0.012, 1.655, 1.756, 0.0135); }
  else if (style === 'curlytop') { cap(0.009, 1.752, 1.665, 0.002); curls(210, 0.0175, 1.712, 1.746, 0.0128); }
  else if (style === 'braids') cap(0.012, 1.757, 1.65, 0, 40, (q, up) => 0.0045 * up * Math.sin(Math.atan2(q.x, q.y - 1.68) * 15));
  else if (style === 'long' || style === 'bun') {
    cap(0.014, 1.757, style === 'long' ? 1.6 : 1.65, 0.002);
    if (style === 'bun') B.blob(0, 1.755, -0.112, 0.03, 0.03, 0.026, H, 'head', 9, 6);
    else B.loft([R(0, 1.5, -0.075, 0.05, 0.012), R(0, 1.54, -0.082, 0.064, 0.02), R(0, 1.6, -0.075, 0.074, 0.032), R(0, 1.68, -0.055, 0.078, 0.05)], 12, H, on);
  }
}

const geoCache = new Map();
function bodyGeometry(look) {
  const key = `${look.style}|${look.young ? 1 : 0}|${look.keeper ? 1 : 0}|${look.longSleeve ? 1 : 0}`;
  if (geoCache.has(key)) return geoCache.get(key);
  const B = new Builder(), young = !!look.young;
  const thin = young ? 0.88 : 1;

  // --- Head, ears, neck
  B.loft(headRings(), 34, UV.head, (x, y, z) => [['head', 1]], {
    mod: (q) => shapeFace(q, young), v: (y) => clamp((y - HEAD_Y[0]) / (HEAD_Y[1] - HEAD_Y[0]), 0, 1), capB: true,
  });
  for (const s of [-1, 1]) B.blob(s * 0.0765, 1.677, -0.008, 0.008, 0.028, 0.0165, UV.skin, 'head', 8, 6);
  B.loft([R(0, 1.47, -0.02, 0.062 * thin, 0.06 * thin), R(0, 1.52, -0.014, 0.053 * thin, 0.055 * thin), R(0, 1.57, -0.006, 0.051 * thin, 0.055 * thin), R(0, 1.62, -0.012, 0.055, 0.06)], 14, UV.skin,
    (x, y) => { const w = ss(1.52, 1.6, y); return [['neck', 1 - w], ['head', w]]; });
  addHair(B, look.style);

  // --- Shirt
  const torso = (x, y) => {
    const a = ss(1.04, 1.16, y), b = ss(1.18, 1.32, y), side = x > 0 ? 'armL' : 'armR';
    const arm = 0.42 * ss(0.12, 0.2, Math.abs(x)) * ss(1.33, 1.44, y);
    return [['chest', b * (1 - arm)], ['spine', a * (1 - b)], ['hips', 1 - a], [side, b * arm]];
  };
  B.loft([
    R(0, 0.895, 0.002, 0.184 * thin, 0.133 * thin, 2.35), R(0, 0.905, 0.002, 0.19 * thin, 0.139 * thin, 2.35), R(0, 0.98, 0.001, 0.183 * thin, 0.133 * thin, 2.35), R(0, 1.06, 0, 0.169 * thin, 0.12 * thin, 2.3),
    R(0, 1.14, 0, 0.166 * thin, 0.115 * thin, 2.35), R(0, 1.22, 0.002, 0.173 * thin, 0.119 * thin, 2.4), R(0, 1.3, 0.004, 0.182 * thin, 0.125 * thin, 2.45), R(0, 1.37, 0.001, 0.188 * thin, 0.123 * thin, 2.4),
    R(0, 1.42, -0.005, 0.187 * thin, 0.113 * thin, 2.3), R(0, 1.455, -0.011, 0.175 * thin, 0.099 * thin, 2.2), R(0, 1.482, -0.015, 0.146 * thin, 0.084 * thin, 2.1), R(0, 1.505, -0.017, 0.105 * thin, 0.071 * thin), R(0, 1.522, -0.017, 0.074 * thin, 0.065 * thin), R(0, 1.532, -0.016, 0.064 * thin, 0.061 * thin),
  ], 30, UV.torso, torso, { capA: true, capB: false, mod: (q) => {
    const x = Math.abs(q.x);
    if (q.z > 0) q.z += 0.009 * g2(x - 0.075, q.y - 1.345, 0.045, 0.04) * (young ? 0.3 : 1); // chest
    else q.z += 0.008 * g2(x, q.y - 1.25, 0.022, 0.13); // line of the spine
    q.z += 0.003 * Math.sin(q.y * 46 + q.x * 24) * ss(1.2, 0.95, q.y); // folds towards the hem
  } });
  // Collar
  B.loft([R(0, 1.518, -0.016, 0.071 * thin, 0.0665 * thin), R(0, 1.538, -0.015, 0.0625 * thin, 0.062 * thin), R(0, 1.54, -0.015, 0.055 * thin, 0.056 * thin)], 18, UV.trim, () => [['chest', 0.75], ['neck', 0.25]], { capA: false, capB: false });

  for (const [S, s] of [['L', 1], ['R', -1]]) {
    const arm = 'arm' + S, fore = 'fore' + S, hand = 'hand' + S, leg = 'leg' + S, shin = 'shin' + S, foot = 'foot' + S;
    const armW = (x, y) => { const c = 0.5 * ss(1.4, 1.475, y), e = ss(1.215, 1.115, y), h = ss(0.955, 0.905, y); return [['chest', c], [arm, (1 - c) * (1 - e)], [fore, (1 - c) * e * (1 - h)], [hand, e * h]]; };
    // Arm line: from the shoulder out to the wrist.
    const ax = (y) => s * (0.185 + (1.45 - y) * 0.158) * (young ? 0.95 : 1), az = (y) => -0.015 - 0.005 * ss(1.45, 1.16, y) + 0.02 * ss(1.16, 0.92, y);
    const A = (y, a, b = a, p = 2) => R(ax(y), y, az(y), a * thin, b * thin, p);
    const long = look.keeper || look.longSleeve;
    // Sleeve
    const sl = [R(s * 0.128 * thin, 1.488, -0.015, 0.03, 0.045), R(s * 0.146 * thin, 1.479, -0.015, 0.046, 0.057), R(s * 0.168 * thin, 1.458, -0.015, 0.053, 0.064), A(1.425, 0.058, 0.067), A(1.38, 0.0615, 0.068), A(1.32, 0.063, 0.066), A(1.26, 0.062, 0.065)];
    if (long) sl.push(A(1.2, 0.053, 0.055), A(1.16, 0.05, 0.051), A(1.1, 0.0485, 0.049), A(1.0, 0.039, 0.039), A(0.945, 0.034, 0.034));
    else sl.push(A(1.225, 0.064, 0.066), A(1.214, 0.063, 0.065));
    B.loft(sl.reverse(), 14, UV.sleeve, armW, { capB: true });
    if (!long) B.loft([A(0.915, 0.0255, 0.021), A(0.945, 0.027, 0.0225), A(0.99, 0.0325, 0.029), A(1.05, 0.0395, 0.0375), A(1.1, 0.0425, 0.042), A(1.14, 0.0405, 0.0415), A(1.17, 0.0405, 0.0415), A(1.21, 0.044, 0.046), A(1.27, 0.047, 0.05)], 12, UV.skin, armW);
    // Hand: palm, four fingers with a gentle curl, thumb.
    const glove = look.keeper ? 1.28 : 1, HT = look.keeper ? UV.glove : UV.skin, hx = ax(0.9), on = () => [[hand, 1]];
    B.loft([R(hx + s * 0.004, 0.822, 0.012, 0.0125 * glove, 0.034 * glove, 3), R(hx + s * 0.003, 0.85, 0.01, 0.0145 * glove, 0.039 * glove, 3), R(hx + s * 0.001, 0.882, 0.007, 0.0155 * glove, 0.036 * glove, 2.6), R(hx, 0.912, 0.002, 0.0165 * glove, 0.0245 * glove), R(ax(0.94), 0.94, az(0.94), 0.0195 * glove, 0.0235 * glove)], 10, HT, on);
    for (let f = 0; f < 4; f++) {
      const z = 0.012 + (1.5 - f) * -0.0178 * glove, L = [0.062, 0.073, 0.069, 0.054][f], r = 0.0078 * glove * (f === 3 ? 0.88 : 1);
      B.loft([R(hx - s * 0.024, 0.828 - L, z + 0.004, r * 0.72), R(hx - s * 0.02, 0.832 - L, z + 0.004, r * 0.92), R(hx - s * 0.007, 0.828 - L * 0.62, z + 0.002, r), R(hx + s * 0.001, 0.828 - L * 0.25, z, r * 1.04), R(hx + s * 0.003, 0.84, z, r)], 6, HT, on);
    }
    B.loft([R(hx - s * 0.02, 0.812, 0.063 * glove, 0.0065 * glove), R(hx - s * 0.018, 0.82, 0.062 * glove, 0.0088 * glove), R(hx - s * 0.01, 0.846, 0.052 * glove, 0.0098 * glove), R(hx - s * 0.002, 0.88, 0.03, 0.0125 * glove), R(hx, 0.9, 0.012, 0.011)], 7, HT, on);

    // Leg
    const lx = (y) => s * (0.092 + (0.94 - y) * 0.0095);
    const legW = (x, y) => { const k = ss(0.565, 0.445, y), f = ss(0.125, 0.075, y); return [[leg, (1 - k)], [shin, k * (1 - f)], [foot, k * f]]; };
    const Lg = (y, a, b, z = 0, p = 2) => R(lx(y), y, z, a * thin, b * thin, p);
    B.loft([Lg(0.4, 0.05, 0.052, -0.01), Lg(0.44, 0.051, 0.053, -0.002), Lg(0.475, 0.0505, 0.0545, 0.006), Lg(0.51, 0.052, 0.058, 0.011), Lg(0.55, 0.055, 0.0595, 0.009), Lg(0.6, 0.061, 0.065, 0.006), Lg(0.68, 0.07, 0.076, 0.005), Lg(0.76, 0.0755, 0.083, 0.002)], 14, UV.skin, legW);
    // Sock with a calf in it, then the boot.
    B.loft([Lg(0.07, 0.034, 0.041, -0.01), Lg(0.1, 0.034, 0.04, -0.013), Lg(0.15, 0.036, 0.04, -0.012), Lg(0.21, 0.043, 0.046, -0.013), Lg(0.28, 0.0525, 0.057, -0.017), Lg(0.34, 0.056, 0.0615, -0.018), Lg(0.39, 0.055, 0.0585, -0.012), Lg(0.425, 0.054, 0.0565, -0.006), Lg(0.432, 0.0515, 0.054, -0.005)], 14, UV.sock, legW);
    const fx = s * 0.1, footW = (x, y, z) => [[foot, 1]];
    B.loft([
      R(fx, 0.052, -0.07, 0.02, 0.026, 2.4), R(fx, 0.056, -0.06, 0.031, 0.044, 2.4), R(fx, 0.06, -0.03, 0.036, 0.05, 2.5), R(fx, 0.056, 0.005, 0.037, 0.049, 2.6),
      R(fx + s * 0.002, 0.047, 0.05, 0.041, 0.038, 2.6), R(fx + s * 0.003, 0.04, 0.1, 0.045, 0.031, 2.6), R(fx + s * 0.001, 0.036, 0.145, 0.043, 0.027, 2.5), R(fx - s * 0.003, 0.034, 0.178, 0.032, 0.021, 2.2), R(fx - s * 0.005, 0.033, 0.192, 0.017, 0.013),
    ], 14, UV.boot, footW, { axis: 'z' });
    // Studs
    for (const [dx, z] of [[-0.022, 0.12], [0.022, 0.12], [-0.02, 0.06], [0.02, 0.06], [-0.016, -0.045], [0.016, -0.045]]) B.loft([R(fx + dx, 0.0, z, 0.005), R(fx + dx, 0.014, z, 0.008)], 5, UV.trim, footW);
    // Shorts leg
    const shW = (x, y) => { const k = 0.86 * ss(0.99, 0.84, y); return [['hips', 1 - k], [leg, k]]; };
    B.loft([R(s * 0.108, 0.622, 0.004, 0.0985 * thin, 0.112 * thin, 2.2), R(s * 0.108, 0.632, 0.004, 0.1005 * thin, 0.1145 * thin, 2.2), R(s * 0.102, 0.72, 0.003, 0.0965 * thin, 0.112 * thin, 2.2), R(s * 0.094, 0.81, 0, 0.0925 * thin, 0.112 * thin, 2.2), R(s * 0.084, 0.89, -0.003, 0.086 * thin, 0.111 * thin, 2.2), R(s * 0.076, 0.97, 0, 0.082 * thin, 0.104 * thin, 2.2)], 18, UV.shorts, shW, {
      capA: true, mod: (q) => { q.x += 0.004 * Math.sin(q.z * 60 + q.y * 9) * ss(0.85, 0.65, q.y); q.z -= 0.007 * ss(0, -0.06, q.z) * g2(0, q.y - 0.88, 1, 0.06); },
    });
  }
  const g = B.build();
  geoCache.set(key, g);
  return g;
}

// info: a player from data/teams.js. kit: { shirt, shorts, ... }. detail: texture size.
export function makePlayerMesh(info, kit, { keeper = false, detail = 512, shadow = true } = {}) {
  const look = { ...info.look, keeper };
  const geo = bodyGeometry(look);
  const bones = {}, list = [];
  for (const n of NAMES) {
    const [par, x, y, z] = BONES[n], b = new T.Bone();
    b.name = n; const q = par ? BONES[par] : [0, 0, 0, 0];
    b.position.set(x - q[1], y - q[2], z - q[3]);
    bones[n] = b; list.push(b);
    if (par) bones[par].add(b);
  }
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = detail;
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace; map.anisotropy = 4;
  const mat = new T.MeshStandardMaterial({ map, roughness: 0.72, metalness: 0, envMapIntensity: 0.55 });
  const mesh = new T.SkinnedMesh(geo, mat);
  mesh.add(bones.hips);
  mesh.bind(new T.Skeleton(list));
  mesh.castShadow = shadow; mesh.receiveShadow = shadow; mesh.frustumCulled = false;
  const group = new T.Group(), root = new T.Group();
  root.add(mesh); group.add(root);
  const k = info.height / 180;
  // Shorter, younger players are not scaled-down adults: the head stays nearly full size.
  root.scale.set(k * (0.94 + 0.06 / k), k, k * (0.94 + 0.06 / k));
  if (look.young) bones.head.scale.setScalar(Math.min(1.13, 1.0 / k));
  const setKit = (kk) => { paintAtlas(canvas, info, kk, look); map.needsUpdate = true; };
  setKit(kit);
  return { group, root, mesh, bones, scale: k, setKit, dispose() { map.dispose(); mat.dispose(); mesh.skeleton.dispose(); group.removeFromParent(); } };
}
