import { ARCADE, BALL_R, HOLD, SETKICK } from './constants.js';
import { clamp, dist, hyp, lerp, rnd, rndN, segDist, wrap } from './util.js';
import { flyBall, rollSpeed, solveKick } from './ball.js';
import { noteOffside } from './rules.js';
import { bendOf, launch, spinOf } from './spins.js';
import { doWild, strike } from './powers.js';
import { wildKick } from './flights.js';

export const dirOf = (m, team) => (team === 0 ? 1 : -1) * m.ends; // which way a team attacks

export function nearestOpp(m, p, except = -1) {
  let best = 99;
  for (const o of m.players) if (o.team !== p.team && o.i !== except) best = Math.min(best, dist(o, p));
  return best;
}

export function release(m, p, v, spin, target = -1) {
  const b = m.ball;
  noteOffside(m, p);
  b.kn = 0; b.fly = b.wild = null; b.flyT = 0; Object.assign(b, v, spin);
  b.owner = -1; b.held = false; b.freeT = 0;
  b.last = p.i; b.lastTeam = p.team; b.block = p.i; b.blockT = 0.35;
  b.target = target; b.shot = null; b.over = false; b.hot = 0; b.foot = b.sure = b.cross = false;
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
// power 0 is a tap: anyone handy. Held longer, it looks for someone further away.
export function pickReceiver(m, p, aim, through, power = 0) {
  const reach = power > 0 ? lerp(HOLD.near, Math.min(HOLD.far, m.pitch.length * 0.55), power) : 0;
  let best = null, bestScore = -1e9;
  const d = dirOf(m, p.team);
  for (const q of m.players) {
    if (q.team !== p.team || q === p || q.off) continue;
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
    if (reach) s -= Math.abs(L - reach) * 0.3;
    if (through) s += dx * d * 0.12;
    if (q.gk) s -= 5;
    if (q.stun > 0 || q.act?.lock) s -= 4;
    if (s > bestScore) { bestScore = s; best = q; }
  }
  return best;
}

// A teammate nobody can cut the ball off from. The stick only chooses between those.
export function kickOffMate(m, p, aim, power) {
  let best = null, bs = -1e9;
  for (const q of m.players) {
    if (q.team !== p.team || q === p || q.off || q.gk) continue;
    const L = dist(p, q), space = Math.min(laneClear(m, p.team, p, q), nearestOpp(m, q) - 0.1 * L);
    const s = Math.min(space, 4) * 3 + (aim ? ((q.x - p.x) * aim.x + (q.z - p.z) * aim.z) / (L || 1) : 0) - Math.abs(L - lerp(6, 18, power)) * 0.1;
    if (s > bs) { bs = s; best = q; }
  }
  return best;
}

export function doPass(m, p, { to, through = false, lob = false, aim = null, bend = 0, err = 1, lead = 1, setPiece = null, power = 0, sure = false }) {
  if (sure) { aim = null; err = 0; lead = 0; }
  const b = m.ball, q = m.players[to] ?? to; // in practice there is no teammate, only a spot
  const d = dirOf(m, p.team), P = m.pitch;
  let L = dist(b, q);
  const tEst = L / (m.arcade ? 18 : 13);
  let x = q.x + q.vx * tEst * 0.8 * lead, z = q.z + q.vz * tEst * 0.8 * lead;
  if (through) {
    const run = clamp(4 + L * 0.28, 5, 11) * (m.format < 7 ? 0.7 : 1) * (1 + power * HOLD.ahead);
    x = q.x + d * run + q.vx * 0.2; z = q.z + q.vz * 0.5;
    q.runT = 1.8; q.runX = x + d * 3; q.runZ = z;
  }
  if (lob) x += d * power * 5;
  x = clamp(x, -P.length / 2 + 2, P.length / 2 - 2);
  z = clamp(z, -P.width / 2 + 1, P.width / 2 - 1);
  L = hyp(x - b.x, z - b.z);
  if (aim && L > 0.5) {
    // The pass goes where the stick points, bent towards the teammate only as far as the difficulty allows.
    const want = Math.atan2(z - b.z, x - b.x), a = Math.atan2(aim.z, aim.x), off = wrap(a - want), turn = off - clamp(off, -bend, bend);
    if (turn) { x = clamp(b.x + Math.cos(want + turn) * L, -P.length / 2 + 1, P.length / 2 - 1); z = clamp(b.z + Math.sin(want + turn) * L, -P.width / 2 + 0.6, P.width / 2 - 0.6); L = hyp(x - b.x, z - b.z) || 1; }
  }
  const throwIn = setPiece === 'throw', most = lerp(HOLD.throwNear, HOLD.throwFar, power);
  if (throwIn && L > most) { x = b.x + ((x - b.x) / L) * most; z = b.z + ((z - b.z) / L) * most; } // arms only throw so far
  const skill = clamp((100 - p.r.pas) / 60, 0.1, 1);
  const pressure = nearestOpp(m, p) < 1.5 ? 1.5 : 1;
  const wob = rndN(m) * 0.045 * err * skill * pressure;
  const dx = x - b.x, dz = z - b.z;
  x = b.x + dx * Math.cos(wob) - dz * Math.sin(wob);
  z = b.z + dx * Math.sin(wob) + dz * Math.cos(wob);
  const clear = laneClear(m, p.team, b, { x, z });
  const loft = lob || setPiece === 'corner' || throwIn || b.held || L > 30 || (L > 9 && clear < 0.7);
  if (loft) {
    const T = lob ? 0.75 + L * 0.022 : ((b.held ? 0.4 : 0.55) + L * 0.034) * (1 - 0.18 * power);
    const back = 18, ux = dx / L, uz = dz / L;
    const spin = { sx: -uz * back, sy: rndN(m) * 4, sz: ux * back };
    release(m, p, solveKick(b, { x, y: lob ? 1.7 : setPiece === 'corner' ? 1.7 : 0.3, z }, T, spin), spin, q.i);
  } else {
    const v = Math.min(m.arcade ? 32 : 25, rollSpeed(L, (m.arcade ? 10 : through ? 3.4 : 6) + power * HOLD.pace * (through ? 0.5 : 1))) * (1 + rndN(m) * 0.04 * err * skill);
    release(m, p, { vx: (x - b.x) / L * v, vy: 0.4, vz: (z - b.z) / L * v }, { sx: 0, sy: 0, sz: 0 }, q.i);
  }
  b.foot = q.gk; b.sure = sure;
  m.events.push({ type: 'pass', p: p.i, to: q.i, loft, through, lob });
}

// power 0..1, aimZ -1..1 across the goal (null picks the side away from the goalkeeper).
// style: 'chip' floats it over the keeper, 'curl' bends it round them, null is a straight strike.
export function doShot(m, p, { power, aimZ = null, err = 1, header = false, over = false, style = null, setPiece = null, aim = null, plan = null, first = false, wild = null }) {
  if (wild) return doWild(m, p, wild, { aimZ, power });
  if (aim) return doAimed(m, p, { aim, power, plan });
  const b = m.ball, P = m.pitch, d = dirOf(m, p.team), arc = m.arcade, fire = arc && m.fire === p.team;
  const gx = d * P.length / 2, half = P.goalW / 2, volley = first && b.y > 0.3;
  const L = hyp(gx - b.x, b.z);
  if (aimZ === null) {
    const k = m.players.find((q) => q.gk && q.team !== p.team);
    aimZ = (k ? (k.z > b.z * 0.3 ? -1 : 1) : 1) * 0.8;
  }
  const kick = setPiece === 'freekick', pen = setPiece === 'penalty';
  const skill = clamp((100 - p.r.sho) / 60, 0.08, 1);
  const pressure = pen || kick || over ? 1 : nearestOpp(m, p) < 1.4 ? 1.4 : 1;
  // Miss distance grows with range, speed on the run, a poor shooter, pressure and over-hitting it.
  const past = arc ? 0 : Math.max(0, power - 0.88) / 0.12;
  let miss = err * (0.45 + 0.075 * L) * (0.45 + skill) * pressure * (1 + past * 0.7) * (1 + hyp(p.vx, p.vz) * 0.02) * (style === 'curl' ? 0.85 : 1) * (pen ? 0.75 : 1);
  if (arc) miss *= 1.1 * (fire ? ARCADE.fireErr : 1) * (1 - clamp((m.score[1 - p.team] - m.score[p.team]) * ARCADE.helpPerGoal, 0, ARCADE.helpMax));
  const big = arc && power >= ARCADE.superAt;
  let z = clamp(aimZ, -1, 1) * (half - 0.4) + rndN(m) * miss * 0.85;
  let y = lerp(0.25, P.goalH - 0.35, Math.pow(power, 1.25)) + rndN(m) * miss * 0.45 + past * L * 0.026 * err;
  if (over) y = lerp(0.4, P.goalH - 0.4, rnd(m)) + rndN(m) * miss * 0.3;
  if (style === 'chip') y = P.goalH - 0.55 + rndN(m) * miss * 0.4;
  if (kick) y = Math.max(y, lerp(1, P.goalH - 0.3, power) + rndN(m) * miss * 0.3);
  y = Math.max(BALL_R, y);
  let speed = header ? 13 + 8 * power : lerp(16, 32, Math.pow(power, 0.8)) * (0.86 + 0.14 * p.r.sho / 80);
  if (arc && !header) speed = lerp(ARCADE.shotMin, ARCADE.shotMax, over ? 0.65 : power) * (fire ? ARCADE.fireShot : 1);
  if (style === 'curl' || kick) speed *= 0.84;
  // Shots across the body bend back in towards the far corner. A curler bends much more.
  const way = Math.sign(z - b.z) * d || 1;
  const bend = header || style === 'chip' ? 0 : way * lerp(26, 10, power) * clamp(L / 16, 0, 1) * (style === 'curl' ? 2.4 : kick ? 2 : 1) * (arc ? ARCADE.curl : 1);
  const spin = { sx: 0, sy: bend, sz: header ? 0 : style === 'chip' ? d * 14 : -d * 5 };
  let T = L / speed * 1.06;
  if (style === 'chip') T = Math.max(0.75, L / 15);
  let v = solveKick(b, { x: gx, y, z }, T, spin);
  if (kick && m.restartWall) {
    // Up and over the wall: slow it down until it clears their heads.
    for (let k = 0; k < 9 && heightAt(b, v, spin, m.restartWall) < 2.15; k++) { T *= 1.07; v = solveKick(b, { x: gx, y, z }, T, spin); }
  }
  release(m, p, v, spin);
  b.shot = { by: p.i, team: p.team, t: 0, dist: L, quick: header || volley || over }; // no swing of the leg to read it from
  b.over = over; b.hot = big ? 2 : 0;
  m.stats[p.team].shots++;
  if (big) m.events.push({ type: 'super', p: p.i });
  m.events.push({ type: 'shot', p: p.i, power: over ? 1 : power, header, dist: L, over, style, volley });
}

// A free kick or penalty someone lined up. side, bend: -1..1 along z. up: 0..1. spin: see spins.js. Returns how the
// ball leaves the foot. The aiming line on screen uses this too, so chance comes in from outside: `off` is how far from
// the target it is meant to go, `luck` picks how a knuckleball wobbles.
export function aimedKick(m, p, { side, up, bend, spin, wild }, power, men, wall, off = { y: 0, z: 0 }, luck = null) {
  if (wild) return wildKick(wild, m.ball, { y: lerp(0.3, m.pitch.goalH - 0.3, up), z: side * (m.pitch.goalW / 2 - 0.35) }, dirOf(m, p.team), m.pitch);
  const b = m.ball, P = m.pitch, dir = dirOf(m, p.team), over = Math.max(0, power - 0.9) / 0.1;
  const to = { x: (dir * P.length) / 2, y: Math.max(BALL_R, lerp(0.3, P.goalH - 0.3, up) + over * 0.25 + off.y), z: side * (P.goalW / 2 - 0.35) + off.z };
  const o = { power, curl: bend, spin, dir, slow: SETKICK.slow, fast: SETKICK.fast, bend: SETKICK.curl, ease: 1 };
  // Over the wall unless it bends round it: slow it down until it clears their heads.
  let k = launch(b, to, o);
  for (let i = 0; i < 14 && men?.length && hitsWall(m, b, k.v, k.spin, men, wall); i++) { o.ease *= 1.07; k = launch(b, to, o); }
  return luck === null ? k : { ...launch(b, to, { ...o, luck }), calm: k }; // calm: without the wobble
}

function hitsWall(m, b, v, spin, men, wall) {
  const g = { x: b.x, y: b.y, z: b.z, ...v, ...spin };
  for (let k = 0; k < 90 && hyp(g.x - b.x, g.z - b.z) < wall - 0.5; k++) flyBall(g, 1 / 60);
  return g.y < 2 && men.some((i) => Math.abs((m.players[i].x - b.x) * (g.z - b.z) - (m.players[i].z - b.z) * (g.x - b.x)) / hyp(g.x - b.x, g.z - b.z) < 0.6);
}

// Where a point on the goal line, { z, y } in metres, is on the scales the match uses: side -1..1 post to post, up 0..1.
export const aimAt = (m, { z, y }) => ({ side: z / (m.pitch.goalW / 2 - 0.35), up: (y - 0.3) / (m.pitch.goalH - 0.6) });

// Everything about a lined-up kick is settled when the run-up starts, chance included, so a goalkeeper can be told what is coming.
export function planAimed(m, p, { aim, power, err = SETKICK.err[m.difficulty], mess = false }) {
  const b = m.ball, far = hyp((dirOf(m, p.team) * m.pitch.length) / 2 - b.x, b.z) / 20, skill = 0.6 + clamp((100 - p.r.sho) / 40, 0.1, 1.4);
  const kind = spinOf(aim.spin), r = m.restart, miss = kind.wild * err * (0.4 + 0.6 * far) * skill * (1 + Math.max(0, power - 0.85) * 5) * (r?.shot ? 1 : 1.5);
  return aimedKick(m, p, aim, power, r?.shot && !mess ? r.men : null, r?.wall, { z: rndN(m) * miss, y: rndN(m) * miss * 0.6 }, kind.wobble ? rnd(m) : null);
}

function doAimed(m, p, { aim, power, plan }) {
  if (aim.wild) return strike(m, p, aim.wild, plan, power);
  const b = m.ball;
  const { v, spin, L } = plan, kind = spinOf(aim.spin);
  release(m, p, v, spin);
  b.shot = { by: p.i, team: p.team, t: 0, dist: L, rise: kind.rise };
  m.stats[p.team].shots++;
  m.events.push({ type: 'shot', p: p.i, power, header: false, dist: L, over: false, style: Math.abs(bendOf(aim.spin, aim.bend, dirOf(m, p.team))) > 0.4 ? 'curl' : null, spin: kind.id });
}

function heightAt(b, v, spin, D) {
  const g = { x: b.x, y: b.y, z: b.z, ...v, ...spin };
  for (let k = 0; k < 90; k++) { flyBall(g, 1 / 60); if (hyp(g.x - b.x, g.z - b.z) >= D) break; }
  return g.y;
}

export function doClear(m, p, power = 0) {
  const b = m.ball, d = dirOf(m, p.team), P = m.pitch;
  const x = clamp(b.x + d * P.length * lerp(...HOLD.clear, power), -P.length / 2 + 3, P.length / 2 - 3);
  const z = clamp(b.z + (rnd(m) - 0.5) * P.width * 0.7, -P.width / 2 + 3, P.width / 2 - 3);
  const spin = { sx: 0, sy: 0, sz: d * 15 };
  release(m, p, solveKick(b, { x, y: 0.3, z }, 0.7 + hyp(x - b.x, z - b.z) * 0.032, spin), spin);
  m.events.push({ type: 'clear', p: p.i });
}
