// A penalty or a free kick at goal with a person taking it or in goal: one kick against one dive.
// The dive, its reach and its timing are the shootout's own (sim/shootout.js); this only fits them into a match.
import { BALL_R, DT, SETKICK } from './constants.js';
import { clamp, hyp, lerp, rnd } from './util.js';
import { flyBall } from './ball.js';
import { bendOf } from './spins.js';
import { turnTo } from './players.js';
import { dirOf } from './kicks.js';
import { saved } from './keeper.js';
import { WILD, armsReach, growArms, usedArms } from './powers.js';
import { LEVELS, bodyLine, gapTo, goFor, gone, keeperPlan, moveKeeper, patient, startDive } from './shootout.js';

// m.duel: { team, k, kind, mine, t, at, ask, dive }   team, k: who defends and their keeper   mine: a person is in goal   t: seconds since the strike, negative before it
// at: where and when the ball reaches the keeper    ask: where and when to dive, by the person or the computer    dive: the dive once it has begun
export function openDuel(m) {
  const r = m.restart, team = 1 - r.team, k = m.players.find((p) => p.gk && p.team === team && !p.off);
  m.duel = k && m.controllers.length ? { mine: m.controllers.some((c) => c.team === team), team, k: k.i, kind: r.type === 'penalty' ? 'pens' : 'free', t: -9, at: null, ask: null, dive: null } : null;
  if (m.duel) { k.act = null; k.vx = k.vz = 0; k.z = r.type === 'penalty' ? 0 : -Math.sign(r.z) * 0.075 * m.pitch.goalW; m.duel.home = k.z; }
}
// The first person on that side is the one in goal.
export const inGoal = (m, c) => !!m.duel?.mine && m.controllers.find((o) => o.team === m.duel.team) === c;

// The match as the shootout's functions want to see it.
export const duelScene = (m) => ({ ...m.duel, players: m.players, keeper: m.duel.k, difficulty: m.difficulty, shot: { at: m.duel.at, t: m.duel.t }, phase: m.phase === 'play' ? 'play' : m.duel.at ? 'run' : 'set' });
export const askArms = (m) => { const D = m.duel; if (m.wild && m.octo[D.team] > 0 && !D.dive) D.arms = true; };
export const askDive = (m, to) => { const D = m.duel; if (!D.dive && !D.arms && (D.at || patient(m))) D.ask = to; };

// The person taking it may change their mind until they swing at the ball, unless a person in goal has already gone.
export const canCallOff = (m) => { const D = m.duel; return m.phase === 'set' && !!m.restart.go && m.phaseT < SETKICK.time && !(D && gone(duelScene(m), D.mine && D.ask)); };
export function callOff(m) {
  const r = m.restart, D = m.duel; r.go = null; Object.assign(m.players[r.taker], r.from, { vx: 0, vz: 0 }); m.cut++;
  if (D) { Object.assign(m.players[D.k], { z: D.home, vz: 0, act: null }); Object.assign(D, { t: -9, at: null, ask: null, dive: null, arms: false }); m.players[D.k].octo = null; }
}

export function tickDuel(m) {
  const D = m.duel, b = m.ball, r = m.restart; if (!D) return;
  if (m.phase === 'play' ? !b.shot || b.owner >= 0 : m.phase !== 'set') { m.duel = null; return; }
  if (m.phase === 'play') D.t = b.shot.t;
  else if (r.go || r.ran) {
    const p = m.players[r.taker], plan = (r.go ?? p.act?.order)?.plan; if (!plan) return; // passing it short
    if (!D.at) { D.at = arrival(m, plan); if (!D.mine) D.ask = think(m, plan); }
    D.t = r.ran ? p.act.t - p.act.hit : -0.13 - Math.max(0, hyp(p.x - b.x, p.z - b.z) - 0.95) / Math.max(2, hyp(p.vx, p.vz));
  }
  if (D.arms) { const k = m.players[D.k]; if (D.at && !k.octo && D.t > -WILD.octo.early) growArms(m, k); return; }
  if (!D.ask || D.dive || !D.at) return;
  const s = duelScene(m); if (D.mine) goFor(s, D.ask); else if (D.t >= D.ask.t) startDive(s, D.ask, false);
  D.dive = s.dive;
}
// The computer in goal decides as it does in the shootout. A knuckleball looks straight to it.
function think(m, { v, spin }) {
  const r = m.restart, o = r.go ?? m.players[r.taker].act.order, { spin: id, bend } = o.aim, looks = spin.kn ? arrival(m, { v: o.plan.calm.v, spin: o.plan.calm.spin }) : m.duel.at;
  const s = { ...duelScene(m), seed: m.seed, sides: [0, 0], turn: r.team, scale: m.pitch.goalW / 7.32, shot: { at: m.duel.at, looks, z: m.duel.at.z, bend: bendOf(id, bend, dirOf(m, r.team)), spin: id } };
  keeperPlan(s); m.seed = s.seed; return s.plan;
}
function arrival(m, { v, spin }) {
  const g = { ...m.ball, ...v, ...spin }, X = Math.abs(m.players[m.duel.k].x); let t = 0;
  while ((Math.abs(g.x) < X || (g.fly && g.y > 5)) && t < 4) { flyBall(g, DT); t += DT; }
  return { t, z: g.z, y: g.y };
}
// In place of the goalkeeper's own running about.
export function keepGoal(m, p) {
  if (m.duel.dive || !m.duel.ask) p.vz = 0; p.vx = 0;
  if (m.duel.dive) moveKeeper(duelScene(m)); else turnTo(p, Math.atan2(m.ball.x - p.x, m.ball.z - p.z));
}
// In place of tryStop: does the ball cross the goal line's keeper within reach?
export function duelStop(m, p, prev) {
  const b = m.ball, d = dirOf(m, 1 - m.duel.team); if (!b.shot || (p.x - prev.x) * d <= 0 || (p.x - b.x) * d > 0) return false;
  if (p.octo && armsReach(p, prev, b, d)) { usedArms(m, p); saved(m, p, true, 1, hyp(b.vx, b.vz)); return true; }
  const u = (p.x - prev.x) / (b.x - prev.x), z = lerp(prev.z, b.z, u), y = lerp(prev.y, b.y, u), D = m.duel.dive, near = D ? LEVELS[m.difficulty][m.duel.mine ? 'hands' : 'reach'] : 0.3, gap = gapTo(z, y, bodyLine(duelScene(m)));
  if (gap >= near) return false;
  Object.assign(b, { x: p.x - d * 0.05, y: Math.max(BALL_R, y), z }); const speed = hyp(b.vx, b.vz);
  saved(m, p, gap < near * 0.55 && speed < 25 && rnd(m) < 0.75, D?.dir ?? (z < p.z ? -1 : 1), speed);
  return true;
}
