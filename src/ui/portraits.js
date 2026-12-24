// Draws head-and-shoulders pictures of the game's own player bodies, framed like the photos.
// They share the game's one graphics context: main.js calls work() just before it draws the screen,
// so the picture is copied out and painted over within the same frame.
import * as T from '../../vendor/three.js';
import { makePlayerMesh } from '../render/body.js';
import { hairReady } from '../render/looks.js';
import { loadLogo } from '../data/logos.js';
import { Animator } from '../render/anim.js';

const W = 360, H = 480, VIEW = 0.66, EYE = 0.37; // VIEW: metres from top to bottom. EYE: how far down the eyes sit
export const KEEPER = { shirt: '#3bbf6b', shirt2: '#3bbf6b', pattern: 'plain', sleeves: '#3bbf6b', shorts: '#1d6b39', socks: '#3bbf6b', number: '#ffffff' };

export class Portraits {
  constructor(renderer, room) {
    this.r = renderer; this.queue = []; this.done = new Map(); this.wait = 0;
    this.scene = new T.Scene(); this.scene.environment = room.env; this.scene.environmentIntensity = 0.75;
    const key = new T.DirectionalLight('#fff1dd', 2.9), rim = new T.DirectionalLight('#a9c6ff', 3.2), low = new T.DirectionalLight('#ffffff', 0.7);
    key.position.set(1.6, 2.6, 3); rim.position.set(-2.4, 2.4, -2.2); low.position.set(-2, 1, 3); this.scene.add(key, rim, low, new T.HemisphereLight('#dbe7ff', '#4a5260', 0.9));
    this.cam = new T.PerspectiveCamera(16, W / H, 0.1, 20);
  }
  get(p, kit) {
    const id = [p.id, p.n, p.height, JSON.stringify(p.look), kit.shirt, kit.shirt2, kit.club?.id].join('|');
    if (!this.done.has(id)) {
      let ready; const job = new Promise((r) => { ready = r; });
      this.done.set(id, job); const add = () => this.queue.push({ p, kit, ready }); Promise.all([kit.club && loadLogo(kit.club), hairReady(p.look)]).then(add); // the shirt needs its logo first, and the head its hair
      if (this.done.size > 160) this.done.delete(this.done.keys().next().value);
    }
    return this.done.get(id);
  }
  // One portrait every third frame, newest first, so scrolling and music stay smooth.
  work(all = false) {
    if (!this.queue.length || (!all && this.wait-- > 0)) return; this.wait = 2;
    do { const j = this.queue.pop(); j.ready(this.draw(j.p, j.kit)); } while (all && this.queue.length);
  }
  draw(p, kit) {
    const r = this.r, gk = p.pos === 'GK', m = makePlayerMesh(p, gk ? { ...KEEPER, club: kit.club } : kit, { detail: 512, keeper: gk, shadow: false }), a = new Animator(m, 0.2);
    m.closeUp(true, false); a.update(1 / 60, { speed: 0, forward: 0, side: 0, lean: 0, idle: true }); m.group.rotation.y = 0.22; this.scene.add(m.group); m.group.updateMatrixWorld(true);
    const at = new T.Vector3(); (m.bones?.head ?? m.group).getWorldPosition(at);
    const eye = at.y + 0.1 * (p.height / 180), mid = eye - VIEW * (0.5 - EYE), d = VIEW / 2 / Math.tan((this.cam.fov / 2) * Math.PI / 180);
    this.cam.position.set(at.x, mid + 0.03, at.z + d); this.cam.lookAt(at.x, mid, at.z);
    const ratio = r.getPixelRatio(), size = r.getSize(new T.Vector2()), k = Math.min(1, (size.y * ratio) / H, (size.x * ratio) / W), w = Math.floor(W * k), hh = Math.floor(H * k), alpha = r.getClearAlpha();
    r.setClearAlpha(0); r.setViewport(0, 0, w / ratio, hh / ratio); r.setScissor(0, 0, w / ratio, hh / ratio); r.setScissorTest(true); r.clear(); r.render(this.scene, this.cam);
    const c = document.createElement('canvas'); c.width = W; c.height = H; c.getContext('2d').drawImage(r.domElement, 0, r.domElement.height - hh, w, hh, 0, 0, W, H);
    r.setScissorTest(false); r.setViewport(0, 0, size.x, size.y); r.setClearAlpha(alpha); m.dispose(); m.group.removeFromParent();
    return c;
  }
}
