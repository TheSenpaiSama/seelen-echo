// Rendert 3D-Vorschaubilder (Icons) für Waffen, Gegenstände und Kosmetik – einheitliche Bildsprache statt Clipart.
import * as THREE from 'three';
import { buildWeaponModel, buildItemModel, buildAmmoModel } from '../render/weaponModels';
import { buildCharacter, buildGlider, buildToolModel } from '../render/character';
import { getWeapon, AMMO_COLORS, type AmmoType } from '../data/weapons';
import { Rarity } from '../data/rarity';
import { cosmetic, type Cosmetic, type CharacterCosmetic, type BackpackCosmetic, type GliderCosmetic, type ToolCosmetic, type WrapCosmetic } from '../data/cosmetics';

let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene;
let camera: THREE.PerspectiveCamera;
const cache = new Map<string, string>();

function setup() {
  if (renderer) return;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 192;
  renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(192, 192, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(30, 1, 0.01, 100);
  scene.add(new THREE.HemisphereLight('#ffffff', '#6b5a8a', 1.6));
  const d = new THREE.DirectionalLight('#ffffff', 2.6); d.position.set(2, 3, 4); scene.add(d);
  const r = new THREE.DirectionalLight('#b8a0ff', 1.5); r.position.set(-3, 1, -2); scene.add(r);
}

function shoot(obj: THREE.Object3D, key: string, dir = new THREE.Vector3(0.9, 0.35, 1), fill = 1.0): string {
  setup();
  scene.add(obj);
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const r = Math.max(size.x, size.y, size.z) * 0.5 / fill;
  const dist = r / Math.tan((camera.fov * Math.PI) / 360) * 1.05;
  camera.position.copy(center).addScaledVector(dir.normalize(), dist);
  camera.lookAt(center);
  renderer!.render(scene, camera);
  const url = renderer!.domElement.toDataURL('image/png');
  scene.remove(obj);
  cache.set(key, url);
  return url;
}

export function weaponThumb(id: string, rarity: Rarity): string {
  const key = `w:${id}:${rarity}`;
  const c = cache.get(key); if (c) return c;
  const m = buildWeaponModel(getWeapon(id), rarity);
  m.root.rotation.y = -Math.PI / 2;
  return shoot(m.root, key, new THREE.Vector3(0.15, 0.25, 1), 1.15);
}
export function itemThumb(id: string): string {
  const key = `i:${id}`;
  const c = cache.get(key); if (c) return c;
  return shoot(buildItemModel(id), key, new THREE.Vector3(0.6, 0.5, 1), 0.95);
}
export function ammoThumb(a: AmmoType): string {
  const key = `a:${a}`;
  const c = cache.get(key); if (c) return c;
  return shoot(buildAmmoModel(AMMO_COLORS[a]), key, new THREE.Vector3(0.6, 0.6, 1), 0.95);
}

export function cosmeticThumb(id: string): string {
  const key = `c:${id}`;
  const cached = cache.get(key); if (cached) return cached;
  const c = cosmetic<Cosmetic>(id);
  switch (c.slot) {
    case 'character': {
      const m = buildCharacter((c as CharacterCosmetic).design);
      m.bones.upperArmL.rotation.z = 0.15; m.bones.upperArmR.rotation.z = -0.15;
      m.root.rotation.y = 0.35;
      return shoot(m.root, key, new THREE.Vector3(0.1, 0.12, 1), 1.0);
    }
    case 'backpack': {
      const bp = c as BackpackCosmetic;
      const m = buildCharacter(cosmetic<CharacterCosmetic>('ch_nova').design, bp);
      m.root.rotation.y = Math.PI * 0.8;
      return shoot(m.root, key, new THREE.Vector3(0.2, 0.3, 1), 1.0);
    }
    case 'glider': {
      const g = new THREE.Group();
      buildGlider(g, c as GliderCosmetic);
      return shoot(g, key, new THREE.Vector3(0.3, 0.9, 1), 1.0);
    }
    case 'tool': {
      const t = buildToolModel(c as ToolCosmetic);
      t.rotation.set(0, -Math.PI / 2, 0.6);
      return shoot(t, key, new THREE.Vector3(0.1, 0.2, 1), 1.0);
    }
    case 'wrap': {
      const w = buildWeaponModel(getWeapon('ar_fernwind'), Rarity.Rare, c as WrapCosmetic);
      w.root.rotation.y = -Math.PI / 2;
      return shoot(w.root, key, new THREE.Vector3(0.15, 0.25, 1), 1.15);
    }
    case 'emote': {
      const m = buildCharacter(cosmetic<CharacterCosmetic>('ch_kiko').design);
      const pose: Record<string, [number, number]> = { wave: [-2.7, -0.3], hop: [-2.4, -0.5], robot: [-1.57, 0], cheer: [-2.9, -0.35], flex: [-0.1, -1.5], spin: [-0.2, -1.4], sit: [-0.4, -0.3], laugh: [-0.6, -0.4] };
      const p = pose[(c as { anim: string }).anim] ?? [0, 0];
      m.bones.upperArmR.rotation.set(p[0], 0, p[1]);
      m.bones.upperArmL.rotation.set(p[0], 0, -p[1]);
      return shoot(m.root, key, new THREE.Vector3(0.2, 0.15, 1), 1.0);
    }
  }
}
