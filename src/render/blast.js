// The explosion at the goal: fire, sparks, shockwave, light on the grass, jets, confetti and flags in the scorers' colours.
// It knows nothing about the match, so any mode can use it:
//   const blast = new Blast(scene, pitch, { low, arcade, seats });
//   blast.go({ side: 1, y: 1, z: 0, colours: ['#ffd23c', '#1c3fa8'], power: 1 });   side: sign of the goal's x. power: up to about 1.6. flags: other colours for the flags. smoke: false leaves the goal in clear view
//   blast.update(dt);  blast.dispose();
// Every speck's path is worked out on the graphics chip from its start, so a running explosion costs the processor nothing.
// The light rises once and fades: nothing here may flicker over a large part of the screen (photosensitive epilepsy).
import * as T from '../../vendor/three.js';

const rand = (a, b) => a + Math.random() * (b - a), pick = (l) => l[(Math.random() * l.length) | 0];
const PREMULTIPLIED = { transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor };
const calm = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

// Shirt colours as light: black and navy cannot glow, so lift them, and give a plain white or grey side some gold.
export function glowColours(list) {
  const out = [], hsl = {};
  for (const k of list) {
    const c = new T.Color(k); c.getHSL(hsl, T.SRGBColorSpace);
    if (hsl.s < 0.18) { if (hsl.l > 0.6) c.set('#ffffff'); else continue; } else c.setHSL(hsl.h, Math.max(0.75, hsl.s), Math.min(0.66, Math.max(0.52, hsl.l)), T.SRGBColorSpace);
    if (!out.some((o) => Math.abs(o.r - c.r) + Math.abs(o.g - c.g) + Math.abs(o.b - c.b) < 0.25)) out.push(c);
  }
  if (!out.length) out.push(new T.Color('#ffffff'));
  if (out.length < 2) out.push(new T.Color(out[0].r > 0.9 && out[0].g > 0.9 ? '#ffc53a' : '#ffffff'));
  return out;
}

// Where a speck is after t seconds, slowed by the air and pulled down.
const PATH = `
  vec3 path(vec3 o, vec3 v, float drag, float g, float t) {
    float e = (1.0 - exp(-drag * t)) / drag; vec3 p = o + v * e; p.y += g / drag * e - g * t / drag; return p;
  }`;

// n small rectangles drawn in one call. Kind 0: a spark, stretched along its flight. Kind 1: a piece of tumbling paper.
function specks(n, time, fade) {
  const quad = new T.PlaneGeometry(1, 1), geo = new T.InstancedBufferGeometry(), at = {}; geo.index = quad.index; geo.setAttribute('position', quad.attributes.position);
  for (const k of ['from', 'speed', 'kind', 'tint']) geo.setAttribute(k, (at[k] = new T.InstancedBufferAttribute(new Float32Array(n * 4), 4)));
  const mat = new T.ShaderMaterial({ ...PREMULTIPLIED, side: T.DoubleSide, uniforms: { uT: time, uF: fade },
    // from: place, delay. speed: velocity, drag. kind: life, size, gravity, kind. tint: colour, how solid
    vertexShader: `attribute vec4 from, speed, kind, tint; uniform float uT, uF; varying vec4 vC; varying vec2 vU; varying float vK; ${PATH}
      void main() {
        float t = uT - from.w, f = t / kind.x; vU = position.xy * 2.0; vK = kind.w; vC = vec4(0.0);
        if (f < 0.0 || f > 1.0 || uF < 0.01) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
        vec3 p = path(from.xyz, speed.xyz, speed.w, kind.z, t);
        if (kind.w < 0.5) {
          p.y = abs(p.y) + 0.02; vec3 q = path(from.xyz, speed.xyz, speed.w, kind.z, max(0.0, t - 0.05)); q.y = abs(q.y) + 0.02;
          vec4 a = viewMatrix * vec4(p, 1.0), b = viewMatrix * vec4(q, 1.0); vec3 d = a.xyz - b.xyz; float w = max(kind.y, -a.z * 0.0011) * (1.0 - f * 0.6);
          vec3 along = length(d) > 0.001 ? normalize(d) : vec3(1.0, 0.0, 0.0), across = normalize(cross(along, a.xyz) + vec3(0.0, 1e-5, 0.0));
          vec3 m = mix(b.xyz, a.xyz, position.x + 0.5) + along * position.x * w + across * position.y * w; gl_Position = projectionMatrix * vec4(m, 1.0);
          float k = (1.0 - f) * (1.0 - f); vC = vec4(mix(tint.rgb, vec3(1.0, 0.95, 0.8), k * k * k * 0.6) * k * 1.9 * uF, 0.0);
        } else {
          float h = fract(from.x * 7.3 + from.z * 3.1 + speed.x), s = 3.0 + h * 5.0, air = min(1.0, t);
          p.x += sin(t * 1.7 + h * 40.0) * 0.35 * air; p.z += cos(t * 1.3 + h * 70.0) * 0.35 * air; bool down = p.y < 0.03; p.y = max(p.y, 0.03);
          float a = down ? h * 6.0 : t * s + h * 9.0, b = down ? 1.5708 : t * s * 0.7 + h * 5.0;
          vec3 u = vec3(cos(a), 0.0, sin(a)), n = vec3(-sin(a) * sin(b), cos(b), cos(a) * sin(b)); if (down) n = vec3(-sin(a), 0.0, cos(a));
          p += (u * position.x + n * position.y * 0.6) * kind.y * smoothstep(1.0, 8.0, distance(p, cameraPosition)); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
          float shine = 0.55 + 0.6 * abs(sin(b + a * 0.3)), o = min(1.0, (1.0 - f) * 5.0) * uF; vC = vec4(tint.rgb * shine * o, o);
        }
      }`,
    fragmentShader: `varying vec4 vC; varying vec2 vU; varying float vK;
      void main() { float k = vK < 0.5 ? smoothstep(1.0, 0.1, abs(vU.y)) * smoothstep(1.0, 0.5, abs(vU.x)) : 1.0; gl_FragColor = vC * k;
        #include <colorspace_fragment>
      }` });
  const mesh = new T.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = 6; let i = 0;
  return { mesh, n, start() { i = 0; }, done() { geo.instanceCount = i; for (const k in at) at[k].needsUpdate = true; },
    add(x, y, z, vx, vy, vz, c, { delay = 0, drag = 1.5, life = 1, size = 0.06, fall = 9, paper = 0 } = {}) {
      if (i >= n) return; const j = i++ * 4; at.from.array.set([x, y, z, delay], j); at.speed.array.set([vx, vy, vz, drag], j); at.kind.array.set([life, size, fall, paper], j); at.tint.array.set([c.r, c.g, c.b, 1], j);
    } };
}

// Rolling balls of fire that turn into coloured smoke.
function clouds(n, time, fade) {
  const quad = new T.PlaneGeometry(2, 2), geo = new T.InstancedBufferGeometry(), at = {}; geo.index = quad.index; geo.setAttribute('position', quad.attributes.position);
  for (const k of ['from', 'speed', 'tint']) geo.setAttribute(k, (at[k] = new T.InstancedBufferAttribute(new Float32Array(n * 4), 4)));
  const mat = new T.ShaderMaterial({ ...PREMULTIPLIED, uniforms: { uT: time, uF: fade },
    // from: place, delay. speed: velocity, life. tint: colour, size
    vertexShader: `attribute vec4 from, speed, tint; uniform float uT; varying vec2 vU; varying vec3 vC; varying vec2 vA; ${PATH}
      void main() {
        float t = uT - from.w, f = t / speed.w, h = fract(from.x * 9.1 + from.z * 5.7 + speed.y); vC = tint.rgb; vA = vec2(f, h);
        if (f < 0.0 || f > 1.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
        vec4 p = viewMatrix * vec4(path(from.xyz, speed.xyz, 2.6, -0.9, t), 1.0); float s = tint.w * (0.25 + 0.95 * (1.0 - exp(-t * 5.0)) + f * 0.5), a = h * 6.28 + t * (h - 0.5) * 1.6;
        vU = position.xy; p.xy += mat2(cos(a), -sin(a), sin(a), cos(a)) * position.xy * s; gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `uniform float uF; varying vec2 vU; varying vec3 vC; varying vec2 vA;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5); }
      float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        float r = length(vU), f = vA.x; if (r > 1.0) discard; vec2 q = vU * 2.2 + vA.y * 50.0; float n = noise(q + vec2(0.0, -f * 1.5)) * 0.65 + noise(q * 2.3 + 7.0) * 0.35;
        float body = smoothstep(1.0, 0.25, r + (n - 0.5) * 0.9), heat = clamp((1.0 - f * 1.75) * 1.2 + (n - 0.5) * 1.5 - r * 0.5, 0.0, 1.0);
        float a = body * (1.0 - smoothstep(0.3, 1.0, f)) * uF * mix(0.3, 0.92, heat);
        // Hottest in the middle: cream, then the shirt colour, then its deep shade, then grey smoke.
        vec3 deep = vC * vC * 0.45, fire = mix(mix(deep, vC, smoothstep(0.08, 0.45, heat)), vec3(1.0, 0.94, 0.78), smoothstep(0.62, 0.98, heat)), smoke = mix(vC * 0.55, vec3(0.22, 0.23, 0.27), 0.2 + f * 0.5) * (0.45 + 0.8 * n);
        gl_FragColor = vec4(mix(smoke, fire, smoothstep(0.02, 0.2, heat)), 1.0);
        #include <colorspace_fragment>
        gl_FragColor = vec4(gl_FragColor.rgb * a, a * mix(0.95, 0.7, heat));
      }` });
  const mesh = new T.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = 5; let i = 0;
  return { mesh, n, start() { i = 0; }, done() { geo.instanceCount = i; for (const k in at) at[k].needsUpdate = true; },
    add(x, y, z, vx, vy, vz, c, size, life, delay) { if (i >= n) return; const j = i++ * 4; at.from.array.set([x, y, z, delay], j); at.speed.array.set([vx, vy, vz, life], j); at.tint.array.set([c.r, c.g, c.b, size], j); } };
}

// Big flags among the fans: up when the goal goes in, swinging, then down again.
function flags(seats, n, rise) {
  const cloth = new T.PlaneGeometry(1, 1, 10, 1).translate(0.5, 0, 0), geo = new T.InstancedBufferGeometry(); geo.index = cloth.index; geo.setAttribute('position', cloth.attributes.position);
  const spot = new Float32Array(n * 4); for (let i = 0; i < n; i++) { const s = seats[(Math.random() * seats.length) | 0]; spot.set([s[0], s[1], s[2], Math.random()], i * 4); }
  geo.setAttribute('spot', new T.InstancedBufferAttribute(spot, 4)); geo.instanceCount = n;
  const mat = new T.ShaderMaterial({ side: T.DoubleSide, uniforms: { ...T.UniformsUtils.clone(T.UniformsLib.fog), uT: { value: 0 }, uR: rise, a: { value: new T.Color() }, b: { value: new T.Color() } }, fog: true,
    vertexShader: `attribute vec4 spot; uniform float uT, uR; varying vec3 vP; varying float vH;
      #include <fog_pars_vertex>
      void main() {
        float h = spot.w, up = smoothstep(h * 0.5, h * 0.5 + 0.5, uR), size = 1.2 + h * 0.8, swing = sin(uT * (2.6 + h * 1.6) + h * 30.0) * 0.75;
        float wave = sin(position.x * 5.0 - uT * 9.0 + h * 20.0) * 0.16 * position.x; vec2 q = vec2(position.x * 1.5, position.y + wave) * size; q.y += 1.5 + size * 0.5;
        q = mat2(cos(swing), sin(swing), -sin(swing), cos(swing)) * q; vec2 to = normalize(cameraPosition.xz - spot.xz);
        vec3 p = spot.xyz + vec3(to.y, 0.0, -to.x) * q.x + vec3(0.0, 0.9 + q.y - (1.0 - up) * 5.0, 0.0) + vec3(to.x, 0.0, to.y) * 0.5; vP = vec3(position.xy, wave / 0.16); vH = up < 0.02 ? -1.0 : h;
        vec4 mvPosition = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform vec3 a, b; varying vec3 vP; varying float vH;
      #include <fog_pars_fragment>
      void main() { if (vH < 0.0) discard; float y = vP.y + 0.5, k = vH < 0.35 ? step(0.5, y) : vH < 0.65 ? step(abs(y - 0.5), 0.17) : vH < 0.85 ? step(0.5, fract(vP.x * 2.0)) : step(y, vP.x);
        gl_FragColor = vec4(mix(a, b, k) * (0.62 + 0.28 * vP.z), 1.0);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }` });
  const mesh = new T.Mesh(geo, mat); mesh.frustumCulled = false; mesh.visible = false; return mesh;
}

export class Blast {
  constructor(scene, P, { low = false, arcade = false, seats = [] } = {}) {
    this.P = P; this.low = low; this.arcade = arcade; const g = (this.group = new T.Group()); scene.add(g);
    this.time = { value: 99 }; this.fade = { value: 1 }; this.rise = { value: 0 }; this.lit = 0; this.quake = 0; this.colour = new T.Color('#ffffff'); this.at = new T.Vector3(); this.power = 1; this.ending = false; this.thin = 1; this.n = this.sum = 0;
    this.specks = specks(low ? 700 : 1900, this.time, this.fade); this.clouds = clouds(low ? 20 : 42, this.time, this.fade); g.add(this.specks.mesh, this.clouds.mesh);
    if (seats.length) g.add((this.flags = flags(seats, low ? 50 : 110, this.rise)));

    // The bubble of pressure, bright only round its rim.
    this.bubble = new T.Mesh(new T.SphereGeometry(1, 36, 18, 0, Math.PI * 2, 0, Math.PI / 2), new T.ShaderMaterial({ ...PREMULTIPLIED, side: T.DoubleSide, uniforms: { c: { value: this.colour }, k: { value: 0 } },
      vertexShader: 'varying vec3 n, e; void main(){ vec4 q = modelViewMatrix * vec4(position, 1.0); n = normalMatrix * normal; e = -q.xyz; gl_Position = projectionMatrix * q; }',
      fragmentShader: 'uniform vec3 c; uniform float k; varying vec3 n, e; void main(){ float r = pow(max(0.0, 1.0 - abs(dot(normalize(n), normalize(e)))), 3.0); gl_FragColor = vec4(mix(c, vec3(1.0), r * 0.5) * (r * 0.8 + 0.006) * k, 0.0);\n#include <colorspace_fragment>\n}' }));
    this.bubble.renderOrder = 4; this.bubble.frustumCulled = false; g.add(this.bubble);

    // On the ground: the glow of the fire, and the shockwave running out over the grass.
    const S = (this.reach = arcade ? 22 : 19);
    this.floor = new T.Mesh(new T.PlaneGeometry(S * 2, S * 2).rotateX(-Math.PI / 2), new T.ShaderMaterial({ ...PREMULTIPLIED, uniforms: { c: { value: this.colour }, uT: this.time, glow: { value: 0 }, S: { value: S } },
      vertexShader: 'varying vec2 v; uniform float S; void main(){ v = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 c; uniform float uT, glow, S; varying vec2 v;
        float ring(float r, float t) { float at = S * (1.0 - exp(-t * 2.6)), d = r - at, on = step(0.0, t) * max(0.0, 1.0 - t / 1.1); return on * on * (smoothstep(0.45, 0.0, abs(d)) + step(d, 0.0) * exp(d * 0.55) * 0.35); }
        void main() { float r = length(v), edge = smoothstep(S, S * 0.75, r), a = atan(v.y, v.x), streak = 0.75 + 0.25 * sin(a * 23.0 + sin(a * 7.0) * 3.0);
          float light = glow * exp(-r * r / (S * S * 0.09)) * 0.5, w = ring(r, uT) + 0.6 * ring(r, uT - 0.28);
          gl_FragColor = vec4((mix(c, vec3(1.0), 0.3) * w * streak * 0.8 + c * light) * edge, 0.0);
          #include <colorspace_fragment>
        }` }));
    this.floor.position.y = 0.045; this.floor.renderOrder = 1; g.add(this.floor);
    // Real light on players and grass. Always present, because adding a light later would stop the game to rebuild its shaders.
    if (!low) { this.lamp = new T.PointLight('#ffffff', 0, 34, 1.5); g.add(this.lamp); }
    this.show();
  }

  go({ side = 1, y = 1, z = 0, colours = ['#ffffff'], flags = colours, power = 1, smoke = true }) {
    this.thinOut(); const P = this.P, X = (side * P.length) / 2, cs = glowColours(colours), gold = new T.Color('#ffc25a'), hot = cs.concat(cs[0], gold), k = Math.sqrt(power), S = this.specks, C = this.clouds, many = (n) => Math.round(n * (this.low ? 0.4 : 1) * this.thin * power), papers = colours.map((c) => new T.Color(c)).concat(cs);
    y = Math.min(P.goalH, Math.max(0.5, y)); z = Math.max(-P.goalW / 2 + 0.3, Math.min(P.goalW / 2 - 0.3, z));
    this.time.value = 0; this.fade.value = 1; this.ending = false; this.power = power; this.quake = calm() ? 0.15 : k; this.colour.copy(cs[0]); this.at.set(X - side * 0.4, y, z);
    if (this.flags) { const u = this.flags.material.uniforms; u.a.value.set(flags[0]); u.b.value.set(flags.find((c) => new T.Color(c).getHex() !== u.a.value.getHex()) ?? '#ffffff'); }

    C.start(); // a ball of fire, then a wall of it rolling out of the goal
    const puffs = smoke ? Math.round(C.n * this.thin) : 0; for (let i = 0; i < puffs; i++) { const core = i < puffs * 0.4, a = rand(0, 6.28), s = core ? rand(0.5, 5) : rand(4, 13), up = core ? rand(1, 9) : rand(0.5, 6); C.add(X - side * 0.2, y + rand(-0.3, 0.6), z + rand(-0.8, 0.8), (Math.cos(a) * 0.6 - side * 0.55) * s * k, up * k, Math.sin(a) * s * k, core || Math.random() < 0.8 ? cs[0] : cs[1], rand(1.7, core ? 3.8 : 2.9) * k, rand(0.7, 1.7), core ? rand(0, 0.05) : rand(0.02, 0.16)); }
    C.done();

    S.start();
    for (let i = many(430); i--;) { const a = rand(0, 6.28), e = Math.asin(rand(0.02, 1)), s = rand(9, 34) * k, f = Math.cos(e) * s; S.add(X, y, z, Math.cos(a) * f * 0.8 - side * s * 0.25, Math.sin(e) * s * 0.8, Math.sin(a) * f, pick(hot), { drag: rand(1.6, 3), life: rand(0.5, 1.7), size: rand(0.035, 0.09), fall: 11 }); }
    // Jets of sparks from behind the goal line and along the far side, one after another.
    const jets = []; for (let i = 0; i < 6; i++) { const w = (i < 3 ? -1 : 1) * (P.goalW / 2 + 1.5 + (i % 3) * 2.6); jets.push([X + side * 1.9, w, 0.18 + (i % 3) * 0.16]); }
    for (let i = 0; i < 4; i++) jets.push([X - side * (2 + i * 4), -P.width / 2 - 1.6, 0.5 + i * 0.14]);
    for (const [x, w, d] of jets) for (let i = many(38); i--;) { const c = pick(hot), t = Math.random(); S.add(x, 0.3, w, rand(-1.1, 1.1), rand(10, 17) * k, rand(-1.1, 1.1), c, { delay: d + t * 1.1, drag: 1.1, life: rand(0.55, 1.1), size: rand(0.04, 0.08), fall: 14 }); }
    // Paper from cannons beside the goal and along both touchlines, so that it is still falling round the scorer.
    const guns = [[X + side, -P.goalW / 2 - 2], [X + side, P.goalW / 2 + 2], [X - side * 1, -P.width / 2 - 1.5], [X - side * 9, -P.width / 2 - 1.5], [X - side * 1, P.width / 2 + 1], [X - side * 9, P.width / 2 + 1]];
    for (let i = many(640); i--;) { const [x, w] = guns[i % guns.length], c = pick(papers), end = i % guns.length < 2, s = rand(8, 19); S.add(x, 0.8, w, end ? -side * s * rand(0.2, 1) : rand(-7, 7), rand(11, 21), end ? rand(-8, 8) : -Math.sign(w) * s * rand(0, 0.6), c, { delay: rand(0.1, 0.5) + (end ? 0 : rand(0, 0.9)), drag: 1.7, life: rand(3.6, 6), size: rand(0.13, 0.22), fall: 3.4, paper: 1 }); }
    S.done(); this.show();
  }
  // Called with the real length of each frame. A device that slows down during one explosion gets a lighter one next time.
  pace(dt) { this.n++; this.sum += dt; }
  thinOut() { if (this.n > 20 && this.n / this.sum < 45) this.thin = Math.max(0.35, this.thin * 0.65); this.n = this.sum = 0; }
  // The match goes on: let what is left fade away.
  end() { this.ending = true; }

  show() { const on = this.time.value < 7 && this.fade.value > 0.01; this.group.children.forEach((o) => { if (!o.isLight) o.visible = on; }); if (this.flags) this.flags.visible = this.rise.value > 0.01; const t = this.time.value; this.clouds.mesh.visible = on && t < 2; this.bubble.visible = on && t < 0.8; this.floor.visible = on && t < 2.4; return on; }

  update(dt) {
    const t = (this.time.value += dt), k = Math.sqrt(this.power);
    if (this.ending) this.fade.value = Math.max(0, this.fade.value - dt * 1.4);
    this.rise.value += ((t < 5.5 && !this.ending ? 1 : 0) - this.rise.value) * Math.min(1, dt * (t < 5.5 ? 3 : 1.6)); if (this.flags) this.flags.material.uniforms.uT.value += dt;
    this.lit = t < 3 ? Math.min(1, t / 0.07) * Math.exp(-Math.max(0, t - 0.07) * 2.3) * this.fade.value : 0; this.quake *= Math.exp(-dt * 3.4);
    if (this.lamp) { this.lamp.intensity = this.lit * 90 * k; this.lamp.position.set(this.at.x - Math.sign(this.at.x) * 1.2, this.at.y + 1.8, this.at.z); this.lamp.color.copy(this.colour).lerp(WHITE, 0.25); }
    if (!this.show()) return;
    this.bubble.position.set(this.at.x, 0, this.at.z); this.bubble.scale.setScalar((0.6 + 13 * (1 - Math.exp(-t * 4.2))) * k); this.bubble.material.uniforms.k.value = Math.max(0, 1 - t / 0.75) ** 1.6 * 1.3;
    this.floor.position.x = this.at.x; this.floor.position.z = this.at.z; this.floor.material.uniforms.glow.value = this.lit * (this.low ? 0.8 : 0.3);
  }
  dispose() { this.group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); this.lamp?.dispose(); this.group.removeFromParent(); }
}
const WHITE = new T.Color('#ffffff');
