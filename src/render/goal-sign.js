// Arcade: the scorer's name with the team's badge under it, bursting out of the explosion.
import * as T from '../../vendor/three.js';
import { badgeImage } from '../ui/badge.js';

const W = 1280, H = 960, FONT = '"Sofia Narrow", "Arial Narrow", Arial, sans-serif', HOLD = 2, STAY = 0.35; // seconds shown, seconds to leave
export const SIGN = HOLD;

export class GoalSign {
  constructor(scene, teams) {
    this.c = document.createElement('canvas'); this.c.width = W; this.c.height = H; this.badges = []; this.t = 99;
    teams.forEach((t, i) => badgeImage(t).then((p) => { this.badges[i] = p; }));
    this.map = new T.CanvasTexture(this.c); this.map.colorSpace = T.SRGBColorSpace; this.map.anisotropy = 4;
    this.mesh = new T.Mesh(new T.PlaneGeometry(W / H, 1), new T.MeshBasicMaterial({ map: this.map, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false }));
    this.mesh.renderOrder = 9; this.mesh.visible = false; this.mesh.frustumCulled = false; scene.add(this.mesh); this.at = new T.Vector3();
  }
  show(name, side, [c1, c2], at) {
    const g = this.c.getContext('2d'), b = this.badges[side], text = name.toUpperCase(); g.clearRect(0, 0, W, H); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    let px = 270; g.font = `italic 900 ${px}px ${FONT}`; px = Math.floor(px * Math.min(1, (W - 120) / g.measureText(text).width)); g.font = `italic 900 ${px}px ${FONT}`; this.wide = Math.max(660, g.measureText(text).width + 90) / H; // how much of the canvas is used
    if (b) { const bw = b.naturalWidth || b.width, bh = b.naturalHeight || b.height, k = Math.min(640 / bw, 640 / bh), w = bw * k, h = bh * k; g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 36; g.shadowOffsetY = 10; g.drawImage(b, (W - w) / 2, 300 + (640 - h) / 2, w, h); }
    g.shadowColor = 'rgba(0,0,0,.65)'; g.shadowBlur = 24; g.shadowOffsetY = 10; g.strokeStyle = '#0a0d14'; g.lineWidth = px * 0.2; g.strokeText(text, W / 2, 155); // white letters on a dark rim: easy to read over fire of any colour
    g.shadowColor = 'transparent'; g.strokeStyle = [c1, c2].find((c) => { const v = new T.Color(c).getHSL({}, T.SRGBColorSpace); return v.l > 0.3 && v.l < 0.85; }) ?? '#ffd23c'; g.lineWidth = px * 0.09; g.strokeText(text, W / 2, 155); g.fillStyle = '#ffffff'; g.fillText(text, W / 2, 155);
    this.map.needsUpdate = true; this.at.copy(at); this.t = 0;
  }
  end() { this.t = Math.max(this.t, HOLD); }
  // Springs out of the goal and stays on the screen beside it, the same size from near and far.
  update(dt, cam) {
    this.t += dt; const t = this.t - 0.12, m = this.mesh; m.visible = t > 0 && this.t < HOLD + STAY; if (!m.visible) return;
    cam.updateMatrixWorld(); const p = _p.copy(this.at).applyMatrix4(cam.matrixWorldInverse); if (p.z > -1) { m.visible = false; return; }
    const hh = Math.tan((cam.fov * Math.PI) / 360) * -p.z, hw = hh * cam.aspect, size = Math.min(hh * 1.05, (hw * 1.8) / this.wide), grow = 1 - Math.exp(-t * 11) * Math.cos(t * 13), out = Math.max(0, (this.t - HOLD) / STAY);
    const mx = hw - (size * this.wide) / 2, my = hh - size / 2; p.x = Math.min(mx * 0.98, Math.max(-mx * 0.98, p.x)); p.y = Math.min(my * 0.8, Math.max(-my * 0.9, p.y + hh * 0.12));
    m.position.copy(p.applyMatrix4(cam.matrixWorld)); m.quaternion.copy(cam.quaternion); m.scale.setScalar(Math.max(0.01, size * grow * (1 + out * 0.4))); m.material.opacity = Math.min(1, t * 12) * (1 - out);
  }
  dispose() { this.map.dispose(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.mesh.removeFromParent(); }
}
const _p = new T.Vector3();
