// Arcade mode's extras: glass walls with neon rails, a dark court, fire, trails, dust and confetti.
// view.js makes one of these when match.arcade is true. It only reads the match.
import * as T from '../../vendor/three.js';

const MAX = 700, rand = (a, b) => a + Math.random() * (b - a);
const HOME = new T.Color('#19d3ff'), AWAY = new T.Color('#ff3d9a');

// Points round the inside of the walls, starting at the near side.
function outline(P, grow = 0) {
  const X = P.length / 2 + grow, Z = P.width / 2 + grow, C = P.corner + grow, out = [];
  for (const [cx, cz, a0] of [[X - C, Z - C, 0], [-X + C, Z - C, 1], [-X + C, -Z + C, 2], [X - C, -Z + C, 3]]) for (let k = 0; k <= 8; k++) { const a = (a0 + k / 8) * Math.PI / 2; out.push([cx + Math.cos(a) * C, cz + Math.sin(a) * C]); }
  out.push(out[0]);
  return out;
}

// A strip standing on the outline between two heights, left open at the goal mouths below the bar.
// It drops low on the near side, where the camera looks in.
function strip(P, y0, y1, gaps, colour) {
  const o = outline(P), pos = [], col = [], c = new T.Color(), g = P.goalW / 2 + 0.06;
  const dip = (p) => 1 - 0.75 * Math.min(1, Math.max(0, (p[1] - P.width / 2 + P.corner) / P.corner)), at = (p, y) => (y > 1 ? y * dip(p) : y);
  const quad = (a, b) => {
    for (const [p, y] of [[a, at(a, y0)], [b, at(b, y0)], [b, at(b, y1)], [a, at(a, y0)], [b, at(b, y1)], [a, at(a, y1)]]) { pos.push(p[0], y, p[1]); c.copy(p[0] < 0 ? HOME : AWAY); if (!colour) c.set('#ffffff'); col.push(c.r, c.g, c.b); }
  };
  for (let i = 1; i < o.length; i++) {
    const a = o[i - 1], b = o[i], end = Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) > 5, long = Math.abs(a[1] - b[1]) < 1e-6 && Math.abs(a[0] - b[0]) > 5;
    if (end && gaps) { const s = Math.sign(b[1] - a[1]); quad(a, [a[0], -s * g]); quad([a[0], s * g], b); } else if (long) { quad(a, [0, a[1]]); quad([0, a[1]], b); } else quad(a, b);
  }
  const G = new T.BufferGeometry(); G.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); G.setAttribute('color', new T.Float32BufferAttribute(col, 3));
  return G;
}

function courtTexture(P) {
  // Covers the grass out to the boards; dark outside the walls.
  const k = 32, c = document.createElement('canvas'), mx = 7 * k, mz = 6 * k, W = P.length * k, H = P.width * k; c.width = W + mx * 2; c.height = H + mz * 2; const g = c.getContext('2d');
  g.fillStyle = 'rgba(12,9,32,.97)'; g.fillRect(0, 0, c.width, c.height); g.translate(mx, mz); g.save(); g.beginPath(); g.roundRect(0, 0, W, H, P.corner * k); g.clip();
  const bg = g.createLinearGradient(0, 0, W, 0); bg.addColorStop(0, 'rgba(6,42,92,.97)'); bg.addColorStop(0.5, 'rgba(26,18,74,.96)'); bg.addColorStop(1, 'rgba(92,10,72,.97)'); g.fillStyle = bg; g.clearRect(0, 0, W, H); g.fillRect(0, 0, W, H);
  g.globalAlpha = 0.07; g.fillStyle = '#ffffff'; for (let i = -10; i < 24; i += 2) { g.beginPath(); g.moveTo(i * 2.2 * k, 0); g.lineTo((i + 1) * 2.2 * k, 0); g.lineTo((i + 1) * 2.2 * k + H * 0.5, H); g.lineTo(i * 2.2 * k + H * 0.5, H); g.fill(); }
  g.globalAlpha = 1; g.lineWidth = 0.14 * k; g.shadowBlur = 0.6 * k;
  const line = (col, f) => { g.strokeStyle = '#f4fbff'; g.shadowColor = col; g.beginPath(); f(); g.stroke(); g.stroke(); };
  line('#a78bff', () => { g.moveTo(W / 2, 0); g.lineTo(W / 2, H); }); line('#a78bff', () => g.arc(W / 2, H / 2, P.circle * k, 0, 7));
  for (const [x, col] of [[0, '#19d3ff'], [W, '#ff3d9a']]) line(col, () => { const s = x ? -1 : 1; g.moveTo(x, H / 2 - P.boxHalf * k); g.lineTo(x + s * P.boxDepth * k, H / 2 - P.boxHalf * k); g.lineTo(x + s * P.boxDepth * k, H / 2 + P.boxHalf * k); g.lineTo(x, H / 2 + P.boxHalf * k); });
  g.shadowBlur = 0; g.fillStyle = 'rgba(255,255,255,.2)'; g.font = `italic 900 ${3.1 * k}px "Arial Black", Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('ComPete', W / 2, H / 2);
  g.restore();
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t;
}

export class Arcade {
  constructor(scene, P) {
    const g = (this.group = new T.Group()); scene.add(g); this.P = P;
    const court = new T.Mesh(new T.PlaneGeometry(P.length + 14, P.width + 12).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ map: courtTexture(P), transparent: true, roughness: 0.55, envMapIntensity: 0.5, depthWrite: false })); court.position.y = 0.012; court.receiveShadow = true; court.renderOrder = -1; g.add(court);
    const H = 2.9, glass = new T.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.1, roughness: 0.08, metalness: 0.1, side: T.DoubleSide, depthWrite: false });
    const neon = (this.neon = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide, toneMapped: false }));
    g.add(new T.Mesh(strip(P, 0, H, true, true), glass), new T.Mesh(strip(P, 0, 0.12, true, true), neon), new T.Mesh(strip(P, H, H + 0.09, false, true), neon));
    const mouth = new T.PlaneGeometry(P.goalW, H - P.goalH).rotateY(Math.PI / 2); for (const e of [-1, 1]) { const m = new T.Mesh(mouth, new T.MeshBasicMaterial({ color: e < 0 ? HOME : AWAY, transparent: true, opacity: 0.12, side: T.DoubleSide, depthWrite: false })); m.position.set(e * P.length / 2, (H + P.goalH) / 2, 0); g.add(m); }
    scene.fog?.color.set('#221440');

    // One cloud of glowing specks does the fire, sparks, dust and confetti in a single draw call.
    const G = (this.geo = new T.BufferGeometry()); this.pos = new Float32Array(MAX * 3); this.col = new Float32Array(MAX * 4); this.size = new Float32Array(MAX);
    G.setAttribute('position', new T.BufferAttribute(this.pos, 3)); G.setAttribute('tint', new T.BufferAttribute(this.col, 4)); G.setAttribute('size', new T.BufferAttribute(this.size, 1));
    this.mat = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, uniforms: { px: { value: 900 } },
      vertexShader: 'attribute vec4 tint; attribute float size; uniform float px; varying vec4 c; void main(){ c = tint; vec4 q = modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * px / -q.z; gl_Position = projectionMatrix * q; }',
      // tint.a is how solid it is: 0 only adds light, 1 covers what is behind.
      fragmentShader: 'varying vec4 c; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float k = smoothstep(1.0, 0.05, d); gl_FragColor = vec4(c.rgb * k, c.a * k); }' });
    const pts = new T.Points(G, this.mat); pts.frustumCulled = false; pts.renderOrder = 5; g.add(pts);
    this.p = Array.from({ length: MAX }, () => ({ life: 0 })); this.next = 0;
    this.light = new T.PointLight('#ff8a2a', 0, 9, 1.6); g.add(this.light);
    this.waves = [0, 1, 2].map(() => { const m = new T.Mesh(new T.RingGeometry(0.8, 1, 40).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false })); m.position.y = 0.05; m.userData.t = 9; g.add(m); return m; }); this.wave = 0;
    this.t = 0; this.last = new T.Vector3(); this.seen = false; this.flash = 0;
  }

  add(x, y, z, vx, vy, vz, o) { const q = this.p[this.next]; this.next = (this.next + 1) % MAX; Object.assign(q, { x, y, z, vx, vy, vz, grow: 0, fall: 0, slow: 1.5, solid: 0 }, o); q.max = q.life; }
  ring(x, z, colour) { const w = this.waves[this.wave++ % 3]; w.position.x = x; w.position.z = z; w.material.color.set(colour); w.userData.t = 0; }

  onEvents(ev, m, colours) {
    for (const e of ev) {
      const p = m.players[e.p], q = m.players[e.on];
      if (e.type === 'smash') { this.ring(q.x, q.z, '#ffe27a'); for (let i = 0; i < 34; i++) { const a = rand(0, 6.28), s = rand(2, 8); this.add(q.x, rand(0.2, 1.3), q.z, Math.cos(a) * s, rand(0.5, 5), Math.sin(a) * s, { life: rand(0.25, 0.6), r: 1, g: rand(0.6, 0.95), b: 0.3, s: rand(0.08, 0.2), fall: 9 }); } this.dust(q.x, q.z, 14); }
      if (e.type === 'super') { this.ring(p.x, p.z, '#ffffff'); for (let i = 0; i < 26; i++) { const a = rand(0, 6.28); this.add(m.ball.x, m.ball.y, m.ball.z, Math.cos(a) * 5, rand(0, 4), Math.sin(a) * 5, { life: 0.35, r: 0.6, g: 0.85, b: 1, s: 0.2 }); } }
      if (e.type === 'overhead') { this.ring(p.x, p.z, '#b79bff'); this.dust(p.x, p.z, 8); }
      if (e.type === 'fire') { this.ring(m.ball.x, m.ball.z, '#ff7a1a'); this.flash = 1; }
      if (e.type === 'wall') { const n = Math.min(16, e.power); for (let i = 0; i < n; i++) this.add(e.x, e.y, e.z, rand(-3, 3), rand(-1, 4), rand(-3, 3), { life: 0.4, r: 0.7, g: 0.8, b: 1, s: 0.1, fall: 6 }); }
      if (e.type === 'goal') { const X = Math.sign(m.ball.x) * this.P.length / 2, c = colours[e.team], cs = c.map((k) => new T.Color(k)); for (let i = 0; i < 190; i++) { const k = cs[i % cs.length]; this.add(X, rand(0.5, 3), rand(-3, 3), -Math.sign(X) * rand(1, 13), rand(3, 11), rand(-8, 8), { life: rand(1.4, 3), r: k.r, g: k.g, b: k.b, s: rand(0.1, 0.2), fall: 5, slow: 1.3, solid: 0.9 }); } this.flash = 1; }
    }
  }
  dust(x, z, n) { for (let i = 0; i < n; i++) this.add(x + rand(-0.4, 0.4), 0.15, z + rand(-0.4, 0.4), rand(-2.5, 2.5), rand(0.3, 1.6), rand(-2.5, 2.5), { life: rand(0.4, 0.9), r: 0.2, g: 0.19, b: 0.26, s: 0.35, grow: 1.2, solid: 0.25 }); }

  update(dt, m, ball, height, fov) {
    this.t += dt; this.mat.uniforms.px.value = height / 2 / Math.tan((fov * Math.PI) / 360);
    const b = ball, from = this.last, burn = m.fire >= 0, fast = m.ball.owner < 0 && m.ball.shot && Math.hypot(m.ball.vx, m.ball.vz) > 14;
    if (dt > 0) {
      const gap = from.distanceTo(b), n = gap > 6 ? 0 : 1;
      if (n && burn) for (let i = 0; i < 7; i++) { const f = Math.random(), hot = Math.random(); this.add(from.x + (b.x - from.x) * f + rand(-0.09, 0.09), from.y + (b.y - from.y) * f + rand(-0.06, 0.1), from.z + (b.z - from.z) * f + rand(-0.09, 0.09), rand(-0.5, 0.5), rand(0.7, 2.6), rand(-0.5, 0.5), { life: rand(0.18, 0.55), r: 1, g: 0.22 + hot * 0.4, b: 0.04 + hot * 0.08, s: rand(0.22, 0.46), grow: -0.5 }); }
      if (n && fast) { const c = m.ball.hot === 2 ? [0.35, 0.7, 1] : m.ball.over ? [0.75, 0.45, 1] : [0.35, 0.38, 0.45]; for (let i = 0; i < 8; i++) { const f = i / 8; this.add(from.x + (b.x - from.x) * f, from.y + (b.y - from.y) * f, from.z + (b.z - from.z) * f, 0, 0, 0, { life: 0.32, r: c[0] * 0.5, g: c[1] * 0.5, b: c[2] * 0.5, s: 0.26, grow: -0.6 }); } }
      // Turbo leaves a little shimmer at the heels.
      for (const p of m.players) if (p.sprint && !p.gk && p.stamina > 0.02 && Math.hypot(p.vx, p.vz) > 8 && Math.random() < dt * 34) this.add(p.x, rand(0.05, 0.5), p.z, -p.vx * 0.12, rand(0, 0.6), -p.vz * 0.12, { life: 0.3, r: p.hot ? 0.9 : 0.16, g: p.hot ? 0.35 : 0.34, b: p.hot ? 0.05 : 0.5, s: 0.24, grow: 0.3 });
    }
    from.copy(b);
    for (let i = 0; i < MAX; i++) {
      const q = this.p[i], j = i * 3, k = i * 4;
      if (q.life <= 0) { this.size[i] = 0; continue; }
      q.life -= dt; const d = Math.exp(-q.slow * dt); q.vx *= d; q.vz *= d; q.vy = q.vy * d - q.fall * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; if (q.y < 0.03) { q.y = 0.03; q.vy = 0; }
      const f = Math.max(0, q.life / q.max), a = q.solid ? Math.min(1, f * 3) : f;
      this.pos[j] = q.x; this.pos[j + 1] = q.y; this.pos[j + 2] = q.z; this.col[k] = q.r * a; this.col[k + 1] = q.g * a; this.col[k + 2] = q.b * a; this.col[k + 3] = q.solid * a; this.size[i] = Math.max(0, q.s + q.grow * (1 - f) * q.s);
    }
    for (const a of ['position', 'tint', 'size']) this.geo.attributes[a].needsUpdate = true;
    for (const w of this.waves) { w.userData.t += dt; const t = w.userData.t / 0.45; w.visible = t < 1; if (t < 1) { w.scale.setScalar(0.4 + t * 3.2); w.material.opacity = (1 - t) * 0.9; } }
    this.flash = Math.max(0, this.flash - dt * 1.4);
    this.light.intensity = burn ? 26 + Math.sin(this.t * 31) * 6 + Math.sin(this.t * 17) * 5 : 0; this.light.position.set(b.x, b.y + 0.5, b.z);
    const glow = 0.9 + Math.sin(this.t * 2.4) * 0.1 + this.flash * (1 + Math.sin(this.t * 40)); this.neon.color.setScalar(glow);
  }
  dispose() { this.group.traverse((o) => { o.geometry?.dispose(); if (o.material) { o.material.map?.dispose(); o.material.dispose(); } }); this.group.removeFromParent(); }
}
