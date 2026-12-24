// What makes a player look like himself: his face shape, hair and beard, on top of the average body in body.js.
// Shapes come from assets/faces.bin and hair.bin (tools/art/faces.py and hair.py). Who looks like what is in data/faces.
import * as T from '../../vendor/three.js';
import { makeHair } from './hair.js';

const { max, min, abs, hypot, PI } = Math, clamp = (v, a, b) => min(b, max(a, v)), ss = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const asset = (f) => new URL('../../assets/' + f, import.meta.url), TYPES = { int16: Int16Array, uint16: Uint16Array, uint8: Uint8Array, int8: Int8Array };
async function open(f) {
  const r = await fetch(asset(f)); if (!r.ok) throw new Error(`${f}: ${r.status}`);
  const buf = await r.arrayBuffer(), n = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  const walk = (o) => { for (const k in o) { const v = o[k]; if (Array.isArray(v) && TYPES[v[0]]) o[k] = new TYPES[v[0]](buf, 4 + n + v[1], v[2]); else if (v && typeof v === 'object') walk(v); } return o; }; return walk(h);
}
const [FACES, HAIR] = await Promise.all([open('faces.bin'), open('hair.bin')]);
export const SLIDERS = FACES.names;

// Moves the points p of head level L by a list of slider values.
export function shapeFace(level, values, p) {
  const L = FACES.levels[level], n = L.ids.length, row = Math.ceil(n / 8); let at = 0;
  for (let k = 0; k < SLIDERS.length; k++) {
    const w = (values[k] ?? 0) / FACES.scale; if (!w) { at += L.count[k] * 3; continue; }
    for (let i = 0; i < n; i++) if (L.has[k * row + (i >> 3)] & (1 << (i & 7))) { const a = L.ids[i] * 3; p[a] += L.move[at] * w; p[a + 1] += L.move[at + 1] * w; p[a + 2] += L.move[at + 2] * w; at += 3; }
  }
}
export function shapeScalp(values, p) {
  const n = p.length; for (let k = 0; k < SLIDERS.length; k++) { const w = (values[k] ?? 0) / FACES.scale; if (w) for (let i = 0, o = k * n; i < n; i++) p[i] += FACES.scalp[o + i] * w; }
}

// Hair on top. shape: which of the modelled hairs, or none. top, side: its thickness there, 1 as modelled. fade: how high the
// sides are clipped, 0 not at all to 1 only the crown keeps its hair. fuzz: length of the clipped hair in mm, at the bottom and at the line.
export const STYLES = {
  bald: {}, buzz: { fuzz: [2, 4] },
  crop: { curl: { layers: 8, top: 0.009, side: 0.0015, at: [0.52, 0.72] }, fade: 0.35, fuzz: [0.8, 4] }, fade: { curl: { layers: 11, top: 0.021, side: 0.002, at: [0.56, 0.76] }, fade: 0.45, fuzz: [0.6, 5] },
  curls: { curl: { layers: 13, top: 0.034, side: 0.004, at: [0.52, 0.76] }, fade: 0.4, fuzz: [1, 6] }, afro: { curl: { layers: 15, top: 0.05, side: 0.042 } },
  short: { shape: 'quiff', top: 0.75, side: 0.6, fade: 0.1, fuzz: [3, 7] }, quiff: { shape: 'quiff', top: 1.05, side: 0.65, fade: 0.2, fuzz: [1.5, 6] }, spiky: { shape: 'spiky', top: 0.95, side: 0.6, fade: 0.15, fuzz: [1.5, 6] },
  wavy: { shape: 'wavy', top: 1, side: 0.75, locks: { locks: 300, len: [0.05, 0.02], comb: 1, wide: 0.003, flat: 0.3, bright: 1.7 } }, fringe: { shape: 'fringe', top: 0.8, side: 0.7, locks: { locks: 300, len: [0.05, 0.02], comb: 1, wide: 0.003, flat: 0.3, bright: 1.7 } }, slick: { shape: 'slick', top: 1, side: 0.9 }, tied: { shape: 'tied', top: 0.7, side: 0.55, locks: { locks: 6, len: [0.02, 0.02], comb: 3, wide: 0.01, bun: 1, bright: 1.7 } }, messy: { shape: 'spiky', top: 1.35, side: 0.6, fade: 0.2, fuzz: [1.5, 6], locks: { locks: 700, len: [0.062, 0.02], comb: 1, wide: 0.0034, flat: 0.6, bright: 1.5 } },
  ringlets: { curl: { layers: 6, top: 0.022, side: 0.004, at: [0.5, 0.75], locks: 1500, len: [0.07, 0.03], curl: 0.0085, turns: 1.9, wide: 0.0055 }, fade: 0.3, fuzz: [1.5, 7] },
  bigcurls: { curl: { layers: 6, top: 0.03, side: 0.035, locks: 2600, len: [0.12, 0.2], curl: 0.01, turns: 3.2, wide: 0.007 } },
};

const PICS = {}, wait = new Map();
function strands(name) { // the picture arrives a moment after the first player who needs it
  if (!PICS[name]) {
    const t = (PICS[name] = Object.assign(new T.Texture(), { flipY: true, anisotropy: 4, colorSpace: T.NoColorSpace })), i = new Image();
    wait.set(name, new Promise((ok) => { i.onload = () => { t.image = i; t.needsUpdate = true; ok(); }; i.onerror = ok; })); i.src = asset(`hair-${name}.webp`).href;
  }
  return PICS[name];
}
export const hairReady = () => Promise.all(wait.values());

function hairMaterial(name, color, fade) {
  const m = new T.MeshStandardMaterial({ color, map: strands(name), roughness: 0.52, side: T.DoubleSide, envMapIntensity: 0.45, alphaTest: 0.42, alphaToCoverage: true });
  m.onBeforeCompile = (s) => {
    s.uniforms.fade = { value: fade };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 high; varying vec3 vHigh;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHigh = high;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vHigh; uniform float fade;').replace('#include <map_fragment>', `
      vec2 hs = texture2D(map, vMapUv).rg; float cut = fade <= 0.0 ? 1.0 : smoothstep(fade - 0.14, fade + 0.04, vHigh.x + (hs.r - 0.5) * 0.16);
      cut *= smoothstep(0.02, 0.4, vHigh.z + (hs.r - 0.5) * 0.5); // the hairline breaks up into single hairs
      diffuseColor.a = hs.g * cut; diffuseColor.rgb = (diffuseColor.rgb * (0.25 + 1.5 * hs.r * hs.r) + vec3(0.03, 0.027, 0.024) * pow(hs.r, 4.0)) * mix(0.5, 1.0, vHigh.y);`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
  };
  m.customProgramCacheKey = () => 'hair-shape'; return m;
}

const shared = new Map();
function shapedHair(S, scalp, color, size) {
  const H = HAIR.hairs[S.shape], n = H.points, P = new Float32Array(n * 3), N = new Float32Array(n * 3), top = S.top ?? 1, side = S.side ?? top;
  if (!shared.has(S.shape)) {
    const uv = new Float32Array(n * 2), hi = new Float32Array(n * 3); let far = 0; const len = Float32Array.from({ length: n }, (_, i) => hypot(H.off[i * 3], H.off[i * 3 + 1], H.off[i * 3 + 2]) / 60000); for (const l of len) far = max(far, l);
    for (let i = 0; i < n; i++) { uv[i * 2] = H.uv[i * 2] / 65535; uv[i * 2 + 1] = H.uv[i * 2 + 1] / 65535; hi[i * 3] = H.high[i] / 255; hi[i * 3 + 1] = ss(0, min(0.02, far), len[i]); let g = 0; for (let j = 0; j < 3; j++) g += scalp.grow[H.on[i * 3 + j]] * (j < 2 ? H.share[i * 2 + j] / 255 : 1 - (H.share[i * 2] + H.share[i * 2 + 1]) / 255); hi[i * 3 + 2] = max(g, ss(0.006, 0.016, len[i])); }
    shared.set(S.shape, { uv: new T.BufferAttribute(uv, 2), high: new T.BufferAttribute(hi, 3), index: new T.BufferAttribute(H.index.slice(), 1) });
  }
  for (let i = 0; i < n; i++) {
    const a = H.on[i * 3] * 3, b = H.on[i * 3 + 1] * 3, c = H.on[i * 3 + 2] * 3, u = H.share[i * 2] / 255, v = H.share[i * 2 + 1] / 255, w = 1 - u - v, k = (side + (top - side) * ss(0.35, 0.95, H.high[i] / 255)) / 60000 * size;
    for (let j = 0; j < 3; j++) { P[i * 3 + j] = scalp.pos[a + j] * u + scalp.pos[b + j] * v + scalp.pos[c + j] * w + H.off[i * 3 + j] * k + H.normal[i * 3 + j] / 127 * 0.001; N[i * 3 + j] = H.normal[i * 3 + j] / 127; }
  }
  const g = new T.BufferGeometry(), s = shared.get(S.shape); g.setAttribute('position', new T.BufferAttribute(P, 3)); g.setAttribute('normal', new T.BufferAttribute(N, 3)); g.setAttribute('uv', s.uv); g.setAttribute('high', s.high); g.setIndex(s.index);
  const m = new T.Mesh(g, hairMaterial(S.shape, color, S.fade ?? 0)); m.frustumCulled = false; return m;
}

// Everything that grows on one head. scalp: { pos, nor, grow, index } in the head's own space. face: the head's points at the near level, same space.
export function makeLook(look, scalp, face, { near, seed }) {
  const S = { ...STYLES[look.style], ...look.cut }, out = [];
  if (S.shape) out.push(shapedHair(S, scalp, look.hair, 1));
  if (S.fuzz && near && !S.curl) out.push(makeHair({ layers: 5, side: S.fuzz[0] / 1000, top: S.fuzz[1] / 1000, dense: 1 }, scalp, look.hair, { seed, near }));
  if (S.curl) out.push(makeHair({ dense: 1, puff: 1, ...S.curl }, scalp, look.hair, { seed, near }));
  if (S.locks && (near || S.locks.bun)) out.push(makeHair({ layers: 0, side: 0.004, top: 0.006, dense: 1, ...S.locks }, scalp, look.hair, { seed, near }));
  if (look.band && face) { // a headband, laid round the head just above the forehead
    const n = 40, R = new Float32Array(n), at = (y, z) => y - (0.047 + z * 0.42), P = [], N = [], I = []; for (const p of [face.points, scalp.pos]) for (let i = 0; i < p.length; i += 3) if (abs(at(p[i + 1], p[i + 2])) < 0.012) { const a = Math.round(((Math.atan2(p[i], p[i + 2]) / PI + 1) / 2) * n) % n; R[a] = max(R[a], hypot(p[i], p[i + 2])); }
    for (let i = 0; i <= n; i++) { const q = R.slice(), a = (i / n * 2 - 1) * PI, r = max(q[i % n], (q[(i + 1) % n] + q[(i + n - 1) % n]) / 2) + 0.004, s = Math.sin(a), c = Math.cos(a); for (const [h, o] of [[-0.012, -0.003], [-0.009, 0.001], [0.009, 0.001], [0.012, -0.003]]) { P.push(s * (r + o), 0.047 + c * r * 0.42 + h, c * (r + o)); N.push(s, 0, c); } if (i) for (let j = 0; j < 3; j++) { const v = i * 4 + j; I.push(v - 4, v, v - 3, v, v + 1, v - 3); } }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); g.setIndex(I); out.push(new T.Mesh(g, new T.MeshStandardMaterial({ color: look.band, roughness: 0.95, side: T.DoubleSide })));
  }
  const b = look.beard, len = b?.[3] ?? 0;
  if (near && face && len > 0) { // beards long enough to stand off the skin
    const B = HAIR.beard, n = B.points, pos = new Float32Array(n * 3), grow = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const u = B.share[i * 2] / 255, v = B.share[i * 2 + 1] / 255, w = 1 - u - v, q = [B.on[i * 3] * 3, B.on[i * 3 + 1] * 3, B.on[i * 3 + 2] * 3];
      for (let j = 0; j < 3; j++) pos[i * 3 + j] = B.pos[i * 3 + j] / 18000 + face.moved[q[0] + j] * u + face.moved[q[1] + j] * v + face.moved[q[2] + j] * w - face.at[j];
      grow[i] = min(1, max(B.grow[i * 3] * b[0], B.grow[i * 3 + 1] * b[1], B.grow[i * 3 + 2] * b[2]) / 255 * 1.2);
    }
    out.push(makeHair({ layers: 6, side: len / 1000, top: len / 1000, dense: 1, down: 1, fine: 1.5 }, { pos, nor: face.normals(pos, B.index), grow, index: B.index }, look.beardHair ?? look.hair, { seed, near }));
  }
  return out.filter(Boolean);
}
