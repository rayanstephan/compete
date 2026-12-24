// A simple stand-in for a child at the controls plays the computer at each level, to check that Easy is
// winnable and Hard is hard.   node tools/bot-report.mjs easy|medium|hard|extreme [matches] [format] [tweak]
import { createMatch, step, emptyInput, kickInputs, diveInputs, dirOf, DIFFICULTY } from '../src/sim/index.js';
const [difficulty = 'easy', n = 12, format = 5, tweak = '{}'] = process.argv.slice(2);
Object.assign(DIFFICULTY[difficulty], JSON.parse(tweak)); // try out numbers, e.g. '{"press":1}'
const mk = (k) => Array.from({ length: +format }, (_, i) => ({ id: k + i, height: 180, foot: 'R', ratings: { pac: 84, sho: 82, pas: 80, dri: 82, def: 70, phy: 75, gk: i ? 10 : 83 } }));
let w = 0, d = 0, l = 0, gf = 0, ga = 0, sh = [0, 0], on = [0, 0];
const held = [0, 0];
const ref = { 'fouls by you': 0, 'fouls by them': 0, yellow: 0, red: 0, 'free kicks in range': 0, penalties: 0 };
for (let s = 0; s < n; s++) {
  const m = createMatch({ format: +format, difficulty, seed: s * 101 + 7, half: 120, humans: [{ team: 0 }], lineups: [mk('a'), mk('b')] });
  let todo = [], asked = false, inp = emptyInput(), hold = 0, aim = 1, wait = 0, r = 1;
  while (m.phase !== 'full') {
    r = (r * 16807 + 11) % 2147483647; const p = m.players[m.controllers[0].player], b = m.ball;
    if (m.tick % 12 === 0 && p) { // reacts five times a second
      const D = dirOf(m, 0), gx = D * m.pitch.length / 2; inp = emptyInput();
      const near = m.players.filter((q) => q.team === 1).sort((x, y) => Math.hypot(x.x - p.x, x.z - p.z) - Math.hypot(y.x - p.x, y.z - p.z))[0];
      const nd = Math.hypot(near.x - p.x, near.z - p.z), L = Math.hypot(gx - p.x, p.z);
      if (m.phase === 'set' && (m.restart.shot || m.restart.type === 'penalty')) { if (m.restart.team === 0 && m.phaseT > 1 && !todo.length && !m.restart.go && !m.restart.ran) todo = kickInputs(m, { z: (r % 2 ? 1 : -1) * m.pitch.goalW * 0.37, y: 0.5 + (r % 100) / 90, power: 0.5 + (r % 7) / 25, curl: 0, spin: 'straight' }); }
      else if (m.phase === 'set') { inp.x = -D * 0.5; inp.z = -Math.sign(p.z || 1) * 0.6; inp.pass = m.tick % 24 === 0; }
      else if (b.owner === p.i) {
        if (hold > 0 || L < 13) { if (hold === 0) { hold = 2 + (r % 3); aim = r % 2 ? 1 : -1; } inp.x = D * 0.5; inp.z = aim * 0.8; inp.shoot = --hold > 0; }
        else { inp.x = D; inp.z = -Math.sign(p.z) * 0.3 + (nd < 3 && (near.x - p.x) * D > 0 ? -Math.sign(near.z - p.z || 1) * 1.2 : 0); inp.sprint = nd > 2.5; inp.pass = b.held ? p.holdT > 1 && m.tick % 24 === 0 : nd < 1.8 && r % 3 === 0; inp.skill = nd < 2 && r % 5 === 0; }
      } else { hold = 0; const q = m.players[b.owner] ?? b, dx = q.x + (q.vx ?? 0) * 0.3 - p.x, dz = q.z + (q.vz ?? 0) * 0.3 - p.z, k = Math.hypot(dx, dz) || 1; inp.x = dx / k; inp.z = dz / k; inp.sprint = k > 3; inp.shoot = b.owner >= 0 && m.players[b.owner].team === 1 && k < 1.3 && r % 2 === 0; }
    }
    const D = m.duel; if (!D) asked = false; else if (D.at && !asked && D.t > (D.kind === 'pens' ? -0.12 : D.at.t * 0.35)) { asked = true; todo = diveInputs(m, { z: D.at.z + ((r % 100) / 50 - 1) * 1.2, y: D.at.y + ((r % 37) / 18 - 1) * 0.6 }); if (r % 3 === 0 && D.kind === 'pens') todo = diveInputs(m, { z: -D.at.z, y: 1 }); }
    const was = m.phase; step(m, [todo.shift() ?? inp]);
    for (const e of m.events) if (e.type === 'save' && e.shot) held[m.players[e.p].team] += e.held; else if (e.type === 'foul') ref[m.players[e.p].team ? 'fouls by them' : 'fouls by you']++; else if (e.type === 'card') ref[e.colour]++; else if (e.type === 'penalty') ref.penalties++;
    if (was !== 'set' && m.phase === 'set' && m.restart.shot) ref['free kicks in range']++;
  }
  const [a, c] = m.score; gf += a; ga += c; a > c ? w++ : a < c ? l++ : d++; for (const t of [0, 1]) { sh[t] += m.stats[t].shots; on[t] += m.stats[t].onTarget; }
}
console.log(difficulty, format, tweak === '{}' ? '' : tweak, `won ${w} drew ${d} lost ${l}  goals ${(gf / n).toFixed(1)}-${(ga / n).toFixed(1)}  shots ${(sh[0] / n).toFixed(1)}(${(on[0] / n).toFixed(1)})-${(sh[1] / n).toFixed(1)}(${(on[1] / n).toFixed(1)})`);
const pct = (a, b) => `${b ? Math.round((a / b) * 100) : 0}%`;
console.log(`  goalkeepers stop: yours ${pct(on[1] - ga, on[1])} (catch ${pct(held[0], on[1])}), theirs ${pct(on[0] - gf, on[0])} (catch ${pct(held[1], on[0])})`);
console.log('  a match:', Object.entries(ref).map(([k, v]) => `${k} ${(v / n).toFixed(1)}`).join(', '));
