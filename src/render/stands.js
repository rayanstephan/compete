// The stands: two tiers of seats with stairs and doorways, boxes between them, roof, floodlights and the crowd.
// Nothing here is lit while the game runs. Every corner of every part carries its own light, worked out once when the
// stadium is built, which looks deeper than live lamps and costs an iPad nothing.
import * as T from '../../vendor/three.js';
import { FAN } from './crowd.js';

export const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
export const tex = (c, o = {}) => Object.assign(new T.CanvasTexture(c), { colorSpace: T.SRGBColorSpace, anisotropy: 8 }, o);
const mix = (a, b, t) => a + (b - a) * Math.min(1, Math.max(0, t)), WRAP = { wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping };

// Four-cornered pieces gathered into one mesh. Each corner: [x, y, z]. l: light at each corner, tint: colour of the piece.
export class Batch {
  constructor() { this.p = []; this.uv = []; this.c = []; this.ix = []; }
  quad(q, uv, l, tint = [1, 1, 1]) {
    const k = this.p.length / 3; for (let i = 0; i < 4; i++) { this.p.push(...q[i]); this.uv.push(...uv[i]); const v = Array.isArray(l) ? l[i] : l; this.c.push(tint[0] * v, tint[1] * v, tint[2] * v); }
    this.ix.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  // A box standing on the ground or in the air, darker on its sides. size: [across, up, deep], turn: about the upright axis.
  box([x, y, z], [w, h, d], l, tint, turn = 0) {
    const s = Math.sin(turn), c = Math.cos(turn), at = (a, b, e) => [x + (a * w * c + e * d * s) / 2, y + b * h, z + (-a * w * s + e * d * c) / 2], U = [[0, 0], [1, 0], [1, 1], [0, 1]];
    this.quad([at(-1, 0, 1), at(1, 0, 1), at(1, 1, 1), at(-1, 1, 1)], U, l, tint); this.quad([at(-1, 1, 1), at(1, 1, 1), at(1, 1, -1), at(-1, 1, -1)], U, l * 1.15, tint);
    for (const e of [-1, 1]) this.quad([at(e, 0, 1), at(e, 0, -1), at(e, 1, -1), at(e, 1, 1)], U, l * 0.6, tint); this.quad([at(-1, 0, -1), at(1, 0, -1), at(1, 1, -1), at(-1, 1, -1)], U, l * 0.5, tint);
  }
  mesh(o = {}) {
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2)); g.setAttribute('color', new T.Float32BufferAttribute(this.c, 3)); g.setIndex(this.ix);
    return new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide, color: '#c9cbd0', ...o }));
  }
}

// --- pictures, painted once for each match
// Eight seats, four metres. Top half: the seats from the front. Bottom half: the step they stand on.
function seatPicture(colour) {
  const [c, g] = canvas(512, 128), k = 64, base = new T.Color(colour); base.offsetHSL(0, -0.22, 0); base.multiplyScalar(0.6);
  g.fillStyle = '#17191d'; g.fillRect(0, 0, 512, 64);
  for (let i = 0; i < 8; i++) {
    const x = i * k + 5, t = base.clone().multiplyScalar(0.86 + Math.random() * 0.2), q = g.createLinearGradient(0, 2, 0, 62); q.addColorStop(0, `#${t.clone().multiplyScalar(1.35).getHexString()}`); q.addColorStop(0.2, `#${t.getHexString()}`); q.addColorStop(1, `#${t.clone().multiplyScalar(0.35).getHexString()}`);
    g.fillStyle = q; g.beginPath(); g.roundRect(x, 2, k - 10, 60, [10, 10, 3, 3]); g.fill(); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x + 20, 9, 14, 4);
  }
  const f = g.createLinearGradient(0, 64, 0, 128); f.addColorStop(0, '#26282b'); f.addColorStop(1, '#6a6c6d'); g.fillStyle = f; g.fillRect(0, 64, 512, 64);
  return tex(c, WRAP);
}
// The way in: a lit passage seen through a doorway.
function doorPicture() {
  const [c, g] = canvas(128, 128); g.fillStyle = '#2b2d30'; g.fillRect(0, 0, 128, 128);
  const face = (pts, a, b, x0, y0, x1, y1) => { const q = g.createLinearGradient(x0, y0, x1, y1); q.addColorStop(0, a); q.addColorStop(1, b); g.fillStyle = q; g.beginPath(); pts.forEach(([x, y]) => g.lineTo(x, y)); g.fill(); };
  face([[0, 0], [44, 34], [44, 92], [0, 128]], '#1c1d20', '#a39a86', 0, 0, 44, 0); face([[128, 0], [84, 34], [84, 92], [128, 128]], '#1c1d20', '#a39a86', 128, 0, 84, 0); face([[0, 128], [44, 92], [84, 92], [128, 128]], '#232426', '#77705f', 0, 128, 0, 92); face([[0, 0], [44, 34], [84, 34], [128, 0]], '#141517', '#8f8878', 0, 0, 0, 34);
  const end = g.createLinearGradient(0, 34, 0, 92); end.addColorStop(0, '#c9bd9f'); end.addColorStop(1, '#7d7462'); g.fillStyle = end; g.fillRect(44, 34, 40, 58); g.fillStyle = '#3a3733'; g.fillRect(47, 50, 13, 42); g.fillStyle = '#f3ead0'; g.beginPath(); g.moveTo(57, 12); g.lineTo(71, 12); g.lineTo(67, 31); g.lineTo(61, 31); g.fill();
  g.fillStyle = 'rgba(0,0,0,.28)'; for (const y of [30, 62, 94]) { g.fillRect(0, y, 30, 1.5); g.fillRect(98, y, 30, 1.5); } g.fillStyle = '#1d6b42'; g.fillRect(100, 40, 9, 9); // a sign on the side wall
  return tex(c);
}
// Private boxes behind glass: warm rooms, some busy, some dark. Eight in 26 metres.
function boxPicture() {
  const [c, g] = canvas(1024, 128); g.fillStyle = '#0d0f13'; g.fillRect(0, 0, 1024, 128);
  for (let i = 0; i < 8; i++) {
    const x = i * 128, w = [0.9, 0.35, 0.7, 1, 0.16, 0.8, 0.5, 0.65][i], q = g.createLinearGradient(0, 22, 0, 104); q.addColorStop(0, `rgba(255,222,170,${w})`); q.addColorStop(0.5, `rgba(196,150,96,${w * 0.8})`); q.addColorStop(1, `rgba(70,50,36,${w * 0.8})`); g.fillStyle = q; g.fillRect(x + 5, 22, 118, 82);
    g.fillStyle = `rgba(255,250,232,${w})`; for (let k = 0; k < 4; k++) g.fillRect(x + 16 + k * 28, 27, 9, 3); if (i % 3 === 0) { g.fillStyle = '#7fb4e8'; g.fillRect(x + 76, 44, 26, 15); }
    g.fillStyle = 'rgba(12,12,16,.88)'; for (let k = 0; k < (w > 0.6 ? 6 : 2); k++) { const px = x + 14 + Math.random() * 100, h = 40 + Math.random() * 12; g.beginPath(); g.arc(px, 104 - h, 5, 0, 7); g.fill(); g.beginPath(); g.roundRect(px - 8, 104 - h + 6, 16, h, 6); g.fill(); }
    g.fillStyle = 'rgba(190,215,240,.07)'; g.beginPath(); g.moveTo(x + 20, 104); g.lineTo(x + 60, 22); g.lineTo(x + 92, 22); g.lineTo(x + 52, 104); g.fill(); g.fillStyle = '#1b1e23'; g.fillRect(x + 62, 22, 3, 82); g.fillRect(x, 0, 5, 128);
  }
  g.fillStyle = '#2d3136'; g.fillRect(0, 0, 1024, 16); g.fillStyle = '#33373d'; g.fillRect(0, 108, 1024, 20); g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(0, 107, 1024, 2);
  return tex(c, WRAP);
}
// Behind the top row: a rail, the dim upper walkway with its food stalls, then steel cladding up to the roof. 16 metres.
function wallPicture() {
  const [c, g] = canvas(1024, 256); g.fillStyle = '#15181d'; g.fillRect(0, 0, 1024, 256);
  for (let x = 0; x < 1024; x += 8) { g.fillStyle = x % 16 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.3)'; g.fillRect(x, 0, 4, 128); }
  const q = g.createLinearGradient(0, 128, 0, 226); q.addColorStop(0, '#050608'); q.addColorStop(1, '#1d1b19'); g.fillStyle = q; g.fillRect(0, 128, 1024, 98);
  for (const [x, w, a, b] of [[70, 150, '#c89a5a', '#ffe7b8'], [560, 110, '#8fa4b4', '#e6f0f6']]) { const r = g.createRadialGradient(x + w / 2, 170, 0, x + w / 2, 170, w); r.addColorStop(0, a); r.addColorStop(1, 'rgba(0,0,0,0)'); g.globalAlpha = 0.5; g.fillStyle = r; g.fillRect(x - w, 128, w * 3, 98); g.globalAlpha = 1; g.fillStyle = a; g.fillRect(x, 156, w, 40); g.fillStyle = b; g.fillRect(x, 150, w, 7); g.fillStyle = 'rgba(0,0,0,.6)'; for (let k = 0; k < 5; k++) g.fillRect(x + 6 + Math.random() * (w - 20), 164, 11, 62); }
  g.fillStyle = 'rgba(214,222,226,.8)'; for (let x = 40; x < 1024; x += 128) g.fillRect(x, 134, 26, 3); g.fillStyle = '#090b0e'; for (let x = 0; x < 1024; x += 256) g.fillRect(x, 0, 14, 256);
  g.fillStyle = '#3b4046'; g.fillRect(0, 222, 1024, 34); g.fillStyle = '#767d85'; g.fillRect(0, 218, 1024, 5); return tex(c, WRAP);
}
// The roof from below: ribbed sheets on steel beams, 6.5 metres wide. The last part, by the pitch, lets light through.
function roofPicture() {
  const [c, g] = canvas(256, 512); g.fillStyle = '#8b9299'; g.fillRect(0, 0, 256, 512); g.fillStyle = '#c4d0d6'; g.fillRect(0, 0, 256, 150);
  for (let x = 0; x < 256; x += 8) { g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(x, 0, 3, 512); } for (let y = 14; y < 512; y += 50) { g.fillStyle = 'rgba(0,0,0,.42)'; g.fillRect(0, y + 7, 256, 8); g.fillStyle = '#7b838b'; g.fillRect(0, y, 256, 7); }
  g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(12, 0, 8, 512); g.fillStyle = '#9aa2aa'; g.fillRect(0, 0, 13, 512); return tex(c, WRAP);
}
function lampPicture() {
  const [c, g] = canvas(160, 64); g.fillStyle = '#1b1e24'; g.fillRect(0, 0, 160, 64);
  for (let i = 0; i < 5; i++) for (let j = 0; j < 2; j++) { const x = 16 + i * 32, y = 16 + j * 32, q = g.createRadialGradient(x, y, 2, x, y, 15); q.addColorStop(0, '#ffffff'); q.addColorStop(0.7, '#eef4ff'); q.addColorStop(1, '#5a6474'); g.fillStyle = q; g.fillRect(x - 14, y - 14, 28, 28); } return tex(c);
}

// Soft light round each floodlight: pictures that face the camera, one call for all of them.
function halos(spots) {
  const [c, x] = canvas(128, 128), q = x.createRadialGradient(64, 64, 0, 64, 64, 64); q.addColorStop(0, 'rgb(255,255,255)'); q.addColorStop(0.06, 'rgb(170,180,196)'); q.addColorStop(0.18, 'rgb(62,69,82)'); q.addColorStop(0.45, 'rgb(17,20,26)'); q.addColorStop(1, 'rgb(0,0,0)'); x.fillStyle = q; x.fillRect(0, 0, 128, 128);
  const quad = new T.PlaneGeometry(1, 1), g = new T.InstancedBufferGeometry(); g.index = quad.index; g.setAttribute('position', quad.attributes.position); g.setAttribute('uv', quad.attributes.uv); g.setAttribute('spot', new T.InstancedBufferAttribute(new Float32Array(spots.flat()), 3)); g.instanceCount = spots.length;
  const m = new T.Mesh(g, new T.ShaderMaterial({ uniforms: { map: { value: tex(c, { colorSpace: T.NoColorSpace }) } }, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    vertexShader: 'attribute vec3 spot; varying vec2 vU; void main() { vU = uv; vec4 p = viewMatrix * vec4(spot, 1.0); p.xy += position.xy * vec2(15.0, 12.0); p.z += 0.8; gl_Position = projectionMatrix * p; }',
    fragmentShader: 'uniform sampler2D map; varying vec2 vU; void main() { gl_FragColor = vec4(texture2D(map, vU).rgb * vec3(0.52, 0.55, 0.6), 1.0); }' })); m.frustumCulled = false; m.renderOrder = 5; return m;
}

// Everything both halves of the ground share, made once.
export function standArt(home, concrete) {
  return { concrete, seats: seatPicture(home.kits.home.shirt), door: doorPicture(), boxes: boxPicture(), wall: wallPicture(), roof: roofPicture(), lamps: lampPicture() };
}

// A line round the pitch with rounded corners, o metres back from the front row. It starts at the near left, goes up the
// left side, along the far side and down the right. closing = true: the same line turned round, for the stand behind the
// match camera, starting where the sides stop. ribbon(material's picture): the screen along the upper tier.
export function makeStand({ x0, H, closing, sideEnd, closeR, low, art, ribbon, tunnel }) {
  const group = new T.Group(), people = [];
  const R = closing ? closeR : 9, z0 = closing ? sideEnd + R : H / 2 + 3, near = closing ? -sideEnd : sideEnd, side = near + z0 - R, far = 2 * (x0 - R), arc = (Math.PI / 2) * R, LEN = 2 * side + 2 * arc + far, turn = closing ? -1 : 1;
  const along = (s) => { // point on the front line and the way out
    if (s < side) return [-x0, near - s, -1, 0]; s -= side;
    if (s < arc) { const a = s / R; return [-x0 + R - R * Math.cos(a), -z0 + R - R * Math.sin(a), -Math.cos(a), -Math.sin(a)]; } s -= arc;
    if (s < far) return [-x0 + R + s, -z0, 0, -1]; s -= far;
    if (s < arc) { const a = s / R; return [x0 - R + R * Math.sin(a), -z0 + R - R * Math.cos(a), Math.sin(a), -Math.cos(a)]; } s -= arc;
    return [x0, -z0 + R + s, 1, 0];
  };
  const at = (s) => along(s).map((v) => v * turn), pt = (s, o, y) => { const [x, z, nx, nz] = at(s); return [x + nx * o, y, z + nz * o]; };
  const bend = (s) => (s > side && s < side + arc) || (s > side + arc + far && s < LEN - side), wide = (s, o) => (bend(s) ? (R + o) / R : 1); // rows get longer round a corner
  const cuts = [0, side]; for (let i = 1; i <= 8; i++) cuts.push(side + (arc * i) / 8); cuts.push(side + arc + far); for (let i = 1; i <= 8; i++) cuts.push(side + arc + far + (arc * i) / 8); cuts.push(LEN);
  // Sweep an outline round the ground: [[o, y, picture height, light], ...]. metres: how long the picture is. holes: [from, to] left out.
  const sweep = (b, line, metres, tint, from = 0, holes = null) => { const marks = holes ? [...cuts, ...holes.flat()].filter((s) => s >= 0 && s <= LEN).sort((p, q) => p - q) : cuts; for (let j = 0; j < line.length - 1; j++) { const [p, q] = [line[j], line[j + 1]]; let u = from; for (let i = 0; i < marks.length - 1; i++) { const a = marks[i], e = marks[i + 1], v = u + ((e - a) * wide((a + e) / 2, p[0])) / metres; if (e - a > 1e-4 && !holes?.some((h) => h[0] <= a + 1e-4 && h[1] >= e - 1e-4)) b.quad([pt(a, p[0], p[1]), pt(e, p[0], p[1]), pt(e, q[0], q[1]), pt(a, q[0], q[1])], [[u, p[2]], [v, p[2]], [v, q[2]], [u, q[2]]], [p[3], p[3], q[3], q[3]], tint); u = v; } } };

  const T1 = low ? 11 : 15, T2 = low ? 10 : 17, end1 = T1 * 0.82, lift1 = 1.25 + T1 * 0.42, tiers = [{ o: 0, y: 1.25, n: T1, tread: 0.82, rise: 0.42 }, { o: end1 - 2.2, y: lift1 + 3.1, n: T2, tread: 0.84, rise: 0.6 }];
  const up = tiers[1], back = up.o + T2 * up.tread, top = up.y + T2 * up.rise, edge = Math.max(up.o - 1, 6), ry = top + 6.5;
  // The floodlights hang at the roof's edge and point at the grass: front rows bright, back rows in the roof's shade.
  const light = (i, r) => (i ? mix(0.62, 0.2, r / T2) : mix(0.95, 0.42, r / T1) * (r * 0.82 > up.o - 0.5 ? 0.6 : 1));

  // Stairs every 12 metres or so, and one or more round each corner. Doorways on the straights.
  const stairs = tiers.map((t, i) => { const out = []; for (const [a, L] of [[0, side], [side + arc, far], [LEN - side, side]]) { const n = Math.max(1, Math.round(L / 12.5)); for (let k = 0; k < n; k++) out.push(a + (L * (k + 0.5)) / n); } for (const a of [side, side + arc + far]) for (const k of i ? [2, 4, 6] : [4]) out.push(a + (arc * k) / 8); return out; });
  const doors = tiers.map((t, i) => stairs[i].filter((s, k) => !bend(s) && (k + i) % 2 === 0).map((s) => ({ s, row: i ? 3 : Math.round(T1 * 0.45), w: 2.3, h: 2.3 }))); if (tunnel) { doors[0] = doors[0].filter((d) => Math.abs(d.s - LEN / 2) > 8); doors[0].push({ s: LEN / 2, row: 0, w: 4.6, h: 2.7, ground: true }); }
  const inDoor = (i, s, r, pad) => doors[i].some((d) => Math.abs(s - d.s) < d.w / 2 + pad && r > d.row - (d.ground ? 1 : 2) && r < d.row + (d.h + (d.ground ? -1.25 : 0) + 0.5) / tiers[i].rise + 0.6);

  const seat = new Batch(), stone = new Batch(), door = new Batch(), rail = new Batch(), PALE = [0.62, 0.62, 0.6], GREY = [0.36, 0.38, 0.4], STEEL = [0.5, 0.54, 0.58];
  tiers.forEach((t, i) => { for (let r = 0; r < t.n; r++) { const o = t.o + r * t.tread, y = t.y + r * t.rise, l = light(i, r), slide = Math.random(); if (r) sweep(seat, [[o, y - t.rise, 0.5, l * 0.5], [o, y + 0.34, 0.995, l]], 4, undefined, slide, [...stairs[i].map((s) => [s - 0.6 / wide(s, o), s + 0.6 / wide(s, o)]), ...doors[i].filter((d) => inDoor(i, d.s, r, 0)).map((d) => [d.s - d.w / 2 - 0.3, d.s + d.w / 2 + 0.3])]); sweep(seat, [[o, y, 0.03, l], [o + t.tread, y, 0.47, l * 0.6]], 4, undefined, slide); } });
  tiers.forEach((t, i) => stairs[i].forEach((s) => { // two steps to each row, with a worn yellow edge
    const h = 0.55, step = (a, b, l, tint) => { const [x, z, nx, nz] = at(s), q = (e, [o, y]) => [x + nx * o - nz * e, y, z + nz * o + nx * e]; stone.quad([q(-h, a), q(h, a), q(h, b), q(-h, b)], [[0, a[0] / 3], [0.35, a[0] / 3], [0.35, b[0] / 3 + 0.05], [0, b[0] / 3 + 0.05]], l, tint); };
    for (let k = 0; k < t.n * 2 - 1; k++) { const r = k / 2; if (inDoor(i, s, r, 0)) continue; const o = t.o + r * t.tread - 0.02, y = t.y + r * t.rise + 0.03, l = light(i, r), d = t.tread / 2, u = t.rise / 2; if (k) step([o, y - u], [o, y], l * 0.5, PALE); step([o, y], [o + 0.06, y], l * 0.9, [0.62, 0.5, 0.16]); step([o + 0.06, y], [o + d, y], l * 0.95, PALE); }
    if (!low) for (let r = 1; r < t.n - 1; r += 2) if (!inDoor(i, s, r, 0) && !inDoor(i, s, r + 1, 0)) { const a = pt(s, t.o + r * t.tread, t.y + r * t.rise), b = pt(s, t.o + (r + 1.3) * t.tread, t.y + (r + 1.3) * t.rise); for (const p of [a, b]) rail.box(p, [0.05, 0.95, 0.05], light(i, r), STEEL); rail.quad([[a[0], a[1] + 0.9, a[2]], [b[0], b[1] + 0.9, b[2]], [b[0], b[1] + 0.97, b[2]], [a[0], a[1] + 0.97, a[2]]], [[0, 0], [1, 0], [1, 1], [0, 1]], light(i, r) * 1.2, STEEL); }
  }));
  tiers.forEach((t, i) => doors[i].forEach((d) => {
    const o = t.o + d.row * t.tread - (d.ground ? 0.14 : 0.05), y = d.ground ? 0 : t.y + (d.row - 1) * t.rise, H1 = y + d.h, H2 = H1 + 0.45, l = light(i, d.row), w = d.w / 2, v = w + 0.28, deep = o + ((H2 - (t.y + d.row * t.rise)) / t.rise) * t.tread + 0.9, q = (e, a, b) => pt(d.s + e, a, b), U = (a, b, c, e) => [[a, c], [b, c], [b, e], [a, e]];
    door.quad([q(-w, o + 0.02, y), q(w, o + 0.02, y), q(w, o + 0.02, H1), q(-w, o + 0.02, H1)], U(0, 1, 0, 1), d.ground ? 0.9 : mix(0.75, 0.6, i)); const C = [0.7, 0.7, 0.68];
    for (const e of [-1, 1]) { stone.quad([q(e * w, o, y), q(e * v, o, y), q(e * v, o, H2), q(e * w, o, H2)], U(0, 0.1, 0, 0.8), l, C); stone.quad([q(e * v, o, y), q(e * v, deep, y), q(e * v, deep, H2), q(e * v, o, H2)], U(0, 0.8, 0, 0.8), [l * 0.6, l * 0.3, l * 0.3, l * 0.6], C); }
    stone.quad([q(-w, o, H1), q(w, o, H1), q(w, o, H2), q(-w, o, H2)], U(0, 0.6, 0.3, 0.42), l, C); stone.quad([q(-v, o, H2), q(v, o, H2), q(v, deep, H2), q(-v, deep, H2)], U(0, 0.8, 0, 0.8), [l, l, l * 0.6, l * 0.6], C);
    for (const [a, b] of [[-v, v]]) for (const h of [0.45, 0.9]) rail.quad([q(a, o + 0.05, H2 + h), q(b, o + 0.05, H2 + h), q(b, o + 0.05, H2 + h + 0.05), q(a, o + 0.05, H2 + h + 0.05)], U(0, 1, 0, 1), l, STEEL);
  }));
  // Front wall, the rail on it, the wall and rail of the upper tier, and what lies under its overhang.
  sweep(stone, [[0, 0, 0, 0.35], [0, 0.25, 0.08, 0.7], [0, 1.25, 0.4, 0.95], [0.14, 1.27, 0.45, 1.05]], 3, GREY); sweep(stone, [[end1, up.y - 0.4, 0, 0.12], [up.o, up.y - 1.2, 0.8, 0.32], [up.o - 0.04, up.y - 1.2, 0.8, 0.5]], 3, PALE); sweep(stone, [[up.o, up.y - 0.1, 0, 0.75], [up.o, up.y + 0.5, 0.2, 0.7], [up.o + 0.14, up.y + 0.52, 0.25, 0.8]], 3, PALE);
  for (const [o, y, l, bars] of [[0.07, 1.27, 0.9, [0.42, 0.85]], [up.o + 0.07, up.y + 0.52, 0.7, [0.45]]]) { for (const b of bars) sweep(rail, [[o, y + b, 0, l * 0.8], [o, y + b + 0.05, 1, l * 1.2]], 3, STEEL); for (let s = 0.5; s < LEN; s += 2.2 / wide(s, o)) if (o > 1 || !inDoor(0, s, 0, 0)) rail.box(pt(s, o, y), [0.05, bars[bars.length - 1], 0.05], l, STEEL); }
  group.add(seat.mesh({ map: art.seats }), stone.mesh({ map: art.concrete }), door.mesh({ map: art.door }));
  const boxes = new Batch(); sweep(boxes, [[end1, lift1, 0, 1], [end1, up.y - 0.4, 1, 1]], 26); group.add(boxes.mesh({ map: art.boxes, color: '#b4b4b4' }));
  const wall = new Batch(); sweep(wall, [[back, top - 0.4, 0, 0.9], [back, top + 5.2, 1, 0.8]], 16); group.add(wall.mesh({ map: art.wall }));
  const strip = new Batch(); sweep(strip, [[up.o - 0.05, up.y - 1.2, 0, 1], [up.o - 0.05, up.y - 0.1, 1, 1]], 18); group.add(strip.mesh({ map: ribbon, color: '#bdbdbd' }));

  // Roof: ribbed sheets below, plain metal on top, a slim edge.
  const under = new Batch(); sweep(under, [[edge, ry + 0.5, 1, 0.5], [edge + 5, ry + 0.2, 0.71, 0.34], [edge + 7, ry, 0.6, 0.2], [back + 0.6, top + 5.2, 0, 0.1]], 6.5, [0.82, 0.92, 1]); group.add(under.mesh({ map: art.roof }));
  const over = new Batch(); sweep(over, [[edge, ry + 0.5, 0, 0.3], [edge, ry + 1, 0.1, 0.34], [edge + 5, ry + 0.75, 0.5, 0.2], [back + 1.4, top + 5.7, 1.4, 0.13], [back + 1.4, top + 4, 1.6, 0.06], [back + 2.2, 0, 2, 0.04]], 3, [0.8, 0.9, 1.05]); group.add(over.mesh({ map: art.concrete }));
  { const beam = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), new T.MeshBasicMaterial(), 700), bank = new T.InstancedMesh(new T.BoxGeometry(2.7, 1.05, 0.3), [0, 1, 2, 3, 4, 5].map((i) => new T.MeshBasicMaterial(i === 4 ? { map: art.lamps, color: new T.Color(3.4, 3.5, 3.7), fog: false } : { color: '#15181d' })), 90);
    const m = new T.Matrix4(), q = new T.Quaternion(), a = new T.Vector3(), b = new T.Vector3(), z = new T.Vector3(0, 0, 1), v = new T.Vector3(), e = new T.Euler(0, 0, 0, 'YXZ'), col = new T.Color(), spots = []; let n = 0, k = 0;
    const bar = (s, o1, y1, o2, y2, r, l) => { a.set(...pt(s, o1, y1)); b.set(...pt(s, o2, y2)); if (n >= 700) return; q.setFromUnitVectors(z, v.copy(b).sub(a).normalize()); m.compose(a.clone().add(b).multiplyScalar(0.5), q, new T.Vector3(r, r, a.distanceTo(b))); beam.setMatrixAt(n, m); beam.setColorAt(n++, col.setRGB(0.27 * l, 0.3 * l, 0.34 * l)); };
    // A truss every 7 metres or so: long arm above, curved arm below, struts between, a column at the back.
    const stops = []; for (const [x, L] of [[0, side], [side + arc, far], [LEN - side, side]]) { const c = Math.max(2, Math.round(L / 7)); for (let i = 0; i < c; i++) stops.push(x + (L * (i + 0.5)) / c); } for (const x of [side, side + arc + far]) for (const i of [1, 4, 7]) stops.push(x + (arc * i) / 8);
    for (const s of stops) {
      const N = 5, tip = edge + 0.4, hi = (t) => mix(ry - 0.1, top + 4.7, t), lo = (t) => hi(t) - 0.5 - 1.9 * Math.sin(Math.PI * Math.min(1, t * 0.62 + 0.05)), o = (t) => mix(tip, back - 0.2, t), l = (t) => mix(0.75, 0.22, t);
      for (let i = 0; i < N; i++) { const t = i / N, w = (i + 1) / N; bar(s, o(t), hi(t), o(w), hi(w), 0.2, l(t)); bar(s, o(t), lo(t), o(w), lo(w), 0.17, l(t) * 1.15); bar(s, o(w), hi(w), o(w), lo(w), 0.1, l(w)); if (!low) bar(s, o(t), lo(t), o(w), hi(w), 0.09, l(t)); } bar(s, back - 0.2, top, back - 0.2, top + 4.7, 0.3, 0.3);
    }
    for (let s = 4; s < LEN - 2; s += 7 / wide(s, edge)) { const [x, zz, nx, nz] = at(s); e.set(0.62, Math.atan2(-nx, -nz), 0); q.setFromEuler(e); v.set(x + nx * (edge + 0.1), ry - 0.35, zz + nz * (edge + 0.1)); if (k < 90) bank.setMatrixAt(k++, m.compose(v, q, a.set(1, 1, 1))); spots.push([v.x - nx * 0.3, v.y, v.z - nz * 0.3]); }
    beam.count = n; bank.count = k; beam.frustumCulled = bank.frustumCulled = false; group.add(beam, bank, halos(spots)); }
  { const p = new Batch(); sweep(p, [[edge + 0.05, ry - 0.95, 0, 0.5], [edge + 0.05, ry - 0.85, 1, 0.6]], 3, STEEL); sweep(p, [[edge - 0.02, ry + 0.45, 0, 0.32], [edge - 0.02, ry + 1, 1, 0.5]], 3, STEEL); for (const a of ['p', 'uv', 'c']) rail[a] = rail[a].concat(p[a]); const k = rail.p.length / 3 - p.p.length / 3; rail.ix = rail.ix.concat(p.ix.map((i) => i + k)); }
  group.add(rail.mesh());

  // Fans, an arm's length apart in every row, none on the stairs or in a doorway. Away fans keep to one corner.
  const gap = low ? 0.68 : 0.53, blot = (s, o) => 0.5 + 0.25 * Math.sin(s * 0.31 + o * 0.2) + 0.25 * Math.sin(s * 0.113 - o * 0.37 + 2);
  tiers.forEach((t, i) => { for (let r = 0; r < t.n; r++) { const o = t.o + (r + 0.62) * t.tread, y = t.y + r * t.rise; for (let s = 0.4 + Math.random() * 0.3; s < LEN - 0.3; s += gap / wide(s, o)) {
    const k = wide(s, o); if (stairs[i].some((a) => Math.abs(s - a) * k < 0.78) || inDoor(i, s, r, 0.45) || Math.random() < (i ? 0.09 : 0.05) + 0.3 * Math.max(0, blot(s * 1.7 + 9, o * 1.4) - 0.6)) continue;
    const [x, , z] = pt(s + ((Math.random() - 0.5) * 0.12) / k, o, y); if (!closing && z > near + 1) continue; const away = !closing && s > side + arc + far * 0.86 && s < LEN - side * 0.45;
    people.push([x, y, z, light(i, r) * (0.82 + 0.3 * blot(s, o)), FAN, away ? 1 : 0]); } } });
  return { group, people, tiers, edge, back, roof: ry, corner: [side + arc / 2, LEN - side - arc / 2], pt, at, LEN, side, arc, far };
}
