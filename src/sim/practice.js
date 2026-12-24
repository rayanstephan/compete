// Practice: one player, a ball and all the time in the world. No clock, score, whistle or restarts.
// It is a normal match with one player on each side, so running, skill moves and shots are exactly those of a match.
// The second player is a goalkeeper and the third a teammate who sets the ball up. Both wait off the pitch until asked for.
import { BALL_R, DRIBBLE, DT, FORMATS } from './constants.js';
import { newBall, solveKick } from './ball.js';
import { orderKick, takeBall } from './actions.js';
import { dirOf } from './kicks.js';
import { createMatch, step } from './match.js';
import { newPlayer } from './players.js';
import { clamp, dist, hyp, lerp, rnd, wrap } from './util.js';

// pass, lob: metres a ball is played ahead of you, from a tap to full power.   goal, out: seconds until a new ball comes.   keeper: seconds they hold it.
// bounce: share of speed a board gives back.   spring: but at least this much, m/s, so that a gentle pass returns too.
export const PRACTICE = { size: 7, pass: [13, 28], lob: [17, 32], goal: 1.3, out: 0.9, keeper: 0.9, bounce: 0.85, spring: 8.5 };
// Two boards near the touchlines send passes back. z is the side facing the pitch.
const BOARD = { x: 17, length: 11, h: 1, thick: 0.3, edge: 1.4 };

// A teammate sets the ball up for you, again and again.
// from: where they stand, you: where you start, both as metres out from the goal line and metres across.
// y: height of the ball when it gets to you.  T: seconds it takes.  press: Shoot has to come this many seconds before that.
export const FEEDS = {
  header: { from: [7, -15], you: [8, 0], y: 1.8, T: 1.4, press: 0.05 },
  bicycle: { from: [23, -5], you: [9, 0], y: 1.95, T: 1.65, press: 0.42 },
  volley: { from: [15, -14], you: [11, 0], y: 0.5, T: 1.3, press: 0.05 },
};
const FEED = { ready: 1.1, swing: 0.12, again: 2.6, loose: 3.2, cue: 1.15, stray: { easy: 0.1, medium: 0.4, hard: 0.8, extreme: 1 } }; // stray: metres they may be out by

/** @param {{ player: object, keeper: object, mate: object, difficulty: string, seed: number }} o  players as in createMatch. mate sets the ball up */
export function createPractice({ player, keeper, mate, difficulty = 'easy', seed = 1 }) {
  const pitch = FORMATS[PRACTICE.size], z = pitch.width / 2 - BOARD.edge;
  const m = createMatch({ format: 1, pitch, slots: [{ pos: 'MF', x: 0.5, z: 0 }], difficulty, seed, half: Infinity, humans: [{ team: 0 }], lineups: [[player], [keeper]] });
  const [p, k] = m.players;
  const f = newPlayer(2, 0, { pos: 'MF', x: 0.5, z: 0 }, mate ?? keeper); Object.assign(f, { feeder: true, off: true, x: 99 }); m.players.push(f);
  m.practice = { wait: 0, feed: null, stage: null, t: 0, at: null, tries: 0, goals: 0, boards: [-1, 1].map((s) => ({ ...BOARD, z: s * z })) };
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

// kind: a key of FEEDS, or null to play on alone.
export function setFeed(m, kind) {
  const w = m.practice, p = m.players[0], f = m.players[2], X = m.pitch.length / 2;
  if (w.feed === kind) return;
  Object.assign(w, { feed: kind, stage: null, at: null, tries: 0, goals: 0 }); f.off = !kind; f.act = null; f.vx = f.vz = 0;
  if (kind) {
    const { from, you } = FEEDS[kind]; f.x = X - from[0]; f.z = from[1];
    Object.assign(p, { x: X - you[0], z: you[1], vx: 0, vz: 0, act: null }); p.face = Math.atan2(f.x - p.x, f.z - p.z); m.cut++;
  } else f.x = 99;
  freshBall(m);
}

// Whether to press Shoot now for the ball in the air.
export const feedCue = (m) => { const w = m.practice, left = w.feed && w.stage === 'air' ? FEEDS[w.feed].T - w.t : -1; return left >= FEEDS[w.feed]?.press && left <= FEED.cue; };

// The next ball is at the teammate's feet.
function lineBall(m) {
  const w = m.practice, f = m.players[2], p = m.players[0];
  if (p.act?.order) p.act = null;
  f.face = Math.atan2(p.x - f.x, p.z - f.z); w.stage = 'ready'; w.t = 0; w.at = null; w.wait = 0; m.predT = 0;
  Object.assign(m.ball, newBall(), { x: f.x + Math.sin(f.face) * 0.45, z: f.z + Math.cos(f.face) * 0.45, last: 2, lastTeam: 0, block: 0, blockT: 9 });
}

function feed(m) {
  const w = m.practice, b = m.ball, f = m.players[2], p = m.players[0], k = FEEDS[w.feed], X = m.pitch.length / 2; w.t += DT;
  if (w.stage === 'ready') {
    f.face += clamp(wrap(Math.atan2(p.x - f.x, p.z - f.z) - f.face), -0.1, 0.1); b.x = f.x + Math.sin(f.face) * 0.45; b.z = f.z + Math.cos(f.face) * 0.45; b.vx = b.vz = 0;
    if (p.act?.lock && w.t > FEED.ready - 0.3) w.t = FEED.ready - 0.3; // still getting up
    if (!f.act && w.t >= FEED.ready - FEED.swing) f.act = { type: 'pass', t: 0, dur: 0.45, hit: FEED.swing, power: 0.7 };
    if (w.t < FEED.ready) return;
    // To where you are now, as long as that is near the goal.
    const s = FEED.stray[m.difficulty], a = rnd(m) * 2 * Math.PI, r = s * rnd(m), tx = p.x + p.vx * 0.3, tz = p.z + p.vz * 0.3;
    const hx = X - k.you[0] - tx, hz = k.you[1] - tz, back = Math.min(0.3, 0.5 / (hyp(hx, hz) || 1)); // and a little back towards the best place
    w.at = { x: clamp(tx + hx * back, X - 16, X - 5) + Math.cos(a) * r, z: clamp(tz + hz * back, -8, 8) + Math.sin(a) * r };
    const spin = { sx: 0, sy: 0, sz: 0 };
    Object.assign(b, solveKick(b, { ...w.at, y: k.y }, k.T, spin), spin, { owner: -1, last: 2, lastTeam: 0, target: -1, block: 2, blockT: 0.6, freeT: 0, shot: null }); m.predT = 0;
    w.stage = 'air'; w.t = 0; w.tries++; w.counted = false; m.events.push({ type: 'pass', p: 2, power: 0.7, lob: true });
  } else if (w.stage === 'air') { if (b.owner >= 0 || b.last !== 2 || w.t > k.T + 0.15) { w.stage = 'after'; w.t = 0; w.at = null; if (b.owner < 0 && b.last === 2) b.target = 0; } } // missed it: it is still yours to chase
  else if (b.owner < 0 && w.wait <= 0 && w.t > FEED.again && b.freeT > FEED.loose) lineBall(m);
}

// Drops a new ball at the player's feet, wherever they are. Or gives it to whoever sets you up.
export function freshBall(m) {
  if (m.practice.feed) { if (m.ball.owner === 1) m.players[1].act = null; m.controllers[0].buffer = null; return lineBall(m); }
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
  if (goal) { if (w.feed && !w.counted) { w.goals++; w.counted = true; } m.events.push({ type: 'scored', p: 0 }); }
  w.wait = goal ? PRACTICE.goal : PRACTICE.out;
  Object.assign(b, { owner: -1, shot: null, target: -1, block: 0, blockT: 9 }); m.predT = 0;
}

export function stepPractice(m, inputs) {
  const b = m.ball, prev = { x: b.x, z: b.z }, k = m.players[1];
  // The goalkeeper rolls it back to you, or leaves it to whoever sets you up.
  if (b.owner === 1 && !k.act && k.holdT > PRACTICE.keeper) if (m.practice.feed) freshBall(m); else orderKick(m, k, { type: 'pass', to: 0, err: 0.3 });
  step(m, inputs);
  if (m.practice.feed) feed(m);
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
