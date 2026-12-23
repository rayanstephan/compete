import { DT } from './constants.js';
import { clamp, dist, hyp, rnd, segDist, wrap } from './util.js';
import { dirOf, doClear, doPass, doShot, release } from './kicks.js';
import { levelOf } from './ai.js';

// ---- Starting an action -------------------------------------------------------------------

// Queue a kick. The ball leaves the foot a moment later, at `hit`, so the swing can be seen.
export function orderKick(m, p, o) {
  if (o.type === 'skill') return startSkill(m, p, o.x, o.z);
  if (p.act && p.act.type !== 'skill') return;
  const hands = m.ball.held;
  const hit = o.first ? 0.04 : { shot: 0.13, pass: 0.07, clear: 0.12 }[o.type];
  p.act = { type: hands ? 'throw' : o.type, t: 0, dur: hit + (o.type === 'shot' ? 0.42 : 0.26), hit: hands ? 0.18 : hit, order: o, power: o.power ?? 0.4 };
}

export function startTackle(m, p, slide) {
  if (p.act || p.tackleCd > 0) return;
  const b = m.ball, dx = b.x + b.vx * 0.12 - p.x, dz = b.z + b.vz * 0.12 - p.z, L = hyp(dx, dz) || 1;
  // Lunge at the ball if it is near, otherwise go the way we are facing.
  const near = L < (slide ? 5 : 3);
  const ux = near ? dx / L : Math.sin(p.face), uz = near ? dz / L : Math.cos(p.face);
  const v = slide ? Math.max(8.2, hyp(p.vx, p.vz) + 1) : Math.max(5.4, hyp(p.vx, p.vz) * 0.9);
  p.vx = ux * v; p.vz = uz * v; p.face = Math.atan2(ux, uz);
  p.act = { type: slide ? 'slide' : 'tackle', t: 0, dur: slide ? 1.0 : 0.42, lock: true, tried: false };
  p.tackleCd = slide ? 1.5 : 0.75;
}

export function startSkill(m, p, x, z) {
  if (p.act || p.skillCd > 0 || m.ball.owner !== p.i || m.ball.held || m.phase !== 'play') return;
  const L = hyp(x, z);
  const a = L > 0.3 ? Math.atan2(x, z) : p.face;
  const rel = wrap(a - p.face), sp = hyp(p.vx, p.vz);
  const kind = Math.abs(rel) < 0.7 ? 'stepover' : Math.abs(rel) < 2.1 ? 'cut' : 'roulette';
  const v = kind === 'stepover' ? Math.max(sp + 1.6, 6.6) : kind === 'cut' ? Math.max(sp * 0.9, 5.8) : 4.8;
  const agile = 0.85 + p.r.dri / 500;
  p.act = { type: 'skill', kind, t: 0, dur: kind === 'roulette' ? 0.5 : 0.36, a, v: v * agile, from: p.face, side: Math.sign(rel) || (rnd(m) < 0.5 ? 1 : -1) };
  p.guard = kind === 'roulette' ? 0.65 : 0.5;
  p.skillCd = 1.15;
  p.stamina = Math.max(0, p.stamina - 0.05);
  m.events.push({ type: 'skill', p: p.i, kind });
}

// ---- Carrying it on, every tick -------------------------------------------------------------

export function runAction(m, p) {
  const a = p.act;
  if (!a) return;
  a.t += DT;
  if (a.order && a.t >= a.hit) {
    const o = a.order;
    a.order = null;
    if (m.ball.owner === p.i) kick(m, p, o);
  }
  if (a.type === 'tackle' || a.type === 'slide') {
    const f = a.type === 'slide' ? 0.975 : 0.95;
    p.vx *= a.t > (a.type === 'slide' ? 0.45 : 0.22) ? f - 0.06 : f;
    p.vz *= a.t > (a.type === 'slide' ? 0.45 : 0.22) ? f - 0.06 : f;
    contest(m, p, a);
  } else if (a.type === 'down') { p.vx *= 0.9; p.vz *= 0.9; }
  else if (a.type === 'dive') { p.vx *= 0.95; if (a.t > 0.42) p.vz *= 0.86; }
  else if (a.type === 'skill') {
    const w = 0.28;
    p.vx += (Math.sin(a.a) * a.v - p.vx) * w; p.vz += (Math.cos(a.a) * a.v - p.vz) * w;
  }
  if (a.t >= a.dur) p.act = null;
}

function kick(m, p, o) {
  const setPiece = m.phase === 'set' ? m.restart.type : null;
  if (m.phase === 'set') { m.phase = 'play'; m.restart = null; }
  if (o.type === 'shot') doShot(m, p, o);
  else if (o.type === 'clear') doClear(m, p);
  else doPass(m, p, { ...o, setPiece });
}

function contest(m, p, a) {
  const b = m.ball, slide = a.type === 'slide';
  if (a.tried || b.held || m.phase !== 'play' || a.t < 0.05 || a.t > (slide ? 0.55 : 0.3)) return;
  const foot = { x: p.x + Math.sin(p.face) * (slide ? 0.8 : 0.45), z: p.z + Math.cos(p.face) * (slide ? 0.8 : 0.45) };
  if (segDist(b, p, foot).d > (slide ? 0.62 : 0.6) || b.y > 0.9) return;
  a.tried = true;
  const c = m.players[b.owner];
  if (c && c.team === p.team) return;
  if (c) {
    const lv = levelOf(m, p.team), human = m.steered[p.i];
    const behind = Math.cos(wrap(Math.atan2(p.x - c.x, p.z - c.z) - c.face)) < -0.5;
    let chance = 0.66 + (p.r.def - c.r.dri) / 170 + (human ? 0.16 : lv.win) - (behind ? 0.18 : 0) + (slide ? 0.1 : 0);
    if (c.guard > 0) chance *= 0.25;
    if (rnd(m) > clamp(chance, 0.08, 0.95)) { p.tackleCd = 1.1; return; }
    c.act = { type: 'down', t: 0, dur: slide ? 0.95 : 0.5, lock: true, fall: slide };
    c.vx = c.vx * 0.5 + p.vx * 0.2; c.vz = c.vz * 0.5 + p.vz * 0.2;
    m.stats[p.team].tackles++;
    m.events.push({ type: 'tackle', p: p.i, on: c.i, slide });
  }
  const v = slide ? 6 : 3.4;
  const j = (rnd(m) - 0.5) * 0.9;
  release(m, p, { vx: Math.sin(p.face + j) * v, vy: 0.6, vz: Math.cos(p.face + j) * v }, { sx: 0, sy: 0, sz: 0 });
  b.blockT = slide ? 0.3 : 0.12;
}

// ---- Meeting a loose ball ---------------------------------------------------------------------

export function meetBall(m, prev, buffered) {
  const b = m.ball;
  let who = null, bd = 9;
  for (const p of m.players) {
    if (b.block === p.i && b.blockT > 0) continue;
    if (p.act?.lock || (p.act && p.act.type !== 'skill' && p.act.t < 0.2)) continue;
    if (p.gk && !(b.lastTeam === p.team && !b.shot) ) continue; // keepers use their hands, see keeper.js
    const s = segDist(p, prev, b);
    const reach = b.shot ? 0.42 : b.target === p.i ? 0.95 : 0.74;
    if (s.d < reach && s.d < bd) { bd = s.d; who = p; }
  }
  if (!who || b.y > 2.5) return;
  const p = who, d = dirOf(m, p.team), P = m.pitch, lv = levelOf(m, p.team);
  const rvx = b.vx - p.vx, rvz = b.vz - p.vz, rel = hyp(rvx, rvz);
  const human = m.steered[p.i], want = buffered(p);

  if (b.shot && b.shot.team !== p.team) {
    if (b.y > 1.9) return;
    b.vx *= -0.15 - rnd(m) * 0.25; b.vz = b.vz * 0.3 + (rnd(m) - 0.5) * 7; b.vy = 1 + rnd(m) * 3;
    b.shot = null; b.last = p.i; b.lastTeam = p.team; b.block = p.i; b.blockT = 0.2; b.target = -1; m.predT = 0;
    m.events.push({ type: 'block', p: p.i });
    return;
  }
  if (b.y > 1.25) {
    // In the air: head it.
    const L = hyp((d * P.length) / 2 - p.x, p.z);
    const setAct = () => { p.act = { type: 'header', t: 0, dur: 0.5 }; p.face = Math.atan2(b.vx, b.vz); };
    if ((want?.type === 'shot' || !human) && L < P.boxDepth + 2 && (b.lastTeam === p.team || rnd(m) < 0.5)) {
      p.face = Math.atan2(d, 0);
      doShot(m, p, { power: want?.power ?? 0.35 + rnd(m) * 0.35, aimZ: want?.aimZ ?? (rnd(m) - 0.5) * 2, header: true, err: human ? 1 : lv.err });
      setAct(); m.useBuffer(p);
    } else if (!human && (p.x * d < -P.length * 0.22)) {
      release(m, p, { vx: d * (7 + rnd(m) * 4), vy: 4, vz: (rnd(m) - 0.5) * 8 }, { sx: 0, sy: 0, sz: 0 });
      setAct(); m.events.push({ type: 'clear', p: p.i, header: true });
    } else {
      // Cushion it down in front.
      release(m, p, { vx: p.vx + Math.sin(p.face) * 1.6, vy: -0.5, vz: p.vz + Math.cos(p.face) * 1.6 }, { sx: 0, sy: 0, sz: 0 });
      b.target = p.i; b.blockT = 0.12; setAct();
    }
    return;
  }
  // First touch. Hard passes and poor technique make the ball run away.
  const cap = 13 + p.r.dri * 0.12 + (human ? 4 : 0) + (b.target === p.i ? 3 : 0);
  if (rel > cap && rnd(m) < (rel - cap) / 9) {
    b.vx = b.vx * 0.3 + p.vx * 0.5; b.vz = b.vz * 0.3 + p.vz * 0.5; b.vy = 0.8;
    b.last = p.i; b.lastTeam = p.team; b.block = p.i; b.blockT = 0.22; b.target = -1; m.predT = 0;
    m.events.push({ type: 'miscontrol', p: p.i });
    return;
  }
  takeBall(m, p);
  b.vx = p.vx + rvx * 0.18; b.vz = p.vz + rvz * 0.18; b.vy = Math.min(0, b.vy * 0.2);
  if (want) { m.useBuffer(p); p.act = null; orderKick(m, p, { ...want, first: true }); }
}

export function takeBall(m, p) {
  const b = m.ball, was = m.players[b.last];
  if (was && was.team !== p.team) m.assist = -1;
  else if (was && was !== p) m.assist = was.i;
  b.owner = p.i; b.last = p.i; b.lastTeam = p.team; b.target = -1; b.shot = null; b.held = false;
  p.thinkT = 0.25 + rnd(m) * 0.35; p.dirX = Math.sin(p.face); p.dirZ = Math.cos(p.face); p.runT = 0;
  if (p.gk) p.holdT = 0;
  m.events.push({ type: 'control', p: p.i });
}
