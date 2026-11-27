// Spielfiguren: offline modellierte, durchgehende Körper (siehe scripts/build-characters.ts) als SkinnedMesh
// auf einem gemeinsamen Skelett (src/render/rig.ts). Zubehör (Rucksack, Gleiter, Werkzeug) bleibt eigene Geometrie.
import * as THREE from 'three';
import { GeoBuilder } from './builder';
import { makeStylized, jellyUniforms, type JellyUniforms } from './stylized';
import { BLOBS, BLOB_RIG_SCALE } from '../data/blobs';
import { createRig, setBindPose, BONE_NAMES, BONE_INDEX } from './rig';
import { characterAssets } from './charFormat';
import { CHARACTERS, NPC_CHARACTERS, type CharacterDesign, type BackpackCosmetic, type GliderCosmetic, type ToolCosmetic } from '../data/cosmetics';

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
  /** Jelly-Blob (kleines Hilfsskelett, Waffen werden größer dargestellt) */
  blob: boolean;
  setLod(far: boolean): void;
  /** Nahbereich: 0 = texturiert (volle Details), 1 = vereinfacht mit Vertexfarben */
  setDetail(level: 0 | 1): void;
  /** Gelee-Physik: Federversatz, Squash & Stretch */
  jelly: JellyState;
}

/** Feder-Masse-System für das Wackeln der Blobs (alles im lokalen Raum der Figur). */
export class JellyState {
  readonly off = new THREE.Vector3();
  private vel = new THREE.Vector3();
  private squash = 0;
  private squashV = 0;
  private prevV = new THREE.Vector3();
  private prevGround = true;
  private t = Math.random() * 100;
  constructor(readonly u: JellyUniforms[]) {}
  /** dt, Weltgeschwindigkeit, Blickrichtung, Bodenkontakt, Zusatzimpuls (z. B. Treffer) */
  update(dt: number, v: THREE.Vector3, yaw: number, grounded: boolean, speed: number) {
    if (dt <= 0) return;
    dt = Math.min(dt, 0.05);
    this.t += dt;
    // Beschleunigung im Figurenraum
    const ax = (v.x - this.prevV.x) / dt, az = (v.z - this.prevV.z) / dt;
    this.prevV.copy(v);
    const c = Math.cos(-yaw), s = Math.sin(-yaw);
    const lx = ax * c + az * s, lz = -ax * s + az * c;
    // Unterdämpfte Feder: Oberteil hängt der Bewegung hinterher und schwingt nach
    const K = 150, D = 6.5, A = 0.0075;
    this.vel.x += (-K * this.off.x - D * this.vel.x - A * lx * 60) * dt;
    this.vel.z += (-K * this.off.z - D * this.vel.z - A * lz * 60) * dt;
    this.vel.y += (-K * this.off.y - D * this.vel.y) * dt;
    this.off.addScaledVector(this.vel, dt);
    this.off.clampLength(0, 0.24);
    // Squash: Landung drückt platt, Sprung streckt
    let impulse = 0;
    if (grounded && !this.prevGround) impulse = Math.min(0.5, Math.max(0.12, -this.prevVy * 0.045));
    if (!grounded && this.prevGround && v.y > 1) impulse = -0.16;
    this.prevGround = grounded;
    this.prevVy = v.y;
    this.squashV += impulse * 14;
    const target = grounded ? 0 : Math.max(-0.12, Math.min(0.05, -v.y * 0.012));
    this.squashV += (-200 * (this.squash - target) - 11 * this.squashV) * dt;
    this.squash = Math.max(-0.3, Math.min(0.45, this.squash + this.squashV * dt));
    // Lauf-Hüpfer: kleines Wippen im Schritt
    const step = grounded ? Math.abs(Math.sin(this.t * (6 + speed * 0.9))) * Math.min(1, speed / 4) * 0.05 : 0;
    for (const u of this.u) {
      u.uJig.value.copy(this.off);
      u.uSquash.value = this.squash + step;
      u.uJT.value = this.t;
      u.uWob.value = 0.35 + Math.min(1, speed / 5) * 0.4 + Math.abs(this.squash) * 2;
    }
  }
  private prevVy = 0;
  /** Stoß von außen (Treffer, Emote) */
  poke(x: number, y: number, z: number) { this.vel.x += x; this.vel.y += y; this.vel.z += z; }
}

const darken = (c: string, f: number) => '#' + new THREE.Color(c).multiplyScalar(f).getHexString();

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

let _charMat: THREE.Material | null = null;
/** Gemeinsames Material für vereinfachte Detailstufen (Vertexfarben, Glanz/Leuchten/Haut je Vertex, Skinning). */
export function characterMaterial(): THREE.Material {
  return (_charMat ??= makeStylized({ vertexColors: true, surf: true, rim: 0.9 }));
}
/** Materialien je Figurinstanz (eigene Wackel-Uniforms, gleiches Shaderprogramm für alle). */
function jellyMaterials(color: THREE.Texture | null | undefined, normal: THREE.Texture | null | undefined, ju: JellyUniforms): { tex: THREE.Material | null; vtx: THREE.Material } {
  return {
    tex: color && normal ? makeStylized({ map: color, charNormal: normal, rim: 0.5, jelly: ju }) : null,
    vtx: makeStylized({ vertexColors: true, surf: true, rim: 0.5, jelly: ju }),
  };
}

const DESIGN_ID = new Map<CharacterDesign, string>([...CHARACTERS, ...NPC_CHARACTERS].map((c) => [c.design, c.id]));

/** Notfall-Geometrie, falls die gebackenen Daten (noch) nicht geladen sind – z. B. in Tests. */
function placeholder(d: CharacterDesign): THREE.BufferGeometry {
  const b = new GeoBuilder();
  const H = d.height;
  b.capsule(0.2 * H, 0.9 * H, d.top.main, { pos: [0, 1.1 * H, 0] });
  b.sphere(0.15 * H, d.skin, { pos: [0, 1.75 * H, 0] });
  b.capsule(0.1 * H, 0.6 * H, d.pants.main, { pos: [0, 0.42 * H, 0] });
  const g = b.buildGeometry()!;
  const n = g.attributes.position.count;
  const si = new Uint8Array(n * 4), sw = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) { si[i * 4] = BONE_INDEX.hips; sw[i * 4] = 255; }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4, true));
  return g;
}

export function buildCharacter(d: CharacterDesign, bp?: BackpackCosmetic, gl?: GliderCosmetic, tool?: ToolCosmetic): CharacterModel {
  const root = group('character');
  const detailed = group('detailed', root);
  const blobId = DESIGN_ID.get(d);
  const blob = blobId ? BLOBS[blobId] : undefined;
  const size = blob?.size ?? 1;
  const rig = createRig({ height: size, build: 1, blob: true }, detailed);
  const B = rig.bones;
  const bones: Bones = { root, ...B };

  // ---------------- Haut & Kleidung: SkinnedMeshes auf gemeinsamem Skelett (nah texturiert, mittel/fern vereinfacht)
  const id = DESIGN_ID.get(d);
  const A = id ? characterAssets(id) : null;
  const fallback = A ? null : placeholder(d);
  const geo0 = A?.lods[0] ?? fallback!, geo1 = A?.lods[1] ?? fallback!, geo2 = A?.lods[2] ?? fallback!;
  const ju = jellyUniforms(1.2 * size, blob?.clarity ?? 0.6);
  const mats = jellyMaterials(A?.color, A?.normal, ju);
  const matV = mats.vtx;
  const mat0 = mats.tex ?? matV;
  setBindPose(rig, true);
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(BONE_NAMES.map((n) => B[n]) as unknown as THREE.Bone[]);
  const near = new THREE.SkinnedMesh(A?.color ? geo0 : geo1, A?.color ? mat0 : matV);
  near.name = 'skin';
  near.castShadow = true; near.receiveShadow = true;
  detailed.add(near);
  near.bind(skeleton, new THREE.Matrix4());
  const lodFar = group('lodFar', root);
  const far = new THREE.SkinnedMesh(geo2, matV);
  far.name = 'skinFar';
  far.castShadow = false;
  lodFar.add(far);
  far.bind(skeleton, new THREE.Matrix4());
  for (const m of [near, far]) { m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.65 * size, 0), 1.0 * size); m.frustumCulled = true; }
  setBindPose(rig, false);
  lodFar.visible = false;
  let detailLevel = 0;
  const setDetail = (level: 0 | 1) => {
    if (level === detailLevel || !A?.color) return;
    detailLevel = level;
    near.geometry = level === 0 ? geo0 : geo1;
    near.material = level === 0 ? mat0 : matV;
  };

  // ---------------- Waffen-Halterung, Handobjekte
  const weaponSocket = group('weaponSocket', B.chest, -0.12, 0.14, 0.28);
  const handItemR = group('handItemR', B.handR, 0, -0.07, 0.02);
  handItemR.scale.setScalar(1.3);
  // ---------------- Rucksack
  const backpack = group('backpack', B.chest, 0, 0.05, -0.5);
  backpack.scale.setScalar(0.8 / BLOB_RIG_SCALE);
  if (bp && bp.style !== 'none') buildBackpack(backpack, bp);
  // ---------------- Gleiter (nur sichtbar beim Gleiten)
  const glider = group('glider', root, 0, 1.95 * size, 0);
  if (gl) buildGlider(glider, gl);
  glider.visible = false;
  if (tool) handItemR.userData.tool = tool;

  return {
    bones, root, weaponSocket, handItemR, glider, backpack, lodFar, detailed, design: d,
    dims: { upper: 0.29 * size * BLOB_RIG_SCALE, lower: 0.26 * size * BLOB_RIG_SCALE, shoulderX: rig.shoulderX, shoulderY: rig.shoulderY, headY: 1.0 * size },
    jelly: new JellyState([ju]),
    blob: true,
    setLod(f) { detailed.visible = !f; lodFar.visible = f; },
    setDetail,
  };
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
