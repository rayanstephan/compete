import { CALM, DT, DIFFICULTY, TEAMMATE } from './constants.js';
import { clamp, dist, hyp, lerp, rnd, rndN, segDist } from './util.js';
import { predictBall } from './ball.js';
import { topSpeed } from './players.js';
import { isOffside } from './rules.js';
import { dirOf, laneClear, nearestOpp } from './kicks.js';

export const levelOf = (m, team) => (m.human[team] ? TEAMMATE : DIFFICULTY[m.difficulty]);

// Refresh the shared view of a loose ball: where it is going and who gets there first.
export function readBall(m) {
  m.predT -= DT;
  if (m.predT > 0) return;
  m.predT = 0.1;
  m.pred = predictBall({ ...m.ball, kn: 0 }, m.pitch);
  const L = m.pitch.length / 2 + 1, W = m.pitch.width / 2 + 1;
  for (const p of m.players) {
    const v = topSpeed(p, true) * 0.92;
    let hit = m.pred[m.pred.length - 1], t = 9;
    for (const s of m.pred) {
      if (s.y > 1.5 || Math.abs(s.x) > L || Math.abs(s.z) > W) continue;
      if (Math.max(0, dist(p, s) - 0.5) / v + 0.08 <= s.t + 0.02) { hit = s; t = s.t; break; }
    }
    if (t === 9) t = 3.5 + dist(p, hit) / v;
    // Whoever took the restart has to leave the ball for someone else.
    p.chase = m.once === p.i ? { x: p.x, z: p.z, t: 99 } : { x: hit.x, z: hit.z, t };
  }
}

export const firstTo = (m, team, skipGk = false) => {
  let best = null;
  for (const p of m.players) {
    if (p.team !== team || (skipGk && p.gk) || p.off || p.stun > 0 || p.act?.type === 'down' || p.act?.type === 'flung' || isOffside(m, p)) continue;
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

// The game as a team feels it: where the play is and who has the upper hand, a moment behind the ball itself.
// Eleven people don't turn round because of one pass or one lost ball.
function readFlow(m, ours) {
  const f = m.flow, b = m.ball;
  if (f.cut !== m.cut) { f.cut = m.cut; f.x = b.x; f.z = b.z; f.up = ours; return; }
  const k = DT / CALM.ball, u = DT / CALM.turn;
  f.x += (b.x - f.x) * k; f.z += (b.z - f.z) * k; f.up += (ours - f.up) * u;
}

// Where the shape says a player should be right now.
export function shapeSpot(m, p, attacking) {
  const P = m.pitch, d = dirOf(m, p.team), s = p.slot, calm = !m.arcade, f = calm ? m.flow : m.ball;
  const up = !calm ? +attacking : p.team ? 1 - m.flow.up : m.flow.up; // 0: defending, 1: attacking
  const ballUp = clamp((f.x * d) / P.length + 0.5, 0, 1);
  let x = s.x + (ballUp - 0.5) * 0.6 + lerp(-0.07, 0.09, up);
  x = clamp(x, lerp(0.06, 0.12, up), 0.93);
  let z = s.z * lerp(0.66, 1, up) * (P.width / 2 - 1.5) * 0.92 + f.z * lerp(0.34, 0.12, up);
  z = clamp(z, -P.width / 2 + 1.5, P.width / 2 - 1.5);
  return { x: (x - 0.5) * P.length * d, z };
}

// Go to a place in the shape the way real players do: stay put while it is near enough, walk over a short gap, jog over
// a longer one, and only run when the ball is close or the goal is in danger. In real matches players stand or walk more
// than half the time and sprint for one second in a hundred.
function amble(m, p, x, z, hurry) {
  const size = m.pitch.length / 115, free = CALM.free * Math.max(0.5, size) * (0.7 + ((p.i * 7) % 10) / 15) * (1 - 0.75 * hurry);
  if (hyp(x - p.hx, z - p.hz) > free || hurry > 0.8) { p.hx = x; p.hz = z; }
  const g = hyp(p.hx - p.x, p.hz - p.z);
  p.tx = p.hx; p.tz = p.hz;
  const near = g < (p.pace < 0.1 ? 1.2 : 0.4) && hurry < 0.5; // there: stand, until the place moves on
  const want = near ? 0 : lerp(clamp(g * CALM.rate, CALM.walk, CALM.jog), 5.5, hurry), now = want / topSpeed(p, false);
  p.pace += (Math.min(1, now) - p.pace) * DT / 0.35; // ease from a walk into a jog and back
  p.sprint = hurry > 0.6 && g > 7;
}
// How much a defender must hurry, 0..1: the ball near them, or near their goal.
const alarm = (m, p) => {
  const d = dirOf(m, p.team), b = m.ball, P = m.pitch, home = 0.5 + (b.x * d) / P.length;
  return Math.max(clamp(1.5 - dist(p, b) / CALM.near, 0, 1), clamp((0.36 - home) / 0.12, 0, 1));
};

// Twice a second, share out the jobs around the player on the ball: one runs in behind,
// one comes short, one stays wide. Everyone else keeps the shape.
function planRuns(m, team, c, lv) {
  const P = m.pitch, d = dirOf(m, team), old = m.plans[team];
  if (old && m.tick < old.next && old.c === c.i) return old;
  const free = m.players.filter((p) => p.team === team && p !== c && !p.gk && !p.off && !m.steered[p.i]);
  const pick = (score) => { let best = null, bs = -1e9; for (const p of free) { const v = score(p); if (v > bs) { bs = v; best = p; } } if (best) free.splice(free.indexOf(best), 1); return best; };
  const plan = { next: m.tick + 30, c: c.i, run: -1, until: 0, short: -1, wide: -1, sx: 0, sz: 0 };
  // The run in behind lasts a couple of seconds, then someone else goes.
  const keep = old && old.run >= 0 && m.tick < old.until && old.run !== c.i ? m.players[old.run] : null;
  const runner = pick((p) => (p === keep ? 50 : 0) + (old?.run === p.i && !keep ? -9 : 0) + (p.pos === 'FW' ? 5 : p.pos === 'MF' ? 2 : -8) + clamp((p.x - c.x) * d, -12, 14) * 0.35 - dist(p, c) * 0.1 + p.r.pac * 0.04);
  if (runner) {
    plan.run = runner.i; plan.until = keep ? old.until : m.tick + 110 + Math.floor(rnd(m) * 70);
    // Aim for the widest gap between defenders, curving to stay level with the last of them.
    const foes = m.players.filter((o) => o.team !== team && !o.gk && !o.off && (o.x - c.x) * d > -2);
    let bz = runner.z, bs = -1e9;
    for (let k = -3; k <= 3; k++) {
      const z = clamp(runner.z + k * P.width * 0.09, -P.width * 0.36, P.width * 0.36);
      let gap = 8; for (const o of foes) gap = Math.min(gap, Math.abs(o.z - z));
      const v = gap - Math.abs(k) * 0.5 - Math.abs(z) * 0.05 * (m.format > 7 ? 1 : 2);
      if (v > bs) { bs = v; bz = z; }
    }
    runner.runX = clamp((Math.max(lastLine(m, team), c.x * d) + 7) * d, -P.length / 2 + 3, P.length / 2 - 3); runner.runZ = bz;
  }
  const near = pick((p) => -Math.abs(dist(p, c) - 8) - (p.pos === 'FW' ? 2 : 0));
  if (near) {
    // Show for the ball where the lane is clear and nobody is tight.
    plan.short = near.i; let bs = -1e9;
    const R = clamp(P.width * 0.2, 6, 11);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2, q = { x: clamp(c.x + Math.cos(a) * R, -P.length / 2 + 2, P.length / 2 - 2), z: clamp(c.z + Math.sin(a) * R, -P.width / 2 + 1.5, P.width / 2 - 1.5), team, i: -1 };
      const v = clamp(laneClear(m, team, c, q), -1, 3) * 1.2 + Math.min(nearestOpp(m, q), 5) * 0.6 - dist(q, near) * 0.22 + Math.cos(a) * d * 0.5;
      if (v > bs) { bs = v; plan.sx = q.x - c.x; plan.sz = q.z - c.z; }
    }
  }
  if (m.format > 4) plan.wide = pick((p) => Math.abs(p.z) + Math.abs(p.slot.z) * 8 - (p.pos === 'DF' ? 6 : 0))?.i ?? -1;
  return (m.plans[team] = plan);
}

function offBall(m, p, lv) {
  const d = dirOf(m, p.team), P = m.pitch, c = m.players[m.ball.owner] ?? m.players[m.ball.target];
  let spot = shapeSpot(m, p, true);
  p.runT -= DT;
  const plan = c && !c.gk ? planRuns(m, p.team, c, lv) : null;
  if (p.runT > 0 || (plan && plan.run === p.i)) {
    // Running in behind, held at the defensive line until the ball is played.
    let x = p.runX;
    const line = lastLine(m, p.team);
    if (P.offside && m.ball.owner >= 0) x = d * Math.min(x * d, line - 0.5 - 0.9 * (1 - lv.lead));
    p.tx = x; p.tz = p.runZ; p.sprint = !P.offside || p.runT > 0 || Math.abs(p.tx - p.x) > 4;
    if (!m.arcade) { // a sprint when the ball can really come, a jog into position before that
      const on = p.runT > 0 || (c.x * d > -P.length * 0.12 && dist(p, c) < 32);
      p.sprint &&= on; p.pace = on ? 1 : CALM.jog / topSpeed(p, false);
    }
    return;
  }
  if (plan && plan.short === p.i) spot = { x: c.x + plan.sx, z: c.z + plan.sz };
  else if (plan && plan.wide === p.i) {
    const s = Math.sign(p.slot.z || p.z || 1);
    spot = { x: clamp(c.x + d * P.length * 0.07, -P.length / 2 + 3, P.length / 2 - 3), z: s * (P.width / 2 - 2.2) };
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
  if (m.arcade) p.sprint = hyp(p.tx - p.x, p.tz - p.z) > 9;
  else amble(m, p, p.tx, p.tz, plan?.short === p.i ? CALM.show : 0);
}

function defend(m, p, lv, rank) {
  const d = dirOf(m, p.team), P = m.pitch, b = m.ball, c = m.players[b.owner];
  const goal = { x: (-d * P.length) / 2, z: 0 };
  const helped = m.human[p.team];
  if (b.held && c?.gk) {
    // Their keeper has it in their hands: nobody goes near, and everyone gets out of the box.
    const s = shapeSpot(m, p, false);
    p.tx = d * Math.min(s.x * d, P.length / 2 - P.boxDepth - 1); p.tz = s.z; p.sprint = false; p.pace = 1;
    return;
  }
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
    p.sprint = dist(p, c) > (lv.lead > 0.9 ? 1.6 : 2.4); p.pace = 1;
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
      if (o.team === p.team || o.gk || o.off || o.i === b.owner) continue;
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
  if (m.arcade) p.sprint = hyp(spot.x - p.x, spot.z - p.z) > (lv.lead > 0.9 ? 4 : 7);
  else amble(m, p, spot.x, spot.z, rank === hunters ? 1 : alarm(m, p));
}

// Decide what to do with the ball. Returns an order for the match to carry out, or null.
function onBall(m, p, lv) {
  const d = dirOf(m, p.team), P = m.pitch;
  const gx = (d * P.length) / 2, L = hyp(gx - p.x, p.z);
  const press = nearestOpp(m, p);
  p.thinkT -= DT;
  // Keep running where the last decision pointed, but react if someone steps in front.
  p.tx = p.x + p.dirX * 6; p.tz = p.z + p.dirZ * 6;
  p.sprint = press > (m.arcade ? 2 : 3.6) || (press > 1.8 && p.r.pac > 82);
  if (p.thinkT > 0) return null;
  p.thinkT = lv.think * (0.7 + rnd(m) * 0.6);

  // Shoot?
  const range = P.goalW * 1.4 + (m.arcade ? 10 : m.format > 7 ? 13 : 9) + (p.r.sho - 70) * 0.12;
  const angle = Math.abs(Math.atan2(P.goalW * L, L * L)) * Math.abs(gx - p.x) / (L || 1);
  const side = rnd(m) < 0.5 ? -1 : 1;
  const aim = { x: gx, z: side * (P.goalW / 2 - 0.5) };
  const open = laneClear({ ...m, players: m.players.filter((q) => !q.gk) }, p.team, p, aim);
  const keeper = m.players.find((q) => q.gk && q.team !== p.team);
  if (L < range && angle > 0.1) {
    let want = (1.15 - L / range) * 1.1 + (open > 0.5 ? 0.25 : -0.45) + angle * 0.35;
    if (L < 7) want += 0.5;
    if (rnd(m) < want * lv.shoot) {
      // Good players look at the keeper first: away from them, round them, or over them.
      const smart = rnd(m) < lv.lead, off = Math.abs(keeper.x - gx), away = keeper.z > (p.z * off) / (L || 1) ? -1 : 1, way = smart ? away : side;
      const style = smart && off > 3.2 && L > 7 && L < 20 && rnd(m) < 0.5 ? 'chip' : smart && L > 9 && rnd(m) < 0.4 ? 'curl' : null;
      const power = m.arcade ? (rnd(m) < 0.2 * lv.lead ? 1 : 0.3 + rnd(m) * 0.55) : clamp(0.38 + L / 34 + rndN(m) * 0.12, 0.25, 0.88);
      return { type: 'shot', power, style, aimZ: way * (0.65 + rnd(m) * 0.33), err: lv.err };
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
    if (q.team !== p.team || q === p || q.off || q.stun > 0 || q.act?.lock) continue;
    const D = dist(p, q);
    if (D < 3.5 || D > 42) continue;
    const gain = (q.x - p.x) * d;
    if (P.offside && q.x * d > Math.max(lastLine(m, p.team), p.x * d) + (lv.lead > 0.9 ? 0.05 : 0.5)) continue; // would be offside
    const clear = laneClear(m, p.team, p, q), space = Math.min(nearestOpp(m, q), 6);
    let s = clamp(clear, -2, 2.5) * 0.9 + space * 0.28 + gain * 0.07 - Math.abs(D - 12) * 0.03;
    if (q.gk) s -= p.x * d < -P.length * 0.2 && press < 2 ? 1.6 : 6;
    if (q.star && m.human[p.team]) s += 0.4; // look for Peter
    s += rndN(m) * 0.5 * lv.err;
    const thr = (q.runT > 0.3 || m.plans[p.team]?.run === q.i) && gain > 2 && clear > 0.4;
    if (thr) s += 0.8;
    if (s > ps) { ps = s; bestQ = q; through = thr; }
  }
  const stuck = press < 2.2 ? 1.5 : press < 3.5 ? 0.6 : 0;
  if (bestQ && ps + stuck > 4.1 + bs * 0.45 && rnd(m) < 0.85) {
    // Give and go: move into space for the return.
    if (rnd(m) < 0.25 + lv.lead * 0.35) { p.runT = 1.4; p.runX = clamp(p.x + d * 11, -P.length / 2 + 4, P.length / 2 - 4); p.runZ = p.z + (bestQ.z > p.z ? -1 : 1) * 3; }
    const lob = m.arcade && hyp(gx - bestQ.x, bestQ.z) < 13 && dist(p, bestQ) > 6 && rnd(m) < 0.35 + lv.lead * 0.3;
    return { type: 'pass', to: bestQ.i, through: through && !lob, lob, err: lv.err };
  }
  // In trouble near your own goal: get rid of it.
  if (press < 1.6 && p.x * d < -P.length * 0.3 && rnd(m) < 0.6) return { type: 'clear' };

  p.dirX = bestDir.x; p.dirZ = bestDir.z;
  if (press < 1.9 && p.skillCd <= 0 && rnd(m) < (p.r.dri - 60) / 60 * lv.lead * 0.5) return { type: 'skill', kind: rnd(m) < 0.12 && press > 1.2 ? 'rainbow' : rnd(m) < 0.15 ? 'fake' : null, x: p.dirX, z: p.dirZ };
  return null;
}

// Run the brain for every player that no human is steering.
export function runBrains(m, order, tackle) {
  const b = m.ball, side = b.owner >= 0 ? m.players[b.owner].team : b.lastTeam;
  readFlow(m, side === 0 ? 1 : side === 1 ? 0 : 0.5);
  for (const team of [0, 1]) {
    const lv = levelOf(m, team);
    const ours = b.owner >= 0 ? m.players[b.owner].team === team : b.target >= 0 && b.lastTeam === team;
    const chaser = b.owner < 0 ? firstTo(m, team, true) : null;
    const mates = m.players.filter((p) => p.team === team && !p.gk && !p.off);
    const byBall = mates.filter((p) => !m.steered[p.i] && !(p.stun > 0) && !p.act?.lock).sort((a, c) => dist(a, b) - dist(c, b));
    for (const p of mates) {
      if (m.steered[p.i] || p.act?.lock) continue;
      const pace = p.pace; p.pace = 1;
      if (b.owner === p.i) {
        const o = onBall(m, p, lv);
        if (o) order(p, o);
        continue;
      }
      const at = byBall.indexOf(p), rank = at < 0 ? 9 : at;
      if (b.owner < 0 && (p === chaser || b.target === p.i)) {
        p.tx = p.chase.x; p.tz = p.chase.z;
        p.sprint = dist(p, p.chase) > 1.2;
        // Going to arrive early: keep coming to the ball rather than waiting for it.
        if (b.target === p.i && dist(p, b) < 9 && dist(p, p.chase) < 1) { p.tx = lerp(p.tx, b.x, 0.3); p.tz = lerp(p.tz, b.z, 0.3); }
      } else { p.pace = pace; if (ours) offBall(m, p, lv); else defend(m, p, lv, rank); }

      const c = m.players[b.owner];
      if (c && c.team !== team && !b.held && p.tackleCd <= 0 && dist(p, b) < 1.25 && rnd(m) < lv.tackle * DT * (c.guard > 0 ? 0.4 : 1)) tackle(p, false);
      else if (c && c.team !== team && !b.held && !c.gk && p.tackleCd <= 0 && p.stun <= 0) lunge(m, p, c, lv, tackle);
    }
  }
}

// Bigger challenges: a slide by someone who has been beaten near goal, or a big tackle in arcade mode.
function lunge(m, p, c, lv, tackle) {
  const g = dist(p, c), d = dirOf(m, p.team), P = m.pitch;
  if (m.arcade) {
    if (g < 2.6 && c.safe <= 0 && (p.stamina > 0.25 || p.hot) && rnd(m) < lv.smash * DT) tackle(p, true);
    return;
  }
  const beaten = (p.x - c.x) * d > 0.2, danger = c.x * d < -P.length * 0.2;
  if (danger && beaten && g > 1 && g < 2.3 && hyp(c.vx, c.vz) > 5 && rnd(m) < 0.4 * lv.lead * DT) tackle(p, true);
}

// Going for a pass: to the first place the ball can be met, and on towards the ball when there early.
export function meetPass(m, p) {
  const b = m.ball, c = p.chase, g = dist(p, c), L = dist(p, b) || 1, early = g < 1.2 && b.y < 1.5 && L > 0.6;
  if (early) return { x: (b.x - p.x) / L, z: (b.z - p.z) / L, fast: false };
  return { x: (c.x - p.x) / (g || 1) * Math.min(1, g / 0.5), z: (c.z - p.z) / (g || 1) * Math.min(1, g / 0.5), fast: g > 1.2 };
}

// Steering towards a spot, slowing down on arrival.
export function steer(p) {
  const dx = p.tx - p.x, dz = p.tz - p.z, L = hyp(dx, dz);
  if (L < 0.25) return { x: 0, z: 0 };
  const k = (Math.min(1, L / 1.6) / L) * p.pace;
  return { x: dx * k, z: dz * k };
}
