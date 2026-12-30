// The screens for choosing: the match-up, the clubs and the players. Looks are in css/pick.css.
import { h, wipe } from './dom.js';
import { badge } from './badge.js';
import { dress } from './kit.js';
import { face, photoCredit } from './faces.js';
import { back, seg, musicButton } from './menus.js';
import { loadIndex, loadLeague, pickLineup } from '../data/teams.js';
import { FORMATIONS, LEVEL_NAMES } from '../sim/index.js';

// The name on the shirt, in ordinary letters: Mbappé, Vini Jr., De Ligt.
const last = (p) => { const l = p.name.split(' ').slice(-1)[0], s = (p.shirt ?? l).toLowerCase(); return p.star ? p.name : s === l.toLowerCase() ? l : s.replace(/(^|[\s.'’-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()); };
const best = (list) => [...list].sort((a, b) => b.overall - a.overall);
const outfield = (list) => list.filter((p) => p.pos !== 'GK');
const WORDS = { GK: 'Goalkeeper', CB: 'Centre back', LB: 'Left back', RB: 'Right back', FB: 'Full back', DM: 'Defensive midfielder', CM: 'Midfielder', AM: 'Attacking midfielder', LW: 'Left winger', RW: 'Right winger', W: 'Winger', ST: 'Striker', DF: 'Defender', MF: 'Midfielder', FW: 'Forward' };

// Three players shoulder to shoulder, the best one in front.
const trio = (app, [a, b, c], kit) => h('span.trio', [b, a, c].filter(Boolean).map((p) => h('span.figure' + (p === a ? '.lead' : ''), face(app, p, kit), h('span.name', last(p)))));
const power = (team) => {
  const l = pickLineup(team, 11), mean = (...pos) => { const v = l.filter((p) => pos.includes(p.pos)); return Math.round(v.reduce((s, p) => s + p.overall, 0) / v.length); };
  return [['Attack', mean('FW')], ['Midfield', mean('MF')], ['Defence', mean('DF', 'GK')]];
};

// Your own player on the team, or the club's real squad only. The choice holds for matches, arcade, the shootout and online rooms.
export const starChoice = (app, name, then) => seg(name, [[true, 'Plays'], [false, 'Sits out']], app.opts.star, (v) => { app.set({ star: v }); then(); });

// Powers for whoever you steer (sim/powers.js). One choice for matches and the shootout, off until someone turns it on.
export const wildChoice = (app) => seg('Ridiculous Mode', [[false, 'Off'], [true, 'On']], app.opts.ridiculous === true, (v) => app.set({ ridiculous: v }));

// Two clubs facing each other, with choices underneath. here: the screen to come back to after picking a club.
export function duel(app, el, here, title, choices) {
  app.duel = here; const side = (t, who, i, stars) => dress(h('button.club-side' + (i ? '.right' : '.left'), { onclick: () => app.go('teams', i), 'aria-label': `${who}: ${t.name}. Change team` },
    h('span.club-head', badge(t, 64), h('span', h('small', who), h('strong', t.name)), h('span.change', 'Change team')), trio(app, stars, t.kits.home)), t.kits.home);
  const [mine, theirs] = app.teams, us = best(outfield(app.lineup(0))), star = us.find((p) => p.star), them = best(outfield(app.lineup(1)));
  wipe(el, h('div.duel',
    h('div.topbar', back(app, 'home'), h('h2', title), musicButton(app)),
    h('div.sides2', side(mine, 'You', 0, star ? [star, ...us.filter((p) => p !== star)] : us), side(theirs, 'Computer', 1, them), h('span.versus-mark', { 'aria-hidden': 'true' }, 'V')),
    h('div.options', choices)));
}

export function setup(app, el) {
  const o = app.opts;
  duel(app, el, 'setup', 'New match', [
      starChoice(app, app.star.name, () => setup(app, el)),
      seg('Style', [['real', 'Realistic'], ['arcade', 'Arcade']], o.mode, (v) => { app.set({ mode: v }); setup(app, el); }),
      o.mode === 'arcade' ? h('div.field.wide', h('label', 'Arcade rules'), h('p.note', 'Three a side plus keepers, inside walls. No fouls. Three goals in a row sets the ball on fire.')) : seg('Players a side', [[5, '5'], [7, '7'], [11, '11']], o.format, (v) => { app.set({ format: v }); setup(app, el); }),
      seg('Match length', [[60, '2 min'], [120, '4 min'], [240, '8 min']], o.half, (v) => app.set({ half: v })),
      seg('Difficulty', Object.entries(LEVEL_NAMES), o.difficulty, (v) => app.set({ difficulty: v })),
      wildChoice(app),
      h('div.go', h('button.mid', { onclick: () => app.go('lineup') }, 'Players'), h('button.big', { onclick: () => app.play() }, 'Kick off'))]);
}

export async function teams(app, el, side) {
  const ix = await loadIndex(), room = app.friends?.room, to = room ? 'room' : app.duel ?? 'setup', now = room ? app.roomSettings().clubs[side] : app.teams[side].id;
  const grid = h('div.clubs', { role: 'group', 'aria-label': 'Clubs' }), tabs = h('div.leagues', { role: 'group', 'aria-label': 'League' }), show = h('section.preview'); let seen = null; const own = !room && !side;
  const choose = (t) => { if (room) app.setRoom({ club: [side, t.id] }); else app.setTeam(side, t); app.go(to); };
  const preview = (t) => {
    seen = t; app.dir = null; const league = ix.leagues.find((l) => l.id === t.league)?.name ?? '';
    for (const b of grid.querySelectorAll('.club')) { const on = b.dataset.id === t.id; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
    wipe(dress(show, t.kits.home), h('div.club-head', badge(t, 64), h('span', h('small', league), h('strong', t.name))), trio(app, [...(own && app.opts.star ? [app.starInfo()] : []), ...best(outfield(t.squad))], t.kits.home),
      h('dl.ratings' + (own ? '.with-star' : ''), power(t).map(([k, v]) => h('div', h('dt', k), h('dd', String(v))))), own && h('div.starpick', starChoice(app, app.star.name, () => preview(t))),
      h('button.big', { onclick: () => choose(t) }, room ? 'Pick this team' : side ? 'Play against them' : 'Play as this team'));
    show.classList.remove('swap'); void show.offsetWidth; show.classList.add('swap');
  };
  const tile = (t) => dress(h('button.club' + (seen?.id === t.id ? '.on' : ''), { onclick: () => preview(t), ondblclick: () => choose(t), 'aria-pressed': String(seen?.id === t.id) }, badge(t, 62), h('span', t.name)), t.kits.home);
  const open = async (id, first) => {
    app.tab = id;
    wipe(tabs, [['fav', 'Favourites'], ...ix.leagues.map((l) => [l.id, l.name])].map(([k, n]) => h('button' + (k === id ? '.on' : ''), { onclick: () => open(k), 'aria-pressed': String(k === id) }, n)));
    tabs.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'center' });
    if (!first) wipe(grid, h('p.note', 'Loading…'));
    try {
      let list;
      if (id === 'fav') { const all = (await Promise.all(ix.leagues.map((l) => loadLeague(l.id)))).flatMap((l) => l.teams); list = ix.favourites.map((f) => all.find((t) => t.id === f)); }
      else list = [...(await loadLeague(id)).teams].sort((a, b) => a.name.localeCompare(b.name));
      if (app.tab !== id) return;
      grid.classList.toggle('few', list.length < 10); wipe(grid, list.map((t) => { const b = tile(t); b.dataset.id = t.id; return b; })); grid.scrollTop = 0;
      const start = list.find((t) => t.id === (first ? now : seen?.id)); if (first && start) preview(start); else if (first) preview(list[0]);
      if (first) grid.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
    } catch { wipe(grid, h('p.note', 'Those teams did not load. Check the internet connection and tap the league again.')); }
  };
  wipe(el, h('div.choose', h('div.topbar', back(app, to), h('h2', room ? 'Choose a team' : side ? 'Choose who to play' : 'Choose your team'), musicButton(app)), tabs, grid, show));
  await open(app.tab ?? 'fav', true);
}

export function lineup(app, el) {
  const f = app.format, team = app.teams[0], kit = team.kits.home, line = app.lineup(0), faces = new Map(); let pick = null;
  const pitch = h('div.pitch'), bench = h('div.reserves'), detail = h('section.profile', { 'aria-live': 'polite' }), note = h('p.note'), say = (t) => { note.textContent = t; };
  const pic = (p) => { if (!faces.has(p.id)) faces.set(p.id, face(app, p, kit)); return faces.get(p.id); };
  const card = (p, at) => { const c = h('button.player' + (p === pick ? '.on' : '') + (p.star ? '.star' : ''), { onclick: () => tap(p), 'aria-pressed': String(p === pick), 'aria-label': `${p.name}, number ${p.n}, ${WORDS[p.role] ?? p.pos}, rated ${p.overall}` }, pic(p), h('b', String(p.overall)), h('span.name', last(p))); if (at) { c.style.setProperty('--x', at.x); c.style.setProperty('--z', at.z); } return c; };
  const about = (p) => {
    const r = p.ratings, rows = p.pos === 'GK' ? [['Saves', r.gk], ['Passing', r.pas], ['Strength', r.phy]] : [['Pace', r.pac], ['Shooting', r.sho], ['Passing', r.pas], ['Dribbling', r.dri], ['Defending', r.def], ['Strength', r.phy]];
    const credit = h('span'); photoCredit(p).then((c) => c && credit.replaceWith(c));
    wipe(detail, face(app, p, kit), h('div.facts', h('span.no', String(p.n)), h('h3', p.name), h('p', `${WORDS[p.role] ?? WORDS[p.pos]}, ${(p.height / 100).toFixed(2)} m`),
      h('dl', rows.map(([k, v]) => h('div', h('dt', k), h('dd', String(v)), h('i', h('i', { style: { width: v + '%' } }))))), credit));
  };
  const tap = (p) => {
    about(p);
    if (!pick || pick === p) pick = pick === p ? null : p;
    else {
      const a = line.indexOf(pick), b = line.indexOf(p);
      if (a < 0 && b < 0) pick = p;
      else {
        const other = a < 0 ? pick : b < 0 ? p : null, spot = a < 0 ? b : a, keeper = (i) => FORMATIONS[f][i].pos === 'GK';
        if (other ? (other.pos === 'GK') !== keeper(spot) : keeper(a) || keeper(b)) { say(other && keeper(spot) ? 'Only a goalkeeper can go in goal.' : 'Goalkeepers stay in goal.'); pick = null; draw(); return; }
        if (other) { say(`${last(a < 0 ? pick : p)} comes in for ${last(line[spot])}.`); line[spot] = other; } else { say(`${last(pick)} and ${last(p)} swap places.`); [line[a], line[b]] = [line[b], line[a]]; }
        app.setLineup(line); pick = null; draw(); return;
      }
    }
    say(pick ? `Now tap who ${last(pick)} should swap with.` : 'Tap a player, then someone to swap with.'); draw();
  };
  const draw = () => {
    wipe(pitch, h('span.lines', { 'aria-hidden': 'true' }), line.map((p, i) => card(p, FORMATIONS[f][i])));
    const all = [...team.squad, ...(app.opts.star ? [app.starInfo()] : [])], y = bench.scrollTop;
    wipe(bench, best(all.filter((p) => !line.some((q) => q.id === p.id))).map((p) => card(p))); bench.scrollTop = y;
  };
  say('Tap a player, then someone to swap with.');
  wipe(el, dress(h('div.squadroom.n' + f, h('div.topbar', back(app, 'setup'), badge(team, 40), h('h2', team.name), h('button.small', { onclick: () => { app.setLineup(null); app.go('lineup'); } }, 'Reset'), h('button.big', { onclick: () => app.go('setup') }, 'Done')), pitch, detail, note, bench), kit));
  about(line.find((p) => p.star) ?? best(line)[0]); draw();
}
