// Ridiculous Mode's looks: the rocket, the banana, the meteor, the burning ball and its hole in the net, the Moon and the eight arms,
// and the cameras that follow them. view.js makes one of these when match.wild is true. What happens is decided in sim/powers.js.
// It draws from a small plain copy of the match (look), so that a replay can be drawn in the same way.
import * as T from '../../vendor/three.js';
import { FLIGHT, moonAt, moonStage, WILD } from '../sim/index.js';
import { Specks } from './specks.js';

const rand = (a, b) => a + Math.random() * (b - a), clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
const UP = new T.Vector3(0, 1, 0), AHEAD = new T.Vector3(0, 0, 1);
const paint = (color, o) => new T.MeshStandardMaterial({ color, roughness: 0.45, envMapIntensity: 0.7, ...o });

function rocket() { // flies along +z
  const g = new T.Group(), red = paint('#e2231a'), white = paint('#f7f7f2'), add = (geo, m, z = 0) => { const q = new T.Mesh(geo, m); q.position.z = z; q.castShadow = true; g.add(q); return q; };
  add(new T.CylinderGeometry(0.24, 0.2, 0.95, 20).rotateX(Math.PI / 2), white); add(new T.CylinderGeometry(0.255, 0.255, 0.12, 20).rotateX(Math.PI / 2), red, 0.2);
  add(new T.SphereGeometry(0.24, 20, 14).scale(1, 1, 2), red, 0.47); add(new T.CylinderGeometry(0.13, 0.2, 0.16, 16).rotateX(Math.PI / 2), paint('#3b4048'), -0.54);
  const fin = new T.Shape([new T.Vector2(0.17, 0.05), new T.Vector2(0.52, -0.32), new T.Vector2(0.52, -0.56), new T.Vector2(0.17, -0.42)]);
  for (let i = 0; i < 4; i++) add(new T.ExtrudeGeometry(fin, { depth: 0.05, bevelEnabled: false }).translate(0, 0, -0.025).rotateX(Math.PI / 2).rotateZ((i * Math.PI) / 2 + Math.PI / 4), red);
  for (const s of [-1, 1]) { const w = add(new T.SphereGeometry(0.09, 14, 10), paint('#2f8df0', { roughness: 0.1 }), 0.02); w.position.x = s * 0.17; w.position.y = 0.09; }
  const fire = add(new T.ConeGeometry(0.17, 0.95, 14, 1, true).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: new T.Color(3, 1.3, 0.25), transparent: true, opacity: 0.9, side: T.DoubleSide, depthWrite: false }), -1.08); fire.castShadow = false; g.userData.fire = fire;
  g.scale.setScalar(1.25); return g;
}
function banana() {
  const n = 22, geo = new T.TorusGeometry(0.62, 0.15, 10, n, 2.3), p = geo.attributes.position, c = new Float32Array(p.count * 3), ends = new T.Color('#5a3d16'), skin = new T.Color('#ffd21f'), k = new T.Color();
  for (let i = 0; i < p.count; i++) { const u = (i % (n + 1)) / n, thin = 0.18 + 0.82 * Math.pow(Math.sin(Math.PI * clamp(u, 0.03, 0.97)), 0.55), a = u * 2.3, x = Math.cos(a) * 0.62, y = Math.sin(a) * 0.62; p.setXYZ(i, x + (p.getX(i) - x) * thin, y + (p.getY(i) - y) * thin, p.getZ(i) * thin); k.copy(skin).lerp(ends, u < 0.05 || u > 0.94 ? 1 : 0); k.toArray(c, i * 3); }
  geo.setAttribute('color', new T.BufferAttribute(c, 3)); geo.rotateZ(Math.PI / 2 - 1.15).translate(0, -0.45, 0).rotateX(Math.PI / 2); geo.computeVertexNormals(); const m = new T.Mesh(geo, paint('#ffffff', { vertexColors: true })); m.castShadow = true; return m;
}
function meteor() {
  const geo = new T.IcosahedronGeometry(0.55, 3), p = geo.attributes.position, v = new T.Vector3(), c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const n = Math.sin(v.x * 9 + v.y * 5) * Math.sin(v.y * 8 + v.z * 7) * Math.sin(v.z * 10 - v.x * 4), hot = n < -0.05; v.multiplyScalar(1 + n * 0.22); p.setXYZ(i, v.x, v.y, v.z); c.set(hot ? [3.2, 1.1, 0.15] : [0.3, 0.16, 0.1], i * 3); }
  geo.setAttribute('color', new T.BufferAttribute(c, 3)); return new T.Mesh(geo, new T.MeshBasicMaterial({ vertexColors: true }));
}
function moon() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d'); g.fillStyle = '#d9d5c6'; g.fillRect(0, 0, 1024, 512);
  let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 26; i++) { g.fillStyle = 'rgba(150,148,142,.22)'; g.beginPath(); g.ellipse(r() * 1024, 90 + r() * 330, 40 + r() * 90, 25 + r() * 50, r() * 3, 0, 7); g.fill(); }
  for (let i = 0; i < 120; i++) { const x = r() * 1024, y = 40 + r() * 430, q = 4 + r() ** 3 * 34; g.fillStyle = '#b3afa2'; g.beginPath(); g.arc(x, y, q, 0, 7); g.fill(); g.fillStyle = '#9b978b'; g.beginPath(); g.arc(x - q * 0.14, y - q * 0.14, q * 0.78, 0, 7); g.fill(); g.strokeStyle = '#f2efe4'; g.lineWidth = Math.max(1, q * 0.13); g.beginPath(); g.arc(x, y, q, 0.2, 1.9); g.stroke(); }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = T.RepeatWrapping;
  const m = new T.Mesh(new T.SphereGeometry(FLIGHT.moon.size, 48, 32), new T.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: '#ffffff', emissiveIntensity: 0.35, roughness: 1, envMapIntensity: 0, fog: false })); m.visible = false; return m;
}

// Eight long arms with gloves, from the goalkeeper's shoulders. Two draw calls.
const ARMS = 8, JOINTS = 14;
class Arms {
  constructor(group, sleeve) {
    const n = ARMS * JOINTS; this.tube = new T.InstancedMesh(new T.CapsuleGeometry(0.075, 1, 4, 10), paint(sleeve), n);
    const hand = new T.SphereGeometry(0.13, 12, 10); this.hands = new T.InstancedMesh(hand, paint('#f4f6f8'), ARMS * 5); // a palm and four fingers
    for (const m of [this.tube, this.hands]) { m.frustumCulled = false; m.castShadow = true; m.visible = false; group.add(m); }
    this.tips = Array.from({ length: ARMS }, () => new T.Vector3()); this.new = true;
  }
  hide() { this.tube.visible = this.hands.visible = false; this.new = true; }
  update(dt, o, body, ball, clock) {
    const yaw = body.group.rotation.y, side = _s.set(Math.cos(yaw), 0, -Math.sin(yaw)), front = _f.set(Math.sin(yaw), 0, Math.cos(yaw)), size = body.size ?? 1;
    body.bones.chest.getWorldPosition(_c); _c.y += 0.12 * size; const out = clamp(o.t / 0.22, 0, 1) * clamp((WILD.octo.time - o.t) / 0.4, 0, 1), near = o.got ? 1 : clamp(1 - (_c.distanceTo(ball) - 2) / 7, 0, 1);
    this.tube.visible = this.hands.visible = out > 0.01; if (out <= 0.01) return; let k = 0, h = 0;
    for (let i = 0; i < ARMS; i++) {
      const w = i < 4 ? 1 : -1, j = i % 4, a = [-0.45, 0.12, 0.66, 1.2][j] + Math.sin(clock * 5 + i * 1.7) * 0.13, len = (2.3 + 0.25 * Math.sin(clock * 3 + i)) * size;
      const rest = _r.copy(_c).addScaledVector(side, w * Math.cos(a) * len).addScaledVector(UP, Math.sin(a) * len).addScaledVector(front, 0.55); rest.y = Math.max(0.2, rest.y);
      // Two arms go for the ball, all of them once it is caught.
      const mine = o.got || (ball.z - _c.z) * side.z * w + (ball.x - _c.x) * side.x * w > -0.2; if (mine) { const q = i * 2.4; rest.lerp(_q.copy(ball).addScaledVector(side, Math.cos(q) * 0.17).addScaledVector(UP, Math.sin(q) * 0.17), near * (o.got || j === 1 || j === 2 ? 1 : 0.35)); }
      const tip = this.tips[i]; if (this.new) tip.copy(_c); tip.lerp(rest, 1 - Math.exp(-dt * (near > 0.4 ? 26 : 12))); if (dt === 0 && this.new) tip.copy(rest);
      const from = _a.copy(_c).addScaledVector(side, w * 0.16 * size), mid = _m.copy(from).add(tip).multiplyScalar(0.5).addScaledVector(UP, 0.28 * (j - 1)).addScaledVector(side, w * 0.35).addScaledVector(front, 0.25); let was = _p.copy(from);
      for (let n = 1; n <= JOINTS; n++) {
        const u = (n / JOINTS) * out, v = 1 - u, p = _b.set(0, 0, 0).addScaledVector(from, v * v).addScaledVector(mid, 2 * u * v).addScaledVector(tip, u * u), wave = Math.sin(clock * 7 - n * 0.8 + i) * 0.05 * Math.sin(Math.PI * u); p.y += wave;
        _d.copy(p).sub(was); const L = _d.length() || 1e-4; _t.compose(_e.copy(p).add(was).multiplyScalar(0.5), _u.setFromUnitVectors(UP, _d.divideScalar(L)), _g.set(1 - 0.25 * u, L, 1 - 0.25 * u)); this.tube.setMatrixAt(k++, _t); was.copy(p);
      }
      _u.setFromUnitVectors(UP, _d); this.hands.setMatrixAt(h++, _t.compose(was, _u, _g.set(1, 1.1, 0.75))); for (let f = 0; f < 4; f++) { _e.set((f - 1.5) * 0.075, 0.15 - Math.abs(f - 1.5) * 0.02, 0.02).applyQuaternion(_u).add(was); this.hands.setMatrixAt(h++, _t.compose(_e, _u, _g.set(0.3, 0.75, 0.32))); }
    }
    this.new = false; this.tube.instanceMatrix.needsUpdate = this.hands.instanceMatrix.needsUpdate = true;
  }
}

export class Powers {
  constructor(scene, view) {
    const g = (this.group = new T.Group()); scene.add(g); this.v = view; this.specks = new Specks(g, 900); this.clock = 0; this.last = new T.Vector3(); this.stage = null;
    this.shapes = { rocket: rocket(), banana: banana(), meteor: meteor() }; for (const s of Object.values(this.shapes)) { s.visible = false; g.add(s); } g.add((this.moon = moon()));
    this.arms = view.keeperKits.map((k) => new Arms(g, k.shirt)); this.light = new T.PointLight('#ff8a2a', 0, 14, 1.5); g.add(this.light);
    this.rings = [0, 1].map(() => { const m = new T.Mesh(new T.RingGeometry(0.8, 1, 48).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false })); m.position.y = 0.05; m.visible = false; m.userData.t = 9; g.add(m); return m; }); this.turn = 0;
  }
  // Everything that must be known to draw one moment. The tape keeps it for replays.
  static look(m) {
    const b = m.ball, h = m.hole;
    return { kind: b.fly?.kind ?? null, gone: !!b.gone, t: b.flyT, dir: b.fly?.dir ?? 1, vx: b.vx, vy: b.vy, vz: b.vz, scene: m.cut, hole: h && h.cut === m.cut ? { side: h.side, y: h.y, z: h.z, age: (m.tick - h.t) / 60 } : null,
      arms: m.players.flatMap((p) => (p.octo ? [{ i: p.i, team: p.team, t: p.octo.t, got: !!p.octo.got }] : [])) };
  }
  sweep() { for (const q of this.specks.p) q.life = 0; for (const a of this.arms) a.new = true; this.scene = null; }
  ring(x, z, colour) { const r = this.rings[this.turn++ % 2]; r.position.x = x; r.position.z = z; r.material.color.set(colour); r.userData.t = 0; }
  burst(x, y, z, n, speed, o) { for (let i = 0; i < n; i++) { const a = rand(0, 6.28), s = rand(0.3, 1) * speed; this.specks.add(x, y, z, Math.cos(a) * s, rand(0, speed * 0.8), Math.sin(a) * s, { life: rand(0.3, 0.7), s: rand(0.1, 0.24), fall: 8, ...o }); } }
  // at: where everybody and the ball are drawn
  onEvents(ev) {
    const v = this.v, spot = (i) => v.players[i].mesh.group.position, b = v.ball.position;
    for (const e of ev) {
      if (e.type === 'bowled') { const p = spot(e.on); this.burst(p.x, 1, p.z, 26, 7, { r: 1, g: 0.85, b: 0.25 }); this.dust(p.x, p.z, 10); }
      if (e.type === 'thud') { const p = spot(e.p); this.ring(p.x, p.z, '#fff1c4'); this.dust(p.x, p.z, 34); }
      if (e.type === 'burnt') this.burst(b.x, b.y, b.z, 40, 4, { r: 1, g: 0.45, b: 0.08 });
      if (e.type !== 'power') continue; const p = spot(e.p);
      if (e.kind === 'octopus') this.ring(p.x, p.z, '#c98bff'); else { this.ring(p.x, p.z, e.kind === 'banana' ? '#ffe14a' : '#ffb347'); this.dust(p.x, p.z, e.kind === 'mega' || e.kind === 'moon' ? 30 : 14); }
    }
  }
  dust(x, z, n) { for (let i = 0; i < n; i++) this.specks.add(x + rand(-0.4, 0.4), 0.15, z + rand(-0.4, 0.4), rand(-3.5, 3.5), rand(0.4, 2), rand(-3.5, 3.5), { life: rand(0.5, 1.1), r: 0.55, g: 0.53, b: 0.46, s: 0.45, grow: 1.5, solid: 0.5 }); }

  update(dt, s, ball, height, fov) {
    this.clock += dt; const b = ball.position, S = this.shapes, { kind } = s, cut = this.scene !== s.scene; this.scene = s.scene;
    for (const k in S) S[k].visible = kind === k; ball.visible = !(kind in S) && !s.gone; ball.scale.setScalar(kind === 'super' ? 1.6 : kind === 'moon' ? clamp(1 + b.y * 0.12, 1, 14) : 1);
    if (kind in S) {
      const q = S[kind]; q.position.copy(b); const L = Math.hypot(s.vx, s.vy, s.vz) || 1;
      if (kind === 'rocket') { q.quaternion.setFromUnitVectors(AHEAD, _d.set(s.vx / L, s.vy / L, s.vz / L)); q.position.y = Math.max(0.45, b.y); q.userData.fire.scale.setScalar(1 + Math.sin(this.clock * 23) * 0.1); }
      if (kind === 'banana') { q.rotation.set(0.35, q.rotation.y + dt * 11, 0.2); q.position.y = Math.max(0.35, b.y); } if (kind === 'meteor') { q.rotation.x += dt * 5; q.rotation.z += dt * 3; }
    }
    this.trail(dt, kind, cut ? b : this.last, b); this.last.copy(b);
    const hot = kind === 'rocket' || kind === 'super' || kind === 'meteor'; this.light.intensity = lerp(this.light.intensity, hot ? 34 : 0, Math.min(1, dt * 14)); this.light.position.copy(b).y += 0.4;
    this.moon.visible = kind === 'moon'; if (this.moon.visible) { const at = moonAt(s.dir); this.moon.position.set(at.x, at.y, at.z); this.moon.rotation.y = 0.8 + s.t * 0.06; }
    this.arms.forEach((a, team) => { const o = s.arms.find((q) => q.team === team); if (o) a.update(dt, o, this.v.players[o.i].mesh, b, this.clock); else a.hide(); });
    for (const r of this.rings) { r.userData.t += dt; const t = r.userData.t / 0.6; r.visible = t < 1; if (t < 1) { r.scale.setScalar(0.5 + t * 5); r.material.opacity = (1 - t) * 0.85; } }
    if (s.hole && s.hole.age < 2.6 && dt > 0 && Math.random() < dt * 60) { const a = rand(0, 6.28), r = this.v.stadium.hole(s.hole); this.specks.add(this.v.m.pitch.length / 2 * s.hole.side + s.hole.side * 1.3, s.hole.y + Math.sin(a) * r, s.hole.z + Math.cos(a) * r, 0, rand(0.5, 1.5), 0, { life: rand(0.3, 0.7), r: 1, g: 0.35, b: 0.05, s: 0.2, grow: -0.4 }); } else this.v.stadium.hole(s.hole);
    this.specks.update(dt, height, fov);
  }
  trail(dt, kind, from, b) {
    if (!kind || dt <= 0) return; const gap = from.distanceTo(b); if (gap > 9) return; const n = Math.min(16, 4 + Math.ceil(gap * 9)), big = kind === 'moon' ? Math.min(12, 1 + b.y * 0.1) : 1;
    for (let i = 0; i < n; i++) {
      const f = i / n, x = lerp(from.x, b.x, f), y = lerp(from.y, b.y, f), z = lerp(from.z, b.z, f), j = () => rand(-0.12, 0.12) * big;
      if (kind === 'banana') this.specks.add(x + j(), y + j(), z + j(), 0, 0, 0, { life: 0.55, r: 0.9, g: 0.7, b: 0.08, s: 0.3, grow: -0.6 });
      else if (kind === 'moon') this.specks.add(x + j(), y + j(), z + j(), 0, 0, 0, { life: 0.5, r: 0.5, g: 0.6, b: 0.95, s: 0.3 * big, grow: -0.6 });
      else {
        const hot = Math.random(); this.specks.add(x + j(), y + j(), z + j(), rand(-0.7, 0.7), rand(0.2, 1.6), rand(-0.7, 0.7), { life: rand(0.2, 0.5), r: 1, g: 0.25 + hot * 0.4, b: 0.05 + hot * 0.08, s: kind === 'meteor' ? rand(0.6, 1.2) : rand(0.28, 0.6), grow: -0.5 });
        if (kind !== 'super' && i % 2) this.specks.add(x + j(), y + j(), z + j(), rand(-0.8, 0.8), rand(0.1, 0.9), rand(-0.8, 0.8), { life: rand(0.7, 1.3), r: 0.62, g: 0.6, b: 0.58, s: 0.5, grow: 1.6, solid: 0.55 });
      }
    }
  }

  // The camera while something leaves the ground, or null. cut: it has only just gone there.
  camera(m, view) {
    const b = view.ball.position, f = m.ball.fly, i = m.players.findIndex((p) => p.act?.type === 'mega' && !p.act.struck); let to = null, name = null; const X = m.pitch.length / 2, wide = clamp(1.5 / view.cam.aspect, 1, 2);
    if (i >= 0) { // beside the one who jumps
      const p = m.players[i], g = view.players[i].mesh.group.position, d = Math.sign(Math.sin(p.face)) || 1; name = 'mega'; to = { pos: [g.x - d * 4.6, g.y + 1.5, g.z + 5.4], look: [g.x + d * 0.4, g.y + 1.15, g.z], fov: 38 * wide };
    } else if (f?.kind === 'meteor') { const s = f.from; name = 'meteor'; to = { pos: [s.x - f.dir * 9, s.y + 5, s.z + 5], look: [lerp(s.x, f.to.x, 0.6), b.y * 0.5, lerp(s.z, f.to.z, 0.6)], fov: 46 * wide }; }
    else if (f?.kind === 'moon') {
      const at = moonAt(f.dir), n = moonStage(m.ball.flyT), s = f.from; name = 'moon' + n;
      to = n === 0 ? { pos: [s.x - f.dir * 5, 1.1, s.z + 8], look: [b.x, b.y, b.z], fov: 52 * wide } : n === 1 ? { pos: [at.x - f.dir * 14, at.y + 15, at.z + 56], look: [at.x, at.y, at.z], fov: 46 * wide }
        : { pos: [f.dir * (X - 17), 2.4, f.to.z + 7], look: [f.dir * X, 1.6 + Math.min(9, b.y * 0.35), f.to.z * 0.5], fov: 50 * wide };
    }
    const cut = name !== this.stage; this.stage = name; return to && { ...to, fov: Math.min(95, to.fov), cut };
  }
  dispose() { this.group.traverse((o) => { o.geometry?.dispose(); if (o.material) { o.material.map?.dispose(); o.material.dispose(); } o.dispose?.(); }); this.group.removeFromParent(); }
}
const [_a, _b, _c, _d, _e, _f, _g, _m, _p, _q, _r, _s] = Array.from({ length: 12 }, () => new T.Vector3()), _t = new T.Matrix4(), _u = new T.Quaternion();
