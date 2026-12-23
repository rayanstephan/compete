// Menu screens. Each function fills the #menu element; `app` (main.js) holds the choices and moves between them.
import { h, wipe } from './dom.js';
import { badge } from './badge.js';
import { loadIndex, loadLeague, pickLineup, SKINS } from '../data/teams.js';
import { FORMATIONS, requestSub, subsLeft } from '../sim/index.js';

export const back = (app, to) => h('button.back', { onclick: () => app.go(to), 'aria-label': 'Back' }, '‹');
const logo = () => h('h1.logo', { 'aria-label': 'ComPete' }, h('span', 'Com'), h('b', 'Pete'));
export const seg = (label, opts, value, set) => {
  const row = h('div.seg', { role: 'group', 'aria-label': label });
  const draw = (v) => wipe(row, opts.map(([k, t]) => h('button' + (k === v ? '.on' : ''), { onclick: () => { set(k); draw(k); }, 'aria-pressed': String(k === v) }, t)));
  draw(value); return h('div.field', h('label', label), row);
};

export function home(app, el) {
  const s = app.star;
  wipe(el, h('div.homebox', logo(), h('p.tag', `${s.name}, number ${s.number}. Your pitch.`),
    h('button.big', { onclick: () => app.go('setup') }, 'Play'),
    app.canPlayOnline() && h('button.mid', { onclick: () => app.go('online') }, 'Play with friends'),
    h('button.mid', { onclick: () => app.go('star') }, 'My player'),
    h('div.row', h('button.small', { onclick: () => app.go('help') }, 'Controls'), h('button.small', { onclick: () => app.toggleSound() }, app.sound.on ? 'Sound on' : 'Sound off'), h('button.small', { onclick: () => app.go('credits') }, 'Credits'))));
}

export function setup(app, el) {
  const o = app.opts, [mine, theirs] = app.teams;
  const card = (t, label, i) => h('button.team', { onclick: () => app.go('teams', i) }, h('small', label), badge(t, 68), h('strong', t.name), h('span.change', 'Change'));
  wipe(el, h('div.panel.new', h('header', back(app, 'home'), h('h2', 'New match')),
    h('div.versus', card(mine, 'You', 0), h('i', 'v'), card(theirs, 'Computer', 1)),
    seg('Style', [['real', 'Realistic'], ['arcade', 'Arcade']], o.mode, (v) => { app.set({ mode: v }); setup(app, el); }),
    seg('Difficulty', [['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']], o.difficulty, (v) => app.set({ difficulty: v })),
    o.mode === 'arcade' ? h('p.note', 'Three a side plus keepers, inside walls. No fouls. Score three in a row and the ball catches fire.') : seg('Players a side', [[5, '5'], [7, '7'], [11, '11']], o.format, (v) => app.set({ format: v })),
    seg('Match length', [[60, '2 min'], [120, '4 min'], [240, '8 min']], o.half, (v) => app.set({ half: v })),
    h('div.row.end', h('button.mid', { onclick: () => app.go('lineup') }, 'Line-up'), h('button.big', { onclick: () => app.play() }, 'Kick off'))));
}

export async function teams(app, el, side) {
  const ix = await loadIndex(), room = app.friends?.room, to = room ? 'room' : 'setup', now = room ? app.roomSettings().clubs[side] : app.teams[side].id, grid = h('div.grid'), tabs = h('div.tabs', { role: 'group', 'aria-label': 'League' });
  const cell = (t) => h('button.club' + (now === t.id ? '.on' : ''), { onclick: () => { if (room) app.setRoom({ club: [side, t.id] }); else app.setTeam(side, t); app.go(to); } }, badge(t, 50), h('span', t.name));
  const show = async (id) => {
    app.tab = id;
    wipe(tabs, [['fav', 'Favourites'], ...ix.leagues.map((l) => [l.id, l.name])].map(([k, n]) => h('button' + (k === id ? '.on' : ''), { onclick: () => show(k) }, n)));
    wipe(grid, h('p.note', 'Loading…'));
    try {
      let list;
      if (id === 'fav') { const all = (await Promise.all(ix.leagues.map((l) => loadLeague(l.id)))).flatMap((l) => l.teams); list = ix.favourites.map((f) => all.find((t) => t.id === f)); }
      else list = [...(await loadLeague(id)).teams].sort((a, b) => a.name.localeCompare(b.name));
      if (app.tab === id) { wipe(grid, list.map(cell)); grid.scrollTop = 0; }
    } catch { wipe(grid, h('p.note', 'Those teams did not load. Check the internet connection and tap the league again.')); }
  };
  wipe(el, h('div.panel.wide', h('header', back(app, to), h('h2', room ? 'Choose a team' : side ? 'Choose who to play' : 'Choose your team')), tabs, grid));
  await show(app.tab ?? 'fav');
}

export function lineup(app, el) {
  const f = app.format, team = app.teams[0], line = app.lineup(0);
  let pick = null; const pitch = h('div.pitch'), bench = h('div.bench');
  const chip = (p, on, at) => h('button.chip' + (on ? '.on' : '') + (p.star ? '.star' : ''), { style: at, onclick: () => tap(p) }, h('b', String(p.n)), h('span', p.star ? p.name : p.name.split(' ').slice(-1)[0]), h('small', String(p.overall)));
  const tap = (p) => {
    if (!pick || pick === p) pick = pick === p ? null : p;
    else {
      const a = line.indexOf(pick), b = line.indexOf(p);
      if (a < 0 && b < 0) pick = p;
      else {
        const other = a < 0 ? pick : b < 0 ? p : null, spot = a < 0 ? b : a;
        if (other && (other.pos === 'GK') !== (FORMATIONS[f][spot].pos === 'GK')) { say(FORMATIONS[f][spot].pos === 'GK' ? 'Only a goalkeeper can go in goal.' : 'Goalkeepers stay in goal.'); pick = null; draw(); return; }
        if (!other && (FORMATIONS[f][a].pos === 'GK' || FORMATIONS[f][b].pos === 'GK')) { say('Goalkeepers stay in goal.'); pick = null; draw(); return; }
        if (other) line[spot] = other; else [line[a], line[b]] = [line[b], line[a]];
        app.setLineup(line); pick = null;
      }
    }
    draw();
  };
  const note = h('p.note'), say = (t) => { note.textContent = t; };
  const draw = () => {
    wipe(pitch, line.map((p, i) => { const s = FORMATIONS[f][i]; return chip(p, p === pick, { left: 50 + s.z * 39 + '%', top: 92 - s.x * 100 * 0.94 + '%' }); }));
    const all = [...team.squad, ...(app.opts.star ? [app.starInfo()] : [])], out = all.filter((p) => !line.some((q) => q.id === p.id)).sort((a, b) => b.overall - a.overall);
    wipe(bench, out.map((p) => chip(p, p === pick)));
  };
  say('Tap a player on the pitch, then someone to swap with.');
  wipe(el, h('div.panel.wide', h('header', back(app, 'setup'), h('h2', team.name), h('button.small', { onclick: () => { app.setLineup(null); app.go('lineup'); } }, 'Reset')), note, h('div.squad', pitch, bench))); draw();
}

export function star(app, el) {
  const s = app.star, upd = (o, look) => app.setStar(o, look);
  const swatch = (label, list, cur, set) => { const row = h('div.swatches', { role: 'group', 'aria-label': label }); const draw = (v) => wipe(row, list.map(([c, n]) => h('button' + (c === v ? '.on' : ''), { style: { background: c }, 'aria-label': n, 'aria-pressed': String(c === v), onclick: () => { set(c); draw(c); } }))); draw(cur); return h('div.field', h('label', label), row); };
  const range = (label, min, max, val, unit, set) => { const out = h('output', unit(val)); return h('div.field', h('label', label, ' ', out), h('input', { type: 'range', min, max, value: val, 'aria-label': label, oninput: (e) => { out.textContent = unit(+e.target.value); set(+e.target.value); } })); };
  const skins = [...SKINS.slice(0, 3), '#cf9a72', ...SKINS.slice(3)].map((c, i) => [c, `Skin tone ${i + 1}`]);
  const body = h('div.scroll',
    range('Shirt number', 1, 99, s.number, String, (v) => upd({ number: v })),
    range('Height', 130, 200, s.height, (v) => (v / 100).toFixed(2) + ' m', (v) => upd({ height: v })),
    swatch('Skin', skins, s.look.skin, (v) => upd({}, { skin: v })),
    seg('Hair', [['curlytop', 'Curly top'], ['curly', 'Curly'], ['short', 'Short'], ['fade', 'Fade'], ['buzz', 'Buzz'], ['afro', 'Afro'], ['long', 'Long'], ['bun', 'Bun'], ['braids', 'Braids'], ['bald', 'None']], s.look.style, (v) => upd({}, { style: v })),
    swatch('Hair colour', [['#2b1c13', 'Dark brown'], ['#120e0c', 'Black'], ['#5a3a22', 'Brown'], ['#a3472a', 'Red'], ['#b98d4f', 'Fair'], ['#e3c98d', 'Blond'], ['#2f7de0', 'Blue'], ['#d8417c', 'Pink']], s.look.hair, (v) => upd({}, { hair: v })),
    swatch('Eyes', [['#4a2b17', 'Dark brown'], ['#7a4d25', 'Brown'], ['#5f7d4a', 'Green'], ['#5b86a5', 'Blue'], ['#6d7780', 'Grey']], s.look.eyes, (v) => upd({}, { eyes: v })),
    swatch('Boots', [['#f2c230', 'Gold'], ['#f4f4f4', 'White'], ['#1b1b1e', 'Black'], ['#e0402f', 'Red'], ['#27b1e6', 'Blue'], ['#d6f03c', 'Lime'], ['#f07ab0', 'Pink']], s.boots, (v) => upd({ boots: v })),
    seg('Kicks with', [['R', 'Right foot'], ['L', 'Left foot']], s.foot, (v) => upd({ foot: v })));
  wipe(el, h('div.panel.side', h('header', back(app, 'home'), h('h2', s.name), h('button.small', { onclick: (e) => { app.room.close = app.room.close ? 0 : 1; e.target.textContent = app.room.close ? 'Whole body' : 'Face'; } }, 'Face')), body,
    h('div.row.end', h('button.mid', { onclick: () => { app.room.spin += Math.PI / 2; } }, 'Turn'), h('button.big', { onclick: () => app.go('home') }, 'Done'))));
}

export function help(app, el, to = 'home') {
  const row = (a, k, t, w) => h('tr', h('th', a), h('td', k), h('td', t), h('td', w));
  wipe(el, h('div.panel.wide', h('header', back(app, to), h('h2', 'Controls')), h('div.scroll',
    h('table', h('thead', h('tr', h('th', 'With the ball'), h('th', 'Keyboard'), h('th', 'Touch'), h('th', 'Tip'))), h('tbody',
      row('Run', 'Arrows or WASD', 'Left thumb', 'Drag anywhere on the left'), row('Sprint', 'Shift', 'Push the thumb further', 'Tired legs slow down'),
      row('Pass', 'J or Z', 'Pass', 'Point at a teammate'), row('Shoot', 'K, X or Space', 'Shoot', 'Hold for power, aim up or down for the corners'),
      row('Through ball', 'L or C', 'Through', 'Plays it ahead of a runner'), row('Skill move', 'I or V', 'Skill', 'Forward: step-over. Sideways: cut. Back: spin. Press twice: rainbow flick'),
      row('Curler', 'I while holding Shoot', 'Slide from Shoot to Skill', 'Bends round the keeper'), row('Chip', 'L while holding Shoot', 'Slide from Shoot to Through', 'Over a keeper who has come out'), row('Fake shot', 'J while holding Shoot', 'Slide from Shoot to Pass', 'Sends defenders the wrong way'))),
    h('table', h('thead', h('tr', h('th', 'Without it'), h('th', 'Keyboard'), h('th', 'Touch'), h('th', 'Tip'))), h('tbody',
      row('Tackle', 'K, X or Space', 'Tackle', 'Get close first'), row('Slide', 'L, C, I or V', 'Slide', 'Reaches further, slow to get up'), row('Switch player', 'J or Z', 'Switch', 'Picks someone near the ball'))),
    h('table', h('thead', h('tr', h('th', 'Arcade mode'), h('th', 'Keyboard'), h('th', 'Touch'), h('th', 'Tip'))), h('tbody',
      row('Turbo', 'Shift', 'Push the thumb further', 'Runs out in three seconds, then refills'), row('Overhead kick', 'L, then K as it arrives', 'Lob, then Shoot', 'Lob it to a teammate near goal'), row('Super shot', 'Hold K to the top', 'Hold Shoot to the top', 'Knocks people over'), row('Smash', 'L or I', 'Smash', 'Sends them flying. No fouls here'))),
    h('p.note', 'Press Shoot or Pass just before the ball arrives to hit it first time. Escape pauses. A game controller works too.')), ));
}

export function credits(app, el) {
  const a = (href, t) => h('a', { href, target: '_blank', rel: 'noopener' }, t);
  wipe(el, h('div.panel.wide', h('header', back(app, 'home'), h('h2', 'Credits')), h('div.scroll.prose',
    h('p', 'ComPete is a free family game. It is not connected to any club, league or player. Faces and badges are made up, and player ratings are our own.'),
    h('p', 'Squads, heights and most kit colours come from Wikipedia contributors, shared under ', a('https://creativecommons.org/licenses/by-sa/4.0/', 'CC BY-SA 4.0'), '. We reformatted them and measured colours from kit drawings. The data files are shared under the same licence.'),
    h('p', '3D drawing uses ', a('https://threejs.org', 'three.js'), ' (MIT licence).'),
    h('p', 'Your player and settings are saved only on this device. The game collects nothing. When you play with friends, the game sends your player’s look and your moves through our server to the others in the room. Nothing is kept once the room closes.'))));
}

export function pause(app, el) {
  const live = app.game?.online;
  wipe(el, h('div.panel.slim', h('h2', app.game?.online ? 'Match menu' : 'Paused'), h('button.big', { onclick: () => app.resume() }, 'Carry on'), app.canSub && h('button.mid', { onclick: () => app.go('subs') }, 'Substitutions'), h('button.mid', { onclick: () => app.go('help', 'pause') }, 'Controls'), h('button.mid', { onclick: () => { app.toggleSound(); app.go('pause'); } }, app.sound.on ? 'Sound on' : 'Sound off'), h('button.mid', { onclick: () => app.quit() }, live ? 'Leave the room' : 'Leave match'), live && h('p.note', 'The match keeps going while this is open.')));
}

export function subs(app, el) {
  const m = app.match, note = h('p.note'), on = h('div.bench'), off = h('div.bench'); let pick = null;
  const say = (t) => { note.textContent = t; }, left = () => `${subsLeft(m, 0)} ${subsLeft(m, 0) === 1 ? 'change' : 'changes'} left.`;
  const draw = () => {
    wipe(on, m.players.filter((p) => p.team === 0 && !p.off).map((p) => { const q = app.infoOf(p.i), going = m.subQueue.find((s) => s.i === p.i); return h('button.chip' + (pick === p ? '.on' : '') + (p.star ? '.star' : ''), { disabled: !!going, onclick: () => { pick = pick === p ? null : p; draw(); } }, h('b', String(q.n)), h('span', q.name), going ? h('small', 'Coming off') : h('span.fit', { 'aria-label': `Energy ${Math.round(p.fit * 100)}%` }, h('i', { style: { width: Math.round(p.fit * 100) + '%' } }))); }));
    wipe(off, m.bench[0].map((b) => { const q = app.roster.get(b.id), coming = m.subQueue.some((s) => s.id === b.id); return h('button.chip', { disabled: coming, onclick: () => {
      if (!pick) return say('First tap the player who is coming off.');
      if ((b.pos === 'GK') !== pick.gk) return say(pick.gk ? 'Only a goalkeeper can go in goal.' : 'Goalkeepers stay in goal.');
      if (!requestSub(m, 0, pick.i, b.id)) return say('No changes left.');
      say(`${q.name} comes on for ${app.infoOf(pick.i).name} at the next break in play. ${left()}`); pick = null; draw();
    } }, h('b', String(q.n)), h('span', q.name), h('small', coming ? 'Coming on' : `${q.pos} ${q.overall}`)); }));
  };
  say(`Tap who comes off, then who comes on. ${left()}`); draw();
  wipe(el, h('div.panel.wide', h('header', back(app, 'pause'), h('h2', 'Substitutions')), note, h('div.squad.even', on, off)));
}

export function result(app, el) {
  const m = app.match, [a, b] = app.sides, live = app.game.online, mine = app.game.team, st = m.stats, tot = st[0].possession + st[1].possession || 1, w = m.score[mine] - m.score[1 - mine];
  const line = (l, x, y) => h('tr', h('td', String(x)), h('th', l), h('td', String(y))), pc = Math.round((st[0].possession / tot) * 100);
  const goals = (t) => h('ul', m.scorers.filter((s) => s.team === t).map((s) => h('li', `${(app.roster.get(s.id) ?? app.infoOf(s.by)).name} ${s.minute}′${s.own ? ' (own goal)' : ''}`)));
  wipe(el, h('div.panel.wide.result', h('h2', w > 0 ? 'You win!' : w < 0 ? `${app.sides[1 - mine].name} win` : 'It’s a draw'),
    h('div.score', h('div', badge(a, 60), h('strong', a.name)), h('b', `${m.score[0]} – ${m.score[1]}`), h('div', badge(b, 60), h('strong', b.name))),
    h('div.goals', goals(0), goals(1)),
    h('table.stats', h('tbody', line('Shots', st[0].shots, st[1].shots), line('On target', st[0].onTarget, st[1].onTarget), line('Possession', pc + '%', 100 - pc + '%'), line('Tackles won', st[0].tackles, st[1].tackles), line('Saves', st[0].saves, st[1].saves), !m.arcade && line('Fouls', st[0].fouls, st[1].fouls), !m.arcade && line('Yellow and red cards', `${st[0].yellow}, ${st[0].red}`, `${st[1].yellow}, ${st[1].red}`))),
    h('div.row.end', live ? h('button.big', { onclick: () => app.toRoom() }, 'Back to the room') : [h('button.mid', { onclick: () => app.go('setup') }, 'Change teams'), h('button.big', { onclick: () => app.play() }, 'Play again')])));
}
