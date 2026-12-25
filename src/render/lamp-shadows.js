// The faint shadows of the other floodlights. One lamp casts the real shadow (the sun in view.js). At a night match every
// player has three more, paler and pointing other ways: here they are soft pictures laid on the grass, all in one call.
import * as T from '../../vendor/three.js';
import { canvas } from './stands.js';

// Which way each falls, how long for someone 1 m tall, and how dark.
const LAMPS = [[1.05, 0.5, 1.2, 0.12], [0.75, -0.8, 1.4, 0.08], [-1, -0.62, 1.3, 0.09]].map(([x, z, long, dark]) => ({ yaw: Math.atan2(x, z), long, dark }));

function figure() { // somebody seen as a shadow: feet at the bottom, sharp there and softer towards the head
  const [c, g] = canvas(64, 128); g.lineCap = 'round'; g.strokeStyle = g.fillStyle = '#fff';
  const line = (w, ...p) => { g.lineWidth = w; g.beginPath(); p.forEach(([x, y]) => g.lineTo(x, y)); g.stroke(); };
  g.filter = 'blur(2.5px)'; line(7, [25, 122], [27, 92], [30, 66]); line(7, [40, 122], [37, 92], [34, 66]);
  g.filter = 'blur(4.5px)'; line(17, [32, 66], [32, 34]); line(6, [22, 36], [17, 62]); line(6, [42, 36], [47, 62]);
  g.filter = 'blur(6px)'; g.beginPath(); g.arc(32, 17, 8, 0, 7); g.fill(); g.filter = 'none';
  const q = g.createLinearGradient(0, 0, 0, 128); q.addColorStop(0, 'rgba(0,0,0,.65)'); q.addColorStop(0.7, 'rgba(0,0,0,0)'); g.globalCompositeOperation = 'destination-out'; g.fillStyle = q; g.fillRect(0, 0, 64, 128);
  return new T.CanvasTexture(c);
}

const _m = new T.Matrix4(), _q = new T.Quaternion(), _p = new T.Vector3(), _s = new T.Vector3(), UP = new T.Vector3(0, 1, 0);

export class LampShadows {
  constructor(scene, count) {
    const geo = new T.PlaneGeometry(1, 1).translate(0, 0.5, 0).rotateX(Math.PI / 2); // lies on the grass, feet at the origin, head along +z
    this.map = figure(); this.mesh = new T.InstancedMesh(geo, new T.MeshBasicMaterial({ map: this.map, color: '#000000', transparent: true, depthWrite: false, side: T.DoubleSide }), count * LAMPS.length);
    this.mesh.material.onBeforeCompile = (s) => { // each lamp has its own strength, carried in the instance colour
      s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.a *= vColor.r; diffuseColor.rgb = vec3(0.0);');
    };
    const c = new T.Color(); for (let i = 0; i < count; i++) LAMPS.forEach((l, k) => this.mesh.setColorAt(i * LAMPS.length + k, c.setRGB(l.dark, 0, 0)));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; scene.add(this.mesh);
  }
  // people: everyone on the pitch, as { mesh }. Read after they have been posed.
  update(people) {
    let n = 0;
    for (const { mesh } of people) {
      const g = mesh.group, hips = mesh.bones.hips.position, up = Math.min(1.2, Math.max(0.25, hips.y / mesh.dims.hips)), cs = Math.cos(g.rotation.y), sn = Math.sin(g.rotation.y), k = mesh.size;
      for (const l of LAMPS) {
        const tall = g.visible ? 1.8 * k * up : 0;
        _p.set(g.position.x + (hips.x * cs + hips.z * sn) * k, 0.014, g.position.z + (hips.z * cs - hips.x * sn) * k);
        this.mesh.setMatrixAt(n++, _m.compose(_p, _q.setFromAxisAngle(UP, l.yaw), _s.set(1.15 * k / Math.sqrt(up), 1, tall * l.long)));
      }
    }
    this.mesh.count = n; this.mesh.instanceMatrix.needsUpdate = true;
  }
  dispose() { this.map.dispose(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.mesh.dispose(); this.mesh.removeFromParent(); }
}
