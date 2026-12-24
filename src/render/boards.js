// The two boards in practice that send passes back.
import * as T from '../../vendor/three.js';

export function addBoards(scene, boards, kit) {
  const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 1024; c.height = 96;
  g.fillStyle = '#f4f5f7'; g.fillRect(0, 0, 1024, 96); g.fillStyle = kit.shirt; g.fillRect(0, 0, 1024, 14); g.fillRect(0, 82, 1024, 14);
  g.lineWidth = 7; g.strokeStyle = '#17202e'; for (const x of [256, 512, 768]) { g.beginPath(); g.arc(x, 48, 24, 0, 7); g.stroke(); g.fillStyle = '#d63e2c'; g.beginPath(); g.arc(x, 48, 10, 0, 7); g.fill(); }
  const map = Object.assign(new T.CanvasTexture(c), { colorSpace: T.SRGBColorSpace, anisotropy: 8 }), face = new T.MeshStandardMaterial({ map, roughness: 0.7 }), wood = new T.MeshStandardMaterial({ color: '#8d959f', roughness: 0.8 });
  for (const s of boards) {
    const b = new T.Mesh(new T.BoxGeometry(s.length, s.h, s.thick), [wood, wood, wood, wood, face, face]);
    b.position.set(s.x, s.h / 2, s.z + Math.sign(s.z) * s.thick / 2); b.castShadow = b.receiveShadow = true; scene.add(b);
  }
}
