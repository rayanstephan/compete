// The last step of a match picture: what a television camera does to it. The scene is drawn into a picture of its own with
// real brightness, and then: bright things glow a little, a moving camera smears, the lens softens, the camera sharpens
// again (too much, as they do), colours are held in, and there is a little noise. Turned off by itself where a device
// can't do it or is too slow for it (App.adapt in main.js); then the scene goes straight to the screen, as it used to.
import * as T from '../../vendor/three.js';

const VERTEX = 'varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const FRAGMENT = `varying vec2 v; uniform sampler2D scene; uniform vec2 px; uniform mat4 back, was; uniform vec3 eye; uniform float smear, seed, stand, vivid;
  vec3 at(vec2 p) { return min(textureLod(scene, p, 0.0).rgb, vec3(6.0)); }
  float chance(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031 + seed); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  // Where this spot of the picture was one picture ago, taking it to lie on the grass or, above that, on the far stand.
  vec2 moved() {
    vec4 far = back * vec4(v * 2.0 - 1.0, 1.0, 1.0); vec3 d = normalize(far.xyz / far.w - eye); float t = d.y < -0.001 ? -eye.y / d.y : 1e4;
    vec4 q = was * vec4(eye + d * min(t, stand), 1.0); return v - (q.xy / q.w * 0.5 + 0.5);
  }
  vec3 curve(vec3 c) { // a camera's curve: straight in the middle, a soft shoulder, blacks a touch lifted
    c = c * 0.92 + 0.0025; vec3 a = c * (c * 2.35 + 0.06), b = c * (c * 2.18 + 0.72) + 0.12; return clamp(a / b, 0.0, 1.0);
  }
  void main() {
    vec2 way = smear > 0.0 ? moved() * smear : vec2(0.0); float far = length(way / px); way *= min(1.0, 22.0 / max(far, 1e-4)); vec3 c, soft;
    if (far > 1.2) { c = vec3(0.0); float n = chance(gl_FragCoord.xy) - 0.5; for (int i = 0; i < 9; i++) c += at(v + way * ((float(i) + n) / 9.0 - 0.45)); c /= 9.0; soft = c; }
    else {
      vec3 m = at(v), n = at(v + vec2(0.0, px.y)), s = at(v - vec2(0.0, px.y)), e = at(v + vec2(px.x, 0.0)), w = at(v - vec2(px.x, 0.0));
      vec3 k = at(v + px * vec2(1.6, 1.6)) + at(v + px * vec2(-1.6, 1.6)) + at(v + px * vec2(1.6, -1.6)) + at(v - px * vec2(1.6, 1.6));
      c = m * 0.34 + (n + s + e + w) * 0.165; soft = (c * 2.0 + k) / 6.0;
    }
    vec3 glow = (textureLod(scene, v, 3.5).rgb + textureLod(scene, v + px * 9.0, 4.5).rgb + textureLod(scene, v - px * 9.0, 4.5).rgb + textureLod(scene, v + px * vec2(-20.0, 20.0), 5.5).rgb + textureLod(scene, v + px * vec2(20.0, -20.0), 5.5).rgb) / 5.0;
    vec3 g = curve(c + max(glow, 0.0) * 0.045), h = curve(soft + max(glow, 0.0) * 0.045);
    g = pow(g, vec3(1.0 / 2.2)); h = pow(h, vec3(1.0 / 2.2)); float y = dot(g, vec3(0.299, 0.587, 0.114)), z = dot(h, vec3(0.299, 0.587, 0.114));
    vec3 tint = (h - z) * mix(0.98, 1.22, vivid); // television carries colour more coarsely than light
    y += clamp((y - z) * 0.5, -0.03, 0.07);
    y += (chance(gl_FragCoord.xy + 7.0) + chance(gl_FragCoord.yx + 91.0) - 1.0) * 0.020 * (1.0 - 0.6 * y); y -= vivid * 0.09 * (1.0 - y); vec2 o = v - 0.5; y *= 1.0 - dot(o, o) * 0.16;
    gl_FragColor = vec4(clamp(y + tint, 0.0, 1.0), 1.0);
  }`;

export class Film {
  constructor(renderer) {
    this.r = renderer; this.cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.size = new T.Vector2(); this.on = Film.can(renderer);
    this.mat = new T.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, depthTest: false, depthWrite: false, toneMapped: false, uniforms: { scene: { value: null }, px: { value: new T.Vector2() }, back: { value: new T.Matrix4() }, was: { value: new T.Matrix4() }, eye: { value: new T.Vector3() }, smear: { value: 0 }, seed: { value: 0 }, stand: { value: 90 }, vivid: { value: 0 } } });
    this.quad = new T.Mesh(new T.PlaneGeometry(2, 2), this.mat); this.quad.frustumCulled = false; this.page = new T.Scene(); this.page.add(this.quad); this.now = new T.Matrix4(); this.last = new T.Matrix4(); this.cut = true;
  }
  // Pictures with real brightness, smoothed edges and smaller copies of themselves: not every device has them.
  static can(r) {
    if (r.film !== undefined) return r.film; const gl = r.getContext(); let ok = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    if (ok) { const n = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES); ok = !!n && n.length > 0 && n[0] >= 2; } return (r.film = ok);
  }
  target() {
    const s = this.r.getDrawingBufferSize(this.size); if (this.t?.width === s.x && this.t.height === s.y) return this.t; this.t?.dispose();
    this.t = new T.WebGLRenderTarget(s.x, s.y, { type: T.HalfFloatType, samples: 4, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, stencilBuffer: false }); return this.t;
  }
  // dt: seconds since the last picture. cut: the camera has jumped. A picture that stands still has dt 0.
  render(scene, cam, dt = 0, cut = false) {
    const r = this.r; if (!this.on || !r.film) return r.render(scene, cam);
    const t = this.target(), u = this.mat.uniforms, before = r.getRenderTarget(); r.setRenderTarget(t); r.render(scene, cam); r.setRenderTarget(before);
    cam.updateMatrixWorld(); this.now.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    u.scene.value = t.texture; u.px.value.set(1 / t.width, 1 / t.height); u.back.value.copy(this.now).invert(); u.was.value.copy(this.last); u.eye.value.setFromMatrixPosition(cam.matrixWorld);
    u.smear.value = cut || this.cut || !(dt > 0) ? 0 : Math.min(1.5, 0.011 / dt); u.seed.value = (u.seed.value + 0.618) % 1; this.last.copy(this.now); this.cut = false; r.render(this.page, this.cam); // the shutter is open for 0.011 s
  }
  dispose() { this.t?.dispose(); this.mat.dispose(); this.quad.geometry.dispose(); }
}
