import { DT, DIFFICULTY, TEAMMATE } from './constants.js';
import { clamp, dist, hyp, lerp, rnd, rndN, segDist } from './util.js';
import { predictBall } from './ball.js';
import { topSpeed } from './players.js';
import { dirOf, laneClear, nearestOpp } from './kicks.js';

export const levelOf = (m, team) => (m.human[team] ? TEAMMATE : DIFFICULTY[m.difficulty]);

// Refresh the shared view of a loose ball: where it is going and who gets there first.
export function readBall(m) {
  m.predT -= DT;
  if (m.predT > 0) return;
  m.predT = 0.1;
  m.pred = predictBall(m.ball);
  const L = m.pitch.length / 2 + 1, W = m.pitch.width / 2 + 1;
  for (const p of m.players) {
    const v = topSpeed(p, true) * 0.92;
    let hit = m.pred[m.pred.length - 1], t = 9;
    for (const s of m.pred) {
      if (s.y > 1.5 || Math.abs(s.x) > L || Math.abs(s.z) > W) continue;
      if (Math.max(0, dist(p, s) - 0.5) / v + 0.08 <= s.t + 0.02) { hit = s; t = s.t; break; }
    }
    if (t === 9) t = 3.5 + dist(p, hit) / v;
    p.chase = { x: hit.x, z: hit.z, t };
  }
}

export const firstTo = (m, team, skipGk = false) => {
  let best = null;
  for (const p of m.players) {
    if (p.team !== team || (skipGk && p.gk) || p.act?.type === 'down') continue;
    if (!best || p.chase.t < best.chase.t) best = p;
  }
  return best;
};

// Last line of the defence that `team` is attacking, measured along their attack.
function lastLine(m, team) {
  const d = dirOf(m, team);
  const xs = m.players.filter((q) => q.team !== team).map((q) => q.x * d).sort((a, b) => b - a);
  return Math.max(xs[1] ?? 0, m.ball.x * d, 0);
}

// Where the shape says a player should be right now.
export function shapeSpot(m, p, attacking) {
  const P = m.pitch, d = dirOf(m, p.team), s = p.slot;
  const ballUp = clamp((m.ball.x * d) / P.length + 0.5, 0, 1);
  let x = s.x + (ballUp - 0.5) * 0.6 + (attacking ? 0.09 : -0.07);
  x = clamp(x, attacking ? 0.12 : 0.06, 0.93);
  const squeeze = attacking ? 1 : 0.66;
  let z = s.z * squeeze * (P.width / 2 - 1.5) * 0.92 + m.ball.z * (attacking ? 0.12 : 0.34);
  z = clamp(z, -P.width / 2 + 1.5, P.width / 2 - 1.5);
  return { x: (x - 0.5) * P.length * d, z };
}

function offBall(m, p, lv) {
  const d = dirOf(m, p.team), P = m.pitch, c = m.players[m.ball.owner] ?? m.players[m.ball.target];
  const spot = shapeSpot(m, p, true);
  p.runT -= DT;
  if (p.runT > 0) {
    // Running in behind, held at the defensive line until the ball is played.
    let x = p.runX;
    if (P.offside && m.ball.owner >= 0) x = d * Math.min(x * d, lastLine(m, p.team) - 0.4);
    p.tx = x; p.tz = p.runZ; p.sprint = true;
    return;
  }
  if (c && p.pos !== 'DF' && p.runT < -1.6) {
    const ahead = (p.x - c.x) * d;
    if (ahead > -4 && dist(p, c) < 32 && rnd(m) < DT * (p.pos === 'FW' ? 0.75 : 0.4) * (0.5 + lv.lead)) {
      p.runT = 1.3 + rnd(m) * 0.9;
      p.runX = clamp(p.x + d * (8 + rnd(m) * 9), -P.length / 2 + 4, P.length / 2 - 4);
      p.runZ = clamp(p.z + (rnd(m) - 0.5) * 12 - Math.sign(p.z) * 2, -P.width / 2 + 2, P.width / 2 - 2);
    }
  }
  // Step out of a defender's shadow so the carrier can see a pass.
  let { x, z } = spot;
  if (c && c !== p) {
    for (const o of m.players) {
      if (o.team === p.team) {
        if (o === p) continue;
        const g = dist(o, p);
        if (g < 6 && g > 0.01) { x += ((p.x - o.x) / g) * (6 - g) * 0.7; z += ((p.z - o.z) / g) * (6 - g) * 0.7; }
      } else {
        const s = segDist(o, c, p);
        if (s.d < 1.8 && s.t > 0.1) {
          const side = Math.sign((p.x - c.x) * (o.z - c.z) - (p.z - c.z) * (o.x - c.x)) || 1;
          const L = dist(c, p) || 1;
          x += (side * (p.z - c.z) / L) * 3.2; z -= (side * (p.x - c.x) / L) * 3.2;
        }
      }
    }
  }
  if (P.offside) x = d * Math.min(x * d, lastLine(m, p.team) - 0.3);
  p.tx = clamp(x, -P.length / 2 + 1.5, P.length / 2 - 1.5);
  p.tz = clamp(z, -P.width / 2 + 1, P.width / 2 - 1);
  p.sprint = hyp(p.tx - p.x, p.tz - p.z) > 9;
}

function defend(m, p, lv, rank) {
  const d = dirOf(m, p.team), P = m.pitch, b = m.ball, c = m.players[b.owner];
  const goal = { x: (-d * P.length) / 2, z: 0 };
  const helped = m.human[p.team];
  // A human presses with their own player, so computer teammates mostly jockey.
  const hunters = helped ? 1 : lv.press;
  if (c && rank < hunters) {
    // Meet the carrier slightly goal side of where they are heading.
    const lead = lv.lead * 0.35;
    const cx = c.x + c.vx * lead, cz = c.z + c.vz * lead;
    const g = hyp(goal.x - cx, goal.z - cz) || 1;
    const deep = Math.abs(c.x - goal.x) < P.length * 0.33;
    const off = helped && !deep ? 2.4 : rnd(m) < 0.5 ? 0.3 : 0.7;
    p.tx = cx + ((goal.x - cx) / g) * off; p.tz = cz + ((goal.z - cz) / g) * off;
    p.sprint = dist(p, c) > 2.4;
    return;
  }
  const spot = shapeSpot(m, p, false);
  if (c && rank === hunters) {
    const g = hyp(goal.x - c.x, goal.z - c.z) || 1, off = Math.min(5, g * 0.4);
    spot.x = lerp(spot.x, c.x + ((goal.x - c.x) / g) * off, 0.65);
    spot.z = lerp(spot.z, c.z + ((goal.z - c.z) / g) * off, 0.65);
  } else {
    // Pick up the nearest threat, goal side.
    let best = null, bd = P.length * 0.16;
    for (const o of m.players) {
      if (o.team === p.team || o.gk || o.i === b.owner) continue;
      const near = hyp(o.x - spot.x, o.z - spot.z);
      if (near < bd) { bd = near; best = o; }
    }
    if (best) {
      const g = hyp(goal.x - best.x, goal.z - best.z) || 1;
      const mx = best.x + ((goal.x - best.x) / g) * 1.8, mz = best.z + ((goal.z - best.z) / g) * 1.8;
      const w = 0.35 + 0.4 * lv.lead;
      spot.x = lerp(spot.x, mx, w); spot.z = lerp(spot.z, mz, w);
    }
  }
  p.tx = spot.x; p.tz = spot.z;
  p.sprint = hyp(spot.x - p.x, spot.z - p.z) > (lv.lead > 0.9 ? 4 : 7);
}

// Decide what to do with the ball. Returns an order for the match to carry out, or null.
function onBall(m, p, lv) {
  const d = dirOf(m, p.team), P = m.pitch;
  const gx = (d * P.length) / 2, L = hyp(gx - p.x, p.z);
  const press = nearestOpp(m, p);
  p.thinkT -= DT;
  // Keep running where the last decision pointed, but react if someone steps in front.
  p.tx = p.x + p.dirX * 6; p.tz = p.z + p.dirZ * 6;
  p.sprint = press > 3 || (press > 1.8 && p.r.pac > 82);
  if (p.thinkT > 0) return null;
  p.thinkT = lv.think * (0.7 + rnd(m) * 0.6);

  // Shoot?
  const range = P.goalW * 1.4 + 9 + (p.r.sho - 70) * 0.12;
  const angle = Math.abs(Math.atan2(P.goalW * L, L * L)) * Math.abs(gx - p.x) / (L || 1);
  const side = rnd(m) < 0.5 ? -1 : 1;
  const aim = { x: gx, z: side * (P.goalW / 2 - 0.5) };
  const open = laneClear({ ...m, players: m.players.filter((q) => !q.gk) }, p.team, p, aim);
  if (L < range && angle > 0.1) {
    let want = (1.15 - L / range) * 1.1 + (open > 0.5 ? 0.25 : -0.45) + angle * 0.35;
    if (L < 7) want += 0.5;
    if (rnd(m) < want * lv.shoot) {
      return { type: 'shot', power: clamp(0.35 + L / 34 + rndN(m) * 0.12, 0.25, 0.92), aimZ: side * (0.65 + rnd(m) * 0.35), err: lv.err };
    }
  }

  // Dribble: look around and find the most open way forward.
  let bestDir = null, bs = -1e9;
  for (let k = -4; k <= 4; k++) {
    const a = (k / 4) * 2.2;
    const toGoal = Math.atan2(-p.z * 0.9, (gx - p.x) * d + 4);
    const ux = Math.cos(a + toGoal) * d, uz = Math.sin(a + toGoal);
    let s = Math.cos(a) * 2.2;
    for (const o of m.players) {
      if (o.team === p.team) continue;
      const g = segDist({ x: o.x + o.vx * 0.3, z: o.z + o.vz * 0.3 }, p, { x: p.x + ux * 7, z: p.z + uz * 7 });
      if (g.d < 2.6) s -= (2.6 - g.d) * (1.25 - g.t * 0.6);
    }
    const ex = p.x + ux * 5, ez = p.z + uz * 5;
    if (Math.abs(ez) > P.width / 2 - 1) s -= 2.5;
    if (Math.abs(ex) > P.length / 2 - 1) s -= 2.5;
    s += (ux * p.dirX + uz * p.dirZ) * 0.35;
    if (s > bs) { bs = s; bestDir = { x: ux, z: uz }; }
  }

  // Pass?
  let bestQ = null, ps = -1e9, through = false;
  for (const q of m.players) {
    if (q.team !== p.team || q === p) continue;
    const D = dist(p, q);
    if (D < 3.5 || D > 42) continue;
    const gain = (q.x - p.x) * d;
    const clear = laneClear(m, p.team, p, q), space = Math.min(nearestOpp(m, q), 6);
    let s = clamp(clear, -2, 2.5) * 0.9 + space * 0.28 + gain * 0.07 - Math.abs(D - 12) * 0.03;
    if (q.gk) s -= p.x * d < -P.length * 0.2 && press < 2 ? 1.6 : 6;
    if (q.star && m.human[p.team]) s += 0.4; // look for Peter
    s += rndN(m) * 0.5 * lv.err;
    const thr = q.runT > 0.3 && gain > 3 && clear > 0.4;
    if (thr) s += 0.8;
    if (s > ps) { ps = s; bestQ = q; through = thr; }
  }
  const stuck = press < 2.2 ? 1.5 : press < 3.5 ? 0.6 : 0;
  if (bestQ && ps + stuck > 4.1 + bs * 0.45 && rnd(m) < 0.85) {
    return { type: 'pass', to: bestQ.i, through, err: lv.err };
  }
  // In trouble near your own goal: get rid of it.
  if (press < 1.6 && p.x * d < -P.length * 0.3 && rnd(m) < 0.6) return { type: 'clear' };

  p.dirX = bestDir.x; p.dirZ = bestDir.z;
  if (press < 1.9 && p.skillCd <= 0 && rnd(m) < (p.r.dri - 60) / 60 * lv.lead * 0.5) return { type: 'skill', x: p.dirX, z: p.dirZ };
  return null;
}

// Run the brain for every player that no human is steering.
export function runBrains(m, order, tackle) {
  const b = m.ball;
  for (const team of [0, 1]) {
    const lv = levelOf(m, team);
    const ours = b.owner >= 0 ? m.players[b.owner].team === team : b.target >= 0 && b.lastTeam === team;
    const chaser = b.owner < 0 ? firstTo(m, team, true) : null;
    const mates = m.players.filter((p) => p.team === team && !p.gk);
    const byBall = mates.filter((p) => !m.steered[p.i]).sort((a, c) => dist(a, b) - dist(c, b));
    for (const p of mates) {
      if (m.steered[p.i] || p.act?.lock) continue;
      if (b.owner === p.i) {
        const o = onBall(m, p, lv);
        if (o) order(p, o);
        continue;
      }
      const rank = byBall.indexOf(p);
      if (b.owner < 0 && (p === chaser || b.target === p.i)) {
        p.tx = p.chase.x; p.tz = p.chase.z;
        p.sprint = dist(p, p.chase) > 1.2;
        // Going to arrive early: keep coming to the ball rather than waiting for it.
        if (b.target === p.i && dist(p, b) < 9 && dist(p, p.chase) < 1) { p.tx = lerp(p.tx, b.x, 0.3); p.tz = lerp(p.tz, b.z, 0.3); }
      } else if (ours) offBall(m, p, lv);
      else defend(m, p, lv, rank);

      const c = m.players[b.owner];
      if (c && c.team !== team && !b.held && p.tackleCd <= 0 && dist(p, b) < 1.25 && rnd(m) < lv.tackle * DT * (c.guard > 0 ? 0.4 : 1)) tackle(p, false);
    }
  }
}

// Steering towards a spot, slowing down on arrival.
export function steer(p) {
  const dx = p.tx - p.x, dz = p.tz - p.z, L = hyp(dx, dz);
  if (L < 0.25) return { x: 0, z: 0 };
  const k = Math.min(1, L / 1.6) / L;
  return { x: dx * k, z: dz * k };
}
