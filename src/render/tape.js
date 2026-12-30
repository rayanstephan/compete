// The replay: remembers how the last stretch of a match was drawn, and draws it again.
// It keeps the picture, not the match: where every bone, the ball and the camera were, 30 times a second. So it can stop,
// run slowly and go backwards, it stays right when the movement code changes, and the paused match is never touched.
//   view.tape = new Tape(view)   from then on view.js calls note() and record()
//   tape.open(); tape.seek(t); tape.running = true; tape.speed = 0.25; tape.close()
import * as T from '../../vendor/three.js';
import { Powers } from './powers.js';

export const KEEP = 30; // seconds
const RATE = 30, HEAD = 22; // numbers a frame before the players: ball 7, camera 9, light 6
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, u) => a + (b - a) * u;

// Turn a towards b, both quaternions, and leave the result in o.
function turn(o, a, b, k, u) {
  const s = a[k] * b[k] + a[k + 1] * b[k + 1] + a[k + 2] * b[k + 2] + a[k + 3] * b[k + 3] < 0 ? -u : u, r = 1 - u;
  return o.set(a[k] * r + b[k] * s, a[k + 1] * r + b[k + 1] * s, a[k + 2] * r + b[k + 2] * s, a[k + 3] * r + b[k + 3] * s).normalize();
}
// Remember what an effect was last started with, so that the same one can be started again.
function listen(o, fn) {
  const real = o[fn].bind(o), box = { last: null, again(call) { if (box.last === call) return; if (call) real(...call.args); box.last = call; } };
  o[fn] = (...args) => { real(...args); box.last = { args: args.map((a) => (a?.isVector3 ? a.clone() : a)) }; };
  return box;
}

const _q = new T.Quaternion();

export class Tape {
  constructor(view) {
    this.v = view; this.frames = []; this.events = []; this.now = 0; this.playing = false; this.running = false; this.speed = 1; this.t = 0;
    this.bones = Object.keys(view.players[0].mesh.bones).length; this.each = 11 + this.bones * 4; this.size = HEAD + this.each * view.people.length;
    this.boom = listen(view.blast, 'go'); this.sign = view.sign && listen(view.sign, 'show');
  }
  get start() { return this.frames[0]?.t ?? 0; }
  get end() { return this.frames.at(-1)?.t ?? 0; }
  get length() { return this.end - this.start; }
  get goals() { return this.frames.filter((f) => f.events?.some((e) => e.type === 'goal' || e.type === 'scored')).map((f) => f.t); }

  note(ev) { for (const e of ev) this.events.push({ ...e }); }

  // Called after each picture of the running match.
  record(dt) {
    if (!(dt > 0) || this.playing) return; this.now += dt; const last = this.frames.at(-1);
    if (last && this.now - last.t < 1 / RATE - 0.004) return;
    const v = this.v, m = v.m, old = this.frames[0] && this.now - this.frames[0].t > KEEP ? this.frames.shift() : null, d = old?.d ?? new Float32Array(this.size), b = v.ball, c = v.cam, s = v.sun;
    b.position.toArray(d, 0); b.quaternion.toArray(d, 3); c.position.toArray(d, 7); c.quaternion.toArray(d, 10); d[14] = c.fov; d[15] = c.near; s.position.toArray(d, 16); s.target.position.toArray(d, 19);
    v.people.forEach((q, i) => {
      let k = HEAD + i * this.each; const g = q.mesh.group, B = q.mesh.mesh.skeleton.bones; d[k++] = g.visible ? 1 : 0; g.position.toArray(d, k); g.quaternion.toArray(d, k + 3); q.mesh.bones.hips.position.toArray(d, k + 7); k += 10;
      for (let j = 0; j < this.bones; j++, k += 4) B[j].quaternion.toArray(d, k);
    });
    const infos = last && last.infos.every((p, i) => p === v.players[i].info) ? last.infos : v.players.map((p) => p.info), B = v.blast, call = this.boom.last;
    if (call && !call.colour) { call.colour = B.colour.clone(); call.bubble = B.bubble.material.visible; }
    this.frames.push({ t: this.now, d, cut: !last || last.scene !== m.cut, scene: m.cut, infos, near: v.near ?? -1, joy: v.joy, veil: !!v.veiled, stand: !!v.fourth, events: this.events.length ? this.events : null,
      boom: call, bt: B.time.value, fade: B.fade.value, rise: B.rise.value, ending: B.ending, sign: this.sign?.last ?? null, st: v.sign?.t ?? 99,
      hit: m.net && m.tick - m.net.t < 200 ? { side: m.net.side, y: m.net.y, z: m.net.z, age: (m.tick - m.net.t) / 60 } : null,
      wild: v.powers ? Powers.look(m) : null,
      arcade: v.arcade ? { fire: m.fire, ball: { x: m.ball.x, y: m.ball.y, z: m.ball.z, vx: m.ball.vx, vz: m.ball.vz, owner: m.ball.owner, shot: !!m.ball.shot, hot: m.ball.hot, over: m.ball.over }, players: m.players.map((p) => ({ x: p.x, z: p.z, vx: p.vx, vz: p.vz, sprint: p.sprint, gk: p.gk, stamina: p.stamina, hot: p.hot })) } : null });
    this.events = [];
  }

  // Start from a little before the last goal, or else from ten seconds ago.
  open() {
    const v = this.v, B = v.blast, c = v.cam, goal = this.goals.at(-1);
    this.was = { ball: v.ball.quaternion.clone(), fov: c.fov, near: c.near, star: v.near, boom: this.boom.last, b: [B.time.value, B.fade.value, B.rise.value, B.ending, B.quake, B.thin, B.n, B.sum], sign: this.sign?.last ?? null, st: v.sign?.t };
    this.kept = []; this.playing = this.running = true; this.speed = 1; this.clock = performance.now(); this.seek(goal === undefined ? this.end - 10 : goal - 6);
  }
  seek(t) { this.t = this.at = clamp(t, this.start, this.end); this.sweep(); }
  sweep() { for (const q of this.v.arcade?.p ?? []) q.life = 0; this.v.powers?.sweep(); } // sparks belong to the moment we left

  close() {
    if (!this.playing) return; const v = this.v, B = v.blast, w = this.was; this.playing = this.running = false;
    this.kept.forEach((_, i) => this.dress(i, null)); v.ball.quaternion.copy(w.ball); Object.assign(v.cam, { fov: w.fov, near: w.near }); v.cam.updateProjectionMatrix(); v.star(w.star ?? -1); this.sweep();
    this.explosion(w.boom); [B.time.value, B.fade.value, B.rise.value, B.ending, B.quake, B.thin, B.n, B.sum] = w.b; if (this.sign) { this.sign.again(w.sign); v.sign.t = w.st; }
  }

  // Someone who has since been substituted gets their body back for a while. info null: as it is in the match.
  dress(i, info) {
    const v = this.v, q = v.players[i], keep = this.kept[i], live = keep ?? q; info ??= live.info; if (q.info === info) return;
    if (v.near === i) v.star(-1);
    if (!keep) { this.kept[i] = { mesh: q.mesh, anim: q.anim, info: q.info }; q.mesh.group.removeFromParent(); q.mesh = { dispose() {} }; }
    if (info === live.info) { q.mesh.dispose(); Object.assign(q, keep); v.scene.add(q.mesh.group); delete this.kept[i]; } else v.swap(i, info);
  }

  explosion(call) { const B = this.v.blast; this.boom.again(call); if (call?.colour) { B.colour.copy(call.colour); B.bubble.material.visible = call.bubble; } }

  // The last frame at or before t.
  find(t) { let a = 0, b = this.frames.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (this.frames[m].t <= t) a = m; else b = m - 1; } return a; }

  // Called by view.draw() in place of drawing the match.
  draw() {
    const v = this.v, now = performance.now(), real = Math.min(0.1, (now - this.clock) / 1000), from = this.t; this.clock = now;
    if (this.running) { this.t = Math.min(this.end, this.t + real * this.speed); if (this.t >= this.end) this.running = false; }
    const dt = this.t - from, n = this.find(this.t), f = this.frames[n], g = this.frames[n + 1] ?? f, u = g === f || g.cut ? 0 : clamp((this.t - f.t) / (g.t - f.t), 0, 1), a = f.d, b = g.d;
    const mid = (o, k, far) => { const w = Math.hypot(b[k] - a[k], b[k + 1] - a[k + 1], b[k + 2] - a[k + 2]) > far ? 0 : u; o.set(lerp(a[k], b[k], w), lerp(a[k + 1], b[k + 1], w), lerp(a[k + 2], b[k + 2], w)); return w; };
    mid(v.ball.position, 0, 4); turn(v.ball.quaternion, a, b, 3, u);
    v.people.forEach((q, i) => {
      if (i < f.infos.length) this.dress(i, f.infos[i]); const G = q.mesh.group, B = q.mesh.mesh.skeleton.bones; let k = HEAD + i * this.each; G.visible = a[k++] > 0; if (!G.visible) return;
      const w = mid(G.position, k, 1.5); turn(_q, a, b, k + 3, w); G.rotation.set(0, 2 * Math.atan2(_q.y, _q.w), 0); mid(q.mesh.bones.hips.position, k + 7, 9); k += 10; for (let j = 0; j < this.bones; j++, k += 4) turn(B[j].quaternion, a, b, k, w);
    });
    v.lamps.update(v.people);
    for (const m of [...v.rings, v.tri, v.drop]) m.visible = false; v.kick.hide();
    v.veil(!v.free && f.veil); v.stand(!!v.free || f.stand);

    const c = v.cam, B = v.blast;
    if (v.free) v.free.place(v); else {
      const w = mid(c.position, 7, 1.5); turn(c.quaternion, a, b, 10, w); c.fov = lerp(a[14], b[14], w); c.near = a[15]; c.updateProjectionMatrix(); if (v.near !== f.near) v.star(f.near);
      mid(v.sun.position, 16, 1.5); mid(v.sun.target.position, 19, 1.5);
    }
    this.explosion(f.boom); B.time.value = f.bt + this.t - f.t; B.fade.value = f.fade; B.rise.value = f.rise; B.ending = f.ending; B.update(0); if (B.flags) B.flags.material.uniforms.uT.value += dt;
    if (this.sign) { this.sign.again(f.sign); v.sign.t = f.st + this.t - f.t; v.sign.update(0, c); if (v.free) v.sign.mesh.visible = false; }
    v.stadium.update(dt, f.joy, f.hit && { ...f.hit, age: f.hit.age + this.t - f.t }, B);
    if (v.arcade) { if (dt > 0) for (let i = this.find(this.at) + 1; i <= n; i++) if (this.frames[i].events) v.arcade.onEvents(this.frames[i].events, this.frames[i].arcade); v.arcade.update(dt, f.arcade, v.ball.position, v.r.domElement.height, c.fov); }
    if (v.powers) { if (dt > 0) for (let i = this.find(this.at) + 1; i <= n; i++) if (this.frames[i].events) v.powers.onEvents(this.frames[i].events); v.powers.update(dt, f.wild, v.ball, v.r.domElement.height, c.fov); }
    this.at = this.t; v.film.render(v.scene, c, this.running ? real : 0, f.cut);
  }
}
