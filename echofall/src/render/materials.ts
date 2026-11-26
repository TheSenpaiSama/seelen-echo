// Gemeinsame Materialien. Fast alle Modelle nutzen Vertexfarben + wenige geteilte Materialien,
// damit Geometrie pro Chunk/Knochen zusammengeführt werden kann (wenige Draw Calls).
import * as THREE from 'three';
import { Tex } from './textures';

export type MatKey = 'paint' | 'metal' | 'glow' | 'cloth' | 'skin' | 'glass'
  | 'plaster' | 'brick' | 'wood' | 'metalWall' | 'concrete' | 'stone' | 'roof' | 'asphalt';

/** Windanimation per Vertex-Shader (für Bäume, Büsche, Gras, Fahnen). */
export const windUniforms = { uTime: { value: 0 }, uWind: { value: 1 } };

export function addWind(mat: THREE.Material, strength = 1, heightRef = 6) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = windUniforms.uTime;
    shader.uniforms.uWind = windUniforms.uWind;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
uniform float uTime; uniform float uWind;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  vec4 wp = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    wp = instanceMatrix * wp;
  #endif
  wp = modelMatrix * wp;
  float h = max(0.0, transformed.y) / ${heightRef.toFixed(1)};
  float ph = wp.x * 0.05 + wp.z * 0.07;
  float sway = (sin(uTime * 1.6 + ph) * 0.6 + sin(uTime * 3.7 + ph * 2.3) * 0.25) * uWind * ${strength.toFixed(2)};
  transformed.x += sway * h * h * 0.35;
  transformed.z += sway * h * h * 0.2;
}`);
  };
  mat.customProgramCacheKey = () => `wind${strength}${heightRef}`;
}

let mats: Record<MatKey, THREE.Material> | null = null;

export function materials(): Record<MatKey, THREE.Material> {
  if (mats) return mats;
  const vc = { vertexColors: true } as const;
  mats = {
    paint: new THREE.MeshStandardMaterial({ ...vc, roughness: 0.62, metalness: 0.05 }),
    metal: new THREE.MeshStandardMaterial({ ...vc, roughness: 0.38, metalness: 0.7 }),
    glow: new THREE.MeshStandardMaterial({ ...vc, roughness: 0.4, emissive: 0xffffff, emissiveIntensity: 1.6, toneMapped: true }),
    cloth: new THREE.MeshStandardMaterial({ ...vc, roughness: 0.88, metalness: 0, map: Tex.fabric() }),
    skin: new THREE.MeshStandardMaterial({ ...vc, roughness: 0.55, metalness: 0 }),
    glass: new THREE.MeshStandardMaterial({ ...vc, roughness: 0.08, metalness: 0.3, transparent: true, opacity: 0.45, depthWrite: false }),
    plaster: new THREE.MeshStandardMaterial({ ...vc, roughness: 0.92, map: Tex.plaster() }),
    brick: new THREE.MeshStandardMaterial({ ...vc, roughness: 0.9, map: Tex.brick() }),
    wood: new THREE.MeshStandardMaterial({ ...vc, roughness: 0.85, map: Tex.planks() }),
    metalWall: new THREE.MeshStandardMaterial({ ...vc, roughness: 0.5, metalness: 0.45, map: Tex.metal() }),
    concrete: new THREE.MeshStandardMaterial({ ...vc, roughness: 0.95, map: Tex.concrete() }),
    stone: new THREE.MeshStandardMaterial({ ...vc, roughness: 0.9, map: Tex.stone() }),
    roof: new THREE.MeshStandardMaterial({ ...vc, roughness: 0.75, map: Tex.roof() }),
    asphalt: new THREE.MeshStandardMaterial({ ...vc, roughness: 0.95, map: Tex.asphalt() }),
  };
  // Die Glow-Farbe kommt aus der Vertexfarbe: emissive * vertexColor erreichen wir per Shader-Patch.
  mats.glow.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
#ifdef USE_COLOR
  totalEmissiveRadiance *= vColor.rgb;
#endif`);
  };
  return mats;
}

/** Texturgröße (Meter pro Kachel) für weltraumbezogene UVs je Material */
export const TILE: Partial<Record<MatKey, number>> = {
  plaster: 3, brick: 2.4, wood: 2, metalWall: 2.5, concrete: 3, stone: 2.6, roof: 2, asphalt: 6,
};
