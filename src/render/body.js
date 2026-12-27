// Puts a player together: a human body (MakeHuman, CC0) with a made-up face, kit, boots and hair.
// The shapes come from assets/players.bin, made by the scripts in tools/art.
//
// makePlayerMesh returns { group, root, bones, mesh, scale, dims, setKit(kit), closeUp(on), dispose() }.
// anim.js turns the bones; at zero turn a player stands straight with arms hanging.
import * as T from '../../vendor/three.js';
import { loadLogo, logoNow } from '../data/logos.js';
import { paintAtlas, loadPaint, relief, shade } from './atlas.js';
import { makeHair } from './hair.js';
import { makeLook, shapeFace, shapeScalp, STYLES } from './looks.js';

const asset = (f) => new URL('../../assets/' + f, import.meta.url);
const TYPES = { int16: Int16Array, uint16: Uint16Array, uint8: Uint8Array, int8: Int8Array };

async function load() {
  const r = await fetch(asset('players.bin')); if (!r.ok) throw new Error('players.bin: ' + r.status);
  const buf = await r.arrayBuffer(), n = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), at = 4 + n;
  const open = (o) => { for (const k in o) if (Array.isArray(o[k]) && TYPES[o[k][0]]) o[k] = new TYPES[o[k][0]](buf, at + o[k][1], o[k][2]); return o; };
  h.levels.forEach(open); open(h.scalp); open(h.own); return h;
}
const [D] = await Promise.all([load(), loadPaint()]);
export const BONES = D.bones;
const TURN_IN = 0.35, DOWN = new T.Vector3(0, -1, 0), ONE = new T.Vector3(1, 1, 1);

// MakeHuman starts the upper arm well out in the shoulder muscle. The real joint is further in and up, in line with the arm: 3.5 cm on an adult.
for (const who of ['adult', 'child']) for (const s of ['L', 'R']) {
  const arm = D[who]['arm' + s], fore = D[who]['fore' + s];
  for (const i of [1, 2, 3]) arm[i] -= (fore[i] - arm[i]) * 0.135;
}

// The skeleton at rest, for the adult and for the ten-year-old.
function rig(who) {
  const at = {}, turn = {}, inv = [], off = {};
  for (const n of D.bones) {
    const [par, x, y, z, dir] = D[who][n]; at[n] = new T.Vector3(x, y, z);
    turn[n] = !dir ? new T.Quaternion() : dir[0] === 'yaw' ? new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), dir[1]) : new T.Quaternion().setFromUnitVectors(DOWN, new T.Vector3(...dir));
    if (/^(fore|hand)/.test(n)) turn[n].multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), (n.endsWith('L') ? 1 : -1) * TURN_IN)); // palms face the thighs
    off[n] = par ? at[n].clone().sub(at[par]).applyQuaternion(turn[par].clone().invert()) : at[n].clone();
    inv.push(new T.Matrix4().compose(at[n], turn[n], ONE).invert());
  }
  const d = (a, b) => at[a].distanceTo(at[b]);
  return { at, off, inv, dims: { thigh: d('legL', 'shinL'), shin: d('shinL', 'footL'), ankle: at.footL.y + D.lift, drop: at.hips.y - at.legL.y, hips: at.hips.y + D.lift } };
}
const RIGS = { adult: rig('adult'), child: rig('child') };
const HEAD_SIZE = { adult: 1, child: 0.96 };

const hash = (s, k) => { let h = 2166136261 ^ k; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; };
const lum = (h) => { const n = parseInt(h.slice(1), 16); return ((n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) / 255; };

// Arms need more than one bone for each half. The upper arm turns about its own length little by little from the shoulder down, and the
// forearm from the elbow to the hand; with the whole turn in one joint, sleeve and skin are wrung there. And a bent elbow has a point at
// the back and a crease in front, where skin shared by two bones would go round like a hose. So the skin also hangs on helpers, which
// follow the real bones: nobody else needs to know about them.
const HELPERS = ['L', 'R'].flatMap((s) => [
  { at: 'arm' + s, turn: 'arm' + s, k: -1 }, { at: 'arm' + s, turn: 'arm' + s, k: -0.5 }, // the upper arm without its turn, and with half of it
  { at: 'fore' + s, turn: 'hand' + s, k: 1 }, // the forearm, turned as far as the hand
  { at: 'fore' + s, elbow: true }]); // half way through the bend, and pushed out a little
const step01 = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); }, _t = new T.Matrix4(), _h = new T.Quaternion(), _d = new T.Vector3();
function helpers(bones) {
  const list = HELPERS.map(() => new T.Bone());
  const follow = () => HELPERS.forEach(({ at, turn, k, elbow }, i) => {
    const b = bones[at], to = list[i].matrixWorld;
    if (elbow) {
      _d.set(0, -1, 0).applyQuaternion(b.quaternion); const bend = Math.sqrt(Math.max(0, (1 + _d.y) / 2)); _d.y = 0; _d.normalize().multiplyScalar(-0.016 * step01(0.1, 0.75, bend)); // away from where the forearm goes
      _t.compose(_d.add(b.position), _h.identity().slerp(b.quaternion, 0.5), ONE); to.multiplyMatrices(b.parent.matrixWorld, _t);
    } else {
      const { y, w } = bones[turn].quaternion, sure = step01(0.04, 0.2, y * y + w * w); let a = 2 * Math.atan2(y, w); a -= 2 * Math.PI * Math.round(a / (2 * Math.PI)); // straight overhead there is no telling turn from swing
      to.multiplyMatrices(b.matrixWorld, _t.makeRotationY(a * k * sure));
    }
  });
  return { list, follow };
}
// Shares the weight of the arm bones out over the helpers. pos: the adult at rest, point: which place in it each vertex is.
function shareArms(si, sw, pos, point) {
  const { at } = RIGS.adult, d = new T.Vector3(), id = (n) => D.bones.indexOf(n), line = (a, b) => { const u = at[b].clone().sub(at[a]); return { from: at[a], u: u.divideScalar(u.lengthSq()) }; };
  const arms = ['L', 'R'].map((s, k) => ({ arm: id('arm' + s), fore: id('fore' + s), first: D.bones.length + k * 4, upper: line('arm' + s, 'fore' + s), lower: line('fore' + s, 'hand' + s) }));
  for (let i = 0; i < point.length; i++) {
    const w = new Map(), add = (j, v) => { if (v > 0) w.set(j, (w.get(j) ?? 0) + v); }, along = (l) => d.fromArray(pos, point[i] * 3).divideScalar(18000).sub(l.from).dot(l.u);
    for (let k = 0; k < 4; k++) add(si[i * 4 + k], sw[i * 4 + k]);
    for (const A of arms) {
      const up = w.get(A.arm) ?? 0, low = w.get(A.fore) ?? 0, sum = up + low; if (!sum) continue; w.delete(A.arm); w.delete(A.fore);
      const e = step01(0.12, 0.88, low / sum), mid = 1 - Math.abs(2 * e - 1), a = sum * Math.max(0, 1 - 2 * e), f = sum * Math.max(0, 2 * e - 1), t = 2 * Math.min(1, Math.max(0, (along(A.upper) - 0.05) / 0.8)), h = step01(0.25, 1, along(A.lower));
      add(A.first, a * (1 - t)); add(A.first + 1, a * (1 - Math.abs(1 - t))); add(A.arm, a * (t - 1)); add(A.first + 3, sum * mid); add(A.fore, f * (1 - h)); add(A.first + 2, f * h);
    }
    const top = [...w].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = top.reduce((a, [, v]) => a + v, 0) || 1; let left = 255;
    for (let k = 3; k >= 0; k--) { const [j, v] = top[k] ?? [0, 0], q = k ? Math.round((v / sum) * 255) : left; si[i * 4 + k] = j; sw[i * 4 + k] = q; left -= q; }
  }
}

// Fills in what a look leaves out. Players without measurements (see data/faces) get a made-up look that stays the same.
const PLAIN = { long: 'wavy', bun: 'tied', curly: 'curls' }, OWN = [];
function finishLook(look, id) {
  if (look.young) return look;
  const style = PLAIN[look.style] ?? (look.style === 'fade' && !look.arch && lum(look.skin) > 0.5 ? 'quiff' : look.style), S = STYLES[style] ?? {}, b = look.beard ?? 0, v = (k) => hash(id, k), cut = { ...S, ...look.cut };
  const beard = Array.isArray(b) ? b : b > 0.05 ? [b * (0.6 + 0.4 * v(31)), b, b * (0.45 + 0.5 * v(32)), b > 0.6 ? 3 : 0] : [0, 0, 0, 0];
  const scalp = style === 'bald' ? [0.05, 0.5, 0.1] : cut.fuzz ? [Math.min(0.8, 0.14 + 0.2 * cut.fuzz[0]), cut.fade ? cut.fade - 0.05 : 0.4, 0.95] : [0.85, 0.3, 0.92];
  return { ...look, style, beard, scalp };
}

// A made-up face for each player: the same every time.
function faceMix(info) {
  const w = {}, id = info.id ?? info.name, h = (k) => hash(id, k), L = lum(info.look.skin), add = (n, v) => { w[n] = (w[n] ?? 0) + v; };
  if (info.look.young || Array.isArray(info.look.face)) return w;
  const dark = Math.min(1, Math.max(0, (0.55 - L) / 0.25));
  add('african', dark * (0.55 + 0.3 * h(1))); add('caucasian', (1 - dark) * (0.35 + 0.5 * h(2))); if (L > 0.5 && h(3) > 0.75) add('asian', 0.35);
  [['noseWide', 'noseNarrow'], ['noseLong', 'noseSmall'], ['jawWide', 'jawNarrow'], ['round', 'lean'], ['lipsFull', 'lipsThin'], ['eyesBig', 'eyesNarrow']].forEach(([a, b], i) => { const v = h(10 + i) * 2 - 1; add(v > 0 ? a : b, Math.abs(v) * 0.75); });
  for (const [n, k] of [['chinLong', 0.7], ['longFace', 0.7], ['eyesWide', 0.6], ['browLow', 0.8], ['mouthWide', 0.7], ['ears', 0.7], ['older', 0.6]]) add(n, h(n.length * 7 + n.charCodeAt(0)) * k);
  add('lean', 0.3); if (info.look.smile) add('smile', 0.7);
  return w;
}

function shape(L, look, mix, level) {
  const src = look.young ? L.child : L.pos, p = new Float32Array(src.length), ids = L.faceIds, n = ids ? ids.length : L.points;
  for (let i = 0; i < p.length; i++) p[i] = src[i] / 18000;
  D.faces.forEach((f, k) => { const w = (mix[f] ?? 0) / 6000; if (!w) return; const o = k * n * 3; for (let i = 0; i < n; i++) { const a = (ids ? ids[i] : i) * 3, b = o + i * 3; p[a] += L.face[b] * w; p[a + 1] += L.face[b + 1] * w; p[a + 2] += L.face[b + 2] * w; } });
  if (Array.isArray(look.face)) { if (level < 0) shapeScalp(look.face, p); else shapeFace(level, look.face, p); }
  return p;
}
function smoothNormals(p, idx, of = null) {
  const n = new Float32Array(p.length);
  for (let t = 0; t < idx.length; t += 3) {
    const a = (of ? of[idx[t]] : idx[t]) * 3, b = (of ? of[idx[t + 1]] : idx[t + 1]) * 3, c = (of ? of[idx[t + 2]] : idx[t + 2]) * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    for (const k of [a, b, c]) { n[k] += x; n[k + 1] += y; n[k + 2] += z; }
  }
  for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; }
  return n;
}

const shared = new Map(); // parts of the geometry that do not change from player to player
function geometry(level, look, mix) {
  const L = D.levels[level], pt = shape(L, look, mix, level), nr = smoothNormals(pt, L.index, L.point), V = L.point.length, P = new Float32Array(V * 3), N = new Float32Array(V * 3);
  for (let i = 0; i < V; i++) { const a = L.point[i] * 3; for (let k = 0; k < 3; k++) { P[i * 3 + k] = pt[a + k]; N[i * 3 + k] = nr[a + k]; } }
  if (!shared.has(level)) {
    const uv = new Float32Array(V * 2), si = new Uint8Array(V * 4), sw = new Uint8Array(V * 4);
    for (let i = 0; i < V; i++) { uv[i * 2] = L.uv[i * 2] / 65535; uv[i * 2 + 1] = 1 - L.uv[i * 2 + 1] / 65535; const a = L.point[i] * 4; for (let k = 0; k < 4; k++) { si[i * 4 + k] = L.joints[a + k]; sw[i * 4 + k] = L.weights[a + k]; } }
    shareArms(si, sw, L.pos, L.point);
    shared.set(level, { uv: new T.BufferAttribute(uv, 2), skinIndex: new T.BufferAttribute(si, 4), skinWeight: new T.BufferAttribute(sw, 4, true), index: new T.BufferAttribute(L.index.slice(), 1) });
  }
  const g = new T.BufferGeometry(), s = shared.get(level); g.setAttribute('position', new T.BufferAttribute(P, 3)); g.setAttribute('normal', new T.BufferAttribute(N, 3));
  for (const k of ['uv', 'skinIndex', 'skinWeight']) g.setAttribute(k, s[k]); g.setIndex(s.index);
  return look.style === 'bald' ? roundSkull(roundSkull(g, L.point)) : g;
}

// The skull is made of large flat pieces, which hair hides. On a bald head they are split and rounded.
function roundSkull(g, point = g.point) {
  const names = ['position', 'normal', 'uv', 'skinIndex', 'skinWeight'], A = names.map((k) => Array.from(g.attributes[k].array)), size = names.map((k) => g.attributes[k].itemSize), old = g.index.array, idx = [], P = A[0], N = A[1], made = new Map(), pt = Array.from(point), points = new Map();
  let top = -9, next = 0; for (let i = 1; i < P.length; i += 3) top = Math.max(top, P[i]); for (const q of pt) next = Math.max(next, q + 1);
  const middle = (a, b) => { // the point half way along an edge, moved out to where a round surface would be; null for short edges and below the skull
    const key = a < b ? a * 1e6 + b : b * 1e6 + a; if (made.has(key)) return made.get(key);
    const i = a * 3, j = b * 3, d = [0, 1, 2].map((k) => P[j + k] - P[i + k]); let id = null;
    if (Math.min(P[i + 1], P[j + 1]) > top - 0.15 && Math.hypot(...d) > 0.007) {
      const wa = d[0] * N[i] + d[1] * N[i + 1] + d[2] * N[i + 2], wb = -(d[0] * N[j] + d[1] * N[j + 1] + d[2] * N[j + 2]), n = [0, 1, 2].map((k) => N[i + k] + N[j + k]), l = Math.hypot(...n) || 1;
      id = P.length / 3; for (let k = 0; k < 3; k++) { P.push((P[i + k] + P[j + k]) / 2 - (wa * N[i + k] + wb * N[j + k]) / 8); N.push(n[k] / l); }
      for (let k = 0; k < 2; k++) A[2].push((A[2][a * 2 + k] + A[2][b * 2 + k]) / 2); for (const m of [3, 4]) for (let k = 0; k < 4; k++) A[m].push(A[m][a * 4 + k]);
      const q = Math.min(pt[a], pt[b]) * 1e6 + Math.max(pt[a], pt[b]); if (!points.has(q)) points.set(q, next++); pt.push(points.get(q));
    }
    made.set(key, id); return id;
  };
  for (let t = 0; t < old.length; t += 3) {
    let v = [old[t], old[t + 1], old[t + 2]], m = [middle(v[0], v[1]), middle(v[1], v[2]), middle(v[2], v[0])]; const cut = m.filter((q) => q !== null).length;
    if (!cut) { idx.push(...v); continue; }
    if (cut === 3) { idx.push(v[0], m[0], m[2], m[0], v[1], m[1], m[2], m[1], v[2], m[0], m[1], m[2]); continue; }
    while (m[0] === null || (cut === 2 && m[2] !== null)) { v = [v[1], v[2], v[0]]; m = [m[1], m[2], m[0]]; }
    if (cut === 1) idx.push(v[0], m[0], v[2], m[0], v[1], v[2]); else idx.push(m[0], v[1], m[1], v[0], m[0], m[1], v[0], m[1], v[2]);
  }
  const r = new T.BufferGeometry(); names.forEach((k, i) => r.setAttribute(k, new T.BufferAttribute(new g.attributes[k].array.constructor(A[i]), size[i], g.attributes[k].normalized))); r.setIndex(idx); r.point = pt; return r;
}

// info: a player from data/teams.js. detail: texture size; 1024 and up also uses the close-up model.
export function makePlayerMesh(info, kit, { keeper = false, detail = 512, shadow = true } = {}) {
  const look = { ...finishLook(info.look, info.id ?? info.name), keeper }, who = look.young ? 'child' : 'adult', R = RIGS[who], mix = faceMix(info), geo = [], hair = [];
  const bones = {}, list = [];
  for (const n of D.bones) { const b = new T.Bone(), par = D[who][n][0]; b.name = n; b.position.copy(R.off[n]); bones[n] = b; list.push(b); if (par) bones[par].add(b); }
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = detail;
  const map = new T.CanvasTexture(canvas); map.colorSpace = T.SRGBColorSpace; map.anisotropy = 4;
  const mat = new T.MeshStandardMaterial({ map, normalMap: relief, aoMap: shade, roughnessMap: shade, roughness: 1, metalness: 0, side: T.DoubleSide, envMapIntensity: 0.9 });
  mat.normalScale.set(1, 1);
  mat.onBeforeCompile = (s) => { // skin lets a little light through: warm the edge of the shadow
    s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
      { bool skin = (vMapUv.x < 0.5 && vMapUv.y > 0.5) || (vMapUv.x > 0.5 && vMapUv.y < 0.5 && vMapUv.y > 0.28);
        #if NUM_DIR_LIGHTS > 0
        if (skin) { float d = dot(normal, directionalLights[0].direction); reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color * vec3(0.10, 0.028, 0.014) * exp(-d * d * 7.0); }
        #endif
      }`);
  };
  mat.customProgramCacheKey = () => 'player';
  const mesh = new T.SkinnedMesh(undefined, mat); mesh.add(bones.hips); const group = new T.Group(), root = new T.Group(); root.add(mesh); group.add(root);

  let worn, gone = false;
  const level = (i) => {
    mesh.geometry = geo[i] ??= geometry(i, look, mix);
    if (hair[i] === undefined) {
      const S = look.young ? D.own : D.scalp, p = shape(S, look, mix, -1), nor = smoothNormals(p, S.index), o = R.at.head; for (let k = 0; k < p.length; k += 3) { p[k] -= o.x; p[k + 1] -= o.y; p[k + 2] -= o.z; }
      const scalp = { pos: p, nor, grow: Array.from(S.grow, (v) => v / 255), index: S.index }, seed = 1 + hash(info.id ?? info.name, 5) * 1e6, near = i === 0; let list;
      if (look.young || OWN.includes(look.style)) list = [makeHair(look.style, scalp, look.hair, { seed, near, scale: HEAD_SIZE[who] })];
      else { const L = D.levels[0], at = look.band || (near && look.beard[3] >= 3.5) ? shape(L, look, mix, 0) : null, points = at && Array.from(at, (v, k) => v - o.getComponent(k % 3)); if (at) for (let k = 0; k < at.length; k++) at[k] -= L.pos[k] / 18000; list = makeLook(look, scalp, at && { moved: at, points, at: o.toArray(), normals: smoothNormals }, { near, seed }); }
      hair[i] = new T.Group(); for (const h of list) if (h) { h.castShadow = shadow; h.receiveShadow = shadow && near; hair[i].add(h); } bones.head.add(hair[i]);
    }
    hair.forEach((h, k) => { if (h) h.visible = k === i; });
  };
  const home = detail >= 1024 ? 0 : 1; level(home);
  const extra = helpers(bones), skeleton = new T.Skeleton([...list, ...extra.list], [...R.inv, ...HELPERS.map((h) => R.inv[D.bones.indexOf(h.at)])]);
  skeleton.update = function () { extra.follow(); T.Skeleton.prototype.update.call(this); };
  mesh.bind(skeleton, new T.Matrix4());
  mesh.castShadow = shadow; mesh.receiveShadow = shadow; mesh.frustumCulled = false;
  const k = info.height / (look.young ? 160 : 180); root.scale.setScalar(k);
  const setKit = (kk) => {
    worn = kk; paintAtlas(canvas, info, kk, look); map.needsUpdate = true;
    if (kk.club && !logoNow(kk.club)) loadLogo(kk.club).then((l) => { if (l && worn === kk && !gone) { paintAtlas(canvas, info, kk, look); map.needsUpdate = true; } }); // the logo arrived late
  };
  const sharp = (px) => { if (canvas.width === px) return; canvas.width = canvas.height = px; map.dispose(); setKit(worn); }; // a finer picture of the face for close-ups
  setKit(kit);
  return { group, root, mesh, bones, scale: info.height / 180, size: k, dims: R.dims, setKit, closeUp(on, fine = true) { level(on ? 0 : home); if (home && fine) sharp(on ? 1024 : detail); },
    dispose() { gone = true; map.dispose(); mat.dispose(); mesh.skeleton.dispose(); geo.forEach((g) => g?.dispose()); hair.forEach((g) => g?.children.forEach((h) => { h.geometry.dispose(); h.material.dispose(); })); group.removeFromParent(); } };
}
