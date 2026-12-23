// The referee and the bench: fouls, cards, offside, free kicks, penalties and substitutions.
// Arcade mode uses none of this.
import { REF } from './constants.js';
import { clamp, dist, hyp, rnd } from './util.js';
import { dirOf } from './kicks.js';

// Stop play and hand over to a set piece after `wait` seconds.
export function stopPlay(m, r, wait = 0.75) {
  const b = m.ball;
  b.owner = -1; b.target = -1; b.shot = null; b.held = false;
  m.restart = r; m.phase = 'out'; m.phaseT = 0; m.wait = wait; m.flag = null;
  m.events.push({ type: 'out', kind: r.type, team: r.team });
}

// --- Offside ------------------------------------------------------------------------------------
// At the moment a ball is played, note who is beyond it and beyond the second last defender.
export function noteOffside(m, p) {
  m.flag = null;
  if (!m.pitch.offside || m.freeKick) return;
  const d = dirOf(m, p.team), line = m.players.filter((q) => q.team !== p.team && !q.off).map((q) => q.x * d).sort((a, b) => b - a)[1] ?? 0;
  const list = m.players.filter((q) => q.team === p.team && q !== p && !q.off && q.x * d > Math.max(line, m.ball.x * d, 0) + 0.25).map((q) => q.i);
  if (list.length) m.flag = { team: p.team, list, tick: m.tick };
}

export const isOffside = (m, p) => !!m.flag && m.flag.team === p.team && m.flag.list.includes(p.i);

export function callOffside(m, p) {
  m.events.push({ type: 'offside', p: p.i });
  const P = m.pitch;
  stopPlay(m, { type: 'freekick', team: 1 - p.team, x: clamp(p.x, -P.length / 2 + 6, P.length / 2 - 6), z: clamp(p.z, -P.width / 2 + 1, P.width / 2 - 1) }, 1.4);
}

// --- Fouls --------------------------------------------------------------------------------------
export function foul(m, p, on, { slide, behind }) {
  const P = m.pitch, d = dirOf(m, on.team), goalX = (d * P.length) / 2;
  // Clean through on goal with nobody but the keeper to beat?
  const near = hyp(goalX - on.x, on.z) < P.length * 0.35;
  const denied = near && !m.players.some((q) => q.team === p.team && q !== p && !q.gk && !q.off && (q.x - on.x) * d > 0.5 && Math.abs(q.z - on.z) < 9);
  let colour = null;
  const r = rnd(m);
  if (slide && behind) colour = r < REF.redBehind || denied ? 'red' : r < REF.yellowBehind ? 'yellow' : null;
  else if (denied) colour = 'yellow';
  else if (r < (slide ? REF.yellowSlide : REF.yellowStand)) colour = 'yellow';
  if (colour === 'yellow' && ++p.yellow === 2) colour = 'red';
  // Never let a team fall apart: two short is the limit.
  if (colour === 'red' && m.players.filter((q) => q.team === p.team && q.off).length >= (m.format > 7 ? 2 : 1)) colour = 'yellow';
  const inBox = (on.x * d > P.length / 2 - P.boxDepth) && Math.abs(on.z) < P.boxHalf;
  m.stats[p.team].fouls++;
  on.act = { type: 'down', t: 0, dur: 1.5, lock: true, fall: true };
  m.events.push({ type: 'foul', p: p.i, on: on.i, slide });
  if (colour) {
    m.stats[p.team][colour]++;
    m.events.push({ type: 'card', p: p.i, colour, second: p.yellow === 2 });
    if (colour === 'red') p.leaving = true; // walks off when play stops
  }
  const wait = colour ? 2.3 : 1.5;
  if (inBox) {
    m.events.push({ type: 'penalty', team: on.team });
    stopPlay(m, { type: 'penalty', team: on.team, x: d * (P.length / 2 - P.spot), z: 0 }, wait + 0.4);
  } else stopPlay(m, { type: 'freekick', team: on.team, x: clamp(on.x, -P.length / 2 + 1, P.length / 2 - 1), z: clamp(on.z, -P.width / 2 + 1, P.width / 2 - 1), direct: true }, wait);
}

export function sendOff(m) {
  for (const p of m.players) if (p.leaving) { p.leaving = false; p.off = true; p.act = null; p.x = 0; p.z = -400; p.vx = p.vz = 0; }
}

// --- Free kicks and penalties: where everyone stands -------------------------------------------
export function placeFreeKick(m, r, spot) {
  const P = m.pitch, def = 1 - r.team, d = dirOf(m, r.team), gx = (d * P.length) / 2, L = hyp(gx - r.x, r.z);
  r.shot = !!r.direct && L < P.length * 0.27 && (gx - r.x) * d > P.goalW * 0.6;
  const wall = [];
  if (r.shot) {
    // Players nearest the ball make a wall covering the near post.
    const n = Math.min(m.format > 7 ? 4 : 2, m.players.filter((q) => q.team === def && !q.gk && !q.off).length - 1);
    wall.push(...m.players.filter((q) => q.team === def && !q.gk && !q.off).sort((a, b) => dist(a, r) - dist(b, r)).slice(0, n));
    const near = Math.sign(r.z || 1) * (P.goalW / 2 - 0.9), ux = gx - r.x, uz = near - r.z, U = hyp(ux, uz), D = Math.min(9.15, P.circle * 1.1 + 1, U * 0.55);
    r.wall = D;
    wall.forEach((q, k) => { const s = (k - (n - 1) / 2) * 0.62; q.wallX = r.x + (ux / U) * D - (uz / U) * s; q.wallZ = r.z + (uz / U) * D + (ux / U) * s; });
  }
  return (p) => (wall.includes(p) ? { x: p.wallX, z: p.wallZ } : spot(p));
}

export function penaltySpot(m, r, p) {
  // Everyone but the taker and the keeper waits outside the box.
  const P = m.pitch, d = dirOf(m, r.team), k = p.i % m.format, side = p.team === r.team ? -1 : 1;
  const z = side * ((k / m.format) * 0.8 + 0.12) * Math.min(P.boxHalf + 3, P.width / 2 - 1);
  return { x: d * (P.length / 2 - P.boxDepth - 1.6 - (k % 3) * 1.1), z };
}

// --- Substitutions --------------------------------------------------------------------------------
export const subsLeft = (m, team) => (m.pitch.subs ?? 0) - m.subsUsed[team] - m.subQueue.filter((q) => q.team === team).length;

// Ask for a change. It happens at the next break in play. id is a player on that team's bench.
export function requestSub(m, team, i, id) {
  const p = m.players[i], q = m.bench[team].find((x) => x.id === id);
  if (!p || !q || p.team !== team || p.off || subsLeft(m, team) <= 0) return false;
  if ((q.pos === 'GK') !== p.gk || m.subQueue.some((s) => s.i === i || s.id === id)) return false;
  m.subQueue.push({ team, i, id });
  return true;
}

export function makeSubs(m) {
  if (!m.pitch.subs) return;
  for (const team of [0, 1]) if (!m.human[team]) planSubs(m, team);
  for (const s of m.subQueue) {
    const p = m.players[s.i], k = m.bench[s.team].findIndex((x) => x.id === s.id);
    if (p.off || k < 0) continue;
    const [q] = m.bench[s.team].splice(k, 1), out = p.id;
    Object.assign(p, { id: q.id, star: !!q.star, r: { ...q.ratings }, height: q.height, left: q.foot === 'L', stamina: 1, fit: 1, yellow: 0, act: null });
    m.subsUsed[s.team]++;
    m.events.push({ type: 'sub', p: p.i, team: s.team, out, in: q.id });
  }
  m.subQueue.length = 0;
}

// The computer changes tired players in the second half, one at a time.
function planSubs(m, team) {
  if (m.period < 2 || subsLeft(m, team) <= 0 || !m.bench[team].length || m.time < m.half * 0.15 * (1 + m.subsUsed[team])) return;
  const tired = m.players.filter((p) => p.team === team && !p.gk && !p.off).sort((a, b) => a.fit - b.fit)[0];
  if (!tired || tired.fit > 0.72) return;
  const q = m.bench[team].filter((x) => x.pos !== 'GK').sort((a, b) => ((b.pos === tired.pos) - (a.pos === tired.pos)) * 20 + (b.overall ?? 0) - (a.overall ?? 0))[0];
  if (q) requestSub(m, team, tired.i, q.id);
}
