// The referee, and from 7 a side a linesman on the far touchline. They are only drawn: the match knows nothing of them,
// nobody can run into them and the ball goes through them. Whistles and decisions come from sim/rules.js.
import * as T from '../../vendor/three.js';
import { makePlayerMesh } from './body.js';
import { Animator } from './anim.js';
import { dirOf } from '../sim/index.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const KITS = [['#e6ee1c', '#121317'], ['#17181c', '#17181c'], ['#58c4ea', '#121317'], ['#f0567a', '#121317']].map(([shirt, dark]) => ({ shirt, shirt2: shirt, pattern: 'plain', sleeves: shirt, shorts: dark, socks: dark, number: shirt === dark ? '#e8e8e8' : dark }));
const far = (a, b) => { const p = new T.Color(a), q = new T.Color(b); return Math.hypot(p.r - q.r, p.g - q.g, p.b - q.b); };
// The shirt least like anyone else's.
const pickKit = (others) => KITS.map((k) => [Math.min(...others.map((o) => far(k.shirt, o))), k]).sort((a, b) => b[0] - a[0])[0][1];

const person = (id, height, skin, style) => ({ id, name: '', shirt: '', n: '', height, boots: '#1b1b1e', look: { skin, hair: '#1a1411', style, beard: 0, eyes: '#3b2415' } });

function flag(hand) {
  const g = new T.Group(), stick = new T.Mesh(new T.CylinderGeometry(0.009, 0.009, 0.5, 5).translate(0, -0.2, 0), new T.MeshStandardMaterial({ color: '#20242a' }));
  const geo = new T.PlaneGeometry(0.34, 0.28, 2, 2).toNonIndexed(), c = []; for (let i = 0; i < 24; i++) { const f = Math.floor(i / 6), red = f === 0 || f === 3; c.push(...(red ? [0.9, 0.12, 0.03] : [0.95, 0.75, 0.02])); }
  geo.setAttribute('color', new T.Float32BufferAttribute(c, 3)); const cloth = new T.Mesh(geo.translate(0.17, -0.32, 0), new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }));
  g.add(stick, cloth); g.position.y = -0.06; hand.add(g); return g;
}

export class Officials {
  constructor(scene, match, kits) {
    const kit = pickKit(kits.flatMap((k) => [k.shirt, k.shirt2])), add = (info, job) => { const mesh = makePlayerMesh(info, kit); scene.add(mesh.group); return { mesh, anim: new Animator(mesh, job ? 0.6 : 0.2), info, job, x: 0, z: 0, vx: 0, vz: 0, yaw: 0, go: false }; };
    this.m = match; this.cut = -1; this.list = [add(person('referee', 183, '#dcaa86', 'short'), 0)];
    if (match.format > 5) { this.list.push(add(person('linesman', 179, '#a87250', 'buzz'), 1)); this.flag = flag(this.list[1].mesh.bones.handR); }
  }
  // Where each should be now.
  spot(o) {
    const m = this.m, b = m.ball, X = m.pitch.length / 2, Z = m.pitch.width / 2;
    if (o.job) { // level with the second last defender, or the ball, in the half on the right
      const d = [0, 1].find((t) => dirOf(m, t) > 0) ?? 0, line = m.players.filter((p) => p.team !== d && !p.off).map((p) => p.x).sort((p, q) => q - p)[1] ?? 0;
      return { x: clamp(Math.max(line, b.x), 0.5, X - 0.5), z: -Z - 1.1 };
    }
    // The referee keeps the play in front, off to one side, and never in the way of the goal.
    if (m.phase === 'kickoff') return { x: -3.5, z: -Math.min(7, Z * 0.4) };
    const size = Math.min(1, X / 45), s = b.z > 0 ? -1 : 1, x = b.x * 0.8 - Math.sign(b.x || 1) * 7 * size, z = b.z * 0.5 + s * Math.max(8.5, 12 * size);
    return { x: clamp(x, -X * 0.8, X * 0.8), z: clamp(z, -Z * 0.75, Z * 0.75) };
  }
  update(dt) {
    const m = this.m, b = m.ball, jump = this.cut !== m.cut; this.cut = m.cut;
    for (const o of this.list) {
      const to = this.spot(o), g = o.mesh.group;
      if (jump) { Object.assign(o, { x: to.x, z: to.z, vx: 0, vz: 0, go: false, yaw: Math.atan2(b.x - to.x, b.z - to.z) }); }
      else if (dt > 0) {
        // Stay put while near enough, walk over a short gap, run over a long one.
        let dx = to.x - o.x, dz = to.z - o.z; const L = Math.hypot(dx, dz) || 1, slack = o.job ? 1.6 : 3.5; if (L > slack) o.go = true; else if (L < 0.5) o.go = false;
        const top = o.go ? clamp(L * 0.45, 1.3, 5.8) : 0; let wx = (dx / L) * top, wz = (dz / L) * top;
        if (!o.job) for (const p of [...m.players, b]) { const px = o.x - p.x, pz = o.z - p.z, e = Math.hypot(px, pz) || 1; if (!p.off && e < (p === b ? 6 : 2.4)) { const k = p === b ? (6 - e) * 0.8 : (2.4 - e) * 3; wx += (px / e) * k; wz += (pz / e) * k; } }
        const ax = wx - o.vx, az = wz - o.vz, a = Math.hypot(ax, az), k = Math.min(1, (3.6 * dt) / (a || 1)); o.vx += ax * k; o.vz += az * k; o.x += o.vx * dt; o.z += o.vz * dt;
        const sp = Math.hypot(o.vx, o.vz), eye = Math.atan2(b.x - o.x, b.z - o.z), want = sp > 1.1 ? Math.atan2(o.vx, o.vz) : eye; o.yaw += clamp(wrap(want - o.yaw), -1, 1) * Math.min(1, dt * 6);
      }
      g.position.set(o.x, 0, o.z); g.rotation.y = o.yaw; const sn = Math.sin(o.yaw), cs = Math.cos(o.yaw), sp = Math.hypot(o.vx, o.vz);
      o.anim.update(dt, { speed: sp, forward: o.vx * sn + o.vz * cs, side: o.vx * cs - o.vz * sn, lean: 0, act: null, holding: false, stamina: 1, left: false, diveSide: 0, lookAt: wrap(Math.atan2(b.x - o.x, b.z - o.z) - o.yaw), idle: m.phase !== 'play' && sp < 0.3, reset: jump, ready: 0, ball: null });
    }
  }
  dispose() { this.flag?.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); this.list.forEach((o) => o.mesh.dispose()); }
}
