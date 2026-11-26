import { describe, it, expect } from 'vitest';
import { Inventory } from '../src/entities/inventory';
import { rollLoot, RARITY_WEIGHTS, type LootSource } from '../src/data/loot';
import { WEAPONS, getWeaponStats, AMMO_MAX } from '../src/data/weapons';
import { RARITIES, Rarity } from '../src/data/rarity';
import { Rng } from '../src/core/math';
import { Storm, STORM_PHASES } from '../src/match/storm';
import { Heightfield } from '../src/world/heightfield';
import { ProfileStore } from '../src/core/profile';
import { PASS_REWARDS, SEASON } from '../src/data/progression';
import { ALL_COSMETICS, COSMETIC_BY_ID } from '../src/data/cosmetics';

describe('Inventar', () => {
  it('nimmt Waffen in freie Slots und wählt die erste aus', () => {
    const inv = new Inventory();
    inv.pickup({ type: 'weapon', id: 'ar_fernwind', rarity: Rarity.Rare });
    expect(inv.slots[0]?.kind).toBe('weapon');
    expect(inv.selected).toBe(0);
    expect(inv.slots[0]?.kind === 'weapon' && inv.slots[0].ammo).toBe(getWeaponStats(WEAPONS[0], Rarity.Rare).mag);
  });
  it('stapelt Verbrauchsgegenstände bis zur Obergrenze', () => {
    const inv = new Inventory();
    inv.pickup({ type: 'consumable', id: 'c_verband', count: 10 });
    inv.pickup({ type: 'consumable', id: 'c_verband', count: 10 });
    const stacks = inv.slots.filter((s) => s?.kind === 'consumable');
    expect(stacks.length).toBe(2);
    expect(stacks[0]?.kind === 'consumable' && stacks[0].count).toBe(15);
    expect(stacks[1]?.kind === 'consumable' && stacks[1].count).toBe(5);
  });
  it('tauscht bei vollem Inventar den ausgewählten Slot und gibt den alten Gegenstand zurück', () => {
    const inv = new Inventory();
    for (const id of ['ar_fernwind', 'smg_wespe', 'sg_donner', 'pi_spatz', 'dmr_waechter']) inv.pickup({ type: 'weapon', id, rarity: Rarity.Uncommon });
    inv.selected = 2;
    const r = inv.pickup({ type: 'weapon', id: 'lmg_lawine', rarity: Rarity.Epic });
    expect(r.taken).toBe(true);
    expect(r.dropped[0]).toMatchObject({ type: 'weapon', id: 'sg_donner' });
    expect(inv.slots[2]).toMatchObject({ id: 'lmg_lawine' });
  });
  it('begrenzt Munition und lässt den Rest liegen', () => {
    const inv = new Inventory();
    inv.ammo.heavy = AMMO_MAX.heavy - 2;
    const r = inv.pickup({ type: 'ammo', ammo: 'heavy', count: 6 });
    expect(inv.ammo.heavy).toBe(AMMO_MAX.heavy);
    expect(r.leftover).toMatchObject({ type: 'ammo', count: 4 });
  });
  it('Umsortieren hält die Auswahl auf dem Gegenstand', () => {
    const inv = new Inventory();
    inv.pickup({ type: 'weapon', id: 'ar_fernwind', rarity: 0 });
    inv.pickup({ type: 'consumable', id: 'c_medkit', count: 1 });
    inv.selected = 0;
    inv.swap(0, 3);
    expect(inv.selected).toBe(3);
    expect(inv.slots[3]).toMatchObject({ id: 'ar_fernwind' });
  });
});

describe('Waffen & Seltenheit', () => {
  it('jede Waffe verbessert sich monoton mit der Seltenheit', () => {
    for (const w of WEAPONS) {
      for (let i = 1; i < w.rarities.length; i++) {
        const a = getWeaponStats(w, w.rarities[i - 1]), b = getWeaponStats(w, w.rarities[i]);
        const dmg = (x: typeof a) => (w.projectile?.explosive ? x.explosive : x.damage);
        expect(dmg(b), w.id).toBeGreaterThan(dmg(a));
        expect(b.reloadTime, w.id).toBeLessThan(a.reloadTime);
      }
    }
  });
  it('Legendär ist spürbar, aber nicht übermächtig (< +35 % Schaden ggü. Basis)', () => {
    for (const w of WEAPONS) {
      const lo = getWeaponStats(w, w.rarities[0]), hi = getWeaponStats(w, w.rarities[w.rarities.length - 1]);
      const ratio = w.projectile?.explosive ? hi.explosive / lo.explosive : hi.damage / lo.damage;
      expect(ratio, w.id).toBeLessThan(1.35);
    }
  });
  it('mythische Waffen existieren nur als Mythisch', () => {
    for (const w of WEAPONS.filter((x) => x.id.startsWith('my_'))) expect(w.rarities).toEqual([Rarity.Mythic]);
  });
  it('alle Seltenheiten haben eindeutige Farben', () => {
    expect(new Set(RARITIES.map((r) => r.color)).size).toBe(RARITIES.length);
  });
});

describe('Loot', () => {
  const rng = new Rng(7);
  it('Truhen enthalten immer eine Waffe mit passender Munition', () => {
    for (let i = 0; i < 500; i++) {
      const items = rollLoot(rng, 'chest');
      const w = items.find((x) => x.type === 'weapon');
      expect(w).toBeTruthy();
      if (w?.type === 'weapon') {
        const ammo = WEAPONS.find((x) => x.id === w.id)!.ammo;
        expect(items.some((x) => x.type === 'ammo' && x.ammo === ammo)).toBe(true);
      }
    }
  });
  it('höherwertige Quellen liefern höhere Durchschnitts-Seltenheit', () => {
    const avg = (src: LootSource) => {
      let s = 0, n = 0;
      for (let i = 0; i < 4000; i++) for (const it of rollLoot(rng, src)) if (it.type === 'weapon') { s += it.rarity; n++; }
      return s / n;
    };
    const floor = avg('floor'), chest = avg('chest'), rare = avg('rareChest'), supply = avg('supply');
    expect(chest).toBeGreaterThan(floor);
    expect(rare).toBeGreaterThan(chest);
    expect(supply).toBeGreaterThan(rare);
  });
  it('jede Quelle hat 6 Gewichte', () => {
    for (const w of Object.values(RARITY_WEIGHTS)) expect(w.length).toBe(6);
  });
});

describe('Sturm', () => {
  const hf = new Heightfield();
  it('durchläuft alle Phasen und schließt sich vollständig', () => {
    const s = new Storm(hf, 3);
    let t = 0;
    let lastR = s.cur.r;
    while (s.state !== 'done' && t < 2000) {
      s.update(0.5, t); t += 0.5;
      expect(s.cur.r).toBeLessThanOrEqual(lastR + 1e-6);
      lastR = s.cur.r;
    }
    expect(s.state).toBe('done');
    expect(s.cur.r).toBe(0);
    const total = STORM_PHASES.reduce((a, p) => a + p.wait + p.shrink, 0);
    expect(t).toBeGreaterThan(total - 2);
    expect(t).toBeLessThan(total + 2);
  });
  it('die nächste Zone liegt immer innerhalb der aktuellen', () => {
    const s = new Storm(hf, 11);
    for (let t = 0; t < 600; t += 0.5) {
      s.update(0.5, t);
      if (s.state === 'wait') expect(Math.hypot(s.next.x - s.cur.x, s.next.z - s.cur.z) + s.next.r).toBeLessThanOrEqual(s.cur.r + 1);
    }
  });
});

describe('Fortschritt', () => {
  it('XP schaltet Battle-Pass-Stufen und Belohnungen frei', () => {
    const p = new ProfileStore();
    p.reset();
    const r = p.addXp(SEASON.xpPerTier * 3 + 10);
    expect(r.tiersGained).toBe(3);
    expect(p.data.pass.tier).toBe(3);
    const first = PASS_REWARDS[0];
    if (first.id) expect(p.owns(first.id)).toBe(true);
  });
  it('Aufträge zählen hoch und werden abgeschlossen', () => {
    const p = new ProfileStore();
    p.reset();
    const before = p.data.season.find((q) => q.id === 's_win1')!;
    expect(before.done).toBe(false);
    const done = p.progressQuests('wins', 1);
    expect(done.some((d) => d.id === 's_win1')).toBe(true);
  });
  it('Shop-Kauf zieht nur Spielwährung ab und verhindert Doppelkauf', () => {
    const p = new ProfileStore();
    p.reset();
    const item = ALL_COSMETICS.find((c) => c.source === 'shop' && c.price <= p.data.shards)!;
    const shards = p.data.shards;
    expect(p.buy(item.id)).toBe(true);
    expect(p.data.shards).toBe(shards - item.price);
    expect(p.buy(item.id)).toBe(false);
  });
  it('alle Battle-Pass-Belohnungen existieren', () => {
    for (const r of PASS_REWARDS) if (r.id) expect(COSMETIC_BY_ID.has(r.id), r.id).toBe(true);
  });
});
