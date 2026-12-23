// The player on the menu screens, under a spotlight.
import * as T from '../../vendor/three.js';
import { makePlayerMesh } from './body.js';
import { Animator } from './anim.js';
import { makeSky, picture, grass } from './stadium.js';

const BACK = await picture('backdrop.jpg');

export class Showroom {
  constructor(renderer) {
    this.r = renderer; this.scene = new T.Scene(); this.cam = new T.PerspectiveCamera(26, 1, 0.1, 400);
    const { map } = makeSky(renderer); this.scene.environment = map; this.scene.environmentIntensity = 0.7; this.env = map;
    const key = new T.DirectionalLight('#fff1dd', 3); key.position.set(2.2, 4, 3.6); key.castShadow = true; key.shadow.mapSize.setScalar(1024); Object.assign(key.shadow.camera, { left: -2, right: 2, top: 2.6, bottom: -1 }); key.shadow.bias = -0.0008; key.shadow.normalBias = 0.02;
    const rim = new T.DirectionalLight('#e6eeff', 1.5); rim.position.set(-3, 3, -3); this.scene.add(key, rim, new T.HemisphereLight('#c8dcff', '#33502a', 0.9));
    // Our own stadium, out of focus, and real grass underfoot that fades into it.
    const back = new T.Mesh(new T.PlaneGeometry(82, 46), new T.MeshBasicMaterial({ map: BACK, toneMapped: false, depthWrite: false })); back.position.set(0, 7.1, -40); this.scene.add(back);
    const turf = new T.MeshStandardMaterial({ roughness: 1, transparent: true, envMapIntensity: 0.15 });
    turf.onBeforeCompile = (s) => {
      s.uniforms.blades = { value: grass };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = position.xz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vG; uniform sampler2D blades;').replace('#include <map_fragment>', `
        vec3 g = texture2D(blades, vG / 0.8).rgb; float m = dot(texture2D(blades, mat2(0.8, 0.6, -0.6, 0.8) * vG / 5.3, 3.2).rgb, vec3(2.5, 5.0, 0.83));
        diffuseColor = vec4(g * mix(1.0, m, 0.35) * vec3(0.52, 0.68, 0.39), smoothstep(-9.0, -2.5, vG.y));`);
    };
    const floor = new T.Mesh(new T.PlaneGeometry(30, 24).rotateX(-Math.PI / 2), turf); floor.receiveShadow = true; floor.position.z = 0; this.scene.add(floor);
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
