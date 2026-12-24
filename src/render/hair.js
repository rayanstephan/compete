// Grows hair on a scalp: thin layers for cropped hair and fuzz, and curled or combed locks on top.
// Everything for one head is one mesh with one material.
import * as T from '../../vendor/three.js';

const { sin, cos, max, min, abs, PI, hypot } = Math;
const clamp = (v, a, b) => min(b, max(a, v)), ss = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const random = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

// layers: how many thin sheets. top, side: their thickness in metres. locks: how many on the near model.
const STYLES = {
  buzz: { layers: 4, top: 0.004, side: 0.003, dense: 1 },
  fade: { layers: 6, top: 0.012, side: 0.0025, dense: 1 },
  short: { layers: 6, top: 0.02, side: 0.008, dense: 1, locks: 1150, len: [0.052, 0.024], comb: 1, wide: 0.0062 },
  curly: { layers: 7, top: 0.026, side: 0.018, dense: 0.7, locks: 850, len: [0.046, 0.036], curl: 0.0068, turns: 1.5, wide: 0.0075 },
  curlytop: { layers: 8, top: 0.026, side: 0.005, dense: 1, waves: 260, locks: 4600, len: 0.09, lift: 0.05, wide: 0.0044, warm: 1 },
  afro: { layers: 15, top: 0.05, side: 0.042, dense: 0.8, puff: 1 },
  braids: { layers: 6, top: 0.011, side: 0.009, dense: 1, rows: 1 },
  long: { layers: 3, top: 0.01, side: 0.008, dense: 1, locks: 560, len: [0.2, 0.15], comb: 2, wide: 0.012 },
  bun: { layers: 5, top: 0.01, side: 0.007, dense: 1, locks: 160, len: [0.05, 0.04], comb: 3, wide: 0.012, bun: 1 },
};

let NOISE;
function noise() { // red: single hairs seen end on; green: strands seen from the side
  if (NOISE) return NOISE;
  const n = 256, d = new Uint8Array(n * n * 4), r = random(7), cells = 40, pts = Array.from({ length: cells * cells }, () => [r(), r(), 0.35 + r() * 0.65]), str = Array.from({ length: n }, () => r());
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const cx = (x / n) * cells, cy = (y / n) * cells, ix = cx | 0, iy = cy | 0; let b = 0;
    for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const u = (ix + i + cells) % cells, v = (iy + j + cells) % cells, p = pts[v * cells + u], q = hypot(ix + i + p[0] - cx, iy + j + p[1] - cy); b = max(b, p[2] * clamp(1.35 - q * 1.5, 0, 1)); }
    const s = (str[x] + str[(x + 1) % n] * 0.6 + str[(x >> 3) * 8] * 0.9) / 2.5, o = (y * n + x) * 4;
    d[o] = min(255, b * 255); d[o + 1] = s * 255; d[o + 2] = 0; d[o + 3] = 255;
  }
  NOISE = new T.DataTexture(d, n, n); NOISE.wrapS = NOISE.wrapT = T.RepeatWrapping; NOISE.generateMipmaps = true; NOISE.minFilter = T.LinearMipmapLinearFilter; NOISE.magFilter = T.LinearFilter; NOISE.anisotropy = 4; NOISE.needsUpdate = true;
  return NOISE;
}

function material(color, warm) { // warm: browner where the light catches it
  const m = new T.MeshStandardMaterial({ color, roughness: warm ? 0.95 : 0.8, side: T.DoubleSide, envMapIntensity: warm ? 0.1 : 0.3 });
  m.onBeforeCompile = (s) => {
    s.uniforms.fuzz = { value: noise() };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 strand; varying vec4 vS;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvS = strand;');
    // strand.x: height in the layers, or -1 - distance along a lock. y,z: where to read the hairs. w: shade.
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vS; uniform sampler2D fuzz;').replace('#include <color_fragment>', `
      float shade;
      if (vS.x >= 0.0) { float h = texture2D(fuzz, vS.yz).r; if (vS.x > 0.02 && h < vS.x * 0.92) discard; shade = 0.38 + 0.75 * vS.x; }
      else { float along = -1.0 - vS.x, e = 1.0 - abs(vS.z * 2.0 - 1.0), g = texture2D(fuzz, vec2(vS.z * 0.16 + vS.y, along * 0.35 + vS.y)).g;
        if (e * 1.5 + g * 0.9 - 0.45 < along * along * 0.95) discard; shade = (0.42 + 0.75 * min(1.0, along * 1.6)) * (0.55 + 0.85 * g); }
      ${warm ? 'if (vS.x < 0.0) shade = pow(shade, 1.6) * 1.7; diffuseColor.rgb *= vec3(1.1, 0.94, 0.76);' : ''} diffuseColor.rgb *= shade * vS.w;`);
  };
  m.customProgramCacheKey = () => (warm ? 'hair-warm' : 'hair');
  return m;
}

// scalp: { pos, nor, grow, index } in the head's own space, y up, z forward. scale: head size against an adult.
export function makeHair(style, scalp, color, { seed = 1, near = true, scale = 1 } = {}) {
  const S = typeof style === 'string' ? STYLES[style] : style; if (!S) return null; // or a style of its own, as looks.js makes them
  const { pos, nor, grow, index } = scalp, n = grow.length, r = random(seed), P = [], N = [], U = [], I = [];
  let lo = 9, hi = -9, zc = 0; for (let i = 0; i < n; i++) { lo = min(lo, pos[i * 3 + 1]); hi = max(hi, pos[i * 3 + 1]); zc += pos[i * 3 + 2] / n; }
  const HA = 0.08 * scale, HB = 0.09 * scale, HC = 0.098 * scale; const cy = hi - 0.09 * scale, [u0, u1] = S.at ?? [0.6, 0.86], up = (y) => ss(u0, u1, (y - lo) / (hi - lo)); // 1 on top of the head, 0 at the sides
  const push = (x, y, z, a, b, c, s, u, v, w) => { P.push(x, y, z); N.push(a, b, c); U.push(s, u, v, w); return P.length / 3 - 1; };
  const flat = (x, y, z) => { const l = hypot(x, y, z) || 1, dx = x / l, dy = y / l, dz = z / l, py = dy * 0.86 - dz * 0.5, pz = dy * 0.5 + dz * 0.86, a = Math.acos(clamp(py, -1, 1)), q = hypot(dx, pz) || 1; return [(dx / q) * a, (pz / q) * a]; };

  const L = near || !S.layers ? S.layers : max(2, Math.ceil(S.layers * 0.55)), dens = 0.62 * (S.puff ? 0.55 : S.fine ?? 1);
  for (let k = 0; k < L; k++) {
    const h = L > 1 ? k / (L - 1) : 0, at = P.length / 3;
    for (let i = 0; i < n; i++) {
      const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], g = ss(0.12, 0.75, grow[i]), [u, v] = flat(x, y - cy, z - zc);
      let t = (S.side + (S.top - S.side) * up(y)) * scale * g; let a = nor[i * 3], b = nor[i * 3 + 1], c = nor[i * 3 + 2], w = 1;
      if (S.rows) { const q = 0.5 + 0.5 * cos(x * 260 / scale); t *= 0.35 + 0.65 * q; w = 0.5 + 0.5 * q; }
      if (S.puff) { const l = hypot(x, y - cy, z - zc) || 1; a = a * 0.4 + (x / l) * 0.6; b = b * 0.4 + ((y - cy) / l) * 0.6; c = c * 0.4 + ((z - zc) / l) * 0.6; }
      push(x + a * (t * h + 0.0006), y + b * (t * h + 0.0006) - (S.down ? t * h * 0.5 : 0), z + c * (t * h + 0.0006), nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2], g < 0.03 ? 5 : 0.03 + h * 0.97 + (1 - g) * 0.45, u * dens, v * dens, w);
    }
    for (const j of index) I.push(at + j);
  }

  if (S.waves) waves();
  else if (S.locks) {
    const F = index.length / 3, area = [], A = (i, k) => pos[i * 3 + k]; let sum = 0;
    for (let f = 0; f < F; f++) { const [a, b, c] = [index[f * 3], index[f * 3 + 1], index[f * 3 + 2]], e = [0, 1, 2].map((k) => A(b, k) - A(a, k)), g = [0, 1, 2].map((k) => A(c, k) - A(a, k)); sum += hypot(e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]); area.push(sum); }
    const count = Math.round(S.locks * (near ? 1 : 0.34)), seg = near ? (S.curl ? 12 : 7) : S.curl ? 6 : 4, wide = S.wide * scale * (near ? 1 : 1.55);
    for (let q = 0; q < count; q++) {
      const pick = ((q + r()) / count) * sum; let f = area.findIndex((v) => v >= pick); if (f < 0) f = F - 1;
      let a = r(), b = r(); if (a + b > 1) { a = 1 - a; b = 1 - b; } const c = 1 - a - b, id = [index[f * 3], index[f * 3 + 1], index[f * 3 + 2]], mix = (arr, k) => arr[id[0] * 3 + k] * c + arr[id[1] * 3 + k] * a + arr[id[2] * 3 + k] * b;
      const g = grow[id[0]] * c + grow[id[1]] * a + grow[id[2]] * b; if (g < 0.35) continue;
      const o = [mix(pos, 0), mix(pos, 1), mix(pos, 2)], nn = [mix(nor, 0), mix(nor, 1), mix(nor, 2)], ln = hypot(...nn); nn[0] /= ln; nn[1] /= ln; nn[2] /= ln;
      const u = up(o[1]), len = (S.len[1] + (S.len[0] - S.len[1]) * u) * scale * (0.7 + 0.55 * r()) * (0.45 + 0.55 * ss(0.35, 0.85, g)); if (len < 0.006) continue;
      // Which way the lock falls along the head: forward and across on top, down at the sides.
      let d = S.comb === 3 ? [-o[0] * 2, 0.02, -0.12] : S.comb === 2 ? [o[0] * 6, -0.35, -0.55 + (o[2] - zc) * 1.5] : S.comb ? [0.25 * u + o[0] * 1.5, -1 + 0.9 * u, 0.75 * u - 0.45 * (1 - u)] : [(r() - 0.5) * 1.3 + o[0] * 4, -0.6 + 0.5 * u, (r() - 0.35) * 1.2 * u + (S.fringe ? 0.35 * u : 0)];
      const dn = d[0] * nn[0] + d[1] * nn[1] + d[2] * nn[2]; d = d.map((v, k) => v - nn[k] * dn + (r() - 0.5) * (S.curl ? 0.5 : 0.22)); const dl = hypot(...d) || 1; d = d.map((v) => v / dl);
      const sd = [nn[1] * d[2] - nn[2] * d[1], nn[2] * d[0] - nn[0] * d[2], nn[0] * d[1] - nn[1] * d[0]], ph = r() * 6.28, hand = r() < 0.5 ? -1 : 1, ru = r(), tone = (0.8 + 0.4 * r()) * (S.bright ?? 1), rise = S.curl ? 0.62 : S.comb === 1 ? (0.3 * u + 0.12) * (S.flat ?? 1) : 0.1, curl = (S.curl ?? 0) * scale * (0.75 + 0.5 * r()) * (0.5 + 0.5 * u), turns = (S.turns ?? 0) * (0.8 + 0.5 * r());
      const el = (v) => hypot(v[0] / HA, (v[1] > cy ? v[1] - cy : 0) / HB, (v[2] - zc) / HC), e0 = el(o); const p = [...o]; let pr = -1, pl = -1; const step = len / seg, dir = [0, 1, 2].map((k) => nn[k] * rise + d[k] * (1 - rise * 0.5));
      for (let j = 0; j <= seg; j++) {
        const t = j / seg, an = ph + hand * t * turns * 2 * PI, rad = curl * min(1, t * 2.5), ox = cos(an) * rad, oy = sin(an) * rad;
        const x = [0, 1, 2].map((k) => p[k] + sd[k] * ox + nn[k] * (oy + rad * 0.6));
        // stay outside the skull
        const cx = x[0], cyy = x[1] - cy, cz = x[2] - zc, wd = wide * (1 - 0.55 * t) * (S.curl ? 1 : 1 + 0.2 * sin(t * 9 + ph));
        const across = S.curl ? [0, 1, 2].map((k) => (dir[k] * 0.75 + sd[k] * 0.35 * cos(an) + nn[k] * 0.35 * sin(an))) : sd, al = hypot(...across) || 1;
        const l = hypot(cx, cyy, cz) || 1, nr = [0, 1, 2].map((k) => (S.curl ? (sd[k] * cos(an) + nn[k] * sin(an)) * 0.6 + nn[k] * 0.5 : nn[k] * 0.35) + [cx, cyy, cz][k] / l * 0.65), nl = hypot(...nr) || 1;
        const v = (s) => push(x[0] + (across[0] / al) * wd * s, x[1] + (across[1] / al) * wd * s, x[2] + (across[2] / al) * wd * s, nr[0] / nl, nr[1] / nl, nr[2] / nl, -1.0001 - t, ru, s + 0.5, tone);
        if (S.curl && j > 1 && o[2] - zc > 0.045 * scale && x[1] < o[1] - (0.006 + 0.012 * ru) * scale) break; // no lone hairs down the forehead
        const le = v(-0.5), ri = v(0.5); if (j) I.push(pl, pr, le, pr, ri, le); pl = le; pr = ri;
        // bend: gravity, and hug the head
        const heavy = S.comb === 2 ? 0.5 : S.curl ? 0.16 : 0.1; dir[1] -= heavy * (0.4 + t);
        const q2 = hypot(...dir); for (let k = 0; k < 3; k++) { dir[k] /= q2; p[k] += dir[k] * step; }
        // follow the round of the head, a set height above it
        const free = S.comb === 2 && p[1] < cy - 0.05 * scale; if (!free) { const lift = S.curl ? S.curl * 3.2 * (0.35 + 0.65 * u) * sin(min(1, t * 1.3) * 1.57) * (0.75 + 0.25 * tone) : S.comb === 1 ? (0.006 + 0.016 * u) * sin(min(1, t * 1.5 + 0.15) * 1.57) * (0.7 + 0.5 * ru) : 0.006 + 0.004 * ru, e = el(p), k = (e0 + lift / 0.09 / 1) / (e || 1); p[0] *= k; p[2] = zc + (p[2] - zc) * k; if (p[1] > cy) p[1] = cy + (p[1] - cy) * k; }
      }
    }
    if (S.bun) { // a knot of locks at the back of the crown
      for (let q = 0; q < (near ? 90 : 34); q++) { const a = r() * 6.28, b = Math.acos(2 * r() - 1), R0 = 0.027 * scale, c0 = [0, cy + 0.058 * scale, zc - 0.098 * scale], w = 0.009 * scale * (near ? 1 : 1.7); let pl = -1, pr = -1; const sg = 6, ru = r(), tone = (0.75 + 0.4 * r()) * (S.bright ?? 1);
        for (let j = 0; j <= sg; j++) { const t = a + (j / sg) * 2.2, v = [sin(b) * cos(t), cos(b), sin(b) * sin(t)], e = (s) => push(c0[0] + v[0] * R0, c0[1] + v[1] * R0 + w * s, c0[2] + v[2] * R0, ...v, -1.2 - 0.2 * (j / sg), ru, s + 0.5, tone), le = e(-0.5), ri = e(0.5); if (j) I.push(pl, pr, le, pr, ri, le); pl = le; pr = ri; } }
    }
  }
  // Loose waves: hairs gather into curls that share one swing, stand up off the head, and fall over to one side. Cropped sides.
  function waves() {
    const V = (i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], F = index.length / 3, area = []; let sum = 0;
    for (let f = 0; f < F; f++) { const [a, b, c] = [0, 1, 2].map((k) => V(index[f * 3 + k])), e = b.map((v, k) => v - a[k]), g = c.map((v, k) => v - a[k]); sum += hypot(e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]); area.push(sum); }
    const root = (at) => {
      let f = area.findIndex((v) => v >= at * sum); if (f < 0) f = F - 1; let a = r(), b = r(); if (a + b > 1) { a = 1 - a; b = 1 - b; }
      const w = [1 - a - b, a, b], id = [0, 1, 2].map((k) => index[f * 3 + k]), mix = (arr, k, m = 3) => w.reduce((q, v, j) => q + v * arr[id[j] * m + k], 0);
      return { o: [0, 1, 2].map((k) => mix(pos, k)), g: mix(grow, 0, 1) };
    };
    const M = [], out = (o) => { const d = [o[0] / HA, max(-0.2, (o[1] - cy) / HB), (o[2] - zc) / HC], l = hypot(...d) || 1; return d.map((v) => v / l); }, stand = (o) => { const n = out(o), s = 1 - ss(0.5, 0.95, up(o[1])); n[1] += 2.1 * s; if (o[2] - zc > 0) { const f = ss(0.03, 0.085, (o[2] - zc) / scale); n[2] *= 1 - 0.65 * f; n[1] += 0.5 * f; } const l = hypot(...n); return n.map((v) => v / l); };
    for (let k = 0; k < S.waves; k++) { const q = root((k + r()) / S.waves); if (up(q.o[1]) < 0.12 || q.g < 0.3) continue; const n = stand(q.o), front = ss(0.02, 0.085, (q.o[2] - zc) / scale);
      // On top it sweeps across to his left; at the edges it falls outwards.
      const wayL = ss(0.02, 0.07, q.o[0] / scale); let d = [0.75 - front * 0.15 - wayL * 0.7 + (r() - 0.5) * 1.5, 0, -0.25 + front * 0.6 + (r() - 0.5) * 1.3]; const dn = d[0] * n[0] + d[1] * n[1] + d[2] * n[2]; d = d.map((v, j) => v - n[j] * dn); const l = hypot(...d); d = d.map((v) => v / l);
      M.push({ o: q.o, n, d, front, s: [n[1] * d[2] - n[2] * d[1], n[2] * d[0] - n[0] * d[2], n[0] * d[1] - n[1] * d[0]], ph: r() * 6.28, amp: (0.0085 + 0.0075 * r()) * scale, turns: 1.05 + 0.8 * r(), hand: r() < 0.5 ? -1 : 1, tall: 0.85 + 0.3 * r(), tone: 0.78 + 0.5 * r(), len: 0.75 + 0.45 * r() }); }
    const count = Math.round(S.locks * (near ? 1 : 0.24)), seg = near ? 15 : 6, wide = S.wide * scale * (near ? 1 : 2.1);
    for (let q = 0; q < count; q++) {
      const { o, g } = root((q + r()) / count), u = up(o[1]); if (g < 0.3) continue;
      let m = M[0], best = 9; for (const c of M) { const e = hypot(c.o[0] - o[0], c.o[1] - o[1], c.o[2] - o[2]); if (e < best) { best = e; m = c; } }
      const full = ss(0.05, 0.6, u); if (full < 0.12 || best > 0.03 * scale) continue;
      const n = stand(o), len = S.len * scale * m.len * (0.35 + 0.65 * full) * (0.85 + 0.3 * r()), tall = S.lift * scale * m.tall * (0.25 + 0.75 * full), ru = r(), tone = m.tone * (0.88 + 0.24 * r()), ph = m.ph + (r() - 0.5) * 0.7, off = 0.75 + 0.35 * r(), fr = m.front * ss(0.01, 0.045, o[0] / scale + 0.012); let pl = -1, pr = -1;
      for (let j = 0; j <= seg; j++) {
        const t = j / seg, a = ph + m.hand * t * m.turns * 2 * PI, amp = m.amp * min(1, t * 2.2) * off, along = len * (t * 0.3 + t * t * 0.16), rise = tall * sin(min(1, t * 1.25) * 1.75) * (1 - 0.3 * t);
        const x = [0, 1, 2].map((k) => o[k] + (m.o[k] - o[k]) * 0.35 * t + n[k] * (rise + amp * sin(a)) + m.d[k] * (along + amp * 0.5 * cos(a)) + m.s[k] * amp * cos(a));
        if (m.front > 0.5) x[1] -= fr * t * t * 0.014 * scale; // the front comes down over his forehead on one side
        // never inside the head
        const e = hypot(x[0] / HA, max(0, x[1] - cy) / HB, (x[2] - zc) / HC), e0 = hypot(o[0] / HA, max(0, o[1] - cy) / HB, (o[2] - zc) / HC), want = e0 + 0.05 * min(1, t * 4); if (e < want) { const z = want / e; x[0] *= z; x[2] = zc + (x[2] - zc) * z; if (x[1] > cy) x[1] = cy + (x[1] - cy) * z; }
        const wall = HA * 1.17, over = abs(x[0]) - wall; if (over > 0) x[0] = Math.sign(x[0]) * (wall + over * 0.22); // the sides are cut in line with the head
        const wd = wide * (1 - 0.6 * t * t), c = [0, 1, 2].map((k) => m.s[k] * sin(a) * 0.8 - n[k] * cos(a) * 0.55 + m.d[k] * 0.2), cl = hypot(...c), N0 = [0, 1, 2].map((k) => n[k] * 0.8 + (n[k] * sin(a) + m.s[k] * cos(a)) * 0.6), nl = hypot(...N0);
        const v = (s) => push(x[0] + c[0] / cl * wd * s, x[1] + c[1] / cl * wd * s, x[2] + c[2] / cl * wd * s, N0[0] / nl, N0[1] / nl, N0[2] / nl, -1.0001 - t, ru, s + 0.5, tone), le = v(-0.5), ri = v(0.5); if (j) I.push(pl, pr, le, pr, ri, le); pl = le; pr = ri;
      }
    }
  }

  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); g.setAttribute('strand', new T.Float32BufferAttribute(U, 4)); g.setIndex(I);
  const mesh = new T.Mesh(g, material(color, S.warm)); mesh.frustumCulled = false;
  return mesh;
}
