// Materialarten (MatKey) beschreiben nur noch Oberflächeneigenschaften. Alle Teile eines Objekts werden in EINE
// Geometrie mit Attributen (Farbe, surf, pat) zusammengeführt und mit einem gemeinsamen Stil-Material gezeichnet.
import * as THREE from 'three';
import { makeStylized, styleUniforms } from './stylized';

export type MatKey = 'paint' | 'metal' | 'glow' | 'cloth' | 'skin' | 'glass'
  | 'plaster' | 'brick' | 'wood' | 'metalWall' | 'concrete' | 'stone' | 'roof' | 'asphalt';

/** Oberflächenwerte je Materialart: Muster-ID, Glanz, Leuchten, Haut */
export const SURFACE: Record<MatKey, { pat: number; gloss: number; emit: number; skin: number }> = {
  paint: { pat: 0, gloss: 0.18, emit: 0, skin: 0 },
  metal: { pat: 0, gloss: 0.75, emit: 0, skin: 0 },
  glow: { pat: 0, gloss: 0, emit: 1, skin: 0 },
  cloth: { pat: 9, gloss: 0, emit: 0, skin: 0 },
  skin: { pat: 0, gloss: 0.12, emit: 0, skin: 1 },
  glass: { pat: 0, gloss: 0.95, emit: 0.08, skin: 0 },
  plaster: { pat: 1, gloss: 0, emit: 0, skin: 0 },
  brick: { pat: 2, gloss: 0, emit: 0, skin: 0 },
  wood: { pat: 3, gloss: 0.05, emit: 0, skin: 0 },
  metalWall: { pat: 4, gloss: 0.3, emit: 0, skin: 0 },
  concrete: { pat: 5, gloss: 0, emit: 0, skin: 0 },
  stone: { pat: 6, gloss: 0.02, emit: 0, skin: 0 },
  roof: { pat: 7, gloss: 0.12, emit: 0, skin: 0 },
  asphalt: { pat: 8, gloss: 0, emit: 0, skin: 0 },
};

/** Wind (für Kompatibilität; die Werte leben in styleUniforms) */
export const windUniforms = { uTime: styleUniforms.uTime, uWind: styleUniforms.uWind };

let objMat: THREE.MeshLambertMaterial | null = null;
let worldMat: THREE.MeshLambertMaterial | null = null;

/** Material für bewegliche Objekte (Waffen, Truhen, Requisiten): Vertexfarben + surf, keine Weltmuster. */
export function objectMaterial(): THREE.MeshLambertMaterial {
  return (objMat ??= makeStylized({ vertexColors: true, surf: true }));
}
/** Material für statische Welt-Chunks: Vertexfarben + surf + Muster + gebackene Sonne. */
export function worldMaterial(): THREE.MeshLambertMaterial {
  return (worldMat ??= makeStylized({ vertexColors: true, surf: true, pattern: true, bake: true }));
}

/** Kompatibilität: alte Aufrufer erwarten eine Tabelle Material je Art – alle zeigen auf das Objektmaterial. */
export function materials(): Record<MatKey, THREE.Material> {
  const m = objectMaterial();
  return Object.fromEntries(Object.keys(SURFACE).map((k) => [k, m])) as unknown as Record<MatKey, THREE.Material>;
}

export const TILE: Partial<Record<MatKey, number>> = {};
