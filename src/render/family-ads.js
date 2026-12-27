// The adverts for the family's other games, on the screens round the pitch in a shootout. The picture is assets/family-ads.webp:
// two adverts side by side, made by tools/art/ads. It wraps, so that the goal has one on each side of it and both are always in view.
import * as T from '../../vendor/three.js';

const FILE = new URL('../../assets/family-ads.webp', import.meta.url).href, SHAPE = 8; // the picture is eight times as wide as it is high
const TALL = 1.5; // metres: the screens behind the goals are this high here, so that the faces can be made out

// screens: from stadium.js, { mesh, glow, len, h, end }. end: +1 or -1 behind a goal, else 0.
export function showFamilyAds(screens) {
  const map = new T.TextureLoader().load(FILE), made = [map]; Object.assign(map, { colorSpace: T.SRGBColorSpace, wrapS: T.RepeatWrapping, anisotropy: 8 });
  for (const { mesh, glow, len, h, end } of screens) {
    const high = end ? TALL : h, n = len / (high * SHAPE), t = map.clone(); made.push(t);
    t.repeat.x = n; t.offset.x = (end * mesh.position.z * n) / len - n / 2; // the join of the two adverts goes behind the middle of the goal
    if (end) { mesh.scale.y = high / h; mesh.position.y += (high - h) / 2; }
    mesh.material[4].map = t; mesh.material[4].color.setScalar(0.86); glow.material.map = null; glow.material.color.set('#6a4a86'); glow.material.needsUpdate = true;
  }
  return { dispose() { for (const t of made) t.dispose(); } };
}
