// Ridiculous Mode: the powers of whoever a person is steering. Off unless a match or shootout is made with wild: true; the computer
// has none. The flights themselves are in flights.js, how it all looks is in render/powers.js.
//   rocket  a shot at full power        banana  a curler         moon  a chip          meteor  Shoot under a high ball near goal
//   super   chosen for a penalty        and the goalkeeper's eight arms, for one save each half, or one in a shootout
// At a free kick or penalty the person picks the power (SET), except the rocket, which is always full strength.
// To add a kick: a path in flights.js, when it happens below, and its looks in render/powers.js.
import { DT } from './constants.js';
import { clamp, dist, hyp, rnd, segDist } from './util.js';
import { dirOf, release } from './kicks.js';
import { wildKick } from './flights.js';
import { callOffside, isOffside } from './rules.js';

export const WILD = {
  full: 0.97,                                // strength from which a shot is a rocket
  reach: 0.95, high: 2.4,                    // how near someone must be to be bowled over, m, and how high the ball can be
  toss: 11, floor: 1.7,                      // how hard they are thrown, m/s, and seconds until they are up again
  mega: { up: 0.85, hang: 0.4, down: 0.75, high: 46, near: 1.4, low: 1.2, top: 3.4, range: 0.42 }, // range: from goal, as a share of the pitch
  octo: { time: 2.4, early: 0.35 },          // seconds the arms stay, and how long before a lined-up kick they come out
};
export const SET = { pens: ['super', 'moon'], free: ['banana', 'moon'] }; // what can be picked for a lined-up kick
export const POWER_NAMES = { super: 'Super kick', banana: 'Banana curl', moon: 'Moon shot' };
const HEAVY = new Set(['rocket', 'super', 'meteor']); // these go through people

// Which power a kick has, or null. kind: 'pens' or 'free'.
export const setPower = (kind, pick, power) => (SET[kind].includes(pick) ? pick : power >= WILD.full ? 'rocket' : null);
export const openPower = (power, style) => (style === 'chip' ? 'moon' : style === 'curl' ? 'banana' : power >= WILD.full ? 'rocket' : null);

export const flying = (m) => !!m.ball.fly || m.players[m.ball.owner]?.act?.type === 'mega';
// Everybody stops to watch.
export const watching = (m) => !!m.wild && (m.players[m.ball.owner]?.act?.type === 'mega' || m.ball.fly?.kind === 'moon' || m.ball.fly?.kind === 'meteor');

// --- kicks
export function doWild(m, p, kind, { aimZ = null, power = 1 }) {
  const b = m.ball, P = m.pitch, d = dirOf(m, p.team), half = P.goalW / 2;
  if (aimZ === null) { const k = m.players.find((q) => q.gk && q.team !== p.team && !q.off); aimZ = (k && k.z > b.z * 0.3 ? -1 : 1) * 0.75; }
  strike(m, p, kind, wildKick(kind, b, { y: kind === 'rocket' ? 1.1 : 0.9, z: clamp(aimZ, -1, 1) * (half - 0.5) }, d, P), power);
}
export function strike(m, p, kind, { v, spin, L }, power) {
  const b = m.ball; release(m, p, v, spin); b.shot = { by: p.i, team: p.team, t: 0, dist: L };
  m.stats[p.team].shots++;
  m.events.push({ type: 'shot', p: p.i, power, header: kind === 'meteor', dist: L, over: false, style: null }, { type: 'power', kind, p: p.i });
}

// Anyone in the way goes flying. Works for a match and a shootout.
export function plough(m, prev) {
  const b = m.ball; if (!HEAVY.has(b.wild)) return;
  for (const q of m.players) {
    if (q.off || q.i === b.last || q.act?.type === 'flung' || q.act?.type === 'mega' || Math.min(prev.y, b.y) > WILD.high || segDist(q, prev, b).d > WILD.reach) continue;
    fling(m, q, b);
  }
}
function fling(m, q, b) {
  const v = hyp(b.vx, b.vz) || 1, a = Math.atan2(b.vx / v + (rnd(m) - 0.5) * 0.9, b.vz / v + (rnd(m) - 0.5) * 0.9);
  q.act = { type: 'flung', t: 0, dur: WILD.floor, lock: true, a, spin: rnd(m) < 0.5 ? 1 : -1, toss: 1.6 + rnd(m) };
  q.vx = Math.sin(a) * WILD.toss; q.vz = Math.cos(a) * WILD.toss; q.face = Math.atan2(-q.vx, -q.vz); q.guard = 0; q.stun = 0;
  m.events.push({ type: 'bowled', p: b.last, on: q.i });
}
// A ball that is on fire leaves a hole in the net. How far behind the line the net hangs: see hitFrame in match.js.
export function burnNet(m, prev) {
  const b = m.ball, X = m.pitch.length / 2, net = X + 1.3; if (b.wild !== 'super' || Math.abs(prev.x) >= net || Math.abs(b.x) < net) return;
  const side = Math.sign(b.x); m.hole = { side, y: b.y, z: b.z, t: m.tick, cut: m.cut }; m.net = { side, y: b.y, z: b.z, t: m.tick }; m.events.push({ type: 'burnt', p: b.last });
}

// --- the mega header: up over the stadium with the ball, then down with it like a meteor
export const megaHeight = (a) => { const { up, hang, down, high } = WILD.mega, u = a.t / up, w = (a.t - up - hang) / down; return a.t < up ? high * (1 - (1 - u) ** 2) : w < 0 ? high : high * Math.max(0, 1 - w * w); };
export function startMega(m, prev, want) {
  const b = m.ball, G = WILD.mega; if (b.fly || b.owner >= 0 || b.y < G.low || b.y > G.top) return false;
  for (const c of m.controllers) {
    const p = m.players[c.player]; if (!p || p.gk || p.off || p.stun > 0 || m.once === p.i || (p.act && p.act.type !== 'header') || (b.shot && b.shot.team !== p.team) || (b.block === p.i && b.blockT > 0)) continue;
    const o = want(p), gx = (dirOf(m, p.team) * m.pitch.length) / 2 - p.x; if (o?.type !== 'shot' || segDist(p, prev, b).d > G.near || hyp(gx, p.z) > m.pitch.length * G.range) continue;
    if (isOffside(m, p)) { callOffside(m, p); return true; }
    if (b.last !== p.i) m.assist = m.players[b.last]?.team === p.team ? b.last : -1;
    Object.assign(b, { owner: p.i, last: p.i, lastTeam: p.team, target: -1, shot: null, held: false, hot: 0, tT: 0 }); m.flag = null;
    p.act = { type: 'mega', t: 0, dur: G.up + G.hang + G.down, lock: true, struck: false, aimZ: o.aimZ ?? null }; p.vx = p.vz = 0; p.face = Math.atan2(gx, -p.z); m.useBuffer(p);
    m.events.push({ type: 'power', kind: 'mega', p: p.i }); return true;
  }
  return false;
}
export function carryMega(m, p) {
  const b = m.ball, y = megaHeight(p.act) + (p.height / 100) * 1.02;
  b.vx = b.vz = 0; b.vy = (y - b.y) / DT; b.x = p.x + Math.sin(p.face) * 0.2; b.z = p.z + Math.cos(p.face) * 0.2; b.y = y;
}
export function runMega(m, p, a) {
  const G = WILD.mega; p.vx = p.vz = 0;
  if (!a.struck && a.t >= G.up + G.hang) { a.struck = true; if (m.ball.owner === p.i) doWild(m, p, 'meteor', { aimZ: a.aimZ }); }
  if (a.t < a.dur) return;
  m.events.push({ type: 'thud', p: p.i }); const s = m.scorers.at(-1); p.act = m.phase === 'goal' && s?.by === p.i && !s.own ? { type: 'celebrate', t: 0, dur: 3.6, lock: false } : null;
}

// --- eight arms
// The match grows them by itself for a shot on target. comes(p): is the ball on its way in?
export function octopus(m, comes) {
  const b = m.ball;
  for (const t of [0, 1]) {
    const p = m.players.find((q) => q.gk && q.team === t && !q.off); if (!p) continue;
    if (p.octo) { if ((p.octo.t += DT) > WILD.octo.time) p.octo = null; continue; }
    if (m.human[t] && m.octo[t] > 0 && m.phase === 'play' && b.shot && b.shot.team !== t && !b.fly && m.duel?.k !== p.i && comes(p)) growArms(m, p);
  }
}
export function growArms(m, p) { p.octo = { t: 0 }; p.act = null; p.vx = p.vz = 0; m.events.push({ type: 'power', kind: 'octopus', p: p.i }); }
// Nothing gets past eight arms. x moves towards the goal along `way`.
export const armsReach = (p, prev, b, way) => (prev.x - p.x) * way <= 0 && (b.x - p.x) * way >= 0 && Math.abs(b.z - p.z) < 8 && b.y < 4.5;
export function usedArms(m, p) { m.octo[p.team] = Math.max(0, m.octo[p.team] - 1); p.octo.got = true; p.octo.t = Math.min(p.octo.t, 0.6); }
