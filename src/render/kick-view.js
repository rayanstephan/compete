// What a free kick or penalty looks like, for matches and the shootout alike: the camera behind the ball, the one behind
// the goalkeeper, the marks that help you aim and dive, the ball's trail, and how a goalkeeper and a wall stand.
// d is always the way the kick goes, +1 or -1 along x. X: how far the goal line is from the middle.
import * as T from '../../vendor/three.js';

const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = (t) => t * t * (3 - 2 * t);
const TRAIL = 26;

// --- cameras: { pos, look, fov, near }
// The framing works from the width of the goal, so a phone held upright sees all of it too.
export const wideEnough = (width, away, aspect) => clamp((Math.atan(width / 2 / away / aspect) * 360) / Math.PI, 24, 94);

// Low behind the ball, tilted so that the ball sits near the bottom of the screen and the goal near the top. t: seconds since the strike.
export function behindBall({ x, z, d, X, goalW, free, left, aspect, t = 0 }) {
  const dx = d * X - x, L = Math.hypot(dx, z), ux = dx / L, uz = -z / L, back = 8.6, side = (left ? -0.7 : 0.7), high = 1.95;
  const push = ease(clamp(t / 1.2, 0, 1)) * 2.2, low = Math.atan2(high, back), top = Math.atan2(3.3 - high, L + back), tilt = (top - low) / 2;
  return { pos: [x - ux * (back - push) - uz * side, high, z - uz * (back - push) + ux * side], look: [d * X, high + Math.tan(tilt) * (L + back), lerp(0, z, 0.05)],
    fov: Math.max(wideEnough(goalW + (free ? 4.2 : 3.1), L + back, aspect), ((low + top) * 180 * 1.3) / Math.PI), near: 0.5 };
}
export function behindGoal({ d, X, goalW, aspect, ballZ = 0 }) {
  const up = clamp(1 / aspect, 0.5, 2.1), back = lerp(5.4, 9.2, clamp((up - 0.7) / 1.2, 0, 1));
  return { pos: [d * (X + back), 3 + (back - 5.4) * 0.5, clamp(ballZ * 0.03, -0.3, 0.3)], look: [d * (X - 6), 1.25, 0], fov: wideEnough(goalW + 1.6, back, aspect),
    near: Math.max(0.5, back - 5.8) }; // upright phones stand further back: cut away the boards in between
}
export function aimCamera(cam, { pos, look, fov, near = 0.5 }, shake = 0) {
  const n = performance.now(); cam.position.set(pos[0] + Math.sin(n * 0.05) * shake * 0.6, pos[1] + Math.cos(n * 0.061) * shake * 0.6, pos[2]); cam.lookAt(...look); cam.fov = fov; cam.near = near; cam.updateProjectionMatrix();
}

// A screen point (pixels) as a point on the plane x = plane, { z, y }. from: where the stroke began, for strokes that stop short of the goal.
export function goalPoint(cam, w, h, x, y, from, plane) {
  const hit = (px, py) => { _v.set((px / w) * 2 - 1, 1 - (py / h) * 2, 0.5).unproject(cam).sub(cam.position); const t = (plane - cam.position.x) / _v.x; return t > 0 ? { z: cam.position.z + _v.z * t, y: cam.position.y + _v.y * t } : null; };
  cam.updateMatrixWorld(); let q = hit(x, y);
  if (from && (!q || q.y < 0.15)) for (let i = 1; i < 60 && (!q || q.y < 0.3); i++) q = hit(from.x + (x - from.x) * (1 + i * 0.1), from.y + (y - from.y) * (1 + i * 0.1)); // carry on along the stroke to the foot of the goal
  return q && { z: q.z, y: Math.max(0.15, q.y) };
}

// --- marks and trail
export class KickMarks {
  constructor(scene, X) {
    this.X = X; this.past = []; const flat = (a, b, color) => { const m = new T.Mesh(new T.RingGeometry(a, b, 40).rotateY(-Math.PI / 2), new T.MeshBasicMaterial({ color, transparent: true, depthWrite: false, depthTest: false, side: T.DoubleSide })); m.visible = false; m.renderOrder = 5; scene.add(m); return m; };
    this.aimRing = flat(0.2, 0.27, '#ffd23c'); this.aimDot = flat(0, 0.07, '#ffd23c'); this.tell = flat(0.84, 1, '#ffd23c'); this.dived = flat(0.1, 0.17, '#ffffff');
    // The way the ball will go, as dots; and the streak it leaves behind.
    const dots = (n, size, color) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('color', new T.BufferAttribute(new Float32Array(n * 4), 4)); const p = new T.Points(g, new T.PointsMaterial({ size, map: blob(), color, vertexColors: true, transparent: true, depthWrite: false })); p.frustumCulled = false; p.visible = false; scene.add(p); return p; };
    this.guide = dots(60, 0.3, '#ffe98a'); this.trail = dots(TRAIL, 0.24, '#ffffff');
  }
  // aim: { z, y } or null. guide: points to dot. tell: from tellOf(). dive: where you asked to dive, or null.
  show({ aim = null, guide = null, tell = null, dive = null } = {}, d = 1) {
    const X = d * (this.X - 0.12), near = d * (this.X - 0.42); this.aimRing.visible = this.aimDot.visible = !!aim; if (aim) { this.aimRing.position.set(X, aim.y, aim.z); this.aimDot.position.copy(this.aimRing.position); }
    this.tell.visible = !!tell; if (tell) { this.tell.position.set(near, tell.y, tell.z); this.tell.scale.setScalar(0.3 + tell.left * 0.75); }
    this.dived.visible = !!dive; if (dive) this.dived.position.set(near, dive.y, dive.z);
    this.guide.visible = !!guide?.length; if (guide?.length) { const p = this.guide.geometry.attributes, n = Math.min(60, guide.length); for (let i = 0; i < n; i++) { p.position.setXYZ(i, guide[i].x, guide[i].y, guide[i].z); p.color.setXYZW(i, 1, 1, 1, 0.9 - (i / n) * 0.55); } p.position.needsUpdate = p.color.needsUpdate = true; this.guide.geometry.setDrawRange(0, n); }
  }
  // flying: is the ball on its way? Otherwise the streak fades.
  streak(b, flying, dt) {
    if (flying) { this.past.unshift([b.x, b.y, b.z]); if (this.past.length > TRAIL) this.past.pop(); } else if (dt) this.past.splice(-2, 2);
    this.trail.visible = this.past.length > 1; if (!this.trail.visible) return; const p = this.trail.geometry.attributes; this.past.forEach((q, i) => { p.position.setXYZ(i, ...q); p.color.setXYZW(i, 1, 1, 1, 0.42 * (1 - i / TRAIL) ** 1.5); }); p.position.needsUpdate = p.color.needsUpdate = true; this.trail.geometry.setDrawRange(0, this.past.length);
  }
  clear() { this.past.length = 0; }
  hide() { this.show(); this.trail.visible = false; }
  dispose() { for (const q of [this.aimRing, this.aimDot, this.tell, this.dived, this.guide, this.trail]) { q.geometry.dispose(); q.material.map?.dispose(); q.material.dispose(); } }
}

// --- how they stand, added on top of the normal pose
// Goalkeepers wait on bent knees with their hands ready, and block low balls. k: how much, 0..1.
export function stance({ bones: b, dims, size }, k, low, i) {
  const t = performance.now() / 1000, bob = Math.sin(t * 5 + i) * 0.03, c = k * (0.42 + bob + low * 0.75);
  for (const [S, z] of [['L', 1], ['R', -1]]) { b['leg' + S].rotation.x -= c; b['shin' + S].rotation.x += c * 2; b['foot' + S].rotation.x -= c; b['leg' + S].rotation.z += z * 0.2 * k; b['arm' + S].rotation.x -= k * (0.5 + low * 0.3); b['arm' + S].rotation.z += z * 0.5 * k; b['fore' + S].rotation.x -= 0.75 * k; }
  b.hips.position.y -= (dims.thigh + dims.shin) * (1 - Math.cos(c)) + 0.01 * k; b.spine.rotation.x += (0.28 + low * 0.4) * k; b.head.rotation.x -= 0.25 * k;
  // The knees were bent already: down until the boots are on the grass.
  b.hips.updateWorldMatrix(true, true); let sole = 9; for (const S of ['L', 'R']) for (const z of [-0.05, 0.13]) sole = Math.min(sole, _v.set(0, -dims.ankle, z).applyMatrix4(b['foot' + S].matrixWorld).y); b.hips.position.y -= (sole / size) * k;
}
// The wall: hands together in front.
export function guard(b) { for (const [S, z] of [['L', 1], ['R', -1]]) { b['arm' + S].rotation.x -= 0.32; b['arm' + S].rotation.z -= z * 0.12; b['fore' + S].rotation.x -= 0.5; b['fore' + S].rotation.z -= z * 0.35; } }

function blob() { const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'), r = g.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, '#fff'); r.addColorStop(0.45, 'rgba(255,255,255,.85)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 32, 32); return new T.CanvasTexture(c); }
const _v = new T.Vector3();
