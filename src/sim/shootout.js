// The shootout: penalties or free kicks, one at a time, turn about. You shoot, then you are the goalkeeper.
// A small game of its own beside match.js. The state is plain data shaped like a match, so the same view can draw it.
// Every kick goes towards +x. A target is a point { z, y } on the goal line, in metres; z = 0 is the middle.
import { BALL_R, DT, FORMATS } from './constants.js';
import { clamp, hyp, lerp, rnd, rndN } from './util.js';
import { flyBall, newBall } from './ball.js';
import { SPINS, bendOf, launch, spinOf } from './spins.js';
import { newPlayer, turnTo } from './players.js';
import { hitFrame } from './match.js';
import { WILD, armsReach, growArms, plough, setPower, usedArms } from './powers.js';
import { wildKick } from './flights.js';

export const SQUAD = 6;      // a goalkeeper and five kickers
export const BEST_OF = 5;
export const PATIENCE = 25; // online: seconds you may take over a kick before it is taken for you
const PITCH = { ...FORMATS[11], n: SQUAD, length: 84, width: 56, offside: false };
const GOAL = PITCH.length / 2;
const RUN = 0.95, HIT = 0.13; // seconds from the first step to the strike, and from the start of the swing
const WALL_AT = PITCH.back;
const SPOTS = [[19, 3], [21, -7], [23, 5], [20, 10], [25, -4], [18.5, -3], [22, 8], [27, 1], [20, -10], [24, 6]]; // metres out, metres across

// Everything that makes it easier or harder.
//  Your kicks:   aim: how far a kick strays    lift: tries at clearing the wall for you   guide: how much of the flight is shown
//  Their keeper: read: chance of going the right way at a penalty    slow: seconds before moving    dive: m/s
//                reach: how close is close enough, m                 err: misjudging where it will cross, m   swerve: fooled by curl
//  Their kicks:  power, wide: from and to      stray: how wild       mess: chance of a poor free kick     tricks: chance of a dip, float or knuckleball
//  Your keeper:  tell: seconds before the strike that the target shows (null: never)    flash: and for how long, if not until the ball arrives
//                patient: waits with an early dive until it will meet the ball, otherwise you time it too     hands: how close is close enough, m    spring: your dive at a free kick, m/s
export const LEVELS = {
  easy: { aim: 0.3, lift: 12, guide: 1, read: 0.42, slow: 0.12, dive: 6.6, reach: 0.36, err: 0.8, swerve: 1, power: [0.35, 0.62], wide: [1.5, 3], stray: 0.35, mess: 0.15, tricks: 0.1, tell: 0.32, patient: true, spring: 7.6, hands: 0.58 },
  medium: { aim: 0.5, lift: 5, guide: 0.5, read: 0.5, slow: 0.08, dive: 7.2, reach: 0.38, err: 0.6, swerve: 0.8, power: [0.45, 0.75], wide: [1.6, 3], stray: 0.4, mess: 0.08, tricks: 0.25, tell: 0.28, patient: true, spring: 7.4, hands: 0.55 },
  hard: { aim: 0.7, lift: 3, guide: 0, read: 0.54, slow: 0.07, dive: 7.9, reach: 0.4, err: 0.58, swerve: 0.75, power: [0.55, 0.85], wide: [1.9, 3.1], stray: 0.42, mess: 0.03, tricks: 0.4, tell: 0.32, flash: 0.18, spring: 6, hands: 0.59 },
  extreme: { aim: 0.7, lift: 3, guide: 0, read: 0.58, slow: 0.05, dive: 8.4, reach: 0.42, err: 0.5, swerve: 0.65, power: [0.62, 0.9], wide: [2.1, 3.2], stray: 0.38, mess: 0.01, tricks: 0.6, tell: null, spring: 6, hands: 0.57 },
};
const SIGHT = 0.3, HEAVY = 0.6; // free kicks: seconds the wall hides the ball from their goalkeeper, and how much slower a dive from a standing start is

/**
 * @param {object} o
 * @param {'pens'|'free'} o.kind
 * @param {string} o.difficulty    easy | medium | hard | extreme
 * @param {object[][]} o.lineups   for each team, the goalkeeper then five kickers in order
 * @param {number[]} o.humans      teams steered by a person, such as [0]
 * @param {boolean} o.practice    only the first team kicks, for as long as it likes, and nobody wins
 * @param {boolean} o.wild        Ridiculous Mode: people have powers, see powers.js
 * @param {number[]} o.takers      for each team, how many of the five take turns (1: the first one takes every kick)
 * @param {string[][]} o.people    online: the names of the people on each side, who take turns. Replaces humans; see seatShootout
 */
export function createShootout(o) {
  const s = {
    shootout: true, practice: !!o.practice, kind: o.kind ?? 'pens', difficulty: o.difficulty ?? 'easy', format: SQUAD, pitch: PITCH, seed: o.seed ?? 1,
    humans: o.humans ?? [0], takers: o.takers ?? [5, 5], players: [], ball: newBall(), score: [0, 0], kicks: [[], []], turn: 0, winner: -1,
    phase: 'set', phaseT: 0, tick: 0, cut: 0, net: null, events: [], spot: null, kicker: -1, keeper: -1, wall: [], from: null, shot: null, plan: null, asked: null, dive: null, sides: [0, 0],
    controllers: [], pred: [], scorers: [], bench: [[], []], subsUsed: [0, 0], subQueue: [], arcade: false, restart: null, // what the match view and menus look for
  };
  for (const t of [0, 1]) o.lineups[t].forEach((p, k) => s.players.push(newPlayer(s.players.length, t, { pos: k ? 'FW' : 'GK' }, p)));
  if (o.wild) Object.assign(s, { wild: true, octo: [1, 1], arms: false, hole: null, stats: [{ shots: 0 }, { shots: 0 }] }); // octo: saves left with eight arms
  if (o.people) seatShootout(s, o.people);
  setUp(s);
  return s;
}

// Who is playing on each side, by name, in the order they take turns. It may change at any time: the computer plays for an empty side.
export function seatShootout(s, people) {
  s.people = people.map((l) => [...l]); s.humans = [0, 1].filter((t) => s.people[t].length);
  s.by = [0, 1].map((t) => (s.people[t].includes(s.by?.[t]) ? s.by[t] : turnOf(s, t)));
  if ((s.phase === 'run' || s.phase === 'play') && !human(s, 1 - s.turn) && !s.plan && !s.dive && !s.asked) keeperPlan(s);
}
// The person on side t whose go it is. Both sides count by the kicks of the side that is shooting.
const turnOf = (s, t) => { const l = s.people[t]; return l.length ? l[s.kicks[s.turn].length % l.length] : null; };

const human = (s, team) => s.humans.includes(team);
export const levelOfShootout = (s) => LEVELS[s.difficulty];
export const isFree = (s) => s.kind === 'free';

const homeOf = (s) => (isFree(s) ? -Math.sign(s.spot.z) * 0.55 : 0); // where the goalkeeper waits

// --- Setting the scene -----------------------------------------------------------------------------
function setUp(s) {
  const n = s.kicks[s.turn].length, foe = 1 - s.turn, b = Object.assign(s.ball, newBall());
  s.kicker = s.turn * SQUAD + 1 + (n % s.takers[s.turn]); s.keeper = foe * SQUAD;
  if (isFree(s)) { const [out, z] = SPOTS[n % SPOTS.length]; s.spot = { x: GOAL - out, z }; } else s.spot = { x: GOAL - PITCH.spot, z: 0 };
  b.x = s.spot.x; b.z = s.spot.z; b.last = s.kicker; b.lastTeam = s.turn;
  const k = s.players[s.kicker], g = s.players[s.keeper], side = k.left ? 1 : -1, to = Math.atan2(GOAL - b.x, -b.z), a = to - side * 0.62;
  for (const p of s.players) { p.off = true; p.vx = p.vz = 0; p.act = null; if (s.wild) p.octo = null; }
  if (s.wild) s.arms = false;
  // The run-up comes from the side of the standing foot.
  const plant = { x: b.x - Math.sin(to) * 0.42 + Math.cos(to) * side * 0.12, z: b.z - Math.cos(to) * 0.42 - Math.sin(to) * side * 0.12 };
  s.from = { x: plant.x - Math.sin(a) * 3.1, z: plant.z - Math.cos(a) * 3.1, px: plant.x, pz: plant.z, to };
  Object.assign(k, { off: false, x: s.from.x, z: s.from.z, face: Math.atan2(b.x - s.from.x, b.z - s.from.z) });
  Object.assign(g, { off: false, x: GOAL - 0.45, z: (s.home = homeOf(s)) }); g.face = Math.atan2(b.x - g.x, b.z - g.z);
  const seen = new Set([k.id, g.id]); // the star can be both kicker and goalkeeper: never show the same person twice
  s.wall = []; if (s.people) s.by = [0, 1].map((t) => turnOf(s, t));
  if (isFree(s)) {
    const men = s.players.filter((p) => p.team === foe && !p.gk && !seen.has(p.id)).slice(0, 4);
    const near = (Math.sign(b.z) || 1) * (PITCH.goalW / 2 - 1), ux = GOAL - b.x, uz = near - b.z, U = hyp(ux, uz);
    men.forEach((p, i) => { const w = (i - (men.length - 1) / 2) * 0.52; Object.assign(p, { off: false, x: b.x + (ux / U) * WALL_AT - (uz / U) * w, z: b.z + (uz / U) * WALL_AT + (ux / U) * w }); p.face = Math.atan2(b.x - p.x, b.z - p.z); s.wall.push(p.i); });
  } else {
    // Everyone else watches from a line across the middle of the pitch.
    let i = [0, 0];
    for (const p of s.players) if (!p.gk && p.off && !seen.has(p.id)) { seen.add(p.id); Object.assign(p, { off: false, x: GOAL - 33, z: (p.team ? 1 : -1) * (2.2 + i[p.team]++ * 0.8) }); p.face = Math.PI / 2; }
  }
  s.shot = s.plan = s.asked = s.dive = s.net = null; s.phase = 'set'; s.phaseT = 0; s.cut++;
  s.events.push({ type: 'so_turn', p: s.kicker, k: s.keeper, team: s.turn, first: !s.kicks[0].length && !s.kicks[1].length, sudden: !s.practice && n >= BEST_OF && s.turn === 0, chance: s.practice ? null : chanceNow(s) });
}

// --- The kick --------------------------------------------------------------------------------------
// Works out the whole flight of a kick. kick: { z, y, power 0..1, curl -1..1, spin }. Curl bends the ball out to that
// side (+1 is towards +z) and back to the target. spin: an id from spins.js. luck: which way a knuckleball wobbles.
export function flightOf(s, kick, lift = 0, luck = null) {
  if (kick.wild) return wildKick(kick.wild, { ...newBall(), x: s.spot.x, z: s.spot.z }, kick, 1, PITCH);
  const b = { ...newBall(), x: s.spot.x, z: s.spot.z }, to = { x: GOAL, y: Math.max(BALL_R, kick.y), z: kick.z }, o = { ...kick, slow: isFree(s) ? 18 : 15, fast: 31, bend: 82, ease: 1 };
  let f = launch(b, to, o); for (let i = 0; i < lift && blocked(s, { ...b, ...f.v, ...f.spin }); i++) { o.ease *= 1.07; f = launch(b, to, o); }
  return luck == null ? f : launch(b, to, { ...o, luck });
}

const jump = (p) => p.height / 100 + 0.22;
function meetsWall(s, b) {
  for (const i of s.wall) { const p = s.players[i]; if (hyp(b.x - p.x, b.z - p.z) < 0.34 && b.y < jump(p)) return p; }
  return null;
}
function blocked(s, b) { for (let i = 0; i < 90 && b.x < GOAL; i++) { flyBall(b, DT); if (meetsWall(s, b)) return true; } return false; }

// Points along a kick, for drawing where it will go.
export function path(s, kick, share = 1) {
  if (s.wild) kick = { ...kick, wild: setPower(s.kind, kick.wild, kick.power) }; if (kick.wild === 'moon') return [];
  const { v, spin, T } = flightOf(s, kick, LEVELS[s.difficulty].lift), b = { ...newBall(), x: s.spot.x, z: s.spot.z, ...v, ...spin }, out = [];
  for (let i = 0; i < (T / DT) * share; i++) { flyBall(b, DT); out.push({ x: b.x, y: b.y, z: b.z }); }
  return out;
}

function startRun(s, kick) {
  const lv = LEVELS[s.difficulty], mine = human(s, s.turn), p = s.players[s.kicker], L = hyp(GOAL - s.spot.x, s.spot.z) / 11;
  const power = clamp(kick.power, 0, 1), past = Math.max(0, power - 0.9) / 0.1, skill = lerp(1.25, 0.8, clamp((p.r.sho - 55) / 40, 0, 1));
  const stray = (mine ? lv.aim : lv.stray) * (0.45 + 0.75 * power + past * 0.9) * (0.6 + 0.4 * L) * skill * spinOf(kick.spin).wild;
  const k = { power, spin: spinOf(kick.spin).id, curl: clamp(kick.curl ?? 0, -1, 1), z: clamp(kick.z, -7, 7) + rndN(s) * stray * 0.8, y: Math.max(BALL_R, clamp(kick.y, 0, 5) + rndN(s) * stray * 0.55 + past * 0.35 * lv.aim) };
  if (s.wild && mine) { k.wild = setPower(s.kind, kick.wild, power); if (k.wild) Object.assign(k, { z: kick.z, y: kick.y }); }
  const lift = mine ? lv.lift : kick.mess ? 0 : 12, f = flightOf(s, k, lift, k.spin === 'knuckle' ? rnd(s) : null);
  s.shot = { ...k, ...f, spun: f.spin, spin: k.spin, bend: bendOf(k.spin, k.curl), t: -RUN };
  s.waited = s.phaseT; s.phase = 'run'; s.phaseT = 0;
  // Where and when it reaches the goalkeeper, and where a goalkeeper would expect a knuckleball.
  const reach = ({ v, spin }) => { const b = { ...newBall(), x: s.spot.x, z: s.spot.z, ...v, ...spin }; let t = 0; while (b.x < s.players[s.keeper].x && t < 4) { flyBall(b, DT); t += DT; } return { t, z: b.z, y: b.y }; };
  s.shot.at = reach(f); s.shot.looks = k.spin === 'knuckle' ? reach(flightOf(s, k, lift)) : s.shot.at;
  if (!human(s, 1 - s.turn)) keeperPlan(s);
}

// The person taking it has changed their mind during the run-up: back to the start of the same kick, with nothing used up.
// Not once the goalkeeper has gone, or you could wait to see which way, nor once your time for the kick has run out.
export const canCallOff = (s) => s.phase === 'run' && human(s, s.turn) && !(s.people && s.waited > PATIENCE) && !s.dive && !(human(s, 1 - s.turn) && s.asked && s.shot.t > EARLIEST);
function callOff(s) {
  const k = s.players[s.kicker], g = s.players[s.keeper], b = s.ball, f = s.from;
  Object.assign(k, { x: f.x, z: f.z, vx: 0, vz: 0, act: null, face: Math.atan2(b.x - f.x, b.z - f.z) }); Object.assign(g, { z: s.home, vx: 0, vz: 0, act: null }); g.face = Math.atan2(b.x - g.x, b.z - g.z);
  s.shot = s.plan = s.asked = s.dive = null; s.phase = 'set'; s.phaseT += s.waited; s.cut++; // the time already taken still counts
}

const TRICKS = SPINS.filter((k) => !k.turn && k.id !== 'straight').map((k) => k.id);
export function kickerIdea(s) { // the computer picks its kick
  const lv = LEVELS[s.difficulty], side = rnd(s) < 0.5 ? -1 : 1, power = lerp(...lv.power, rnd(s));
  if (!isFree(s) && rnd(s) < 0.07) return { z: rndN(s) * 0.2, y: 1.2, power: 0.1, curl: 0 }; // the cheeky one down the middle
  const z = side * lerp(...lv.wide, rnd(s)), y = rnd(s) < 0.55 ? lerp(0.15, 0.7, rnd(s)) : lerp(0.9, 2.05, rnd(s));
  const spin = rnd(s) < lv.tricks ? TRICKS[Math.floor(rnd(s) * TRICKS.length)] : 'straight';
  if (!isFree(s)) return { z, y, power, curl: rndN(s) * 0.2, spin };
  if (spin !== 'straight') return { z, y: Math.max(0.6, y), power, curl: 0, spin, mess: rnd(s) < lv.mess };
  return { z, y: Math.max(0.6, y), power, curl: Math.sign(z - s.spot.z * 0.4) * lerp(0.2, 0.9, rnd(s)), mess: rnd(s) < lv.mess };
}

export function keeperPlan(s) { // the computer decides where and when to dive
  const lv = LEVELS[s.difficulty], { looks: at, z, bend } = s.shot, rise = spinOf(s.shot.spin).rise * lv.swerve * Math.min(1, at.t), g = s.players[s.keeper], skill = clamp((g.r.gk - 60) / 35, 0, 1);
  if (isFree(s)) {
    // Sees it coming, but curl and a crowded view fool the eye.
    const off = rndN(s) * lv.err * 1.5 * lerp(1.2, 0.85, skill) + bend * lv.swerve, tz = clamp(at.z + off, -3.5, 3.5), ty = clamp(at.y + rise + rndN(s) * lv.err * 0.4, 0.15, 2.3);
    return void (s.plan = { t: Math.max(lv.slow + SIGHT, at.t - diveTime(lv, Math.abs(tz - g.z), true) - 0.02), z: tz, y: ty });
  }
  // Penalties: read it, or guess. Always shooting the same way gets noticed.
  const habit = Math.sign(z) === Math.sign(s.sides[s.turn]) ? Math.min(0.2, Math.abs(s.sides[s.turn]) * 0.07) : 0;
  if (rnd(s) < lv.read + habit + (skill - 0.5) * 0.1) s.plan = { t: lv.slow, z: clamp(at.z + rndN(s) * lv.err * 0.7, -3.5, 3.5), y: clamp(at.y + rise + rndN(s) * lv.err * 0.4, 0.15, 2.3) };
  else { const w = rnd(s); s.plan = { t: -0.06 + rnd(s) * 0.12, z: w < 0.12 ? 0 : (w < 0.56 ? -1 : 1) * lerp(1.5, 3, rnd(s)) * (s.scale ?? 1), y: lerp(0.3, 1.9, rnd(s)) }; }
}

// --- The dive -------------------------------------------------------------------------------------
const diveTime = (lv, d, free) => 0.13 + d / (lv.dive * (free ? HEAVY : 1));
const ARMS = 1.2; // from the hips to the hands at full stretch

const yours = (s) => ({ dive: isFree(s) ? LEVELS[s.difficulty].spring : 8.4 });
// You choose where; on easy and medium your goalkeeper holds an early dive until it will meet the ball. On hard you time it too.
const goodTime = (s, to) => (!LEVELS[s.difficulty].patient ? -9 : s.shot.at.t - diveTime(yours(s), Math.abs(to.z - s.players[s.keeper].z)) - 0.08);

// What a person asked their goalkeeper to do. Until it is time to dive they step across towards that side, so that it is
// plain the choice was heard, and another choice can still be made. Also used in matches, see duel.js.
const EARLIEST = -0.65, STEP = 1.5, AWAY = 0.5; // the first moment they may go, in seconds from the strike, the pace of the steps in m/s, and how far they take you: a full dive covers more than standing there
export const patient = (s) => !!LEVELS[s.difficulty].patient;
export const gone = (s, asked) => !!s.dive || (!!asked && s.shot.t > EARLIEST);
export function goFor(s, to) {
  if (s.shot.t <= EARLIEST) return; if (s.shot.t >= goodTime(s, to)) return startDive(s, to, true);
  const g = s.players[s.keeper], d = clamp(clamp(to.z, -3.75, 3.75), s.home - AWAY, s.home + AWAY) - g.z, v = Math.sign(d) * Math.min(STEP, Math.abs(d) / DT); g.z += v * DT; g.vz = v;
}

export function startDive(s, to, mine) {
  const g = s.players[s.keeper], lv = LEVELS[s.difficulty], z = clamp(to.z, -3.75, 3.75), y = clamp(to.y, 0.12, 2.5), d = z - g.z, D = Math.abs(d), dir = Math.sign(d) || 1;
  const T = Math.max(0.17, mine ? diveTime(yours(s), D) : diveTime(lv, D, isFree(s))), stand = D < 0.6;
  s.dive = { t: 0, T, z0: g.z, z, y, dir, stand, move: stand ? d : dir * Math.max(0, D - ARMS), mine };
  g.act = stand ? { type: y > 1.35 ? 'ready' : 'block', t: 0, dur: 1.3, lock: true, low: y < 0.8 } : { type: 'dive', t: 0, dur: 1.25, lock: true, dir, high: clamp((y - 0.3) / 1.7, 0, 1), reach: D, y };
}

// The goalkeeper's body as a line from the trailing leg to the hands.
export function bodyLine(s) {
  const g = s.players[s.keeper], d = s.dive, tall = g.height / 185;
  if (!d) return [{ z: g.z, y: 0.15 }, { z: g.z, y: 1.75 * tall }];
  const u = clamp(d.t / d.T, 0, 1), e = u * u * (3 - 2 * u), fall = clamp((d.t - d.T - 0.1) / 0.35, 0, 1);
  if (d.stand) return [{ z: g.z, y: 0.15 }, { z: lerp(d.z0, d.z, e), y: lerp(1.5, Math.max(1.5, d.y), e) }];
  const y = lerp(lerp(1.1, d.y, e), 0.25, fall), hip = lerp(lerp(0.9, 0.3 + d.y * 0.42, e), 0.25, fall);
  return [{ z: g.z - d.dir * 0.65 * e, y: hip * lerp(0.4, 0.8, e) }, { z: lerp(d.z0, d.z, e), y }];
}
export const gapTo = (z, y, [a, b]) => { const dz = b.z - a.z, dy = b.y - a.y, t = clamp(((z - a.z) * dz + (y - a.y) * dy) / (dz * dz + dy * dy || 1), 0, 1); return hyp(z - a.z - dz * t, y - a.y - dy * t); };

export function moveKeeper(s) {
  const g = s.players[s.keeper], d = s.dive; if (!d) return;
  d.t += DT; const u = clamp(d.t / d.T, 0, 1), old = g.z, e = u * u * (3 - 2 * u);
  g.z = d.z0 + d.move * e + (d.stand ? 0 : d.dir * 0.25 * clamp((d.t - d.T) / 0.5, 0, 1)); g.vz = (g.z - old) / DT;
  if (g.act?.type === 'dive') { g.act.t = d.t < d.T ? 0.3 * u : 0.3 + (d.t - d.T); if (g.act.t >= g.act.dur) g.act.t = g.act.dur; } else if (g.act?.lock) g.act.t += DT;
}

// --- What came of it --------------------------------------------------------------------------------
function settle(s, how) {
  const ok = how === 'goal', k = s.players[s.kicker];
  s.kicks[s.turn].push({ ok, how, by: s.kicker, id: k.id });
  if (ok) { s.score[s.turn]++; s.scorers.push({ team: s.turn, by: s.kicker, id: k.id, own: false, assist: -1, minute: 0 }); }
  s.sides[s.turn] = clamp(s.sides[s.turn] * 0.6 + Math.sign(s.shot.z), -3, 3);
  s.winner = s.practice ? -1 : decided(s); s.phase = ok ? 'goal' : 'dead'; s.phaseT = 0; s.shot.how = how;
  s.events.push({ type: 'so_result', how, p: s.kicker, k: s.keeper, team: s.turn, winner: s.winner, score: [...s.score] });
}

// Who has won, or -1. Best of five first; after that the first kick apart settles it.
export function decided(s) {
  const n = s.kicks.map((k) => k.length), left = n.map((x) => Math.max(0, BEST_OF - x));
  if (n[0] >= BEST_OF && n[1] >= BEST_OF) return n[0] === n[1] && s.score[0] !== s.score[1] ? (s.score[0] > s.score[1] ? 0 : 1) : -1;
  for (const t of [0, 1]) if (s.score[t] > s.score[1 - t] + left[1 - t]) return t;
  return -1;
}
// What this kick could decide: 'win' if a goal wins it, 'must' if a miss loses it.
export function chanceNow(s) {
  const t = s.turn, was = s.kicks[t], after = (ok) => decided({ score: s.score.map((v, i) => v + (ok && i === t ? 1 : 0)), kicks: s.kicks.map((k, i) => (i === t ? [...was, 0] : k)) });
  return after(true) === t ? 'win' : after(false) === 1 - t ? 'must' : null;
}

/**
 * Move on by one tick. inputs[i] belongs to s.humans[i]:
 *   Online, s.hold keeps a kick from starting while someone is away.
 *   kick: { z, y, power, curl, spin, wild } to shoot, arms: true to grow eight arms in goal, cancel: true to call it off again before the strike, dive: { z, y } to dive to that point.
 *   Each is ignored when it is not the time.
 */
export function stepShootout(s, inputs = []) {
  s.events.length = 0; s.tick++; s.phaseT += DT;
  const b = s.ball, k = s.players[s.kicker], g = s.players[s.keeper], of = (t) => inputs[s.humans.indexOf(t)] ?? {};
  for (const p of s.players) if (p !== g && p.act && (p.act.t += DT) >= p.act.dur) p.act = null;

  if (s.wild) tumble(s);
  if (s.wild && of(1 - s.turn).arms && s.octo[1 - s.turn] > 0 && !s.dive && s.phase !== 'goal' && s.phase !== 'dead') s.arms = true;
  const dive = !s.arms && human(s, 1 - s.turn) && of(1 - s.turn).dive;
  if (s.phase === 'set') {
    if (dive && patient(s)) s.asked = dive;
    if (s.hold) { s.phaseT = 0; return s; }
    if (human(s, s.turn)) { const kick = of(s.turn).kick; if (kick) startRun(s, kick); else if (s.phaseT > (s.people ? PATIENCE : 45) && !s.practice) startRun(s, { z: rndN(s) * 2, y: 0.8, power: 0.3, curl: 0 }); }
    else if (s.phaseT > 1.9) startRun(s, kickerIdea(s));
    return s;
  }
  if (s.phase === 'full') return s;

  if (of(s.turn).cancel && canCallOff(s)) { callOff(s); return s; }
  s.shot.t += DT; if (!s.dive) g.vz = 0;
  if (s.phase === 'run') {
    // Speed up into the ball, and turn to face the goal at the end.
    const u = clamp(s.phaseT / RUN, 0, 1), e = Math.pow(u, 1.7), f = s.from, x = lerp(f.x, f.px, e), z = lerp(f.z, f.pz, e);
    k.vx = (x - k.x) / DT; k.vz = (z - k.z) / DT; k.x = x; k.z = z;
    turnTo(k, u < 0.7 ? Math.atan2(b.x - f.x, b.z - f.z) : Math.atan2(GOAL - b.x, s.shot.z * 1.3 - b.z), 9);
    if (!k.act && s.phaseT >= RUN - HIT) k.act = { type: 'shot', t: 0, dur: HIT + 0.42, hit: HIT, power: 0.4 + s.shot.power * 0.6 };
    if (u >= 1) {
      Object.assign(b, s.shot.v, s.shot.spun); s.phase = 'play'; s.phaseT = 0; b.shot = { by: k.i, team: k.team, t: 0 };
      for (const i of s.wall) s.players[i].act = { type: 'header', t: 0, dur: 0.62 };
      s.events.push({ type: 'shot', p: k.i, power: s.shot.power, header: false, dist: GOAL - b.x, style: Math.abs(s.shot.bend) > 0.4 ? 'curl' : null, spin: s.shot.spin });
      if (s.shot.wild) s.events.push({ type: 'power', kind: s.shot.wild, p: k.i });
    }
  } else { k.vx *= 0.9; k.vz *= 0.9; k.x += k.vx * DT; k.z += k.vz * DT; }

  // The goalkeeper gets one dive.
  if (s.arms) { if (!g.octo && s.shot.t > -WILD.octo.early) growArms(s, g); }
  else if (!s.dive && (s.phase === 'play' || s.phase === 'run') && g.act?.type !== 'flung') {
    if (human(s, 1 - s.turn)) { if (dive) s.asked = dive; if (s.asked) goFor(s, s.asked); } else if (s.plan && s.shot.t >= s.plan.t) startDive(s, s.plan, false);
  }
  moveKeeper(s);
  if (s.phase === 'run') return s;

  const prev = { x: b.x, y: b.y, z: b.z }, flew = !!b.fly;
  if (b.held) { const l = bodyLine(s)[1]; if (g.octo) { b.x = lerp(b.x, g.x - 0.4, 0.14); b.z = lerp(b.z, l.z, 0.14); b.y = lerp(b.y, Math.max(BALL_R + 0.05, l.y * 0.7), 0.14); } else { b.x = g.x - 0.2; b.z = l.z; b.y = Math.max(BALL_R + 0.05, l.y); } b.vx = b.vy = b.vz = 0; }
  else {
    const hit = flyBall(b, DT); if (hit > 2) s.events.push({ type: 'bounce', power: hit });
    hitFrame(s, prev);
  }
  if (s.phase === 'play') {
    if (flew) plough(s, prev);
    const w = !flew && meetsWall(s, b), lv = LEVELS[s.difficulty];
    if (w) { b.kn = 0; b.vx *= -0.28; b.vz = b.vz * 0.4 + rndN(s) * 3; b.vy = 1 + rnd(s) * 2; b.sy = 0; s.events.push({ type: 'block', p: w.i }); return settle(s, 'wall'), s; }
    if (!flew && prev.x < g.x && b.x >= g.x) {
      const u = (g.x - prev.x) / (b.x - prev.x), z = lerp(prev.z, b.z, u), y = lerp(prev.y, b.y, u), mine = human(s, 1 - s.turn), arms = !!g.octo && armsReach(g, prev, b, 1), gap = arms ? -1 : gapTo(z, y, bodyLine(s)), near = s.dive ? (mine ? lv.hands : lv.reach) : 0.3;
      if (gap < near) {
        const pace = hyp(b.vx, b.vz), hold = arms || (gap < near * 0.55 && pace < 25 && rnd(s) < 0.75); if (arms) usedArms(s, g);
        s.events.push({ type: 'save', p: g.i, held: hold, shot: true, power: pace });
        if (hold) { b.held = true; b.owner = g.i; if (!arms) b.x = g.x - 0.2; } else { const out = s.dive?.dir ?? (z < g.z ? -1 : 1); Object.assign(b, { x: g.x - 0.05, y, z, vx: -(1.5 + rnd(s) * 3), vz: out * (4.5 + rnd(s) * 4), vy: 1.5 + rnd(s) * 2.5, sx: 0, sy: 0, sz: 0, kn: 0 }); }
        s.shot.post = false; return settle(s, 'save'), s;
      }
    }
    if (s.events.some((e) => e.type === 'post')) s.shot.post = true;
    if (b.x > GOAL + BALL_R && Math.abs(b.z) < PITCH.goalW / 2 && b.y < PITCH.goalH) {
      settle(s, 'goal'); k.act = { type: 'celebrate', t: 0, dur: 4.4, lock: false };
      s.events.push({ type: 'goal', team: s.turn, p: k.i, own: false, assist: -1, score: [...s.score], dist: 0 });
    } else if (b.x > GOAL + BALL_R || (s.shot.post && s.phaseT > s.shot.T + 0.45) || (s.phaseT > 3 && !b.fly)) {
      if (!s.shot.post) s.events.push({ type: 'miss', p: k.i, close: Math.abs(b.z) < PITCH.goalW / 2 + 1.2 && b.y < PITCH.goalH + 1 });
      settle(s, s.shot.post ? 'post' : 'miss');
    }
    return s;
  }
  // Aftermath: a goalkeeper who saved it gets up and celebrates.
  if (s.shot.how === 'save' && s.phaseT > 1.15 && !s.shot.up) { s.shot.up = true; g.act = b.held ? null : { type: 'celebrate', t: 0, dur: 4, lock: false }; s.dive = null; g.vz = 0; } // or stands there holding it
  if (g.act?.type === 'celebrate') g.act.t += DT;
  if (s.phaseT > (s.practice ? 2 : s.phase === 'goal' ? 3.9 : s.winner >= 0 ? 3.4 : 2.9)) {
    if (s.winner >= 0) { s.phase = 'full'; s.phaseT = 0; s.events.push({ type: 'full', score: [...s.score], winner: s.winner }); return s; }
    s.turn = !s.practice && s.kicks[0].length > s.kicks[1].length ? 1 : 0; setUp(s);
  }
  return s;
}
// Whoever has been bowled over rolls to a stop, and the arms go back in.
function tumble(s) {
  for (const p of s.players) {
    if (p.octo && (p.octo.t += DT) > WILD.octo.time) p.octo = null;
    if (p.act?.type !== 'flung') continue;
    if (p.i === s.keeper) { s.dive = null; if ((p.act.t += DT) >= p.act.dur) { p.act = null; p.vx = p.vz = 0; continue; } } // the others are counted with everyone's movements
    const k = p.act.t < 0.45 ? 0.975 : 0.88; p.vx *= k; p.vz *= k; p.x = Math.min(p.x + p.vx * DT, GOAL + 1.2); p.z += p.vz * DT;
  }
}
// The point the computer is aiming at, once the difficulty lets you see it. Null otherwise.
export function tellOf(s) {
  const { tell: early, flash = 9 } = LEVELS[s.difficulty], at = s.shot?.at; if (early == null || !at || !(s.phase === 'run' || s.phase === 'play')) return null;
  const from = isFree(s) ? at.t * (0.4 - early) : -early; // a free kick flies long enough to follow with the eye
  return s.shot.t < from || s.shot.t > from + flash ? null : { z: at.z, y: at.y, left: clamp((at.t - s.shot.t) / (at.t - from), 0, 1) };
}
