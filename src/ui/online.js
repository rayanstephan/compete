// Screens for playing with friends: make or join a room, then the room itself.
import { LEVEL_NAMES } from '../sim/index.js';
import { h, wipe } from './dom.js';
import { badge } from './badge.js';
import { back, seg } from './menus.js';
import { share, shareIcon } from './share.js';
import { starChoice } from './pick.js';
import { NICKS, cleanCode, CODE_LENGTH, MAX_SIDE } from '../net/protocol.js';
import { room as fits } from '../net/setup.js';

export function online(app, el, why = '') {
  const box = h('input.code', { type: 'text', inputMode: 'text', autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, maxLength: CODE_LENGTH + 2, placeholder: '······', 'aria-label': 'Room code' });
  const join = h('button.big', { onclick: () => { if (box.value.length === CODE_LENGTH) app.joinRoom(box.value); else note.textContent = 'The code has six letters and numbers.'; } }, 'Join');
  box.addEventListener('input', () => { box.value = cleanCode(box.value); });
  box.addEventListener('keydown', (e) => { if (e.key === 'Enter') join.click(); });
  const note = h('p.note.warn', { role: 'status' }, why);
  wipe(el, h('div.panel.new', h('header', back(app, 'home'), h('h2', 'Play with friends')), note,
    h('div.make', h('button.big', { onclick: () => app.makeRoom() }, 'Make a room'), h('p.note', 'You get a link and a code to share. Up to eight people can join, each on their own device.')),
    h('div.or', 'or'), h('div.joinrow', box, join), h('p.note', 'Type the code from the person who made the room, or just open the link they sent.')));
}

export function joining(app, el) { wipe(el, h('div.panel.slim', h('h2', 'Finding the room…'), h('button.mid', { onclick: () => app.leaveRoom() }, 'Cancel'))); }

export function room(app, el) {
  const f = app.friends, r = f.room, me = f.me; if (!r || !me) return joining(app, el);
  const s = app.roomSettings(), host = f.host, clubs = app.roomClubs ?? [], cap = fits(s), so = s.play !== 'match', leader = r.people.find((p) => p.id === r.host);
  const person = (p) => h('li' + (p.on ? '' : '.off'), h('span', NICKS[p.nick]), p.id === f.you ? h('small', 'You') : p.id === r.host ? h('small', 'Leader') : null, !p.on && h('small', 'Away'),
    host && p.id !== f.you && h('button.kick', { onclick: () => f.say({ t: 'kick', id: p.id }), 'aria-label': `Take ${NICKS[p.nick]} out of the room` }, '×'));
  const side = (i) => {
    const list = r.people.filter((p) => p.side === i), t = clubs[i], here = list.length;
    return h('div.lobbyside' + (me.side === i ? '.mine' : ''), t ? badge(t, 46) : null, h('strong', t?.name ?? '…'), host ? h('button.small', { onclick: () => app.go('teams', i) }, 'Change') : null,
      h('ul', list.map(person)), me.side !== i ? h('button.small.hop', { disabled: here >= MAX_SIDE, onclick: () => f.say({ t: 'side', side: i }) }, 'Join this side') : h('p.note', so ? (here ? (here > 1 ? 'You take turns' : '') : 'The computer plays for this side') : here < cap ? 'Computer players fill the rest' : ''));
  };
  const over = [0, 1].some((i) => r.people.filter((p) => p.on && p.side === i).length > cap), names = r.people.filter((p) => p.id !== f.you).map((p) => p.nick);
  const nick = h('select', { 'aria-label': 'Your name in this room', onchange: (e) => app.setNick(+e.target.value) }, NICKS.map((n, i) => h('option', { value: String(i), selected: i === me.nick, disabled: names.includes(i) }, n)));
  const set = (o) => app.setRoom(o), say = (k, v) => h('div.field', h('label', k), h('b', v));
  const games = [['match', 'Match'], ['pens', 'Penalties'], ['free', 'Free kicks']], diff = LEVEL_NAMES, len = { 60: '2 min', 120: '4 min', 240: '8 min' };
  const wait = !f.up ? 'Connecting again…' : over ? `Only ${cap} people fit on one side at ${s.format} a side.` : host ? (r.people.length < 2 ? 'Tap Invite to send a link, or read out the code. Start when everyone is in.' : '') : leader?.on ? `${NICKS[leader.nick]} starts the ${so ? 'shootout' : 'match'}.` : '';
  wipe(el, h('div.panel.wide.lobby',
    h('header', h('button.back', { onclick: () => app.leaveRoom(), 'aria-label': 'Leave the room' }, '‹'), h('h2', 'Room'), h('b.roomcode', { 'aria-label': 'Room code ' + [...r.code].join(' ') }, r.code), h('button.small.invite', { onclick: (e) => share(e.currentTarget, r.code) }, shareIcon(), h('span', 'Invite'))),
    h('div.sides', side(0), h('i', 'v'), side(1)),
    h('div.fields', host ? seg('Game', games, s.play, (v) => set({ play: v })) : say('Game', games.find(([k]) => k === s.play)[1]), h('div.field', h('label', 'Your name'), nick), starChoice(app, NICKS[me.nick], () => app.tellStar()),
      host ? [!so && seg('Players a side', app.formats(), s.format, (v) => set({ format: v })), !so && seg('Match length', [[60, '2 min'], [120, '4 min'], [240, '8 min']], s.half, (v) => set({ half: v })), seg(so ? 'Difficulty' : 'Computer', Object.entries(diff), s.difficulty, (v) => set({ difficulty: v })), seg('Ridiculous Mode', [[false, 'Off'], [true, 'On']], s.wild, (v) => set({ wild: v }))]
        : [!so && say('Players a side', app.formats().find(([k]) => k === s.format)?.[1] ?? String(s.format)), !so && say('Match length', len[s.half]), say(so ? 'Difficulty' : 'Computer', diff[s.difficulty]), say('Ridiculous Mode', s.wild ? 'On' : 'Off')]),
    h('div.row.end', h('p.note', { role: 'status' }, wait), !host && !leader?.on && h('button.mid', { onclick: () => f.say({ t: 'nohost' }) }, 'Be the leader'),
      host && h('button.big', { disabled: over || !f.up || !clubs[0] || !clubs[1], onclick: () => app.startRoom() }, so ? 'Start' : 'Kick off'))));
}
