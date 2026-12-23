import * as T from '../../vendor/three.js';
// Classic panelled ball: dark patches at the 12 corners of an icosahedron, seams between the panels.
export function makeBall() {
  const g = new T.IcosahedronGeometry(0.11, 5), p = g.attributes.position, c = new Float32Array(p.count * 3);
  const corners = []; { const q = new T.IcosahedronGeometry(1, 0).attributes.position, v = new T.Vector3(); for (let i = 0; i < q.count; i++) { v.fromBufferAttribute(q, i); if (!corners.some((k) => k.distanceTo(v) < 0.01)) corners.push(v.clone()); } }
  const v = new T.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize(); const d = corners.map((k) => k.dot(v)).sort((a, b) => b - a);
    const dark = d[0] > 0.945, seam = !dark && d[0] - d[1] < 0.02;
    const s = dark ? [0.03, 0.035, 0.06] : seam ? [0.55, 0.57, 0.6] : [0.95, 0.95, 0.93]; c.set(s, i * 3);
  }
  g.setAttribute('color', new T.BufferAttribute(c, 3));
  g.setAttribute('normal', p.clone()); g.normalizeNormals?.(); g.attributes.normal.needsUpdate = true;
  const m = new T.Mesh(g, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, envMapIntensity: 0.8 })); m.castShadow = true;
  const q = new T.Quaternion(), ax = new T.Vector3();
  m.spin = (sx, sy, sz, dt) => { const w = Math.hypot(sx, sy, sz); if (w > 0.01) { ax.set(sx / w, sy / w, sz / w); q.setFromAxisAngle(ax, Math.min(w * dt, 1.2)); m.quaternion.premultiply(q); } };
  return m;
}
