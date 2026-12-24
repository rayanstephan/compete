// How hard is the shootout? Plays many kicks with a stand-in for a ten-year-old who is good at games.
//   node tools/shootout-report.mjs [kicks] [spin]      spin: an id from src/sim/spins.js, or 'each' to compare them
import { SHOOTOUT_LEVELS, SPINS, createShootout, stepShootout } from '../src/sim/index.js';
const N = +(process.argv[2] ?? 600), side = (k, gk) => Array.from({ length: 6 }, (_, i) => ({ id: k + i, height: 180, foot: 'R', ratings: { pac: 80, sho: 84, pas: 80, dri: 80, def: 70, phy: 75, gk: i ? 10 : gk } }));
const gauss = () => Math.sqrt(-2 * Math.log(Math.random() || 1e-9)) * Math.cos(6.283 * Math.random());
const pick = process.argv[3], spins = pick === 'each' ? SPINS.map((s) => s.id) : [pick];
for (const kind of ['pens', 'free']) for (const spin of spins) for (const difficulty of ['easy', 'medium', 'hard', 'extreme']) {
  const got = [{}, {}], n = [0, 0]; let wins = 0, games = 0, seed = 1;
  while (n[0] + n[1] < N * 2) {
    const s = createShootout({ kind, difficulty, seed: seed++, humans: [0], lineups: [side('a', 82), side('b', 82)] }); let react = 0;
    while (s.phase !== 'full') {
      const i = {};
      if (s.phase === 'set' && s.turn === 0 && s.phaseT > 0.5) { const z = (Math.random() < 0.5 ? -1 : 1) * (2.7 + gauss() * 0.35); i.kick = { z, y: 0.9 + Math.random() * 0.9, power: 0.55 + Math.random() * 0.25, curl: kind === 'free' && !spin ? Math.sign(z) * 0.6 : 0, spin }; react = 0; }
      if (s.turn === 1 && s.shot && !s.dive && !s.asked) {
        // Free kick: goes when it looks about half a second away. Penalty: reacts to the marker, or on hard picks a side from the run-up, and more often the right one if the marker flashes up.
        const { t, at } = s.shot, blur = difficulty in { hard: 1, extreme: 1 } ? 0.45 : 0.3, tell = SHOOTOUT_LEVELS[difficulty].tell ?? 0; react ||= 0.36 + Math.random() * 0.16;
        if (kind === 'pens' && difficulty in { hard: 1, extreme: 1 }) { if (t > -0.05) { i.dive = { z: (Math.random() < (tell ? 0.75 : 0.62) ? 1 : -1) * Math.sign(at.z) * 2.3, y: 0.4 + Math.random() * 1.1 }; react = 0; } }
        else if (t > (kind === 'free' ? difficulty in { hard: 1, extreme: 1 } ? Math.max(react, at.t - 0.5 + gauss() * 0.09) : react + (0.4 - tell) * at.t : react - tell)) { i.dive = { z: at.z + gauss() * blur, y: at.y + gauss() * blur }; react = 0; }
      }
      stepShootout(s, [i]);
      for (const e of s.events) if (e.type === 'so_result') { got[e.team][e.how] = (got[e.team][e.how] ?? 0) + 1; n[e.team]++; }
    }
    games++; wins += s.winner === 0;
  }
  const show = (t) => Object.entries(got[t]).map(([k, v]) => `${k} ${Math.round((v / n[t]) * 100)}%`).join(', ');
  console.log(`${kind} ${difficulty}${spin ? ' ' + spin : ''}: wins ${Math.round((wins / games) * 100)}% | your kicks: ${show(0)} | their kicks: ${show(1)}`);
}
