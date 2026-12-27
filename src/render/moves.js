// Movements that are only for the eye: a goalkeeper's dive from the push to getting up again, a penalty run-up and kick,
// and what a scorer does afterwards. The match knows where the ball is stopped and when; how a body gets there comes
// from real players, measured frame by frame (assets/moves.bin, made by tools/art/moves.py).
// Each one says every picture where the player stands and which way they face (x, z, yaw), how fast they run (vx, vz),
// and step(dt) gives the action to draw, or null for running and standing as usual.
import * as T from '../../vendor/three.js';
import { CLIPS, hipsAt } from './motion.js';
export { CLIPS };

const { sin, cos, min, max, abs, exp, PI, sqrt, atan2, hypot } = Math;
const clamp = (v, a, b) => min(b, max(a, v)), lerp = (a, b, t) => a + (b - a) * t, ss = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const wrap = (a) => a - 2 * PI * Math.round(a / (2 * PI));
const kinds = (type) => Object.values(CLIPS).filter((c) => c.type === type).map((c) => c.kind);
export const PARTIES = kinds('party'), DIVES = kinds('dive'), KICKS = kinds('pen');

class Move {
  constructor({ x, z, yaw, speed = 0 }) { Object.assign(this, { x, z, yaw, speed, t: 0 }); }
  get vx() { return sin(this.yaw) * this.speed; }
  get vz() { return cos(this.yaw) * this.speed; }
}

// Off towards the crowd, and at full speed into a celebration. aim: which way to run. clip: which celebration.
export class Party extends Move {
  constructor(at, { aim, clip, mirror = false, run = 0.6, pace = 4.4 }) { super({ ...at, speed: min(at.speed ?? 0, 5) }); Object.assign(this, { aim, clip, mirror, run, pace, at: -1, turn: 0 }); }
  step(dt) {
    this.t += dt;
    if (this.at < 0) {
      const e = wrap(this.aim - this.yaw); this.turn += (clamp(e * 6, -5.2, 5.2) - this.turn) * min(1, dt * 9); this.yaw += this.turn * dt;
      this.speed += (this.pace - this.speed) * (1 - exp(-dt * 3.4)) * (abs(e) > 1.2 ? 0.45 : 1); this.x += this.vx * dt; this.z += this.vz * dt;
      if (this.t < this.run || abs(e) > 0.12) return null;
      this.at = this.t; this.speed = 0;
    }
    return { type: 'celebrate', clip: this.clip, mirror: this.mirror, t: this.t - this.at };
  }
}

// A dive. to: where the hands go, { side: metres to their left, y: metres up }. size: of the player. The recording is stretched sideways
// so that at the moment the match says, the hands are there; the arms make up the rest.
export class Dive extends Move {
  // out: metres further forward once they have landed
  // linger: seconds a beaten goalkeeper stays down
  constructor(at, { clip, to, size, up = 1, out = 0 }) {
    super(at); this.from = { x: at.x, z: at.z }; this.out = out; this.line = at.yaw; this.yaw = at.yaw + (this.off = wrap((at.turn ?? at.yaw) - at.yaw)); this.linger = 0; const c = (this.c = CLIPS[clip]); this.clip = clip; this.up = up; this.mirror = Math.sign(to.side) !== Math.sign(c.side); this.tau = c.push;
    const reach = abs(to.side) / size, y = to.y / size; this.wide = clamp((reach - c.hand[0]) / c.hip, 0.2, 2.1);
    const dy = y - c.hand[1]; this.lift = clamp(dy * 0.55, 0, 0.5); this.roll = -Math.sign(to.side) * clamp(dy * -0.42, -0.42, 0.12);
    const s = to.side, a = this.line; this.to = { x: at.x + s * cos(a) + 0.25 * sin(a), y: to.y, z: at.z - s * sin(a) + 0.25 * cos(a) }; // a little in front of them
    this.top = hipsAt(clip, c.hit) + this.lift; this.down = 0; this.fall = min(1, (c.land - c.hit) / (0.6 * sqrt((2 * max(0.05, this.top - hipsAt(clip, c.land))) / 9.8))); // the way down takes as long as a real fall
  }
  step(dt, act) {
    const c = this.c; this.t += dt; this.yaw = this.line + this.off * (1 - ss(0, 0.22, this.t));
    if (act?.type === 'dive' && act.t < 0.3 && this.tau < c.hit) this.tau = max(this.tau, lerp(c.push, c.hit, act.t / 0.3)); else this.tau = max(this.tau + dt * (this.tau < c.hit ? 1 : this.tau < c.land ? this.fall : this.up * (this.tau > c.land + 0.2 && this.linger > 0 ? 0.12 : 1)), c.push);
    if (this.tau > c.land + 0.2) this.linger -= dt;
    const T = this.tau; let lift = this.lift * max(0, 1 - ((T - c.hit) / (c.hit - c.off)) ** 2); if (T > c.hit) { this.down += dt; lift = max(0, this.top - 4.9 * this.down ** 2 - hipsAt(this.clip, T)); }
    const out = this.out * ss(c.hit, c.land + 0.3, T); this.x = this.from.x + sin(this.line) * out; this.z = this.from.z + cos(this.line) * out;
    this.reach = ss(c.hit - 0.17, c.hit - 0.02, T) * (1 - ss(c.hit + 0.03, c.land, T));
    return { type: 'dive', rest: 0.12, clip: this.clip, mirror: this.mirror, t: T, wide: this.wide, lift, roll: this.roll * ss(c.push, c.hit, T) * (1 - ss(c.hit, c.land + 0.1, T)) };
  }
  get done() { return this.tau >= this.c.n / 30 - 0.1; }
}

// A run-up and a kick. ball: where it lies, dir: which way it goes, size: of the player, left: kicks with the left foot.
// t: seconds since the strike, negative before it.
export class Strike extends Move {
  constructor({ ball, dir, size, left, clip }) {
    const c = CLIPS[clip], m = (c.foot === 'L') !== !!left, g = m ? -1 : 1, yaw = dir - c.dir * g, X = c.ball[0] * g * size, Z = c.ball[1] * size;
    super({ x: ball.x - X * cos(yaw) - Z * sin(yaw), z: ball.z + X * sin(yaw) - Z * cos(yaw), yaw }); this.c = c; this.clip = clip; this.mirror = m;
    this.at = { x: this.x, z: this.z, yaw }; this.pace = c.pace * size; this.way = yaw + c.way * g;
  }
  step(dt, t) {
    const c = this.c, before = -c.hit - t, lead = 0.42; // seconds of getting going before the recording takes over
    if (before > 0) { const q = min(before, lead), v = this.pace * (1 - q / lead), d = this.pace * q * (1 - q / lead / 2); this.speed = v; this.yaw = lerp(this.way, this.at.yaw, 1 - ss(0, 0.2, q)); this.x = this.at.x - sin(this.way) * d; this.z = this.at.z - cos(this.way) * d; return null; }
    Object.assign(this, this.at); this.speed = 0; return { type: 'strike', clip: this.clip, mirror: this.mirror, t: c.hit + t };
  }
  get exit() { return this.pace; } // still running when it ends
}

// On the spot: a whole recording after a while, such as arms up or hands on the head. loop: to and fro for as long as it lasts, beginning at from (radians).
export class Stay extends Move {
  constructor(at, { clip, mirror = false, wait = 0, loop = false, from = 0 }) { super(at); this.speed = 0; Object.assign(this, { clip, mirror, wait, loop, from, len: (CLIPS[clip].n - 3) / 30 }); }
  step(dt) {
    // Whoever was still running, after a kick say, first comes to a stop on their own feet.
    if (this.speed > 0.35) { this.speed = max(0, this.speed - dt * (1.2 + this.speed * 1.3)); this.x += this.vx * dt; this.z += this.vz * dt; return null; }
    this.speed = 0; this.t += dt; const t = this.t - this.wait; if (t < 0) return null;
    return { type: 'stay', clip: this.clip, mirror: this.mirror, t: this.loop ? 0.05 + this.len * (0.5 - 0.5 * cos((t * PI * 0.75) / this.len + this.from)) : t, loop: this.loop };
  }
}

const swingTo = (bone, turn, w) => { bone.parent.getWorldQuaternion(qb); bone.quaternion.slerp(qb.invert().multiply(turn), w); bone.updateWorldMatrix(false, true); };
// Bend shoulder and elbow until the wrist (now at H) is at G. S, E and H are the joints as they are.
// low: how much the elbow hangs down instead of staying where it was, 0..1.
function bend(arm, fore, hand, low = 0) {
  const u = S.distanceTo(E), f = E.distanceTo(H), d = clamp(S.distanceTo(G), abs(u - f) + 0.01, (u + f) * 0.995), c = (u * u + d * d - f * f) / (2 * u * d);
  A.copy(G).sub(S).normalize(); P.copy(E).sub(S); P.addScaledVector(A, -P.dot(A)); if (P.lengthSq() < 1e-5) P.set(0, -1, 0).addScaledVector(A, A.y); P.normalize(); P.y -= 3 * low; P.addScaledVector(A, -P.dot(A)).normalize();
  G.copy(S).addScaledVector(A, d); B.copy(S).addScaledVector(A, u * c).addScaledVector(P, u * sqrt(max(0, 1 - c * c))); // hand, elbow
  swing(arm, A.copy(E).sub(S), P.copy(B).sub(S)); fore.getWorldPosition(E); hand.getWorldPosition(H); swing(fore, A.copy(H).sub(E), P.copy(G).sub(E));
}
// Bring both hands to a point, both palms on it, by bending shoulders and elbows. w: how far to go, 0..1.
const S = new T.Vector3(), E = new T.Vector3(), H = new T.Vector3(), G = new T.Vector3(), A = new T.Vector3(), B = new T.Vector3(), P = new T.Vector3(), q = new T.Quaternion(), qa = new T.Quaternion(), qb = new T.Quaternion();
const swing = (bone, a, b) => { q.setFromUnitVectors(a.normalize(), b.normalize()); bone.getWorldQuaternion(qa); bone.parent.getWorldQuaternion(qb); bone.quaternion.copy(qb.invert().multiply(q.multiply(qa))); bone.updateWorldMatrix(false, true); };
export function reachFor(mesh, to, w) {
  if (w < 0.01) return; const { bones: b, size, group } = mesh; group.updateWorldMatrix(true, true);
  for (const side of ['L', 'R']) {
    const arm = b['arm' + side], fore = b['fore' + side], hand = b['hand' + side]; arm.getWorldPosition(S); fore.getWorldPosition(E); hand.getWorldPosition(H);
    // the palm is a little past the wrist, and the two hands sit either side of the ball
    A.set(0, -0.09 * size, 0).applyQuaternion(hand.getWorldQuaternion(qa)); b.clavL.getWorldPosition(B); b.clavR.getWorldPosition(G); B.sub(G).normalize().multiplyScalar(side === 'L' ? 0.09 : -0.09);
    G.set(to.x, to.y, to.z).add(B).sub(A).lerp(H, 1 - w);
    bend(arm, fore, hand);
  }
}

// A ball held in both hands: a palm on either side of it, fingers forward, in to the chest within half a second of the catch and clear of
// the body and the legs. It turns with the hands and not by itself.
const BALL = 0.11, PALM = 0.022, AWAY = [['spine', 'neck', 0.13], ['legL', 'shinL', 0.085], ['legR', 'shinR', 0.085], ['shinL', 'footL', 0.06], ['shinR', 'footR', 0.06]]; // half a hand's thickness; how thick the body is
const at = new T.Vector3(), across = new T.Vector3(), ahead = new T.Vector3(), over = new T.Vector3(), slip = new T.Vector3(), turned = new T.Quaternion(), M = new T.Matrix4(), side1 = new T.Vector3();
export class Grip {
  constructor(mesh) { this.mesh = mesh; this.t = -1; this.w = 0; this.gap = new T.Vector3(); this.as = new T.Quaternion(); this.turn = new T.Quaternion(); }
  // ball: the ball's mesh, as it was drawn last. held: in these hands now
  update(dt, ball, held) {
    if (!held) { this.w = this.t < 0 ? 0 : max(0, this.w - dt * 5); if (this.w <= 0) { this.t = -1; return; } } else { this.w = 1; this.t = max(0, this.t) + (this.t < 0 ? 0 : dt); }
    const { bones: b, size, group } = this.mesh, caught = held && this.t === 0, k = ss(0, 0.45, this.t); group.updateWorldMatrix(true, true);
    // where the hands are in the recording, and the line from one to the other
    b.handL.getWorldPosition(S); b.handR.getWorldPosition(E); A.set(0, -0.09 * size, 0); S.add(P.copy(A).applyQuaternion(b.handL.getWorldQuaternion(qa))); E.add(P.copy(A).applyQuaternion(b.handR.getWorldQuaternion(qa)));
    at.copy(S).add(E).multiplyScalar(0.5); across.copy(S).sub(E); b.clavL.getWorldPosition(S); b.clavR.getWorldPosition(E); side1.copy(S).sub(E).normalize(); S.add(E).multiplyScalar(0.5);
    b.chest.getWorldQuaternion(qa); b.chest.getWorldPosition(P); at.lerp(P.add(A.set(0, 0.04, 0.33).multiplyScalar(size).applyQuaternion(qa)), k);
    if (caught) this.gap.copy(ball.position).sub(at).clampLength(0, 0.3); else this.gap.multiplyScalar(exp(-dt * 12)); at.add(this.gap);
    for (const [from, to, r] of AWAY) { b[from].getWorldPosition(E); b[to].getWorldPosition(H); H.sub(E); P.copy(at).sub(E); const u = clamp(P.dot(H) / H.lengthSq(), 0, 1); P.addScaledVector(H, -u); const d = P.length(), need = BALL + r * size; if (d < need && d > 1e-4) at.addScaledVector(P, ((need - d) / d) * ss(0, 0.15, this.t)); }
    at.y = max(at.y, BALL + 0.02);
    // fingers point from the shoulders to the ball; at the chest, straight ahead
    ahead.copy(at).sub(S).normalize().lerp(A.set(0, 0.1, 1).applyQuaternion(qa), k).normalize();
    across.normalize().lerp(side1, max(k, 0.25)); across.addScaledVector(ahead, -across.dot(ahead)).normalize();
    // x across, y back along the fingers, z the rest. Hands on a ball turn no faster than this, as seen from the chest
    turned.setFromRotationMatrix(M.makeBasis(across, A.copy(ahead).negate(), over.crossVectors(across, A))).premultiply(q.copy(qa).invert()); if (caught) this.as.copy(turned); else this.as.rotateTowards(turned, dt * 6);
    turned.copy(qa).multiply(this.as); across.set(1, 0, 0).applyQuaternion(turned); ahead.set(0, -1, 0).applyQuaternion(turned); slip.set(0, 0, 0);
    const low = 0.8 * ss(0.3, 1.1, this.t) * max(0, over.set(0, 1, 0).applyQuaternion(qa).y); // standing, the elbows hang
    for (const side of ['L', 'R']) {
      const arm = b['arm' + side], fore = b['fore' + side], hand = b['hand' + side], g = side === 'L' ? 1 : -1; arm.getWorldPosition(S); fore.getWorldPosition(E); hand.getWorldPosition(H);
      B.copy(at).addScaledVector(across, g * (BALL + PALM * size)).addScaledVector(ahead, -0.09 * size); G.copy(H).lerp(B, this.w); side1.copy(G); bend(arm, fore, hand, low * this.w); swingTo(hand, turned, this.w); slip.add(hand.getWorldPosition(H).sub(side1));
    }
    if (!held) return;
    if (caught) this.turn.copy(turned).invert().multiply(ball.quaternion);
    ball.position.copy(at).addScaledVector(slip, 0.5); ball.quaternion.copy(turned).multiply(this.turn); // what the arms could not reach, the ball gives way
  }
}
