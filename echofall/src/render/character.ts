// Stilisierte Charaktere: hierarchisches Skelett (Hüfte, Wirbelsäule, Brust, Kopf, Arme, Beine),
// Geometrie pro Knochen zusammengeführt (wenige Draw Calls), individuelle Gesichter, Frisuren, Kleidung, Accessoires.
import * as THREE from 'three';
import { GeoBuilder } from './builder';
import type { CharacterDesign, BackpackCosmetic, GliderCosmetic, ToolCosmetic } from '../data/cosmetics';

export interface Bones {
  root: THREE.Group; body: THREE.Group; hips: THREE.Group; spine: THREE.Group; chest: THREE.Group; neck: THREE.Group; head: THREE.Group;
  upperArmL: THREE.Group; foreArmL: THREE.Group; handL: THREE.Group;
  upperArmR: THREE.Group; foreArmR: THREE.Group; handR: THREE.Group;
  thighL: THREE.Group; shinL: THREE.Group; footL: THREE.Group;
  thighR: THREE.Group; shinR: THREE.Group; footR: THREE.Group;
}

export interface CharacterModel {
  bones: Bones;
  root: THREE.Group;
  weaponSocket: THREE.Group;   // Kind der Brust; Waffe wird hier eingehängt
  handItemR: THREE.Group;      // Gegenstände in der rechten Hand (Werkzeug, Heilung, Granate)
  glider: THREE.Group;
  backpack: THREE.Group;
  lodFar: THREE.Group;
  detailed: THREE.Group;
  dims: { upper: number; lower: number; shoulderX: number; shoulderY: number; headY: number };
  design: CharacterDesign;
  setLod(far: boolean): void;
}

const darken = (c: string, f: number) => '#' + new THREE.Color(c).multiplyScalar(f).getHexString();
const lighten = (c: string, f: number) => '#' + new THREE.Color(c).lerp(new THREE.Color('#ffffff'), f).getHexString();

function group(name: string, parent?: THREE.Object3D, x = 0, y = 0, z = 0): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  g.position.set(x, y, z);
  parent?.add(g);
  return g;
}

function attach(bone: THREE.Group, b: GeoBuilder) {
  if (b.isEmpty()) return;
  const g = b.build({ castShadow: true, receiveShadow: true });
  for (const c of [...g.children]) bone.add(c);
}

export function buildCharacter(d: CharacterDesign, bp?: BackpackCosmetic, gl?: GliderCosmetic, tool?: ToolCosmetic): CharacterModel {
  const bw = d.build;
  const root = group('character');
  const detailed = group('detailed', root);
  const body = group('body', detailed);
  body.scale.setScalar(d.height);
  const hips = group('hips', body, 0, 0.92, 0);
  const spine = group('spine', hips, 0, 0.06, 0);
  const chest = group('chest', spine, 0, 0.24, 0);
  const neck = group('neck', chest, 0, 0.32, 0);
  const head = group('head', neck, 0, 0.06, 0);
  const shoulderX = 0.215 * bw, shoulderY = 0.25;
  const upperArmL = group('upperArmL', chest, shoulderX, shoulderY, 0);
  const foreArmL = group('foreArmL', upperArmL, 0, -0.29, 0);
  const handL = group('handL', foreArmL, 0, -0.26, 0);
  const upperArmR = group('upperArmR', chest, -shoulderX, shoulderY, 0);
  const foreArmR = group('foreArmR', upperArmR, 0, -0.29, 0);
  const handR = group('handR', foreArmR, 0, -0.26, 0);
  const thighL = group('thighL', hips, 0.11 * Math.min(1.1, bw), 0, 0);
  const shinL = group('shinL', thighL, 0, -0.44, 0);
  const footL = group('footL', shinL, 0, -0.43, 0);
  const thighR = group('thighR', hips, -0.11 * Math.min(1.1, bw), 0, 0);
  const shinR = group('shinR', thighR, 0, -0.44, 0);
  const footR = group('footR', shinR, 0, -0.43, 0);
  const bones: Bones = { root, body, hips, spine, chest, neck, head, upperArmL, foreArmL, handL, upperArmR, foreArmR, handR, thighL, shinL, footL, thighR, shinR, footR };

  const top = d.top, pants = d.pants;
  const skin = d.skin;
  const longSleeve = top.style !== 'vest' && top.style !== 'shirt';
  const sleeveColor = top.style === 'vest' ? top.accent : top.main;
  const glow = d.glow;

  // ---------------- Becken / Hose
  {
    const b = new GeoBuilder();
    b.box(0.34 * bw, 0.2, 0.23, pants.main, { pos: [0, -0.02, 0], r: 0.07, mat: 'cloth' });
    if (d.belt || top.style === 'robe') b.box(0.35 * bw, 0.06, 0.24, d.belt ?? top.accent, { pos: [0, 0.07, 0], r: 0.025 });
    if (d.belt) b.box(0.06, 0.05, 0.02, '#e2b33c', { pos: [0, 0.07, 0.125], r: 0.01, mat: 'metal' });
    if (top.style === 'coat' || top.style === 'robe') {
      // Mantelschöße
      b.box(0.38 * bw, 0.42, 0.06, top.main, { pos: [0, -0.24, -0.11], r: 0.02, mat: 'cloth' });
      b.box(0.08, 0.42, 0.2, top.main, { pos: [0.18 * bw, -0.24, 0.0], r: 0.02, mat: 'cloth' });
      b.box(0.08, 0.42, 0.2, top.main, { pos: [-0.18 * bw, -0.24, 0.0], r: 0.02, mat: 'cloth' });
      if (top.style === 'robe') b.box(0.38 * bw, 0.42, 0.04, top.main, { pos: [0, -0.24, 0.1], r: 0.015, mat: 'cloth' });
    }
    attach(hips, b);
  }
  // ---------------- Bauch
  {
    const b = new GeoBuilder();
    const c = top.style === 'vest' ? top.accent : top.main;
    b.box(0.31 * bw, 0.26, 0.21, c, { pos: [0, 0.12, 0], r: 0.08, mat: 'cloth' });
    if (top.style === 'hoodie') b.box(0.2 * bw, 0.1, 0.03, darken(top.main, 0.8), { pos: [0, 0.07, 0.1], r: 0.02, mat: 'cloth' });
    if (top.style === 'jacket' || top.style === 'coat') b.box(0.015, 0.26, 0.02, top.trim ?? top.accent, { pos: [0, 0.12, 0.105], mat: 'metal' });
    if (top.style === 'suit' && glow) b.box(0.012, 0.24, 0.012, glow, { pos: [0.06, 0.12, 0.105], mat: 'glow' });
    attach(spine, b);
  }
  // ---------------- Brust / Oberkörper
  {
    const b = new GeoBuilder();
    const c = top.main;
    b.box(0.42 * bw, 0.34, 0.25, top.style === 'vest' ? top.accent : c, { pos: [0, 0.15, 0], r: 0.1, mat: 'cloth' });
    // Schultern
    for (const s of [-1, 1]) b.sphere(0.085, longSleeve ? sleeveColor : top.style === 'vest' ? top.accent : c, { pos: [s * shoulderX, shoulderY - 0.01, 0], mat: 'cloth' });
    switch (top.style) {
      case 'jacket':
        b.torus(0.1, 0.035, top.accent, { pos: [0, 0.31, 0], rot: [Math.PI / 2, 0, 0], mat: 'cloth', seg: 16 });       // Fellkragen
        b.box(0.015, 0.3, 0.02, top.trim ?? '#ccc', { pos: [0, 0.14, 0.13], mat: 'metal' });
        b.box(0.1, 0.07, 0.02, darken(c, 0.85), { pos: [0.1 * bw, 0.18, 0.125], r: 0.015, mat: 'cloth' });
        b.box(0.1, 0.07, 0.02, darken(c, 0.85), { pos: [-0.1 * bw, 0.18, 0.125], r: 0.015, mat: 'cloth' });
        break;
      case 'hoodie':
        b.sphere(0.15, c, { pos: [0, 0.31, -0.1], scale: [1.2, 0.7, 0.9], mat: 'cloth' });
        b.cyl(0.006, 0.006, 0.14, top.accent, { pos: [0.04, 0.2, 0.13] });
        b.cyl(0.006, 0.006, 0.14, top.accent, { pos: [-0.04, 0.2, 0.13] });
        b.box(0.43 * bw, 0.04, 0.255, top.trim ?? top.accent, { pos: [0, 0.03, 0], r: 0.015, mat: 'cloth' });
        break;
      case 'shirt':
        // Karomuster-Andeutung
        for (let i = -2; i <= 2; i++) b.box(0.012, 0.32, 0.252, darken(c, 0.7), { pos: [i * 0.08 * bw, 0.15, 0], mat: 'cloth' });
        for (let i = 0; i < 3; i++) b.box(0.42 * bw + 0.004, 0.012, 0.252, darken(c, 0.7), { pos: [0, 0.05 + i * 0.1, 0], mat: 'cloth' });
        b.box(0.14, 0.06, 0.06, top.accent, { pos: [0, 0.3, 0.09], r: 0.02, mat: 'cloth' });
        break;
      case 'armor':
        b.box(0.46 * bw, 0.3, 0.29, c, { pos: [0, 0.16, 0], r: 0.09, mat: 'metal' });
        b.box(0.3 * bw, 0.12, 0.02, top.accent, { pos: [0, 0.2, 0.145], r: 0.02, mat: 'metal' });
        for (const s of [-1, 1]) b.sphere(0.12, c, { pos: [s * (shoulderX + 0.02), shoulderY + 0.02, 0], scale: [1, 0.75, 1], thetaLen: Math.PI * 0.6, mat: 'metal' });
        if (top.emblem) b.sphere(0.035, top.emblem, { pos: [0, 0.2, 0.16], mat: 'glow' });
        if (top.trim) b.box(0.47 * bw, 0.025, 0.295, top.trim, { pos: [0, 0.02, 0], r: 0.01, mat: 'metal' });
        break;
      case 'coat':
        b.box(0.14, 0.3, 0.02, top.accent, { pos: [0.05, 0.14, 0.13], rot: [0, 0, 0.2], mat: 'cloth' });
        b.box(0.14, 0.3, 0.02, top.accent, { pos: [-0.05, 0.14, 0.13], rot: [0, 0, -0.2], mat: 'cloth' });
        b.torus(0.11, 0.03, c, { pos: [0, 0.31, 0], rot: [Math.PI / 2, 0, 0], mat: 'cloth', seg: 16 });
        for (let i = 0; i < 3; i++) b.sphere(0.012, top.trim ?? '#e2b33c', { pos: [0.07, 0.06 + i * 0.08, 0.13], mat: 'metal' });
        break;
      case 'vest':
        b.box(0.44 * bw, 0.3, 0.26, c, { pos: [0, 0.14, -0.005], r: 0.09, mat: 'cloth' });
        b.box(0.08 * bw, 0.3, 0.02, top.accent, { pos: [0, 0.14, 0.125], mat: 'cloth' });
        for (const s of [-1, 1]) b.box(0.08, 0.06, 0.02, darken(c, 0.8), { pos: [s * 0.12 * bw, 0.1, 0.13], r: 0.01, mat: 'cloth' });
        break;
      case 'robe':
        b.box(0.12, 0.34, 0.02, top.accent, { pos: [0.04, 0.15, 0.13], rot: [0, 0, 0.35], mat: 'cloth' });
        b.box(0.43 * bw, 0.06, 0.26, top.trim ?? top.accent, { pos: [0, 0.0, 0], r: 0.02, mat: 'cloth' });
        break;
      case 'suit':
        b.box(0.43 * bw, 0.02, 0.255, top.accent, { pos: [0, 0.24, 0], mat: glow ? 'glow' : 'cloth' });
        if (glow) { b.box(0.012, 0.3, 0.012, glow, { pos: [0.08, 0.15, 0.128], mat: 'glow' }); b.box(0.012, 0.3, 0.012, glow, { pos: [-0.08, 0.15, 0.128], mat: 'glow' }); }
        break;
    }
    if (top.emblem && top.style !== 'armor') b.cyl(0.035, 0.035, 0.01, top.emblem, { pos: [0.1 * bw, 0.22, 0.128], rot: [Math.PI / 2, 0, 0], mat: 'paint', seg: 6 });
    if (d.scarf) {
      b.torus(0.1, 0.045, d.scarf, { pos: [0, 0.32, 0.01], rot: [Math.PI / 2, 0, 0], mat: 'cloth', seg: 14 });
      b.box(0.07, 0.24, 0.03, d.scarf, { pos: [0.06, 0.18, 0.14], rot: [0.1, 0, 0.15], r: 0.015, mat: 'cloth' });
    }
    attach(chest, b);
  }
  // ---------------- Hals
  { const b = new GeoBuilder(); b.cyl(0.062, 0.07, 0.12, skin, { pos: [0, 0.03, 0], mat: 'skin' }); attach(neck, b); }
  // ---------------- Kopf
  buildHead(head, d);
  // ---------------- Arme
  for (const [ua, fa, hd, s] of [[upperArmL, foreArmL, handL, 1], [upperArmR, foreArmR, handR, -1]] as const) {
    const a = new GeoBuilder();
    a.capsule(0.068, 0.18, longSleeve || top.style === 'shirt' ? sleeveColor : skin, { pos: [0, -0.14, 0], mat: longSleeve ? 'cloth' : 'skin' });
    if (top.style === 'armor') a.box(0.15, 0.12, 0.15, top.main, { pos: [0, -0.08, 0], r: 0.05, mat: 'metal' });
    if (!longSleeve && top.style === 'shirt') a.torus(0.068, 0.02, darken(sleeveColor, 0.85), { pos: [0, -0.22, 0], rot: [Math.PI / 2, 0, 0], mat: 'cloth', seg: 12 });
    attach(ua, a);
    const f = new GeoBuilder();
    const foreColor = longSleeve ? sleeveColor : skin;
    f.capsule(0.058, 0.17, foreColor, { pos: [0, -0.12, 0], mat: longSleeve ? 'cloth' : 'skin' });
    if (longSleeve) f.torus(0.06, 0.018, top.trim ?? darken(sleeveColor, 0.8), { pos: [0, -0.22, 0], rot: [Math.PI / 2, 0, 0], mat: 'cloth', seg: 12 });
    if (top.style === 'armor') f.box(0.13, 0.12, 0.13, top.accent, { pos: [0, -0.12, 0], r: 0.04, mat: 'metal' });
    if (glow && top.style === 'suit') f.torus(0.061, 0.008, glow, { pos: [0, -0.18, 0], rot: [Math.PI / 2, 0, 0], mat: 'glow', seg: 12 });
    attach(fa, f);
    const h = new GeoBuilder();
    const hc = d.gloves ?? skin;
    h.sphere(0.062, hc, { pos: [0, -0.05, 0.005], scale: [0.85, 1.15, 0.75], mat: d.gloves ? 'cloth' : 'skin' });
    h.capsule(0.022, 0.04, hc, { pos: [s * 0.045, -0.035, 0.03], rot: [0.4, 0, s * 0.6], mat: d.gloves ? 'cloth' : 'skin' });
    attach(hd, h);
  }
  // ---------------- Beine
  for (const [th, sh, ft] of [[thighL, shinL, footL], [thighR, shinR, footR]] as const) {
    const t = new GeoBuilder();
    t.capsule(0.088, 0.26, pants.main, { pos: [0, -0.21, 0], mat: 'cloth' });
    if (pants.style === 'cargo') t.box(0.06, 0.1, 0.11, pants.accent ?? darken(pants.main, 0.85), { pos: [0.075, -0.26, 0.0], r: 0.02, mat: 'cloth' });
    attach(th, t);
    const s2 = new GeoBuilder();
    const shinColor = pants.style === 'shorts' ? skin : pants.main;
    s2.capsule(0.074, 0.26, shinColor, { pos: [0, -0.2, 0], mat: pants.style === 'shorts' ? 'skin' : 'cloth' });
    if (pants.style === 'shorts') s2.torus(0.08, 0.025, pants.main, { pos: [0, -0.02, 0], rot: [Math.PI / 2, 0, 0], mat: 'cloth', seg: 12 });
    if (pants.accent && pants.style === 'pants') s2.torus(0.076, 0.012, pants.accent, { pos: [0, -0.36, 0], rot: [Math.PI / 2, 0, 0], mat: 'cloth', seg: 12 });
    s2.cyl(0.08, 0.085, 0.1, d.shoes, { pos: [0, -0.4, 0], mat: 'paint' });
    attach(sh, s2);
    const f = new GeoBuilder();
    f.box(0.13, 0.1, 0.27, d.shoes, { pos: [0, -0.02, 0.05], r: 0.045 });
    f.box(0.135, 0.035, 0.28, lighten(d.shoes, 0.6), { pos: [0, -0.06, 0.05], r: 0.015 });
    attach(ft, f);
  }

  // ---------------- Waffen-Halterung, Handobjekte
  const weaponSocket = group('weaponSocket', chest, -0.12, 0.14, 0.28);
  const handItemR = group('handItemR', handR, 0, -0.07, 0.02);
  // ---------------- Rucksack
  const backpack = group('backpack', chest, 0, 0.14, -0.14);
  if (bp && bp.style !== 'none') buildBackpack(backpack, bp);
  // ---------------- Gleiter (nur sichtbar beim Gleiten)
  const glider = group('glider', root, 0, 2.6, 0);
  if (gl) buildGlider(glider, gl);
  glider.visible = false;
  // Werkzeug am Rücken (wird beim Ausrüsten in die Hand gesetzt)
  if (tool) handItemR.userData.tool = tool;

  // ---------------- Fern-LOD: ein zusammengeführtes Mesh in Ruhepose
  const lodFar = group('lodFar', root);
  {
    const b = new GeoBuilder();
    const H = d.height;
    b.box(0.34 * bw * H, 0.62 * H, 0.26 * H, top.main, { pos: [0, 1.22 * H, 0], r: 0.08 });
    b.box(0.3 * bw * H, 0.84 * H, 0.22 * H, pants.main, { pos: [0, 0.48 * H, 0], r: 0.06 });
    b.sphere(0.22 * H, skin, { pos: [0, 1.72 * H, 0] });
    b.sphere(0.23 * H, d.hat ? d.hat.color : d.hair.color, { pos: [0, 1.78 * H, -0.02], thetaLen: Math.PI * 0.5 });
    b.capsule(0.07 * H, 0.45 * H, longSleeve ? sleeveColor : skin, { pos: [0.27 * bw * H, 1.15 * H, 0] });
    b.capsule(0.07 * H, 0.45 * H, longSleeve ? sleeveColor : skin, { pos: [-0.27 * bw * H, 1.15 * H, 0] });
    attach(lodFar, b);
  }
  lodFar.visible = false;

  const model: CharacterModel = {
    bones, root, weaponSocket, handItemR, glider, backpack, lodFar, detailed, design: d,
    dims: { upper: 0.29 * d.height, lower: 0.26 * d.height, shoulderX, shoulderY, headY: 1.72 * d.height },
    setLod(far) { detailed.visible = !far; lodFar.visible = far; },
  };
  return model;
}

function buildHead(head: THREE.Group, d: CharacterDesign) {
  const b = new GeoBuilder();
  const skin = d.skin;
  const cy = 0.17;
  const shapeScale: [number, number, number] = d.headShape === 'oval' ? [0.95, 1.08, 0.98] : d.headShape === 'square' ? [1.05, 1.0, 1.0] : [1, 1, 1];
  if (d.headShape === 'square') b.box(0.4 * 1.02, 0.4, 0.38, skin, { pos: [0, cy, 0], r: 0.14, mat: 'skin' });
  else b.sphere(0.2, skin, { pos: [0, cy, 0], scale: shapeScale, w: 24, h: 18, mat: 'skin' });
  // Kinn / Kiefer für etwas Struktur
  b.sphere(0.13, skin, { pos: [0, cy - 0.09, 0.05], scale: [1.05, 0.7, 0.9], mat: 'skin' });
  // Ohren
  for (const s of [-1, 1]) b.sphere(0.042, skin, { pos: [s * 0.198, cy - 0.01, -0.01], scale: [0.5, 1, 0.8], mat: 'skin' });
  // Nase
  b.sphere(0.027, darken(skin, 0.96), { pos: [0, cy - 0.03, 0.198], scale: [0.9, 1, 0.9], mat: 'skin' });
  // Augen
  const masked = d.mask?.style === 'echo' || d.mask?.style === 'visor';
  if (!masked) {
    for (const s of [-1, 1]) {
      const ex = s * 0.074;
      b.sphere(0.046, '#ffffff', { pos: [ex, cy + 0.025, 0.168], scale: [1, 1.2, 0.55] });
      b.sphere(0.03, d.eyes, { pos: [ex, cy + 0.02, 0.19], scale: [1, 1.15, 0.5] });
      b.sphere(0.016, '#121218', { pos: [ex, cy + 0.02, 0.198], scale: [1, 1.1, 0.5] });
      b.sphere(0.008, '#ffffff', { pos: [ex + 0.01, cy + 0.035, 0.205], mat: 'glow' });
      // Augenbrauen
      const tilt = d.mouth === 'determined' ? -s * 0.25 : s * 0.12;
      b.box(0.075, 0.018, 0.025, d.brows, { pos: [ex, cy + 0.09, 0.178], rot: [0.15, 0, tilt], r: 0.008 });
    }
  }
  // Mund
  switch (d.mouth) {
    case 'smile': b.torus(0.042, 0.009, '#7a2f2f', { pos: [0, cy - 0.075, 0.178], rot: [0.25, 0, Math.PI], arc: Math.PI, seg: 12 }); break;
    case 'grin':
      b.torus(0.05, 0.011, '#7a2f2f', { pos: [0, cy - 0.07, 0.172], rot: [0.25, 0, Math.PI], arc: Math.PI, seg: 12 });
      b.box(0.07, 0.022, 0.01, '#ffffff', { pos: [0, cy - 0.083, 0.185], r: 0.006 });
      break;
    case 'smirk': b.torus(0.035, 0.009, '#7a2f2f', { pos: [0.015, cy - 0.08, 0.178], rot: [0.25, 0, Math.PI + 0.35], arc: Math.PI * 0.75, seg: 10 }); break;
    case 'determined': b.box(0.07, 0.014, 0.012, '#7a2f2f', { pos: [0, cy - 0.085, 0.183], rot: [0, 0, -0.06], r: 0.005 }); break;
    default: b.box(0.055, 0.012, 0.012, '#7a2f2f', { pos: [0, cy - 0.085, 0.183], r: 0.005 });
  }
  if (d.blush) for (const s of [-1, 1]) b.sphere(0.03, '#ff9a9a', { pos: [s * 0.115, cy - 0.035, 0.155], scale: [1.2, 0.6, 0.4] });
  if (d.freckles) for (const s of [-1, 1]) for (let i = 0; i < 4; i++) b.sphere(0.005, darken(skin, 0.7), { pos: [s * (0.09 + (i % 2) * 0.025), cy - 0.02 - Math.floor(i / 2) * 0.018, 0.178], w: 6, h: 4 });
  // Bart
  if (d.beard) {
    const bc = d.beard.color;
    switch (d.beard.style) {
      case 'full':
        b.sphere(0.205, bc, { pos: [0, cy - 0.02, 0.012], rot: [Math.PI, 0, 0], thetaLen: Math.PI * 0.42, scale: [1.02, 1.0, 1.03], mat: 'cloth' });
        b.sphere(0.07, bc, { pos: [0, cy - 0.15, 0.1], scale: [1.2, 1, 1], mat: 'cloth' });
        b.box(0.09, 0.02, 0.02, '#7a2f2f', { pos: [0, cy - 0.08, 0.2], r: 0.008 });
        break;
      case 'mustache':
        for (const s of [-1, 1]) b.capsule(0.017, 0.05, bc, { pos: [s * 0.035, cy - 0.055, 0.198], rot: [0, 0, s * 1.2], mat: 'cloth' });
        break;
      case 'goatee': b.sphere(0.04, bc, { pos: [0, cy - 0.15, 0.13], scale: [1, 1.3, 0.8], mat: 'cloth' }); break;
      case 'stubble': b.sphere(0.202, darken(skin, 0.78), { pos: [0, cy - 0.02, 0.005], rot: [Math.PI, 0, 0], thetaLen: Math.PI * 0.38, mat: 'skin' }); break;
    }
  }
  // Haare
  const hc = d.hair.color, hl = d.hair.highlight ?? lighten(hc, 0.2);
  const hatCovers = d.hat && ['beanie', 'helmet', 'hood', 'turban', 'earhood', 'tophat'].includes(d.hat.style);
  if (d.hair.style !== 'bald') {
    if (!hatCovers || d.hair.style === 'long' || d.hair.style === 'ponytail') {
      b.sphere(0.215, hc, { pos: [0, cy + 0.01, -0.012], rot: [-0.35, 0, 0], thetaLen: Math.PI * 0.52, w: 22, h: 12, mat: 'cloth' });
    }
    switch (d.hair.style) {
      case 'short':
        if (!hatCovers) b.sphere(0.09, hc, { pos: [0.05, cy + 0.15, 0.13], scale: [1.4, 0.5, 0.6], mat: 'cloth' });
        break;
      case 'spiky':
        for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI - Math.PI / 2; b.cone(0.05, 0.16, i % 2 ? hl : hc, { pos: [Math.sin(a) * 0.12, cy + 0.17, Math.cos(a) * 0.05 - 0.04], rot: [-0.5, 0, -Math.sin(a) * 0.6], mat: 'cloth' }); }
        break;
      case 'bob':
        b.sphere(0.23, hc, { pos: [0, cy - 0.01, -0.025], thetaLen: Math.PI * 0.72, rot: [-0.55, 0, 0], scale: [1.05, 1, 1.05], mat: 'cloth' });
        b.box(0.32, 0.07, 0.1, hl, { pos: [0, cy + 0.14, 0.15], rot: [0.5, 0, 0.12], r: 0.035, mat: 'cloth' });
        break;
      case 'ponytail':
        b.sphere(0.06, hc, { pos: [0, cy + 0.12, -0.2], mat: 'cloth' });
        b.capsule(0.055, 0.25, hl, { pos: [0, cy - 0.05, -0.25], rot: [0.25, 0, 0], mat: 'cloth' });
        break;
      case 'mohawk':
        for (let i = 0; i < 6; i++) b.cone(0.045, 0.16, hl, { pos: [0, cy + 0.19 - Math.abs(i - 2.5) * 0.02, 0.13 - i * 0.06], rot: [-0.3 - i * 0.15, 0, 0], mat: 'cloth' });
        break;
      case 'long':
        b.box(0.38, 0.42, 0.12, hc, { pos: [0, cy - 0.12, -0.14], r: 0.06, mat: 'cloth' });
        for (const s of [-1, 1]) b.box(0.08, 0.36, 0.13, hc, { pos: [s * 0.18, cy - 0.08, 0.0], r: 0.04, mat: 'cloth' });
        if (d.hair.highlight) b.box(0.06, 0.38, 0.122, hl, { pos: [0.1, cy - 0.1, -0.135], r: 0.03, mat: 'cloth' });
        break;
      case 'buns':
        for (const s of [-1, 1]) { b.sphere(0.08, hc, { pos: [s * 0.13, cy + 0.19, -0.04], mat: 'cloth' }); b.torus(0.05, 0.015, hl, { pos: [s * 0.13, cy + 0.14, -0.04], rot: [Math.PI / 2, 0, 0], mat: 'cloth', seg: 10 }); }
        b.box(0.26, 0.06, 0.08, hl, { pos: [0, cy + 0.14, 0.16], rot: [0.55, 0, -0.1], r: 0.03, mat: 'cloth' });
        break;
      case 'wild':
        for (let i = 0; i < 11; i++) { const a = (i / 11) * Math.PI * 2; b.sphere(0.075, i % 3 ? hc : hl, { pos: [Math.cos(a) * 0.17, cy + 0.08 + Math.sin(i * 1.7) * 0.05, Math.sin(a) * 0.14 - 0.03], mat: 'cloth' }); }
        break;
      case 'swept':
        b.capsule(0.06, 0.22, hl, { pos: [0.02, cy + 0.17, 0.1], rot: [0, 0, 1.2], mat: 'cloth' });
        b.sphere(0.08, hc, { pos: [-0.12, cy + 0.15, 0.07], mat: 'cloth' });
        break;
    }
  }
  // Kopfbedeckung
  if (d.hat && d.hat.style !== 'none') {
    const h = d.hat, c = h.color, a = h.accent ?? lighten(c, 0.3);
    switch (h.style) {
      case 'beanie':
        b.sphere(0.225, c, { pos: [0, cy + 0.02, -0.01], thetaLen: Math.PI * 0.5, rot: [-0.2, 0, 0], mat: 'cloth' });
        b.torus(0.205, 0.035, a, { pos: [0, cy + 0.04, -0.005], rot: [Math.PI / 2 - 0.2, 0, 0], mat: 'cloth', seg: 20 });
        b.sphere(0.06, a, { pos: [0, cy + 0.26, -0.06], mat: 'cloth' });
        break;
      case 'cap':
        b.sphere(0.222, c, { pos: [0, cy + 0.02, -0.01], thetaLen: Math.PI * 0.45, rot: [-0.1, 0, 0], mat: 'cloth' });
        b.box(0.24, 0.02, 0.16, c, { pos: [0, cy + 0.07, 0.2], rot: [0.12, 0, 0], r: 0.008 });
        b.box(0.08, 0.05, 0.01, a, { pos: [0, cy + 0.16, 0.2], rot: [-0.4, 0, 0], r: 0.004 });
        break;
      case 'helmet':
        b.sphere(0.24, c, { pos: [0, cy + 0.02, -0.01], thetaLen: Math.PI * 0.62, mat: 'metal' });
        b.box(0.04, 0.1, 0.2, a, { pos: [0, cy + 0.25, 0.0], r: 0.015, mat: 'metal' });
        for (const s of [-1, 1]) b.box(0.05, 0.16, 0.14, c, { pos: [s * 0.21, cy - 0.04, 0.0], r: 0.03, mat: 'metal' });
        break;
      case 'turban':
        for (let i = 0; i < 3; i++) b.torus(0.18 - i * 0.03, 0.06, i % 2 ? a : c, { pos: [0, cy + 0.1 + i * 0.06, -0.01], rot: [Math.PI / 2 - 0.15, 0, i * 0.3], mat: 'cloth', seg: 16 });
        b.sphere(0.03, '#e2b33c', { pos: [0, cy + 0.16, 0.2], mat: 'metal' });
        break;
      case 'hood':
        b.sphere(0.26, c, { pos: [0, cy + 0.01, -0.04], thetaLen: Math.PI * 0.75, rot: [-0.6, 0, 0], mat: 'cloth', w: 22, h: 14 });
        b.torus(0.2, 0.02, a, { pos: [0, cy + 0.02, 0.11], rot: [0.2, 0, 0], arc: Math.PI * 1.3, mat: 'glow', seg: 20 });
        break;
      case 'earhood':
        b.sphere(0.245, c, { pos: [0, cy + 0.01, -0.03], thetaLen: Math.PI * 0.62, rot: [-0.45, 0, 0], mat: 'cloth', w: 22, h: 14 });
        for (const s of [-1, 1]) { b.cone(0.07, 0.17, c, { pos: [s * 0.13, cy + 0.26, -0.02], rot: [0, 0, -s * 0.35], seg: 4, mat: 'cloth' }); b.cone(0.04, 0.11, a, { pos: [s * 0.13, cy + 0.25, 0.005], rot: [0, 0, -s * 0.35], seg: 4, mat: 'cloth' }); }
        b.box(0.2, 0.05, 0.08, a, { pos: [0, cy + 0.13, 0.18], rot: [0.4, 0, 0], r: 0.02, mat: 'cloth' });
        break;
      case 'aviator':
        b.sphere(0.225, c, { pos: [0, cy + 0.01, -0.02], thetaLen: Math.PI * 0.56, rot: [-0.3, 0, 0], mat: 'cloth' });
        for (const s of [-1, 1]) b.box(0.06, 0.15, 0.1, c, { pos: [s * 0.2, cy - 0.06, 0.0], r: 0.03, mat: 'cloth' });
        // Fliegerbrille auf der Stirn
        b.torus(0.21, 0.012, '#3a2a1c', { pos: [0, cy + 0.13, 0.0], rot: [Math.PI / 2 - 0.35, 0, 0], seg: 20 });
        for (const s of [-1, 1]) { b.cyl(0.048, 0.048, 0.03, '#c9a56b', { pos: [s * 0.065, cy + 0.17, 0.165], rot: [Math.PI / 2 - 0.6, 0, 0], mat: 'metal', seg: 14 }); b.cyl(0.04, 0.04, 0.032, a, { pos: [s * 0.065, cy + 0.17, 0.168], rot: [Math.PI / 2 - 0.6, 0, 0], mat: 'glass', seg: 14 }); }
        break;
      case 'headphones':
        b.torus(0.225, 0.018, c, { pos: [0, cy + 0.02, 0.0], rot: [0, 0, 0], arc: Math.PI, seg: 20 });
        for (const s of [-1, 1]) { b.cyl(0.075, 0.075, 0.06, c, { pos: [s * 0.215, cy - 0.01, 0], rot: [0, 0, Math.PI / 2], seg: 16 }); b.cyl(0.05, 0.05, 0.062, a, { pos: [s * 0.22, cy - 0.01, 0], rot: [0, 0, Math.PI / 2], mat: 'glow', seg: 16 }); }
        break;
      case 'tophat':
        b.cyl(0.15, 0.15, 0.24, c, { pos: [0, cy + 0.3, 0] });
        b.cyl(0.25, 0.25, 0.02, c, { pos: [0, cy + 0.19, 0] });
        b.cyl(0.152, 0.152, 0.04, a, { pos: [0, cy + 0.22, 0] });
        break;
    }
  }
  // Masken
  if (d.mask) {
    const m = d.mask;
    switch (m.style) {
      case 'scarf': b.sphere(0.21, m.color, { pos: [0, cy - 0.02, 0.01], rot: [Math.PI, 0, 0], thetaLen: Math.PI * 0.4, scale: [1.05, 1, 1.08], mat: 'cloth' }); break;
      case 'echo':
        b.sphere(0.2, m.color, { pos: [0, cy + 0.0, 0.03], scale: [0.95, 1.05, 1.0], phiLen: Math.PI, rot: [0, -Math.PI / 2, 0] });
        for (const s of [-1, 1]) b.box(0.07, 0.02, 0.02, m.glow ?? '#fff', { pos: [s * 0.07, cy + 0.03, 0.225], rot: [0, 0, s * 0.2], r: 0.008, mat: 'glow' });
        b.box(0.012, 0.09, 0.01, m.glow ?? '#fff', { pos: [0, cy - 0.06, 0.226], mat: 'glow' });
        break;
      case 'visor':
        b.torus(0.205, 0.04, m.color, { pos: [0, cy + 0.03, 0.0], rot: [Math.PI / 2, 0, 0], arc: Math.PI, mat: 'glow', seg: 20 });
        break;
      case 'glasses':
        for (const s of [-1, 1]) b.torus(0.04, 0.008, m.color, { pos: [s * 0.074, cy + 0.025, 0.205], seg: 14 });
        b.box(0.05, 0.008, 0.008, m.color, { pos: [0, cy + 0.03, 0.205] });
        break;
      case 'goggles':
        for (const s of [-1, 1]) b.cyl(0.05, 0.05, 0.04, m.color, { pos: [s * 0.07, cy + 0.03, 0.2], rot: [Math.PI / 2, 0, 0], mat: 'glass', seg: 14 });
        break;
    }
  }
  attach(head, b);
}

function buildBackpack(g: THREE.Group, bp: BackpackCosmetic) {
  const b = new GeoBuilder();
  const [c1, c2] = bp.colors;
  switch (bp.style) {
    case 'pack':
      b.box(0.34, 0.42, 0.18, c1, { pos: [0, 0, -0.06], r: 0.07, mat: 'cloth' });
      b.box(0.3, 0.14, 0.2, c2, { pos: [0, 0.16, -0.065], r: 0.05, mat: 'cloth' });
      b.box(0.22, 0.14, 0.06, darken(c1, 0.85), { pos: [0, -0.08, -0.16], r: 0.03, mat: 'cloth' });
      b.cyl(0.06, 0.06, 0.34, c2, { pos: [0, -0.25, -0.06], rot: [0, 0, Math.PI / 2], mat: 'cloth' });
      break;
    case 'satchel':
      b.box(0.3, 0.24, 0.1, c1, { pos: [0.12, -0.32, -0.02], r: 0.04, mat: 'cloth' });
      b.box(0.3, 0.1, 0.11, c2, { pos: [0.12, -0.24, -0.02], r: 0.03, mat: 'cloth' });
      b.box(0.04, 0.6, 0.02, c1, { pos: [-0.02, 0.0, 0.0], rot: [0, 0, 0.6], mat: 'cloth' });
      break;
    case 'wings':
      for (const s of [-1, 1]) for (let i = 0; i < 4; i++) b.capsule(0.05, 0.45 - i * 0.07, i % 2 ? c2 : c1, { pos: [s * (0.15 + i * 0.07), 0.1 - i * 0.07, -0.12], rot: [0, 0, s * (0.9 + i * 0.25)], mat: i === 0 && bp.glow ? 'glow' : 'cloth' });
      break;
    case 'tank':
      for (const s of [-1, 1]) { b.cyl(0.08, 0.08, 0.44, c1, { pos: [s * 0.09, 0, -0.08], mat: 'metal' }); b.sphere(0.08, c1, { pos: [s * 0.09, 0.22, -0.08], mat: 'metal' }); b.cyl(0.03, 0.03, 0.06, c2, { pos: [s * 0.09, 0.3, -0.08], mat: 'metal' }); }
      b.box(0.3, 0.06, 0.06, c2, { pos: [0, -0.1, -0.08], r: 0.02 });
      break;
    case 'crystal':
      b.box(0.28, 0.32, 0.08, c1, { pos: [0, 0, -0.04], r: 0.04, mat: 'metal' });
      b.add(new THREE.OctahedronGeometry(0.13, 0), c2, { pos: [0, 0.05, -0.16], scale: [1, 1.7, 1], mat: 'glow' });
      b.torus(0.17, 0.015, c2, { pos: [0, 0.05, -0.16], rot: [0, 0, 0], mat: 'glow', seg: 20 });
      break;
    case 'quiver':
      b.cyl(0.08, 0.07, 0.5, c1, { pos: [0.08, 0.02, -0.1], rot: [0, 0, -0.35], mat: 'cloth' });
      for (let i = 0; i < 4; i++) b.cone(0.03, 0.08, c2, { pos: [0.16 + i * 0.015, 0.28 + i * 0.01, -0.1 + (i % 2) * 0.03], rot: [0, 0, -0.35], seg: 4 });
      break;
  }
  attach(g, b);
}

export function buildGlider(g: THREE.Group, gl: GliderCosmetic) {
  const b = new GeoBuilder();
  const [c1, c2, c3] = gl.colors;
  const glowMat = gl.glow ? 'glow' : 'cloth';
  switch (gl.style) {
    case 'wing': {
      b.box(3.6, 0.06, 1.1, c1, { pos: [0, 0.2, 0.1], r: 0.03, mat: 'cloth' });
      b.box(1.6, 0.065, 1.12, c2, { pos: [0, 0.2, 0.1], r: 0.03, mat: 'cloth' });
      for (const s of [-1, 1]) b.box(0.6, 0.06, 0.7, c1, { pos: [s * 2.0, 0.35, 0.0], rot: [0, 0, s * 0.35], r: 0.03, mat: 'cloth' });
      b.cyl(0.025, 0.025, 2.4, c3, { pos: [0, -0.9, 0.0], seg: 6 });
      b.cyl(0.02, 0.02, 1.4, c3, { pos: [0, -2.0, 0.15], rot: [0, 0, Math.PI / 2], seg: 6 });
      break;
    }
    case 'kite': {
      const s = new THREE.Shape(); s.moveTo(0, 1.4); s.lineTo(1.7, 0.1); s.lineTo(0, -1.0); s.lineTo(-1.7, 0.1); s.closePath();
      const geo = new THREE.ShapeGeometry(s); geo.rotateX(-Math.PI / 2);
      b.add(geo, c1, { pos: [0, 0.2, 0], mat: 'cloth' });
      b.add(geo.clone(), c2, { pos: [0, 0.19, 0], scale: 0.5, mat: 'cloth' });
      b.cyl(0.02, 0.02, 2.4, c3, { pos: [0, 0.2, 0.2], rot: [Math.PI / 2, 0, 0], seg: 5 });
      b.cyl(0.02, 0.02, 3.4, c3, { pos: [0, 0.2, 0.1], rot: [0, 0, Math.PI / 2], seg: 5 });
      b.cyl(0.02, 0.02, 2.4, c3, { pos: [0, -0.9, 0.0], seg: 6 });
      b.cyl(0.02, 0.02, 1.4, c3, { pos: [0, -2.0, 0.15], rot: [0, 0, Math.PI / 2], seg: 6 });
      break;
    }
    case 'umbrella':
      b.add(new THREE.ConeGeometry(1.7, 0.7, 10, 1, true), c1, { pos: [0, 0.35, 0], mat: 'cloth' });
      for (let i = 0; i < 10; i += 2) b.add(new THREE.ConeGeometry(1.705, 0.7, 10, 1, true, (i / 10) * Math.PI * 2, (Math.PI * 2) / 10), c2, { pos: [0, 0.35, 0], mat: 'cloth' });
      b.cyl(0.03, 0.03, 3.2, c3, { pos: [0, -0.9, 0], seg: 6 });
      b.torus(0.12, 0.03, c3, { pos: [0.12, -2.5, 0], arc: Math.PI, rot: [0, 0, Math.PI], seg: 10 });
      break;
    case 'manta': {
      const s = new THREE.Shape(); s.moveTo(0, 1.2); s.quadraticCurveTo(1.2, 0.8, 2.2, -0.3); s.quadraticCurveTo(1.0, -0.2, 0, -0.7); s.quadraticCurveTo(-1.0, -0.2, -2.2, -0.3); s.quadraticCurveTo(-1.2, 0.8, 0, 1.2);
      const geo = new THREE.ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 }); geo.rotateX(-Math.PI / 2);
      b.add(geo, c1, { pos: [0, 0.2, 0], mat: 'paint' });
      b.box(0.08, 0.04, 1.6, c2, { pos: [0, 0.28, 0.2], r: 0.02, mat: glowMat });
      for (const sx of [-1, 1]) b.box(1.6, 0.03, 0.04, c2, { pos: [sx * 1.0, 0.28, -0.1], rot: [0, sx * 0.3, 0], mat: glowMat });
      b.capsule(0.05, 0.8, c1, { pos: [0, 0.2, -1.1], rot: [Math.PI / 2, 0, 0] });
      b.cyl(0.02, 0.02, 2.4, c3, { pos: [0, -0.9, 0.0], seg: 6 });
      b.cyl(0.02, 0.02, 1.4, c3, { pos: [0, -2.0, 0.15], rot: [0, 0, Math.PI / 2], seg: 6 });
      break;
    }
    case 'leaf': {
      const s = new THREE.Shape(); s.moveTo(0, 1.5); s.quadraticCurveTo(1.6, 0.5, 0, -1.3); s.quadraticCurveTo(-1.6, 0.5, 0, 1.5);
      const geo = new THREE.ShapeGeometry(s, 12); geo.rotateX(-Math.PI / 2); geo.rotateY(Math.PI / 2); geo.scale(1.5, 1, 1);
      const p = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) p.setY(i, -Math.abs(p.getX(i)) * 0.15);
      b.add(geo, c1, { pos: [0, 0.3, 0], mat: 'cloth', gradient: c2 });
      b.cyl(0.03, 0.04, 4.2, c3, { pos: [0, 0.32, 0], rot: [0, 0, Math.PI / 2], seg: 6 });
      b.cyl(0.02, 0.02, 2.4, c3, { pos: [0, -0.9, 0.0], seg: 6 });
      b.cyl(0.02, 0.02, 1.4, c3, { pos: [0, -2.0, 0.15], rot: [0, 0, Math.PI / 2], seg: 6 });
      break;
    }
  }
  attach(g, b);
}

export function buildToolModel(t: ToolCosmetic): THREE.Group {
  const b = new GeoBuilder();
  const [c1, c2] = t.colors;
  const head = t.glow ? 'glow' : 'metal';
  switch (t.style) {
    case 'pick':
      b.cyl(0.025, 0.03, 0.75, c1, { pos: [0, 0.0, 0.3], rot: [Math.PI / 2, 0, 0], mat: 'wood' });
      b.add(new THREE.TorusGeometry(0.24, 0.035, 6, 14, Math.PI * 0.8), c2, { pos: [0, 0.08, 0.62], rot: [0, Math.PI / 2, Math.PI * 0.1], mat: 'metal' });
      break;
    case 'axe':
      b.cyl(0.025, 0.03, 0.75, c1, { pos: [0, 0.0, 0.3], rot: [Math.PI / 2, 0, 0], mat: 'wood' });
      b.box(0.04, 0.26, 0.18, c2, { pos: [0, 0.1, 0.6], r: 0.02, mat: 'metal' });
      b.box(0.042, 0.04, 0.18, '#d8dde2', { pos: [0, 0.23, 0.6], r: 0.01, mat: 'metal' });
      break;
    case 'wrench':
      b.cyl(0.03, 0.03, 0.62, c1, { pos: [0, 0, 0.26], rot: [Math.PI / 2, 0, 0], mat: 'metal' });
      b.torus(0.07, 0.03, c2, { pos: [0, 0, 0.62], rot: [0, Math.PI / 2, 0], arc: Math.PI * 1.5, seg: 12, mat: 'metal' });
      break;
    case 'sword':
      b.cyl(0.025, 0.025, 0.18, c1, { pos: [0, 0, 0.0], rot: [Math.PI / 2, 0, 0] });
      b.box(0.22, 0.04, 0.04, c1, { pos: [0, 0, 0.1], r: 0.01, mat: 'metal' });
      b.box(0.06, 0.012, 0.7, c2, { pos: [0, 0, 0.47], r: 0.005, mat: head });
      b.cone(0.03, 0.08, c2, { pos: [0, 0, 0.86], rot: [Math.PI / 2, 0, 0], seg: 4, mat: head });
      break;
    case 'paddle':
      b.cyl(0.025, 0.025, 0.7, c1, { pos: [0, 0, 0.25], rot: [Math.PI / 2, 0, 0], mat: 'wood' });
      b.box(0.03, 0.18, 0.3, c2, { pos: [0, 0, 0.7], r: 0.06 });
      break;
  }
  return b.build({ castShadow: true });
}
