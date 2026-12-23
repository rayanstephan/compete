// Turns the researched teams.json into the files the game loads. Only needed to bring in a whole
// new set of squads: small changes are made straight in data/leagues/*.json.
//   node tools/import-teams.mjs path/to/teams.json
import fs from 'node:fs';
const src = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const out = new URL('../data/', import.meta.url).pathname;
fs.mkdirSync(out + 'leagues', { recursive: true });
const FIRST = ['real-madrid', 'barcelona', 'manchester-city', 'arsenal', 'manchester-united', 'paris-saint-germain', 'al-nassr', 'juventus', 'inter-miami'];
const kit = (k) => ({ shirt: k?.shirt ?? '#FFFFFF', shirt2: k?.shirt2 ?? k?.shirt ?? '#FFFFFF', pattern: k?.pattern ?? 'plain', sleeves: k?.sleeves ?? k?.shirt ?? '#FFFFFF', shorts: k?.shorts ?? '#FFFFFF', socks: k?.socks ?? '#FFFFFF', number: k?.number ?? '#14213D' });
const index = [];
for (const l of src.leagues) {
  const teams = l.teams.map((t) => ({
    id: t.id, name: t.name, short: t.short,
    kits: { home: kit(t.kits?.home), away: kit(t.kits?.away) },
    squad: t.squad.map((p) => ({ n: p.n, name: p.name, shirt: p.shirtName ?? p.name.split(' ').pop().toUpperCase(), pos: p.pos, role: p.role ?? p.pos, ...(p.height ? { height: p.height } : {}) })),
  }));
  const line = (o) => JSON.stringify(o);
  const body = teams.map((t) => `  {\n    "id": ${line(t.id)}, "name": ${line(t.name)}, "short": ${line(t.short)},\n    "kits": {\n      "home": ${line(t.kits.home)},\n      "away": ${line(t.kits.away)}\n    },\n    "squad": [\n${t.squad.map((p) => '      ' + line(p)).join(',\n')}\n    ]\n  }`).join(',\n');
  fs.writeFileSync(`${out}leagues/${l.id}.json`, `{\n"id": ${line(l.id)}, "name": ${line(l.name)},\n"teams": [\n${body}\n]\n}\n`);
  index.push({ id: l.id, name: l.name, teams: teams.length });
}
fs.writeFileSync(out + 'index.json', JSON.stringify({ updated: src.about.updated, favourites: FIRST, leagues: index }, null, 1) + '\n');
