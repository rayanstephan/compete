// Draws a shootout: the match view with its own two cameras, one behind the kicker and one behind the goalkeeper,
// and the marks that help you aim and dive. Like the match view it only reads the state.
import * as T from '../../vendor/three.js';
import { MatchView } from './view.js';
import { SQUAD } from '../sim/index.js';

const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = (t) => t * t * (3 - 2 * t);
const TRAIL = 26;

export class ShootoutView extends MatchView {
  constructor(renderer, o) {
    super(renderer, o); this.team = o.team ?? 0; this.shown = null;
    const X = (this.X = this.m.pitch.length / 2), flat = (a, b, color) => { const m = new T.Mesh(new T.RingGeometry(a, b, 40).rotateY(-Math.PI / 2), new T.MeshBasicMaterial({ color, transparent: true, depthWrite: false, depthTest: false, side: T.DoubleSide })); m.visible = false; m.renderOrder = 5; this.scene.add(m); return m; };
    this.aimRing = flat(0.2, 0.27, '#ffd23c'); this.aimDot = flat(0, 0.07, '#ffd23c'); this.tell = flat(0.84, 1, '#ffd23c'); this.dived = flat(0.1, 0.17, '#ffffff');
    // The way the ball will go, as dots; and the streak it leaves behind.
    const dots = (n, size, color) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('color', new T.BufferAttribute(new Float32Array(n * 4), 4)); const p = new T.Points(g, new T.PointsMaterial({ size, map: blob(), color, vertexColors: true, transparent: true, depthWrite: false })); p.frustumCulled = false; p.visible = false; this.scene.add(p); return p; };
    this.closeBowl(renderer);
    this.guide = dots(60, 0.3, '#ffe98a'); this.trail = dots(TRAIL, 0.24, '#ffffff'); this.past = [];
    this.players.forEach((v, i) => { const u = v.anim.update.bind(v.anim); v.anim.update = (dt, s) => { u(dt, s); if (i % SQUAD === 0) this.stance(this.m.players[i], v.mesh.bones, dt, i); else if (this.m.wall.includes(i)) this.guard(this.m.players[i], v.mesh.bones); }; });
    this.set = {};
  }

  // The match stadium is open on the side its camera sits. Seen from behind the goal that side needs a stand too:
  // turn a copy of the bowl half round, and cut both where the corners meet.
  closeBowl(renderer) {
    const P = this.m.pitch, H = P.width + 12, W = P.length + 14, cut = H / 2 - 6, g = this.stadium.group, twin = new T.Group(), box = new T.Box3(); twin.rotation.y = Math.PI; renderer.localClippingEnabled = true;
    const lower = new T.Plane(new T.Vector3(0, 0, -1), cut), upper = new T.Plane(new T.Vector3(0, 0, 1), -cut), clip = (mat, plane) => { const m = mat.clone(); m.clippingPlanes = [plane]; if (mat.map) m.map = mat.map; return m; };
    this.nets = [];
    for (const o of [...g.children]) {
      if (o.isSprite) { if (o.position.z < -cut) twin.add(o.clone()); continue; }
      const seat = o.geometry?.attributes.seat;
      if (seat) { // the crowd: one list of people, each at x, y, z
        const a = seat.array, c = o.geometry.attributes.tint.array, pos = [], tint = [];
        for (let i = 0; i < o.geometry.instanceCount; i++) { const q = i * 4; if (a[q + 2] < cut) { pos.push(a[q], a[q + 1], a[q + 2], a[q + 3]); tint.push(...c.subarray(q, q + 4)); } if (a[q + 2] < -cut) { pos.push(-a[q], a[q + 1], -a[q + 2], a[q + 3]); tint.push(...c.subarray(q, q + 4)); } }
        o.geometry.setAttribute('seat', new T.InstancedBufferAttribute(new Float32Array(pos), 4)); o.geometry.setAttribute('tint', new T.InstancedBufferAttribute(new Float32Array(tint), 4)); o.geometry.instanceCount = pos.length / 4; continue;
      }
      if (!o.isMesh) continue;
      if (o.material.transparent && Math.abs(o.position.x) + 0.1 > P.length / 2 || (o.material.transparent && !o.frustumCulled)) { this.nets.push(o); continue; }
      if (o.isInstancedMesh) { const t = o.clone(); t.material = clip(o.material, upper); o.material = clip(o.material, lower); twin.add(t); continue; }
      box.setFromObject(o); const deep = box.max.z - box.min.z, wide = box.max.x - box.min.x;
      if (Array.isArray(o.material)) { if (wide > W / 2 && o.position.z < -H / 4) twin.add(o.clone()); } // the long board
      else if (wide > W + 2 && deep > H / 2 && box.max.y > 0.5) { const t = o.clone(); t.material = clip(o.material, upper); o.material = clip(o.material, lower); twin.add(t); } // the stands
    }
    this.scene.add(twin); this.twin = twin;
  }

  // Goalkeepers wait on bent knees with their hands ready, and block low balls. Added on top of the normal pose.
  stance(p, b, dt, i) {
    const act = p.act?.type, want = this.m.phase === 'full' || (act && act !== 'block') || this.m.ball.held ? 0 : 1, k = (this.set[i] = lerp(this.set[i] ?? 1, want, Math.min(1, dt * (want ? 6 : 22)))); if (k < 0.01) return;
    const low = act === 'block' && p.act.low ? 1 : 0, t = performance.now() / 1000, bob = Math.sin(t * 5 + i) * 0.03, c = k * (0.42 + bob + low * 0.75);
    for (const [S, z] of [['L', 1], ['R', -1]]) { b['leg' + S].rotation.x -= c; b['shin' + S].rotation.x += c * 2; b['foot' + S].rotation.x -= c; b['leg' + S].rotation.z += z * 0.2 * k; b['arm' + S].rotation.x -= k * (0.5 + low * 0.3); b['arm' + S].rotation.z += z * 0.5 * k; b['fore' + S].rotation.x -= 0.75 * k; }
    const { thigh, shin } = this.players[i].mesh.dims; b.hips.position.y -= (thigh + shin) * (1 - Math.cos(c)) + 0.01 * k; b.spine.rotation.x += (0.28 + low * 0.4) * k; b.head.rotation.x -= 0.25 * k;
  }
  // The wall: hands together in front.
  guard(p, b) { if (p.act) return; for (const [S, z] of [['L', 1], ['R', -1]]) { b['arm' + S].rotation.x -= 0.32; b['arm' + S].rotation.z -= z * 0.12; b['fore' + S].rotation.x -= 0.5; b['fore' + S].rotation.z -= z * 0.35; } }

  get keeping() { return this.m.turn !== this.team; }

  // The framing works from the width of the goal, so a phone held upright sees all of it too.
  resize(w, h) { this.cam.aspect = w / h; this.w = w; this.h = h; this.dist = 10; this.lens = null; }
  shoot(width, away) { return clamp((Math.atan(width / 2 / away / this.cam.aspect) * 360) / Math.PI, 24, 74); }

  moveCamera(dt, bx, by, bz, jump) {
    const m = this.m, c = this.cam, X = this.X, s = m.spot; let pos, look, fov, near = 0.5;
    const hero = m.phase === 'goal' ? m.kicker : m.shot?.how === 'save' ? m.keeper : -1, after = m.phase === 'goal' || m.phase === 'dead' || m.phase === 'full' ? m.phaseT + (m.phase === 'full' ? 9 : 0) : 0;
    if (hero >= 0 && after > 1.05) {
      // Go to whoever won that one.
      const p = m.players[hero], tall = p.height / 180; if (this.near !== hero) this.star(hero);
      pos = [p.x - (hero === m.keeper ? 3.4 : 0.6), 1.35 * tall, p.z + (hero === m.keeper ? 2.2 : 4.6)]; look = [p.x, 1.12 * tall, p.z]; fov = this.shoot(3.4, 4.6); if (this.heroCut !== m.cut) { this.heroCut = m.cut; jump = true; }
    } else if (this.keeping) {
      this.star(-1); const up = clamp(1 / c.aspect, 0.5, 2.1), back = lerp(5.4, 9.2, clamp((up - 0.7) / 1.2, 0, 1));
      pos = [X + back, 3 + (back - 5.4) * 0.5, clamp(bz * 0.03, -0.3, 0.3)]; look = [X - 6, 1.25, 0]; fov = this.shoot(8.9, back);
      near = Math.max(0.5, back - 5.8); // upright phones stand further back: cut away the boards in between
    } else {
      // Low behind the ball, tilted so that the ball sits near the bottom of the screen and the goal near the top.
      this.star(-1); const dx = X - s.x, dz = -s.z, L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L, back = 8.6, side = m.players[m.kicker].left ? -0.7 : 0.7, high = 1.95;
      const push = m.phase === 'play' || after ? ease(clamp(m.shot.t / 1.2, 0, 1)) * 2.2 : 0, low = Math.atan2(high, back), top = Math.atan2(3.3 - high, L + back), tilt = (top - low) / 2;
      pos = [s.x - ux * (back - push) - uz * side, high, s.z - uz * (back - push) + ux * side]; look = [X, high + Math.tan(tilt) * (L + back), lerp(0, s.z, 0.05)];
      fov = Math.max(this.shoot(m.kind === 'free' ? 11.5 : 10.4, L + back), ((low + top) * 180 * 1.3) / Math.PI);
    }
    // Seen from behind, the net is in the way until the ball is in it.
    const veil = this.keeping && !(hero >= 0 && after > 1.05) && !m.net; for (const n of this.nets) n.visible = !veil;
    const k = jump || !this.lens ? 1 : 1 - Math.exp(-dt * 5), L = (this.lens ??= { pos: [...pos], look: [...look], fov });
    for (let i = 0; i < 3; i++) { L.pos[i] = lerp(L.pos[i], pos[i], k); L.look[i] = lerp(L.look[i], look[i], k); } L.fov = lerp(L.fov, fov, k);
    this.shake *= Math.exp(-dt * 7); const n = performance.now();
    c.position.set(L.pos[0] + Math.sin(n * 0.05) * this.shake * 0.6, L.pos[1] + Math.cos(n * 0.061) * this.shake * 0.6, L.pos[2]); c.lookAt(...L.look); c.fov = L.fov; c.near = near; c.updateProjectionMatrix();
    const f = hero >= 0 && after > 1.05 ? L.look[0] : X - 7; this.sun.position.set(f + 6, 30, 13); this.sun.target.position.set(f, 0, 0);
  }

  // A screen point (pixels) as a point on the goal line, { z, y }. from: where the stroke began, for strokes that stop short of the goal.
  goalPoint(x, y, from = null, plane = this.X) {
    const hit = (px, py) => { _v.set((px / this.w) * 2 - 1, 1 - (py / this.h) * 2, 0.5).unproject(this.cam).sub(this.cam.position); const t = (plane - this.cam.position.x) / _v.x; return t > 0 ? { z: this.cam.position.z + _v.z * t, y: this.cam.position.y + _v.y * t } : null; };
    this.cam.updateMatrixWorld(); let q = hit(x, y);
    if (from && (!q || q.y < 0.15)) for (let i = 1; i < 60 && (!q || q.y < 0.3); i++) q = hit(from.x + (x - from.x) * (1 + i * 0.1), from.y + (y - from.y) * (1 + i * 0.1)); // carry on along the stroke to the foot of the goal
    return q && { z: q.z, y: Math.max(0.15, q.y) };
  }
  toScreen(x, y, z) { _v.set(x, y, z).project(this.cam); return { x: ((_v.x + 1) / 2) * this.w, y: ((1 - _v.y) / 2) * this.h }; }

  // aim: { z, y } or null. guide: points to dot. tell: from tellOf(). dive: where you asked to dive, or null.
  marks({ aim = null, guide = null, tell = null, dive = null } = {}) {
    const X = this.X - 0.12; this.aimRing.visible = this.aimDot.visible = !!aim; if (aim) { this.aimRing.position.set(X, aim.y, aim.z); this.aimDot.position.copy(this.aimRing.position); }
    this.tell.visible = !!tell; if (tell) { this.tell.position.set(X - 0.3, tell.y, tell.z); this.tell.scale.setScalar(0.3 + tell.left * 0.75); }
    this.dived.visible = !!dive; if (dive) this.dived.position.set(X - 0.3, dive.y, dive.z);
    this.guide.visible = !!guide?.length; if (guide?.length) { const p = this.guide.geometry.attributes, n = Math.min(60, guide.length); for (let i = 0; i < n; i++) { p.position.setXYZ(i, guide[i].x, guide[i].y, guide[i].z); p.color.setXYZW(i, 1, 1, 1, 0.9 - (i / n) * 0.55); } p.position.needsUpdate = p.color.needsUpdate = true; this.guide.geometry.setDrawRange(0, n); }
  }

  draw(dt, a) {
    const m = this.m, b = m.ball; if (this.cut !== m.cut) this.past.length = 0;
    if (m.phase === 'play' || (m.phase === 'goal' && !m.net)) { this.past.unshift([b.x, b.y, b.z]); if (this.past.length > TRAIL) this.past.pop(); } else if (dt) this.past.splice(-2, 2);
    this.trail.visible = this.past.length > 1; const p = this.trail.geometry.attributes; this.past.forEach((q, i) => { p.position.setXYZ(i, ...q); p.color.setXYZW(i, 1, 1, 1, 0.42 * (1 - i / TRAIL) ** 1.5); }); p.position.needsUpdate = p.color.needsUpdate = true; this.trail.geometry.setDrawRange(0, this.past.length);
    super.draw(dt, a);
  }
  dispose() { for (const q of [this.aimRing, this.aimDot, this.tell, this.dived, this.guide, this.trail]) { q.geometry.dispose(); q.material.map?.dispose(); q.material.dispose(); } this.twin.traverse((o) => { for (const m of [o.material ?? []].flat()) m.dispose(); }); super.dispose(); }
}
function blob() { const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'), r = g.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, '#fff'); r.addColorStop(0.45, 'rgba(255,255,255,.85)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 32, 32); return new T.CanvasTexture(c); }
const _v = new T.Vector3();
