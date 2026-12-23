import { BALL_R } from './constants.js';
import { clamp, dist, hyp, lerp, rnd, rndN, segDist } from './util.js';
import { rollSpeed, solveKick } from './ball.js';

export const dirOf = (m, team) => (team === 0 ? 1 : -1) * m.ends; // which way a team attacks

export function nearestOpp(m, p, except = -1) {
  let best = 99;
  for (const o of m.players) if (o.team !== p.team && o.i !== except) best = Math.min(best, dist(o, p));
  return best;
}

export function release(m, p, v, spin, target = -1) {
  const b = m.ball;
  Object.assign(b, v, spin);
  b.owner = -1; b.held = false; b.freeT = 0;
  b.last = p.i; b.lastTeam = p.team; b.block = p.i; b.blockT = 0.35;
  b.target = target; b.shot = null;
  p.guard = 0;
  m.predT = 0;
}

// How open the lane from a to b is: roughly metres of clearance, less for long balls.
export function laneClear(m, team, a, b) {
  let clear = 6;
  const L = dist(a, b);
  for (const o of m.players) {
    if (o.team === team) continue;
    const s = segDist(o, a, b);
    if (s.t < 0.03) continue;
    clear = Math.min(clear, s.d - 0.09 * s.t * L); // defenders have longer to step in further along
  }
  return clear;
}

// Choose who a pass is meant for. aim is a direction the kicker is pointing, or null.
export function pickReceiver(m, p, aim, through) {
  let best = null, bestScore = -1e9;
  const d = dirOf(m, p.team);
  for (const q of m.players) {
    if (q.team !== p.team || q === p) continue;
    const dx = q.x - p.x, dz = q.z - p.z, L = hyp(dx, dz);
    if (L < 2) continue;
    let s = 0;
    if (aim) {
      const cos = (dx * aim.x + dz * aim.z) / L;
      s += cos * 9 - Math.max(0, 0.75 - cos) * 14;          // mostly: where are you pointing
      s -= Math.abs(L - 13) * 0.09;
      s += clamp(laneClear(m, p.team, p, q), -1, 3) * 0.7;
    } else {
      s += clamp(laneClear(m, p.team, p, q), -1, 3) * 1.5 - Math.abs(L - 11) * 0.1 + (dx * d) * 0.08;
    }
    if (through) s += dx * d * 0.12;
    if (q.gk) s -= 5;
    if (s > bestScore) { bestScore = s; best = q; }
  }
  return best;
}

export function doPass(m, p, { to, through = false, err = 1, lead = 1, setPiece = null }) {
  const b = m.ball, q = m.players[to];
  const d = dirOf(m, p.team), P = m.pitch;
  let L = dist(b, q);
  const tEst = L / 13;
  let x = q.x + q.vx * tEst * 0.8 * lead, z = q.z + q.vz * tEst * 0.8 * lead;
  if (through) {
    const run = clamp(4 + L * 0.28, 5, 11) * (m.format === 5 ? 0.7 : 1);
    x = q.x + d * run + q.vx * 0.2; z = q.z + q.vz * 0.5;
    q.runT = 1.8; q.runX = x + d * 3; q.runZ = z;
  }
  x = clamp(x, -P.length / 2 + 2, P.length / 2 - 2);
  z = clamp(z, -P.width / 2 + 1, P.width / 2 - 1);
  L = hyp(x - b.x, z - b.z);
  const skill = clamp((100 - p.r.pas) / 60, 0.1, 1);
  const pressure = nearestOpp(m, p) < 1.5 ? 1.5 : 1;
  const wob = rndN(m) * 0.045 * err * skill * pressure;
  const dx = x - b.x, dz = z - b.z;
  x = b.x + dx * Math.cos(wob) - dz * Math.sin(wob);
  z = b.z + dx * Math.sin(wob) + dz * Math.cos(wob);
  const clear = laneClear(m, p.team, b, { x, z });
  const loft = setPiece === 'corner' || setPiece === 'throw' || b.held || L > 30 || (L > 9 && clear < 0.7);
  if (loft) {
    const T = (b.held ? 0.4 : 0.55) + L * 0.034;
    const back = 18, ux = dx / L, uz = dz / L;
    const spin = { sx: -uz * back, sy: rndN(m) * 4, sz: ux * back };
    release(m, p, solveKick(b, { x, y: setPiece === 'corner' ? 1.7 : 0.3, z }, T, spin), spin, q.i);
  } else {
    const v = Math.min(24, rollSpeed(L, through ? 3.2 : 5.6)) * (1 + rndN(m) * 0.04 * err * skill);
    release(m, p, { vx: (x - b.x) / L * v, vy: 0.4, vz: (z - b.z) / L * v }, { sx: 0, sy: 0, sz: 0 }, q.i);
  }
  m.events.push({ type: 'pass', p: p.i, to: q.i, loft, through });
}

// power 0..1, aimZ -1..1 across the goal (null picks the side away from the goalkeeper).
export function doShot(m, p, { power, aimZ = null, err = 1, header = false, curl = 0 }) {
  const b = m.ball, P = m.pitch, d = dirOf(m, p.team);
  const gx = d * P.length / 2, half = P.goalW / 2;
  const L = hyp(gx - b.x, b.z);
  if (aimZ === null) {
    const k = m.players.find((q) => q.gk && q.team !== p.team);
    aimZ = (k ? (k.z > b.z * 0.3 ? -1 : 1) : 1) * 0.8;
  }
  const skill = clamp((100 - p.r.sho) / 60, 0.08, 1);
  const pressure = nearestOpp(m, p) < 1.4 ? 1.35 : 1;
  // Miss distance grows with range, a poor shooter, pressure and over-hitting it.
  const over = Math.max(0, power - 0.85) / 0.15;
  const miss = err * (0.16 + 0.042 * L) * (0.45 + skill) * pressure * (1 + over * 0.7);
  let z = clamp(aimZ, -1, 1) * (half - 0.42) + rndN(m) * miss * 0.85;
  let y = lerp(0.25, P.goalH - 0.35, Math.pow(power, 1.25)) + rndN(m) * miss * 0.42 + over * L * 0.022 * err;
  y = Math.max(BALL_R, y);
  const speed = header ? 11 + 6 * power : lerp(15, 30, Math.pow(power, 0.8)) * (0.88 + 0.12 * p.r.sho / 80);
  // Shots across the body bend back in towards the far corner.
  const bend = header ? 0 : (curl || Math.sign(z - b.z) * d) * lerp(26, 10, power) * clamp(L / 16, 0, 1);
  const spin = { sx: 0, sy: bend, sz: header ? 0 : d * 6 };
  const v = solveKick(b, { x: gx, y, z }, L / speed * 1.06, spin);
  release(m, p, v, spin);
  b.shot = { by: p.i, team: p.team, t: 0, seen: false, react: 0 };
  m.stats[p.team].shots++;
  m.events.push({ type: 'shot', p: p.i, power, header, dist: L });
}

export function doClear(m, p) {
  const b = m.ball, d = dirOf(m, p.team), P = m.pitch;
  const x = clamp(b.x + d * P.length * 0.38, -P.length / 2 + 3, P.length / 2 - 3);
  const z = clamp(b.z + (rnd(m) - 0.5) * P.width * 0.7, -P.width / 2 + 3, P.width / 2 - 3);
  const spin = { sx: 0, sy: 0, sz: d * 15 };
  release(m, p, solveKick(b, { x, y: 0.3, z }, 0.7 + hyp(x - b.x, z - b.z) * 0.032, spin), spin);
  m.events.push({ type: 'clear', p: p.i });
}
