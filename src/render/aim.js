// Lining up a free kick or a penalty: the view from behind the ball, a target on the goal and the path the ball
// is meant to take. It reads the match and never changes it.
import * as T from '../../vendor/three.js';
import { aimed, aimedKick, chargeTime, dirOf, flyBall } from '../sim/index.js';

const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const DOTS = 26, SHOWN = { easy: 1, medium: 0.6, hard: 0.25 }; // how much of the path each difficulty shows

export class AimView {
  constructor(scene) {
    const flat = (color, opacity = 1) => new T.MeshBasicMaterial({ color, transparent: true, opacity, depthTest: false, depthWrite: false, fog: false, side: T.DoubleSide });
    this.group = new T.Group(); this.group.visible = false; this.group.renderOrder = 5;
    this.mark = new T.Group(); this.mark.add(new T.Mesh(new T.RingGeometry(0.24, 0.31, 36), flat('#ffd23c')), new T.Mesh(new T.CircleGeometry(0.07, 20), flat('#ffffff')));
    this.dots = Array.from({ length: DOTS }, (_, i) => new T.Mesh(new T.SphereGeometry(0.055, 8, 6), flat('#ffffff', 0.85 - (i / DOTS) * 0.45)));
    this.group.add(this.mark, ...this.dots); this.group.traverse((o) => { o.renderOrder = 5; }); scene.add(this.group);
    this.on = false; this.left = 0;
  }

  // Is the person on this device about to take one, or watching it fly? Returns whether to stand behind the ball.
  update(m, dt) {
    const r = m.restart, c = m.controllers[0], p = m.players[c?.player];
    const mine = m.phase === 'set' && aimed(r) && r.taker === c?.player;
    if (mine) { this.on = true; this.left = 1.7; this.from = { x: r.x, z: r.z, d: dirOf(m, r.team) }; }
    else if (this.on && ((this.left -= dt) <= 0 || m.phase === 'set' || m.phase === 'out' || (m.phase === 'play' && !m.ball.shot && this.left < 1.1))) this.on = false;
    this.group.visible = mine && !r.go && !r.ran;
    if (this.group.visible) this.draw(m, r, c, p);
    return this.on;
  }

  draw(m, r, c, p) {
    const P = m.pitch, b = m.ball, d = dirOf(m, r.team), power = c.charge >= 0 ? clamp(c.charge / chargeTime(m), 0.12, 1) : 0.6;
    this.mark.position.set((d * P.length) / 2 - d * 0.1, lerp(0.3, P.goalH - 0.3, r.aim.up), r.aim.side * (P.goalW / 2 - 0.35)); this.mark.rotation.y = -d * Math.PI / 2;
    const { v, spin } = aimedKick(m, p, r.aim, power, r.shot ? r.men : null, r.wall), g = { x: b.x, y: b.y, z: b.z, ...v, ...spin }, path = [];
    while (path.length < 150 && g.x * d < P.length / 2) { flyBall(g, 1 / 60); path.push([g.x, g.y, g.z]); }
    const last = path.length * SHOWN[m.difficulty];
    this.dots.forEach((q, i) => { const k = Math.floor(((i + 1) / DOTS) * path.length); q.visible = k < last; if (q.visible) q.position.set(...path[k]); });
  }

  // Behind the ball, looking at the goal, wide enough to show all of it on any screen.
  camera(m, cam) {
    const { x, z, d } = this.from, P = m.pitch, gx = (d * P.length) / 2, L = Math.hypot(gx - x, z), ux = (gx - x) / L, uz = -z / L;
    const back = clamp(6.4 + L * 0.1, 7, 8.6), tan = Math.tan((cam.fov * Math.PI) / 360) * cam.aspect;
    const far = Math.max(back, ((P.goalW / 2 + 1.6) / tan) - L * 0.96); // step back until the goal fits
    cam.position.set(x - ux * far + uz * 0.7, 1.9 + far * 0.1, z - uz * far - ux * 0.7);
    cam.lookAt(x + ux * L * 0.5, 0.55, z + uz * L * 0.5);
  }
}
