// The match itself: one plain-data state object and a step function that moves it on by 1/60 s.
// No drawing, sound or page code in here, so it can run in tests, or on a host for online play.
import { BALL_R, DT, FORMATS } from './constants.js';
import { clamp, dist, hyp, lerp, rnd } from './util.js';
import { flyBall, newBall } from './ball.js';
import { integrate, movePlayer, newPlayer, separate, turnTo } from './players.js';
import { dirOf, laneClear, pickReceiver } from './kicks.js';
import { FORMATIONS } from './formations.js';
import { levelOf, readBall, runBrains, shapeSpot, steer } from './ai.js';
import { runKeeper, tryStop } from './keeper.js';
import { meetBall, orderKick, runAction, startTackle, takeBall } from './actions.js';
import { autoSwitch, newController, readController } from './control.js';

/**
 * @param {object} o
 * @param {5|7|11} o.format        players a side
 * @param {string} o.difficulty    easy | medium | hard
 * @param {number} o.half          real seconds per half
 * @param {number} o.seed
 * @param {object[][]} o.lineups   two arrays of players in formation order: { id, ratings, height, foot, star }
 * @param {object[]} o.humans      [{ team: 0|1, name }], one per person playing. Empty means computer v computer
 */
export function createMatch(o) {
  const format = o.format ?? 5, slots = FORMATIONS[format];
  const m = {
    format, pitch: FORMATS[format], difficulty: o.difficulty ?? 'easy',
    seed: o.seed ?? 1, half: o.half ?? 120,
    time: 0, period: 1, ends: 1, phase: 'kickoff', phaseT: 0,
    score: [0, 0], scorers: [], lastShot: null, assist: -1,
    stats: [0, 1].map(() => ({ shots: 0, onTarget: 0, tackles: 0, saves: 0, possession: 0 })),
    players: [], ball: newBall(), pred: [], predT: 0,
    restart: null, kickTeam: 0, firstKick: 0, cut: 0,
    controllers: (o.humans ?? []).map((h) => newController(h.team, h.name)),
    human: [false, false], steered: {}, events: [], useBuffer: null, tick: 0,
  };
  for (const team of [0, 1]) slots.forEach((s, k) => m.players.push(newPlayer(m.players.length, team, s, o.lineups[team][k])));
  for (const c of m.controllers) m.human[c.team] = true;
  m.useBuffer = (p) => { const c = m.controllers[m.steered[p.i] - 1]; if (c) c.buffer = null; };
  kickOff(m, 0);
  return m;
}

function snapPlayers(m, spotOf) {
  for (const p of m.players) {
    const s = spotOf(p);
    p.x = s.x; p.z = s.z; p.vx = p.vz = 0; p.act = null; p.guard = 0; p.runT = 0;
    p.face = Math.atan2(m.ball.x - p.x, m.ball.z - p.z);
  }
  m.cut++; // tells the camera to cut rather than glide
}

function kickOff(m, team) {
  Object.assign(m.ball, newBall());
  m.kickTeam = team; m.assist = -1; m.predT = 0;
  const P = m.pitch, fw = m.players.filter((p) => p.team === team && p.pos === 'FW').pop();
  const mid = m.players.filter((p) => p.team === team && p.pos === 'MF')[0];
  snapPlayers(m, (p) => {
    const d = dirOf(m, p.team);
    if (p === fw) return { x: -d * 0.55, z: 0 };
    if (p === mid) return { x: -d * 1.6, z: 4 };
    let x = Math.min((p.slot.x - 0.5) * P.length * 0.82 - 1, -1.5);
    let z = p.slot.z * (P.width / 2 - 2) * 0.9;
    if (p.team !== team && hyp(x, z) < P.circle + 0.5) x = -(P.circle + 0.8);
    return { x: x * d, z };
  });
  setPiece(m, { type: 'kickoff', team, x: 0, z: 0, taker: fw.i });
}

function setPiece(m, r) {
  m.phase = 'set'; m.phaseT = 0; m.restart = r;
  const b = m.ball, t = m.players[r.taker];
  Object.assign(b, newBall(), { x: r.x, z: r.z, owner: r.taker, last: r.taker, lastTeam: r.team });
  if (r.type === 'throw') { b.held = true; b.y = 2; }
  t.act = null; t.thinkT = 1; t.holdT = 0;
}

const other = (t) => 1 - t;

function ballOut(m) {
  const b = m.ball, P = m.pitch, X = P.length / 2, Z = P.width / 2;
  const past = Math.abs(b.x) > X + BALL_R, wide = Math.abs(b.z) > Z + BALL_R;
  if (!past && !wide) return;
  if (past && Math.abs(b.z) < P.goalW / 2 && b.y < P.goalH) return goal(m, Math.sign(b.x));
  let r;
  if (past) {
    const s = Math.sign(b.x), defending = dirOf(m, 0) === s ? 1 : 0;
    if (b.lastTeam === defending) r = { type: 'corner', team: other(defending), x: s * (X - 0.3), z: (Math.sign(b.z) || 1) * (Z - 0.3) };
    else r = { type: 'goalkick', team: defending, x: s * (X - Math.min(5.5, P.boxDepth * 0.6)), z: Math.sign(b.z) * P.goalW * 0.5 };
    if (m.lastShot && b.shot) m.events.push({ type: 'miss', p: b.shot.by, close: Math.abs(b.z) < P.goalW / 2 + 1.4 && b.y < P.goalH + 1.2 });
  } else r = { type: P.offside ? 'throw' : 'kickin', team: other(b.lastTeam), x: clamp(b.x, -X + 1, X - 1), z: Math.sign(b.z) * (Z + 0.05) };
  b.owner = -1; b.target = -1; b.shot = null; b.held = false;
  m.restart = r; m.phase = 'out'; m.phaseT = 0;
  m.events.push({ type: 'out', kind: r.type, team: r.team });
}

function goal(m, side) {
  const team = dirOf(m, 0) === side ? 0 : 1, b = m.ball, ls = m.lastShot;
  let by = b.last, own = false;
  if (ls && ls.team === team && m.tick - ls.tick < 240) by = ls.by;
  else if (m.players[by]?.team !== team) own = true;
  const assist = !own && m.assist >= 0 && m.assist !== by && m.players[m.assist].team === team ? m.assist : -1;
  m.score[team]++;
  if (ls && ls.team === team && b.shot) m.stats[team].onTarget++;
  m.scorers.push({ team, by, own, assist, minute: clockMinute(m) });
  b.owner = -1; b.shot = null; b.target = -1;
  m.phase = 'goal'; m.phaseT = 0; m.kickTeam = other(team);
  m.players.forEach((p) => {
    p.act = p.i === by && !own ? { type: 'celebrate', t: 0, dur: 4.4, lock: false } : null;
  });
  m.events.push({ type: 'goal', team, p: by, own, assist, score: [...m.score] });
}

export const clockMinute = (m) => Math.min(90 + 5, Math.floor(((m.period - 1) + m.time / m.half) * 45) + 1);

// Goal frame: posts, bar and net.
function hitFrame(m, prev) {
  const b = m.ball, P = m.pitch, X = P.length / 2, W = P.goalW / 2, H = P.goalH, R = BALL_R + 0.06;
  if (Math.abs(b.x) < X - 1.2) return;
  const s = Math.sign(b.x), gx = s * X;
  const bounce = (nx, ny, nz, pen) => {
    b.x += nx * pen; b.y += ny * pen; b.z += nz * pen;
    const vn = b.vx * nx + b.vy * ny + b.vz * nz;
    if (vn < 0) {
      b.vx -= 1.6 * vn * nx; b.vy -= 1.6 * vn * ny; b.vz -= 1.6 * vn * nz;
      if (vn < -4 && m.phase === 'play') m.events.push({ type: 'post', power: -vn });
      m.predT = 0;
    }
  };
  // A fast ball can cross a post within one tick, so also test the point where it met the goal line.
  const spots = [b];
  if (Math.abs(b.x - prev.x) > 0.08 && (b.x - gx) * (prev.x - gx) < 0) {
    const f = (gx - prev.x) / (b.x - prev.x);
    spots.unshift({ x: gx - Math.sign(b.x - prev.x) * 0.05, y: lerp(prev.y, b.y, f), z: lerp(prev.z, b.z, f) });
  }
  for (const c of spots) {
    for (const side of [-1, 1]) {
      const dx = c.x - gx, dz = c.z - side * W, d = hyp(dx, dz);
      if (d < R && c.y < H + R && d > 1e-6) { b.x = c.x; b.y = c.y; b.z = c.z; return bounce(dx / d, 0, dz / d, R - d); }
    }
    const dx = c.x - gx, dy = c.y - H, d = hyp(dx, dy);
    if (d < R && Math.abs(c.z) < W && d > 1e-6) { b.x = c.x; b.y = c.y; b.z = c.z; return bounce(dx / d, dy / d, 0, R - d); }
  }
  // Net. Soft: it takes nearly all the pace off.
  const depth = (b.x - gx) * s, D = 1.5, inside = Math.abs(prev.z) < W && prev.y < H && Math.abs(b.x) > X;
  if (inside) {
    const soak = () => { b.vx *= 0.25; b.vz *= 0.35; b.vy *= 0.5; m.net = { side: s, y: b.y, z: b.z, t: m.tick }; };
    const back = D - Math.max(0, b.y / H) * 0.6;
    if (depth > back) { b.x = gx + s * back; soak(); b.vx = -s * 0.5; }
    if (Math.abs(b.z) > W - 0.1) { b.z = Math.sign(b.z) * (W - 0.1); soak(); b.vz *= -0.3; }
    if (b.y > H - 0.1) { b.y = H - 0.1; b.vy = -0.5; soak(); }
  } else if (depth > 0 && depth < D && Math.abs(b.z) < W + 0.12 && b.y < H && m.phase !== 'play') {
    b.z = Math.sign(b.z) * (W + 0.14); b.vz *= -0.2; // outside of the side netting
  }
}

function carryBall(m, p, dt) {
  const b = m.ball;
  if (b.held) {
    const up = m.phase === 'set' ? 2.05 : 1.15, f = m.phase === 'set' ? 0.1 : 0.34;
    b.x = p.x + Math.sin(p.face) * f; b.z = p.z + Math.cos(p.face) * f; b.y = lerp(b.y, up * (p.height / 180), 0.3);
    b.vx = p.vx; b.vz = p.vz; b.vy = 0;
    return;
  }
  const sp = hyp(p.vx, p.vz), tidy = 1.25 - p.r.dri / 110;
  // Dribbling: the ball is nudged ahead and caught up with, further at speed.
  const touch = (Math.sin(p.stride * 2.1) * 0.5 + 0.5) * sp * 0.085 * tidy;
  const d = 0.4 + sp * 0.045 + touch;
  const side = p.left ? 0.13 : -0.13;
  const fx = Math.sin(p.face), fz = Math.cos(p.face);
  const tx = p.x + fx * d + fz * side, tz = p.z + fz * d - fx * side;
  const k = 13, grip = (p.guard > 0 ? 260 : 75 + p.r.dri * 0.5) * dt;
  let ax = p.vx + (tx - b.x) * k - b.vx, az = p.vz + (tz - b.z) * k - b.vz;
  const a = hyp(ax, az);
  if (a > grip) { ax *= grip / a; az *= grip / a; }
  b.vx += ax; b.vz += az;
  b.vy -= 9.81 * dt;
  b.x += b.vx * dt; b.z += b.vz * dt; b.y += b.vy * dt;
  if (b.y < BALL_R) { b.y = BALL_R; b.vy = 0; }
  b.sx = b.vz / BALL_R; b.sz = -b.vx / BALL_R; b.sy = 0;
  if (dist(b, p) > 1.9) { b.owner = -1; b.freeT = 0; b.block = -1; m.predT = 0; }
}

function takeRestart(m) {
  // Someone from the right team goes to fetch it. If they are far away, cut to them in place.
  const r = m.restart, d = dirOf(m, r.team), P = m.pitch;
  const b = m.ball;
  if (r.type === 'goalkick') r.taker = m.players.find((p) => p.team === r.team && p.gk).i;
  else {
    let best = null;
    for (const p of m.players) if (p.team === r.team && !p.gk && (!best || dist(p, r) < dist(best, r))) best = p;
    r.taker = best.i;
  }
  const t = m.players[r.taker];
  const stand = () => {
    const inX = r.type === 'goalkick' ? -d : 0, inZ = r.type === 'goalkick' ? 0 : Math.sign(r.z);
    t.x = r.x + inX * 0.5; t.z = r.z + inZ * 0.45; t.vx = t.vz = 0;
    if (r.type === 'corner') t.x += Math.sign(r.x) * 0.3;
    t.face = Math.atan2(r.x + (r.type === 'corner' ? -Math.sign(r.x) * 4 : 0) - t.x - (inX ? 0 : 0), (inZ ? -inZ * 4 : 0) + 0.001);
    if (r.type === 'goalkick') t.face = Math.atan2(d, 0);
  };
  Object.assign(b, newBall(), { x: r.x, z: r.z });
  if (r.type === 'corner' || r.type === 'goalkick' || dist(t, r) > 6) {
    snapPlayers(m, (p) => {
      if (p.gk) return { x: (-dirOf(m, p.team) * P.length) / 2 + dirOf(m, p.team) * 0.7, z: 0 };
      const s = shapeSpot(m, p, p.team === r.team);
      if (r.type === 'corner' && p.pos !== 'DF') {
        // Fill the box: attackers spread across it, defenders goal side of them.
        const k = p.i * 2.4, side = Math.sign(r.x), near = p.team === r.team;
        return { x: side * (P.length / 2 - (near ? 3.4 : 2.2) - (Math.sin(k) * 0.5 + 0.5) * P.boxDepth * 0.5), z: Math.cos(k * 1.7) * P.goalW * 0.75 + (near ? 0.5 : 0) };
      }
      return s;
    });
  } else m.cut += 0;
  for (const p of m.players) {
    // Opponents give the ball some room.
    const g = dist(p, r), need = P.offside ? 6 : 3.5;
    if (p.team !== r.team && g < need && !p.gk) {
      const ux = g > 0.1 ? (p.x - r.x) / g : 0, uz = g > 0.1 ? (p.z - r.z) / g : -Math.sign(r.z);
      p.x = r.x + ux * need; p.z = clamp(r.z + uz * need, -P.width / 2 + 0.5, P.width / 2 - 0.5);
    }
  }
  stand();
  setPiece(m, r);
}

function autoRestart(m, lv) {
  const r = m.restart, t = m.players[r.taker];
  if (t.act) return;
  if (r.type === 'corner') {
    const box = m.players.filter((q) => q.team === r.team && q !== t && !q.gk);
    const q = box[Math.floor(rnd(m) * box.length)];
    return orderKick(m, t, { type: 'pass', to: q.i, err: lv.err });
  }
  const q = pickReceiver(m, t, null, false);
  orderKick(m, t, { type: 'pass', to: q.i, err: lv.err });
}

export function step(m, inputs = []) {
  m.events.length = 0;
  m.tick++; m.phaseT += DT;
  const b = m.ball, P = m.pitch;

  // Who is steering whom.
  m.steered = {};
  for (const c of m.controllers) autoSwitch(m, c);
  m.controllers.forEach((c, i) => { if (c.player >= 0) m.steered[c.player] = i + 1; });
  readBall(m);

  // Clock and breaks.
  if (m.phase === 'play') {
    m.time += DT;
    if (b.owner >= 0) m.stats[m.players[b.owner].team].possession += DT;
    const calm = b.owner < 0 ? !b.shot && Math.abs(b.x) < P.length * 0.3 : Math.abs(b.x) < P.length * 0.3;
    if (m.time >= m.half && (calm || m.time > m.half + 8)) {
      m.phase = m.period === 1 ? 'half' : 'full'; m.phaseT = 0;
      m.events.push({ type: m.phase, score: [...m.score] });
    }
  } else if (m.phase === 'half' && m.phaseT > 4.5) {
    m.period = 2; m.time = 0; m.ends = -m.ends;
    kickOff(m, other(m.firstKick));
  } else if (m.phase === 'goal' && m.phaseT > 4.6) kickOff(m, m.kickTeam);
  else if (m.phase === 'out' && m.phaseT > 0.75) takeRestart(m);

  const live = m.phase === 'play' || m.phase === 'set';
  m.controllers.forEach((c, i) => readController(m, c, inputs[i] ?? c.prev));

  if (m.phase === 'set') {
    const r = m.restart, t = m.players[r.taker], human = m.steered[t.i];
    if (m.phaseT > (human ? 7 : 1.1)) autoRestart(m, levelOf(m, r.team));
  }

  // Decide.
  if (m.phase === 'play' || m.phase === 'set') {
    runBrains(m, (p, o) => { if (m.phase === 'play') orderKick(m, p, o); }, (p, s) => { if (m.phase === 'play') startTackle(m, p, s); });
    const k = m.players[b.owner];
    if (m.phase === 'play' && k?.gk && !k.act && k.holdT > (m.steered[k.i] ? 6 : 1.3)) {
      const q = pickReceiver(m, k, null, false);
      orderKick(m, k, q && laneClear(m, k.team, k, q) > 0.8 ? { type: 'pass', to: q.i, err: 0.8 } : { type: 'clear' });
    }
  }

  // Move.
  for (const p of m.players) {
    p.guard = Math.max(0, p.guard - DT); p.skillCd = Math.max(0, p.skillCd - DT); p.tackleCd = Math.max(0, p.tackleCd - DT);
    const ci = m.steered[p.i], inp = ci ? inputs[ci - 1] ?? m.controllers[ci - 1].prev : null;
    if (m.phase === 'set' && m.restart.taker === p.i) {
      p.vx = p.vz = 0;
      if (inp && hyp(inp.x, inp.z) > 0.3) turnTo(p, Math.atan2(inp.x, inp.z), 6);
    } else if (p.act?.lock) { /* committed to a tackle, dive or fall */ }
    else if (m.phase === 'goal') {
      const hero = m.scorers[m.scorers.length - 1], s = m.players[hero.by];
      if (p === s && !hero.own) { const d = dirOf(m, p.team); p.tx = d * (P.length / 2 - 4); p.tz = (Math.sign(p.z) || 1) * (P.width / 2 - 3); const v = m.phaseT < 2 ? steer(p) : { x: 0, z: 0 }; movePlayer(p, v.x, v.z, true, 0.85); }
      else if (p.team === hero.team && !p.gk && !hero.own) { p.tx = s.x; p.tz = s.z; const v = dist(p, s) > 1.8 ? steer(p) : { x: 0, z: 0 }; movePlayer(p, v.x, v.z, true, 0.9); }
      else movePlayer(p, 0, 0, false);
      if (hyp(p.vx, p.vz) > 0.6) turnTo(p, Math.atan2(p.vx, p.vz));
    } else if (!live) movePlayer(p, 0, 0, false);
    else if (p.gk && !(ci && b.owner === p.i)) runKeeper(m, p, false);
    else {
      const lv = levelOf(m, p.team), has = b.owner === p.i;
      let v, sprint, mult = has ? 0.92 : 1;
      if (inp) {
        v = { x: inp.x, z: inp.z }; sprint = inp.sprint;
        const L = hyp(v.x, v.z), c = m.controllers[ci - 1];
        if (c.charge > 0) mult *= 0.9;
        // Help a receiver on to the ball: fully with the stick at rest, partly otherwise.
        if (b.owner < 0 && b.lastTeam === p.team && b.target === p.i) {
          p.tx = p.chase.x; p.tz = p.chase.z;
          const s = steer(p), w = L < 0.2 ? 1 : 0.6;
          v = { x: lerp(v.x, s.x, w), z: lerp(v.z, s.z, w) };
          sprint = sprint || (L < 0.2 && dist(p, p.chase) > 2);
        }
      } else { v = steer(p); sprint = p.sprint; mult *= lv.speed; }
      if (p.gk) { mult *= 0.5; sprint = false; }
      if (p.act?.type !== 'skill') movePlayer(p, v.x, v.z, sprint, mult);
      const sp = hyp(p.vx, p.vz);
      if (p.act?.type === 'skill' && p.act.kind === 'roulette') p.face += p.act.side * (2 * Math.PI) / p.act.dur * DT;
      else if (has && hyp(v.x, v.z) > 0.25) turnTo(p, Math.atan2(v.x, v.z), 12 - sp * 0.5);
      else if (sp > 1.2) turnTo(p, Math.atan2(p.vx, p.vz));
      else turnTo(p, Math.atan2(b.x - p.x, b.z - p.z), 6);
    }
    runAction(m, p);
    integrate(p);
    const X = P.length / 2 + 2.5, Z = P.width / 2 + 2;
    p.x = clamp(p.x, -X, X); p.z = clamp(p.z, -Z, Z);
  }
  separate(m.players);

  // The ball.
  const prev = { x: b.x, y: b.y, z: b.z };
  b.blockT = Math.max(0, b.blockT - DT);
  const owner = m.players[b.owner];
  if (m.phase === 'set') {
    if (b.held) carryBall(m, owner, DT);
  } else if (owner) {
    carryBall(m, owner, DT);
    // A human defender in close contact can nick the ball without pressing anything.
    if (m.phase === 'play' && !b.held && owner.guard <= 0) for (const p of m.players) {
      if (p.team !== owner.team && m.steered[p.i] && !p.act && dist(p, b) < 0.62 && rnd(m) < 1.5 * DT) { takeBall(m, p); m.stats[p.team].tackles++; break; }
    }
  } else {
    const hit = flyBall(b, DT);
    b.freeT += DT;
    if (hit > 2) m.events.push({ type: 'bounce', power: hit });
    hitFrame(m, prev);
    if (m.phase === 'play') {
      if (b.shot) { b.shot.t += DT; if (!m.lastShot || m.lastShot.by !== b.shot.by || b.shot.t < DT * 1.5) m.lastShot = { by: b.shot.by, team: b.shot.team, tick: m.tick }; if (b.shot.t > 3) b.shot = null; }
      const stopped = m.players.some((p) => p.gk && !(p.act?.lock && p.act.type !== 'dive') && tryStop(m, p, prev));
      if (!stopped) meetBall(m, prev, (p) => { const c = m.controllers[(m.steered[p.i] ?? 0) - 1]; return c?.buffer ?? null; });
    }
  }
  if (m.phase === 'play' && !b.held) ballOut(m);
  return m;
}
