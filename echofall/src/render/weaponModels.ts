// Prozedurale Waffenmodelle: Jede Waffe hat eine eigene Silhouette. Bewegliche Teile (Magazin, Verschluss,
// Pumpe, Trommel) sind eigene Objekte, damit Nachlade- und Schussanimationen sie bewegen können.
// Koordinaten: Lauf zeigt in +Z, Griff bei (0,0,0) = Position der rechten Hand.
import * as THREE from 'three';
import { GeoBuilder } from './builder';
import type { WeaponDef } from '../data/weapons';
import { RARITIES, Rarity } from '../data/rarity';
import type { WrapCosmetic } from '../data/cosmetics';

export interface WeaponModel {
  root: THREE.Group;
  muzzle: THREE.Object3D;      // Mündung (Mündungsfeuer, Projektilstart)
  eject: THREE.Object3D;       // Hülsenauswurf
  foregrip: THREE.Object3D;    // Ziel für die linke Hand
  mag?: THREE.Object3D;
  bolt?: THREE.Object3D;
  pump?: THREE.Object3D;
  cylinder?: THREE.Object3D;
  charge?: THREE.Mesh;         // Leuchtteil, das beim Aufladen pulsiert
  hold: 'rifle' | 'pistol' | 'launcher';
}

interface Palette { body: string; dark: string; metal: string; wood: string; accent: string; grip: string; glow: string }

function palette(rarity: Rarity, wrap?: WrapCosmetic): Palette {
  const r = RARITIES[rarity];
  const p: Palette = { body: '#3a3f47', dark: '#22262c', metal: '#6b7480', wood: '#8a5a32', accent: r.color, grip: '#2a2d33', glow: r.color };
  if (wrap && wrap.id !== 'wr_none') {
    p.body = wrap.colors[0];
    p.grip = wrap.colors[1];
    if (wrap.pattern === 'gold') { p.metal = '#ffcf4d'; p.dark = '#a8650a'; }
    if (wrap.pattern === 'glow') p.glow = wrap.colors[1];
  }
  return p;
}

function marker(parent: THREE.Object3D, x: number, y: number, z: number, name: string) {
  const o = new THREE.Object3D();
  o.position.set(x, y, z);
  o.name = name;
  parent.add(o);
  return o;
}

function part(build: (b: GeoBuilder) => void, x = 0, y = 0, z = 0): THREE.Group {
  const b = new GeoBuilder();
  build(b);
  const g = b.build({ castShadow: true, receiveShadow: false });
  g.position.set(x, y, z);
  return g;
}

/** Streifen-/Tarnmuster als kleine Zusatzflächen (bei passenden Wraps) */
function wrapDecor(b: GeoBuilder, wrap: WrapCosmetic | undefined, len: number, y: number, w: number) {
  if (!wrap || wrap.id === 'wr_none') return;
  if (wrap.pattern === 'stripes' || wrap.pattern === 'camo') {
    for (let i = 0; i < 4; i++) b.box(w + 0.004, 0.02, 0.03, wrap.colors[1], { pos: [0, y + (i % 2 ? 0.015 : -0.01), 0.05 + (i * len) / 5], r: 0.005 });
  }
  if (wrap.pattern === 'glow') b.box(w + 0.006, 0.008, len * 0.7, wrap.colors[1], { pos: [0, y + 0.02, len * 0.4], r: 0.002, mat: 'glow' });
}

export function buildWeaponModel(def: WeaponDef, rarity: Rarity, wrap?: WrapCosmetic): WeaponModel {
  const p = palette(rarity, wrap);
  const root = new THREE.Group();
  root.name = def.id;
  let muzzleZ = 0.6, muzzleY = 0.08, hold: WeaponModel['hold'] = 'rifle';
  let foregrip: [number, number, number] = [0, 0.0, 0.35];
  let eject: [number, number, number] = [0.05, 0.1, 0.12];
  const m: Partial<WeaponModel> = {};
  const accentStrip = (b: GeoBuilder, len: number, y: number, w: number) => {
    b.box(w + 0.006, 0.012, len, p.glow, { pos: [0, y, len / 2 + 0.05], r: 0.004, mat: 'glow' });
  };

  switch (def.id) {
    // ------------------------------------------------ Sturmgewehre
    case 'ar_fernwind': {
      root.add(part((b) => {
        b.box(0.07, 0.11, 0.42, p.body, { pos: [0, 0.07, 0.12], r: 0.015 });          // Gehäuse
        b.box(0.065, 0.05, 0.3, p.dark, { pos: [0, 0.14, 0.1], r: 0.01 });            // Oberschiene
        for (let i = 0; i < 6; i++) b.box(0.07, 0.012, 0.018, p.metal, { pos: [0, 0.17, 0.0 + i * 0.045], r: 0.003 });
        b.box(0.075, 0.08, 0.26, p.grip, { pos: [0, 0.07, 0.43], r: 0.02 });          // Handschutz
        b.cyl(0.014, 0.014, 0.24, p.metal, { pos: [0, 0.085, 0.66], rot: [Math.PI / 2, 0, 0], seg: 8 }); // Lauf
        b.cyl(0.022, 0.02, 0.06, p.dark, { pos: [0, 0.085, 0.79], rot: [Math.PI / 2, 0, 0], seg: 8 });  // Mündungsbremse
        b.box(0.05, 0.13, 0.07, p.grip, { pos: [0, -0.04, -0.01], rot: [-0.3, 0, 0], r: 0.015 }); // Pistolengriff
        b.box(0.06, 0.09, 0.24, p.body, { pos: [0, 0.05, -0.2], r: 0.02 });            // Schaft
        b.box(0.065, 0.12, 0.05, p.dark, { pos: [0, 0.03, -0.32], r: 0.015 });
        b.box(0.03, 0.05, 0.05, p.dark, { pos: [0, 0.19, 0.05], r: 0.008 });           // Visier
        b.torus(0.018, 0.005, p.accent, { pos: [0, 0.2, 0.05], rot: [0, Math.PI / 2, 0], seg: 12 });
        accentStrip(b, 0.18, 0.13, 0.07);
        wrapDecor(b, wrap, 0.4, 0.07, 0.07);
      }));
      m.mag = part((b) => { b.box(0.045, 0.16, 0.07, p.dark, { pos: [0, -0.08, 0], rot: [0.18, 0, 0], r: 0.01 }); }, 0, 0.02, 0.16);
      root.add(m.mag);
      m.bolt = part((b) => b.box(0.02, 0.02, 0.06, p.metal, { r: 0.005 }), 0.04, 0.11, 0.1);
      root.add(m.bolt);
      muzzleZ = 0.83; muzzleY = 0.085; foregrip = [0, 0.02, 0.45];
      break;
    }
    case 'ar_brecher': {
      root.add(part((b) => {
        b.box(0.08, 0.13, 0.5, p.body, { pos: [0, 0.07, 0.15], r: 0.025 });           // Bullpup-artiges Gehäuse
        b.box(0.085, 0.06, 0.2, p.accent, { pos: [0, 0.15, 0.2], r: 0.02 });
        b.box(0.07, 0.07, 0.22, p.grip, { pos: [0, 0.04, 0.48], r: 0.02 });
        b.cyl(0.016, 0.016, 0.2, p.metal, { pos: [0, 0.08, 0.66], rot: [Math.PI / 2, 0, 0], seg: 8 });
        b.cyl(0.026, 0.026, 0.08, p.dark, { pos: [0, 0.08, 0.78], rot: [Math.PI / 2, 0, 0], seg: 6 });
        b.box(0.05, 0.13, 0.07, p.grip, { pos: [0, -0.05, 0.02], rot: [-0.25, 0, 0], r: 0.015 });
        b.box(0.07, 0.1, 0.18, p.body, { pos: [0, 0.04, -0.2], r: 0.03 });
        // Rotpunkt-Visier
        b.box(0.05, 0.05, 0.08, p.dark, { pos: [0, 0.21, 0.12], r: 0.012 });
        b.box(0.035, 0.035, 0.005, '#ff4d4d', { pos: [0, 0.215, 0.16], mat: 'glow' });
        accentStrip(b, 0.3, 0.005, 0.08);
        wrapDecor(b, wrap, 0.45, 0.08, 0.08);
      }));
      m.mag = part((b) => b.box(0.05, 0.15, 0.08, p.dark, { pos: [0, -0.07, 0], r: 0.012 }), 0, 0.0, 0.26);
      root.add(m.mag);
      muzzleZ = 0.83; muzzleY = 0.08; foregrip = [0, 0.0, 0.48];
      break;
    }
    case 'ar_kolibri': {
      root.add(part((b) => {
        b.box(0.06, 0.1, 0.36, p.body, { pos: [0, 0.07, 0.1], r: 0.02 });
        b.box(0.062, 0.03, 0.36, p.accent, { pos: [0, 0.13, 0.12], r: 0.01 });
        b.box(0.066, 0.07, 0.3, p.grip, { pos: [0, 0.07, 0.42], r: 0.025 });
        for (let i = 0; i < 4; i++) b.box(0.07, 0.03, 0.03, p.dark, { pos: [0, 0.07, 0.33 + i * 0.06], r: 0.008 });
        b.cyl(0.012, 0.012, 0.18, p.metal, { pos: [0, 0.08, 0.64], rot: [Math.PI / 2, 0, 0], seg: 8 });
        b.cone(0.024, 0.06, p.dark, { pos: [0, 0.08, 0.75], rot: [Math.PI / 2, 0, 0], seg: 8 });
        b.box(0.045, 0.12, 0.06, p.grip, { pos: [0, -0.04, -0.01], rot: [-0.3, 0, 0], r: 0.015 });
        b.box(0.03, 0.04, 0.26, p.metal, { pos: [0, 0.08, -0.18], r: 0.01 });       // Skelettschaft
        b.box(0.05, 0.1, 0.04, p.body, { pos: [0, 0.04, -0.31], r: 0.015 });
        b.box(0.03, 0.04, 0.12, p.dark, { pos: [0, 0.17, 0.12], r: 0.01 });
        b.cyl(0.016, 0.016, 0.005, p.glow, { pos: [0, 0.175, 0.185], rot: [Math.PI / 2, 0, 0], mat: 'glow' });
        wrapDecor(b, wrap, 0.36, 0.07, 0.06);
      }));
      m.mag = part((b) => b.box(0.04, 0.2, 0.06, p.dark, { pos: [0, -0.1, 0], rot: [0.35, 0, 0], r: 0.01 }), 0, 0.02, 0.15);
      root.add(m.mag);
      muzzleZ = 0.78; muzzleY = 0.08; foregrip = [0, 0.02, 0.42];
      break;
    }
    // ------------------------------------------------ Maschinenpistolen
    case 'smg_wespe': {
      root.add(part((b) => {
        b.box(0.065, 0.1, 0.3, p.body, { pos: [0, 0.07, 0.1], r: 0.02 });
        b.box(0.07, 0.04, 0.16, '#ffcf3a', { pos: [0, 0.13, 0.08], r: 0.012 });       // Wespen-Gelb
        for (let i = 0; i < 3; i++) b.box(0.072, 0.04, 0.02, '#1a1a1a', { pos: [0, 0.13, 0.03 + i * 0.05], r: 0.005 });
        b.cyl(0.02, 0.02, 0.14, p.metal, { pos: [0, 0.07, 0.31], rot: [Math.PI / 2, 0, 0], seg: 10 });
        b.box(0.045, 0.11, 0.06, p.grip, { pos: [0, -0.04, 0.0], rot: [-0.2, 0, 0], r: 0.015 });
        b.box(0.04, 0.08, 0.05, p.grip, { pos: [0, -0.02, 0.24], r: 0.012 });       // vorderer Griff
        b.cyl(0.006, 0.006, 0.2, p.metal, { pos: [0.025, 0.06, -0.12], rot: [Math.PI / 2, 0, 0], seg: 6 });
        b.cyl(0.006, 0.006, 0.2, p.metal, { pos: [-0.025, 0.06, -0.12], rot: [Math.PI / 2, 0, 0], seg: 6 });
        b.box(0.06, 0.07, 0.025, p.grip, { pos: [0, 0.05, -0.22], r: 0.01 });
        accentStrip(b, 0.12, 0.03, 0.065);
        wrapDecor(b, wrap, 0.3, 0.07, 0.065);
      }));
      m.mag = part((b) => b.box(0.035, 0.18, 0.05, p.dark, { pos: [0, -0.09, 0], r: 0.008 }), 0, 0.02, 0.12);
      root.add(m.mag);
      muzzleZ = 0.39; muzzleY = 0.07; foregrip = [0, -0.04, 0.24]; hold = 'rifle';
      break;
    }
    case 'smg_daemmer': {
      root.add(part((b) => {
        b.box(0.06, 0.09, 0.28, p.body, { pos: [0, 0.07, 0.08], r: 0.02 });
        b.cyl(0.035, 0.035, 0.32, p.dark, { pos: [0, 0.07, 0.38], rot: [Math.PI / 2, 0, 0], seg: 14 }); // Schalldämpfer
        for (let i = 0; i < 3; i++) b.torus(0.036, 0.004, p.accent, { pos: [0, 0.07, 0.28 + i * 0.1], seg: 14 });
        b.box(0.045, 0.11, 0.06, p.grip, { pos: [0, -0.04, -0.01], rot: [-0.25, 0, 0], r: 0.015 });
        b.box(0.05, 0.06, 0.2, p.body, { pos: [0, 0.06, -0.17], r: 0.02 });
        b.box(0.03, 0.03, 0.1, p.dark, { pos: [0, 0.13, 0.08], r: 0.008 });
        wrapDecor(b, wrap, 0.28, 0.07, 0.06);
      }));
      m.mag = part((b) => b.box(0.035, 0.15, 0.05, p.dark, { pos: [0, -0.07, 0], rot: [0.1, 0, 0], r: 0.008 }), 0, 0.02, 0.12);
      root.add(m.mag);
      muzzleZ = 0.55; muzzleY = 0.07; foregrip = [0, 0.03, 0.3];
      break;
    }
    // ------------------------------------------------ Schrotflinten
    case 'sg_donner': {
      root.add(part((b) => {
        b.box(0.07, 0.1, 0.3, p.body, { pos: [0, 0.06, 0.05], r: 0.02 });
        b.cyl(0.024, 0.024, 0.55, p.metal, { pos: [0, 0.1, 0.45], rot: [Math.PI / 2, 0, 0], seg: 12 });
        b.cyl(0.022, 0.022, 0.45, p.dark, { pos: [0, 0.05, 0.4], rot: [Math.PI / 2, 0, 0], seg: 12 }); // Röhrenmagazin
        b.box(0.07, 0.1, 0.3, p.wood, { pos: [0, 0.03, -0.24], rot: [0.12, 0, 0], r: 0.025, mat: 'wood' });
        b.box(0.05, 0.12, 0.06, p.wood, { pos: [0, -0.04, -0.03], rot: [-0.35, 0, 0], r: 0.015, mat: 'wood' });
        b.sphere(0.01, p.accent, { pos: [0, 0.13, 0.7], mat: 'glow' });
        b.box(0.074, 0.02, 0.12, p.accent, { pos: [0, 0.11, 0.0], r: 0.006 });
        wrapDecor(b, wrap, 0.3, 0.06, 0.07);
      }));
      m.pump = part((b) => {
        b.box(0.07, 0.07, 0.16, p.wood, { r: 0.02, mat: 'wood' });
        for (let i = 0; i < 4; i++) b.box(0.072, 0.074, 0.01, p.dark, { pos: [0, 0, -0.06 + i * 0.04], r: 0.004 });
      }, 0, 0.05, 0.38);
      root.add(m.pump);
      muzzleZ = 0.73; muzzleY = 0.1; foregrip = [0, 0.02, 0.38]; eject = [0.05, 0.08, 0.08];
      break;
    }
    case 'sg_taktik': {
      root.add(part((b) => {
        b.box(0.08, 0.12, 0.36, p.body, { pos: [0, 0.06, 0.1], r: 0.025 });
        b.box(0.082, 0.035, 0.3, p.accent, { pos: [0, 0.13, 0.12], r: 0.01 });
        b.cyl(0.026, 0.026, 0.36, p.metal, { pos: [0, 0.09, 0.45], rot: [Math.PI / 2, 0, 0], seg: 12 });
        b.box(0.075, 0.08, 0.26, p.grip, { pos: [0, 0.05, 0.42], r: 0.025 });
        b.box(0.05, 0.13, 0.065, p.grip, { pos: [0, -0.05, 0.0], rot: [-0.25, 0, 0], r: 0.015 });
        b.box(0.065, 0.1, 0.22, p.body, { pos: [0, 0.04, -0.2], r: 0.03 });
        b.box(0.03, 0.03, 0.08, p.dark, { pos: [0, 0.165, 0.06], r: 0.008 });
        wrapDecor(b, wrap, 0.35, 0.07, 0.08);
      }));
      m.mag = part((b) => b.box(0.06, 0.12, 0.1, p.dark, { pos: [0, -0.06, 0], r: 0.015 }), 0, 0.0, 0.18);
      root.add(m.mag);
      muzzleZ = 0.65; muzzleY = 0.09; foregrip = [0, 0.02, 0.44];
      break;
    }
    case 'sg_hagel': {
      root.add(part((b) => {
        b.cyl(0.024, 0.024, 0.5, p.metal, { pos: [0.026, 0.09, 0.38], rot: [Math.PI / 2, 0, 0], seg: 12 });
        b.cyl(0.024, 0.024, 0.5, p.metal, { pos: [-0.026, 0.09, 0.38], rot: [Math.PI / 2, 0, 0], seg: 12 });
        b.box(0.08, 0.05, 0.08, p.dark, { pos: [0, 0.09, 0.6], r: 0.01 });
        b.box(0.08, 0.06, 0.22, p.wood, { pos: [0, 0.05, 0.28], r: 0.02, mat: 'wood' });
        b.box(0.07, 0.1, 0.14, p.metal, { pos: [0, 0.07, 0.07], r: 0.02 });
        b.box(0.065, 0.1, 0.3, p.wood, { pos: [0, 0.01, -0.18], rot: [0.18, 0, 0], r: 0.03, mat: 'wood' });
        b.torus(0.03, 0.006, p.accent, { pos: [0, 0.02, 0.06], rot: [0, Math.PI / 2, 0], seg: 12 });
        wrapDecor(b, wrap, 0.25, 0.05, 0.08);
      }));
      m.bolt = part((b) => b.box(0.02, 0.03, 0.04, p.dark, { r: 0.005 }), 0, 0.14, 0.04);
      root.add(m.bolt);
      muzzleZ = 0.64; muzzleY = 0.09; foregrip = [0, 0.02, 0.3];
      break;
    }
    // ------------------------------------------------ Scharfschützengewehre
    case 'sn_sternenfalke': {
      root.add(part((b) => {
        b.box(0.07, 0.1, 0.45, p.wood, { pos: [0, 0.04, 0.15], r: 0.025, mat: 'wood' });
        b.box(0.06, 0.07, 0.26, p.body, { pos: [0, 0.1, 0.08], r: 0.015 });
        b.cyl(0.016, 0.019, 0.6, p.metal, { pos: [0, 0.1, 0.68], rot: [Math.PI / 2, 0, 0], seg: 10 });
        b.cyl(0.028, 0.024, 0.1, p.dark, { pos: [0, 0.1, 1.0], rot: [Math.PI / 2, 0, 0], seg: 6 });
        b.box(0.07, 0.13, 0.34, p.wood, { pos: [0, 0.0, -0.27], rot: [0.1, 0, 0], r: 0.035, mat: 'wood' });
        b.box(0.05, 0.12, 0.06, p.wood, { pos: [0, -0.05, -0.04], rot: [-0.4, 0, 0], r: 0.015, mat: 'wood' });
        // Zielfernrohr
        b.cyl(0.03, 0.03, 0.3, p.dark, { pos: [0, 0.2, 0.08], rot: [Math.PI / 2, 0, 0], seg: 14 });
        b.cyl(0.042, 0.032, 0.07, p.dark, { pos: [0, 0.2, 0.26], rot: [Math.PI / 2, 0, 0], seg: 14 });
        b.cyl(0.038, 0.03, 0.06, p.dark, { pos: [0, 0.2, -0.09], rot: [Math.PI / 2, 0, 0], seg: 14 });
        b.cyl(0.036, 0.036, 0.004, '#8fd0ff', { pos: [0, 0.2, 0.296], rot: [Math.PI / 2, 0, 0], mat: 'glass' });
        b.box(0.03, 0.05, 0.03, p.dark, { pos: [0, 0.155, 0.0], r: 0.005 });
        b.box(0.03, 0.05, 0.03, p.dark, { pos: [0, 0.155, 0.16], r: 0.005 });
        b.box(0.074, 0.015, 0.2, p.accent, { pos: [0, 0.07, 0.35], r: 0.005, mat: 'glow' });
        wrapDecor(b, wrap, 0.45, 0.05, 0.07);
      }));
      m.bolt = part((b) => { b.cyl(0.01, 0.01, 0.06, p.metal, { rot: [0, 0, Math.PI / 2], pos: [0.04, 0, 0] }); b.sphere(0.018, p.metal, { pos: [0.075, 0, 0] }); }, 0, 0.11, 0.0);
      root.add(m.bolt);
      muzzleZ = 1.05; muzzleY = 0.1; foregrip = [0, 0.0, 0.4];
      break;
    }
    case 'sn_halbmond': {
      root.add(part((b) => {
        b.box(0.075, 0.12, 0.5, p.body, { pos: [0, 0.07, 0.15], r: 0.03 });
        b.box(0.077, 0.04, 0.5, p.accent, { pos: [0, 0.01, 0.15], r: 0.012 });
        b.cyl(0.018, 0.018, 0.45, p.metal, { pos: [0, 0.1, 0.62], rot: [Math.PI / 2, 0, 0], seg: 10 });
        b.cyl(0.03, 0.03, 0.08, p.dark, { pos: [0, 0.1, 0.86], rot: [Math.PI / 2, 0, 0], seg: 8 });
        b.box(0.05, 0.13, 0.065, p.grip, { pos: [0, -0.05, -0.02], rot: [-0.3, 0, 0], r: 0.015 });
        // Mondförmiger Schaft
        b.torus(0.12, 0.025, p.body, { pos: [0, 0.03, -0.3], rot: [0, Math.PI / 2, 0], arc: Math.PI, seg: 16 });
        b.box(0.05, 0.05, 0.2, p.body, { pos: [0, 0.08, -0.15], r: 0.015 });
        b.cyl(0.032, 0.032, 0.34, p.dark, { pos: [0, 0.21, 0.12], rot: [Math.PI / 2, 0, 0], seg: 14 });
        b.cyl(0.03, 0.03, 0.004, '#ffd27a', { pos: [0, 0.21, 0.29], rot: [Math.PI / 2, 0, 0], mat: 'glass' });
        b.box(0.03, 0.06, 0.04, p.dark, { pos: [0, 0.16, 0.05], r: 0.005 });
        b.box(0.03, 0.06, 0.04, p.dark, { pos: [0, 0.16, 0.2], r: 0.005 });
        wrapDecor(b, wrap, 0.5, 0.08, 0.075);
      }));
      m.mag = part((b) => b.box(0.05, 0.12, 0.08, p.dark, { pos: [0, -0.06, 0], r: 0.012 }), 0, 0.01, 0.14);
      root.add(m.mag);
      muzzleZ = 0.9; muzzleY = 0.1; foregrip = [0, 0.02, 0.38];
      break;
    }
    case 'dmr_waechter': {
      root.add(part((b) => {
        b.box(0.07, 0.11, 0.44, p.body, { pos: [0, 0.07, 0.14], r: 0.02 });
        b.box(0.08, 0.08, 0.3, p.grip, { pos: [0, 0.06, 0.48], r: 0.02 });
        for (let i = 0; i < 3; i++) b.box(0.082, 0.02, 0.05, p.accent, { pos: [0, 0.08, 0.38 + i * 0.09], r: 0.006 });
        b.cyl(0.016, 0.016, 0.3, p.metal, { pos: [0, 0.09, 0.76], rot: [Math.PI / 2, 0, 0], seg: 10 });
        b.cyl(0.026, 0.022, 0.08, p.dark, { pos: [0, 0.09, 0.93], rot: [Math.PI / 2, 0, 0], seg: 8 });
        b.box(0.05, 0.13, 0.065, p.grip, { pos: [0, -0.05, 0.0], rot: [-0.3, 0, 0], r: 0.015 });
        b.box(0.06, 0.11, 0.26, p.body, { pos: [0, 0.04, -0.21], r: 0.025 });
        b.box(0.03, 0.05, 0.08, p.grip, { pos: [0, 0.12, -0.2], r: 0.01 });
        // Kompakte Optik
        b.cyl(0.028, 0.028, 0.18, p.dark, { pos: [0, 0.2, 0.12], rot: [Math.PI / 2, 0, 0], seg: 12 });
        b.cyl(0.026, 0.026, 0.004, '#9ff0ff', { pos: [0, 0.2, 0.211], rot: [Math.PI / 2, 0, 0], mat: 'glass' });
        b.box(0.03, 0.05, 0.08, p.dark, { pos: [0, 0.155, 0.12], r: 0.006 });
        wrapDecor(b, wrap, 0.44, 0.07, 0.07);
      }));
      m.mag = part((b) => b.box(0.045, 0.12, 0.07, p.dark, { pos: [0, -0.06, 0], rot: [0.12, 0, 0], r: 0.01 }), 0, 0.02, 0.17);
      root.add(m.mag);
      muzzleZ = 0.97; muzzleY = 0.09; foregrip = [0, 0.02, 0.5];
      break;
    }
    // ------------------------------------------------ Pistolen
    case 'pi_spatz': {
      root.add(part((b) => {
        b.box(0.045, 0.11, 0.07, p.grip, { pos: [0, -0.03, -0.01], rot: [-0.2, 0, 0], r: 0.015 });
        b.box(0.044, 0.035, 0.08, p.body, { pos: [0, 0.035, 0.05], r: 0.01 });
        b.box(0.022, 0.03, 0.03, p.dark, { pos: [0, 0.015, 0.07], r: 0.006 });
        b.torus(0.02, 0.005, p.dark, { pos: [0, 0.005, 0.06], rot: [0, Math.PI / 2, 0], arc: Math.PI, seg: 10 });
      }));
      m.bolt = part((b) => {
        b.box(0.046, 0.04, 0.2, p.body, { pos: [0, 0, 0.0], r: 0.012 });
        b.box(0.047, 0.012, 0.1, p.accent, { pos: [0, 0.02, 0.0], r: 0.004 });
        for (let i = 0; i < 4; i++) b.box(0.048, 0.03, 0.006, p.dark, { pos: [0, 0.0, -0.08 + i * 0.012] });
      }, 0, 0.075, 0.06);
      root.add(m.bolt);
      m.mag = part((b) => b.box(0.034, 0.08, 0.05, p.dark, { pos: [0, -0.04, 0], r: 0.006 }), 0, -0.03, -0.015);
      root.add(m.mag);
      muzzleZ = 0.17; muzzleY = 0.075; foregrip = [0, -0.04, 0.0]; hold = 'pistol'; eject = [0.04, 0.09, 0.05];
      break;
    }
    case 'pi_mond': {
      root.add(part((b) => {
        b.box(0.045, 0.12, 0.07, p.wood, { pos: [0, -0.04, -0.03], rot: [-0.45, 0, 0], r: 0.02, mat: 'wood' });
        b.box(0.04, 0.05, 0.1, p.metal, { pos: [0, 0.04, 0.0], r: 0.012 });
        b.cyl(0.018, 0.02, 0.24, p.metal, { pos: [0, 0.07, 0.2], rot: [Math.PI / 2, 0, 0], seg: 10 });
        b.box(0.022, 0.02, 0.24, p.dark, { pos: [0, 0.095, 0.2], r: 0.005 });
        b.box(0.01, 0.02, 0.01, p.accent, { pos: [0, 0.11, 0.31], mat: 'glow' });
        b.torus(0.022, 0.005, p.dark, { pos: [0, 0.0, 0.04], rot: [0, Math.PI / 2, 0], arc: Math.PI, seg: 10 });
        b.box(0.012, 0.035, 0.012, p.dark, { pos: [0, 0.08, -0.06], rot: [0.5, 0, 0] });
      }));
      m.cylinder = part((b) => {
        b.cyl(0.035, 0.035, 0.065, p.metal, { rot: [Math.PI / 2, 0, 0], seg: 6 });
        for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; b.cyl(0.008, 0.008, 0.067, p.dark, { pos: [Math.cos(a) * 0.022, Math.sin(a) * 0.022, 0], rot: [Math.PI / 2, 0, 0], seg: 6 }); }
      }, 0, 0.055, 0.075);
      root.add(m.cylinder);
      muzzleZ = 0.33; muzzleY = 0.07; foregrip = [0, -0.04, 0.0]; hold = 'pistol'; eject = [0, 0.05, 0.07];
      break;
    }
    // ------------------------------------------------ LMG
    case 'lmg_lawine': {
      root.add(part((b) => {
        b.box(0.09, 0.13, 0.5, p.body, { pos: [0, 0.07, 0.12], r: 0.025 });
        b.box(0.1, 0.04, 0.3, p.accent, { pos: [0, 0.15, 0.08], r: 0.01 });
        b.cyl(0.04, 0.04, 0.4, p.dark, { pos: [0, 0.08, 0.55], rot: [Math.PI / 2, 0, 0], seg: 14 });  // Kühlmantel
        for (let i = 0; i < 6; i++) b.cyl(0.006, 0.006, 0.02, p.metal, { pos: [0.035, 0.1, 0.4 + i * 0.05], rot: [0, 0, Math.PI / 2], seg: 6 });
        b.cyl(0.02, 0.02, 0.2, p.metal, { pos: [0, 0.08, 0.84], rot: [Math.PI / 2, 0, 0], seg: 10 });
        b.cyl(0.03, 0.026, 0.07, p.dark, { pos: [0, 0.08, 0.96], rot: [Math.PI / 2, 0, 0], seg: 8 });
        b.box(0.055, 0.13, 0.07, p.grip, { pos: [0, -0.05, -0.02], rot: [-0.25, 0, 0], r: 0.015 });
        b.box(0.07, 0.12, 0.26, p.body, { pos: [0, 0.04, -0.24], r: 0.03 });
        b.box(0.08, 0.04, 0.04, p.dark, { pos: [0, 0.2, 0.25], r: 0.01 });        // Tragegriff
        b.box(0.02, 0.05, 0.04, p.dark, { pos: [0, 0.17, 0.2], r: 0.005 });
        b.box(0.02, 0.05, 0.04, p.dark, { pos: [0, 0.17, 0.3], r: 0.005 });
        // Zweibein (eingeklappt)
        b.cyl(0.007, 0.007, 0.3, p.metal, { pos: [0.02, 0.03, 0.6], rot: [Math.PI / 2, 0, 0], seg: 6 });
        b.cyl(0.007, 0.007, 0.3, p.metal, { pos: [-0.02, 0.03, 0.6], rot: [Math.PI / 2, 0, 0], seg: 6 });
        wrapDecor(b, wrap, 0.5, 0.07, 0.09);
      }));
      m.mag = part((b) => { b.box(0.14, 0.14, 0.14, p.dark, { pos: [-0.04, -0.07, 0], r: 0.02 }); b.box(0.01, 0.06, 0.08, p.accent, { pos: [-0.115, -0.07, 0], mat: 'glow' }); }, 0, 0.0, 0.18);
      root.add(m.mag);
      muzzleZ = 1.0; muzzleY = 0.08; foregrip = [0, 0.0, 0.52];
      break;
    }
    // ------------------------------------------------ Sprengwaffen
    case 'ex_feuerwerk': {
      root.add(part((b) => {
        b.cyl(0.075, 0.075, 1.0, p.body, { pos: [0, 0.12, 0.2], rot: [Math.PI / 2, 0, 0], seg: 16 });
        b.cyl(0.09, 0.075, 0.12, p.accent, { pos: [0, 0.12, 0.72], rot: [Math.PI / 2, 0, 0], seg: 16 });
        b.cyl(0.085, 0.1, 0.1, p.dark, { pos: [0, 0.12, -0.33], rot: [Math.PI / 2, 0, 0], seg: 16 });
        for (let i = 0; i < 3; i++) b.torus(0.077, 0.008, i === 1 ? p.accent : p.dark, { pos: [0, 0.12, -0.05 + i * 0.25], seg: 16 });
        b.box(0.05, 0.13, 0.07, p.grip, { pos: [0, -0.03, 0], rot: [-0.2, 0, 0], r: 0.015 });
        b.box(0.05, 0.11, 0.06, p.grip, { pos: [0, 0.0, 0.35], r: 0.015 });
        b.box(0.05, 0.08, 0.14, p.dark, { pos: [0.1, 0.17, 0.25], r: 0.015 });
        b.cyl(0.02, 0.02, 0.004, '#ff4d4d', { pos: [0.1, 0.17, 0.32], rot: [Math.PI / 2, 0, 0], mat: 'glow' });
        wrapDecor(b, wrap, 0.8, 0.2, 0.15);
      }));
      m.mag = part((b) => { b.cone(0.06, 0.16, '#e23b3b', { rot: [Math.PI / 2, 0, 0], seg: 10 }); b.cyl(0.05, 0.05, 0.05, '#ffe14d', { pos: [0, 0, -0.1], rot: [Math.PI / 2, 0, 0], seg: 10 }); }, 0, 0.12, 0.72);
      root.add(m.mag);
      muzzleZ = 0.8; muzzleY = 0.12; foregrip = [0, 0.0, 0.35]; hold = 'launcher';
      break;
    }
    case 'ex_pocher': {
      root.add(part((b) => {
        b.cyl(0.055, 0.055, 0.45, p.metal, { pos: [0, 0.09, 0.35], rot: [Math.PI / 2, 0, 0], seg: 14 });
        b.cyl(0.065, 0.065, 0.06, p.accent, { pos: [0, 0.09, 0.58], rot: [Math.PI / 2, 0, 0], seg: 14 });
        b.box(0.07, 0.1, 0.18, p.body, { pos: [0, 0.05, 0.0], r: 0.025 });
        b.box(0.05, 0.12, 0.065, p.grip, { pos: [0, -0.05, -0.03], rot: [-0.3, 0, 0], r: 0.015 });
        b.box(0.06, 0.1, 0.28, p.body, { pos: [0, 0.03, -0.24], r: 0.03 });
        b.box(0.05, 0.1, 0.06, p.grip, { pos: [0, -0.02, 0.3], r: 0.015 });
        wrapDecor(b, wrap, 0.3, 0.05, 0.07);
      }));
      m.cylinder = part((b) => {
        b.cyl(0.1, 0.1, 0.16, p.dark, { rot: [Math.PI / 2, 0, 0], seg: 12 });
        for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; b.cyl(0.028, 0.028, 0.165, '#5d7a3a', { pos: [Math.cos(a) * 0.06, Math.sin(a) * 0.06, 0], rot: [Math.PI / 2, 0, 0], seg: 8 }); }
      }, 0, 0.07, 0.16);
      root.add(m.cylinder);
      muzzleZ = 0.6; muzzleY = 0.09; foregrip = [0, -0.02, 0.3];
      break;
    }
    // ------------------------------------------------ Spezial
    case 'sp_prisma': {
      root.add(part((b) => {
        b.box(0.08, 0.12, 0.36, '#eef2f5', { pos: [0, 0.07, 0.1], r: 0.04 });
        b.box(0.05, 0.13, 0.065, p.grip, { pos: [0, -0.05, -0.02], rot: [-0.25, 0, 0], r: 0.015 });
        for (let i = 0; i < 3; i++) b.torus(0.05 - i * 0.008, 0.008, p.glow, { pos: [0, 0.08, 0.35 + i * 0.06], seg: 16, mat: 'glow' });
        b.cyl(0.02, 0.03, 0.2, '#c4ccd3', { pos: [0, 0.08, 0.4], rot: [Math.PI / 2, 0, 0], seg: 10 });
        b.box(0.06, 0.08, 0.2, '#eef2f5', { pos: [0, 0.05, -0.2], r: 0.035 });
        b.box(0.082, 0.02, 0.3, p.glow, { pos: [0, 0.135, 0.1], r: 0.006, mat: 'glow' });
      }));
      m.charge = new THREE.Mesh(new THREE.OctahedronGeometry(0.035, 0), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: new THREE.Color(p.glow), emissiveIntensity: 2 }));
      m.charge.position.set(0, 0.08, 0.52);
      root.add(m.charge);
      m.mag = part((b) => b.box(0.05, 0.08, 0.08, p.glow, { pos: [0, -0.04, 0], r: 0.015, mat: 'glow' }), 0, 0.0, 0.15);
      root.add(m.mag);
      muzzleZ = 0.55; muzzleY = 0.08; foregrip = [0, 0.02, 0.3];
      break;
    }
    case 'my_echolanze': {
      root.add(part((b) => {
        b.box(0.08, 0.12, 0.5, '#1d1530', { pos: [0, 0.07, 0.12], r: 0.035 });
        b.box(0.084, 0.03, 0.5, '#ffe14d', { pos: [0, 0.14, 0.12], r: 0.01, mat: 'metal' });
        // Zwei Schienen (Railgun)
        b.box(0.02, 0.05, 0.6, '#ffe14d', { pos: [0.035, 0.08, 0.6], r: 0.008, mat: 'metal' });
        b.box(0.02, 0.05, 0.6, '#ffe14d', { pos: [-0.035, 0.08, 0.6], r: 0.008, mat: 'metal' });
        for (let i = 0; i < 4; i++) b.torus(0.055, 0.007, '#b37bff', { pos: [0, 0.08, 0.4 + i * 0.13], seg: 16, mat: 'glow' });
        b.box(0.05, 0.13, 0.065, '#2a1f44', { pos: [0, -0.05, -0.02], rot: [-0.25, 0, 0], r: 0.015 });
        b.box(0.07, 0.11, 0.24, '#1d1530', { pos: [0, 0.05, -0.22], r: 0.035 });
        b.box(0.072, 0.02, 0.2, '#b37bff', { pos: [0, 0.1, -0.22], r: 0.005, mat: 'glow' });
        b.cyl(0.03, 0.03, 0.22, '#2a1f44', { pos: [0, 0.21, 0.1], rot: [Math.PI / 2, 0, 0], seg: 12 });
        b.cyl(0.028, 0.028, 0.004, '#b37bff', { pos: [0, 0.21, 0.211], rot: [Math.PI / 2, 0, 0], mat: 'glow' });
      }));
      m.charge = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 8), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xb37bff, emissiveIntensity: 2 }));
      m.charge.position.set(0, 0.08, 0.6);
      root.add(m.charge);
      m.mag = part((b) => b.box(0.05, 0.1, 0.09, '#b37bff', { pos: [0, -0.05, 0], r: 0.015, mat: 'glow' }), 0, 0.0, 0.18);
      root.add(m.mag);
      muzzleZ = 0.92; muzzleY = 0.08; foregrip = [0, 0.02, 0.38];
      break;
    }
    case 'my_sturmbringer': {
      root.add(part((b) => {
        b.box(0.08, 0.12, 0.46, '#2b3550', { pos: [0, 0.07, 0.13], r: 0.03 });
        b.box(0.084, 0.04, 0.46, '#ffe14d', { pos: [0, 0.145, 0.13], r: 0.012, mat: 'metal' });
        b.box(0.085, 0.09, 0.26, '#1a2238', { pos: [0, 0.06, 0.48], r: 0.025 });
        // Blitzspulen
        for (let i = 0; i < 3; i++) b.torus(0.05, 0.009, '#7ef0ff', { pos: [0, 0.07, 0.42 + i * 0.07], seg: 16, mat: 'glow' });
        b.cyl(0.016, 0.016, 0.24, '#c4ccd3', { pos: [0, 0.085, 0.72], rot: [Math.PI / 2, 0, 0], seg: 10 });
        b.cone(0.04, 0.08, '#ffe14d', { pos: [0, 0.085, 0.87], rot: [Math.PI / 2, 0, 0], seg: 6, mat: 'metal' });
        b.box(0.05, 0.13, 0.065, '#1a2238', { pos: [0, -0.05, -0.01], rot: [-0.25, 0, 0], r: 0.015 });
        b.box(0.065, 0.1, 0.26, '#2b3550', { pos: [0, 0.05, -0.21], r: 0.03 });
        b.box(0.07, 0.02, 0.2, '#7ef0ff', { pos: [0, 0.1, -0.21], r: 0.005, mat: 'glow' });
        b.box(0.05, 0.05, 0.1, '#1a2238', { pos: [0, 0.2, 0.08], r: 0.012 });
        b.box(0.03, 0.03, 0.005, '#7ef0ff', { pos: [0, 0.205, 0.13], mat: 'glow' });
      }));
      m.mag = part((b) => { b.box(0.05, 0.17, 0.08, '#1a2238', { pos: [0, -0.08, 0], rot: [0.2, 0, 0], r: 0.012 }); b.box(0.052, 0.1, 0.02, '#7ef0ff', { pos: [0, -0.08, 0.03], rot: [0.2, 0, 0], mat: 'glow' }); }, 0, 0.02, 0.17);
      root.add(m.mag);
      muzzleZ = 0.9; muzzleY = 0.085; foregrip = [0, 0.02, 0.48];
      break;
    }
    default: {
      root.add(part((b) => b.box(0.07, 0.1, 0.5, p.body, { pos: [0, 0.07, 0.2] })));
    }
  }
  // Seltenheits-Leuchtpunkt am Gehäuse (für alle Waffen gleiche Sprache)
  if (rarity >= Rarity.Rare) {
    root.add(part((b) => b.sphere(0.012, RARITIES[rarity].color, { mat: 'glow', w: 8, h: 6 }), 0.04, 0.09, 0.0));
  }
  const muzzle = marker(root, 0, muzzleY, muzzleZ, 'muzzle');
  const ej = marker(root, ...eject, 'eject');
  const fg = marker(root, ...foregrip, 'foregrip');
  return { root, muzzle, eject: ej, foregrip: fg, hold, ...m };
}

// ------------------------------------------------------------ Verbrauchsgegenstände & Wurfgegenstände
export function buildItemModel(id: string): THREE.Group {
  const b = new GeoBuilder();
  switch (id) {
    case 'c_verband':
      b.cyl(0.07, 0.07, 0.09, '#f2e6d0', { rot: [0, 0, Math.PI / 2], mat: 'cloth', seg: 14 });
      b.cyl(0.074, 0.074, 0.02, '#e23b3b', { rot: [0, 0, Math.PI / 2], seg: 14 });
      b.box(0.1, 0.012, 0.06, '#f2e6d0', { pos: [0, -0.07, 0.05], mat: 'cloth', r: 0.003 });
      break;
    case 'c_medkit':
      b.box(0.26, 0.18, 0.12, '#eef2f5', { r: 0.03 });
      b.box(0.1, 0.03, 0.125, '#e23b3b', { r: 0.008 });
      b.box(0.03, 0.1, 0.125, '#e23b3b', { r: 0.008 });
      b.torus(0.04, 0.012, '#3a3f45', { pos: [0, 0.11, 0], arc: Math.PI, seg: 10 });
      break;
    case 'c_schild_klein':
      b.sphere(0.06, '#5ab8ff', { pos: [0, 0.04, 0], mat: 'glass' });
      b.sphere(0.045, '#9fe0ff', { pos: [0, 0.04, 0], mat: 'glow' });
      b.cyl(0.02, 0.025, 0.04, '#3a3f45', { pos: [0, 0.11, 0] });
      break;
    case 'c_schild':
      b.cyl(0.06, 0.07, 0.16, '#2f7dff', { pos: [0, 0.08, 0], mat: 'glass', seg: 14 });
      b.cyl(0.05, 0.06, 0.13, '#7ec3ff', { pos: [0, 0.075, 0], mat: 'glow', seg: 14 });
      b.cyl(0.03, 0.03, 0.05, '#3a3f45', { pos: [0, 0.18, 0] });
      b.box(0.08, 0.03, 0.005, '#ffffff', { pos: [0, 0.08, 0.07] });
      break;
    case 'c_quellwasser':
      b.lathe([[0, 0], [0.06, 0.01], [0.075, 0.07], [0.06, 0.13], [0.025, 0.16], [0.025, 0.2], [0, 0.2]], '#7affd8', { mat: 'glass', seg: 16 });
      b.sphere(0.055, '#7affd8', { pos: [0, 0.07, 0], mat: 'glow' });
      b.cyl(0.03, 0.03, 0.03, '#8a5a32', { pos: [0, 0.21, 0], mat: 'wood' });
      break;
    case 'c_sprintkraut':
      for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; b.add(new THREE.SphereGeometry(0.05, 8, 6), '#b6ff4d', { pos: [Math.cos(a) * 0.04, 0.08, Math.sin(a) * 0.04], scale: [0.5, 1.6, 0.3], rot: [Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5] }); }
      b.cyl(0.012, 0.015, 0.08, '#4f8a3a', { pos: [0, 0.02, 0] });
      b.torus(0.03, 0.008, '#e23b3b', { pos: [0, 0.03, 0], rot: [Math.PI / 2, 0, 0], seg: 10 });
      break;
    case 't_splitter':
      b.sphere(0.06, '#5d7a3a', { pos: [0, 0.06, 0] });
      for (let i = 0; i < 3; i++) b.torus(0.06, 0.006, '#3f5a2a', { pos: [0, 0.03 + i * 0.03, 0], rot: [Math.PI / 2, 0, 0], seg: 12 });
      b.cyl(0.02, 0.02, 0.04, '#3a3f45', { pos: [0, 0.13, 0] });
      b.torus(0.018, 0.004, '#c4ccd3', { pos: [0.025, 0.15, 0], seg: 8 });
      break;
    case 't_rauch':
      b.cyl(0.05, 0.05, 0.14, '#c9c9c9', { pos: [0, 0.07, 0], seg: 12 });
      b.cyl(0.052, 0.052, 0.03, '#3a3f45', { pos: [0, 0.13, 0], seg: 12 });
      b.box(0.06, 0.03, 0.005, '#ff9a3d', { pos: [0, 0.07, 0.05] });
      break;
    case 't_impuls':
      b.sphere(0.06, '#2a2d43', { pos: [0, 0.06, 0] });
      b.torus(0.065, 0.01, '#5af2ff', { pos: [0, 0.06, 0], rot: [Math.PI / 2, 0, 0], mat: 'glow', seg: 14 });
      b.torus(0.065, 0.01, '#5af2ff', { pos: [0, 0.06, 0], mat: 'glow', seg: 14 });
      break;
    default:
      b.box(0.1, 0.1, 0.1, '#ffffff');
  }
  return b.build({ castShadow: true });
}

export function buildAmmoModel(color: string): THREE.Group {
  const b = new GeoBuilder();
  b.box(0.3, 0.16, 0.2, '#5a6340', { pos: [0, 0.08, 0], r: 0.02 });
  b.box(0.31, 0.04, 0.21, color, { pos: [0, 0.12, 0], r: 0.01 });
  for (let i = 0; i < 3; i++) b.cyl(0.018, 0.018, 0.08, '#d8b45a', { pos: [-0.06 + i * 0.06, 0.2, 0], seg: 8, mat: 'metal' });
  return b.build({ castShadow: true });
}
