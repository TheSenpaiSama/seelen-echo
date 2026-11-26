// Loot-Tabellen. Jede Quelle hat eigene Chancen – Truhen sind besser als Bodenloot,
// seltene Truhen und Versorgungslieferungen sind deutlich besser. Siehe docs/LOOT.md.
import { Rng } from '../core/math';
import { Rarity } from './rarity';
import { WEAPONS, type AmmoType, type WeaponDef } from './weapons';
import { CONSUMABLES, THROWABLES, AMMO_PICKUP } from './items';

export type LootItem =
  | { type: 'weapon'; id: string; rarity: Rarity; ammoInMag?: number }
  | { type: 'consumable'; id: string; count: number }
  | { type: 'throwable'; id: string; count: number }
  | { type: 'ammo'; ammo: AmmoType; count: number };

export type LootSource = 'floor' | 'chest' | 'rareChest' | 'ammoBox' | 'supply' | 'vault';

/** Gewichte der Seltenheit je Quelle [Gew, Ungew, Selten, Episch, Legendär, Mythisch] */
export const RARITY_WEIGHTS: Record<LootSource, readonly number[]> = {
  floor:     [42, 32, 17, 7, 2, 0.05],
  chest:     [24, 32, 26, 13, 4.6, 0.25],
  rareChest: [0, 10, 34, 34, 19, 3],
  ammoBox:   [1, 0, 0, 0, 0, 0],
  supply:    [0, 0, 10, 40, 42, 8],
  vault:     [0, 0, 0, 35, 55, 10],
};

function rollRarity(rng: Rng, src: LootSource): Rarity {
  const w = RARITY_WEIGHTS[src];
  return rng.weighted(w.map((x, i) => ({ w: x, v: i as Rarity })));
}

/** Wählt eine Waffe, die in der gewürfelten Seltenheit existiert; fällt sonst auf die nächstniedrigere zurück. */
export function rollWeapon(rng: Rng, src: LootSource): { def: WeaponDef; rarity: Rarity } {
  let r = rollRarity(rng, src);
  for (; r >= 0; r--) {
    const pool = WEAPONS.filter((w) => w.rarities.includes(r));
    if (pool.length) {
      const def = rng.weighted(pool.map((w) => ({ w: w.lootWeight, v: w })));
      return { def, rarity: r };
    }
  }
  return { def: WEAPONS[0], rarity: Rarity.Common };
}

export function ammoFor(ammo: AmmoType, mul = 1): LootItem {
  return { type: 'ammo', ammo, count: Math.max(1, Math.round(AMMO_PICKUP[ammo] * mul)) };
}

function rollConsumable(rng: Rng, src: LootSource): LootItem {
  const boost = src === 'supply' || src === 'rareChest' || src === 'vault';
  const c = rng.weighted(CONSUMABLES.map((c) => ({ w: c.rarity <= 1 ? (boost ? 4 : 10) : c.rarity === 2 ? 5 : boost ? 4 : 1.5, v: c })));
  const count = c.id === 'c_verband' ? 5 : c.id === 'c_schild_klein' ? 3 : 1;
  return { type: 'consumable', id: c.id, count };
}
function rollThrowable(rng: Rng): LootItem {
  const t = rng.weighted(THROWABLES.map((t) => ({ w: t.effect === 'frag' ? 6 : t.effect === 'smoke' ? 4 : 2, v: t })));
  return { type: 'throwable', id: t.id, count: t.effect === 'frag' ? 2 : 1 };
}

/** Würfelt den Inhalt einer Lootquelle. */
export function rollLoot(rng: Rng, src: LootSource): LootItem[] {
  const out: LootItem[] = [];
  const weaponWithAmmo = (n = 1) => {
    for (let i = 0; i < n; i++) {
      const w = rollWeapon(rng, src);
      out.push({ type: 'weapon', id: w.def.id, rarity: w.rarity });
      out.push(ammoFor(w.def.ammo, src === 'floor' ? 1 : 1.5));
    }
  };
  switch (src) {
    case 'floor': {
      const r = rng.next();
      if (r < 0.45) weaponWithAmmo();
      else if (r < 0.7) out.push(rollConsumable(rng, src));
      else if (r < 0.82) out.push(rollThrowable(rng));
      else out.push(ammoFor(rng.pick(['light', 'medium', 'heavy', 'shells'] as AmmoType[])));
      break;
    }
    case 'chest':
      weaponWithAmmo();
      out.push(rng.chance(0.7) ? rollConsumable(rng, src) : rollThrowable(rng));
      if (rng.chance(0.35)) out.push(rollConsumable(rng, src));
      break;
    case 'rareChest':
      weaponWithAmmo();
      out.push(rollConsumable(rng, src), rollConsumable(rng, src));
      if (rng.chance(0.5)) out.push(rollThrowable(rng));
      break;
    case 'ammoBox':
      out.push(ammoFor(rng.pick(['light', 'medium', 'heavy', 'shells'] as AmmoType[]), 1.5));
      out.push(ammoFor(rng.pick(['light', 'medium', 'heavy', 'shells', 'rockets', 'energy'] as AmmoType[])));
      if (rng.chance(0.2)) out.push(rollThrowable(rng));
      break;
    case 'supply':
    case 'vault':
      weaponWithAmmo(src === 'vault' ? 2 : 1);
      out.push(rollConsumable(rng, src), rollConsumable(rng, src));
      out.push(rollThrowable(rng));
      break;
  }
  return out;
}
