import { DT, RUN } from './constants.js';
import { clamp, hyp, lerp, wrap } from './util.js';

// A player as the match sees them. Looks and names stay in the data; the match only needs
// numbers, so the whole state can be copied, sent over a network, or replayed.
export function newPlayer(i, team, slot, info) {
  return {
    i, team, slot, pos: slot.pos, gk: slot.pos === 'GK',
    id: info.id, star: !!info.star,
    r: info.ratings,                 // { pac, sho, pas, dri, def, phy, gk } 0..100
    height: info.height, left: info.foot === 'L',
    x: 0, z: 0, y: 0, vx: 0, vz: 0,
    face: 0,                         // heading: 0 looks along +z, PI/2 along +x
    lean: 0, stride: 0,              // for animation
    stamina: 1,
    act: null,                       // { type, t, dur, hit, ... } while kicking, tackling, diving
    guard: 0,                        // seconds of protection left from a skill move
    skillCd: 0, tackleCd: 0,
    // computer brain
    tx: 0, tz: 0, sprint: false, thinkT: 0, runT: 0, runX: 0, runZ: 0, dirX: 0, dirZ: 0,
  };
}

export const topSpeed = (p, sprint) => {
  const pace = 0.8 + 0.2 * (p.r.pac / 75);
  const base = sprint ? lerp(RUN.jog * 1.18, RUN.sprint, clamp(p.stamina * 2.5, 0, 1)) : RUN.jog;
  return base * pace;
};

// Move p towards the direction (dx,dz), length 0..1. Speed changes take time, and fast players
// cannot turn on the spot: that is where the feeling of weight comes from.
export function movePlayer(p, dx, dz, sprint, mult = 1) {
  const len = hyp(dx, dz);
  if (len > 1) { dx /= len; dz /= len; }
  sprint = sprint && len > 0.3;
  const top = topSpeed(p, sprint) * mult;
  const wx = dx * top, wz = dz * top;
  const sp = hyp(p.vx, p.vz);
  let ex = wx - p.vx, ez = wz - p.vz;
  if (sp > 0.6) {
    // Split the wanted change into along-the-run and sideways parts with separate limits.
    const ux = p.vx / sp, uz = p.vz / sp;
    const along = ex * ux + ez * uz, side = -ex * uz + ez * ux;
    const agility = 0.8 + 0.25 * (p.r.dri / 75);
    const up = RUN.accel * Math.max(0.16, 1 - Math.pow(sp / (top + 0.6), 1.6));
    const a = clamp(along, -RUN.brake * DT, up * DT);
    const s = clamp(side, -RUN.turnGrip * agility * DT, RUN.turnGrip * agility * DT);
    p.vx += ux * a - uz * s; p.vz += uz * a + ux * s;
    p.lean = lerp(p.lean, clamp(s / DT / 15, -1, 1) * Math.min(1, sp / 6), 0.15);
  } else {
    const e = hyp(ex, ez), lim = RUN.accel * DT;
    if (e > lim) { ex *= lim / e; ez *= lim / e; }
    p.vx += ex; p.vz += ez;
    p.lean *= 0.85;
  }
  if (sprint && sp > 5) p.stamina = Math.max(0, p.stamina - DT / 14);
  else p.stamina = Math.min(1, p.stamina + DT / (len > 0.2 ? 22 : 9));
}

export function turnTo(p, angle, rate = 11) {
  p.face = wrap(p.face + clamp(wrap(angle - p.face), -rate * DT, rate * DT));
}

export function integrate(p) {
  p.x += p.vx * DT; p.z += p.vz * DT;
  p.stride += hyp(p.vx, p.vz) * DT;
}

// Keep bodies from passing through each other.
export function separate(players) {
  for (let i = 0; i < players.length; i++) {
    const a = players[i];
    for (let j = i + 1; j < players.length; j++) {
      const b = players[j];
      const dx = b.x - a.x, dz = b.z - a.z, d2 = dx * dx + dz * dz;
      if (d2 > 0.36 || d2 < 1e-9) continue;
      const d = Math.sqrt(d2), push = (0.6 - d) * 0.5;
      const wa = b.r.phy / (a.r.phy + b.r.phy);
      const ux = dx / d, uz = dz / d;
      a.x -= ux * push * 2 * wa; a.z -= uz * push * 2 * wa;
      b.x += ux * push * 2 * (1 - wa); b.z += uz * push * 2 * (1 - wa);
    }
  }
}
