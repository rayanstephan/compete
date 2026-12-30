// The ground: pitch, goals, boards, stands, crowd, roof and floodlights.
import * as T from '../../vendor/three.js';
import { badgeImage } from '../ui/badge.js';
import { makeCrowd, STEWARD, SEATED } from './crowd.js';
import { Batch, canvas, makeStand, standArt, tex } from './stands.js';

const asset = (f) => new URL('../../assets/' + f, import.meta.url).href;
export const picture = (f, srgb = true, repeat = false) => new Promise((ok, no) => new T.TextureLoader().load(asset(f), (t) => { t.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace; t.anisotropy = 8; if (repeat) t.wrapS = t.wrapT = T.RepeatWrapping; ok(t); }, undefined, () => no(new Error('Missing picture ' + f))));
const [GRASS, FANS, DYE, SKY, CONCRETE] = await Promise.all([picture('grass.jpg', true, true), picture('crowd.webp'), picture('crowd-dye.webp', false), picture('sky.jpg'), picture('concrete.jpg', true, true)]);
export const grass = GRASS;

// Red: painted lines. Green: patches of lighter and darker growth. Blue: worn earth in the goalmouths.
function pitchMarks(P, W, H, size) {
  const k = size / W, [c, g] = canvas(size, Math.round(H * k));
  const X = (m) => (m + W / 2) * k, Y = (m) => (m + H / 2) * k, L = P.length, B = P.width;
  g.fillStyle = 'rgb(0,128,0)'; g.fillRect(0, 0, c.width, c.height);
  const blot = (x, y, r, col) => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(${col})`); q.addColorStop(1, `rgba(${col.replace(/[^,]+$/, '0')})`); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); };
  for (let i = 0; i < 1500; i++) blot(Math.random() * c.width, Math.random() * c.height, (0.3 + Math.random() ** 2 * 5) * k, `0,${Math.random() < 0.5 ? 60 : 200},0,${0.05 + Math.random() * 0.09}`);
  g.globalCompositeOperation = 'lighter';
  for (const e of [-1, 1]) for (let i = 0; i < 60; i++) blot(X(e * (L / 2 - Math.random() ** 1.6 * 5)), Y((Math.random() + Math.random() - 1) * P.goalW * 0.62), (0.15 + Math.random() * 0.75) * k, `0,0,255,${0.06 + Math.random() * 0.13}`);
  for (let i = 0; i < 90; i++) blot(X((Math.random() - 0.5) * L), Y((Math.random() - 0.5) * B), (0.05 + Math.random() * 0.16) * k, '0,0,255,.12');
  g.strokeStyle = g.fillStyle = 'rgb(240,0,0)'; g.lineWidth = Math.max(2, 0.115 * k);
  const rect = (x, y, w, h) => g.strokeRect(X(x), Y(y), w * k, h * k), arc = (x, y, r, a = 0, b = 7) => { g.beginPath(); g.arc(X(x), Y(y), r * k, a, b); g.stroke(); }, dot = (x, y) => { g.beginPath(); g.arc(X(x), Y(y), 0.11 * k, 0, 7); g.fill(); };
  rect(-L / 2, -B / 2, L, B); g.beginPath(); g.moveTo(X(0), Y(-B / 2)); g.lineTo(X(0), Y(B / 2)); g.stroke(); arc(0, 0, P.circle); dot(0, 0);
  for (const e of [-1, 1]) {
    rect(e < 0 ? -L / 2 : L / 2 - P.boxDepth, -P.boxHalf, P.boxDepth, P.boxHalf * 2);
    const six = P.boxDepth / 3, sh = P.goalW / 2 + six; rect(e < 0 ? -L / 2 : L / 2 - six, -sh, six, sh * 2);
    dot(e * (L / 2 - P.spot), 0);
    const over = Math.acos((P.boxDepth - P.spot) / P.circle); if (over) arc(e * (L / 2 - P.spot), 0, P.circle, e < 0 ? -over : Math.PI - over, e < 0 ? over : Math.PI + over);
    for (const z of [-1, 1]) arc((e * L) / 2, (z * B) / 2, 1, e < 0 ? (z < 0 ? 0 : -Math.PI / 2) : z < 0 ? Math.PI / 2 : Math.PI, e < 0 ? (z < 0 ? Math.PI / 2 : 0) : z < 0 ? Math.PI : Math.PI * 1.5);
  }
  return Object.assign(new T.CanvasTexture(c), { anisotropy: 8 });
}

function netTexture() {
  const [c, g] = canvas(64, 64); g.clearRect(0, 0, 64, 64); g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 5; g.strokeRect(0, 0, 64, 64);
  return Object.assign(new T.CanvasTexture(c), { wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping, anisotropy: 4 });
}

const FONT = '900 {}px "Sofia Narrow", "Arial Narrow", "Helvetica Neue", Arial, sans-serif';
const shade = (hex, k) => `#${new T.Color(hex).multiplyScalar(k).getHexString()}`;
const lum = (hex) => { const c = new T.Color(hex); return c.r * 0.3 + c.g * 0.59 + c.b * 0.11; };
const fit = (g, p, x, y, w, h) => { if (!p) return; const a = p.naturalWidth || p.width, b = p.naturalHeight || p.height, k = Math.min(w / a, h / b); g.drawImage(p, x - (a * k) / 2, y - (b * k) / 2, a * k, b * k); };

// The screens round the pitch. As at a real ground one name at a time fills the whole length, over and over, and every few
// seconds the next one takes its place. ADS made-up names, each with its own lettering; the two clubs come in between.
const ADS = [['ComPete', '#0a1226', '#f2c230', '900 84px "Sofia Narrow", "Arial Narrow", Arial, sans-serif', true], ['play fair', '#f2f3ef', '#0d6a43', 'italic 700 80px Georgia, "Times New Roman", serif'], ['GOAL FRUIT', '#c8401c', '#fff3dc', '800 66px "Trebuchet MS", Verdana, sans-serif'], ['nightowl radio', '#2a1a52', '#d9c8ff', '600 70px "Helvetica Neue", Arial, sans-serif'], ['Boot Room', '#e8e4da', '#1a1c20', 'italic 900 78px "Arial Black", Arial, sans-serif']];
const ROW = 128, ROWS = ADS.length + 2;
function paintBoards(c, light, home, away, badges) { // light: a small picture of the same rows, for the glow on the grass
  const g = c.getContext('2d'), club = (t, badge) => [t.name.toUpperCase(), shade(t.kits.home.shirt, 0.62), lum(t.kits.home.shirt) > 0.4 ? '#14161c' : '#ffffff', FONT.replace('{}', 80), true, badge], rows = [ADS[0], club(home, badges[0]), ADS[1], ADS[2], club(away, badges[1]), ADS[3], ADS[4]];
  g.textAlign = 'left'; g.textBaseline = 'middle';
  rows.forEach(([t, back, ink, font, caps, badge], r) => {
    const y = r * ROW; g.save(); g.beginPath(); g.rect(0, y, 2048, ROW); g.clip(); g.fillStyle = back; g.fillRect(0, y, 2048, ROW); light.fillStyle = back; light.fillRect(0, r * 8, 8, 8);
    const words = caps ? t.toUpperCase() : t; g.font = font; const icon = badge || r === 0 || r % 3 === 0 ? 96 : 0, gap = 76, one = g.measureText(words).width + icon + gap, n = Math.max(2, Math.round(2048 / one)), k = 2048 / n / one;
    for (let i = 0; i < n; i++) { g.save(); g.translate((i * 2048) / n + (gap * k) / 2, y + 66); g.scale(k, Math.min(1.08, k)); if (badge) fit(g, badge, 42, -2, 84, 98); else if (icon) { g.strokeStyle = ink; g.lineWidth = 11; g.beginPath(); g.arc(40, -4, 27, r, r + 5); g.stroke(); g.fillStyle = ink; g.beginPath(); g.arc(40, -4, 10, 0, 7); g.fill(); } g.fillStyle = ink; g.fillText(words, icon, 0); g.restore(); }
    g.restore();
  });
  g.fillStyle = 'rgba(0,0,0,.12)'; for (let x = 0; x < 2048; x += 4) g.fillRect(x, 0, 1, ROW * ROWS); for (let y = 0; y < ROW * ROWS; y += 4) g.fillRect(0, y, 2048, 1); // lamps of the screen
}
// Show row r on every screen. part: 0..1, how far the next one has rolled in.
const showRow = (boards, r, part = 0) => { for (const t of boards) t.offset.y = 1 - (r + 1 + part) / ROWS; };
// The big screens show the score, as in the match.
function paintScore(c, home, away, badges, score, minute) {
  const g = c.getContext('2d'), q = g.createLinearGradient(0, 0, 0, 512); q.addColorStop(0, '#060a16'); q.addColorStop(1, '#13264a'); g.fillStyle = q; g.fillRect(0, 0, 1024, 512); g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = shade(home.kits.home.shirt, 0.8); g.fillRect(0, 440, 512, 72); g.fillStyle = shade(away.kits.home.shirt, 0.8); g.fillRect(512, 440, 512, 72); g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(0, 440, 1024, 72);
  g.fillStyle = '#ffffff'; g.font = FONT.replace('{}', 50); g.fillText(home.name.toUpperCase(), 256, 478, 460); g.fillText(away.name.toUpperCase(), 768, 478, 460); fit(g, badges[0], 190, 250, 250, 280); fit(g, badges[1], 834, 250, 250, 280);
  g.font = FONT.replace('{}', 210); g.fillText(`${score[0]}\u2013${score[1]}`, 512, 262, 360); g.fillStyle = '#f2c230'; g.font = FONT.replace('{}', 74); g.fillText(minute, 512, 78);
}
// Cloth hung on the front wall by the fans: eight in one picture.
function paintFlags(c, team, badge) {
  const g = c.getContext('2d'), k = team.kits.home, two = Math.abs(lum(k.shirt) - lum(k.shirt2)) > 0.12 ? k.shirt2 : lum(k.shirt) > 0.4 ? '#1a2036' : '#e4e2da', ink = lum(k.shirt) > 0.4 ? '#14182a' : '#f2f0e8', words = [team.name, 'Till the end', team.name, 'Ultras', `Forever ${team.name}`, team.name, 'North stand', `Come on ${team.name}`];
  words.forEach((t, i) => { const x = (i % 2) * 512, y = (i >> 1) * 128; g.save(); g.beginPath(); g.rect(x, y, 512, 128); g.clip(); g.fillStyle = shade(i % 3 === 1 ? two : k.shirt, 0.85); g.fillRect(x, y, 512, 128); g.fillStyle = shade(i % 3 === 1 ? k.shirt : two, 0.85); if (i % 4 === 0) { g.fillRect(x, y, 512, 22); g.fillRect(x, y + 106, 512, 22); } else if (i % 4 === 2) { g.fillRect(x, y, 90, 128); g.fillRect(x + 422, y, 90, 128); }
    const over = i % 3 === 1 ? (lum(two) > 0.4 ? '#14182a' : '#f2f0e8') : ink; g.fillStyle = over; g.font = FONT.replace('{}', 58); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t.toUpperCase(), x + 256, y + 66, i % 4 === 2 ? 310 : 440); if (i % 4 === 2) { fit(g, badge, x + 45, y + 64, 70, 90); fit(g, badge, x + 467, y + 64, 70, 90); }
    for (let f = 0; f < 9; f++) { const a = x + Math.random() * 512, w = 12 + Math.random() * 40, q = g.createLinearGradient(a - w, 0, a + w, 0); q.addColorStop(0, 'rgba(0,0,0,0)'); q.addColorStop(0.5, `rgba(0,0,0,${0.1 + Math.random() * 0.2})`); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(a - w, y, w * 2, 128); } g.restore(); });
}
// Outside the ground: a town at night, seen when a camera rises over the roof.
function townPicture() {
  const [c, g] = canvas(1024, 1024), r = Math.random; g.fillStyle = '#07090d'; g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 520; i++) { const x = r() * 1024, y = r() * 1024, w = 8 + r() * 26, h = 8 + r() * 26; g.fillStyle = `rgba(${30 + r() * 20},${34 + r() * 18},${42 + r() * 18},.8)`; g.fillRect(x, y, w, h); g.fillStyle = r() < 0.6 ? 'rgba(255,214,150,.8)' : 'rgba(200,220,255,.6)'; for (let k = 0; k < 5; k++) if (r() < 0.6) g.fillRect(x + r() * w, y + r() * h, 1.4, 1.4); }
  const lamp = (x, y, s) => { const q = g.createRadialGradient(x, y, 0, x, y, s); q.addColorStop(0, 'rgba(255,196,120,.85)'); q.addColorStop(0.2, 'rgba(255,160,70,.28)'); q.addColorStop(1, 'rgba(255,140,40,0)'); g.fillStyle = q; g.fillRect(x - s, y - s, s * 2, s * 2); };
  for (let i = 0; i < 9; i++) { const v = i % 2, at = 60 + i * 112 + r() * 20; g.fillStyle = '#14161a'; g.fillRect(v ? 0 : at, v ? at : 0, v ? 1024 : 11, v ? 11 : 1024); for (let k = 0; k < 1024; k += 26) lamp(v ? k : at + 5, v ? at + 5 : k, 10); }
  return tex(c);
}

// Grass grows in clumps: lumps from half a metre down to a few centimetres, in a tile that repeats without a seam.
const TUFTS = (() => {
  const n = 512, sum = new Float32Array(n * n), px = new Uint8Array(n * n * 4); let seed = 7; const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 - 0.5; };
  for (const [r, k] of [[14, 0.16], [6, 0.3], [3, 0.5], [1.4, 0.8], [0.7, 0.8]]) { // plain noise, smoothed to round lumps r dots wide
    let a = Float32Array.from({ length: n * n }, rnd), b = new Float32Array(n * n); const R = Math.ceil(r * 2.5), w = [...Array(R * 2 + 1)].map((_, i) => Math.exp(-(((i - R) / r) ** 2) / 2)), all = w.reduce((x, y) => x + y), power = 0.2887 * w.reduce((x, y) => x + y * y, 0) / all / all; // how much is left of the noise
    for (let turn = 0; turn < 2; turn++) { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let v = 0; for (let i = -R; i <= R; i++) v += w[i + R] * a[y * n + ((x + i) & (n - 1))]; b[x * n + y] = v / all; } [a, b] = [b, a]; } // along the rows, twice, turning the picture each time
    for (let i = 0; i < n * n; i++) sum[i] += (a[i] / power) * k * 0.2;
  }
  for (let i = 0; i < n * n; i++) px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = Math.max(0, Math.min(255, 127.5 + sum[i] * 150));
  const t = new T.DataTexture(px, n, n); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
})();

// No two pitches are the same green or mown the same way. TURF: colour of the light bands and of the dark ones.
const TURF = [[[0.72, 1.22, 0.10], [0.56, 1.02, 0.07]], [[0.66, 1.18, 0.20], [0.53, 1.01, 0.15]], [[0.62, 1.20, 0.13], [0.48, 1.00, 0.10]], [[0.78, 1.20, 0.15], [0.63, 1.04, 0.11]]];
const MOW = [[5.5, 0], [9.5, 0], [5.5, 5.5], [8, 8], [5.5, 0], [12, 0]]; // metres: width of the bands across the pitch, and of those along it (0: none)
const pickBy = (id, k, list) => { let h = 2166136261 ^ k; for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return list[((h ^ (h >>> 13)) >>> 0) % list.length]; };

export function makeStadium(P, home, away, quality) {
  const group = new T.Group(), ground = group, W = P.length + 14, H = P.width + 12, u = { time: { value: 0 }, joy: { value: 0 }, wave: { value: new T.Vector4(0, 0, 0, 0) }, glow: { value: new T.Color(0, 0, 0) } }, low = quality === 'low';
  // Pitch: a ray-traced tile of real blades, read at two sizes so the repeat never shows.
  const mat = new T.MeshStandardMaterial({ roughness: 1, envMapIntensity: 0 }), marks = { value: pitchMarks(P, W, H, low ? 2048 : P.length > 80 ? 4096 : 2560) };
  const [across, along] = pickBy(home.id, 3, MOW), even = (len, w) => len / (Math.max(1, Math.round(len / w / 2)) * 2), sz = { value: new T.Vector4(W, H, even(P.length, across), P.length / 2) };
  const mow = { value: new T.Vector2(along ? even(P.width, along) : 0, P.width / 2) }, turf = { value: pickBy(home.id, 7, TURF).map((c) => new T.Vector3(...c)) };
  mat.onBeforeCompile = (s) => {
    s.uniforms.blades = { value: GRASS }; s.uniforms.marks = marks; s.uniforms.tufts = { value: TUFTS }; s.uniforms.sz = sz; s.uniforms.mow = mow; s.uniforms.turfs = turf;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = position.xz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vG; uniform sampler2D blades, marks, tufts; uniform vec4 sz; uniform vec2 mow; uniform vec3 turfs[2];')
      .replace('#include <map_fragment>', `#include <map_fragment>
        const vec3 MEAN = vec3(0.091, 0.148, 0.040);
        vec3 g1 = texture2D(blades, vG / 0.8).rgb, g2 = texture2D(blades, mat2(0.8, 0.6, -0.6, 0.8) * vG / 5.3, 3.2).rgb, g3 = texture2D(blades, mat2(0.28, -0.96, 0.96, 0.28) * vG / 31.0, 4.6).rgb; // the last two blurred: tufts and patches
        vec3 m = texture2D(marks, vec2(vG.x / sz.x + 0.5, 0.5 - vG.y / sz.y)).rgb;
        float fine = dot(g1, vec3(0.3, 0.6, 0.1)) / 0.12, mid = dot(g2, vec3(0.3, 0.6, 0.1)) / 0.12, big = dot(g3, vec3(0.3, 0.6, 0.1)) / 0.12;
        float edge = (mid - 1.0) * 0.12, band = smoothstep(-0.05, 0.05, sin((vG.x + sz.w) / sz.z * 3.14159) + edge) * 2.0 - 1.0; // rolled towards us, then away, with a clean edge
        if (mow.x > 0.0) band = band * 0.5 + (smoothstep(-0.05, 0.05, sin((vG.y + mow.y) / mow.x * 3.14159) + edge) - 0.5);
        if (abs(vG.x) > sz.w) band *= 0.4;
        float t1 = texture2D(tufts, mat2(0.94, 0.34, -0.34, 0.94) * vG / 4.3).r, t2 = texture2D(tufts, mat2(0.5, -0.87, 0.87, 0.5) * vG / 9.7 + 0.3).r, t3 = texture2D(tufts, vG * vec2(0.05, 0.0045) + 0.6, 2.0).r; // clumps, and the mower's tracks
        float clump = 1.0 + (t1 - 0.5) * 0.75 + (t2 - 0.5) * 0.45 + (t3 - 0.5) * 0.22;
        vec3 grain = mix(MEAN, g1, mix(0.3, 0.75, smoothstep(26.0, 7.0, length(vViewPosition)))) / MEAN * mix(1.0, mid, 0.26) * mix(1.0, big, 0.20) * clamp(clump, 0.35, 1.8) * (1.0 + (m.g - 0.5) * 0.34);
        vec3 turf = vec3(0.158, 0.15, 0.142) * mix(vec3(dot(grain, vec3(0.3, 0.6, 0.1))), grain, 0.35) * mix(turfs[1], turfs[0], 0.5 + 0.5 * band);
        turf = mix(turf, vec3(0.17, 0.135, 0.07) * (0.5 + 0.5 * fine), clamp(m.b * (0.75 + 0.6 * (mid - 1.0)), 0.0, 0.65));
        float away = smoothstep(0.03, 0.14, max(fwidth(vG.x), fwidth(vG.y))); // far off a line is thinner than a dot of the picture: it pales instead of breaking up
        float line = mix(smoothstep(0.22, 0.70, m.r + (fine - 1.0) * 0.12 + (clump - 1.0) * 0.35), min(1.0, m.r * 1.15), away); turf = mix(turf, vec3(0.98, 1.0, 0.90) * (0.45 + 0.55 * min(fine, 1.5)) * (0.75 + 0.25 * clump), line * 0.88);
        diffuseColor.rgb = turf * 0.54;`)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directSpecular *= 0.15;'); // grass has no shine: it would wash the green out to grey
  };
  const pitch = new T.Mesh(new T.PlaneGeometry(W, H).rotateX(-Math.PI / 2), mat); pitch.receiveShadow = true; group.add(pitch);
  const paving = CONCRETE.clone(); paving.repeat.set((W + 60) / 4, (H + 60) / 4); const apron = new T.Mesh(new T.PlaneGeometry(W + 60, H + 60).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ map: paving, color: '#3d4248', roughness: 0.95, envMapIntensity: 0.2 })); apron.position.y = -0.03; group.add(apron);
  const town = new T.Mesh(new T.CircleGeometry(230, 40).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map: townPicture(), color: '#b0b0b0' })); town.position.y = -0.4; group.add(town);

  // Goals
  const post = new T.MeshStandardMaterial({ color: '#ffffff', roughness: 0.35 }), net = netTexture(), nets = {};
  const bar = (len, x, y, z, rx = 0, rz = 0, r = 0.06) => { const m = new T.Mesh(new T.CylinderGeometry(r, r, len, 10), post); m.position.set(x, y, z); m.rotation.set(rx, 0, rz); m.castShadow = true; group.add(m); };
  for (const e of [-1, 1]) {
    const gx = (e * P.length) / 2, w = P.goalW, h = P.goalH, d = 1.5, top = 0.9;
    for (const z of [-1, 1]) { bar(h, gx, h / 2, (z * w) / 2); bar(Math.hypot(h, d - top), gx + e * (d + top) / 2, h / 2, (z * w) / 2, 0, e * Math.atan2(d - top, h), 0.025); bar(top, gx + e * top / 2, h, (z * w) / 2, 0, Math.PI / 2, 0.025); }
    bar(w + 0.12, gx, h, 0, Math.PI / 2);
    const nm = (rx, ry) => { const t = net.clone(); t.repeat.set(rx, ry); return new T.MeshBasicMaterial({ map: t, color: '#dfe6ea', transparent: true, opacity: 0.8, side: T.DoubleSide, depthWrite: false }); };
    // One bendable sheet: up the back, then over the top.
    const nu = 16, nv = 12, g = new T.PlaneGeometry(1, 1, nu, nv), pos = g.attributes.position, rest = [];
    for (let i = 0; i < pos.count; i++) {
      const a = pos.getX(i) + 0.5, b = pos.getY(i) + 0.5, z = (a - 0.5) * w; let x, y;
      if (b < 0.72) { const t = b / 0.72; y = t * h; x = d - t * (d - top); } else { y = h; x = top * (1 - (b - 0.72) / 0.28); }
      pos.setXYZ(i, gx + e * x, y, z); rest.push(gx + e * x, y, z);
    }
    const sheet = nm(w * 7, (h + d) * 7), hole = { value: new T.Vector4() }; // hole: y, z, radius and how hot its edge is. Only in Ridiculous Mode
    sheet.onBeforeCompile = (s) => {
      s.uniforms.hole = hole; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vH;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvH = position.yz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vH; uniform vec4 hole;').replace('#include <map_fragment>', `#include <map_fragment>
        if (hole.z > 0.0) { vec2 q = vH - hole.xy; float a = atan(q.y, q.x), r = length(q) + 0.05 * sin(a * 5.0) + 0.035 * sin(a * 11.0 + 1.0) - hole.z; if (r < 0.0) discard; diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.03), vec3(3.0, 0.8, 0.08), hole.w), smoothstep(0.2, 0.04, r)); }`);
    };
    const back = new T.Mesh(g, sheet); back.frustumCulled = false; group.add(back); nets[e] = { pos, rest, e, w, hole };
    for (const z of [-1, 1]) {
      const s = new T.Shape([new T.Vector2(0, 0), new T.Vector2(d, 0), new T.Vector2(top, h), new T.Vector2(0, h)]), m = new T.Mesh(new T.ShapeGeometry(s), nm(7, 7));
      m.scale.x = e; m.position.set(gx, 0, (z * w) / 2); group.add(m);
    }
  }
  const flags = [];
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    bar(1.5, (x * P.length) / 2, 0.75, (z * P.width) / 2, 0, 0, 0.018);
    const f = new T.Mesh(new T.PlaneGeometry(0.42, 0.3).translate(0.21, 0, 0), new T.MeshStandardMaterial({ color: home.kits.home.shirt, side: T.DoubleSide })); f.position.set((x * P.length) / 2, 1.34, (z * P.width) / 2); group.add(f); flags.push(f);
  }

  // Screens round three sides, with a gap for the tunnel, and their light on the grass in front of them.
  const badges = [], [bc] = canvas(2048, ROW * ROWS), [sc] = canvas(1024, 512), [fc] = canvas(1024, 512), [lc] = canvas(8, ROWS * 8), gt = tex(lc, { wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping, magFilter: T.NearestFilter, minFilter: T.NearestFilter, generateMipmaps: false }), bt = tex(bc, { wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping }), st = tex(sc), ft = tex(fc), boards = [], screens = [], shell = new T.MeshBasicMaterial({ color: '#0c0e12' });
  let said = '', gone = false; const score = (s = [0, 0], minute = "0'") => { const now = s.join() + minute; if (now === said) return; said = now; paintScore(sc, home, away, badges, s, minute); st.needsUpdate = true; };
  const paint = () => { paintBoards(bc, lc.getContext('2d'), home, away, badges); paintFlags(fc, home, badges[0]); const was = said; said = ''; if (was) paintScore(sc, home, away, badges, ...last); else score(); said = was || said; for (const t of [st, ft, ...boards]) t.needsUpdate = true; }; let last = [[0, 0], "0'"];
  const board = (len, x, z, ry, y = 0.5, h = 0.95, m = 16, bright = 1.05, into = group) => { // end: behind which goal, see family-ads.js
    const t = bt.clone(); t.repeat.set(len / m, 1 / ROWS); const b = new T.Mesh(new T.BoxGeometry(len, h, 0.14), [shell, shell, shell, shell, new T.MeshBasicMaterial({ map: t, color: new T.Color(bright, bright, bright) }), shell]); b.position.set(x, y, z); b.rotation.y = ry; into.add(b); boards.push(t);
    const g = new T.PlaneGeometry(len, 2.6, 1, 4), p = g.attributes.position, c = [], uv = g.attributes.uv; for (let i = 0; i < p.count; i++) { const d = 0.5 - p.getY(i) / 2.6, l = 0.07 * (1 - d) ** 2.4; c.push(l, l, l); uv.setY(i, 0.5); } g.setAttribute('color', new T.Float32BufferAttribute(c, 3));
    const glow = new T.Group(), f = new T.Mesh(g.rotateX(-Math.PI / 2).translate(0, 0, 1.37), new T.MeshBasicMaterial({ map: gt.clone(), vertexColors: true, blending: T.AdditiveBlending, transparent: true, depthWrite: false, fog: false }));  f.material.map.repeat.set(1, 1 / ROWS); boards.push(f.material.map); f.position.y = 0.018; glow.add(f); glow.position.set(x, 0, z); glow.rotation.y = ry; into.add(glow); screens.push({ mesh: b, glow: f, len, h, end: Math.abs(Math.sin(ry)) > 0.5 ? Math.sign(x) : 0 });
  };
  const arcade = !!P.corner, open = arcade ? 0 : 3.4, half = (W - 1) / 2 - open; if (open) for (const e of [-1, 1]) board(half, e * (open + half / 2), -H / 2 + 0.4, 0); else board(W - 1, 0, -H / 2 + 0.4, 0); board(H - 6, -W / 2 + 0.4, -1, Math.PI / 2); board(H - 6, W / 2 - 0.4, -1, -Math.PI / 2);

  const x0 = W / 2 + 3, sideEnd = H / 2 + 6, closeR = 4, art = standArt(home, CONCRETE), hh = home.kits.home, aa = away.kits.home, clubs = { pictures: FANS, dye: DYE, home: hh, away: aa, u };
  // The stands round the left, far and right sides. The fourth side is left open for the match camera. bowl(true) builds
  // the stand that shuts it; fourthSide() makes it the first time a camera turns that way.
  const bowl = (closing) => {
    const ribbon = bt.clone(); ribbon.repeat.y = 1 / ROWS; boards.push(ribbon); const s = makeStand({ x0, H, closing, sideEnd, closeR, low, art, ribbon, tunnel: !arcade }), { group: g, pt, at, LEN } = s, { random } = Math; ground.add(g); const crew = [];
    for (const c of s.corner) { const [x, y, z] = pt(c, s.edge + 0.6, s.roof - 4.1), [, , nx, nz] = at(c), m = new T.Mesh(new T.BoxGeometry(10.4, 5.2, 0.5), [shell, shell, shell, shell, new T.MeshBasicMaterial({ map: st, color: new T.Color(1.15, 1.15, 1.15), fog: false }), shell]); m.position.set(x, y, z); m.rotation.set(0.1, Math.atan2(-nx, -nz), 0, 'YXZ'); g.add(m); }
    { const b = new Batch(); let k = 0; for (let c = 5; c < LEN - 6; c += 8 + random() * 7) { const w = 3.4 + random() * 1.6; if (Math.abs(c - LEN / 2) < 14 || at(c - w)[2] !== at(c + w)[2]) continue; const i = k++ % 8, u0 = (i % 2) / 2, v1 = 1 - (i >> 1) / 4, a = -0.03; b.quad([pt(c - w / 2, a, 0.12), pt(c + w / 2, a, 0.12), pt(c + w / 2, a, 1.24), pt(c - w / 2, a, 1.24)], [[u0, v1 - 0.25], [u0 + 0.5, v1 - 0.25], [u0 + 0.5, v1], [u0, v1]], [0.6, 0.6, 0.85, 0.85]); }
      if (!arcade && !closing) b.quad([pt(LEN / 2 - 2.6, -0.2, 2.72), pt(LEN / 2 + 2.6, -0.2, 2.72), pt(LEN / 2 + 2.6, -0.2, 3.5), pt(LEN / 2 - 2.6, -0.2, 3.5)], [[0, 0.5], [0.5, 0.5], [0.5, 0.75], [0, 0.75]], 0.95); g.add(b.mesh({ map: ft })); }
    // Around the pitch: stewards here and there, photographers on stools behind the goals.
    const stand = (x, z, kind, colour, side = 0, y = 0, l = 0.9) => crew.push([x, y, z, l, kind, side, colour]);
    for (let c = 4; c < LEN - 3; c += 6 + random() * 9) { const [x, , z] = pt(c, -0.9, 0); if (closing || Math.abs(x) > 13 || z > 0) stand(x, z, STEWARD, random() < 0.75 ? '#d6d822' : '#e0662a'); }
    if (!closing) {
      for (const e of [-1, 1]) for (let i = 0; i < 12; i++) { const z = (random() * 2 - 1) * (H / 2 - 9); if (Math.abs(z) > P.goalW / 2 + 0.5) stand(e * (W / 2 + 0.5), z, SEATED, random() < 0.6 ? '#39424f' : '#c25a22', 0, -0.05); }
      if (!arcade) dugouts(g, stand);
    }
    const crowd = makeCrowd([...s.people, ...crew], clubs); g.add(crowd); return { ...s, fans: s.people, people: crowd, crowd: s.people.length + crew.length };
  };
  // Both teams' benches by the tunnel: padded seats under a clear, curved cover.
  const dugouts = (g, stand) => {
    const solid = new Batch(), cover = new Batch(), n = P.length > 80 ? 9 : 6, L = n * 0.62 + 0.3, z = -H / 2 - 1.75, U = [[0, 0], [1, 0], [1, 1], [0, 1]], curve = [[-0.75, 0], [-0.75, 1.5], [-0.6, 1.85], [-0.25, 2.08], [0.25, 2.16], [0.75, 2.12]];
    for (const e of [-1, 1]) {
      const x = e * (3.9 + L / 2), team = e < 0 ? hh : aa, c = new T.Color(team.shirt), seat = [c.r * 0.16 + 0.015, c.g * 0.16 + 0.015, c.b * 0.16 + 0.015], W2 = [0.75, 0.78, 0.8];
      solid.box([x, 0, z], [L + 0.1, 0.12, 1.6], 0.6, [0.3, 0.32, 0.34]);
      curve.slice(1).forEach(([d, y], i) => { const [pd, py] = curve[i], l = 0.24 + i * 0.09; cover.quad([[x - L / 2, py, z + pd], [x + L / 2, py, z + pd], [x + L / 2, y, z + d], [x - L / 2, y, z + d]], U, l); for (let k = 0; k <= 3; k++) { const a = x - L / 2 + (L * k) / 3; solid.quad([[a - 0.035, py, z + pd + 0.01], [a + 0.035, py, z + pd + 0.01], [a + 0.035, y, z + d + 0.01], [a - 0.035, y, z + d + 0.01]], U, 0.9, W2); } });
      solid.quad([[x - L / 2, 2.08, z + 0.76], [x + L / 2, 2.08, z + 0.76], [x + L / 2, 2.18, z + 0.76], [x - L / 2, 2.18, z + 0.76]], U, 1, W2); for (const s of [-1, 1]) cover.quad([[x + (s * L) / 2, 0.1, z - 0.75], [x + (s * L) / 2, 0.1, z + 0.5], [x + (s * L) / 2, 2.12, z + 0.5], [x + (s * L) / 2, 1.5, z - 0.75]], U, 0.35);
      for (let i = 0; i < n; i++) { const a = x - L / 2 + 0.46 + i * 0.62; solid.box([a, 0.12, z - 0.25], [0.5, 0.4, 0.5], 0.8, seat); solid.box([a, 0.5, z - 0.5], [0.5, 0.85, 0.12], 0.9, seat); if (i !== 2) stand(a, z - 0.12, SEATED, i ? (i % 3 ? '#1d2430' : team.shirt) : '#15181f', e < 0 ? 0 : 1, 0.12, 0.8); }
      stand(x - e * 1.2, -P.width / 2 - 4.3, STEWARD, '#12151c', e < 0 ? 0 : 1, 0, 1.05); // the coach
    }
    g.add(solid.mesh(), cover.mesh({ transparent: true, opacity: 0.32, depthWrite: false, color: '#dfeaf2' }));
  };
  const main = bowl(false); u.time.value = Math.random() * 60; let fourth = null; paint(); [home, away].forEach((t, i) => badgeImage(t).then((p) => { badges[i] = p; if (!gone) paint(); }).catch(() => {}));

  return {
    group, screens, stats: { crowd: main.crowd }, seats: main.fans, score(s, minute) { last = [[...s], minute]; score(s, minute); },
    // Where the stands are, for a camera that must stay out of them: front line, corner sizes, rows and roof.
    shape: { x: x0, far: H / 2 + 3, farR: 9, near: sideEnd + closeR, nearR: closeR, tiers: main.tiers, edge: main.edge, back: main.back, roof: main.roof },
    empty() { main.people.visible = false; this.nobody = true; if (fourth) fourth.people.visible = false; }, // practice: nobody is watching
    fourthSide(on) { if (on && !fourth) { fourth = bowl(true); board(W - 1, 0, H / 2 - 0.4, Math.PI, 0.5, 0.95, 16, 1.05, fourth.group); } if (fourth) { fourth.group.visible = on; if (this.nobody) fourth.people.visible = false; } },
    update(dt, joy, hit, blast) {
      if (blast) { const t = blast.time.value; u.wave.value.set(blast.at.x, blast.at.z, blast.ending ? u.wave.value.z * Math.exp(-dt * 2) : t < 6 ? Math.min(1, blast.power) : 0, t); u.glow.value.copy(blast.colour).multiplyScalar(blast.lit * 0.8); }
      u.time.value += dt; u.joy.value += (joy - u.joy.value) * Math.min(1, dt * 3);
      const show = u.time.value / 11, r = Math.floor(show); showRow(boards, r % ROWS, Math.max(0, (show - r - 0.95) / 0.05));
      flags.forEach((f, i) => { f.rotation.y = Math.sin(u.time.value * 1.7 + i) * 0.4; });
      for (const e of [-1, 1]) {
        const q = nets[e], on = hit && hit.side === e ? hit : null; if (!on && !q.live) continue; q.live = !!on;
        const age = on ? on.age : 9, amp = on ? 0.5 * Math.exp(-age * 2.2) * Math.cos(age * 9) + 0.12 * Math.exp(-age * 0.7) : 0;
        for (let i = 0; i < q.pos.count; i++) { const z = q.rest[i * 3 + 2], y = q.rest[i * 3 + 1], r = on ? Math.exp(-((z - on.z) ** 2 + (y - on.y) ** 2) * 1.3) : 0; q.pos.setX(i, q.rest[i * 3] + e * amp * r); }
        q.pos.needsUpdate = true;
      }
    },
    hole(h) { for (const e of [-1, 1]) { const v = nets[e].hole.value; if (h?.side === e) v.set(h.y, h.z, 0.8 * Math.min(1, 0.35 + h.age * 1.3), Math.max(0, 1 - h.age / 3.2)); else v.z = 0; } return h ? nets[h.side].hole.value.z : 0; }, // burnt in the net, or null. Returns its radius
    dispose() { gone = true; group.traverse((o) => { o.geometry?.dispose(); if (o.material) { for (const m of [o.material].flat()) { m.map?.dispose(); m.dispose(); } } }); marks.value.dispose(); group.removeFromParent(); },
  };
}

// Night sky, and soft reflections for skin, boots and ball.
export function makeSky(renderer) {
  // A photographed dusk sky (qwantani_moonrise_puresky, Poly Haven, CC0), darkened to night above the lamps.
  const g = new T.SphereGeometry(180, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), m = new T.MeshBasicMaterial({ map: SKY, color: '#36435f', side: T.BackSide, depthWrite: false, fog: false });
  const sky = new T.Mesh(g, m);
  const env = new T.Scene(), room = new T.Mesh(new T.SphereGeometry(10, 16, 8), new T.MeshBasicMaterial({ color: '#26303c', side: T.BackSide })); env.add(room);
  const ground = new T.Mesh(new T.CircleGeometry(9, 16).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: '#2c4a22' })); ground.position.y = -1; env.add(ground);
  for (const [x, z] of [[-6, -5], [6, -5], [-6, 5], [6, 5]]) { const l = new T.Mesh(new T.SphereGeometry(1.1), new T.MeshBasicMaterial({ color: new T.Color(9, 9.4, 10) })); l.position.set(x, 5, z); env.add(l); }
  const gen = new T.PMREMGenerator(renderer), map = gen.fromScene(env, 0.05).texture; gen.dispose();
  return { sky, map };
}
