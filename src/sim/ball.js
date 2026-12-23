import { BALL, BALL_R, GRAVITY, DT } from './constants.js';
import { hyp } from './util.js';

export const newBall = () => ({
  x: 0, y: BALL_R, z: 0, vx: 0, vy: 0, vz: 0,
  sx: 0, sy: 0, sz: 0,        // spin, rad/s
  owner: -1,                  // player index, or -1 when loose
  held: false,                // in the goalkeeper's hands
  last: -1, lastTeam: 0,      // who touched it last
  block: -1, blockT: 0,       // player who may not touch it again just yet (they kicked it)
  target: -1,                 // player a pass is meant for
  shot: null,                 // { by, team, t } while a shot is in flight
  freeT: 0,
});

// One step of free flight, bounce and roll. Used by the match and by every prediction,
// so what the computer expects is what really happens.
export function flyBall(b, dt) {
  const v = Math.sqrt(b.vx * b.vx + b.vy * b.vy + b.vz * b.vz);
  const air = b.y > BALL_R + 0.02 || b.vy > 0.3;
  const k = BALL.drag * v;
  let ax = -k * b.vx, ay = -k * b.vy, az = -k * b.vz;
  if (air) {
    ax += BALL.magnus * (b.sy * b.vz - b.sz * b.vy);
    ay += BALL.magnus * (b.sz * b.vx - b.sx * b.vz) - GRAVITY;
    az += BALL.magnus * (b.sx * b.vy - b.sy * b.vx);
  }
  b.vx += ax * dt; b.vy += ay * dt; b.vz += az * dt;
  b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
  const decay = 1 - BALL.spinDecay * dt;
  b.sx *= decay; b.sy *= decay; b.sz *= decay;
  let bounced = 0;
  if (b.y < BALL_R) {
    b.y = BALL_R;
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
  const r = BALL.rollDecel / BALL.drag;
  return Math.sqrt((r + v1 * v1) * Math.exp(2 * BALL.drag * d) - r);
}

// Where a loose ball will be, every 0.1 s for 3.5 s.
export function predictBall(b) {
  const g = { ...b }, out = [{ x: g.x, y: g.y, z: g.z, t: 0 }];
  for (let i = 1; i <= 105; i++) {
    flyBall(g, 1 / 30);
    if (i % 3 === 0) out.push({ x: g.x, y: g.y, z: g.z, t: i / 30 });
  }
  return out;
}
