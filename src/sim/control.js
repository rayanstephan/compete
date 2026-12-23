import { DT } from './constants.js';
import { clamp, dist, hyp, rnd } from './util.js';
import { dirOf, pickReceiver } from './kicks.js';
import { orderKick, startTackle } from './actions.js';

// What one person's device sends each tick. Directions are pitch directions: +x is screen right,
// +z is towards the camera. This small object is also all that online play needs to send.
export const emptyInput = () => ({ x: 0, z: 0, sprint: false, pass: false, through: false, shoot: false, skill: false });

export const newController = (team, name = '') => ({
  team, name, player: -1, prev: emptyInput(), charge: -1, buffer: null, switchT: 0,
});

const CHARGE = 0.8; // seconds to full power

const setPlayer = (c, i) => { if (c.player !== i) { c.player = i; c.switchT = 0; } };

export function autoSwitch(m, c) {
  const b = m.ball;
  c.switchT += DT;
  const taken = (i) => m.controllers.some((o) => o !== c && o.player === i);
  const mine = (i) => i >= 0 && m.players[i].team === c.team && !taken(i);
  if (mine(b.owner)) return setPlayer(c, b.owner);
  if (b.owner < 0 && mine(b.target)) return setPlayer(c, b.target);
  const cur = m.players[c.player];
  if (!cur || cur.gk) return setPlayer(c, bestDefender(m, c, taken));
  // Loose ball a long way from us: hand over to someone who can reach it.
  if (b.owner < 0 && c.switchT > 0.7) {
    let best = cur;
    for (const p of m.players) if (p.team === c.team && !p.gk && !taken(p.i) && p.chase.t < best.chase.t) best = p;
    if (best !== cur && best.chase.t < cur.chase.t - 0.7) setPlayer(c, best.i);
  }
}

function bestDefender(m, c, taken, except = -1) {
  const b = m.ball, d = dirOf(m, c.team);
  let best = -1, bs = 1e9;
  for (const p of m.players) {
    if (p.team !== c.team || p.gk || p.i === except || taken(p.i)) continue;
    const s = dist(p, { x: b.x + b.vx * 0.3, z: b.z + b.vz * 0.3 }) + ((p.x - b.x) * d > 0 ? 3 : 0);
    if (s < bs) { bs = s; best = p.i; }
  }
  return best;
}

// Read the buttons for one controller and turn them into orders.
export function readController(m, c, inp) {
  const p = m.players[c.player], b = m.ball, was = c.prev;
  const down = (k) => inp[k] && !was[k], up = (k) => !inp[k] && was[k];
  c.prev = { ...inp };
  if (c.buffer && (c.buffer.life -= DT) <= 0) c.buffer = null;
  if (!p || (m.phase !== 'play' && m.phase !== 'set')) { c.charge = -1; return; }
  const has = b.owner === p.i;
  const attacking = has || (b.owner < 0 && b.lastTeam === c.team) || (b.owner >= 0 && m.players[b.owner].team === c.team);
  const L = hyp(inp.x, inp.z), aim = L > 0.25 ? { x: inp.x / L, z: inp.z / L } : null;
  const face = { x: Math.sin(p.face), z: Math.cos(p.face) };
  const send = (o) => { if (has) orderKick(m, p, o); else c.buffer = { ...o, life: 0.9 }; };

  if (attacking) {
    for (const k of ['pass', 'through']) {
      if (!down(k)) continue;
      const q = pickReceiver(m, p, aim ?? (has ? face : null), k === 'through');
      if (q) send({ type: 'pass', to: q.i, through: k === 'through', err: 0.7 });
    }
    if (down('shoot')) c.charge = 0;
    if (c.charge >= 0) {
      c.charge += DT;
      if (up('shoot') || !inp.shoot || c.charge > CHARGE * 1.3) {
        const power = clamp(c.charge / CHARGE, 0.12, 1);
        c.charge = -1;
        // From your own half a "shot" is a long clearance. A keeper kicks long too.
        const far = hyp((dirOf(m, c.team) * m.pitch.length) / 2 - p.x, p.z) > m.pitch.length * 0.55;
        const forgiving = { easy: 0.55, medium: 0.75, hard: 1 }[m.difficulty];
        send(far || p.gk ? { type: 'clear' } : { type: 'shot', power, aimZ: aim ? clamp(aim.z * 1.5, -1, 1) || null : null, err: forgiving });
      }
    }
    if (down('skill') && has) orderKick(m, p, { type: 'skill', x: inp.x, z: inp.z });
  } else {
    c.charge = -1;
    if (down('pass')) {
      const i = bestDefender(m, c, (j) => m.controllers.some((o) => o !== c && o.player === j), p.i);
      if (i >= 0) setPlayer(c, i);
    } else if (down('shoot')) startTackle(m, p, false);
    else if (down('through') || down('skill')) startTackle(m, p, true);
  }
}

export const CHARGE_TIME = CHARGE;
