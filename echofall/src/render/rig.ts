// Skelett der Spielfiguren. Wird sowohl vom Offline-Modellierer (scripts/build-characters.ts) als auch zur
// Laufzeit benutzt, damit Bindepose und Knochen exakt übereinstimmen.
import * as THREE from 'three';

export const BONE_NAMES = [
  'body', 'hips', 'spine', 'chest', 'neck', 'head',
  'upperArmL', 'foreArmL', 'handL', 'upperArmR', 'foreArmR', 'handR',
  'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR',
] as const;
export type BoneName = (typeof BONE_NAMES)[number];
export const BONE_INDEX: Record<BoneName, number> = Object.fromEntries(BONE_NAMES.map((n, i) => [n, i])) as Record<BoneName, number>;

/** blob: verkleinertes Hilfsskelett für die Jelly-Blobs (weit außen liegende Schwebehändchen, breiter Stand). */
export interface RigParams { height: number; build: number; blob?: boolean }

export interface Rig {
  root: THREE.Group;
  bones: Record<BoneName, THREE.Group>;
  shoulderX: number;
  shoulderY: number;
}

/** Arme in der Bindepose leicht abgespreizt (A-Pose), damit Rumpf und Arme sauber getrennt modelliert werden. */
export const BIND_ARM_ANGLE = 0.62;
/** Größenfaktor des Skeletts bei Blobs */
export const BLOB_SCALE = 0.62;

function group(name: string, parent: THREE.Object3D, x = 0, y = 0, z = 0): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

/** Baut die Knochenhierarchie (Ruhepose: Arme hängen gerade nach unten). */
export function createRig(p: RigParams, root = new THREE.Group()): Rig {
  const bw = p.build;
  const body = group('body', root);
  body.scale.setScalar(p.height * (p.blob ? BLOB_SCALE : 1));
  const hips = group('hips', body, 0, 0.92, 0);
  const spine = group('spine', hips, 0, 0.06, 0);
  const chest = group('chest', spine, 0, 0.24, 0);
  const neck = group('neck', chest, 0, 0.32, 0);
  const head = group('head', neck, 0, 0.06, 0);
  const shoulderX = p.blob ? 0.6 : 0.2 * bw, shoulderY = 0.25;
  const upperArmL = group('upperArmL', chest, shoulderX, shoulderY, 0);
  const foreArmL = group('foreArmL', upperArmL, 0, -0.29, 0);
  const handL = group('handL', foreArmL, 0, -0.26, 0);
  const upperArmR = group('upperArmR', chest, -shoulderX, shoulderY, 0);
  const foreArmR = group('foreArmR', upperArmR, 0, -0.29, 0);
  const handR = group('handR', foreArmR, 0, -0.26, 0);
  const hx = p.blob ? 0.27 : 0.1 * Math.min(1.1, bw);
  const thighL = group('thighL', hips, hx, 0, 0);
  const shinL = group('shinL', thighL, 0, -0.44, 0);
  const footL = group('footL', shinL, 0, -0.43, 0);
  const thighR = group('thighR', hips, -hx, 0, 0);
  const shinR = group('shinR', thighR, 0, -0.44, 0);
  const footR = group('footR', shinR, 0, -0.43, 0);
  return {
    root, shoulderX, shoulderY,
    bones: { body, hips, spine, chest, neck, head, upperArmL, foreArmL, handL, upperArmR, foreArmR, handR, thighL, shinL, footL, thighR, shinR, footR },
  };
}

/** Setzt die Bindepose (A-Pose) bzw. die Ruhepose. */
export function setBindPose(r: Rig, bind: boolean) {
  for (const n of BONE_NAMES) if (n !== 'body') r.bones[n].rotation.set(0, 0, 0);
  if (bind) {
    r.bones.upperArmL.rotation.z = BIND_ARM_ANGLE;
    r.bones.upperArmR.rotation.z = -BIND_ARM_ANGLE;
    // Hände leicht nach innen gedreht (Handflächen zum Körper) – entspricht der Modellierung
  }
  r.root.updateMatrixWorld(true);
}
