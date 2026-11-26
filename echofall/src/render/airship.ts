// Das Luftschiff "Wolkenläufer", das die Spieler über die Insel trägt.
import * as THREE from 'three';
import { GeoBuilder } from './builder';

export function buildAirship(): { group: THREE.Group; props: THREE.Object3D[] } {
  const g = new THREE.Group();
  const b = new GeoBuilder();
  // Ballonhülle
  b.sphere(9, '#f2e6d0', { pos: [0, 12, 0], scale: [1, 1, 2.6], w: 28, h: 18, mat: 'cloth' });
  // Zierringe folgen der Ellipsoid-Hülle (Halbachse in z: 9 × 2.6)
  for (let i = 0; i < 6; i++) {
    const z = -16 + i * 6.4;
    const r = 9 * Math.sqrt(Math.max(0, 1 - (z / (9 * 2.6)) ** 2)) + 0.05;
    b.torus(r, 0.16, i % 2 ? '#e23b3b' : '#3a7bd5', { pos: [0, 12, z], seg: 28, mat: 'cloth' });
  }
  b.sphere(9.05, '#ffcf3a', { pos: [0, 12, 0], scale: [1, 1, 2.6], phiLen: 0.25, w: 28, h: 18, rot: [0, Math.PI / 2 - 0.12, 0], mat: 'cloth' });
  // Leitwerk
  for (const [rx, rz] of [[0, 0], [0, Math.PI / 2], [0, Math.PI], [0, -Math.PI / 2]]) {
    const fin = new THREE.BoxGeometry(0.3, 6, 5);
    fin.translate(0, 6.5, 0);
    b.add(fin, '#3a7bd5', { pos: [0, 12, -21], rot: [rx, 0, rz], mat: 'paint' });
  }
  // Gondel
  b.box(5, 2.8, 12, '#8a5a32', { pos: [0, 0, 0], r: 0.6, mat: 'wood' });
  b.box(5.2, 0.4, 12.2, '#e2b33c', { pos: [0, 1.3, 0], r: 0.1, mat: 'metal' });
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) b.box(0.1, 0.9, 1.2, '#9fe0ff', { pos: [s * 2.52, 0.3, -4 + i * 2], mat: 'glow' });
  b.box(5.4, 0.3, 1.5, '#5a3416', { pos: [0, -1.2, -6.5], r: 0.1, mat: 'wood' });
  // Seile
  for (const [x, z] of [[-2.4, -5], [2.4, -5], [-2.4, 5], [2.4, 5]]) b.cyl(0.06, 0.06, 5, '#3a2a1a', { pos: [x, 3.6, z], rot: [0, 0, x > 0 ? -0.35 : 0.35] });
  // Antriebe
  for (const s of [-1, 1]) {
    b.cyl(0.6, 0.6, 2.4, '#5d5d63', { pos: [s * 4.2, 0.8, -3], rot: [Math.PI / 2, 0, 0], mat: 'metal' });
    b.box(2, 0.25, 0.4, '#5d5d63', { pos: [s * 3.2, 0.8, -3], mat: 'metal' });
  }
  const body = b.build();
  g.add(body);
  const props: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const pb = new GeoBuilder();
    for (let i = 0; i < 3; i++) pb.box(0.25, 2.4, 0.08, '#2a2a2a', { rot: [0, 0, (i * Math.PI * 2) / 3], pos: [0, 0, 0] });
    const prop = pb.build();
    prop.position.set(s * 4.2, 0.8, -4.3);
    g.add(prop);
    props.push(prop);
  }
  g.traverse((o) => { o.castShadow = true; });
  return { group: g, props };
}
