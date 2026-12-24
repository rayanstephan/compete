import { ARCADE, DT, HELP, SETKICK } from './constants.js';
import { clamp, dist, hyp } from './util.js';
import { dirOf, pickReceiver } from './kicks.js';
import { orderKick, startTackle } from './actions.js';
import { aimed } from './rules.js';
import { ahead } from './practice.js';
import { SPINS } from './spins.js';

// What one person's device sends each tick. Directions are pitch directions: +x is screen right,
// +z is towards the camera. This small object is also all that online play needs to send.
export const emptyInput = () => ({ x: 0, z: 0, sprint: false, pass: false, through: false, shoot: false, skill: false });

export const newController = (team, name = '') => ({
  team, name, player: -1, prev: emptyInput(), charge: -1, style: null, tapT: 9, buffer: null, switchT: 0,
});

const CHARGE = 0.8; // seconds to full power
export const chargeTime = (m) => (m.arcade ? ARCADE.charge : CHARGE);

const setPlayer = (c, i) => { if (c.player !== i) { c.player = i; c.switchT = 0; } };

export function autoSwitch(m, c) {
  const b = m.ball;
  c.switchT += DT;
  const taken = (i) => m.controllers.some((o) => o !== c && o.player === i);
  const mine = (i) => i >= 0 && m.players[i].team === c.team && !taken(i);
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
  if (!p || (m.phase !== 'play' && m.phase !== 'set')) { c.charge = -1; return; }
  if (m.phase === 'set' && m.restart.taker === p.i && aimed(m.restart)) return lineUp(m, c, p, inp, down);
  const has = b.owner === p.i;
  const attacking = m.practice || has || (b.owner < 0 && b.lastTeam === c.team) || (b.owner >= 0 && m.players[b.owner].team === c.team);
  const L = hyp(inp.x, inp.z), aim = L > 0.25 ? { x: inp.x / L, z: inp.z / L } : null;
  const face = { x: Math.sin(p.face), z: Math.cos(p.face) };
  const send = (o) => { if (has) orderKick(m, p, o); else c.buffer = { ...o, life: 0.9 }; };

  if (attacking) {
    if (c.charge >= 0) {
      // Buttons pressed while holding Shoot change the kind of shot.
      if (down('pass') && has && m.phase === 'play') { c.charge = -1; orderKick(m, p, { type: 'skill', kind: 'fake', x: inp.x, z: inp.z }); return; }
      if (down('through')) c.style = 'chip';
      if (down('skill')) c.style = 'curl';
    } else {
      for (const k of ['pass', 'through']) {
        if (!down(k)) continue;
        const solo = m.practice && ahead(m, p, aim ?? face, k === 'through'), q = solo || pickReceiver(m, p, aim ?? (has ? face : null), k === 'through');
        const kind = k === 'pass' ? {} : m.arcade || solo ? { lob: true } : { through: true };
        if (q) send({ type: 'pass', to: solo || q.i, ...kind, aim: has ? aim : null, bend: solo ? 0 : help.aim, err: 0.7 });
      }
      if (down('skill') && has) {
        orderKick(m, p, { type: 'skill', kind: c.tapT < 0.32 ? 'rainbow' : null, x: inp.x, z: inp.z });
        c.tapT = 0;
      }
    }
    if (down('shoot')) { c.charge = 0; c.style = null; }
    if (c.charge >= 0) {
      c.charge += DT;
      const full = chargeTime(m);
      if (up('shoot') || !inp.shoot || c.charge > full * 1.3) {
        const power = clamp(c.charge / full, 0.12, 1);
        c.charge = -1;
        // From your own half a "shot" is a long clearance. A keeper kicks long too.
        const far = !m.arcade && hyp((dirOf(m, c.team) * m.pitch.length) / 2 - p.x, p.z) > m.pitch.length * 0.55;
        send(far || p.gk ? { type: 'clear' } : { type: 'shot', power, style: c.style, aimZ: aim ? clamp(aim.z * 1.5, -1, 1) || null : null, err: help.shot });
      }
    }
  } else {
    c.charge = -1;
    if (down('pass')) {
      const i = bestDefender(m, c, (j) => m.controllers.some((o) => o !== c && o.player === j), p.i);
      if (i >= 0) setPlayer(c, i);
    } else if (down('shoot')) startTackle(m, p, m.arcade && inp.sprint);
    else if (down('through') || down('skill')) startTackle(m, p, true);
  }
}

// How hard a lined-up kick would be if Shoot were let go now.
export const strengthOf = (c) => (c.charge < 0 ? 0 : clamp(c.charge / SETKICK.charge, 0.05, 1));

// A free kick at goal or a penalty, seen from behind the ball: right on the stick is right along the goal,
// up is higher. Skill steps through the spins. Holding Shoot sets the strength, and the stick then bends it more.
function lineUp(m, c, p, inp, down) {
  const r = m.restart, a = r.aim, d = dirOf(m, p.team);
  if (r.go || r.ran) { c.charge = -1; return; }
  if (c.charge < 0) {
    a.side = clamp(a.side + inp.x * d * SETKICK.aim * DT, -1, 1);
    a.up = clamp(a.up - inp.z * SETKICK.aim * DT, 0, 1);
    a.bend = 0;
    if (down('skill')) a.spin = SPINS[(SPINS.findIndex((s) => s.id === a.spin) + 1) % SPINS.length].id;
    if (down('shoot')) c.charge = 0;
    else if ((down('pass') || down('through')) && r.type !== 'penalty') {
      const q = pickReceiver(m, p, null, false);
      if (q) orderKick(m, p, { type: 'pass', to: q.i, err: 0.7 });
    }
    return;
  }
  c.charge += DT;
  a.bend += (inp.x * d - a.bend) * 0.14;
  if (inp.shoot && c.charge <= SETKICK.charge * 1.3) return;
  orderKick(m, p, { type: 'shot', power: strengthOf(c), aim: { ...a } });
  c.charge = -1;
}
