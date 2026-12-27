// The spectators: small pictures of modelled people (tools/art/fans.py) that turn to face the camera, all drawn in one call.
import * as T from '../../vendor/three.js';

export const PEOPLE = 32, POSES = 4; // the picture's columns, and its rows: sitting, standing, both arms up, a scarf or a fist up
// What a person in the list can be, besides a fan.
export const FAN = 0, STEWARD = 1, SEATED = 2; // stewards stand, seated people never get up

// Clothes people wear to a match when they are not in club colours.
const PLAIN = ['#14171d', '#1b2230', '#23262b', '#39404a', '#2a3a55', '#5b616a', '#8d9096', '#c9c8c4', '#5a2a2a', '#3d4a38', '#6d5b44', '#1d1f24'];

// people: [[x, y, z, light, kind, away, colour?], ...]. u: the stadium's shared time, joy, wave and glow.
export function makeCrowd(people, { pictures, dye, home, away, u, fog }) {
  const n = people.length, quad = new T.PlaneGeometry(1.4, 2.24).translate(0, 1.05, 0), geo = new T.InstancedBufferGeometry(); geo.index = quad.index; geo.setAttribute('position', quad.attributes.position); geo.setAttribute('uv', quad.attributes.uv);
  const seat = new Float32Array(n * 4), tint = new Float32Array(n * 4), c = new T.Color(), kits = [home, away], { random } = Math;
  people.forEach(([x, y, z, light, kind, side, colour], i) => {
    const k = kits[side], r = random(); let club = false;
    if (colour) c.set(colour); else if (r < 0.2 + 0.16 * Math.sin(x * 0.21 + z * 0.17 + y)) { c.set(k.shirt); club = true; } else if (r > 0.96) { c.set(k.shirt2); club = true; } else c.set(PLAIN[(random() * PLAIN.length) | 0]);
    c.offsetHSL((random() - 0.5) * 0.016, club ? -0.12 : -0.04, (random() - 0.6) * 0.17); if (club) c.multiplyScalar(0.5 + random() * 0.4); // colours come in patches, and most people wear a coat
    seat.set([x, y, z, light * (kind ? 1 : 0.72) * (0.7 + random() * 0.45)], i * 4); tint.set([c.r, c.g, c.b, ((random() * PEOPLE) | 0) + 100 * kind + 1000 * side], i * 4);
  });
  geo.setAttribute('seat', new T.InstancedBufferAttribute(seat, 4)); geo.setAttribute('tint', new T.InstancedBufferAttribute(tint, 4)); geo.instanceCount = n;
  const wool = (k) => { const a = new T.Color(k.shirt), b = new T.Color(k.shirt2); if (Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b) < 0.25) b.set(a.r + a.g + a.b > 1.4 ? '#1a2036' : '#d8d8d4'); return [a.multiplyScalar(0.8), b.multiplyScalar(0.8)]; }; // a scarf needs two colours
  const mat = new T.ShaderMaterial({
    uniforms: { ...T.UniformsUtils.clone(T.UniformsLib.fog), people: { value: pictures }, dye: { value: dye }, wool: { value: [...wool(home), ...wool(away)] }, uT: u.time, uJ: u.joy, uW: u.wave, uG: u.glow }, fog: true,
    // Soft edges from the screen's own smoothing. The picture's see-through value must not reach the page behind.
    alphaToCoverage: true, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.ZeroFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor,
    vertexShader: `attribute vec4 seat, tint; uniform float uT, uJ; uniform vec4 uW; uniform vec3 uG, wool[4]; varying vec2 vU; varying float vL, vH; varying vec3 vC, vA, vB, vG;
      #include <fog_pars_vertex>
      void main() { // uW: a goal's x and z, how wild the fans are, seconds since. The eruption runs round the stands from the goal
        float gap = distance(seat.xz, uW.xy), erupt = uW.z * smoothstep(0.0, 0.35, uW.w - gap / 75.0); vG = uG * exp(-gap * gap / 700.0);
        float h = fract(sin(dot(seat.xz, vec2(12.9, 78.2))) * 43758.5), h2 = fract(h * 91.7), who = mod(tint.w, 100.0), kind = mod(floor(tint.w / 100.0), 10.0), side = floor(tint.w / 1000.0), fan = 1.0 - step(0.5, kind);
        float up = max(step(h, 0.05 + uJ * 1.05), step(0.1, erupt)) * fan, wild = max(step(0.55, uJ) * step(h2, uJ * 0.95 - 0.1), step(h2, erupt * 1.3)), beat = floor(uT * (2.0 + h2 * 2.0) + h * 9.0);
        float pose = kind > 1.5 ? 0.0 : kind > 0.5 ? 1.0 : up < 0.5 ? 0.0 : (wild > 0.5 && mod(beat, 4.0) < 2.6) ? (h2 > 0.45 ? 2.0 : 3.0) : h2 > 0.93 ? 3.0 : 1.0;
        vec3 p = seat.xyz; p.y += pose < 0.5 ? 0.40 : 0.0; p.y += up * uJ * uJ * 0.26 * abs(sin(uT * (4.5 + h * 2.5) + h * 6.28)); p.y += fan * erupt * 0.55 * abs(sin(uT * (6.0 + h * 2.5) + h * 6.28));
        vec2 to = normalize(cameraPosition.xz - p.xz); float sway = sin(uT * (0.7 + h2) + h * 20.0) * 0.02 * (1.0 + uJ), size = 0.94 + 0.12 * h2;
        p.xz += vec2(to.y, -to.x) * (position.x * size + sway * position.y); p.y += position.y * size;
        vU = vec2((who + uv.x) / ${PEOPLE}.0, (${POSES - 1}.0 - pose + uv.y) / ${POSES}.0); vC = tint.rgb; vL = seat.w * (0.97 + 0.03 * sin(uT + h * 40.0));
        vH = kind > 0.5 ? 0.75 + 0.25 * uv.y : uv.y / (pose < 0.5 ? 0.42 : 0.74); // how far up the person: the row in front keeps the light off the rest
        vA = side < 0.5 ? wool[0] : wool[2]; vB = side < 0.5 ? wool[1] : wool[3];
        vec4 mvPosition = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform sampler2D people, dye; varying vec2 vU; varying float vL, vH; varying vec3 vC, vA, vB, vG;
      #include <fog_pars_fragment>
      void main() { vec4 t = texture2D(people, vU, 1.4); // the lens is on the players: the fans are a little out of focus
        float a = clamp((t.a - 0.42) / max(fwidth(t.a), 0.08) + 0.5, 0.0, 1.0); if (a < 0.1) discard;
        vec3 m = texture2D(dye, vU, 1.4).rgb, c = t.rgb * mix(vec3(0.9), mix(mix(vC, vA, m.g), vB, m.b) * 1.7, clamp(m.r + m.g + m.b, 0.0, 1.0));
        c = mix(vec3(dot(c, vec3(0.3, 0.6, 0.1))), c, 0.72) * 0.74; gl_FragColor = vec4(c * (vL * mix(0.16, 1.0, smoothstep(0.12, 0.85, vH)) + vG), a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }` });
  const mesh = new T.Mesh(geo, mat); mesh.frustumCulled = false; return mesh;
}
