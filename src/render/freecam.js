// The free camera for a paused match: where it is, where it looks, and where it may not go.
// ui/freecam.js turns fingers, keys and mouse into calls to push() and turn(). The match itself is never touched,
// and close() puts the match camera's lens back, so play goes on from the same picture.
import * as T from '../../vendor/three.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const LOW = 0.22, GAP = 1.7; // closest to the grass, and to the heads of the crowd
export const ZOOM = [0.7, 5];

// How far behind the front row a point is (negative: in front of it), and which way is back.
function behind(p, S) {
  const r = p.z < 0 ? S.farR : S.nearR, dx = Math.abs(p.x) - (S.x - r), dz = p.z < 0 ? -p.z - (S.far - r) : p.z - (S.near - r), sx = Math.sign(p.x) || 1, sz = p.z < 0 ? -1 : 1;
  if (dx > 0 && dz > 0) { const d = Math.hypot(dx, dz); return [d - r, (sx * dx) / d, (sz * dz) / d]; }
  return dx > dz ? [dx - r, sx, 0] : [dz - r, 0, sz];
}

// How far back over the seats a camera at height y can go: each tier is a slope.
function reach(y, S) {
  const [a, b] = S.tiers, up = (t) => t.o + ((y - GAP - t.y) * t.tread) / t.rise;
  if (y - GAP < a.y) return -0.8;
  const low = Math.min(up(a), b.o - 1.2), high = y - GAP > b.y ? b.o - 1.2 + ((y - GAP - b.y) * b.tread) / b.rise : -9;
  return Math.min(Math.max(low, high, -0.8), S.back - 2.5);
}

// Move p to the nearest allowed place: above the grass, in front of the stands, below the roof or in the opening.
export function keepInside(p, S) {
  p.y = clamp(p.y, LOW, S.roof + 24);
  let [o, nx, nz] = behind(p, S);
  const pull = (to) => { if (o > to) { p.x -= nx * (o - to); p.z -= nz * (o - to); [o, nx, nz] = behind(p, S); } };
  const lid = S.roof - 2.6, hole = S.edge - 2;
  if (p.y > lid && o > hole) { if (p.y - lid < o - hole) p.y = lid; else pull(hole); }
  pull(reach(p.y, S));
  return p;
}

export class FreeCam {
  constructor(view) {
    this.v = view; const c = view.cam, s = view.sun.shadow.camera;
    this.was = { fov: c.fov, near: c.near, star: view.near, back: view.scene.background, sun: { left: s.left, right: s.right, top: s.top, bottom: s.bottom } };
    this.pos = c.position.clone(); const d = c.getWorldDirection(new T.Vector3()); this.yaw = Math.atan2(d.x, d.z); this.pitch = Math.asin(d.y);
    this.zoom = 1; this.follow = false; this.lens = c.fov; this.vel = new T.Vector3(); this.want = { x: 0, y: 0, z: 0 }; this.time = performance.now();
    view.stadium.fourthSide(true); view.scene.background = new T.Color('#1b2130'); view.free = this; this.findBall();
  }

  // x: right, z: forward, y: up, each -1..1, held until changed. fast: sprint.
  push(x, y, z, fast = false) { Object.assign(this.want, { x, y, z, fast }); if (x || y || z) this.fly = null; }
  // Turn by a drag, in pixels. Drag right to look right, as in most games. Zoomed in, the same drag turns less.
  turn(dx, dy) { const k = (this.fov() * Math.PI) / 180 / this.v.h * 1.5; this.fly = null;
    if (this.follow && this.arm) { // swing round the ball
      const o = this.arm, L = o.length(), yaw = Math.atan2(-o.x, -o.z) - dx * k * 1.6, up = clamp(Math.asin(clamp(o.y / L, -1, 1)) + dy * k * 1.6, 0.02, 1.45); o.set(-Math.sin(yaw) * Math.cos(up) * L, Math.sin(up) * L, -Math.cos(yaw) * Math.cos(up) * L); return;
    }
    this.yaw = wrap(this.yaw - dx * k); this.pitch = clamp(this.pitch - dy * k, -1.54, 1.3); }
  zoomBy(k) { this.zoom = clamp(this.zoom * k, ...ZOOM); }
  fov() { const base = this.v.cam.aspect < 1 ? 68 : 50; return (Math.atan(Math.tan((base * Math.PI) / 360) / this.zoom) * 360) / Math.PI; }

  // Glide to a spot near the ball, on the side the camera is on now.
  findBall() {
    const b = this.v.ball.position, a = new T.Vector3(this.pos.x - b.x, 0, this.pos.z - b.z); if (a.length() < 0.5) a.set(0, 0, 1); a.normalize();
    const to = keepInside(new T.Vector3(b.x + a.x * 8.5, 2.7, b.z + a.z * 8.5), this.v.stadium.shape), dx = b.x - to.x, dz = b.z - to.z;
    this.fly = { t: 0, from: this.pos.clone(), to, yaw: this.yaw, dyaw: wrap(Math.atan2(dx, dz) - this.yaw), pitch: this.pitch, dpitch: Math.atan2(Math.max(b.y, 0.9) - to.y, Math.hypot(dx, dz)) - this.pitch, zoom: this.zoom };
    this.vel.set(0, 0, 0); this.arm = null; this.ball = b.clone();
  }

  // Called by view.draw() in place of the match camera.
  place(v) {
    const now = performance.now(), dt = Math.min(0.1, (now - this.time) / 1000), S = v.stadium.shape, p = this.pos; this.time = now;
    const b = v.ball.position, B = (this.ball ??= b.clone()), was = _c.copy(B); B.lerp(b, 1 - Math.exp(-dt * 7));
    if (this.follow && this.fly) for (const q of [this.fly.from, this.fly.to]) { q.x += B.x - was.x; q.z += B.z - was.z; }
    if (this.fly) {
      const f = this.fly, e = (f.t = Math.min(1, f.t + dt / 0.8)), k = e * e * (3 - 2 * e);
      p.lerpVectors(f.from, f.to, k); this.yaw = wrap(f.yaw + f.dyaw * k); this.pitch = f.pitch + f.dpitch * k; this.zoom = f.zoom + (1 - f.zoom) * k; if (e === 1) this.fly = null;
    } else {
      const w = this.want, speed = (5 + clamp(p.y, 0, 40) * 0.45) * (w.fast ? 2.4 : 1), sn = Math.sin(this.yaw), cs = Math.cos(this.yaw), k = 1 - Math.exp(-dt * 9);
      this.vel.x += ((sn * w.z - cs * w.x) * speed - this.vel.x) * k; this.vel.z += ((cs * w.z + sn * w.x) * speed - this.vel.z) * k; this.vel.y += (w.y * speed * 0.8 - this.vel.y) * k;
      if (this.follow) { // travel with the ball and keep it in the middle
        const o = (this.arm ??= p.clone().sub(B)); o.addScaledVector(this.vel, dt); o.y = Math.max(o.y, 0.3 - B.y); if (o.length() > 40) o.setLength(40); if (o.length() < 1.6) o.setLength(1.6); p.copy(B).add(o);
      } else p.addScaledVector(this.vel, dt);
      this.dodge(); keepInside(p, S);
      if (this.follow) { const x = B.x - p.x, z = B.z - p.z; this.yaw = Math.atan2(x, z); this.pitch = Math.atan2(Math.max(B.y, 0.7) - p.y, Math.hypot(x, z)); }
    }
    const c = v.cam, fov = this.fov(); this.lens += (fov - this.lens) * (1 - Math.exp(-dt * 12)); c.fov = this.lens; c.near = 0.1; c.updateProjectionMatrix();
    const cp = Math.cos(this.pitch), dir = _d.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp);
    c.position.copy(p); c.lookAt(_a.copy(p).add(dir));
    for (const m of [...v.rings, v.tri, v.drop]) m.visible = false; // a clean picture: no markers

    // The nearest player gets the detailed model, and the shadows gather where the camera looks.
    let best = -1, near = 9; v.players.forEach((q, i) => { const g = q.mesh.group; if (!g.visible) return; const d = Math.hypot(g.position.x - p.x, g.position.z - p.z, p.y - 1) - (i === v.near ? 0.7 : 0); if (d < near) { near = d; best = i; } });
    if (best !== v.near) v.star(best);
    const P = v.m.pitch, ahead = dir.y < -0.05 ? Math.min(p.y / -dir.y, 60) : 14, wide = clamp(0.6 + p.y / 20, 1, 3.2), flat = Math.hypot(dir.x, dir.z) * Math.min(ahead, 10 + p.y);
    const fx = clamp(p.x + (dir.x / (cp || 1)) * flat, -P.length / 2, P.length / 2), fz = clamp(p.z + (dir.z / (cp || 1)) * flat, -P.width / 2, P.width / 2), sc = v.sun.shadow.camera;
    if (this.wide !== wide) { this.wide = wide; for (const k in this.was.sun) sc[k] = this.was.sun[k] * wide; sc.updateProjectionMatrix(); }
    v.sun.position.set(fx + 13, 30, fz + 15); v.sun.target.position.set(fx, 0, fz - 1);
  }

  // Slide round players and the ball instead of ending up inside them.
  dodge() {
    const p = this.pos, off = (c, r) => { const d = _b.subVectors(p, c), l = d.length(); if (l < r) p.addScaledVector(l > 1e-3 ? d.divideScalar(l) : d.set(0, 1, 0), r - l); };
    for (const q of this.v.players) { const g = q.mesh.group; if (!g.visible || Math.hypot(g.position.x - p.x, g.position.z - p.z) > 3) continue; for (const [n, r] of BODY) off(q.mesh.bones[n].getWorldPosition(_a), r); }
    off(this.v.ball.position, 0.4);
  }

  close() {
    const v = this.v, c = v.cam, s = v.sun.shadow.camera; if (v.free !== this) return;
    v.free = null; c.fov = this.was.fov; c.near = this.was.near; c.updateProjectionMatrix(); v.scene.background = this.was.back;
    Object.assign(s, this.was.sun); s.updateProjectionMatrix(); v.star(this.was.star ?? -1); v.stadium.fourthSide(false);
  }
}
const BODY = [['head', 0.5], ['hips', 0.6], ['shinL', 0.42], ['shinR', 0.42]], _a = new T.Vector3(), _b = new T.Vector3(), _c = new T.Vector3(), _d = new T.Vector3();
