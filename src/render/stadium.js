// The ground: pitch, goals, boards, stands, crowd, roof and floodlights.
import * as T from '../../vendor/three.js';

const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const tex = (c, o = {}) => Object.assign(new T.CanvasTexture(c), { colorSpace: T.SRGBColorSpace, anisotropy: 8 }, o);
const asset = (f) => new URL('../../assets/' + f, import.meta.url).href;
export const picture = (f, srgb = true, repeat = false) => new Promise((ok, no) => new T.TextureLoader().load(asset(f), (t) => { t.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace; t.anisotropy = 8; if (repeat) t.wrapS = t.wrapT = T.RepeatWrapping; ok(t); }, undefined, () => no(new Error('Missing picture ' + f))));
const [GRASS, FANS, SHIRTS, SKY] = await Promise.all([picture('grass.jpg', true, true), picture('crowd.png'), picture('crowd-shirts.jpg', false), picture('sky.jpg')]);
export const grass = GRASS;
const PEOPLE = 24, POSES = 3;

// Red: painted lines. Green: patches of lighter and darker growth. Blue: worn earth in the goalmouths.
function pitchMarks(P, W, H, size) {
  const k = size / W, [c, g] = canvas(size, Math.round(H * k));
  const X = (m) => (m + W / 2) * k, Y = (m) => (m + H / 2) * k, L = P.length, B = P.width;
  g.fillStyle = 'rgb(0,128,0)'; g.fillRect(0, 0, c.width, c.height);
  const blot = (x, y, r, col) => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(${col})`); q.addColorStop(1, `rgba(${col.replace(/[^,]+$/, '0')})`); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); };
  for (let i = 0; i < 1500; i++) blot(Math.random() * c.width, Math.random() * c.height, (0.3 + Math.random() ** 2 * 5) * k, `0,${Math.random() < 0.5 ? 60 : 200},0,${0.05 + Math.random() * 0.09}`);
  g.globalCompositeOperation = 'lighter';
  for (const e of [-1, 1]) for (let i = 0; i < 60; i++) blot(X(e * (L / 2 - Math.random() ** 1.6 * 5)), Y((Math.random() + Math.random() - 1) * P.goalW * 0.62), (0.15 + Math.random() * 0.75) * k, `0,0,255,${0.04 + Math.random() * 0.09}`);
  for (let i = 0; i < 90; i++) blot(X((Math.random() - 0.5) * L), Y((Math.random() - 0.5) * B), (0.05 + Math.random() * 0.16) * k, '0,0,255,.12');
  g.strokeStyle = g.fillStyle = 'rgb(240,0,0)'; g.lineWidth = Math.max(2, 0.115 * k);
  const rect = (x, y, w, h) => g.strokeRect(X(x), Y(y), w * k, h * k), arc = (x, y, r, a = 0, b = 7) => { g.beginPath(); g.arc(X(x), Y(y), r * k, a, b); g.stroke(); }, dot = (x, y) => { g.beginPath(); g.arc(X(x), Y(y), 0.14 * k, 0, 7); g.fill(); };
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

const FONT = '900 {}px "Arial Narrow", "Helvetica Neue", Arial, sans-serif';
function boardTexture(home, away) {
  const [c, g] = canvas(2048, 128), A = home.kits.home, B = away.kits.home, items = [['ComPete', '#0b1226', '#f6c62f'], [home.name, A.shirt, A.number], ['Play fair', '#0a4d33', '#ffffff'], [away.name, B.shirt, B.number]];
  items.forEach(([t, bg, fg], i) => {
    g.save(); g.beginPath(); g.rect(i * 512, 0, 512, 128); g.clip(); g.fillStyle = bg; g.fillRect(i * 512, 0, 512, 128);
    g.globalAlpha = 0.13; g.fillStyle = fg; for (let j = 0; j < 4; j++) { g.beginPath(); const x = i * 512 + j * 26 + (i & 1 ? 390 : 0); g.moveTo(x, 128); g.lineTo(x + 60, 0); g.lineTo(x + 74, 0); g.lineTo(x + 14, 128); g.fill(); }
    g.globalAlpha = 1; g.fillStyle = fg; g.font = FONT.replace('{}', 66); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t.toUpperCase(), i * 512 + 256, 67, 420); g.restore();
  });
  g.fillStyle = 'rgba(0,0,0,.16)'; for (let x = 0; x < 2048; x += 4) g.fillRect(x, 0, 1, 128); for (let y = 0; y < 128; y += 4) g.fillRect(0, y, 2048, 1); // lamps of the screen
  return tex(c, { wrapS: T.RepeatWrapping });
}
function screenTexture(home, away) {
  const [c, g] = canvas(1024, 512), q = g.createLinearGradient(0, 0, 1024, 512); q.addColorStop(0, '#0d1a3c'); q.addColorStop(1, '#1c4170'); g.fillStyle = q; g.fillRect(0, 0, 1024, 512);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#f6c62f'; g.font = FONT.replace('{}', 120); g.fillText('COMPETE', 512, 120); g.fillStyle = home.kits.home.shirt; g.fillRect(90, 235, 380, 20); g.fillStyle = away.kits.home.shirt; g.fillRect(554, 235, 380, 20);
  g.fillStyle = '#fff'; g.font = FONT.replace('{}', 76); g.fillText(home.name.toUpperCase(), 280, 330, 380); g.fillText(away.name.toUpperCase(), 744, 330, 380); g.font = FONT.replace('{}', 40); g.fillStyle = '#9fc0e8'; g.fillText('V', 512, 330); return tex(c);
}
// One 13 m block of terrace: rows of seats with a stairway down the middle. Top half: seat fronts. Bottom half: the floor.
function seatTexture(color) {
  const [c, g] = canvas(1024, 64); g.fillStyle = '#2c3037'; g.fillRect(0, 0, 1024, 64); const k = 1024 / 13, col = new T.Color(color); col.offsetHSL(0, -0.3, 0); col.multiplyScalar(0.42);
  for (let x = 0.1; x < 13; x += 0.5) { g.fillStyle = `#${col.getHexString()}`; g.fillRect(x * k, 4, 0.42 * k, 28); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x * k, 25, 0.42 * k, 7); g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(x * k, 4, 0.42 * k, 3); }
  g.fillStyle = '#4d525a'; g.fillRect(5.95 * k, 0, 1.1 * k, 64); g.fillStyle = '#8a7730'; g.fillRect(5.95 * k, 0, 1.1 * k, 4); g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(5.95 * k, 4, 1.1 * k, 24);
  return tex(c, { wrapS: T.RepeatWrapping });
}

// The walkway behind the top row: doors, light strips and structure.
function concourse(glow) {
  const [c, g] = canvas(512, 256); g.fillStyle = glow ? '#05070a' : '#4a515c'; g.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 4; i++) { const x = i * 128; g.fillStyle = glow ? '#000' : '#252b34'; g.fillRect(x, 0, 12, 256); g.fillStyle = glow ? '#5e5138' : '#8a7b5c'; g.fillRect(x + 30, 130, 76, 110); g.fillStyle = glow ? '#e2cfa6' : '#fff'; g.fillRect(x + 34, 128, 68, 7); g.fillStyle = glow ? '#0c1017' : '#39404b'; for (let k = 0; k < 5; k++) g.fillRect(x + 12, 14 + k * 20, 116, 3); }
  return tex(c, { wrapS: T.RepeatWrapping });
}

export function makeStadium(P, home, away, quality) {
  const group = new T.Group(), ground = group, W = P.length + 14, H = P.width + 12, u = { time: { value: 0 }, joy: { value: 0 }, wave: { value: new T.Vector4(0, 0, 0, 0) }, glow: { value: new T.Color(0, 0, 0) } }, low = quality === 'low';
  // Pitch: a ray-traced tile of real blades, read at two sizes so the repeat never shows.
  const mat = new T.MeshStandardMaterial({ roughness: 1, envMapIntensity: 0.12 }), marks = { value: pitchMarks(P, W, H, low ? 2048 : P.length > 80 ? 4096 : 2560) };
  const bands = Math.round(P.length / 5.5 / 2) * 2, sz = { value: new T.Vector4(W, H, P.length / bands, P.length / 2) };
  mat.onBeforeCompile = (s) => {
    s.uniforms.blades = { value: GRASS }; s.uniforms.marks = marks; s.uniforms.sz = sz;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = position.xz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vG; uniform sampler2D blades, marks; uniform vec4 sz;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        const vec3 MEAN = vec3(0.091, 0.148, 0.040);
        vec3 g1 = texture2D(blades, vG / 0.8).rgb, g2 = texture2D(blades, mat2(0.8, 0.6, -0.6, 0.8) * vG / 5.3, 3.2).rgb, g3 = texture2D(blades, mat2(0.28, -0.96, 0.96, 0.28) * vG / 31.0, 4.6).rgb; // the last two blurred: tufts and patches
        vec3 m = texture2D(marks, vec2(vG.x / sz.x + 0.5, 0.5 - vG.y / sz.y)).rgb;
        float fine = dot(g1, vec3(0.3, 0.6, 0.1)) / 0.12, mid = dot(g2, vec3(0.3, 0.6, 0.1)) / 0.12, big = dot(g3, vec3(0.3, 0.6, 0.1)) / 0.12;
        float band = sin((vG.x + sz.w) / sz.z * 3.14159), stripe = smoothstep(-0.12, 0.12, band + (mid - 1.0) * 0.12) * 2.0 - 1.0; // rolled towards us, then away
        if (abs(vG.x) > sz.w) stripe *= 0.4;
        vec3 turf = mix(MEAN, g1, 0.95) * mix(1.0, mid, 0.26) * mix(1.0, big, 0.45) * (1.0 + (m.g - 0.5) * 1.1);
        turf *= (1.0 + 0.15 * stripe) * mix(vec3(0.60, 1.0, 0.40), vec3(0.65, 1.0, 0.38), 0.5 - 0.5 * stripe);
        turf = mix(turf, vec3(0.17, 0.135, 0.07) * (0.5 + 0.5 * fine), clamp(m.b * (0.75 + 0.6 * (mid - 1.0)), 0.0, 0.65));
        float line = smoothstep(0.28, 0.62, m.r + (fine - 1.0) * 0.10); turf = mix(turf, vec3(0.74, 0.77, 0.72) * (0.62 + 0.38 * min(fine, 1.5)), line * 0.93);
        diffuseColor.rgb = turf * 0.66;`);
  };
  const pitch = new T.Mesh(new T.PlaneGeometry(W, H).rotateX(-Math.PI / 2), mat); pitch.receiveShadow = true; group.add(pitch);
  const apron = new T.Mesh(new T.PlaneGeometry(W + 80, H + 80).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ color: '#3a3f45', roughness: 0.95 })); apron.position.y = -0.03; group.add(apron);

  // Goals
  const post = new T.MeshStandardMaterial({ color: '#ffffff', roughness: 0.35 }), net = netTexture(), nets = {};
  const bar = (len, x, y, z, rx = 0, rz = 0, r = 0.06) => { const m = new T.Mesh(new T.CylinderGeometry(r, r, len, 10), post); m.position.set(x, y, z); m.rotation.set(rx, 0, rz); m.castShadow = true; group.add(m); };
  for (const e of [-1, 1]) {
    const gx = (e * P.length) / 2, w = P.goalW, h = P.goalH, d = 1.5, top = 0.9;
    for (const z of [-1, 1]) { bar(h, gx, h / 2, (z * w) / 2); bar(Math.hypot(h, d - top), gx + e * (d + top) / 2, h / 2, (z * w) / 2, 0, e * Math.atan2(d - top, h), 0.025); bar(top, gx + e * top / 2, h, (z * w) / 2, 0, Math.PI / 2, 0.025); }
    bar(w + 0.12, gx, h, 0, Math.PI / 2);
    const nm = (rx, ry) => { const t = net.clone(); t.repeat.set(rx, ry); return new T.MeshBasicMaterial({ map: t, color: '#dfe6ea', transparent: true, opacity: 0.62, side: T.DoubleSide, depthWrite: false }); };
    // One bendable sheet: up the back, then over the top.
    const nu = 16, nv = 12, g = new T.PlaneGeometry(1, 1, nu, nv), pos = g.attributes.position, rest = [];
    for (let i = 0; i < pos.count; i++) {
      const a = pos.getX(i) + 0.5, b = pos.getY(i) + 0.5, z = (a - 0.5) * w; let x, y;
      if (b < 0.72) { const t = b / 0.72; y = t * h; x = d - t * (d - top); } else { y = h; x = top * (1 - (b - 0.72) / 0.28); }
      pos.setXYZ(i, gx + e * x, y, z); rest.push(gx + e * x, y, z);
    }
    const back = new T.Mesh(g, nm(w * 7, (h + d) * 7)); back.frustumCulled = false; group.add(back); nets[e] = { pos, rest, e, w };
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

  // Boards round three sides
  const bt = boardTexture(home, away), boards = [], shell = new T.MeshStandardMaterial({ color: '#14181f', roughness: 0.8 });
  const board = (len, x, z, ry, y = 0.5, h = 0.95, m = 16, bright = 0.85, into = group) => { const t = bt.clone(); t.repeat.x = len / m; const f = new T.MeshBasicMaterial({ map: t, color: new T.Color(bright, bright, bright) }); const b = new T.Mesh(new T.BoxGeometry(len, h, 0.14), [shell, shell, shell, shell, f, shell]); b.position.set(x, y, z); b.rotation.y = ry; into.add(b); boards.push(t); };
  board(W - 1, 0, -H / 2 + 0.4, 0); board(H - 6, -W / 2 + 0.4, -1, Math.PI / 2); board(H - 6, W / 2 - 0.4, -1, -Math.PI / 2);

  // The bowl: a line round the left, far and right sides with rounded corners. o metres back from the front row.
  // The fourth side is left open for the match camera. closing = true builds the stand that shuts it: the same line turned
  // round, starting where the sides stop. fourthSide() makes it the first time a camera turns that way.
  const x0 = W / 2 + 3, sideEnd = H / 2 + 6, closeR = 4;
  const bowl = (closing) => {
  const group = new T.Group(); ground.add(group);
  const R = closing ? closeR : 9, z0 = closing ? sideEnd + R : H / 2 + 3, near = closing ? -sideEnd : sideEnd, side = near + z0 - R, far = 2 * (x0 - R), arc = (Math.PI / 2) * R, LEN = 2 * side + 2 * arc + far, turn = closing ? -1 : 1;
  const at = (s) => along(s).map((v) => v * turn);
  const along = (s) => { // point on the front line and the way out
    if (s < side) return [-x0, near - s, -1, 0]; s -= side;
    if (s < arc) { const a = s / R; return [-x0 + R - R * Math.cos(a), -z0 + R - R * Math.sin(a), -Math.cos(a), -Math.sin(a)]; } s -= arc;
    if (s < far) return [-x0 + R + s, -z0, 0, -1]; s -= far;
    if (s < arc) { const a = s / R; return [x0 - R + R * Math.sin(a), -z0 + R - R * Math.cos(a), Math.sin(a), -Math.cos(a)]; } s -= arc;
    return [x0, -z0 + R + s, 1, 0];
  };
  const cuts = [0, side]; for (let i = 1; i <= 8; i++) cuts.push(side + (arc * i) / 8); cuts.push(side + arc + far); for (let i = 1; i <= 8; i++) cuts.push(side + arc + far + (arc * i) / 8); cuts.push(LEN);
  // Sweep an outline [[o, y, v], ...] round the bowl.
  const sweep = (line, material, flat = true) => {
    const p = [], uv = [], ix = [];
    for (let j = 0; j < line.length - 1; j++) { const b = p.length / 3; for (const s of cuts) { const [x, z, nx, nz] = at(s); for (const [o, y, v] of [line[j], line[j + 1]]) { p.push(x + nx * o, y, z + nz * o); uv.push(s / 13, v ?? 0); } }
      for (let i = 0; i < cuts.length - 1; i++) { const a = b + i * 2; ix.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); const m = new T.Mesh(g, material); group.add(m); return m;
  };
  const lit = (o) => new T.MeshStandardMaterial({ roughness: 0.9, side: T.DoubleSide, envMapIntensity: 0.35, ...o });
  const dark = lit({ color: '#39414e', emissive: '#10151e' }), steel = lit({ color: '#8d959f', roughness: 0.6 }), terrace = lit({ map: seatTexture(home.kits.home.shirt) });
  const T1 = low ? 11 : 15, T2 = low ? 10 : 17, tiers = [{ o: 0, y: 1.25, n: T1, tread: 0.82, rise: 0.42 }], end1 = T1 * 0.82, lift1 = 1.25 + T1 * 0.42; tiers.push({ o: end1 - 2.2, y: lift1 + 3.1, n: T2, tread: 0.84, rise: 0.6 });
  sweep([[0, 0], [0, 1.25]], dark); sweep([[-0.05, 1.25], [-0.05, 2.1]], lit({ color: '#9fb4c4', transparent: true, opacity: 0.22, roughness: 0.2, depthWrite: false })); // front wall and glass
  const sweepRows = [];
  for (const t of tiers) { const line = []; for (let r = 0; r < t.n; r++) { const o = t.o + r * t.tread, y = t.y + r * t.rise; line.push([o, y, 0.02], [o + t.tread, y, 0.48]); } const up = []; for (let r = 1; r < t.n; r++) { const o = t.o + r * t.tread; up.push([[o, t.y + (r - 1) * t.rise, 0.5], [o, t.y + r * t.rise + 0.34, 1]]); }
    for (let r = 0; r < t.n; r++) sweepRows.push([[line[r * 2], line[r * 2 + 1]], up[r]]); }
  { // all rows in one mesh
    const p = [], uv = [], ix = []; for (const [a, b] of sweepRows) for (const seg of [a, b]) { if (!seg) continue; const k = p.length / 3; for (const s of cuts) { const [x, z, nx, nz] = at(s); for (const [o, y, v] of seg) { p.push(x + nx * o, y, z + nz * o); uv.push(s / 13, v); } } for (let i = 0; i < cuts.length - 1; i++) { const q = k + i * 2; ix.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); } }
    sweepRows.length = 0; const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); group.add(new T.Mesh(g, terrace));
  }
  const up = tiers[1], back = up.o + T2 * up.tread, top = up.y + T2 * up.rise;
  sweep([[end1, lift1], [end1, up.y - 0.4], [up.o, up.y - 1.15]], dark); sweep([[up.o - 0.02, up.y - 1.2], [up.o - 0.02, up.y - 0.1]], (() => { const t = bt.clone(); t.repeat.x = 13 / 18; boards.push(t); return new T.MeshBasicMaterial({ map: t, color: '#c9c9c9', side: T.DoubleSide }); })()).geometry.attributes.uv.array.forEach((v, i, a) => { if (i % 4 === 1) a[i] = 0; else if (i % 4 === 3) a[i] = 1; });
  sweep([[up.o, up.y - 0.1], [up.o, up.y + 0.55]], steel);
  sweep([[back, top - 0.5], [back, top + 5.2]], lit({ map: concourse(), emissive: '#ffffff', emissiveMap: concourse(true) })).geometry.attributes.uv.array.forEach((v, i, a) => { if (i % 4 === 1) a[i] = 0; else if (i % 4 === 3) a[i] = 1; }); // back wall with its lit walkway
  const edge = Math.max(up.o - 1, 6), ry = top + 6.5; sweep([[back + 0.6, top + 5.2], [edge + 7, ry], [edge, ry + 0.5]], lit({ color: '#6b7684', emissive: '#1b222d' })); sweep([[edge, ry + 0.5], [edge, ry - 0.5], [edge + 0.5, ry - 0.6]], lit({ color: '#cfd6de', roughness: 0.5 }));
  // Roof beams, and lamp banks along the edge.
  { const beam = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), steel, 400), lamp = new T.InstancedMesh(new T.BoxGeometry(1.9, 0.5, 0.35), new T.MeshBasicMaterial({ color: new T.Color(3.2, 3.3, 3.5) }), 200), m = new T.Matrix4(), q = new T.Quaternion(), a = new T.Vector3(), b = new T.Vector3(), z = new T.Vector3(0, 0, 1), sc = new T.Vector3(); let n = 0, l = 0;
    const bar3 = (r) => { const d = a.distanceTo(b); q.setFromUnitVectors(z, sc.copy(b).sub(a).normalize()); m.compose(a.clone().add(b).multiplyScalar(0.5), q, new T.Vector3(r, r, d)); if (n < 400) beam.setMatrixAt(n++, m); };
    for (let s = 3; s < LEN - 1; s += 6.5) { const [x, zz, nx, nz] = at(s), pt = (v, o, y) => v.set(x + nx * o, y, zz + nz * o); pt(a, edge + 0.3, ry - 0.1); pt(b, back, top + 4.9); bar3(0.28); pt(a, edge + 0.3, ry - 0.1); pt(b, (edge + back) / 2, ry - 2.1); bar3(0.16); pt(a, (edge + back) / 2, ry - 2.1); pt(b, back, top + 2.4); bar3(0.2); pt(a, (edge + back) / 2, ry - 2.1); pt(b, (edge + back) / 2 + 2, ry - 0.6); bar3(0.12); }
    for (let s = 2; s < LEN - 1; s += 3.2) { const [x, zz, nx, nz] = at(s); q.setFromAxisAngle(new T.Vector3(0, 1, 0), Math.atan2(-nx, -nz)); m.compose(new T.Vector3(x + nx * (edge - 0.2), ry - 0.15, zz + nz * (edge - 0.2)), q, new T.Vector3(1, 1, 1)); if (l < 200) lamp.setMatrixAt(l++, m); }
    beam.count = n; lamp.count = l; beam.frustumCulled = lamp.frustumCulled = false; group.add(beam, lamp); }
  // Glow round the lamps
  const [gc, gg] = canvas(128, 128), gr = gg.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(0.12, 'rgba(225,238,255,.4)'); gr.addColorStop(0.45, 'rgba(190,215,255,.09)'); gr.addColorStop(1, 'rgba(180,210,255,0)'); gg.fillStyle = gr; gg.fillRect(0, 0, 128, 128);
  const glow = new T.SpriteMaterial({ map: tex(gc), blending: T.AdditiveBlending, depthWrite: false, fog: false, opacity: 0.55 }); for (let s = 6; s < LEN; s += low ? 26 : 13) { const [x, z, nx, nz] = at(s), g = new T.Sprite(glow); g.scale.set(13, 9, 1); g.position.set(x + nx * (edge - 0.6), ry - 0.2, z + nz * (edge - 0.6)); group.add(g); }
  // Big screens in the far corners
  const st = screenTexture(home, away); for (const e of [-1, 1]) { const s = e < 0 ? side + arc / 2 : LEN - side - arc / 2, [x, z, nx, nz] = at(s), m = new T.Mesh(new T.BoxGeometry(9.5, 4.8, 0.4), [shell, shell, shell, shell, new T.MeshBasicMaterial({ map: st }), shell]); m.position.set(x + nx * (edge + 0.5), ry - 3.6, z + nz * (edge + 0.5)); m.rotation.y = Math.atan2(-nx, -nz); group.add(m); }

  // Spectators: pictures of modelled people that turn to face the camera, all drawn in one call.
  const seats = [], gap = low ? 0.68 : 0.54;
  tiers.forEach((t, ti) => { for (let r = 0; r < t.n; r++) { const o = t.o + (r + 0.62) * t.tread, y = t.y + r * t.rise; for (let s = 0.4 + Math.random() * 0.3; s < LEN - 0.3; s += gap) { const m = ((s % 13) + 13) % 13; if (Math.abs(m - 6.5) < 0.62 || Math.random() < (ti ? 0.07 : 0.035)) continue; const [x, z, nx, nz] = at(s + (Math.random() - 0.5) * 0.12); if (!closing && z + nz * o > near + 1) continue; seats.push([x + nx * o, y, z + nz * o, ti ? 0.5 - (r / t.n) * 0.2 : 0.72 - (r / t.n) * 0.34, s]); } } });
  const pit = []; for (let s = 2; s < LEN - 2; s += 1.6 + Math.random() * 3.4) { const [x, z, nx, nz] = at(s); pit.push([x - nx * 1.7, 0, z - nz * 1.7, 0.95, s]); } // stewards and photographers behind the boards
  const n = seats.length + pit.length, quad = new T.PlaneGeometry(1.4, 2.24).translate(0, 1.05, 0), geo = new T.InstancedBufferGeometry(); geo.index = quad.index; geo.setAttribute('position', quad.attributes.position); geo.setAttribute('uv', quad.attributes.uv);
  const pos = new Float32Array(n * 4), col = new Float32Array(n * 4), hh = home.kits.home, aa = away.kits.home, cc = new T.Color(), plain = ['#d9dbde', '#20262f', '#5c6673', '#7c2a2a', '#2f527a', '#b7a274', '#10141b', '#3f5a48'], block = (s) => !closing && s > side + arc + far * 0.86 && s < LEN - side * 0.45; // away fans keep to one corner
  [...seats, ...pit].forEach(([x, y, z, light, s], i) => { const r = Math.random(), crew = i >= seats.length; cc.set(crew ? (r < 0.6 ? '#e8e52a' : '#f0642a') : block(s) ? (r < 0.6 ? aa.shirt : r < 0.72 ? aa.shirt2 : plain[i % 8]) : r < 0.4 ? hh.shirt : r < 0.5 ? hh.shirt2 : plain[(Math.random() * 8) | 0]); cc.offsetHSL((Math.random() - 0.5) * 0.02, -0.14, (Math.random() - 0.62) * 0.14); pos.set([x, y, z, light * (0.72 + Math.random() * 0.4)], i * 4); col.set([cc.r, cc.g, cc.b, ((Math.random() * PEOPLE) | 0) + (crew ? 100 : 0)], i * 4); });
  geo.setAttribute('seat', new T.InstancedBufferAttribute(pos, 4)); geo.setAttribute('tint', new T.InstancedBufferAttribute(col, 4)); geo.instanceCount = n;
  const fans = new T.ShaderMaterial({ uniforms: { ...T.UniformsUtils.clone(T.UniformsLib.fog), people: { value: FANS }, shirts: { value: SHIRTS }, uT: u.time, uJ: u.joy, uW: u.wave, uG: u.glow }, fog: true,
    vertexShader: `attribute vec4 seat, tint; uniform float uT, uJ; uniform vec4 uW; uniform vec3 uG; varying vec2 vU; varying vec4 vC; varying float vL; varying vec3 vG;
      #include <fog_pars_vertex>
      void main() { // uW: a goal's x and z, how wild the fans are, seconds since. The eruption runs round the stands from the goal
        float gap = distance(seat.xz, uW.xy), erupt = uW.z * smoothstep(0.0, 0.35, uW.w - gap / 75.0); vG = uG * exp(-gap * gap / 700.0);
        float h = fract(sin(dot(seat.xz, vec2(12.9, 78.2))) * 43758.5), h2 = fract(h * 91.7), crew = step(50.0, tint.w), who = mod(tint.w, 100.0);
        float up = max(step(h, 0.05 + uJ * 1.05), step(0.1, erupt)) * (1.0 - crew), wild = max(step(0.55, uJ) * step(h2, uJ * 0.95 - 0.1), step(h2, erupt * 1.3)), beat = floor(uT * (2.0 + h2 * 2.0) + h * 9.0);
        float pose = crew > 0.5 ? 1.0 : up < 0.5 ? 0.0 : (wild > 0.5 && mod(beat, 4.0) < 2.6) ? 2.0 : 1.0;
        vec3 p = seat.xyz; p.y += pose < 0.5 ? 0.40 : 0.0; p.y += up * uJ * uJ * 0.26 * abs(sin(uT * (4.5 + h * 2.5) + h * 6.28)); p.y += (1.0 - crew) * erupt * 0.55 * abs(sin(uT * (6.0 + h * 2.5) + h * 6.28));
        vec2 to = normalize(cameraPosition.xz - p.xz); float sway = sin(uT * (0.7 + h2) + h * 20.0) * 0.02 * (1.0 + uJ);
        p.xz += vec2(to.y, -to.x) * (position.x + sway * position.y); p.y += position.y;
        vU = vec2((who + uv.x) / ${PEOPLE}.0, (${POSES - 1}.0 - pose + uv.y) / ${POSES}.0); vC = tint; vL = seat.w * (0.94 + 0.06 * sin(uT + h * 40.0));
        vec4 mvPosition = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform sampler2D people, shirts; varying vec2 vU; varying vec4 vC; varying float vL; varying vec3 vG;
      #include <fog_pars_fragment>
      void main() { vec4 t = texture2D(people, vU); if (t.a < 0.45) discard; float m = texture2D(shirts, vU).r; vec3 c = mix(t.rgb, vC.rgb * t.rgb * 1.6, m); gl_FragColor = vec4(c * (vL * 0.9 + vG), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }` });
  const crowd = new T.Mesh(geo, fans); crowd.frustumCulled = false; group.add(crowd);
  return { group, people: crowd, crowd: n, seats, tiers, edge, back, roof: ry };
  };
  const main = bowl(false); let fourth = null;

  return {
    group, stats: { crowd: main.crowd }, seats: main.seats,
    // Where the stands are, for a camera that must stay out of them: front line, corner sizes, rows and roof.
    shape: { x: x0, far: H / 2 + 3, farR: 9, near: sideEnd + closeR, nearR: closeR, tiers: main.tiers, edge: main.edge, back: main.back, roof: main.roof },
    empty() { main.people.visible = false; this.nobody = true; if (fourth) fourth.people.visible = false; }, // practice: nobody is watching
    fourthSide(on) { if (on && !fourth) { fourth = bowl(true); board(W - 1, 0, H / 2 - 0.4, Math.PI, 0.5, 0.95, 16, 0.85, fourth.group); } if (fourth) { fourth.group.visible = on; if (this.nobody) fourth.people.visible = false; } },
    update(dt, joy, hit, blast) {
      if (blast) { const t = blast.time.value; u.wave.value.set(blast.at.x, blast.at.z, blast.ending ? u.wave.value.z * Math.exp(-dt * 2) : t < 6 ? Math.min(1, blast.power) : 0, t); u.glow.value.copy(blast.colour).multiplyScalar(blast.lit * 0.8); }
      u.time.value += dt; u.joy.value += (joy - u.joy.value) * Math.min(1, dt * 3);
      boards.forEach((t) => { t.offset.x = (t.offset.x + dt * 0.012) % 1; });
      flags.forEach((f, i) => { f.rotation.y = Math.sin(u.time.value * 1.7 + i) * 0.4; });
      for (const e of [-1, 1]) {
        const q = nets[e], on = hit && hit.side === e ? hit : null; if (!on && !q.live) continue; q.live = !!on;
        const age = on ? on.age : 9, amp = on ? 0.5 * Math.exp(-age * 2.2) * Math.cos(age * 9) + 0.12 * Math.exp(-age * 0.7) : 0;
        for (let i = 0; i < q.pos.count; i++) { const z = q.rest[i * 3 + 2], y = q.rest[i * 3 + 1], r = on ? Math.exp(-((z - on.z) ** 2 + (y - on.y) ** 2) * 1.3) : 0; q.pos.setX(i, q.rest[i * 3] + e * amp * r); }
        q.pos.needsUpdate = true;
      }
    },
    dispose() { group.traverse((o) => { o.geometry?.dispose(); if (o.material) { for (const m of [o.material].flat()) { m.map?.dispose(); m.dispose(); } } }); marks.value.dispose(); group.removeFromParent(); },
  };
}

// Night sky, and soft reflections for skin, boots and ball.
export function makeSky(renderer) {
  // A photographed dusk sky (qwantani_moonrise_puresky, Poly Haven, CC0), darkened to night above the lamps.
  const g = new T.SphereGeometry(180, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), m = new T.MeshBasicMaterial({ map: SKY, color: '#5a6478', side: T.BackSide, depthWrite: false, fog: false });
  const sky = new T.Mesh(g, m);
  const env = new T.Scene(), room = new T.Mesh(new T.SphereGeometry(10, 16, 8), new T.MeshBasicMaterial({ color: '#26303c', side: T.BackSide })); env.add(room);
  const ground = new T.Mesh(new T.CircleGeometry(9, 16).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: '#2c4a22' })); ground.position.y = -1; env.add(ground);
  for (const [x, z] of [[-6, -5], [6, -5], [-6, 5], [6, 5]]) { const l = new T.Mesh(new T.SphereGeometry(1.1), new T.MeshBasicMaterial({ color: new T.Color(9, 9.4, 10) })); l.position.set(x, 5, z); env.add(l); }
  const gen = new T.PMREMGenerator(renderer), map = gen.fromScene(env, 0.05).texture; gen.dispose();
  return { sky, map };
}
