import { BALL_R, DT } from './constants.js';
import { clamp, dist, hyp, lerp, rnd, rndN, segDist } from './util.js';
import { dirOf, release } from './kicks.js';
import { firstTo, levelOf } from './ai.js';
import { movePlayer, turnTo } from './players.js';
import { armsReach, usedArms } from './powers.js';

// Where and when the ball crosses the keeper's line, if it is coming at goal.
export function incoming(m, p) {
  const b = m.ball, d = dirOf(m, p.team), P = m.pitch, line = (-d * P.length) / 2;
  if (b.owner >= 0 || b.vx * d > -5) return null;
  const plane = clamp(p.x * d, line * d, line * d + 6) * d;
  for (let i = 0; i < m.pred.length; i++) {
    let s = m.pred[i];
    if ((s.x - plane) * d <= 0.15) {
      if (m.once >= 0 && i) {
        // A kick they have had time to line up with is read exactly, not to the nearest tenth of a second.
        const a = m.pred[i - 1], f = clamp((a.x - plane) / (a.x - s.x || 1), 0, 1);
        s = { x: plane, y: lerp(a.y, s.y, f), z: lerp(a.z, s.z, f), t: lerp(a.t, s.t, f) };
      }
      const wide = P.goalW / 2 + 0.7;
      const k = s.t > 0 ? Math.abs((line - plane) / (b.vx || 1)) : 0; // extra time to the goal line
      const zGoal = s.z + b.vz * k;
      if (Math.abs(zGoal) > wide || s.y > P.goalH + 0.5) return null;
      return s;
    }
  }
  return null;
}

export function runKeeper(m, p, steered) {
  const b = m.ball, d = dirOf(m, p.team), P = m.pitch, lv = levelOf(m, p.team);
  const line = (-d * P.length) / 2;
  if (p.act?.lock) return;

  if (b.owner === p.i) return holdBall(m, p, lv, steered);
  if (p.octo) { movePlayer(p, 0, 0, false); turnTo(p, Math.atan2(b.x - p.x, b.z - p.z)); return; } // eight arms need no legs

  const shot = incoming(m, p);
  if (shot) {
    // Nobody reads every shot. A misread one is only seen for what it is when it is well on its way.
    if (m.tick - (p.sawAt ?? -99) > 30) p.late = m.once < 0 && rnd(m) < lv.misread * (b.shot?.quick ? 2.2 : 1) * (1.6 - p.r.gk / 140) ? shot.t * (0.4 + rnd(m) * 0.35) : 0;
    p.sawAt = m.tick; p.reactT = (p.reactT ?? 0) + DT;
    const blind = m.once >= 0 && m.restartWall ? (P.goalW > 7 ? 0.05 : 0.42) : 0; // the wall hides the ball at first
    if (p.reactT > lv.keeper * (0.75 + (100 - p.r.gk) / 100) + blind + p.late) {
      const dz = shot.z - p.z;
      // The hands, not the body, go to the ball. From a free kick there is time to set and step across first.
      const set = m.once >= 0;
      if (Math.abs(dz) > 0.75 && shot.t < (set ? (P.goalW > 7 ? 0.5 : 0.36) : P.goalW > 7 ? 0.75 : 0.62)) {
        const speed = clamp((Math.abs(dz) - 0.85) / Math.max(shot.t, 0.12), set ? 0.8 : 1.2, 6.2 * lv.reach * (0.7 + p.r.gk / 280) * (m.arcade ? 1.55 : P.goalW > 7 ? 1.35 : 1));
        p.act = { type: 'dive', t: 0, dur: 0.95, lock: true, dir: Math.sign(dz), high: clamp((shot.y + (b.shot?.rise ?? 0) * 0.4) / P.goalH, 0, 1), speed, reach: Math.abs(dz) };
        p.vx *= 0.2; p.vz = Math.sign(dz) * speed;
        return;
      }
      movePlayer(p, 0, clamp(dz * 3, -1, 1), true, lv.speed);
    } else movePlayer(p, 0, 0, false);
    turnTo(p, Math.atan2(b.x - p.x, b.z - p.z));
    return;
  }
  p.reactT = 0; if (b.owner >= 0) p.late = 0;

  // Come and collect a loose ball in the box, or close down someone clean through.
  const inBox = (q) => (q.x - line) * d < P.boxDepth && Math.abs(q.z) < P.boxHalf;
  const c = m.players[b.owner];
  let tx, tz, fast = false;
  if (!c && inBox(p.chase) && p.chase.t < (firstTo(m, 1 - p.team)?.chase.t ?? 9) - 0.12 && !(b.lastTeam === p.team && b.target >= 0 && b.target !== p.i)) {
    tx = p.chase.x; tz = p.chase.z; fast = true;
  } else {
    const L = hyp(b.x - line, b.z) || 1;
    let out = clamp(L * 0.15, 0.6, P.offside ? 5 : 3);
    if (c && c.team !== p.team && L < P.boxDepth * 1.5) {
      const alone = !m.players.some((q) => q.team === p.team && q !== p && segDist(q, c, { x: line, z: 0 }).d < 1.6 && (q.x - line) * d < (c.x - line) * d);
      out = alone ? clamp(L * 0.42, 1, 5) : clamp(L * 0.2, 0.8, 3);
      fast = alone;
    }
    tx = line + ((b.x - line) / L) * out; tz = (b.z / L) * out;
    tz = clamp(tz, -P.goalW / 2, P.goalW / 2);
  }
  const dx = tx - p.x, dz = tz - p.z, D = hyp(dx, dz);
  const k = D < 0.12 ? 0 : Math.min(1, D / 0.9) / D;
  movePlayer(p, dx * k, dz * k, fast || D > 4, lv.speed);
  turnTo(p, D > 4 ? Math.atan2(dx, dz) : Math.atan2(b.x - p.x, b.z - p.z));
}

function holdBall(m, p, lv, steered) {
  const d = dirOf(m, p.team);
  if (!steered) movePlayer(p, p.holdT < 0.8 ? d * 0.4 : 0, 0, false);
  if (!steered) turnTo(p, Math.atan2(d, 0));
}

// Try to stop a ball passing close by. Called for every tick of a loose ball.
export function tryStop(m, p, prev) {
  const b = m.ball, d = dirOf(m, p.team), P = m.pitch;
  if (b.owner >= 0 || (b.block === p.i && b.blockT > 0) || m.once === p.i) return false;
  if (p.octo && !p.octo.got && b.shot && b.lastTeam !== p.team) { if (!armsReach(p, prev, b, -d)) return false; usedArms(m, p); saved(m, p, true, 1, hyp(b.vx, b.vz)); return true; }
  const line = (-d * P.length) / 2;
  const inBox = (b.x - line) * d < P.boxDepth && (b.x - line) * d > -0.1 && Math.abs(b.z) < P.boxHalf;
  if (!inBox) return false;
  // Body line: upright from boots to hands, or stretched out in a dive.
  const dive = p.act?.type === 'dive' ? p.act : null;
  const s = segDist(p, prev, b), y = lerp(prev.y, b.y, s.t);
  let gap;
  if (dive) {
    const f = clamp(dive.t / 0.3, 0, 1);
    const hx = p.x, hz = p.z + dive.dir * (0.35 + 0.95 * f);
    const g = segDist({ x: lerp(prev.x, b.x, s.t), z: lerp(prev.z, b.z, s.t) }, { x: p.x, z: p.z - dive.dir * 0.4 }, { x: hx, z: hz });
    const bodyY = lerp(0.45, 0.3 + dive.high * 1.75, g.t * f + (1 - f) * 0.4);
    gap = hyp(g.d, Math.max(0, Math.abs(y - bodyY) - 0.35));
    if (y < 0.6 && g.t < 0.5) gap = Math.min(gap, g.d + 0.12);
    // Arms go up for a ball over the body, too.
    if (y > 0.8 && y < 2.5) gap = Math.min(gap, Math.max(0, hyp(lerp(prev.x, b.x, s.t) - p.x, lerp(prev.z, b.z, s.t) - p.z - dive.dir * 0.3 * f, (y - 1.35) * 0.7) - 0.45));
  } else {
    if (y > 2.45) return false;
    gap = Math.max(0, s.d - (y < 0.35 ? 0.05 : 0.2));
  }
  const speed = hyp(b.vx, b.vz);
  // An arm or a leg shoots out for a shot they have seen coming, further on harder levels and for better goalkeepers.
  const lv = levelOf(m, p.team), seen = b.shot && b.hot !== 2 && !p.late && (dive || p.reactT > 0.07) ? lv.hands * (0.4 + p.r.gk / 140) * (P.goalW > 4.5 ? 1.5 : 1) * (y > 2.1 ? 0.5 : 1) : 0;
  if (gap > (b.hot === 2 ? 0.27 : 0.36) + seen) return false;
  const friendly = b.lastTeam === p.team && !b.shot;
  if (friendly && b.last >= 0 && (b.foot || y < 0.5)) return false; // a back pass is played with the feet
  const hold = speed < (m.arcade ? 18 : 13) || b.hot !== 2 && rnd(m) < clamp(lv.grip - speed / 55 + (p.r.gk - 75) / 120 - gap * 0.9 - (dive ? 0.08 : 0), 0.04, 0.95);
  const wide = b.z - p.z;
  if (b.hot === 2 && !dive) { p.act = { type: 'flung', t: 0, dur: 1.1, lock: true, a: Math.atan2(b.vx, b.vz), spin: 1 }; p.vx = b.vx * 0.12; p.vz = b.vz * 0.12; }
  saved(m, p, hold, dive ? dive.dir : Math.sign(b.z - p.z) || (rnd(m) < 0.5 ? 1 : -1), speed);
  if (hold && dive) dive.caught = true;
  if (!dive && gap > 0.3 && b.hot !== 2 && !p.act?.lock) p.act = { type: 'dive', t: 0.1, dur: 0.75, lock: true, dir: Math.sign(wide) || 1, high: clamp(y / P.goalH, 0, 1), speed: 1.5, reach: 1, caught: hold }; // seen as a quick stretch
  return true;
}

// The ball is stopped: held, or pushed wide towards `out` (+1 or -1 along z).
export function saved(m, p, hold, out, speed) {
  const b = m.ball, d = dirOf(m, p.team), wasShot = b.shot;
  if (wasShot) { m.stats[1 - p.team].onTarget++; m.stats[p.team].saves++; }
  if (hold) {
    m.flag = null; b.hot = 0;
    b.owner = p.i; b.held = true; b.target = -1; b.shot = null; b.last = p.i; b.lastTeam = p.team;
    p.holdT = 0;
    m.events.push({ type: 'save', p: p.i, held: true, shot: !!wasShot, power: speed });
  } else {
    // Push it wide, away from goal.
    const flag = m.flag; // a save does not put an offside player onside
    release(m, p, { vx: d * (2 + rnd(m) * 4), vy: 1.5 + rnd(m) * 2.5, vz: out * (4 + rnd(m) * 5) }, { sx: 0, sy: 0, sz: 0 });
    b.blockT = 0.5; m.flag = flag;
    m.events.push({ type: 'save', p: p.i, held: false, shot: !!wasShot, power: speed });
  }
}
