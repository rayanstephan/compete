import { BALL, BALL_R, GRAVITY, DT } from './constants.js';
import { hyp } from './util.js';
import { followFlight } from './flights.js';

export const newBall = () => ({
  x: 0, y: BALL_R, z: 0, vx: 0, vy: 0, vz: 0,
  sx: 0, sy: 0, sz: 0,        // spin, rad/s
  kn: 0, kp: 0,               // a knuckleball: how strongly it wobbles, m/s^2, and where in the wobble it is
  owner: -1,                  // player index, or -1 when loose
  held: false,                // in the goalkeeper's hands
  last: -1, lastTeam: 0,      // who touched it last
  block: -1, blockT: 0,       // player who may not touch it again just yet (they kicked it)
  target: -1,                 // player a pass is meant for
  cross: false,               // a cross into the box, see cross.js
  shot: null,                 // { by, team, t } while a shot is in flight
  freeT: 0,
  tT: 0, tt: 0, ux: 0, uz: 0, tv: 0, lead: 0, fix: 0, slip: 0, // the last dribbling touch: length, time since, direction, speed, how far ahead
  sure: false,                // a kick-off pass: whoever it is meant for goes straight to it
  foot: false,                // a pass kicked or thrown to our own keeper, who may not handle it
  over: false, hot: 0,        // arcade: struck by an overhead kick; 2 for a super shot
  fly: null, flyT: 0, wild: null, gone: false, // Ridiculous Mode: the flight it is on (flights.js), its kind until someone else touches it, and whether it has left the ground for good
});

// One step of free flight, bounce and roll. Used by the match and by every prediction,
// so what the computer expects is what really happens.
export function flyBall(b, dt) {
  if (b.fly) { followFlight(b, dt); return 0; }
  if (b.gone) return 0;
  const v = Math.sqrt(b.vx * b.vx + b.vy * b.vy + b.vz * b.vz);
  const air = b.y > BALL_R + 0.02 || b.vy > 0.3;
  // Air drag drops away once the ball is struck hard, so a long shot flies true and then dips.
  const fast = v < 9 ? 0 : v > 15 ? 1 : (v - 9) / 6;
  const k = (air ? BALL.dragSlow + (BALL.drag - BALL.dragSlow) * fast : BALL.rollDrag) * v;
  let ax = -k * b.vx, ay = -k * b.vy, az = -k * b.vz;
  if (air) {
    ay -= GRAVITY;
    const w = Math.sqrt(b.sx * b.sx + b.sy * b.sy + b.sz * b.sz);
    if (w > 0.5 && v > 1) {
      const g = (BALL.magnus * Math.pow((BALL_R * w) / v, 0.83) * v) / w; // lift, along spin x velocity
      ax += g * (b.sy * b.vz - b.sz * b.vy);
      ay += g * (b.sz * b.vx - b.sx * b.vz);
      az += g * (b.sx * b.vy - b.sy * b.vx);
    }
    if (b.kn) { // without spin the air pushes a fast ball about, now one way and now the other
      const g = v > 10 ? b.kn : 0, h = hyp(b.vx, b.vz) || 1, q = Math.sin(b.kp);
      ax -= (g * q * b.vz) / h; az += (g * q * b.vx) / h; ay += g * 0.8 * Math.sin(b.kp * 1.37 + 1); b.kp += BALL.wobble * dt;
    }
  }
  b.vx += ax * dt; b.vy += ay * dt; b.vz += az * dt;
  b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
  const decay = 1 - BALL.spinDecay * dt;
  b.sx *= decay; b.sy *= decay; b.sz *= decay;
  let bounced = 0;
  if (b.y < BALL_R) {
    b.y = BALL_R; b.kn = 0;
    if (b.vy < -0.9) {
      bounced = -b.vy;
      b.vy *= -BALL.bounce;
      // Spin grips the grass: topspin kicks on, backspin checks.
      b.vx = b.vx * BALL.bounceGrip + -b.sz * BALL_R * (1 - BALL.bounceGrip) * 0.6;
      b.vz = b.vz * BALL.bounceGrip + b.sx * BALL_R * (1 - BALL.bounceGrip) * 0.6;
      b.sy *= 0.6;
    } else b.vy = 0;
  }
  if (!air) {
    const s = hyp(b.vx, b.vz);
    if (s > 0) {
      const f = Math.max(0, s - BALL.rollDecel * dt) / s;
      b.vx *= f; b.vz *= f;
      b.sx = b.vz / BALL_R; b.sz = -b.vx / BALL_R; // rolling
    }
  }
  return bounced;
}

// Sideways and upward speed a knuckleball needs at the start to weave round its line instead of drifting off it.
export const steady = (kn, kp) => ({ side: (-kn / BALL.wobble) * Math.cos(kp), up: ((-kn * 0.8) / BALL.wobble / 1.37) * Math.cos(kp * 1.37 + 1) });

// Launch velocity that carries the ball from b to target {x,y,z} in time T with the given spin.
// Solves by flying the ball and correcting the miss, so curl and drag are allowed for.
export function solveKick(b, target, T, spin) {
  T = Math.max(T, 0.08);
  let vx = (target.x - b.x) / T, vz = (target.z - b.z) / T;
  let vy = (target.y - b.y) / T + 0.5 * GRAVITY * T;
  const n = Math.max(3, Math.round(T / DT)), dt = T / n;
  for (let i = 0; i < 5; i++) {
    const g = { x: b.x, y: b.y + 50, z: b.z, vx, vy, vz, ...spin }; // +50: ignore the ground while solving
    for (let j = 0; j < n; j++) flyBall(g, dt);
    vx += (target.x - g.x) / T; vy += (target.y + 50 - g.y) / T; vz += (target.z - g.z) / T;
  }
  return { vx, vy, vz };
}

// Speed to hit a ground pass so it covers distance d and arrives at speed v1.
export function rollSpeed(d, v1) {
  const r = BALL.rollDecel / BALL.rollDrag;
  return Math.sqrt((r + v1 * v1) * Math.exp(2 * BALL.rollDrag * d) - r);
}

// Arcade walls: rounded corners, a roof, and an opening for each goal. Returns how hard it hit.
export function hitWalls(b, P) {
  if (!P.arcade || b.fly) return 0;
  const X = P.length / 2 - BALL_R, Z = P.width / 2 - BALL_R, ax = Math.abs(b.x), az = Math.abs(b.z), C = P.corner;
  if (ax > X && az < P.goalW / 2 + 0.05 && b.y < P.goalH) return 0;
  let nx = 0, nz = 0, pen = 0;
  const cx = ax - (P.length / 2 - C), cz = az - (P.width / 2 - C);
  if (cx > 0 && cz > 0) {
    const d = hyp(cx, cz);
    if (d > C - BALL_R) { nx = (-cx / d) * Math.sign(b.x); nz = (-cz / d) * Math.sign(b.z); pen = d - C + BALL_R; }
  } else if (az > Z) { nz = -Math.sign(b.z); pen = az - Z; } else if (ax > X) { nx = -Math.sign(b.x); pen = ax - X; }
  let hit = 0;
  if (pen > 0) {
    b.x += nx * pen; b.z += nz * pen;
    const vn = b.vx * nx + b.vz * nz;
    if (vn < 0) { hit = -vn; b.vx -= (1 + BALL.wall) * vn * nx; b.vz -= (1 + BALL.wall) * vn * nz; b.sy *= -0.3; }
  }
  if (b.y > P.roof) { b.y = P.roof; if (b.vy > 0) { hit = Math.max(hit, b.vy); b.vy *= -0.6; } }
  return hit;
}

// Where a loose ball will be, every 0.1 s for 3.5 s.
export function predictBall(b, P) {
  const g = { ...b }, out = [{ x: g.x, y: g.y, z: g.z, t: 0 }];
  for (let i = 1; i <= 105; i++) {
    flyBall(g, 1 / 30); hitWalls(g, P);
    if (i % 3 === 0) out.push({ x: g.x, y: g.y, z: g.z, t: i / 30 });
  }
  return out;
}
