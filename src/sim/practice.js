// Practice: one player, a ball and all the time in the world. No clock, score, whistle or restarts.
// It is a normal match with one player on each side, so running, skill moves and shots are exactly those of a match.
// The second player is a goalkeeper, who waits off the pitch until asked for.
import { BALL_R, DRIBBLE, DT, FORMATS } from './constants.js';
import { newBall } from './ball.js';
import { orderKick, takeBall } from './actions.js';
import { dirOf } from './kicks.js';
import { createMatch, step } from './match.js';
import { clamp, dist, hyp, lerp } from './util.js';

// pass, lob: metres a ball is played ahead of you, from a tap to full power.   goal, out: seconds until a new ball comes.   keeper: seconds they hold it.
// bounce: share of speed a board gives back.   spring: but at least this much, m/s, so that a gentle pass returns too.
export const PRACTICE = { size: 7, pass: [13, 28], lob: [17, 32], goal: 1.3, out: 0.9, keeper: 0.9, bounce: 0.85, spring: 8.5 };
// Two boards near the touchlines send passes back. z is the side facing the pitch.
const BOARD = { x: 17, length: 11, h: 1, thick: 0.3, edge: 1.4 };

/** @param {{ player: object, keeper: object, difficulty: string, seed: number }} o  players as in createMatch */
export function createPractice({ player, keeper, difficulty = 'easy', seed = 1 }) {
  const pitch = FORMATS[PRACTICE.size], z = pitch.width / 2 - BOARD.edge;
  const m = createMatch({ format: 1, pitch, slots: [{ pos: 'MF', x: 0.5, z: 0 }], difficulty, seed, half: Infinity, humans: [{ team: 0 }], lineups: [[player], [keeper]] });
  const [p, k] = m.players;
  m.practice = { wait: 0, boards: [-1, 1].map((s) => ({ ...BOARD, z: s * z })) };
  k.gk = true; k.pos = 'GK'; useKeeper(m, false);
  m.phase = 'play'; m.restart = null; m.events.length = 0;
  p.x = pitch.length / 2 - 17; p.z = 0; p.face = Math.PI / 2;
  freshBall(m);
  return m;
}

export function useKeeper(m, on) {
  const k = m.players[1]; if (k.off === !on) return;
  if (m.ball.owner === 1) freshBall(m);
  k.off = !on; k.act = null; k.vx = k.vz = 0; k.holdT = 0; k.face = -Math.PI / 2 * dirOf(m, 0);
  k.x = on ? dirOf(m, 0) * (m.pitch.length / 2 - 0.7) : 99; k.z = 0;
}

// Drops a new ball at the player's feet, wherever they are.
export function freshBall(m) {
  const p = m.players[0], b = m.ball, P = m.pitch, X = P.length / 2 - 0.6, Z = P.width / 2 - 0.6;
  if (b.owner === 1) m.players[1].act = null;
  Object.assign(b, newBall(), { x: clamp(p.x + Math.sin(p.face) * 0.45, -X, X), z: clamp(p.z + Math.cos(p.face) * 0.45, -Z, Z), y: 0.8, vx: p.vx, vz: p.vz });
  m.practice.wait = 0; m.predT = 0; m.controllers[0].buffer = null; if (p.act?.order) p.act = null;
  if (dist(p, b) < DRIBBLE.reach) takeBall(m, p);
  else Object.assign(b, { last: 0, lastTeam: 0, target: 0, vx: 0, vz: 0 }); // they are off the pitch: it waits just inside
}

// There is nobody to pass to, so a pass goes where you point. Stands in for the teammate pickReceiver would find.
export function ahead(p, dir, lob, power) {
  const g = lerp(...(lob ? PRACTICE.lob : PRACTICE.pass), power);
  return { x: p.x + dir.x * g, z: p.z + dir.z * g, vx: 0, vz: 0, i: -1 };
}

// Takes the place of throw-ins, corners and kick-offs: a moment later there is another ball.
export function practiceOut(m) {
  const b = m.ball, P = m.pitch, w = m.practice;
  if (w.wait > 0) { if ((w.wait -= DT) <= 0) freshBall(m); return; }
  const past = Math.abs(b.x) > P.length / 2 + BALL_R, wide = Math.abs(b.z) > P.width / 2 + BALL_R, goal = past && Math.abs(b.z) < P.goalW / 2 && b.y < P.goalH;
  if (!goal && (!(past || wide) || b.owner >= 0)) return; // running over the line with it is fine
  if (goal) m.events.push({ type: 'scored', p: 0 });
  w.wait = goal ? PRACTICE.goal : PRACTICE.out;
  Object.assign(b, { owner: -1, shot: null, target: -1, block: 0, blockT: 9 }); m.predT = 0;
}

export function stepPractice(m, inputs) {
  const b = m.ball, prev = { x: b.x, z: b.z }, k = m.players[1];
  // The goalkeeper rolls it back to you.
  if (b.owner === 1 && !k.act && k.holdT > PRACTICE.keeper) orderKick(m, k, { type: 'pass', to: 0, err: 0.3 });
  step(m, inputs);
  for (const s of m.practice.boards) board(m, s, prev);
  return m;
}

function board(m, s, prev) {
  const b = m.ball, p = m.players[0], side = Math.sign(s.z), half = s.length / 2, front = Math.abs(s.z);
  if (Math.abs(p.x - s.x) < half + 0.25) { // solid for people too, from both sides
    const g = p.z * side - front, mid = s.thick / 2;
    if (g > -0.3 && g < s.thick + 0.3) { p.z = side * (g < mid ? front - 0.3 : front + s.thick + 0.3); if ((p.vz * side > 0) === (g < mid)) p.vz = 0; }
  }
  const line = front - BALL_R;
  if (Math.abs(b.x - s.x) > half || b.y > s.h + BALL_R || b.z * side <= line || prev.z * side > line + 0.02) return;
  b.z = side * line;
  if (b.owner >= 0) { b.vz = 0; return; }
  const v = Math.abs(b.vz); b.vz = -side * (v > 1.5 ? Math.max(v * PRACTICE.bounce, PRACTICE.spring) : v); b.vx *= 0.95; b.sx *= -0.3; b.sy *= -0.3; b.shot = null; m.predT = 0;
  if (m.practice.wait <= 0) { b.blockT = 0; b.lastTeam = 0; b.target = 0; } // yours again: standing still, you step on to it
  if (v > 2) m.events.push({ type: 'wall', power: Math.min(20, hyp(v, b.vx)), x: b.x, y: b.y, z: b.z });
}
