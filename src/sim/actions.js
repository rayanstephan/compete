import { doCross } from './cross.js';
import { ARCADE, BICYCLE, CROSS, DT, HEADER, HELP, HOLD, REF } from './constants.js';
import { clamp, dist, hyp, rnd, segDist, wrap } from './util.js';
import { flyBall, solveKick } from './ball.js';
import { dirOf, doClear, doPass, doShot, planAimed, release } from './kicks.js';
import { levelOf } from './ai.js';
import { aimed, callOffside, foul, isOffside } from './rules.js';
import { runMega } from './powers.js';

const NO_SPIN = { sx: 0, sy: 0, sz: 0 };

// ---- Starting an action -------------------------------------------------------------------

// Queue a kick. The ball leaves the foot a moment later, at `hit`, so the swing can be seen.
export function orderKick(m, p, o) {
  if (o.type === 'skill') return startSkill(m, p, o);
  if (p.act && p.act.type !== 'skill') return;
  if (m.phase === 'set' && aimed(m.restart) && !m.restart.ran) { m.restart.from ??= { x: p.x, z: p.z, face: p.face }; m.restart.go ??= o.aim ? { ...o, plan: planAimed(m, p, o) } : o; return; } // run up first
  const hands = m.ball.held;
  const hit = o.first ? 0.04 : { shot: 0.13, pass: 0.07, clear: 0.12 }[o.type];
  const thrown = hands && m.phase === 'set'; // a throw-in: back behind the head first
  p.act = { type: hands ? 'throw' : o.type, in: thrown, t: 0, dur: thrown ? 0.62 : hit + (o.type === 'shot' ? 0.42 : 0.26), hit: thrown ? 0.3 : hands ? 0.18 : hit, order: o, power: o.power ?? 0.4, late: 0 };
}

// power 0..1: how long the button was held. A longer hold lunges faster and further, and is easier to get wrong.
export function startTackle(m, p, slide, power = 0) {
  if (p.act || p.tackleCd > 0) return;
  if (m.arcade && slide) return startSmash(m, p, power);
  const b = m.ball, dx = b.x + b.vx * 0.12 - p.x, dz = b.z + b.vz * 0.12 - p.z, L = hyp(dx, dz) || 1;
  // Lunge at the ball if it is near, otherwise go the way we are facing.
  const near = L < (slide ? 5 : 3) + power * 1.5;
  const ux = near ? dx / L : Math.sin(p.face), uz = near ? dz / L : Math.cos(p.face);
  const v = slide ? Math.max(8.2, hyp(p.vx, p.vz) + 1) * (1 + power * HOLD.lunge) : Math.max(5.4, hyp(p.vx, p.vz) * 0.9) * (1 + power * HOLD.lunge);
  p.vx = ux * v; p.vz = uz * v; p.face = Math.atan2(ux, uz);
  p.act = { type: slide ? 'slide' : 'tackle', t: 0, dur: slide ? 1.0 : 0.42, lock: true, tried: false, power };
  p.tackleCd = slide ? 1.5 : 0.75;
}

// Arcade: a shoulder charge that sends anyone in the way flying.
function startSmash(m, p, power) {
  let best = null, bd = 5 + power * 2; const v = ARCADE.smashSpeed * (1 + power * HOLD.lunge);
  for (const q of m.players) {
    if (q.team === p.team || q.gk || q.act?.type === 'flung' || q.safe > 0) continue;
    const g = dist(p, q) - (m.ball.owner === q.i ? 1.5 : 0) + (Math.cos(wrap(Math.atan2(q.x - p.x, q.z - p.z) - p.face)) < 0 ? 1.5 : 0);
    if (g < bd) { bd = g; best = q; }
  }
  const a = best ? Math.atan2(best.x + best.vx * 0.14 - p.x, best.z + best.vz * 0.14 - p.z) : p.face;
  p.vx = Math.sin(a) * v; p.vz = Math.cos(a) * v; p.face = a;
  p.act = { type: 'smash', t: 0, dur: 0.48, lock: true, tried: false };
  p.tackleCd = 1.3; p.stamina = Math.max(0, p.stamina - (p.hot ? 0 : 0.18));
}

// Skill moves. The stick picks one: forward step-over, sideways cut (elastico at a sprint), back roulette.
// from, pace: how they were running when it was asked for, as they have already begun to turn and slow down when the button is let go.
// 'rainbow' flicks the ball over the defender, 'fake' is a dummy shot.
export function startSkill(m, p, { x, z, kind = null, power = 0, from = p.face, pace = 0 }) {
  const chain = kind === 'rainbow' && p.act?.type === 'skill' && p.act.kind !== 'rainbow' && p.act.t < 0.34;
  if ((p.act && !chain) || (p.skillCd > 0 && !chain) || m.ball.owner !== p.i || m.ball.held || m.phase !== 'play') return;
  const L = hyp(x, z), sp = hyp(p.vx, p.vz);
  let a = L > 0.3 ? Math.atan2(x, z) : p.face;
  const rel = wrap(a - from), agile = 0.85 + p.r.dri / 500, fast = m.arcade ? 1.35 : 1;
  kind ??= Math.abs(rel) < 0.7 ? 'stepover' : Math.abs(rel) < 2.1 ? (Math.max(sp, pace) > 6 * fast ? 'elastico' : 'cut') : 'roulette';
  if (kind === 'fake') a = L > 0.3 && Math.abs(rel) > 0.4 ? a : p.face + (rnd(m) < 0.5 ? 1 : -1) * 1.1;
  if (kind === 'elastico') a = from + Math.sign(rel) * 0.95;
  const v = { stepover: Math.max(sp + 1.6, 6.6 * fast), cut: Math.max(sp * 0.9, 5.8 * fast), elastico: Math.max(sp, 6.8), roulette: 4.8 * fast, fake: 5.4 * fast, rainbow: Math.max(sp, 5.5) }[kind];
  p.act = { type: 'skill', kind, t: 0, dur: { roulette: 0.5, rainbow: 0.5 }[kind] ?? 0.36, a, v: v * agile * (1 + power * HOLD.skill), from: p.face, side: Math.sign(wrap(a - from)) || (rnd(m) < 0.5 ? 1 : -1) };
  p.guard = { roulette: 0.65, fake: 0.45, rainbow: 0.3 }[kind] ?? 0.5;
  p.skillCd = 1.1;
  if (!p.arcade) p.stamina = Math.max(0, p.stamina - 0.05);
  m.events.push({ type: 'skill', p: p.i, kind });
  // Defenders close in front may buy it and be left standing.
  for (const q of m.players) {
    if (q.team === p.team || q.gk || m.steered[q.i] || q.stun > 0 || q.act?.lock) continue;
    const g = dist(q, p);
    if (g > 2.9 || Math.cos(wrap(Math.atan2(q.x - p.x, q.z - p.z) - p.face)) < -0.2) continue;
    if (rnd(m) < levelOf(m, q.team).bite * (0.6 + p.r.dri / 230) * (kind === 'fake' || kind === 'elastico' ? 1.15 : 1)) { q.stun = 0.35 + rnd(m) * 0.3; q.tackleCd = Math.max(q.tackleCd, 0.75); }
  }
  if (kind === 'rainbow') {
    const dx = Math.sin(a), dz = Math.cos(a), T = 1.05, far = clamp(hyp(p.vx, p.vz) * T + 0.9, 5, 9.5);
    m.ball.y = Math.max(m.ball.y, 0.3);
    const P = m.pitch, tx = clamp(p.x + dx * far, -P.length / 2 + 1, P.length / 2 - 1), tz = clamp(p.z + dz * far, -P.width / 2 + 1, P.width / 2 - 1);
    release(m, p, solveKick(m.ball, { x: tx, y: 0.9, z: tz }, T, NO_SPIN), NO_SPIN, p.i);
    m.ball.blockT = 0.75; p.guard = 0.3;
  }
}

// ---- Carrying it on, every tick -------------------------------------------------------------

export function runAction(m, p) {
  const a = p.act;
  if (!a) return;
  a.t += DT;
  if (a.type === 'overhead' && a.at) return ride(m, p, a);
  if (a.type === 'mega') return runMega(m, p, a);
  if (a.order && a.t >= a.hit) {
    if (m.ball.owner === p.i && !m.ball.held && dist(m.ball, p) > 1.15 && a.late < 0.3) { a.t -= DT; a.late += DT; } // stretch for a ball that has run ahead
    else {
      const o = a.order;
      a.order = null;
      if (m.ball.owner === p.i) kick(m, p, o);
    }
  }
  if (a.type === 'tackle' || a.type === 'slide') {
    const f = a.type === 'slide' ? 0.975 : 0.95;
    p.vx *= a.t > (a.type === 'slide' ? 0.45 : 0.22) ? f - 0.06 : f;
    p.vz *= a.t > (a.type === 'slide' ? 0.45 : 0.22) ? f - 0.06 : f;
    contest(m, p, a);
  } else if (a.type === 'smash') {
    if (a.t > 0.28) { p.vx *= 0.9; p.vz *= 0.9; }
    smash(m, p, a);
  } else if (a.type === 'down' || a.type === 'overhead') { p.vx *= 0.9; p.vz *= 0.9; }
  else if (a.type === 'flung') { const k = a.t < 0.45 ? 0.975 : 0.88; p.vx *= k; p.vz *= k; }
  else if (a.type === 'dive') { p.vx *= 0.95; if (a.t > 0.42) p.vz *= 0.86; }
  else if (a.type === 'skill') {
    const w = 0.28;
    p.vx += (Math.sin(a.a) * a.v - p.vx) * w; p.vz += (Math.cos(a.a) * a.v - p.vz) * w;
  }
  if (a.t >= a.dur) p.act = null;
}

function kick(m, p, o) {
  const r = m.phase === 'set' ? m.restart : null, setPiece = r?.type ?? null;
  if (m.phase === 'set') { m.phase = 'play'; m.restart = null; }
  if (setPiece === 'throw') m.ball.z = Math.sign(m.ball.z) * Math.min(Math.abs(m.ball.z), m.pitch.width / 2 - 0.05); // in play as soon as it is taken
  m.freeKick = ['throw', 'corner', 'goalkick'].includes(setPiece); // no offside from these
  if (r) { m.once = p.i; m.indirect = setPiece === 'throw' || (setPiece === 'freekick' && !r.direct); }
  m.restartWall = r?.shot ? r.wall : 0; m.wallMen = r?.shot ? r.men : null;
  if (o.type === 'shot' && m.wallMen) for (const i of m.wallMen) m.players[i].stun = 0.5; // the wall holds until the ball is past
  if (o.type === 'shot') doShot(m, p, { ...o, setPiece });
  else if (o.type === 'clear') doClear(m, p, o.power);
  else if (o.cross) doCross(m, p, o);
  else doPass(m, p, { ...o, setPiece });
  m.freeKick = false;
  if (setPiece === 'penalty' && o.type === 'shot' && !m.duel) {
    // The keeper has to guess.
    const k = m.players.find((q) => q.gk && q.team !== p.team), lv = levelOf(m, k.team), way = Math.sign(m.ball.vz) || 1;
    const right = rnd(m) < 0.36 + lv.lead * 0.14, dir = right ? way : -way;
    // Going the right way is only half of it: the hands still have to get to the ball.
    const g = { ...m.ball }, most = 4.4 * lv.reach; let T = 0;
    while (T < 1.5 && Math.abs(g.x) < m.pitch.length / 2) { flyBall(g, DT); T += DT; }
    const speed = right ? clamp((Math.abs(g.z - k.z) - 0.85) / T, 0.5, most) : most, high = right ? clamp(g.y / m.pitch.goalH + (rnd(m) - 0.5) * 0.9, 0, 0.85) : rnd(m) * 0.8;
    k.act = { type: 'dive', t: 0, dur: 0.95, lock: true, dir, high, speed, reach: 2 };
    k.vx = 0; k.vz = dir * speed;
  }
}

function contest(m, p, a) {
  const b = m.ball, slide = a.type === 'slide';
  if (a.tried || b.held || m.once === p.i || m.phase !== 'play' || a.t < 0.05 || a.t > (slide ? 0.55 : 0.3)) return;
  const foot = { x: p.x + Math.sin(p.face) * (slide ? 0.8 : 0.45), z: p.z + Math.cos(p.face) * (slide ? 0.8 : 0.45) };
  const c = m.players[b.owner];
  // Reaching the legs before the ball counts as an attempt too, and a clumsy one.
  const ball = segDist(b, p, foot).d <= (slide ? 0.62 : 0.6) && b.y <= 0.9;
  const legs = !ball && c && c.team !== p.team && segDist(c, p, foot).d < 0.38;
  if (!ball && !legs) return;
  a.tried = true;
  if (c && c.team === p.team) return;
  if (c) {
    const lv = levelOf(m, p.team), human = m.steered[p.i];
    const behind = Math.cos(wrap(Math.atan2(p.x - c.x, p.z - c.z) - c.face)) < -0.5;
    let chance = 0.68 + (p.r.def - c.r.dri) / 170 + (human ? 0.16 : lv.win) - (behind ? 0.2 : 0) + (slide ? 0.1 : 0) - (legs ? 0.35 : 0);
    if (c.guard > 0) chance *= 0.25;
    if (c.act?.type === 'overhead') chance = 0;
    if (rnd(m) > clamp(chance, 0.05, 0.95)) {
      p.tackleCd = 1.1;
      const P = m.pitch, box = p.x * dirOf(m, p.team) < P.boxDepth - P.length / 2 && Math.abs(p.z) < P.boxHalf;
      const risk = m.arcade ? 0 : (1 + (a.power ?? 0) * HOLD.foul) * (slide ? REF.slide : REF.stand) * (box ? REF.box : 1) * (m.format > 7 ? REF.eleven : 1) * (behind ? REF.behind : 1) * (human ? 0.85 : lv.foul);
      if (rnd(m) < risk) foul(m, p, c, { slide, behind });
      return;
    }
    c.act = { type: 'down', t: 0, dur: slide ? 0.95 : 0.5, lock: true, fall: slide };
    c.vx = c.vx * 0.5 + p.vx * 0.2; c.vz = c.vz * 0.5 + p.vz * 0.2;
    m.stats[p.team].tackles++;
    m.events.push({ type: 'tackle', p: p.i, on: c.i, slide });
  }
  const v = slide ? 6 : 3.4;
  const j = (rnd(m) - 0.5) * 0.9;
  release(m, p, { vx: Math.sin(p.face + j) * v, vy: 0.6, vz: Math.cos(p.face + j) * v }, NO_SPIN);
  b.blockT = slide ? 0.3 : 0.12;
}

function smash(m, p, a) {
  if (a.t > 0.36 || m.phase !== 'play') return;
  const b = m.ball;
  for (const q of m.players) {
    if (q.team === p.team || q.gk || q.safe > 0 || q.act?.type === 'flung' || dist(p, q) > ARCADE.smashReach) continue;
    const had = b.owner === q.i, dx = Math.sin(p.face), dz = Math.cos(p.face);
    if (had) {
      // The ball squirts out in front of the tackler.
      const j = (rnd(m) - 0.5) * 0.8;
      release(m, p, { vx: Math.sin(p.face + j) * 7, vy: 2, vz: Math.cos(p.face + j) * 7 }, NO_SPIN);
      b.blockT = 0.2; m.stats[p.team].tackles++;
    }
    q.act = { type: 'flung', t: 0, dur: ARCADE.floor + 0.35, lock: true, a: p.face, spin: rnd(m) < 0.5 ? 1 : -1 };
    q.vx = dx * ARCADE.throwBack; q.vz = dz * ARCADE.throwBack; q.face = wrap(p.face + Math.PI); q.guard = 0; q.stun = 0;
    q.safe = ARCADE.floor + 0.35 + ARCADE.safe;
    p.vx *= 0.55; p.vz *= 0.55; a.t = Math.max(a.t, 0.3);
    m.events.push({ type: 'smash', p: p.i, on: q.i, ball: had });
    return;
  }
  // Nobody there, but the ball is: take it along.
  if (!a.tried && b.owner < 0 && m.once !== p.i && dist(p, b) < 0.8 && b.y < 1) { a.tried = true; takeBall(m, p); }
}

// ---- Meeting a loose ball ---------------------------------------------------------------------

export function meetBall(m, prev, buffered) {
  const b = m.ball;
  bicycle(m, buffered); jump(m);
  let who = null, bd = 9;
  for (const p of m.players) {
    if (m.once === p.i || p.off || p.feeder || (p.act?.type === 'header' && p.act.t < p.act.hit - DT) || p.act?.lock || (p.act && p.act.type !== 'skill' && p.act.type !== 'header' && p.act.t < 0.2)) continue;
    const s = segDist(p, prev, b);
    if (m.arcade && !p.gk && !(b.shot && b.shot.team !== p.team) && canFly(m, p, s.d, buffered)) return overhead(m, p, buffered(p));
    if (b.block === p.i && b.blockT > 0) continue;
    if (p.gk && !(b.lastTeam === p.team && !b.shot) ) continue; // keepers use their hands, see keeper.js
    const reach = b.shot ? 0.42 : b.target === p.i ? 0.95 : b.cross && p.team !== b.lastTeam && b.y > 1 ? CROSS.guard[m.difficulty] : 0.74;
    if (s.d < reach && s.d < bd) { bd = s.d; who = p; }
  }
  if (!who || b.y > 2.5) return;
  const p = who, d = dirOf(m, p.team), P = m.pitch, lv = levelOf(m, p.team);
  const rvx = b.vx - p.vx, rvz = b.vz - p.vz, rel = hyp(rvx, rvz);
  const human = m.steered[p.i], want = buffered(p);

  if (b.shot && b.shot.team !== p.team) {
    if (b.y > 1.9) return; // a block does not put an offside player onside
    if (b.hot === 2) { p.act = { type: 'flung', t: 0, dur: 1.2, lock: true, a: Math.atan2(b.vx, b.vz), spin: 1 }; p.vx = b.vx * 0.2; p.vz = b.vz * 0.2; p.safe = 3; }
    b.kn = 0; b.vx *= -0.15 - rnd(m) * 0.25; b.vz = b.vz * 0.3 + (rnd(m) - 0.5) * 7; b.vy = 1 + rnd(m) * 3;
    b.shot = null; b.last = p.i; b.lastTeam = p.team; b.block = p.i; b.blockT = 0.2; b.target = -1; b.hot = 0; m.predT = 0;
    m.events.push({ type: 'block', p: p.i });
    return;
  }
  if (isOffside(m, p)) return callOffside(m, p);
  m.flag = null;
  if (b.y > 1.25) {
    // In the air: head it.
    const L = hyp((d * P.length) / 2 - p.x, p.z);
    const setAct = () => { if (p.act?.type !== 'header') p.act = { type: 'header', t: 0, dur: 0.5 }; p.face = Math.atan2(b.vx, b.vz); };
    if ((want?.type === 'shot' || !human) && L < P.boxDepth + 2 && (b.lastTeam === p.team || rnd(m) < 0.5)) {
      p.face = Math.atan2(d, 0);
      doShot(m, p, { power: want?.power ?? 0.35 + rnd(m) * 0.35, aimZ: want?.aimZ ?? (rnd(m) - 0.5) * 2, header: true, err: human ? 1 : lv.err });
      setAct(); m.useBuffer(p);
    } else if (!human && (p.x * d < -P.length * 0.22)) {
      release(m, p, { vx: d * (7 + rnd(m) * 4), vy: 4, vz: (rnd(m) - 0.5) * 8 }, NO_SPIN);
      setAct(); m.events.push({ type: 'clear', p: p.i, header: true });
    } else {
      // Cushion it down in front.
      release(m, p, { vx: p.vx + Math.sin(p.face) * 1.6, vy: -0.5, vz: p.vz + Math.cos(p.face) * 1.6 }, NO_SPIN);
      b.target = p.i; b.blockT = 0.12; setAct();
    }
    return;
  }
  // First touch. A hard pass, a sprint or poor technique all make the ball run further away.
  const pace = hyp(p.vx, p.vz), help = human ? HELP[m.difficulty].touch : m.human[p.team] ? 0.8 : 0.6 + lv.err * 0.3;
  const err = (0.15 + 0.06 * Math.max(0, rel - 7) + 0.05 * pace) * (1.65 - p.r.dri / 100) * (0.5 + rnd(m) * 0.8) * help * (m.arcade ? 0.4 : 1) * (b.target === p.i ? 1 : 1.25);
  const vx = b.vx, vz = b.vz;
  takeBall(m, p);
  if (want) { b.vx = p.vx + rvx * 0.15; b.vz = p.vz + rvz * 0.15; m.useBuffer(p); p.act = null; orderKick(m, p, { ...want, first: true }); return; }
  // It goes the way the player wants to run, plus some of the way it was already going.
  const L = hyp(vx, vz) || 1, own = hyp(p.wx, p.wz) > 0.3, turn = (rnd(m) - 0.5) * err * 0.9;
  let ux = (own ? p.wx : Math.sin(p.face)) + (vx / L) * err * 0.35, uz = (own ? p.wz : Math.cos(p.face)) + (vz / L) * err * 0.35;
  const U = hyp(ux, uz) || 1, cs = Math.cos(turn), sn = Math.sin(turn);
  [ux, uz] = [(ux * cs - uz * sn) / U, (ux * sn + uz * cs) / U];
  const T = 0.34 + err * 0.16;
  Object.assign(b, { tT: T, tt: 0, ux, uz, tv: p.vx * ux + p.vz * uz, lead: clamp(err, 0.1, 1.9) });
  b.fix = (0.48 - (b.x - p.x) * ux - (b.z - p.z) * uz) / T; b.slip = -((b.x - p.x) * uz - (b.z - p.z) * ux) / T; b.vy = Math.min(0, b.vy * 0.2);
  if (err > 1.25) m.events.push({ type: 'miscontrol', p: p.i });
}

// ---- In the air -----------------------------------------------------------------------------------

// A high ball will be in reach in a moment: leave the ground now, so that the head meets it at the top of the jump.
function jump(m) {
  const b = m.ball; if (b.shot || b.y < 1.2 || hyp(b.vx, b.vz) < 3) return;
  let q = null;
  for (const p of m.players) {
    if (p.gk || p.off || p.feeder || p.act || p.stun > 0 || m.once === p.i || (b.block === p.i && b.blockT > HEADER.jump) || dist(p, b) > 9) continue;
    if (!q) { q = { ...b }; for (let t = 0; t < HEADER.jump - DT / 2; t += DT) flyBall(q, DT); if (q.y < HEADER.low) return; }
    const gx = q.x - p.x - p.vx * HEADER.jump, gz = q.z - p.z - p.vz * HEADER.jump, gap = hyp(gx, gz), away = gx * (q.vx - p.vx) + gz * (q.vz - p.vz) > 0;
    // Wait for the moment that brings it right on to the head, or as near as it will come.
    if (q.y < p.height / 100 + HEADER.rise && gap < (b.target === p.i ? 0.9 : 0.7) && (gap < 0.25 || away)) p.act = { type: 'header', t: 0, dur: HEADER.jump + 0.4, hit: HEADER.jump };
  }
}

// ---- Bicycle kicks --------------------------------------------------------------------------------

// With your back to goal, a high ball dropping on you from a teammate and a shot asked for: jump early enough to meet it in the
// air. The ball flies on by itself, so someone else can still get there first.
function bicycle(m, buffered) {
  const b = m.ball; let q = null; if (m.arcade || b.y < 1.2 || b.freeT < 0.15 || b.held) return;
  for (const p of m.players) {
    if (p.gk || p.off || p.feeder || p.act || p.stun > 0 || m.once === p.i || p.team !== b.lastTeam || dist(p, b) > 12) continue;
    const human = m.steered[p.i], want = human && buffered(p); if (human ? want?.type !== 'shot' || m.wild : b.target !== p.i) continue; // in Ridiculous Mode a person jumps higher than this
    const drill = m.practice?.feed, gx = dirOf(m, p.team) * m.pitch.length / 2 - p.x;
    if (drill ? drill !== 'bicycle' : hyp(gx, p.z) > m.pitch.boxDepth + BICYCLE.range || Math.cos(wrap(p.face - Math.atan2(gx, -p.z))) > BICYCLE.back) continue;
    if (!q) { q = { ...b }; for (let t = 0; t < BICYCLE.hang - DT / 2; t += DT) flyBall(q, DT); if (q.vy > 0 || q.y > BICYCLE.high || q.y < BICYCLE.low) return; }
    if (hyp(q.x - p.x - p.vx * 0.2, q.z - p.z - p.vz * 0.2) > BICYCLE.reach) continue;
    if (!human && (q.y - q.vy * DT <= BICYCLE.high || rnd(m) > BICYCLE.dare)) continue; // the computer makes up its mind once
    const lv = levelOf(m, p.team), a = wrap(Math.atan2(gx, -p.z) + Math.PI);
    p.act = { type: 'overhead', t: 0, dur: BICYCLE.hang + 0.75, hit: BICYCLE.hang, lock: true, late: 9, at: { x: q.x + Math.sin(a) * 0.25, z: q.z + Math.cos(a) * 0.25 },
      order: { type: 'shot', over: true, power: Math.max(BICYCLE.power, want?.power ?? 0), aimZ: want ? want.aimZ ?? null : (rnd(m) < 0.5 ? -1 : 1) * 0.8, err: (want ? HELP[m.difficulty].shot : lv.err) * BICYCLE.err } };
    p.face = a; if (want) m.useBuffer(p);
    m.events.push({ type: 'overhead', p: p.i }); return;
  }
}

// In the air: drift under the ball, strike it if it is still there, then fall.
function ride(m, p, a) {
  const b = m.ball, left = a.hit - a.t;
  if (left > 0) { const v = hyp(a.at.x - p.x, a.at.z - p.z) / left, k = Math.min(1, 3.5 / (v || 1)) / left; p.vx = (a.at.x - p.x) * k; p.vz = (a.at.z - p.z) * k; }
  else {
    p.vx *= 0.9; p.vz *= 0.9;
    const o = a.order; a.order = null;
    if (o && m.phase === 'play' && b.owner < 0 && dist(p, b) < 0.9 && b.y > 1.1 && b.y < 2.8) { if (isOffside(m, p)) return callOffside(m, p); takeBall(m, p); kick(m, p, o); }
  }
  if (a.t >= a.dur) p.act = null;
}

// ---- Arcade: overhead kicks ---------------------------------------------------------------------

function canFly(m, p, gap, buffered) {
  const b = m.ball, d = dirOf(m, p.team), L = hyp((d * m.pitch.length) / 2 - p.x, p.z);
  if (b.lastTeam !== p.team || b.y < 0.75 || b.y > 3.4 || b.freeT < 0.3 || gap > (m.steered[p.i] ? 1.7 : 1)) return false;
  if (m.steered[p.i]) return buffered(p)?.type === 'shot' && L < m.pitch.length * 0.6;
  return L < 15 && b.target === p.i && rnd(m) < 0.3;
}

function overhead(m, p, want) {
  const d = dirOf(m, p.team), lv = levelOf(m, p.team);
  takeBall(m, p);
  p.act = { type: 'overhead', t: 0, dur: ARCADE.hang + 0.75, hit: ARCADE.hang, lock: true, late: 9,
    order: { type: 'shot', over: true, power: 0.8, aimZ: want?.aimZ ?? (want ? null : (rnd(m) < 0.5 ? -1 : 1) * 0.8), err: want ? HELP[m.difficulty].shot * 0.8 : lv.err * 0.9 } };
  // Back to goal, of course.
  p.face = wrap(Math.atan2((d * m.pitch.length) / 2 - p.x, -p.z) + Math.PI);
  p.safe = Math.max(p.safe, 1.2); p.guard = 1;
  if (want) m.useBuffer(p);
  m.events.push({ type: 'overhead', p: p.i });
}

export function takeBall(m, p) {
  const b = m.ball, was = m.players[b.last];
  if (was && was.team !== p.team) m.assist = -1;
  else if (was && was !== p) m.assist = was.i;
  if (!was || was.team !== p.team) m.flag = null;
  b.owner = p.i; b.last = p.i; b.lastTeam = p.team; b.target = -1; b.shot = null; b.held = false; b.hot = 0; b.tT = 0; b.wild = null;
  p.thinkT = 0.25 + rnd(m) * 0.35; p.dirX = Math.sin(p.face); p.dirZ = Math.cos(p.face); p.runT = 0;
  if (p.gk) p.holdT = 0;
  m.events.push({ type: 'control', p: p.i });
}
