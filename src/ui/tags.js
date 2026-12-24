// Small name tags over the players your friends are steering, and a note when the connection is slow.
import { h } from './dom.js';
import { NICKS } from '../net/protocol.js';
export class Tags {
  constructor(hud) { this.layer = h('div.tags'); this.slow = h('div.slow', { role: 'status' }, 'Waiting for the connection…'); this.layer.append(this.slow); hud.after(this.layer); this.tag = new Map(); this.at = this.slow.style; }
  clear() { for (const t of this.tag.values()) t.remove(); this.tag.clear(); this.slow.classList.remove('on'); }
  draw({ match: m, view, friends: f, game }) {
    this.slow.classList.toggle('on', !!game.waiting || !f?.up); if (!f?.room) return;
    const seen = new Set(), live = ['play', 'set', 'run'].includes(m.phase) && !(m.shootout && m.phase === 'set' && !m.hold && m.phaseT < 1.6); // not across the big words
    (m.tagged ?? m.controllers).forEach((c, i) => {
      const who = i && live && c.player >= 0 ? f.room.people.find((p) => 'p' + p.id === c.name) : null; if (!who) return;
      const p = m.players[c.player], v = view.ball.position.clone().set(p.x, p.height / 100 + 0.35, p.z).project(view.cam); if (v.z > 1 || Math.abs(v.x) > 1 || Math.abs(v.y) > 1) return;
      let t = this.tag.get(c.name); if (!t) { t = h('b.nametag'); this.layer.append(t); this.tag.set(c.name, t); }
      if (t.textContent !== NICKS[who.nick]) t.textContent = NICKS[who.nick]; t.classList.toggle('foe', c.team !== game.team); seen.add(c.name);
      t.style.transform = `translate(${((v.x + 1) / 2) * innerWidth}px, ${((1 - v.y) / 2) * innerHeight}px) translate(-50%, -100%)`;
    });
    for (const [k, t] of this.tag) t.hidden = !seen.has(k);
  }
}
