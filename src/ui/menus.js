// Menu screens (choosing teams and players is in pick.js). Each function fills the #menu element; `app` (main.js) holds the choices and moves between them.
import { h, wipe } from './dom.js';
import { share, shareIcon } from './share.js';
import { badge } from './badge.js';
import { commons, face, photoList, photoTeams } from './faces.js';
import { loadIndex, loadLeague, SKINS } from '../data/teams.js';
import { DEFAULT_STAR } from '../data/peter.js';
import { VOICES } from '../audio/voice.js';
import { requestSub, subsLeft } from '../sim/index.js';

export const back = (app, to) => h('button.back', { onclick: () => app.go(to), 'aria-label': 'Back' }, '‹');
const logo = () => h('h1.logo', { 'aria-label': 'ComPete' }, h('span', 'Com'), h('b', 'Pete'));
export const seg = (label, opts, value, set) => {
  const row = h('div.seg', { role: 'group', 'aria-label': label });
  const draw = (v) => wipe(row, opts.map(([k, t]) => h('button' + (k === v ? '.on' : ''), { onclick: () => { set(k); draw(k); }, 'aria-pressed': String(k === v) }, t)));
  draw(value); return h('div.field' + (opts.length > 3 ? '.many' : ''), h('label', label), row);
};

export const musicButton = (app) => h('button.small.music', { onclick: (e) => { app.music.setOn(!app.music.on); e.target.textContent = app.music.on ? 'Music on' : 'Music off'; e.target.classList.toggle('off', !app.music.on); } }, app.music.on ? 'Music on' : 'Music off');

// His card on the menus: photo, name and number.
const me = (app, onclick) => { const p = app.starInfo(); return h(onclick ? 'button.me' : 'div.me', onclick ? { onclick, 'aria-label': `${p.name}, number ${p.n}. Open my player` } : {}, face(app, p, app.teams[0].kits.home), h('span.me-text', h('strong', p.name), h('span', `Number ${p.n}`))); };

export function home(app, el) {
  const s = app.star;
  wipe(el, h('div.homebox', logo(), me(app, () => app.go('star')),
    h('button.big', { onclick: () => app.go('setup') }, 'Play'),
    h('button.mid', { onclick: () => app.go('shootout') }, 'Penalties and free kicks'),
    h('button.mid', { onclick: () => app.startPractice() }, 'Practice'),
    app.canPlayOnline() && h('button.mid', { onclick: () => app.go('online') }, 'Play with friends'),
    h('button.mid', { onclick: () => app.go('star') }, 'My player'),
    h('div.row', h('button.small', { onclick: () => app.go('help') }, 'Controls'), h('button.small', { onclick: () => app.go('settings') }, 'Settings'), h('button.small', { onclick: () => app.toggleSound() }, app.sound.on ? 'Sound on' : 'Sound off'), musicButton(app), h('button.small', { onclick: () => app.go('credits') }, 'Credits'))), h('button.sharegame', { onclick: (e) => share(e.currentTarget), 'aria-label': 'Share the game with friends' }, shareIcon(), h('span', 'Share')));
}

export function star(app, el) {
  const s = app.star, upd = (o, look) => app.setStar(o, look);
  const swatch = (label, list, cur, set) => { const row = h('div.swatches', { role: 'group', 'aria-label': label }); const draw = (v) => wipe(row, list.map(([c, n]) => h('button' + (c === v ? '.on' : ''), { style: { background: c }, 'aria-label': n, 'aria-pressed': String(c === v), onclick: () => { set(c); draw(c); } }))); draw(cur); return h('div.field', h('label', label), row); };
  const range = (label, min, max, val, unit, set) => { const out = h('output', unit(val)); return h('div.field', h('label', label, ' ', out), h('input', { type: 'range', min, max, value: val, 'aria-label': label, oninput: (e) => { out.textContent = unit(+e.target.value); set(+e.target.value); } })); };
  const skins = [...SKINS.slice(0, 2), DEFAULT_STAR.look.skin, ...SKINS.slice(2)].map((c, i) => [c, `Skin tone ${i + 1}`]);
  const body = h('div.scroll',
    range('Shirt number', 1, 99, s.number, String, (v) => upd({ number: v })),
    range('Height', 130, 200, s.height, (v) => (v / 100).toFixed(2) + ' m', (v) => upd({ height: v })),
    swatch('Skin', skins, s.look.skin, (v) => upd({}, { skin: v })),
    seg('Hair', [['curlytop', 'Curly top'], ['curly', 'Curly'], ['short', 'Short'], ['fade', 'Fade'], ['buzz', 'Buzz'], ['afro', 'Afro'], ['long', 'Long'], ['bun', 'Bun'], ['braids', 'Braids'], ['bald', 'None']], s.look.style, (v) => upd({}, { style: v })),
    swatch('Hair colour', [['#2b1c13', 'Dark brown'], ['#120e0c', 'Black'], ['#5a3a22', 'Brown'], ['#a3472a', 'Red'], ['#b98d4f', 'Fair'], ['#e3c98d', 'Blond'], ['#2f7de0', 'Blue'], ['#d8417c', 'Pink']], s.look.hair, (v) => upd({}, { hair: v })),
    swatch('Eyes', [['#4a2b17', 'Dark brown'], ['#7a4d25', 'Brown'], ['#5f7d4a', 'Green'], ['#5b86a5', 'Blue'], ['#6d7780', 'Grey']], s.look.eyes, (v) => upd({}, { eyes: v })),
    swatch('Boots', [['#f2c230', 'Gold'], ['#f4f4f4', 'White'], ['#1b1b1e', 'Black'], ['#e0402f', 'Red'], ['#27b1e6', 'Blue'], ['#d6f03c', 'Lime'], ['#f07ab0', 'Pink']], s.boots, (v) => upd({ boots: v })),
    seg('Kicks with', [['R', 'Right foot'], ['L', 'Left foot']], s.foot, (v) => upd({ foot: v })));
  wipe(el, h('div.panel.side', h('header', back(app, 'home'), h('h2', s.name), h('button.small', { onclick: (e) => { app.room.close = app.room.close ? 0 : 1; e.target.textContent = app.room.close ? 'Whole body' : 'Face'; } }, 'Face')), me(app), body,
    h('div.row.end', h('button.mid', { onclick: () => { app.room.spin += Math.PI / 2; } }, 'Turn'), h('button.big', { onclick: () => app.go('home') }, 'Done'))));
}

export function help(app, el, to = 'home') {
  const row = (a, k, t, w) => h('tr', h('th', a), h('td', k), h('td', t), h('td', w));
  wipe(el, h('div.panel.wide', h('header', back(app, to), h('h2', 'Controls')), h('div.scroll',
    h('table', h('thead', h('tr', h('th', 'With the ball'), h('th', 'Keyboard'), h('th', 'Touch'), h('th', 'Tip'))), h('tbody',
      row('Run', 'Arrows or WASD', 'Left thumb', 'Drag anywhere on the left. Up runs up the screen, whichever camera you use'), row('Sprint', 'Shift', 'Hold Sprint, or push the left thumb further', 'Slide from Sprint on to Shoot or Pass to do both. Tired legs slow down'),
      row('Pass', 'J or Z', 'Pass', 'Point at a teammate. Hold for a longer, harder pass'), row('Shoot', 'K, X or Space', 'Shoot', 'Hold for power, aim to one side of the goal for the corners'),
      row('Through ball', 'L or C', 'Through', 'Plays it ahead of a runner. Hold to send it further'), row('Cross', 'U or B', 'Cross', 'Shows when you are out wide near their goal. Hold for the far post, then Shoot to head it in'), row('Skill move', 'I or V', 'Skill', 'Forward: step-over. Sideways: cut. Back: spin. Hold for a bigger burst. Press twice: rainbow flick'),
      row('Curler', 'I while holding Shoot', 'Slide from Shoot to Skill', 'Bends round the keeper'), row('Chip', 'L while holding Shoot', 'Slide from Shoot to Through', 'Over a keeper who has come out'), row('Fake shot', 'J while holding Shoot', 'Slide from Shoot to Pass', 'Sends defenders the wrong way'), row('Header, volley', 'K as a high ball arrives', 'Shoot as a high ball arrives', 'Near the goal. Hold for a harder one'), row('Bicycle kick', 'K under a high ball', 'Shoot under a high ball', 'Near the goal, with your back to it'), row('Free kick, penalty', 'Arrows aim, hold Space', 'Draw your shot', 'Pick strength and spin first. V changes the spin'), row('Changed your mind', 'C before the ball is struck', 'Cancel', 'For a free kick or penalty. Then line it up again'), row('In goal for one', 'Arrows to dive', 'Tap where the ball goes', 'When the other side takes a free kick or penalty'))),
    h('table', h('thead', h('tr', h('th', 'Without it'), h('th', 'Keyboard'), h('th', 'Touch'), h('th', 'Tip'))), h('tbody',
      row('Tackle', 'K, X or Space', 'Tackle', 'Get close first. Hold, then let go for a longer lunge'), row('Slide', 'L, C, I or V', 'Slide', 'Reaches further, slow to get up. Holding risks a foul'), row('Switch player', 'J or Z', 'Switch', 'Picks someone near the ball'))),
    h('table', h('thead', h('tr', h('th', 'Arcade mode'), h('th', 'Keyboard'), h('th', 'Touch'), h('th', 'Tip'))), h('tbody',
      row('Turbo', 'Shift', 'Push the thumb further', 'Runs out in three seconds, then refills'), row('Overhead kick', 'L, then K as it arrives', 'Lob, then Shoot', 'Lob it to a teammate near goal'), row('Super shot', 'Hold K to the top', 'Hold Shoot to the top', 'Knocks people over'), row('Smash', 'L or I', 'Smash', 'Sends them flying. No fouls here'))),
    h('table', h('thead', h('tr', h('th', 'Shootout'), h('th', 'Keyboard'), h('th', 'Touch'), h('th', 'Tip'))), h('tbody',
      row('Shoot', 'Arrows, then hold Space', 'Draw from the ball to the goal', 'Harder is faster, but a Blast can fly over'), row('Strength', 'How long you hold Space', 'Slide the strength bar', 'Soft, Medium, Hard or Blast'), row('Spin', 'V, or left or right while holding Space', 'Tap one, or draw a curved line', 'Curl, dip, float or knuckleball. Try a dip over the wall'), row('Save', 'Left or right, plus up or down', 'Tap where the ball is going', 'Until the dive starts you can pick another spot. On hard you must time it too'), row('Changed your mind', 'C before the ball is struck', 'Cancel', 'Call the kick off and line it up again'))),
    h('p.note', 'Practice is just you and a ball: New ball brings one to your feet, a pass goes where you point, and the boards send it back. Along the top you can have a teammate set you up for headers, bicycle kicks and volleys, or take free kicks and penalties. Press Shoot or Pass just before the ball arrives to hit it first time. Escape pauses. In the pause menu, Replay shows the last half minute again, and Free camera lets you fly round the frozen match. A game controller works too.')), ));
}

export function settings(app, el, to = 'home') {
  wipe(el, h('div.panel.slim', h('header', back(app, to), h('h2', 'Settings')),
    seg('Commentator', Object.entries(VOICES), app.talk.voice.who, (v) => { app.set({ voice: v }); app.talk.use(v); }), h('p.note', 'Pick one to hear him.'),
    seg('Camera', [['side', 'From the side'], ['field', 'Down the field']], app.opts.camera === 'field' ? 'field' : 'side', (v) => app.setView(v)), h('p.note', 'You can also switch with the camera button during a match.'),
    h('button.big', { onclick: () => app.go(to) }, 'Done')));
}

export function credits(app, el) {
  const a = (href, t) => h('a', { href, target: '_blank', rel: 'noopener' }, t);
  wipe(el, h('div.panel.wide', h('header', back(app, 'home'), h('h2', 'Credits')), h('div.scroll.prose',
    h('p', 'ComPete is a free family game. It is not connected to any club, league or player. Club names and logos belong to their clubs and are here only to show who is playing. Faces in the match are made up, and player ratings are our own. Logo pictures: ', a('logos/SOURCES.md', 'where each one came from'), '.'),
    h('p', 'Squads, heights and most kit colours come from Wikipedia contributors, shared under ', a('https://creativecommons.org/licenses/by-sa/4.0/', 'CC BY-SA 4.0'), '. We reformatted them and measured colours from kit drawings. The data files are shared under the same licence.'),
    h('p', '3D drawing uses ', a('https://threejs.org', 'three.js'), ' (MIT licence). Lettering is ', a('https://github.com/lettersoup/Sofia-Sans', 'Sofia Sans'), ' (SIL Open Font Licence). Player bodies and skin start from ', a('https://static.makehumancommunity.org/', 'MakeHuman'), ' (CC0), then get our own faces, hair, kits and movement. The evening sky is a photograph from ', a('https://polyhaven.com/a/qwantani_moonrise_puresky', 'Poly Haven'), ' (CC0). The menu music, “Seven Up Front”, was written for ComPete.'),
    h('p', 'The commentators are AI voices, ', a('https://github.com/hexgrad/kokoro', 'Kokoro'), ' and ', a('https://github.com/QwenLM/Qwen3-TTS', 'Qwen3-TTS'), ' (Apache 2.0), not copies of real people. Stadium sounds are recordings from Freesound, shortened and mixed: by Quistard and Pablo-F (', a('https://creativecommons.org/licenses/by/3.0/', 'CC BY 3.0'), '), paulw2k, Dan_AudioFile and Zabuhailo (', a('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0'), '), and D.jones, Sandermotions, musita182 and bittermelonheart (CC0). The post uses "Oculus Audio Pack 01" by Oculus VR, LLC (CC BY 4.0). ', a('data/sounds/CREDITS.md', 'Full list'), '.'),
    h('p', 'Players move from recordings of real people. The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.'),
    h('p', 'Your player and settings are saved only on this device. The game collects nothing. When you play with friends, the game sends your player’s look and your moves through our server to the others in the room. Nothing is kept once the room closes.'),
    h('p', 'Peter’s photo is a family photo and may not be reused. The other player photos come from Wikimedia Commons, each under the licence shown. We cut out the background and cropped them, and the CC BY-SA ones stay under the same licence. The players and photographers have no part in this game.'), photoCredits(a))));
}
// One closed list for each club, filled when it is opened.
function photoCredits(a) {
  const box = h('div.photo-credits');
  (async () => {
    const have = await photoTeams(), all = (await Promise.all((await loadIndex()).leagues.map((l) => loadLeague(l.id)))).flatMap((l) => l.teams);
    wipe(box, all.filter((t) => have.includes(t.id)).map((t) => { const d = h('details', h('summary', t.name)); d.addEventListener('toggle', async () => { if (d.children.length > 1) return; d.append(h('ul', Object.entries(await photoList(t.id)).map(([n, [, by, lic, file]]) => h('li', a(commons(file), n), `: ${by || 'see the photo’s page'}, ${lic}`)))); }); return d; }));
  })().catch(() => {});
  return box;
}

export function pause(app, el) {
  const live = app.game?.online;
  wipe(el, h('div.panel.slim', h('h2', app.game?.online ? 'Match menu' : 'Paused'), h('button.big', { onclick: () => app.resume() }, 'Carry on'), live && app.friends?.room && h('button.mid', { onclick: (e) => share(e.currentTarget, app.friends.room.code) }, 'Invite a friend'), !live && app.view?.tape?.length > 1 && h('button.mid', { onclick: () => app.go('replay') }, 'Replay'), !live && h('button.mid', { onclick: () => app.go('camera') }, 'Free camera'), app.canSub && h('button.mid', { onclick: () => app.go('subs') }, 'Substitutions'), h('button.mid', { onclick: () => app.go('help', 'pause') }, 'Controls'), h('button.mid', { onclick: () => app.go('settings', 'pause') }, 'Settings'), h('button.mid', { onclick: () => { app.toggleSound(); app.go('pause'); } }, app.sound.on ? 'Sound on' : 'Sound off'), h('button.mid', { onclick: () => app.quit() }, live ? 'Leave the room' : app.match?.practice ? 'Leave practice' : 'Leave match'), live && h('p.note', app.match.shootout ? 'The shootout keeps going while this is open.' : 'The match keeps going while this is open.')));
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
