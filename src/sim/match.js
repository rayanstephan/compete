// The match itself: one plain-data state object and a step function that moves it on by 1/60 s.
// No drawing, sound or page code in here, so it can run in tests, or on a host for online play.
import { CALM, ARCADE, BALL_R, DRIBBLE, DT, FORMATS, HELP, HOLD, SETKICK } from './constants.js';
import { clamp, dist, hyp, lerp, rnd } from './util.js';
import { flyBall, hitWalls, newBall } from './ball.js';
import { integrate, movePlayer, newPlayer, separate, turnTo } from './players.js';
import { aimAt, dirOf, laneClear, pickReceiver } from './kicks.js';
import { FORMATIONS } from './formations.js';
import { levelOf, readBall, runBrains, shapeSpot, meetPass, steer } from './ai.js';
import { incoming, runKeeper, tryStop } from './keeper.js';
import { meetBall, orderKick, runAction, startTackle, takeBall } from './actions.js';
import { aimed, clearKeeper, keepLegal, legalSpot, makeSubs, penaltySpot, placeFreeKick, sendOff, stopPlay } from './rules.js';
import { attach } from './state.js';
import { duelStop, keepGoal, openDuel, tickDuel } from './duel.js';
import { LEVELS, kickerIdea } from './shootout.js';
import { practiceOut } from './practice.js';
import { burnNet, carryMega, flying, octopus, plough, startMega, watching } from './powers.js';
import { autoSwitch, holding, newController, readController } from './control.js';

/**
 * @param {object} o
 * @param {4|5|7|11} o.format      players a side; 4 is arcade mode
 * @param {string} o.difficulty    easy | medium | hard | extreme
 * @param {number} o.half          real seconds per half
 * @param {number} o.seed
 * @param {object[][]} o.lineups   two arrays of players in formation order: { id, ratings, height, foot, star }
 * @param {object[][]} o.benches   two arrays of substitutes, same shape as lineups plus pos and overall. Optional
 * @param {boolean} o.wild         Ridiculous Mode: the people playing have powers, see powers.js
 * @param {object[]} o.humans      [{ team: 0|1, name }], one per person playing. Empty means computer v computer
 */
export function createMatch(o) {
  const format = o.format ?? 5, slots = o.slots ?? FORMATIONS[format]; // practice brings its own places and pitch
  const m = {
    format, pitch: o.pitch ?? FORMATS[format], difficulty: o.difficulty ?? 'easy',
    seed: o.seed ?? 1, half: o.half ?? 120,
    time: 0, period: 1, ends: 1, phase: 'kickoff', phaseT: 0,
    score: [0, 0], scorers: [], lastShot: null, assist: -1,
    stats: [0, 1].map(() => ({ shots: 0, onTarget: 0, tackles: 0, saves: 0, possession: 0, fouls: 0, yellow: 0, red: 0 })),
    players: [], ball: newBall(), pred: [], predT: 0,
    restart: null, duel: null, kickTeam: 0, firstKick: 0, cut: 0, wait: 0.75,
    arcade: !!FORMATS[format]?.arcade, streak: [0, 0], fire: -1, fireLeft: 0,      // arcade: goals in a row, and who is on fire
    flag: null, freeKick: false, restartWall: 0,                                                   // offside: see rules.js
    bench: (o.benches ?? [[], []]).map((l) => l.map((p) => ({ ...p }))), subsUsed: [0, 0], subQueue: [],
    flow: { x: 0, z: 0, up: 0.5, cut: -1 },                                        // the run of play, for the teams' shape: see ai.js
    plans: [null, null],                                                           // who is making which run: see ai.js
    controllers: (o.humans ?? []).map((h) => newController(h.team, h.name)),
    human: [false, false], steered: {}, events: [], useBuffer: null, tick: 0,
    once: -1, indirect: false, // who took the restart and may not touch the ball again yet, and whether it may go straight in
  };
  if (o.wild) Object.assign(m, { wild: true, octo: [1, 1], hole: null }); // octo: saves left with eight arms
  for (const team of [0, 1]) slots.forEach((s, k) => m.players.push(newPlayer(m.players.length, team, s, o.lineups[team][k])));
  for (const p of m.players) p.arcade = m.arcade;
  for (const c of m.controllers) m.human[c.team] = true;
  attach(m);
  kickOff(m, 0);
  return m;
}

function snapPlayers(m, spotOf) {
  for (const p of m.players) {
    if (p.off) continue;
    p.stun = p.plant = 0; p.safe = 0;
    const s = spotOf(p);
    p.x = s.x; p.z = s.z; p.vx = p.vz = 0; p.act = null; p.guard = 0; p.runT = 0;
    p.face = Math.atan2(m.ball.x - p.x, m.ball.z - p.z);
  }
  m.cut++; // tells the camera to cut rather than glide
}

function kickOff(m, team) {
  sendOff(m); makeSubs(m);
  Object.assign(m.ball, newBall());
  if (m.wild) for (const p of m.players) p.octo = null;
  m.kickTeam = team; m.assist = -1; m.predT = 0;
  const P = m.pitch, up = m.players.filter((p) => p.team === team && !p.gk && !p.off), fw = up.filter((p) => p.pos === 'FW').pop() ?? up[up.length - 1];
  const mid = up.find((p) => p.pos === 'MF' && p !== fw);
  snapPlayers(m, (p) => {
    const d = dirOf(m, p.team);
    if (p === fw) return { x: -d * 0.55, z: 0 };
    if (p === mid) return { x: -d * 1.6, z: Math.sign(p.slot.z || 1) * 4 };
    let x = Math.min((p.slot.x - 0.5) * P.length * 0.82 - 1, -1.5);
    let z = p.slot.z * (P.width / 2 - 2) * 0.9;
    if (p.team !== team && hyp(x, z) < P.circle + 0.5) x = -(P.circle + 0.8);
    return { x: x * d, z };
  });
  const r = { type: 'kickoff', team, x: 0, z: 0, taker: fw.i };
  keepLegal(m, r);
  setPiece(m, r);
}

function setPiece(m, r) {
  m.phase = 'set'; m.phaseT = 0; m.restart = r; m.once = -1;
  if (aimed(r)) r.aim = { side: -(Math.sign(r.z) || 1) * 0.6, up: 0.55, bend: 0, spin: 'straight', power: 0.5 };
  const b = m.ball, t = m.players[r.taker];
  Object.assign(b, newBall(), { x: r.x, z: r.z, owner: r.taker, last: r.taker, lastTeam: r.team });
  if (r.type === 'throw') { b.held = true; b.y = 2; }
  t.act = null; t.thinkT = 1; t.holdT = 0;
  m.duel = null; if (aimed(r)) openDuel(m);
}

const other = (t) => 1 - t;

function ballOut(m) {
  const b = m.ball, P = m.pitch, X = P.length / 2, Z = P.width / 2;
  const past = Math.abs(b.x) > X + BALL_R, wide = Math.abs(b.z) > Z + BALL_R;
  if (!past && !wide) return;
  if (b.fly && !(past && Math.abs(b.z) < P.goalW / 2 && b.y < P.goalH)) return; // a ridiculous shot comes back
  if (past && Math.abs(b.z) < P.goalW / 2 && b.y < P.goalH) {
    // Nobody else has touched the restart: it cannot be an own goal, and some kicks may not go straight in.
    const straight = !m.arcade && m.once >= 0, own = dirOf(m, b.lastTeam) !== Math.sign(b.x);
    if (!straight || !(own || m.indirect)) return goal(m, Math.sign(b.x));
    m.events.push({ type: 'nogoal', team: b.lastTeam });
  }
  if (m.arcade) return;
  let r;
  if (past) {
    const s = Math.sign(b.x), defending = dirOf(m, 0) === s ? 1 : 0;
    if (b.lastTeam === defending) r = { type: 'corner', team: other(defending), x: s * (X - 0.3), z: (Math.sign(b.z) || 1) * (Z - 0.3) };
    else r = { type: 'goalkick', team: defending, x: s * (X - Math.min(5.5, P.boxDepth * 0.6)), z: Math.sign(b.z) * P.goalW * 0.5 };
    if (m.lastShot && b.shot) m.events.push({ type: 'miss', p: b.shot.by, close: Math.abs(b.z) < P.goalW / 2 + 1.4 && b.y < P.goalH + 1.2 });
  } else r = { type: 'throw', team: other(b.lastTeam), x: clamp(b.x, -X + 1, X - 1), z: Math.sign(b.z) * (Z + 0.05) };
  stopPlay(m, r);
}

// Arcade: the explosion in the goal sends the defenders near it tumbling away from it.
function knockBack(m, side, team) {
  const X = side * m.pitch.length / 2;
  for (const p of m.players) {
    const dx = p.x - X, g = hyp(dx, p.z); if (p.team !== team || p.off || g > ARCADE.blast) continue;
    const a = Math.atan2(-side * Math.max(1, Math.abs(dx)), p.z), push = ARCADE.blastPush * (1 - 0.55 * g / ARCADE.blast);
    p.act = { type: 'flung', t: 0, dur: ARCADE.floor + 0.35, lock: true, a, spin: rnd(m) < 0.5 ? 1 : -1 };
    p.vx = Math.sin(a) * push; p.vz = Math.cos(a) * push; p.face = Math.atan2(-p.vx, -p.vz);
  }
}

function goal(m, side) {
  const team = dirOf(m, 0) === side ? 0 : 1, b = m.ball, ls = m.lastShot;
  let by = b.last, own = false;
  if (ls && ls.team === team && m.tick - ls.tick < 120) by = ls.by;
  else if (m.players[by]?.team !== team) own = true;
  const assist = !own && m.assist >= 0 && m.assist !== by && m.players[m.assist].team === team ? m.assist : -1;
  m.score[team]++;
  if (ls && ls.team === team && b.shot) m.stats[team].onTarget++;
  m.scorers.push({ team, by, own, assist, id: m.players[by].id, minute: clockMinute(m) });
  b.owner = -1; b.shot = null; b.target = -1; m.flag = null;
  m.phase = 'goal'; m.phaseT = 0; m.kickTeam = other(team);
  m.players.forEach((p) => {
    p.stun = p.plant = 0; if (m.wild && (p.act?.type === 'flung' || p.act?.type === 'mega')) return;
    p.act = p.i === by && !own && !(p.act?.type === 'overhead') ? { type: 'celebrate', t: 0, dur: 4.4, lock: false } : p.act?.type === 'overhead' ? p.act : null;
  });
  m.events.push({ type: 'goal', team, p: by, own, assist, score: [...m.score], over: !own && !!ls?.over, dist: own ? 0 : ls?.dist ?? 0, streak: 0 });
  if (m.arcade || b.wild === 'rocket' || b.wild === 'meteor') knockBack(m, side, other(team));
  if (m.arcade) feedFire(m, team, by);
}

// Arcade: three goals in a row and the ball burns, until the other side scores or it has burned long enough.
function feedFire(m, team, by) {
  const foe = other(team), e = m.events[m.events.length - 1];
  m.streak[team]++; m.streak[foe] = 0; e.streak = m.streak[team];
  if (m.fire === foe || (m.fire === team && --m.fireLeft <= 0)) {
    m.events.push({ type: 'fireout', team: m.fire });
    m.fire = -1; m.streak[team] = m.streak[team] >= ARCADE.streak ? 0 : m.streak[team];
  } else if (m.fire < 0 && m.streak[team] >= ARCADE.streak) {
    m.fire = team; m.fireLeft = ARCADE.fireGoals;
    m.events.push({ type: 'fire', team, p: by });
  }
  for (const p of m.players) p.hot = p.team === m.fire;
}

export const clockMinute = (m) => Math.min(90 + 5, Math.floor(((m.period - 1) + m.time / m.half) * 45) + 1);

// Goal frame: posts, bar and net.
export function hitFrame(m, prev) {
  const b = m.ball, P = m.pitch, X = P.length / 2, W = P.goalW / 2, H = P.goalH, R = BALL_R + 0.06;
  if (b.fly) return burnNet(m, prev);
  if (b.gone) return;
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
  if (p.act?.type === 'mega') return carryMega(m, p);
  if (b.held) {
    const up = m.phase === 'set' ? 2.05 : 1.15, f = m.phase === 'set' ? 0.1 : 0.34;
    const hx = p.x + Math.sin(p.face) * f, hz = p.z + Math.cos(p.face) * f; b.x = p.octo ? lerp(b.x, hx, 0.14) : hx; b.z = p.octo ? lerp(b.z, hz, 0.14) : hz; b.y = lerp(b.y, up * (p.height / 180), 0.3);
    b.vx = p.vx; b.vz = p.vz; b.vy = 0;
    return;
  }
  if (p.act?.type === 'overhead') { // hangs in the air, waiting to be hit
    b.x += (p.x - Math.sin(p.face) * 0.25 - b.x) * 0.22; b.z += (p.z - Math.cos(p.face) * 0.25 - b.z) * 0.22; b.y += (2.15 - b.y) * 0.18;
    b.vx = b.vy = b.vz = 0;
    return;
  }
  const sp = hyp(p.vx, p.vz), side = p.left ? 0.12 : -0.12, gap = dist(b, p);
  if (sp < 1.3 || p.act || p.guard > 0) {
    // Under close control: standing, about to kick, or in the middle of a skill move.
    const fx = Math.sin(p.face), fz = Math.cos(p.face), d = 0.42 + sp * 0.05;
    const tx = p.x + fx * d + fz * side, tz = p.z + fz * d - fx * side;
    const k = 13, grip = (p.guard > 0 || p.act ? 260 : 110) * dt;
    let ax = p.vx + (tx - b.x) * k - b.vx, az = p.vz + (tz - b.z) * k - b.vz;
    const a = hyp(ax, az);
    if (a > grip) { ax *= grip / a; az *= grip / a; }
    b.vx += ax; b.vz += az; b.tT = 0;
  } else {
    // Running: nudge it ahead, let it roll, catch it up. Longer touches at a sprint.
    const w = hyp(p.wx, p.wz) > 0.3 ? p : { wx: p.vx, wz: p.vz }, W = hyp(w.wx, w.wz) || 1, ux = w.wx / W, uz = w.wz / W;
    b.tt += dt;
    const due = b.tT === 0 || b.tt >= b.tT || (b.tt > 0.08 && ux * b.ux + uz * b.uz < 0.94);
    if (due && gap < DRIBBLE.reach) {
      const fast = p.sprint && sp > (m.arcade ? 8 : 6), ease = (1.45 - p.r.dri / 160) * (m.steered[p.i] ? HELP[m.difficulty].loose : 1) * (m.arcade ? 0.8 : 1);
      const T = fast ? DRIBBLE.sprintTime : DRIBBLE.jogTime, v = p.vx * ux + p.vz * uz;
      const ahead = (b.x - p.x) * ux + (b.z - p.z) * uz, off = (b.x - p.x) * uz - (b.z - p.z) * ux;
      b.tt = 0; b.tT = T; b.ux = ux; b.uz = uz; b.lead = (fast ? DRIBBLE.sprintLead : DRIBBLE.jogLead) * ease;
      b.tv = v; b.fix = (0.48 - ahead) / T; b.slip = (side - off) / T;
    }
    const s = Math.min(1, b.tt / (b.tT || 1)), v = p.vx * b.ux + p.vz * b.uz;
    b.tv += (v - b.tv) * (v > b.tv ? 0.35 : 0.04);
    const along = b.tt > b.tT ? b.tv * 0.7 : b.tv + b.fix + ((b.lead * 4) / (b.tT || 1)) * (1 - 2 * s), slip = b.tt > b.tT ? 0 : b.slip;
    b.vx = b.ux * along + b.uz * slip; b.vz = b.uz * along - b.ux * slip;
  }
  b.vy -= 9.81 * dt;
  b.x += b.vx * dt; b.z += b.vz * dt; b.y += b.vy * dt;
  if (b.y < BALL_R) { b.y = BALL_R; b.vy = 0; }
  b.sx = b.vz / BALL_R; b.sz = -b.vx / BALL_R; b.sy = 0;
  hitWalls(b, m.pitch);
  if (dist(b, p) > DRIBBLE.lost) { b.owner = -1; b.freeT = 0; b.block = -1; m.predT = 0; }
}

// The ball has run ahead of the player on it: anyone from the other side who gets there first has it.
function stealLoose(m, p) {
  const b = m.ball, gap = dist(b, p);
  if (p.guard > 0 || p.act?.type === 'overhead' || p.act?.type === 'mega') return;
  for (const q of m.players) {
    if (q.team === p.team || q.act?.lock || q.stun > 0) continue;
    const g = dist(q, b), hand = m.steered[q.i] ? 0.72 : 0.55;
    if (q.gk) {
      const P = m.pitch, d = dirOf(m, q.team);
      if (gap > 0.95 && g < 0.9 && g < gap + 0.2 && b.x * d < -P.length / 2 + P.boxDepth && Math.abs(b.z) < P.boxHalf) {
        takeBall(m, q); b.held = true; q.holdT = 0; m.events.push({ type: 'save', p: q.i, held: true, shot: false, power: 5 });
        return;
      }
    } else if ((gap > 1 && g < hand && g < gap) || (m.steered[q.i] && !q.act && g < 0.62 && rnd(m) < 1.5 * DT)) {
      takeBall(m, q); m.stats[q.team].tackles++; q.guard = 0.25;
      return;
    }
  }
}

// Arcade: players stay inside the walls, corners included.
function keepIn(p, P) {
  const X = P.length / 2 - 0.4, Z = P.width / 2 - 0.4, C = P.corner - 0.4;
  p.x = clamp(p.x, -X, X); p.z = clamp(p.z, -Z, Z);
  const cx = Math.abs(p.x) - (X - C), cz = Math.abs(p.z) - (Z - C);
  if (cx > 0 && cz > 0) { const d = hyp(cx, cz); if (d > C) { p.x = Math.sign(p.x) * (X - C + (cx / d) * C); p.z = Math.sign(p.z) * (Z - C + (cz / d) * C); } }
}

function takeRestart(m) {
  // Someone from the right team goes to fetch it. If they are far away, cut to them in place.
  const r = m.restart, d = dirOf(m, r.team), P = m.pitch;
  const b = m.ball;
  sendOff(m); makeSubs(m);
  const shooter = () => m.players.filter((p) => p.team === r.team && !p.gk && !p.off).sort((x, y) => y.r.sho + (y.star ? 30 : 0) - x.r.sho - (x.star ? 30 : 0))[0];
  let place = placeFreeKick(m, r, (p) => p.gk ? null : shapeSpot(m, p, p.team === r.team));
  if (r.type === 'penalty' || r.shot) r.taker = shooter().i;
  else if (r.type === 'goalkick') r.taker = m.players.find((p) => p.team === r.team && p.gk).i;
  else {
    let best = null;
    for (const p of m.players) if (p.team === r.team && !p.gk && !p.off && (!best || dist(p, r) < dist(best, r))) best = p;
    r.taker = best.i;
  }
  const t = m.players[r.taker];
  const stand = () => {
    const inX = r.type === 'goalkick' ? -d : 0, inZ = r.type === 'goalkick' ? 0 : Math.sign(r.z);
    t.x = r.x + inX * 0.5; t.z = r.z + inZ * 0.45; t.vx = t.vz = 0;
    if (r.type === 'corner') t.x += Math.sign(r.x) * 0.3;
    t.face = Math.atan2(r.x + (r.type === 'corner' ? -Math.sign(r.x) * 4 : 0) - t.x - (inX ? 0 : 0), (inZ ? -inZ * 4 : 0) + 0.001);
    if (r.type === 'goalkick') t.face = Math.atan2(d, 0);
    if (r.type === 'freekick' || r.type === 'penalty') {
      const gx = (d * P.length) / 2 - r.x, a = r.shot || r.type === 'penalty' ? Math.atan2(gx, -r.z) : Math.atan2(d, 0);
      const back = aimed(r) ? SETKICK.back : 0.55;
      const from = aimed(r) ? a - (t.left ? 1 : -1) * SETKICK.off : a; // to the side of the standing foot, so that the ball can be seen
      t.x = r.x - Math.sin(from) * back; t.z = r.z - Math.cos(from) * back; t.face = from;
    }
  };
  Object.assign(b, newBall(), { x: r.x, z: r.z });
  if (r.type === 'corner' || r.type === 'goalkick' || r.type === 'penalty' || r.shot || dist(t, r) > 6) {
    snapPlayers(m, (p) => {
      if (p.gk) return { x: (-dirOf(m, p.team) * P.length) / 2 + dirOf(m, p.team) * 0.7, z: 0 };
      if (r.type === 'penalty') return penaltySpot(m, r, p);
      if (r.shot) return place(p);
      const s = shapeSpot(m, p, p.team === r.team);
      if (r.type === 'corner' && p.pos !== 'DF') {
        // Fill the box: attackers spread across it, defenders goal side of them.
        const k = p.i * 2.4, side = Math.sign(r.x), near = p.team === r.team;
        return { x: side * (P.length / 2 - (near ? 3.4 : 2.2) - (Math.sin(k) * 0.5 + 0.5) * P.boxDepth * 0.5), z: Math.cos(k * 1.7) * P.goalW * 0.75 + (near ? 0.5 : 0) };
      }
      return s;
    });
  }
  // If anyone is still far from where they are allowed to be, cut to them there.
  if (keepLegal(m, r) > 3) m.cut++;
  stand();
  setPiece(m, r);
}

function autoRestart(m, lv) {
  const r = m.restart, t = m.players[r.taker];
  if (t.act || r.go || r.ran) return;
  if (aimed(r)) {
    // The shootout's kickers think it up, for a goal of this size.
    const P = m.pitch, w = { seed: m.seed, difficulty: m.difficulty, kind: r.shot ? 'free' : 'pens', spot: { z: r.z } }, k = kickerIdea(w); m.seed = w.seed;
    const aim = { ...aimAt(m, { z: (k.z * P.goalW) / 7.32, y: (k.y * P.goalH) / 2.44 }), bend: k.curl, spin: k.spin ?? 'straight' };
    return orderKick(m, t, { type: 'shot', power: k.power, aim, err: LEVELS[m.difficulty].stray * 1.4, mess: !!k.mess });
  }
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
    if (m.time >= m.half && (calm || m.time > m.half + 8) && !flying(m)) {
      m.phase = m.period === 1 ? 'half' : 'full'; m.phaseT = 0;
      m.events.push({ type: m.phase, score: [...m.score] });
    }
  } else if (m.phase === 'half' && m.phaseT > 4.5) {
    m.period = 2; m.time = 0; m.ends = -m.ends; if (m.wild) m.octo = [1, 1];
    kickOff(m, other(m.firstKick));
  } else if (m.phase === 'goal' && m.phaseT > (m.arcade ? 3.6 : 4.6)) kickOff(m, m.kickTeam);
  else if (m.phase === 'out' && m.phaseT > m.wait) takeRestart(m);

  const live = m.phase === 'play' || m.phase === 'set';
  m.controllers.forEach((c, i) => readController(m, c, inputs[i] ?? c.prev));
  tickDuel(m);

  if (m.phase === 'set') {
    const r = m.restart, t = m.players[r.taker], human = m.steered[t.i];
    if (m.phaseT > (human ? (aimed(r) ? SETKICK.time : 8) : aimed(r) ? 1.9 : 1.1)) autoRestart(m, levelOf(m, r.team));
  }

  // Decide.
  // Everyone stands still for a kick-off, a penalty or a shot at goal from a free kick.
  const wait = m.phase === 'set' && (m.restart.type === 'penalty' || m.restart.type === 'kickoff' || m.restart.shot), watch = watching(m), still = wait || watch;
  if ((m.phase === 'play' || m.phase === 'set') && !still) {
    runBrains(m, (p, o) => { if (m.phase === 'play') orderKick(m, p, o); }, (p, s) => { if (m.phase === 'play') startTackle(m, p, s); });
    const k = m.players[b.owner];
    // A keeper lets it go in good time, also one who is steered and holding it.
    if (m.phase === 'play' && k?.gk && (b.held || !m.steered[k.i])) k.holdT = (k.holdT ?? 0) + DT;
    if (m.phase === 'play' && k?.gk && !k.act && k.holdT > (m.steered[k.i] ? 6 : 1.3)) {
      const q = pickReceiver(m, k, null, false);
      orderKick(m, k, q && laneClear(m, k.team, k, q) > 0.8 ? { type: 'pass', to: q.i, err: 0.8 } : { type: 'clear' });
    }
  }

  if (m.wild) octopus(m, (p) => incoming(m, p));

  // Move.
  for (const p of m.players) {
    if (p.off) continue;
    p.stun = Math.max(0, p.stun - DT); p.safe = Math.max(0, (p.safe ?? 0) - DT);
    if (m.phase === 'play' && !m.arcade) p.fit = Math.max(0, p.fit - (DT / (m.half * 2)) * (hyp(p.vx, p.vz) > 6 ? 1.1 : 0.28) * (1.35 - p.r.phy / 200));
    p.guard = Math.max(0, p.guard - DT); p.skillCd = Math.max(0, p.skillCd - DT); p.tackleCd = Math.max(0, p.tackleCd - DT);
    if (m.duel?.k === p.i) { keepGoal(m, p); continue; }
    const ci = m.steered[p.i], inp = ci ? inputs[ci - 1] ?? m.controllers[ci - 1].prev : null;
    if (m.phase === 'set' && m.restart.taker === p.i) {
      const r = m.restart;
      if (r.go) {
        // The run-up. The kick itself starts when the ball is in reach.
        const g = dist(p, b);
        movePlayer(p, (b.x - p.x) / g, (b.z - p.z) / g, false); turnTo(p, Math.atan2(b.x - p.x, b.z - p.z));
        if (g < 0.95) { const o = r.go; r.go = null; r.ran = true; orderKick(m, p, o); }
      } else if (r.ran) { p.vx *= 0.9; p.vz *= 0.9; }
      else p.vx = p.vz = 0;
      if (inp && !aimed(r) && hyp(inp.x, inp.z) > 0.3) turnTo(p, Math.atan2(inp.x, inp.z), 6);
    } else if (wait || (watch && !p.act?.lock)) movePlayer(p, 0, 0, false);
    else if (p.act?.lock || p.feeder) { /* committed to a tackle, dive or fall. Practice moves whoever sets the ball up */ }
    else if (m.phase === 'goal') {
      const hero = m.scorers[m.scorers.length - 1], s = m.players[hero.by];
      if (p === s && !hero.own) { const d = dirOf(m, p.team); p.tx = d * (P.length / 2 - 4); p.tz = P.width / 2 + 4; const v = m.phaseT < 1.35 ? steer(p) : { x: 0, z: 0 }; movePlayer(p, v.x, v.z, true, 0.85); }
      else if (p.team === hero.team && !p.gk && !hero.own) { p.tx = s.x; p.tz = s.z; const v = dist(p, s) > 2.4 + ((p.i * 7) % 5) * 0.35 ? steer(p) : { x: 0, z: 0 }; movePlayer(p, v.x, v.z, true, 0.9); }
      else movePlayer(p, 0, 0, false);
      if (hyp(p.vx, p.vz) > 0.6) turnTo(p, Math.atan2(p.vx, p.vz));
    } else if (m.phase === 'out') {
      // Walk away from the ball, or out of the box, while it is being fetched.
      const s = legalSpot(m, m.restart, p), g = dist(p, s);
      if (g > 0.2) { movePlayer(p, (s.x - p.x) / g, (s.z - p.z) / g, false); turnTo(p, Math.atan2(p.vx, p.vz)); } else movePlayer(p, 0, 0, false);
    } else if (!live) movePlayer(p, 0, 0, false);
    else if (p.gk && !(ci && b.owner === p.i)) runKeeper(m, p, false);
    else {
      const lv = levelOf(m, p.team), has = b.owner === p.i;
      let v, sprint, mult = has ? 0.94 : 1;
      if (inp) {
        v = { x: inp.x, z: inp.z }; sprint = inp.sprint;
        const L = hyp(v.x, v.z), c = m.controllers[ci - 1];
        if (c.charge > HOLD.tap && has) mult *= 0.9;
        // Whoever a pass is meant for goes to meet it. The thumb still points where the pass was aimed, so it only counts
        // once it is moved somewhere else, and then just nudges the run.
        if (b.owner < 0 && b.lastTeam === p.team && b.target === p.i) {
          if (b.freeT < 0.1) c.meant = L > 0.2 ? { x: v.x / L, z: v.z / L } : null;
          const moved = L > 0.2 && !b.sure && b.freeT > 0.2 && !(c.meant && (v.x * c.meant.x + v.z * c.meant.z) / L > 0.5), s = meetPass(m, p), w = moved ? HELP.meet : 1;
          v = { x: lerp(v.x, s.x, w), z: lerp(v.z, s.z, w) }; sprint = sprint || s.fast;
        }
      } else { v = steer(p); sprint = p.sprint; mult *= lv.speed; }
      if (p.gk) { mult *= 0.5; sprint = false; }
      p.wx = v.x; p.wz = v.z; if (inp) p.sprint = sprint;
      if (has && !p.gk && !p.act && dist(p, b) > DRIBBLE.reach) {
        // The ball is out in front after a long touch: go and get it before doing anything else.
        const g = dist(p, b); v = { x: lerp(v.x, (b.x - p.x) / g, 0.85), z: lerp(v.z, (b.z - p.z) / g, 0.85) }; mult *= 1.04;
      }
      if (p.act?.type !== 'skill') movePlayer(p, v.x, v.z, sprint, mult, inp || has || p.gk || m.arcade ? 1 : lerp(1, CALM.ease, clamp((dist(p, b) - 3) / 6, 0, 1)));
      const sp = hyp(p.vx, p.vz);
      if (p.act?.type === 'smash') { /* shoulder first */ }
      else if (p.act?.type === 'skill' && p.act.kind === 'roulette') p.face += p.act.side * (2 * Math.PI) / p.act.dur * DT;
      else if (has && hyp(v.x, v.z) > 0.25) turnTo(p, Math.atan2(v.x, v.z), 12 - sp * 0.5);
      else if (sp > (inp || m.arcade ? 1.2 : 1.3)) turnTo(p, Math.atan2(p.vx, p.vz)); // at a slow walk they keep their chest to the ball, stepping sideways or back
      else turnTo(p, Math.atan2(b.x - p.x, b.z - p.z), inp || m.arcade ? 6 : 4);
    }
    runAction(m, p);
    integrate(p);
    const X = P.length / 2 + 2.5, Z = P.width / 2 + 2;
    if (m.arcade) keepIn(p, P); else { p.x = clamp(p.x, -X, X); p.z = clamp(p.z, -Z, Z); }
  }
  separate(m.players);
  if (m.phase === 'set') keepLegal(m, m.restart); else clearKeeper(m);

  // The ball.
  const prev = { x: b.x, y: b.y, z: b.z };
  b.blockT = Math.max(0, b.blockT - DT);
  const owner = m.players[b.owner];
  if (m.phase === 'set') {
    if (b.held) carryBall(m, owner, DT);
  } else if (owner) {
    if (b.held && owner.gk && m.phase === 'play') {
      // A keeper cannot carry it out of the box in their hands.
      const d = dirOf(m, owner.team);
      owner.x = d * Math.min(owner.x * d, P.boxDepth - P.length / 2 - 0.5); owner.z = clamp(owner.z, 0.5 - P.boxHalf, P.boxHalf - 0.5);
    }
    carryBall(m, owner, DT);
    if (m.phase === 'play' && !b.held && b.owner >= 0) stealLoose(m, owner);
  } else {
    const flew = !!b.fly, hit = flyBall(b, DT);
    b.freeT += DT;
    if (hit > 2) m.events.push({ type: 'bounce', power: hit });
    hitFrame(m, prev);
    const wall = hitWalls(b, P);
    if (wall > 2) { m.events.push({ type: 'wall', power: wall, x: b.x, y: b.y, z: b.z }); m.predT = 0; }
    if (m.phase === 'play') {
      if (b.shot) { b.shot.t += DT; m.lastShot = { by: b.shot.by, team: b.shot.team, tick: m.tick, over: b.over, dist: b.shot.dist }; if (b.shot.t > 3 && !b.fly) b.shot = null; }
      const want = (p) => { const c = m.controllers[(m.steered[p.i] ?? 0) - 1]; return c?.buffer ?? holding(m, c); };
      if (m.wild && (flew || startMega(m, prev, want))) plough(m, prev);
      else {
        const stopped = m.players.some((p) => p.gk && !(p.act?.lock && p.act.type !== 'dive' && m.duel?.k !== p.i) && (m.duel?.k === p.i ? duelStop : tryStop)(m, p, prev));
        if (!stopped) meetBall(m, prev, want);
      }
    }
  }
  if (m.once >= 0 && b.last !== m.once) { m.once = -1; m.predT = 0; }
  if (m.phase === 'play' && !b.held) { if (m.practice) practiceOut(m); else ballOut(m); }
  return m;
}
