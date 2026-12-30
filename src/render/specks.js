// One cloud of glowing specks, for fire, sparks, smoke and dust in a single draw call. Used by arcade mode and Ridiculous Mode.
//   const s = new Specks(group); s.add(x, y, z, vx, vy, vz, { life, r, g, b, s, grow, fall, slow, solid }); s.update(dt, height, fov);
import * as T from '../../vendor/three.js';

export class Specks {
  constructor(group, max = 700) {
    const G = (this.geo = new T.BufferGeometry()); this.max = max; this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 4); this.size = new Float32Array(max);
    G.setAttribute('position', new T.BufferAttribute(this.pos, 3)); G.setAttribute('tint', new T.BufferAttribute(this.col, 4)); G.setAttribute('size', new T.BufferAttribute(this.size, 1));
    this.mat = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, uniforms: { px: { value: 900 } },
      vertexShader: 'attribute vec4 tint; attribute float size; uniform float px; varying vec4 c; void main(){ c = tint; vec4 q = modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * px / -q.z; gl_Position = projectionMatrix * q; }',
      // tint.a is how solid it is: 0 only adds light, 1 covers what is behind.
      fragmentShader: 'varying vec4 c; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float k = smoothstep(1.0, 0.05, d); gl_FragColor = vec4(c.rgb * k, c.a * k); }' });
    const pts = new T.Points(G, this.mat); pts.frustumCulled = false; pts.renderOrder = 5; group.add(pts);
    this.p = Array.from({ length: max }, () => ({ life: 0 })); this.next = 0;
  }
  add(x, y, z, vx, vy, vz, o) { const q = this.p[this.next]; this.next = (this.next + 1) % this.max; Object.assign(q, { x, y, z, vx, vy, vz, grow: 0, fall: 0, slow: 1.5, solid: 0 }, o); q.max = q.life; }
  update(dt, height, fov) {
    this.mat.uniforms.px.value = height / 2 / Math.tan((fov * Math.PI) / 360);
    for (let i = 0; i < this.max; i++) {
      const q = this.p[i], j = i * 3, k = i * 4;
      if (q.life <= 0) { this.size[i] = 0; continue; }
      q.life -= dt; const d = Math.exp(-q.slow * dt); q.vx *= d; q.vz *= d; q.vy = q.vy * d - q.fall * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; if (q.y < 0.03) { q.y = 0.03; q.vy = 0; }
      const f = Math.max(0, q.life / q.max), a = q.solid ? Math.min(1, f * 3) : f;
      this.pos[j] = q.x; this.pos[j + 1] = q.y; this.pos[j + 2] = q.z; this.col[k] = q.r * a; this.col[k + 1] = q.g * a; this.col[k + 2] = q.b * a; this.col[k + 3] = q.solid * a; this.size[i] = Math.max(0, q.s + q.grow * (1 - f) * q.s);
    }
    for (const a of ['position', 'tint', 'size']) this.geo.attributes[a].needsUpdate = true;
  }
}
