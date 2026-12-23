// The ground: pitch, goals, boards, stands, crowd and floodlights.
import * as T from '../../vendor/three.js';

const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const tex = (c, o = {}) => Object.assign(new T.CanvasTexture(c), { colorSpace: T.SRGBColorSpace, anisotropy: 8 }, o);

function pitchTexture(P, W, H, size) {
  const k = size / W, [c, g] = canvas(size, Math.round(H * k));
  const X = (m) => (m + W / 2) * k, Y = (m) => (m + H / 2) * k, L = P.length, B = P.width;
  g.fillStyle = '#3f7a2f'; g.fillRect(0, 0, c.width, c.height);
  const n = Math.round(L / 5.25 / 2) * 2, s = L / n;
  for (let i = -3; i < n + 3; i++) { g.fillStyle = i & 1 ? '#46853400' : '#3a7429'; if (!(i & 1)) g.fillRect(X(-L / 2 + i * s), 0, s * k + 1, c.height); }
  // Uneven growth and wear, strongest in the goalmouths.
  for (let i = 0; i < 700; i++) {
    const x = Math.random() * c.width, y = Math.random() * c.height, r = (0.4 + Math.random() * 2.2) * k, q = g.createRadialGradient(x, y, 0, x, y, r), a = 0.05 + Math.random() * 0.05;
    q.addColorStop(0, Math.random() < 0.5 ? `rgba(20,50,10,${a})` : `rgba(140,170,70,${a})`); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (const e of [-1, 1]) for (let i = 0; i < 26; i++) {
    const x = X(e * (L / 2 - Math.random() * 4)), y = Y((Math.random() - 0.5) * P.goalW * 1.2), r = (0.4 + Math.random()) * k, q = g.createRadialGradient(x, y, 0, x, y, r);
    q.addColorStop(0, 'rgba(120,105,60,.13)'); q.addColorStop(1, 'rgba(120,105,60,0)'); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  g.strokeStyle = 'rgba(246,250,240,.93)'; g.lineWidth = Math.max(2, 0.11 * k); g.fillStyle = g.strokeStyle;
  const rect = (x, y, w, h) => g.strokeRect(X(x), Y(y), w * k, h * k), arc = (x, y, r, a = 0, b = 7) => { g.beginPath(); g.arc(X(x), Y(y), r * k, a, b); g.stroke(); }, dot = (x, y) => { g.beginPath(); g.arc(X(x), Y(y), 0.14 * k, 0, 7); g.fill(); };
  rect(-L / 2, -B / 2, L, B); g.beginPath(); g.moveTo(X(0), Y(-B / 2)); g.lineTo(X(0), Y(B / 2)); g.stroke(); arc(0, 0, P.circle); dot(0, 0);
  for (const e of [-1, 1]) {
    rect(e < 0 ? -L / 2 : L / 2 - P.boxDepth, -P.boxHalf, P.boxDepth, P.boxHalf * 2);
    const six = P.boxDepth / 3, sh = P.goalW / 2 + six; rect(e < 0 ? -L / 2 : L / 2 - six, -sh, six, sh * 2);
    dot(e * (L / 2 - P.spot), 0);
    const over = Math.acos((P.boxDepth - P.spot) / P.circle); if (over) arc(e * (L / 2 - P.spot), 0, P.circle, e < 0 ? -over : Math.PI - over, e < 0 ? over : Math.PI + over);
    for (const z of [-1, 1]) arc((e * L) / 2, (z * B) / 2, 1, e < 0 ? (z < 0 ? 0 : -Math.PI / 2) : z < 0 ? Math.PI / 2 : Math.PI, e < 0 ? (z < 0 ? Math.PI / 2 : 0) : z < 0 ? Math.PI : Math.PI * 1.5);
  }
  return tex(c);
}

function grassDetail() {
  const [c, g] = canvas(256, 256); g.fillStyle = '#808080'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 5200; i++) { const v = 70 + Math.random() * 120; g.strokeStyle = `rgba(${v},${v},${v * 0.85},.5)`; g.lineWidth = 0.8 + Math.random(); const x = Math.random() * 256, y = Math.random() * 256; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (Math.random() - 0.5) * 5, y - 3 - Math.random() * 7); g.stroke(); }
  return Object.assign(new T.CanvasTexture(c), { wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping, anisotropy: 8 });
}

function netTexture() {
  const [c, g] = canvas(64, 64); g.clearRect(0, 0, 64, 64); g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 5; g.strokeRect(0, 0, 64, 64);
  return Object.assign(new T.CanvasTexture(c), { wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping, anisotropy: 4 });
}

function boardTexture(home, away) {
  const [c, g] = canvas(2048, 128), items = [['ComPete', '#10182c', '#f2c230'], [home.name, home.kits.home.shirt, home.kits.home.number], ['PLAY FAIR', '#0c5b3a', '#ffffff'], [away.name, away.kits.home.shirt, away.kits.home.number]];
  items.forEach(([t, bg, fg], i) => { g.fillStyle = bg; g.fillRect(i * 512, 0, 512, 128); g.fillStyle = fg; g.font = '900 72px "Arial Narrow", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t.toUpperCase(), i * 512 + 256, 68, 460); });
  return tex(c, { wrapS: T.RepeatWrapping });
}

export function makeStadium(P, home, away, quality) {
  const group = new T.Group(), W = P.length + 14, H = P.width + 12, u = { time: { value: 0 }, joy: { value: 0 } };
  // Pitch
  const mat = new T.MeshStandardMaterial({ map: pitchTexture(P, W, H, quality === 'low' ? 2048 : P.length > 80 ? 4096 : 2560), roughness: 0.95, envMapIntensity: 0.25 });
  const detail = { value: grassDetail() };
  mat.onBeforeCompile = (s) => {
    s.uniforms.grass = detail;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = position.xz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vG; uniform sampler2D grass;')
      .replace('#include <map_fragment>', '#include <map_fragment>\nfloat gd = texture2D(grass, vG * 0.8).g * 0.65 + texture2D(grass, vG * 0.21 + 0.3).g * 0.35; diffuseColor.rgb *= (0.45 + gd * 0.9) * vec3(0.86, 0.74, 0.78);');
  };
  const pitch = new T.Mesh(new T.PlaneGeometry(W, H).rotateX(-Math.PI / 2), mat); pitch.receiveShadow = true; group.add(pitch);
  const apron = new T.Mesh(new T.PlaneGeometry(W + 80, H + 80).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ color: '#23272e', roughness: 1 })); apron.position.y = -0.03; group.add(apron);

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
  const bt = boardTexture(home, away), boards = [];
  const board = (len, x, z, ry) => { const t = bt.clone(); t.repeat.x = len / 16; const m = new T.Mesh(new T.BoxGeometry(len, 0.95, 0.12), new T.MeshStandardMaterial({ map: t, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 0.42, roughness: 0.5 })); m.position.set(x, 0.47, z); m.rotation.y = ry; group.add(m); boards.push(t); };
  board(W - 1, 0, -H / 2 + 0.4, 0); board(H - 6, -W / 2 + 0.4, -1, Math.PI / 2); board(H - 6, W / 2 - 0.4, -1, -Math.PI / 2);

  // Stands and crowd. The camera sits on the near side, so that side stays open.
  const concrete = new T.MeshStandardMaterial({ color: '#4a515c', roughness: 1 }), dark = new T.MeshStandardMaterial({ color: '#1b2029', roughness: 1 }), seats = [];
  const rows = quality === 'low' ? 11 : 17, rise = 0.55, tread = 0.85;
  const stand = (len, x, z, ry) => {
    const s = new T.Group(); s.position.set(x, 0, z); s.rotation.y = ry;
    const step = new T.InstancedMesh(new T.BoxGeometry(len, rise, tread), concrete, rows), mt = new T.Matrix4();
    for (let r = 0; r < rows; r++) step.setMatrixAt(r, mt.makeTranslation(0, 1.1 + r * rise, -r * tread));
    s.add(step);
    const face = new T.Mesh(new T.BoxGeometry(len, 1.2, 0.2), dark); face.position.set(0, 0.6, 0.45); s.add(face);
    const wall = new T.Mesh(new T.BoxGeometry(len, 5, 0.4), dark); wall.position.set(0, 1.1 + rows * rise + 2, -rows * tread - 0.4); s.add(wall);
    const roof = new T.Mesh(new T.BoxGeometry(len + 2, 0.35, rows * tread * 0.8), dark); roof.position.set(0, rows * rise + 6.2, -rows * tread * 0.66); roof.rotation.x = 0.06; s.add(roof);
    const strip = new T.Mesh(new T.BoxGeometry(len, 0.16, 0.16), new T.MeshBasicMaterial({ color: '#dfeaff' })); strip.position.set(0, rows * rise + 5.7, -rows * tread * 0.28); s.add(strip);
    group.add(s); s.updateMatrixWorld();
    const gap = quality === 'low' ? 0.95 : 0.62;
    for (let r = 0; r < rows; r++) for (let q = -len / 2 + 0.5; q < len / 2 - 0.4; q += gap) {
      if (Math.abs(((q + len / 2) % 13) - 6.5) < 0.5 || Math.random() < 0.07) continue; // aisles and empty seats
      seats.push(new T.Vector3(q + (Math.random() - 0.5) * 0.14, 1.1 + r * rise + 0.27, -r * tread + 0.05).applyMatrix4(s.matrixWorld), ry);
    }
  };
  stand(W + 4, 0, -H / 2 - 1.6, 0); stand(H + 1, -W / 2 - 1.8, -1, Math.PI / 2); stand(H + 1, W / 2 + 1.8, -1, -Math.PI / 2);
  // A spectator: body, head and two arms, about 40 triangles, all drawn in one call.
  const body = new T.CapsuleGeometry(0.19, 0.34, 2, 5).translate(0, 0.34, 0), head = new T.IcosahedronGeometry(0.12, 0).translate(0, 0.78, 0);
  const paint = (g, v) => { const n = g.index ? g.toNonIndexed() : g; n.setAttribute('part', new T.BufferAttribute(new Float32Array(n.attributes.position.count).fill(v), 1)); return n; };
  const fan = T.mergeGeometries([paint(body, 0), paint(head, 1)]);
  const fm = new T.MeshLambertMaterial();
  fm.onBeforeCompile = (s) => {
    s.uniforms.uT = u.time; s.uniforms.uJ = u.joy;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float part; attribute vec3 face; uniform float uT, uJ; varying float vP; varying vec3 vF;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = part; vF = face; float h = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9, 78.2))) * 43758.5); transformed.y += (0.02 + uJ * 0.34 * step(h, 0.35 + uJ * 0.6)) * abs(sin(uT * (2.2 + h * 1.5 + uJ * 3.5) + h * 6.28)); transformed.x += sin(uT * 0.8 + h * 20.0) * 0.03;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vP; varying vec3 vF;').replace('#include <color_fragment>', '#include <color_fragment>\nif (vP > 0.5) diffuseColor.rgb = vF;');
  };
  const n = seats.length / 2, crowd = new T.InstancedMesh(fan, fm, n), faces = new Float32Array(n * 3), mt = new T.Matrix4(), col = new T.Color(), h = home.kits.home, a = away.kits.home;
  const skins = ['#e8bf9f', '#d6a27c', '#a87250', '#6b442e', '#f0cbb2'].map((x) => new T.Color(x)), plain = ['#d8dade', '#2a3142', '#6d7788', '#8a2f2f', '#2f5d8a', '#c9b27a'];
  for (let i = 0; i < n; i++) {
    const p = seats[i * 2]; mt.makeRotationY(seats[i * 2 + 1]).setPosition(p); crowd.setMatrixAt(i, mt);
    const awayEnd = p.x > P.length * 0.36 && p.z < 0, r = Math.random();
    col.set(awayEnd ? (r < 0.75 ? a.shirt : plain[i % 6]) : r < 0.42 ? h.shirt : r < 0.55 ? h.shirt2 : plain[i % 6]); col.offsetHSL(0, 0, (Math.random() - 0.5) * 0.1); col.multiplyScalar(0.72);
    crowd.setColorAt(i, col); const f = skins[(Math.random() * 5) | 0]; faces.set([f.r * 0.8, f.g * 0.8, f.b * 0.8], i * 3);
  }
  fan.setAttribute('face', new T.InstancedBufferAttribute(faces, 3)); crowd.frustumCulled = false; group.add(crowd);

  // Floodlights
  const [gc, gg] = canvas(128, 128), gr = gg.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.2, 'rgba(225,238,255,.55)'); gr.addColorStop(1, 'rgba(180,210,255,0)'); gg.fillStyle = gr; gg.fillRect(0, 0, 128, 128);
  const glow = new T.SpriteMaterial({ map: tex(gc), blending: T.AdditiveBlending, depthWrite: false, fog: false });
  for (const x of [-1, 1]) { const px = x * (W / 2 + 12), pz = -H / 2 - 12; const pole = new T.Mesh(new T.CylinderGeometry(0.3, 0.45, 27, 8), dark); pole.position.set(px, 13.5, pz); group.add(pole); const s = new T.Sprite(glow); s.scale.setScalar(17); s.position.set(px, 27, pz); group.add(s); }

  return {
    group, stats: { crowd: n },
    update(dt, joy, hit) {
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
    dispose() { group.traverse((o) => { o.geometry?.dispose(); if (o.material) { o.material.map?.dispose(); o.material.dispose(); } }); detail.value.dispose(); group.removeFromParent(); },
  };
}

// Night sky, and soft reflections for skin, boots and ball.
export function makeSky(renderer) {
  const g = new T.SphereGeometry(180, 24, 12), m = new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec3 d; void main(){ float h = clamp(d.y, 0.0, 1.0); vec3 c = mix(vec3(0.16, 0.23, 0.38), vec3(0.012, 0.022, 0.06), pow(h, 0.45)); gl_FragColor = vec4(c, 1.0); }' });
  const sky = new T.Mesh(g, m);
  const env = new T.Scene(), room = new T.Mesh(new T.SphereGeometry(10, 16, 8), new T.MeshBasicMaterial({ color: '#26303c', side: T.BackSide })); env.add(room);
  const ground = new T.Mesh(new T.CircleGeometry(9, 16).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: '#2c4a22' })); ground.position.y = -1; env.add(ground);
  for (const [x, z] of [[-6, -5], [6, -5], [-6, 5], [6, 5]]) { const l = new T.Mesh(new T.SphereGeometry(1.1), new T.MeshBasicMaterial({ color: new T.Color(9, 9.4, 10) })); l.position.set(x, 5, z); env.add(l); }
  const gen = new T.PMREMGenerator(renderer), map = gen.fromScene(env, 0.05).texture; gen.dispose();
  return { sky, map };
}
