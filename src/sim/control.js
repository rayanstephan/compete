import { canCross, fillBox } from './cross.js';
import { ARCADE, DT, HELP, HOLD } from './constants.js';
import { clamp, dist, hyp, wrap } from './util.js';
import { aimAt, dirOf, kickOffMate, pickReceiver } from './kicks.js';
import { orderKick, startTackle } from './actions.js';
import { aimed } from './rules.js';
import { askArms, askDive, callOff, canCallOff, inGoal } from './duel.js';
import { ahead } from './practice.js';
import { SPINS } from './spins.js';
import { SET, openPower, setPower } from './powers.js';

// What one person's device sends each tick. Directions are pitch directions: +x is screen right,
// +z is towards the camera. This small object is also all that online play needs to send.
export const emptyInput = () => ({ x: 0, z: 0, sprint: false, pass: false, through: false, shoot: false, skill: false, cross: false, set: 0 });

export const newController = (team, name = '') => ({
  team, name, player: -1, prev: emptyInput(), charge: -1, key: null, style: null, meant: null, tapT: 9, buffer: null, switchT: 0,
  head: 0, run: 0, from: 0, pace: 0, // heading and speed over the last tenth of a second, and the same at the moment Skill was pressed
});

export const chargeTime = (m) => (m.arcade ? ARCADE.charge : HOLD.full);
// How strong the button being held would be if it were let go now, 0..1. A tap gives 0, or a normal shot.
export function powerOf(m, c) {
  if (c.charge < 0) return 0;
  const k = clamp((c.charge - HOLD.tap) / (chargeTime(m) - HOLD.tap), 0, 1);
  return c.key === 'shoot' ? HOLD.shot + (1 - HOLD.shot) * k : k;
}

// Shoot is still held down as a high ball arrives: meet it with the power so far.
export const holding = (m, c) => (c && !m.arcade && c.key === 'shoot' && c.charge >= 0 && (m.ball.y > 1.25 || m.practice?.feed) ? { type: 'shot', power: powerOf(m, c) } : null);

const setPlayer = (c, i) => { if (c.player !== i) { c.player = i; c.switchT = 0; } };

export function autoSwitch(m, c) {
  const b = m.ball;
  if (m.practice) return setPlayer(c, 0);
  c.switchT += DT;
  const taken = (i) => m.controllers.some((o) => o !== c && o.player === i);
  const mine = (i) => i >= 0 && m.players[i].team === c.team && !taken(i);
  if (inGoal(m, c)) return setPlayer(c, m.duel.k);
  if (mine(b.owner)) return setPlayer(c, b.owner);
  if (b.owner < 0 && mine(b.target)) return setPlayer(c, b.target);
  const cur = m.players[c.player];
  if (!cur || cur.gk || cur.off || cur.team !== c.team) return setPlayer(c, bestDefender(m, c, taken));
  // Loose ball a long way from us: hand over to someone who can reach it.
  if (b.owner < 0 && c.switchT > 0.7) {
    let best = cur;
    for (const p of m.players) if (p.team === c.team && !p.gk && !p.off && !taken(p.i) && p.chase.t < best.chase.t) best = p;
    if (best !== cur && best.chase.t < cur.chase.t - 0.7) setPlayer(c, best.i);
  }
}

function bestDefender(m, c, taken, except = -1) {
  const b = m.ball, d = dirOf(m, c.team);
  let best = -1, bs = 1e9;
  for (const p of m.players) {
    if (p.team !== c.team || p.gk || p.off || p.i === except || taken(p.i)) continue;
    const s = dist(p, { x: b.x + b.vx * 0.3, z: b.z + b.vz * 0.3 }) + ((p.x - b.x) * d > 0 ? 3 : 0) + (p.act?.lock ? 4 : 0);
    if (s < bs) { bs = s; best = p.i; }
  }
  return best;
}

// Read the buttons for one controller and turn them into orders.
export function readController(m, c, inp) {
  const p = m.players[c.player], b = m.ball, was = c.prev, help = HELP[m.difficulty];
  const down = (k) => inp[k] && !was[k], up = (k) => !inp[k] && was[k];
  c.prev = { ...inp }; c.tapT += DT;
  if (c.buffer && (c.buffer.life -= DT) <= 0) c.buffer = null;
  if (!p || (m.phase !== 'play' && m.phase !== 'set')) { c.charge = -1; c.key = null; return; }
  if (m.phase === 'set' && m.restart.taker === p.i && aimed(m.restart)) { c.charge = -1; c.key = null; return lineUp(m, p, inp, down); }
  if (m.duel?.k === p.i && inGoal(m, c)) { c.charge = -1; c.key = null; if (inp.set === 1) askDive(m, unpoint(m, inp)); else if (inp.set === 3) askArms(m); return; }
  const has = b.owner === p.i;
  c.head = wrap(c.head + wrap(p.face - c.head) * 0.12); c.run += (hyp(p.vx, p.vz) - c.run) * 0.12;
  const attacking = m.practice || has || (b.owner < 0 && b.lastTeam === c.team) || (b.owner >= 0 && m.players[b.owner].team === c.team);
  const L = hyp(inp.x, inp.z), aim = L > 0.25 ? { x: inp.x / L, z: inp.z / L } : null;
  const face = { x: Math.sin(p.face), z: Math.cos(p.face) };
  const send = (o) => { if (has) orderKick(m, p, o); else c.buffer = { ...o, life: 0.9 }; };

  const stop = () => { c.charge = -1; c.key = null; };

  // Someone else has the ball now: what was being held no longer means the same thing.
  if (c.charge >= 0 && c.atk !== attacking) stop();
  c.atk = attacking;
  // Buttons pressed while holding Shoot change the kind of shot.
  if (attacking && c.charge >= 0 && c.key === 'shoot') {
    if (down('pass') && has && m.phase === 'play') { stop(); orderKick(m, p, { type: 'skill', kind: 'fake', x: inp.x, z: inp.z }); return; }
    if (down('through')) c.style = 'chip';
    if (down('skill')) c.style = 'curl';
  } else {
    for (const k of ['pass', 'through', 'skill', 'shoot', 'cross']) {
      if (!down(k) || (k === 'cross' && !canCross(m, p))) continue;
      if (!attacking && k === 'pass') {
        const i = bestDefender(m, c, (j) => m.controllers.some((o) => o !== c && o.player === j), p.i);
        if (i >= 0) setPlayer(c, i);
        stop(); return;
      }
      if (attacking && k === 'skill') {
        const twice = c.tapT < 0.32; c.tapT = 0;
        if (!has) continue;
        if (twice) { stop(); orderKick(m, p, { type: 'skill', kind: 'rainbow', x: inp.x, z: inp.z }); return; }
      }
      c.charge = 0; c.key = k; c.style = null; c.from = c.head; c.pace = Math.max(c.run, hyp(p.vx, p.vz));
    }
  }
  if (canCross(m, p)) fillBox(m, p);
  if (c.charge < 0) return;
  c.charge += DT;
  if (inp[c.key]) return; // still holding: it goes when they let go
  const key = c.key, power = powerOf(m, c);
  stop();
  if (!attacking) return startTackle(m, p, key !== 'shoot' || (m.arcade && inp.sprint), power);
  if (key === 'cross') return has ? orderKick(m, p, { type: 'pass', cross: true, power, err: 0.7 }) : undefined;
  if (key === 'skill') return has ? orderKick(m, p, { type: 'skill', x: inp.x, z: inp.z, power, from: c.from, pace: c.pace }) : undefined;
  if (key === 'shoot' && !(m.phase === 'set' && b.held)) {
    // From your own half a "shot" is a long clearance. A keeper kicks long too.
    const far = !m.arcade && hyp((dirOf(m, c.team) * m.pitch.length) / 2 - p.x, p.z) > m.pitch.length * 0.55;
    return send(far || p.gk ? { type: 'clear', power: (power - HOLD.shot) / (1 - HOLD.shot) } : { type: 'shot', power, ...(m.wild ? { wild: openPower(power, c.style) } : {}), style: c.style, aimZ: aim ? clamp(aim.z * 1.5, -1, 1) || null : null, err: help.shot });
  }
  // From a kick-off a pass always finds a teammate, wherever the stick points.
  if (m.phase === 'set' && m.restart.type === 'kickoff') return send({ type: 'pass', to: kickOffMate(m, p, aim, power).i, power: power * 0.5, sure: true });
  if (m.practice) return send({ type: 'pass', to: ahead(p, aim ?? face, key === 'through', power), power, lob: key === 'through', aim: has ? aim ?? face : null, bend: 0, err: 0.7 });
  // A pass or a throw. Shoot at a throw-in throws it too.
  const through = key === 'through', q = pickReceiver(m, p, aim ?? (has ? face : null), through, power);
  if (q) send({ type: 'pass', to: q.i, power, ...(!through ? {} : m.arcade ? { lob: true } : { through: true }), aim: has ? aim : null, bend: help.aim, err: 0.7 });
}

// --- Free kicks at goal and penalties. The person's device works out the whole kick, or the dive (src/kick-controls.js),
// and sends it as a few ticks of ordinary controls with `set` on them, so it travels online like everything else.
const kindOf = (m) => (m.restart?.type === 'penalty' ? 'pens' : 'free');
//   set 1: a point on the goal line    2: bend and power    3: the spin and any power (powers.js), and go. In goal: grow eight arms.   1 during the run-up calls the kick off
const WIDE = 0.8, HIGH = 0.75; // how far outside the goal a point can be, as shares of its width and height
const point = (m, { z, y }) => ({ ...emptyInput(), set: 1, x: clamp(z / (m.pitch.goalW * WIDE), -1, 1), z: clamp(y / (m.pitch.goalH * HIGH) - 1, -1, 1) });
const unpoint = (m, i) => ({ z: i.x * m.pitch.goalW * WIDE, y: (i.z + 1) * m.pitch.goalH * HIGH });
export const kickInputs = (m, k) => [point(m, k), { ...emptyInput(), set: 2, x: k.curl, z: k.power * 2 - 1 }, { ...emptyInput(), set: 3, x: Math.max(0, SPINS.findIndex((s) => s.id === k.spin)) / 10, z: Math.max(0, SET[kindOf(m)].indexOf(k.wild) + 1) / 10 }];
export const armsInputs = () => [{ ...emptyInput(), set: 3 }];
export const cancelInputs = () => [{ ...emptyInput(), set: 1 }];
export const diveInputs = (m, to) => [point(m, to)];

function lineUp(m, p, inp, down) {
  const r = m.restart, a = r.aim;
  if (r.go && inp.set === 1 && canCallOff(m)) callOff(m);
  if (r.go || r.ran) return;
  if (inp.set === 1) Object.assign(a, aimAt(m, unpoint(m, inp)));
  else if (inp.set === 2) { a.bend = inp.x; a.power = (inp.z + 1) / 2; }
  else if (inp.set === 3) { a.spin = (SPINS[Math.round(inp.x * 10)] ?? SPINS[0]).id; a.wild = m.wild ? setPower(kindOf(m), SET[kindOf(m)][Math.round(inp.z * 10) - 1], a.power) : null; const { power, ...aim } = a; orderKick(m, p, { type: 'shot', power, aim }); }
  else if (down('pass') && r.type !== 'penalty') { const q = pickReceiver(m, p, null, false); if (q) orderKick(m, p, { type: 'pass', to: q.i, err: 0.7 }); }
}
