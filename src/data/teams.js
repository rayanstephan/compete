// Loads teams and turns a squad entry into a player the match and the renderer can use.
// The facts live in /data/*.json. This file only fills the gaps (ratings, looks, line-ups).
import { FORMATIONS } from '../sim/index.js';

const url = (f) => new URL('../../data/' + f, import.meta.url);
const cache = {};
const get = (f) => (cache[f] ??= fetch(url(f)).then((r) => { if (!r.ok) throw new Error(`${f}: ${r.status}`); return r.json(); })
  .catch((e) => { delete cache[f]; throw e; }));

export const loadIndex = () => get('index.json');
export async function loadLeague(id) {
  const [league, ratings, looks] = await Promise.all([get(`leagues/${id}.json`), get('ratings.json'), get('looks.json')]), faces = await get(`faces/${id}.json`).catch(() => ({}));
  if (!league.ready) {
    for (const t of league.teams) {
      t.league = league.id;
      for (const k of Object.values(t.kits)) k.club = { id: t.id, badge: t.badge }; // whose logo goes on the shirt
      t.strength = ratings.teams[t.id] ?? ratings.leagueBase[league.id] ?? 72;
      t.squad = t.squad.map((p) => ({ ...finish(p, t, ratings, looks, faces[t.id]?.[p.name]), team: t.id }));
    }
    league.ready = true;
  }
  return league;
}
export async function loadTeam(leagueId, teamId) {
  const l = await loadLeague(leagueId);
  return l.teams.find((t) => t.id === teamId);
}
// Find a team without knowing its league.
export async function findTeam(teamId) {
  const ix = await loadIndex();
  for (const l of ix.leagues) { const t = (await loadLeague(l.id)).teams.find((x) => x.id === teamId); if (t) return t; }
  return null;
}

// Same player, same made-up numbers, every time.
export function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

export const SKINS = ['#f3d3bd', '#eac0a2', '#dcaa86', '#c68f69', '#a87250', '#86553a', '#663e2a', '#4a2c1f'];
// Players nobody has measured yet get a made-up look: middling skin tones and everyday haircuts, so none stands out.
const TONES = [2, 3, 3, 4, 4, 5, 5, 6], STYLES = ['short', 'short', 'quiff', 'crop', 'crop', 'fade', 'buzz', 'curls', 'wavy', 'swept', 'spiky'];

const SHAPE = { // how each kind of player differs from their overall
  GK: { pac: -30, sho: -45, pas: -12, dri: -25, def: -30, phy: 0, gk: 0 },
  CB: { pac: -6, sho: -32, pas: -10, dri: -14, def: 4, phy: 5 },
  FB: { pac: 5, sho: -20, pas: -3, dri: -3, def: -1, phy: -3 },
  DM: { pac: -7, sho: -13, pas: 1, dri: -3, def: 1, phy: 3 },
  CM: { pac: -4, sho: -6, pas: 3, dri: 1, def: -8, phy: -2 },
  AM: { pac: -1, sho: -1, pas: 3, dri: 4, def: -28, phy: -13 },
  W: { pac: 7, sho: -2, pas: -2, dri: 4, def: -34, phy: -13 },
  ST: { pac: 2, sho: 4, pas: -8, dri: -1, def: -38, phy: 0 },
};
const ROLE = { LB: 'FB', RB: 'FB', DF: 'CB', MF: 'CM', LW: 'W', RW: 'W', FW: 'ST' };

export function makeRatings(overall, role, key) {
  const s = SHAPE[ROLE[role] ?? role] ?? SHAPE.CM, r = {};
  for (const k of ['pac', 'sho', 'pas', 'dri', 'def', 'phy']) r[k] = Math.round(Math.min(97, Math.max(25, overall + s[k] + (hash(key + k) - 0.5) * 8)));
  r.gk = role === 'GK' ? overall : 10;
  return r;
}

// Measured looks of real players (data/faces, made by tools/art/looks.py). Anything missing stays as made up below.
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const real = (f) => ({ ...f, face: f.face && [...f.face].map((c) => (ABC.indexOf(c) - 31.5) / 31.5 * 1.4) });

function finish(p, t, ratings, looks, seen) {
  const key = p.name + t.id;
  const overall = ratings.players[p.name] ?? Math.round(t.strength - 4 + hash(key) * 6 - (p.n > 40 ? 5 : 0));
  const k = looks.players[p.name];
  const skin = k ? k[0] : TONES[Math.floor(hash(key + 'skin') * 8)];
  const look = {
    skin: SKINS[skin - 1],
    hair: k ? k[1] : skin > 4 ? '#120e0c' : ['#1f1510', '#2c1d14', '#4a3322', '#8a6840'][Math.floor(hash(key + 'hair') * 4)],
    style: k ? k[2] : STYLES[Math.floor(hash(key + 'style') * STYLES.length)],
    beard: k ? k[3] : Math.max(0, hash(key + 'beard') - 0.45),
    eyes: skin < 3 && hash(key + 'eyes') < 0.4 ? '#5b7f95' : '#3b2415',
  };
  if (seen) Object.assign(look, real(seen));
  return {
    id: `${t.id}-${p.n}-${p.name}`, n: p.n, name: p.name, shirt: p.shirt, pos: p.pos, role: p.role,
    height: p.height ?? (p.pos === 'GK' ? 190 : 176 + Math.round(hash(key + 'h') * 14)),
    foot: p.foot ?? (/^L/.test(p.role) || ['Lionel Messi', 'Lamine Yamal', 'Bukayo Saka', 'Martin Ødegaard', 'Raphinha', 'Arda Güler'].includes(p.name) ? 'L' : 'R'),
    overall, ratings: makeRatings(overall, p.role, key), look,
  };
}

// Best eleven (or five, or seven) for the formation, with Peter given a place up front if he plays.
export function pickLineup(team, format, star = null) {
  const slots = FORMATIONS[format], left = [...team.squad].sort((a, b) => b.overall - a.overall);
  const wide = (z) => (Math.abs(z) < 0.5 ? 0 : z < 0 ? -1 : 1);
  const fits = (p, s) => {
    let v = p.overall;
    if (p.pos !== s.pos) v -= p.pos === 'GK' || s.pos === 'GK' ? 200 : (p.pos === 'MF') !== (s.pos === 'MF') ? 14 : 40;
    const w = wide(s.z), r = p.role;
    if (s.pos !== 'GK') {
      if (w && ['LB', 'RB', 'LW', 'RW', 'FB', 'W'].includes(r)) v += 6;
      if (!w && ['CB', 'ST', 'DM', 'CM', 'AM'].includes(r)) v += 6;
      if ((w < 0 && r[0] === 'L') || (w > 0 && r[0] === 'R')) v += 2;
    }
    return v;
  };
  const line = slots.map(() => null);
  if (star) {
    // Peter plays wide, so he and the team's centre-forward are both on the pitch.
    let at = slots.findIndex((s) => s.pos === 'FW' && Math.abs(s.z) > 0.3);
    if (at < 0) at = slots.findIndex((s) => s.pos === 'MF' && s.z > 0.3);
    line[at] = star;
  }
  const order = slots.map((s, i) => i).sort((a, b) => ({ GK: 0, FW: 1, DF: 2, MF: 3 })[slots[a].pos] - ({ GK: 0, FW: 1, DF: 2, MF: 3 })[slots[b].pos]);
  for (const i of order) {
    if (line[i]) continue;
    let bi = 0;
    left.forEach((p, k) => { if (fits(p, slots[i]) > fits(left[bi], slots[i])) bi = k; });
    line[i] = left.splice(bi, 1)[0];
  }
  return line;
}

const lum = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
export const colourGap = (a, b) => { const x = lum(a), y = lum(b); return Math.hypot((x[0] - y[0]) * 0.8, x[1] - y[1], (x[2] - y[2]) * 0.7); };
// Away side changes shirt when the two would be hard to tell apart.
export function pickKits(home, away) {
  const h = home.kits.home;
  const mean = (k) => (k.pattern === 'plain' ? [k.shirt] : [k.shirt, k.shirt2]);
  const gap = (k) => Math.min(...mean(h).flatMap((a) => mean(k).map((b) => colourGap(a, b))));
  const own = away.kits.home, alt = away.kits.away;
  if (gap(own) > 105) return [h, own];
  if (gap(alt) >= gap(own)) return [h, alt];
  return [h, own];
}
