// Inventar: 5 Slots für Waffen/Verbrauchs-/Wurfgegenstände, Munitionsvorrat, Werkzeug (Nahkampf).
import { Rarity } from '../data/rarity';
import { getWeapon, getWeaponStats, AMMO_MAX, type AmmoType } from '../data/weapons';
import { CONSUMABLE_BY_ID, THROWABLE_BY_ID } from '../data/items';
import type { LootItem } from '../data/loot';

export type SlotItem =
  | { kind: 'weapon'; id: string; rarity: Rarity; ammo: number }
  | { kind: 'consumable'; id: string; count: number }
  | { kind: 'throwable'; id: string; count: number };

export const SLOT_COUNT = 5;

export function itemRarity(it: SlotItem): Rarity {
  if (it.kind === 'weapon') return it.rarity;
  if (it.kind === 'consumable') return CONSUMABLE_BY_ID.get(it.id)!.rarity;
  return THROWABLE_BY_ID.get(it.id)!.rarity;
}
export function itemName(it: SlotItem): string {
  if (it.kind === 'weapon') return getWeapon(it.id).name;
  if (it.kind === 'consumable') return CONSUMABLE_BY_ID.get(it.id)!.name;
  return THROWABLE_BY_ID.get(it.id)!.name;
}
export function stackLimit(it: SlotItem): number {
  if (it.kind === 'consumable') return CONSUMABLE_BY_ID.get(it.id)!.stack;
  if (it.kind === 'throwable') return THROWABLE_BY_ID.get(it.id)!.stack;
  return 1;
}
export function lootToSlot(l: LootItem): SlotItem | null {
  if (l.type === 'weapon') {
    const def = getWeapon(l.id);
    return { kind: 'weapon', id: l.id, rarity: l.rarity, ammo: l.ammoInMag ?? getWeaponStats(def, l.rarity).mag };
  }
  if (l.type === 'consumable') return { kind: 'consumable', id: l.id, count: l.count };
  if (l.type === 'throwable') return { kind: 'throwable', id: l.id, count: l.count };
  return null;
}
export function slotToLoot(s: SlotItem): LootItem {
  if (s.kind === 'weapon') return { type: 'weapon', id: s.id, rarity: s.rarity, ammoInMag: s.ammo };
  if (s.kind === 'consumable') return { type: 'consumable', id: s.id, count: s.count };
  return { type: 'throwable', id: s.id, count: s.count };
}

export interface PickupResult { taken: boolean; dropped: LootItem[]; leftover: LootItem | null }

export class Inventory {
  slots: (SlotItem | null)[] = new Array(SLOT_COUNT).fill(null);
  ammo: Record<AmmoType, number> = { light: 0, medium: 0, heavy: 0, shells: 0, rockets: 0, energy: 0 };
  /** -1 = Werkzeug */
  selected = -1;
  infiniteAmmo = false;

  get current(): SlotItem | null { return this.selected >= 0 ? this.slots[this.selected] : null; }
  freeSlot(): number { return this.slots.findIndex((s) => s === null); }
  isFull() { return this.freeSlot() < 0; }

  /** Nimmt einen Gegenstand auf; bei vollem Inventar wird der ausgewählte Slot getauscht. */
  pickup(l: LootItem, allowSwap = true): PickupResult {
    if (l.type === 'ammo') {
      const room = AMMO_MAX[l.ammo] - this.ammo[l.ammo];
      const take = Math.min(room, l.count);
      this.ammo[l.ammo] += take;
      const rest = l.count - take;
      return { taken: take > 0, dropped: [], leftover: rest > 0 ? { ...l, count: rest } : null };
    }
    const item = lootToSlot(l)!;
    // Stapeln
    if (item.kind !== 'weapon') {
      let remaining = item.count;
      for (const s of this.slots) {
        if (s && s.kind === item.kind && s.id === item.id) {
          const lim = stackLimit(s);
          const add = Math.min(lim - s.count, remaining);
          s.count += add; remaining -= add;
          if (remaining <= 0) break;
        }
      }
      if (remaining <= 0) return { taken: true, dropped: [], leftover: null };
      item.count = remaining;
      if (remaining < (l as { count: number }).count && this.isFull()) return { taken: true, dropped: [], leftover: slotToLoot(item) };
    }
    const free = this.freeSlot();
    if (free >= 0) {
      this.slots[free] = item;
      if (this.selected < 0 && item.kind === 'weapon') this.selected = free;
      return { taken: true, dropped: [], leftover: null };
    }
    if (!allowSwap) return { taken: false, dropped: [], leftover: l };
    const idx = this.selected >= 0 ? this.selected : 0;
    const old = this.slots[idx]!;
    this.slots[idx] = item;
    this.selected = idx;
    return { taken: true, dropped: [slotToLoot(old)], leftover: null };
  }

  dropSlot(i: number): LootItem | null {
    const s = this.slots[i];
    if (!s) return null;
    this.slots[i] = null;
    return slotToLoot(s);
  }

  /** Verbraucht einen Gegenstand aus dem Stapel. */
  consumeOne(i: number) {
    const s = this.slots[i];
    if (!s || s.kind === 'weapon') return;
    s.count--;
    if (s.count <= 0) this.slots[i] = null;
  }

  swap(a: number, b: number) {
    const t = this.slots[a];
    this.slots[a] = this.slots[b];
    this.slots[b] = t;
    if (this.selected === a) this.selected = b; else if (this.selected === b) this.selected = a;
  }

  /** Alle Gegenstände als Loot (beim Ausscheiden). */
  dumpAll(): LootItem[] {
    const out: LootItem[] = [];
    for (let i = 0; i < SLOT_COUNT; i++) { const l = this.dropSlot(i); if (l) out.push(l); }
    for (const k of Object.keys(this.ammo) as AmmoType[]) if (this.ammo[k] > 0) { out.push({ type: 'ammo', ammo: k, count: this.ammo[k] }); this.ammo[k] = 0; }
    return out;
  }

  weaponCount() { return this.slots.filter((s) => s?.kind === 'weapon').length; }
}
