// What a face does while its owner plays: breathes through the mouth, harder after a run, blinks, strains in a tackle or a
// shot and shouts after a goal. The shapes come from assets/moods.bin (tools/art/moods.py); body.js mixes them in by `mood`.
import * as T from '../../vendor/three.js';

const r = await fetch(new URL('../../assets/moods.bin', import.meta.url)); if (!r.ok) throw new Error('moods.bin: ' + r.status);
const buf = await r.arrayBuffer(), size = new DataView(buf).getUint32(0, true), H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, size)));
const open = (Type, [, at, n]) => new Type(buf, 4 + size + at, n);
export const MOODS = H.names; // breath, blink, strain, joy

// Attributes that say how far each corner of a body moves for each mood. point: which point of the body a corner belongs to.
export function moodAttributes(level, point) {
  const L = H.levels[level], ids = open(Uint16Array, L.ids), move = open(Int8Array, L.move), row = new Int32Array(L.points).fill(-1); ids.forEach((id, i) => { row[id] = i; });
  return MOODS.map((_, m) => { const a = new Int8Array(point.length * 4); for (let i = 0; i < point.length; i++) { const k = row[point[i]]; if (k >= 0) for (let j = 0; j < 3; j++) a[i * 4 + j] = move[(m * ids.length + k) * 3 + j]; } return ['mood' + m, new T.BufferAttribute(a, 4)]; });
}
// The upper teeth, seen when the mouth opens: a small arch behind the lip. pt: the points of this head. at: where the head turns.
const IVORY = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, envMapIntensity: 0.5, side: T.DoubleSide }), DARK = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide });
export function makeTeeth(level, pt, at) {
  const lip = H.levels[level].lip * 3, P = [], C = [], I = [], n = 24, wide = 0.0185; let k = 0;
  for (let i = 0; i <= n; i++) {
    const x = (i / n) * 2 - 1, gap = Math.abs(((x * 4.5 + 100.5) % 1) - 0.5) < 0.1 ? 0.72 : 1, light = (1 - 0.55 * x * x) * gap;
    for (const [y, l] of [[0.004, 0.35], [-0.001, 0.75], [-0.0062 + 0.002 * x * x, 1]]) { P.push(x * wide - at.x, pt[lip + 1] + y - at.y, pt[lip + 2] - 0.007 - 0.013 * x * x - at.z); C.push(0.5 * light * l, 0.45 * light * l, 0.37 * light * l); }
    if (i) for (const j of [0, 1]) { I.push(k + j - 3, k + j - 2, k + j, k + j, k + j - 2, k + j + 1); } k += 3;
  }
  for (let i = 0; i <= 8; i++) for (let j = 0; j <= 6; j++) { // the dark of the mouth behind them, with the tongue low down
    const x = i / 4 - 1, y = j / 6, red = max(0, 1 - Math.abs(y - 0.75) * 4) * (1 - x * x); P.push(x * 0.027 - at.x, pt[lip + 1] + 0.008 - y * 0.036 - at.y, pt[lip + 2] - 0.022 - 0.022 * x * x + 0.006 * red - at.z); C.push(0.012 + 0.075 * red, 0.004 + 0.018 * red, 0.004 + 0.016 * red);
    if (i && j) { const q = k + i * 7 + j; I.push(q, q - 1, q - 8, q, q - 8, q - 7); }
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('color', new T.Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeVertexNormals(); g.addGroup(0, n * 12, 0); g.addGroup(n * 12, Infinity, 1); const m = new T.Mesh(g, [IVORY, DARK]); m.userData.keep = true; return m; // keep: everybody shares the materials
}
export const MOOD_VERTEX = `transformed += (mood0.xyz * mood.x + mood1.xyz * mood.y + mood2.xyz * mood.z + mood3.xyz * mood.w) / ${H.scale}.0;`;
export const MOOD_HEAD = 'attribute vec4 mood0, mood1, mood2, mood3; uniform vec4 mood;';

const { exp, max, min, sin } = Math, clamp = (v, a, b) => min(b, max(a, v));
const JOY = /^(celebrate|roar|party)/, EFFORT = { shot: 0.75, tackle: 0.9, slide: 1, header: 0.9, dive: 1, block: 0.8, clear: 0.7, pass: 0.3, overhead: 1, down: 1, smash: 1, throw: 0.6 };

export class Face {
  constructor(mesh, seed = 0) { this.mood = mesh.mood; this.heat = mesh.heat; this.t = seed * 9; this.next = 1.2 + seed * 3; this.wind = 0; this.rand = (seed * 7919 + 13) % 233280; }
  random() { this.rand = (this.rand * 9301 + 49297) % 233280; return this.rand / 233280; }
  // s: as in Animator.update. party: a celebration or a groan that is being played, by name.
  update(dt, s) {
    if (!this.mood) return; const m = this.mood, a = s.act, name = a?.clip ?? a?.type ?? '', fast = clamp((s.speed - 2.5) / 5, 0, 1);
    this.wind += (max(fast, 1 - (s.stamina ?? 1)) - this.wind) * (1 - exp(-dt * (fast > this.wind ? 0.35 : 0.06))); this.t += dt * (0.55 + this.wind * 1.1);
    const glad = a?.type === 'celebrate' || JOY.test(name), sorry = name === 'sad', work = sorry || glad ? 0 : EFFORT[a?.type] ?? 0;
    const breath = 0.16 + this.wind * 0.5 + (0.08 + this.wind * 0.3) * sin(this.t * 6.28), k = 1 - exp(-dt * 9), go = (key, v) => { m[key] += (v - m[key]) * k; };
    go('x', glad ? 0.15 : sorry ? 0.55 : work > 0.5 ? 0.3 : breath); go('z', sorry ? 0.7 : work || fast * 0.32 + 0.06); go('w', glad ? 0.8 + 0.2 * sin(this.t * 5) : 0);
    this.next -= dt; if (this.next < -0.17) this.next = 1.4 + 3.6 * this.random();
    m.y = this.next < 0 ? sin(clamp(-this.next / 0.17, 0, 1) * 3.1416) : 0;
    this.heat.value += (0.35 + 0.65 * this.wind - this.heat.value) * (1 - exp(-dt * 0.5)); // skin shines more after hard running
  }
}
