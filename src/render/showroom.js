// The player on the menu screens, under a spotlight.
import * as T from '../../vendor/three.js';
import { makePlayerMesh } from './body.js';
import { Animator } from './anim.js';
import { makeSky } from './stadium.js';

export class Showroom {
  constructor(renderer) {
    this.r = renderer; this.scene = new T.Scene(); this.cam = new T.PerspectiveCamera(26, 1, 0.1, 400);
    const { sky, map } = makeSky(renderer); this.scene.add(sky); this.scene.environment = map; this.scene.environmentIntensity = 0.7; this.env = map;
    const key = new T.DirectionalLight('#fff1dd', 3); key.position.set(2.2, 4, 3.6); key.castShadow = true; key.shadow.mapSize.setScalar(1024); Object.assign(key.shadow.camera, { left: -2, right: 2, top: 2.6, bottom: -1 }); key.shadow.bias = -0.0008; key.shadow.normalBias = 0.02;
    const rim = new T.DirectionalLight('#8fb8ff', 2.6); rim.position.set(-3, 3, -3); this.scene.add(key, rim, new T.HemisphereLight('#c8dcff', '#33502a', 0.9));
    const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'), q = g.createRadialGradient(256, 256, 20, 256, 256, 256); q.addColorStop(0, '#5d9a45'); q.addColorStop(0.5, '#35692a'); q.addColorStop(1, 'rgba(18,34,40,0)'); g.fillStyle = q; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 6000; i++) { g.strokeStyle = `rgba(${Math.random() < 0.5 ? '10,30,5' : '170,210,110'},.10)`; const x = Math.random() * 512, y = Math.random() * 512; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 1, y - 5); g.stroke(); }
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace;
    const floor = new T.Mesh(new T.CircleGeometry(3.4, 48).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ map: t, transparent: true, roughness: 1 })); floor.receiveShadow = true; this.scene.add(floor);
    this.turn = 0; this.spin = 0; this.close = 0; this.closeNow = 0; this.shift = 0.22;
  }
  show(info, kit) {
    this.mesh?.dispose(); this.mesh = makePlayerMesh(info, kit, { detail: 1024 }); this.h = info.height / 180;
    this.scene.add(this.mesh.group); this.anim = new Animator(this.mesh, 0.2);
  }
  resize(w, h) { this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.w = w; this.h2 = h; }
  draw(dt) {
    if (!this.mesh) return;
    this.anim.update(dt, { speed: 0, forward: 0, side: 0, lean: 0, idle: true });
    this.turn += (this.spin - this.turn) * Math.min(1, dt * 7); this.mesh.group.rotation.y = this.turn + 0.25;
    this.closeNow += (this.close - this.closeNow) * Math.min(1, dt * 4);
    const k = this.closeNow, wide = this.cam.aspect > 1, y = this.h * (0.95 + k * 0.71), d = (wide ? 4.9 : 7.6) * (1 - k * 0.7);
    this.cam.position.set(0, y + 0.18, d); this.cam.lookAt(0, y - (wide ? 0 : (1 - k * 0.76) * 0.8), 0);
    // Slide the picture sideways so the player stands beside the menu.
    if (wide) this.cam.setViewOffset(this.w, this.h2, -this.w * this.shift, 0, this.w, this.h2); else this.cam.clearViewOffset();
    this.r.render(this.scene, this.cam);
  }
  dispose() { this.mesh?.dispose(); this.env.dispose(); }
}
