// The player on the menu screens. On My player he stands under a spotlight; on the title page he does tricks with the
// ball (tricks.js) at night, with the camera moving around him.
import * as T from '../../vendor/three.js';
import { makePlayerMesh } from './body.js';
import { Animator } from './anim.js';
import { Tricks } from './tricks.js';
import { makeBall } from './ball.js';
import { makeSky, picture, grass } from './stadium.js';

const BACK = await picture('backdrop.jpg'); BACK.wrapS = T.MirroredRepeatWrapping; // the camera can turn past its edge
const CALM = matchMedia('(prefers-reduced-motion: reduce)');

const { sin, cos, max } = Math;
function glow() {
  const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = c.height = 128; const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,250,232,1)'); g.addColorStop(0.18, 'rgba(255,226,150,.65)'); g.addColorStop(0.5, 'rgba(255,196,80,.16)'); g.addColorStop(1, 'rgba(255,180,60,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
}

export class Showroom {
  constructor(renderer) {
    this.r = renderer; this.scene = new T.Scene(); this.cam = new T.PerspectiveCamera(26, 1, 0.1, 400);
    const { map } = makeSky(renderer); this.scene.environment = map; this.scene.environmentIntensity = 0.7; this.env = map;
    const key = (this.key = new T.DirectionalLight('#fff1dd', 3)); key.position.set(2.2, 4, 3.6); key.castShadow = true; key.shadow.mapSize.setScalar(1024); Object.assign(key.shadow.camera, { left: -2, right: 2, top: 2.6, bottom: -1 }); key.shadow.bias = -0.0008; key.shadow.normalBias = 0.02;
    const rim = (this.rim = new T.DirectionalLight('#e6eeff', 1.5)), rim2 = (this.rim2 = new T.DirectionalLight('#bcd2ff', 0)), fill = (this.fill = new T.HemisphereLight('#c8dcff', '#33502a', 0.9)); rim.position.set(-3, 3, -3); this.scene.add(key, rim, rim2, fill);
    // Our own stadium, out of focus, and real grass underfoot that fades into it.
    const night = (this.night = { value: 0 }), far = (this.far = { value: 4.9 }), wall = new T.MeshBasicMaterial({ map: BACK, toneMapped: false, depthWrite: false });
    wall.onBeforeCompile = (s) => { s.uniforms.night = night; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float night;').replace('#include <map_fragment>', `#include <map_fragment>
        float lamp = smoothstep(0.62, 0.95, min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b))); // the stands go dark, the lamps stay lit
        diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.30, 0.36, 0.50), vec3(1.25), lamp), night);`); };
    const back = (this.back = new T.Mesh(new T.PlaneGeometry(1, 1), wall)); back.renderOrder = -1; this.scene.add(back);
    const turf = new T.MeshStandardMaterial({ roughness: 1, transparent: true, envMapIntensity: 0.15 });
    turf.onBeforeCompile = (s) => {
      s.uniforms.blades = { value: grass }; s.uniforms.night = night; s.uniforms.far = far;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vG; varying float vFar;').replace('#include <project_vertex>', '#include <project_vertex>\nvG = position.xz; vFar = -mvPosition.z;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vG; varying float vFar; uniform sampler2D blades; uniform float night, far;').replace('#include <map_fragment>', `
        vec3 g = texture2D(blades, vG / 0.8).rgb; float m = dot(texture2D(blades, mat2(0.8, 0.6, -0.6, 0.8) * vG / 5.3, 3.2).rgb, vec3(2.5, 5.0, 0.83));
        diffuseColor = vec4(g * mix(1.0, m, 0.35) * vec3(0.44, 0.68, 0.30), smoothstep(far + 9.0 - 2.5 * night, far + 2.5 - 1.5 * night, vFar));`).replace('#include <opaque_fragment>', `outgoingLight *= mix(1.0, 0.62 * smoothstep(5.0, 0.4, length(vG)) + 0.13, night); // a pool of light around him
        #include <opaque_fragment>`);
    };
    const floor = new T.Mesh(new T.PlaneGeometry(46, 46).rotateX(-Math.PI / 2), turf); floor.receiveShadow = true; floor.position.z = 0; this.scene.add(floor);
    this.ball = makeBall(); this.ball.visible = false; this.scene.add(this.ball);
    this.flash = new T.Sprite(new T.SpriteMaterial({ map: glow(), blending: T.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, toneMapped: false })); this.flash.visible = false; this.scene.add(this.flash);
    this.playing = false; this.band = [0.12, 0.48]; this.turn = 0; this.spin = 0; this.close = 0; this.closeNow = 0; this.shift = 0.22;
  }
  show(info, kit) {
    this.mesh?.dispose(); this.mesh = makePlayerMesh(info, kit, { detail: 1024 }); this.h = info.height / 180;
    this.scene.add(this.mesh.group); this.anim = new Animator(this.mesh, 0.2); this.tricks = new Tricks(this.mesh, this.tricks?.t, info.foot === 'L');
  }
  // Tricks (the title page) or standing still (My player).
  set play(on) {
    if (on === this.playing) return; this.playing = on; this.ball.visible = this.flash.visible = on; this.night.value = on ? 1 : 0; this.scene.environmentIntensity = on ? 0.6 : 0.7;
    const { key, rim, rim2, fill } = this; key.intensity = on ? 3.3 : 3; rim.intensity = on ? 1.9 : 1.5; rim2.intensity = on ? 1.1 : 0; fill.intensity = on ? 0.95 : 0.9;
    if (on) { key.position.set(3.4, 3.3, 3.2); rim.position.set(-4, 1.9, -1.2); rim2.position.set(-0.3, 1.8, -4); } else { key.position.set(2.2, 4, 3.6); rim.position.set(-3, 3, -3); }
  }
  resize(w, h) { this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.w = w; this.h2 = h; }
  draw(dt) {
    if (!this.mesh) return; if (this.playing) return this.perform(dt);
    this.anim.update(dt, { speed: 0, forward: 0, side: 0, lean: 0, idle: true });
    this.turn += (this.spin - this.turn) * Math.min(1, dt * 7); this.mesh.group.rotation.y = this.turn + 0.25;
    this.closeNow += (this.close - this.closeNow) * Math.min(1, dt * 4);
    const k = this.closeNow, wide = this.cam.aspect > 1, y = this.h * (0.95 + k * 0.71), d = (wide ? 4.9 : 7.6) * (1 - k * 0.7);
    this.cam.position.set(0, y + 0.18, d); this.cam.lookAt(0, y - (wide ? 0 : (1 - k * 0.76) * 0.8), 0);
    // Slide the picture sideways so the player stands beside the menu.
    this.behind(0, d, 82, 7.1); this.aside(wide);
    this.r.render(this.scene, this.cam);
  }
  aside(wide) { if (wide) this.cam.setViewOffset(this.w, this.h2, -this.w * this.shift, 0, this.w, this.h2); else this.cam.clearViewOffset(); }
  // The stadium picture stands 45 m from the camera and slides past as the camera goes around.
  behind(around, d, size, y, slide = 0) {
    const W = 170, s = sin(around), c = cos(around); this.far.value = d; this.back.position.set(-40 * s, y, -40 * c); this.back.rotation.y = around; this.back.scale.set(W, size * 0.5625, 1);
    BACK.repeat.x = W / size; BACK.offset.x = 0.5 - W / size / 2 - (around * 45) / size + slide;
  }
  perform(dt) {
    const k = this.tricks, wide = this.cam.aspect > 1, size = this.mesh.size, g = this.mesh.group; g.rotation.y = 0; this.closeNow = 0;
    if (CALM.matches) k.seek(1.3); else k.update(dt);
    // On an upright screen he plays between the logo and the buttons: band says where that is, as shares of the height.
    const { around: a, far, look, back } = k.view, [top, end] = this.band, tall = max(0.8, 2.35 * size) / max(0.2, end - top);
    const d = wide ? far * max(0.92, size) : max(tall, (2.3 * size) / this.cam.aspect) / 2 / Math.tan((this.cam.fov * Math.PI) / 360), y = wide ? look * size : 1.06 * size;
    this.ball.position.copy(k.ball).multiplyScalar(size); this.ball.quaternion.copy(k.turn); this.ball.visible = k.seen;
    this.flash.position.copy(k.meet[k.meet.length - 1].p).multiplyScalar(size); this.flash.material.opacity = k.flash * 0.8; this.flash.scale.setScalar(0.5 + 1.3 * (1 - k.flash));
    this.cam.position.set(sin(a) * d, 0.62, cos(a) * d - back); this.cam.lookAt(0, y, -back);
    this.behind(a, d, 44, 4.2, 0.35); if (wide) this.aside(true); else this.cam.setViewOffset(this.w, this.h2, 0, (0.5 - (top + end) / 2) * this.h2, this.w, this.h2);
    this.r.render(this.scene, this.cam);
  }
  dispose() { this.mesh?.dispose(); this.env.dispose(); }
}
