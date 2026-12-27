// How a player catches the light: skin with pores and sweat that lets some light through, wet eyes, and cloth that creases
// as its wearer runs. One material for a whole body; which part a pixel belongs to follows from its place in the texture
// (atlas.js). The two small patterns are made here when the game starts and shared by everybody.
import * as T from '../../vendor/three.js';
import { relief, shade } from './atlas.js';
import { MOOD_HEAD, MOOD_VERTEX } from './moods.js';

const { floor, hypot, abs, min, max } = Math, N = 256;
const chance = (x, y, s) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const wrap = (v, n) => ((v % n) + n) % n;
function noise(x, y, nx, ny, s) { // smooth noise that repeats after nx by ny cells
  const ix = floor(x), iy = floor(y), fx = x - ix, fy = y - iy, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), at = (i, j) => chance(wrap(ix + i, nx), wrap(iy + j, ny), s);
  return (at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - v) + (at(0, 1) * (1 - u) + at(1, 1) * u) * v;
}
// A repeating picture from a height: red and green are its slope, blue the height or, for skin, blotches.
function pattern(height, steep, blue = null) {
  const h = new Float32Array(N * N), d = new Uint8Array(N * N * 4); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) h[y * N + x] = height(x / N, y / N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = (y * N + x) * 4, a = (u, v) => h[wrap(y + v, N) * N + wrap(x + u, N)];
    d[i] = max(0, min(255, 127.5 + (a(-1, 0) - a(1, 0)) * steep)); d[i + 1] = max(0, min(255, 127.5 + (a(0, -1) - a(0, 1)) * steep)); d[i + 2] = 255 * (blue ? blue(x / N, y / N) : h[y * N + x]); d[i + 3] = 255;
  }
  const t = new T.DataTexture(d, N, N); t.wrapS = t.wrapT = T.RepeatWrapping; t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t;
}
// Pores: little pits between fine lines.
const cells = (x, y, n, s) => { let a = 9, b = 9; const px = x * n, py = y * n, ix = floor(px), iy = floor(py); for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const u = wrap(ix + i, n), v = wrap(iy + j, n), q = hypot(ix + i + chance(u, v, s) - px, iy + j + chance(u, v, s + 1) - py); if (q < a) { b = a; a = q; } else if (q < b) b = q; } return [a, b]; };
const SKIN = { value: pattern((x, y) => { const [a, b] = cells(x, y, 34, 3); return min(1, (b - a) * 1.6) * 0.75 - max(0, 1 - a * 3.4) * 0.7 + 0.35 * noise(x * 60, y * 60, 60, 60, 5); }, 150, (x, y) => 0.5 * noise(x * 7, y * 7, 7, 7, 8) + 0.3 * noise(x * 19, y * 19, 19, 19, 9) + 0.2 * noise(x * 64, y * 64, 64, 64, 10)) };
// Creases: long soft ridges, bent and broken up, mostly running down the cloth.
const ridge = (x, y, nx, ny, s) => { const w = noise(x * 3, y * 3, 3, 3, s + 7) * 1.5, v = 1 - abs(2 * noise(x * nx + w, y * ny + w, nx, ny, s) - 1); return v * v * v; };
const FOLDS = { value: pattern((x, y) => 0.62 * ridge(x, y, 5, 2, 21) * (0.25 + 0.95 * noise(x * 4, y * 4, 4, 4, 31)) + 0.38 * ridge(x, y, 9, 5, 22) * noise(x * 6, y * 6, 6, 6, 32), 1500) };

// Light bends round skin, red the furthest, and shines through at the edge of a shadow.
const LIGHTS = T.ShaderChunk.lights_physical_pars_fragment.replace('vec3 irradiance = dotNL * directLight.color;', `vec3 irradiance = dotNL * directLight.color;
	vec3 through = skinPart * vec3(0.36, 0.13, 0.07); vec3 soft = clamp((dot(geometryNormal, directLight.direction) + through) / (1.0 + through), 0.0, 1.0); soft *= mix(vec3(1.0), soft, skinPart * 0.25);`)
  .replace(/reflectedLight\.directDiffuse \+= irradiance \* /, 'reflectedLight.directDiffuse += (skinPart > 0.0 ? soft * directLight.color : irradiance) * ');
if (!LIGHTS.includes('soft * directLight.color')) throw new Error('three.js has changed: see LIGHTS in skin.js');

export function playerMaterial(map, { keeper = false, seed = 0 } = {}) {
  const mat = new T.MeshStandardMaterial({ map, normalMap: relief, aoMap: shade, roughnessMap: shade, roughness: 1, metalness: 0, side: T.DoubleSide, envMapIntensity: 0.9 });
  const mood = new T.Vector4(0.15, 0, 0.05, 0), heat = { value: 0.4 }, own = { value: new T.Vector3(seed * 7.3, seed * 3.1, keeper ? 0 : 1) };
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { mood: { value: mood }, heat, own, pores: SKIN, folds: FOLDS });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${MOOD_HEAD} varying float vUp;`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvUp = normal.y;\n${MOOD_VERTEX}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D pores, folds; uniform vec3 own; uniform float heat; uniform vec4 mood; varying float vUp; float skinPart = 0.0;')
      .replace('#include <lights_physical_pars_fragment>', LIGHTS)
      .replace('#include <map_fragment>', `#include <map_fragment>
        bool head = vMapUv.x < 0.5 && vMapUv.y > 0.5, limb = vMapUv.x > 0.5 && vMapUv.y < 0.5 && vMapUv.y > 0.28, eye = vMapUv.x > 0.5 && vMapUv.x < 0.64 && vMapUv.y > 0.14 && vMapUv.y < 0.28, boot = vMapUv.x > 0.2 && vMapUv.y < 0.28, sock = vMapUv.x < 0.2 && vMapUv.y < 0.28;
        skinPart = head || (limb && own.z > 0.5) ? 1.0 : 0.0; bool cloth = skinPart < 0.5 && !eye && !boot && !limb && !sock; vec3 tile = vec3(0.5, 0.5, 0.5);
        if (skinPart > 0.5) {
          tile = texture2D(pores, vMapUv * (head ? 9.0 : 7.0)).rgb; float blotch = texture2D(pores, vMapUv * 2.3 + own.xy, 1.0).b - 0.5;
          diffuseColor.rgb *= 1.0 + blotch * vec3(0.16, 0.30, 0.34) + (tile.b - 0.5) * vec3(0.10, 0.16, 0.18); // never one even colour
          diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1))), diffuseColor.rgb, 0.86);
          if (!gl_FrontFacing) { diffuseColor.rgb = vec3(0.045, 0.012, 0.010); skinPart = 0.001; } // into the open mouth
        } else if (cloth) {
          vec2 fu = vMapUv * vec2(3.0, 2.6) + own.xy; float sway = 0.5 + 0.5 * sin(mood.x * 9.0 + own.x); // the creases change as he breathes and runs
          tile = mix(texture2D(folds, fu).rgb, texture2D(folds, fu * vec2(1.27, 0.83) + 0.37).rgb, 0.25 + 0.5 * sway); diffuseColor.rgb *= 0.90 + 0.34 * tile.b; if (!gl_FrontFacing) diffuseColor.rgb *= 0.45; // the inside of a collar or a sleeve
        } else if (eye) diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1))), diffuseColor.rgb, 0.6) * (0.74 - 0.5 * smoothstep(-0.1, 0.5, vUp)); // in the shadow of the lid`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        if (skinPart > 0.5) roughnessFactor = clamp(roughnessFactor * mix(1.0, 0.74, heat) + (tile.b - 0.5) * 0.22, 0.2, 1.0);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (skinPart > 0.5 || cloth) normal = normalize(normal + tbn * vec3((tile.xy - 0.5) * (cloth ? 0.85 : 0.42), 0.0));`);
  };
  mat.customProgramCacheKey = () => 'player'; return { mat, mood, heat };
}
