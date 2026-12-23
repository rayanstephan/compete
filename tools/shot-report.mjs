// How forgiving is shooting? One unpressured player shoots from spots inside 16 m at each difficulty.
//   node tools/shot-report.mjs [shots] [format]
import { createMatch, step, emptyInput } from '../src/sim/index.js';
const [n = 300, format = 11] = process.argv.slice(2).map(Number);
const mk = (k) => Array.from({ length: format }, (_, i) => ({ id: k + i, height: 180, foot: 'R', ratings: { pac: 80, sho: 80, pas: 80, dri: 80, def: 70, phy: 75, gk: i ? 10 : 83 } }));
for (const difficulty of ['easy', 'medium', 'hard']) {
  let on = 0, goals = 0;
  for (let s = 0; s < n; s++) {
    const m = createMatch({ format, difficulty, seed: s * 31 + 5, half: 60, humans: [{ team: 0 }], lineups: [mk('a'), mk('b')] }), X = m.pitch.length / 2, p = m.players[format - 1];
    m.phase = 'play'; m.restart = null;
    m.players.forEach((q) => { if (!q.gk && q !== p) { q.x = -X + 5 + q.i * 0.7; q.z = q.i - format; } });
    const L = 8 + (s % 9), a = ((s % 7) - 3) * 0.2; Object.assign(p, { x: X - Math.cos(a) * L, z: Math.sin(a) * L, face: Math.PI / 2 }); Object.assign(m.ball, { x: p.x + 0.4, z: p.z, owner: p.i, last: p.i, lastTeam: 0 });
    const hold = 14 + (s % 5) * 5;
    for (let i = 0; i < 170 && m.phase === 'play'; i++) step(m, [{ ...emptyInput(), x: 0.6, z: s % 2 ? 0.7 : -0.7, shoot: i > 3 && i < 3 + (m.arcade ? hold * 0.6 : hold) }]);
    on += m.stats[0].onTarget > 0; goals += m.score[0];
  }
  console.log(difficulty, format, `on target ${Math.round((on / n) * 100)}%  goals ${Math.round((goals / n) * 100)}%`);
}
