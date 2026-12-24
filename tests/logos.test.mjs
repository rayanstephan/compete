import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const at = (p) => new URL('../' + p, import.meta.url), json = (p) => JSON.parse(readFileSync(at(p)));
const teams = json('data/index.json').leagues.flatMap((l) => json(`data/leagues/${l.id}.json`).teams);

test('logos: every logo belongs to a team and has its source written down', () => {
  const ids = new Set(teams.map((t) => t.id)), sources = readFileSync(at('logos/SOURCES.md'), 'utf8');
  for (const f of readdirSync(at('logos')).filter((n) => n.endsWith('.webp'))) { assert.ok(ids.has(f.slice(0, -5)), `${f} matches no team`); assert.ok(sources.includes(`| ${f} |`), `${f} has no source`); }
});
