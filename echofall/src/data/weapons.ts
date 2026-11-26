// Waffendefinitionen. Basiswerte gelten für "Gewöhnlich" bzw. die niedrigste verfügbare Seltenheit;
// die Seltenheit skaliert die Werte über RARITIES (siehe rarity.ts) – siehe getWeaponStats().
import { Rarity, RARITIES } from './rarity';

export type WeaponCategory = 'ar' | 'smg' | 'shotgun' | 'sniper' | 'dmr' | 'pistol' | 'lmg' | 'explosive' | 'special';
export type AmmoType = 'light' | 'medium' | 'heavy' | 'shells' | 'rockets' | 'energy';

export const CATEGORY_NAMES: Record<WeaponCategory, string> = {
  ar: 'Sturmgewehr', smg: 'Maschinenpistole', shotgun: 'Schrotflinte', sniper: 'Scharfschützengewehr',
  dmr: 'Präzisionsgewehr', pistol: 'Pistole', lmg: 'Leichtes MG', explosive: 'Sprengwaffe', special: 'Spezialwaffe',
};
export const AMMO_NAMES: Record<AmmoType, string> = {
  light: 'Leichte Munition', medium: 'Mittlere Munition', heavy: 'Schwere Munition', shells: 'Schrotpatronen', rockets: 'Raketen', energy: 'Echo-Zellen',
};
export const AMMO_COLORS: Record<AmmoType, string> = {
  light: '#9fd3ff', medium: '#ffd27a', heavy: '#ff8a7a', shells: '#ff6b6b', rockets: '#c8ff7a', energy: '#d59bff',
};
export const AMMO_MAX: Record<AmmoType, number> = { light: 360, medium: 300, heavy: 60, shells: 60, rockets: 12, energy: 60 };

export type FireMode = 'auto' | 'semi' | 'burst' | 'pump' | 'bolt' | 'charge';

export interface ProjectileDef {
  speed: number;        // m/s
  gravity: number;      // m/s²
  explosive?: { radius: number; damage: number; selfDamage: number };
  bounces?: number;     // Granaten: Anzahl Abpraller
  fuse?: number;        // Zünder (s)
  visual: 'bullet' | 'rocket' | 'grenade' | 'orb';
}

export interface WeaponDef {
  id: string;
  name: string;
  category: WeaponCategory;
  flavor: string;
  rarities: readonly Rarity[];
  ammo: AmmoType;
  fireMode: FireMode;
  damage: number;            // pro Kugel/Pellet
  headMul: number;
  fireRate: number;          // Schüsse pro Sekunde
  burstCount?: number;
  burstInterval?: number;
  pellets?: number;
  mag: number;
  reloadTime: number;
  /** Shell-by-shell-Nachladen (Pump-Schrotflinte). */
  reloadPerShell?: number;
  equipTime: number;
  spreadHip: number;         // Grad
  spreadAds: number;
  spreadMoveMul: number;
  bloomPerShot: number;      // Grad
  bloomMax: number;
  bloomRecover: number;      // Grad/s
  recoilPitch: number;       // Grad pro Schuss
  recoilYaw: number;         // max. seitliche Abweichung
  falloffStart: number;      // m
  falloffEnd: number;
  falloffMin: number;        // Schadensfaktor am Ende
  range: number;
  adsFov: number;            // FOV beim Zielen
  scope?: boolean;           // Zielfernrohr-Overlay
  adsMoveMul: number;
  moveMul: number;           // Bewegungstempo mit Waffe in der Hand
  projectile?: ProjectileDef;
  chargeTime?: number;
  pierce?: number;           // durchschlägt n Ziele
  chain?: { jumps: number; radius: number; damage: number };
  /** Klangprofil für den Synthesizer */
  sound: { body: number; crack: number; tail: number; pitch: number; noise: number; boom: number };
  shell: 'small' | 'rifle' | 'shotgun' | 'none';
  /** Wie oft die Waffe im Loot auftaucht (relativ innerhalb ihrer Seltenheit). */
  lootWeight: number;
}

const W = (d: WeaponDef) => d;

export const WEAPONS: readonly WeaponDef[] = [
  // ---------- Sturmgewehre ----------
  W({ id: 'ar_fernwind', name: 'Fernwind AR', category: 'ar', flavor: 'Verlässlich, ausgewogen, ehrlich.', rarities: [0, 1, 2, 3, 4], ammo: 'medium', fireMode: 'auto',
    damage: 30, headMul: 1.5, fireRate: 5.5, mag: 30, reloadTime: 2.3, equipTime: 0.45, spreadHip: 3.2, spreadAds: 0.6, spreadMoveMul: 1.6,
    bloomPerShot: 0.35, bloomMax: 3.5, bloomRecover: 7, recoilPitch: 0.55, recoilYaw: 0.3, falloffStart: 40, falloffEnd: 140, falloffMin: 0.7, range: 260,
    adsFov: 52, adsMoveMul: 0.6, moveMul: 0.96, sound: { body: 0.8, crack: 0.7, tail: 0.6, pitch: 1, noise: 0.6, boom: 0.4 }, shell: 'rifle', lootWeight: 10 }),
  W({ id: 'ar_brecher', name: 'Brecher-Karabiner', category: 'ar', flavor: 'Drei Schuss, ein Statement.', rarities: [1, 2, 3, 4], ammo: 'medium', fireMode: 'burst', burstCount: 3, burstInterval: 0.07,
    damage: 27, headMul: 1.6, fireRate: 2.2, mag: 27, reloadTime: 2.6, equipTime: 0.5, spreadHip: 3.4, spreadAds: 0.35, spreadMoveMul: 1.5,
    bloomPerShot: 0.25, bloomMax: 2.5, bloomRecover: 8, recoilPitch: 0.45, recoilYaw: 0.2, falloffStart: 50, falloffEnd: 160, falloffMin: 0.75, range: 280,
    adsFov: 46, adsMoveMul: 0.55, moveMul: 0.95, sound: { body: 0.9, crack: 0.8, tail: 0.7, pitch: 0.9, noise: 0.5, boom: 0.5 }, shell: 'rifle', lootWeight: 7 }),
  W({ id: 'ar_kolibri', name: 'Kolibri AR', category: 'ar', flavor: 'Schnell, nervös, gefährlich auf mittlere Distanz.', rarities: [2, 3, 4], ammo: 'medium', fireMode: 'auto',
    damage: 23, headMul: 1.5, fireRate: 8.0, mag: 35, reloadTime: 2.1, equipTime: 0.4, spreadHip: 3.6, spreadAds: 0.9, spreadMoveMul: 1.6,
    bloomPerShot: 0.3, bloomMax: 4, bloomRecover: 6, recoilPitch: 0.42, recoilYaw: 0.45, falloffStart: 30, falloffEnd: 110, falloffMin: 0.65, range: 220,
    adsFov: 54, adsMoveMul: 0.65, moveMul: 0.97, sound: { body: 0.6, crack: 0.9, tail: 0.5, pitch: 1.25, noise: 0.7, boom: 0.3 }, shell: 'rifle', lootWeight: 6 }),
  // ---------- Maschinenpistolen ----------
  W({ id: 'smg_wespe', name: 'Wespe', category: 'smg', flavor: 'Summt. Sticht. Oft.', rarities: [0, 1, 2, 3], ammo: 'light', fireMode: 'auto',
    damage: 17, headMul: 1.5, fireRate: 13, mag: 30, reloadTime: 1.9, equipTime: 0.3, spreadHip: 3.0, spreadAds: 1.6, spreadMoveMul: 1.15,
    bloomPerShot: 0.18, bloomMax: 3, bloomRecover: 9, recoilPitch: 0.3, recoilYaw: 0.4, falloffStart: 15, falloffEnd: 60, falloffMin: 0.55, range: 120,
    adsFov: 62, adsMoveMul: 0.85, moveMul: 1.04, sound: { body: 0.45, crack: 0.8, tail: 0.35, pitch: 1.5, noise: 0.8, boom: 0.15 }, shell: 'small', lootWeight: 10 }),
  W({ id: 'smg_daemmer', name: 'Dämmer-SMG', category: 'smg', flavor: 'Schallgedämpft. Leise heißt nicht harmlos.', rarities: [2, 3, 4], ammo: 'light', fireMode: 'auto',
    damage: 21, headMul: 1.6, fireRate: 9.5, mag: 28, reloadTime: 2.0, equipTime: 0.3, spreadHip: 2.6, spreadAds: 1.2, spreadMoveMul: 1.1,
    bloomPerShot: 0.16, bloomMax: 2.6, bloomRecover: 9, recoilPitch: 0.26, recoilYaw: 0.3, falloffStart: 18, falloffEnd: 70, falloffMin: 0.55, range: 130,
    adsFov: 60, adsMoveMul: 0.85, moveMul: 1.04, sound: { body: 0.2, crack: 0.25, tail: 0.15, pitch: 1.1, noise: 0.9, boom: 0.05 }, shell: 'small', lootWeight: 6 }),
  // ---------- Schrotflinten ----------
  W({ id: 'sg_donner', name: 'Donnerbüchse', category: 'shotgun', flavor: 'Ein Pump. Ein Problem weniger.', rarities: [0, 1, 2, 3, 4], ammo: 'shells', fireMode: 'pump',
    damage: 11, pellets: 10, headMul: 1.75, fireRate: 1.05, mag: 5, reloadTime: 0.55, reloadPerShell: 0.55, equipTime: 0.5, spreadHip: 6.5, spreadAds: 5.2, spreadMoveMul: 1.05,
    bloomPerShot: 0, bloomMax: 0, bloomRecover: 0, recoilPitch: 3.2, recoilYaw: 0.6, falloffStart: 6, falloffEnd: 28, falloffMin: 0.3, range: 45,
    adsFov: 64, adsMoveMul: 0.75, moveMul: 0.98, sound: { body: 1.2, crack: 0.6, tail: 0.9, pitch: 0.65, noise: 0.7, boom: 0.9 }, shell: 'shotgun', lootWeight: 10 }),
  W({ id: 'sg_taktik', name: 'Taktik-Repetierer', category: 'shotgun', flavor: 'Weniger Wumms, mehr Rhythmus.', rarities: [1, 2, 3, 4], ammo: 'shells', fireMode: 'semi',
    damage: 7.5, pellets: 10, headMul: 1.6, fireRate: 2.1, mag: 8, reloadTime: 4.2, equipTime: 0.45, spreadHip: 6.0, spreadAds: 4.8, spreadMoveMul: 1.05,
    bloomPerShot: 0.6, bloomMax: 2, bloomRecover: 4, recoilPitch: 2.0, recoilYaw: 0.5, falloffStart: 6, falloffEnd: 24, falloffMin: 0.35, range: 40,
    adsFov: 64, adsMoveMul: 0.8, moveMul: 0.99, sound: { body: 0.9, crack: 0.7, tail: 0.6, pitch: 0.8, noise: 0.7, boom: 0.6 }, shell: 'shotgun', lootWeight: 7 }),
  W({ id: 'sg_hagel', name: 'Hagel-Doppelflinte', category: 'shotgun', flavor: 'Zwei Läufe. Zwei Chancen.', rarities: [2, 3, 4], ammo: 'shells', fireMode: 'semi',
    damage: 9.5, pellets: 12, headMul: 1.5, fireRate: 3.2, mag: 2, reloadTime: 2.4, equipTime: 0.4, spreadHip: 8.0, spreadAds: 6.6, spreadMoveMul: 1.0,
    bloomPerShot: 0, bloomMax: 0, bloomRecover: 0, recoilPitch: 4.0, recoilYaw: 1.0, falloffStart: 4, falloffEnd: 18, falloffMin: 0.25, range: 30,
    adsFov: 66, adsMoveMul: 0.8, moveMul: 1.0, sound: { body: 1.3, crack: 0.5, tail: 1.0, pitch: 0.55, noise: 0.6, boom: 1.0 }, shell: 'shotgun', lootWeight: 5 }),
  // ---------- Scharfschützengewehre ----------
  W({ id: 'sn_sternenfalke', name: 'Sternenfalke', category: 'sniper', flavor: 'Repetierer. Geduld wird belohnt.', rarities: [2, 3, 4], ammo: 'heavy', fireMode: 'bolt',
    damage: 105, headMul: 2.5, fireRate: 0.65, mag: 4, reloadTime: 2.8, equipTime: 0.6, spreadHip: 7, spreadAds: 0.0, spreadMoveMul: 1.5,
    bloomPerShot: 0, bloomMax: 0, bloomRecover: 0, recoilPitch: 5.5, recoilYaw: 1, falloffStart: 400, falloffEnd: 600, falloffMin: 1, range: 700,
    adsFov: 14, scope: true, adsMoveMul: 0.35, moveMul: 0.92, projectile: { speed: 420, gravity: 9, visual: 'bullet' },
    sound: { body: 1.4, crack: 1.3, tail: 1.6, pitch: 0.7, noise: 0.5, boom: 1.0 }, shell: 'rifle', lootWeight: 5 }),
  W({ id: 'sn_halbmond', name: 'Halbmond', category: 'sniper', flavor: 'Halbautomatisch. Druck ohne Pause.', rarities: [1, 2, 3, 4], ammo: 'heavy', fireMode: 'semi',
    damage: 68, headMul: 2.0, fireRate: 1.4, mag: 6, reloadTime: 2.7, equipTime: 0.55, spreadHip: 6, spreadAds: 0.15, spreadMoveMul: 1.5,
    bloomPerShot: 0.3, bloomMax: 1, bloomRecover: 3, recoilPitch: 3.5, recoilYaw: 0.8, falloffStart: 250, falloffEnd: 500, falloffMin: 0.9, range: 600,
    adsFov: 20, scope: true, adsMoveMul: 0.4, moveMul: 0.93, projectile: { speed: 360, gravity: 9, visual: 'bullet' },
    sound: { body: 1.2, crack: 1.1, tail: 1.3, pitch: 0.8, noise: 0.5, boom: 0.8 }, shell: 'rifle', lootWeight: 5 }),
  // ---------- Präzisionsgewehr ----------
  W({ id: 'dmr_waechter', name: 'Wächter DMR', category: 'dmr', flavor: 'Der Blick vom Turm.', rarities: [1, 2, 3, 4], ammo: 'heavy', fireMode: 'semi',
    damage: 44, headMul: 1.75, fireRate: 3.2, mag: 12, reloadTime: 2.5, equipTime: 0.5, spreadHip: 4, spreadAds: 0.15, spreadMoveMul: 1.6,
    bloomPerShot: 0.4, bloomMax: 2, bloomRecover: 5, recoilPitch: 1.6, recoilYaw: 0.4, falloffStart: 120, falloffEnd: 300, falloffMin: 0.8, range: 400,
    adsFov: 34, scope: false, adsMoveMul: 0.5, moveMul: 0.95, sound: { body: 1.0, crack: 1.1, tail: 0.9, pitch: 0.85, noise: 0.5, boom: 0.6 }, shell: 'rifle', lootWeight: 6 }),
  // ---------- Pistolen ----------
  W({ id: 'pi_spatz', name: 'Spatz', category: 'pistol', flavor: 'Klein, flink, unterschätzt.', rarities: [0, 1, 2, 3], ammo: 'light', fireMode: 'semi',
    damage: 25, headMul: 1.8, fireRate: 6.5, mag: 16, reloadTime: 1.4, equipTime: 0.2, spreadHip: 2.2, spreadAds: 0.8, spreadMoveMul: 1.2,
    bloomPerShot: 0.5, bloomMax: 3, bloomRecover: 8, recoilPitch: 0.9, recoilYaw: 0.3, falloffStart: 20, falloffEnd: 70, falloffMin: 0.6, range: 120,
    adsFov: 62, adsMoveMul: 0.85, moveMul: 1.05, sound: { body: 0.5, crack: 0.9, tail: 0.4, pitch: 1.35, noise: 0.6, boom: 0.2 }, shell: 'small', lootWeight: 9 }),
  W({ id: 'pi_mond', name: 'Mondrevolver', category: 'pistol', flavor: 'Sechs Kammern. Jede zählt.', rarities: [2, 3, 4], ammo: 'heavy', fireMode: 'semi',
    damage: 58, headMul: 2.0, fireRate: 1.6, mag: 6, reloadTime: 2.2, equipTime: 0.35, spreadHip: 2.0, spreadAds: 0.3, spreadMoveMul: 1.3,
    bloomPerShot: 1.2, bloomMax: 3, bloomRecover: 4, recoilPitch: 4.5, recoilYaw: 0.9, falloffStart: 30, falloffEnd: 100, falloffMin: 0.6, range: 160,
    adsFov: 54, adsMoveMul: 0.8, moveMul: 1.03, sound: { body: 1.1, crack: 1.0, tail: 1.0, pitch: 0.75, noise: 0.5, boom: 0.7 }, shell: 'none', lootWeight: 5 }),
  // ---------- LMG ----------
  W({ id: 'lmg_lawine', name: 'Lawine', category: 'lmg', flavor: 'Wenn Deckung zu Staub wird.', rarities: [1, 2, 3, 4], ammo: 'medium', fireMode: 'auto',
    damage: 24, headMul: 1.4, fireRate: 9, mag: 80, reloadTime: 4.8, equipTime: 0.8, spreadHip: 4.5, spreadAds: 1.6, spreadMoveMul: 1.7,
    bloomPerShot: 0.12, bloomMax: 2.4, bloomRecover: 4, recoilPitch: 0.4, recoilYaw: 0.4, falloffStart: 35, falloffEnd: 120, falloffMin: 0.65, range: 230,
    adsFov: 54, adsMoveMul: 0.45, moveMul: 0.88, sound: { body: 1.0, crack: 0.8, tail: 0.8, pitch: 0.85, noise: 0.6, boom: 0.6 }, shell: 'rifle', lootWeight: 5 }),
  // ---------- Sprengwaffen ----------
  W({ id: 'ex_feuerwerk', name: 'Feuerwerk-Werfer', category: 'explosive', flavor: 'Für besondere Anlässe.', rarities: [3, 4], ammo: 'rockets', fireMode: 'semi',
    damage: 0, headMul: 1, fireRate: 0.8, mag: 1, reloadTime: 2.9, equipTime: 0.7, spreadHip: 1.5, spreadAds: 0.2, spreadMoveMul: 1.2,
    bloomPerShot: 0, bloomMax: 0, bloomRecover: 0, recoilPitch: 4, recoilYaw: 0.5, falloffStart: 999, falloffEnd: 1000, falloffMin: 1, range: 400,
    adsFov: 50, adsMoveMul: 0.6, moveMul: 0.9, projectile: { speed: 55, gravity: 0.5, visual: 'rocket', explosive: { radius: 6, damage: 105, selfDamage: 0.5 } },
    sound: { body: 0.9, crack: 0.2, tail: 1.2, pitch: 0.5, noise: 1, boom: 0.8 }, shell: 'none', lootWeight: 3 }),
  W({ id: 'ex_pocher', name: 'Pochender Granatwerfer', category: 'explosive', flavor: 'Klopf, klopf – boom.', rarities: [2, 3, 4], ammo: 'rockets', fireMode: 'semi',
    damage: 0, headMul: 1, fireRate: 1.4, mag: 6, reloadTime: 3.2, equipTime: 0.6, spreadHip: 1.5, spreadAds: 0.5, spreadMoveMul: 1.2,
    bloomPerShot: 0, bloomMax: 0, bloomRecover: 0, recoilPitch: 2.5, recoilYaw: 0.5, falloffStart: 999, falloffEnd: 1000, falloffMin: 1, range: 200,
    adsFov: 54, adsMoveMul: 0.6, moveMul: 0.92, projectile: { speed: 32, gravity: 16, visual: 'grenade', bounces: 3, fuse: 1.6, explosive: { radius: 5, damage: 75, selfDamage: 0.5 } },
    sound: { body: 0.7, crack: 0.1, tail: 0.5, pitch: 0.7, noise: 0.4, boom: 0.4 }, shell: 'none', lootWeight: 3 }),
  // ---------- Spezial / Mythisch ----------
  W({ id: 'sp_prisma', name: 'Prisma-Werfer', category: 'special', flavor: 'Experimentell. Lichtkugeln prallen von Wänden ab.', rarities: [3, 4], ammo: 'energy', fireMode: 'auto',
    damage: 32, headMul: 1.0, fireRate: 3.2, mag: 12, reloadTime: 2.4, equipTime: 0.5, spreadHip: 1.8, spreadAds: 0.8, spreadMoveMul: 1.2,
    bloomPerShot: 0.2, bloomMax: 2, bloomRecover: 5, recoilPitch: 0.8, recoilYaw: 0.3, falloffStart: 999, falloffEnd: 1000, falloffMin: 1, range: 160,
    adsFov: 56, adsMoveMul: 0.7, moveMul: 0.97, projectile: { speed: 70, gravity: 0, visual: 'orb', bounces: 3 },
    sound: { body: 0.3, crack: 0.2, tail: 0.6, pitch: 1.8, noise: 0.2, boom: 0.1 }, shell: 'none', lootWeight: 2 }),
  W({ id: 'my_echolanze', name: 'Echo-Lanze', category: 'special', flavor: 'MYTHISCH – Aufladen, loslassen. Durchschlägt alles Lebendige.', rarities: [5], ammo: 'energy', fireMode: 'charge',
    damage: 115, headMul: 1.5, fireRate: 0.9, mag: 4, reloadTime: 2.6, equipTime: 0.6, spreadHip: 0.6, spreadAds: 0.0, spreadMoveMul: 1.2, chargeTime: 0.7, pierce: 4,
    bloomPerShot: 0, bloomMax: 0, bloomRecover: 0, recoilPitch: 3.5, recoilYaw: 0.5, falloffStart: 999, falloffEnd: 1000, falloffMin: 1, range: 600,
    adsFov: 26, scope: false, adsMoveMul: 0.5, moveMul: 0.95, sound: { body: 0.6, crack: 0.4, tail: 1.5, pitch: 2.2, noise: 0.2, boom: 0.6 }, shell: 'none', lootWeight: 1 }),
  W({ id: 'my_sturmbringer', name: 'Sturmbringer', category: 'special', flavor: 'MYTHISCH – Jeder Treffer springt als Blitz auf nahe Gegner über.', rarities: [5], ammo: 'medium', fireMode: 'auto',
    damage: 31, headMul: 1.5, fireRate: 7, mag: 40, reloadTime: 2.0, equipTime: 0.4, spreadHip: 2.8, spreadAds: 0.5, spreadMoveMul: 1.4, chain: { jumps: 2, radius: 9, damage: 12 },
    bloomPerShot: 0.25, bloomMax: 3, bloomRecover: 8, recoilPitch: 0.45, recoilYaw: 0.25, falloffStart: 50, falloffEnd: 160, falloffMin: 0.75, range: 260,
    adsFov: 48, adsMoveMul: 0.65, moveMul: 0.98, sound: { body: 0.9, crack: 1.0, tail: 0.9, pitch: 1.05, noise: 0.4, boom: 0.5 }, shell: 'rifle', lootWeight: 1 }),
];

export const WEAPON_BY_ID = new Map(WEAPONS.map((w) => [w.id, w]));
export const getWeapon = (id: string) => {
  const w = WEAPON_BY_ID.get(id);
  if (!w) throw new Error(`Unbekannte Waffe ${id}`);
  return w;
};

export interface WeaponStats {
  damage: number;
  /** Flächenschaden für Sprengwaffen (skaliert ebenfalls mit der Seltenheit) */
  explosive: number; reloadTime: number; spreadHip: number; spreadAds: number; recoilPitch: number; recoilYaw: number; mag: number; fireRate: number;
}

/** Effektive Werte einer Waffe abhängig von ihrer Seltenheit, relativ zur niedrigsten verfügbaren Stufe. */
export function getWeaponStats(def: WeaponDef, rarity: Rarity): WeaponStats {
  const base = RARITIES[def.rarities[0]];
  const r = RARITIES[rarity];
  const rel = (k: 'damage' | 'reload' | 'spread' | 'recoil' | 'mag') => r[k] / base[k];
  return {
    damage: def.damage * rel('damage'),
    explosive: (def.projectile?.explosive?.damage ?? 0) * rel('damage'),
    reloadTime: def.reloadTime * rel('reload'),
    spreadHip: def.spreadHip * rel('spread'),
    spreadAds: def.spreadAds * rel('spread'),
    recoilPitch: def.recoilPitch * rel('recoil'),
    recoilYaw: def.recoilYaw * rel('recoil'),
    mag: def.mag <= 2 ? def.mag : Math.round(def.mag * rel('mag')),
    fireRate: def.fireRate,
  };
}

/** Grobe Schaden-pro-Sekunde-Kennzahl für UI-Vergleiche und Bot-Waffenwahl. */
export function weaponDps(def: WeaponDef, rarity: Rarity): number {
  const s = getWeaponStats(def, rarity);
  const pellets = def.pellets ?? 1;
  const perShot = def.projectile?.explosive ? s.explosive : s.damage * pellets;
  const burst = def.burstCount ?? 1;
  const cycle = s.mag / (def.fireRate * burst) + s.reloadTime;
  return (perShot * s.mag) / cycle;
}
