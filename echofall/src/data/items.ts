// Verbrauchsgegenstände, Wurfgegenstände und Munition.
import { Rarity } from './rarity';
import type { AmmoType } from './weapons';

export type ItemKind = 'weapon' | 'consumable' | 'throwable' | 'ammo';

export interface ConsumableDef {
  id: string; name: string; kind: 'consumable'; rarity: Rarity; flavor: string;
  useTime: number; stack: number;
  heal?: number; healCap?: number;      // Lebenspunkte und deren Obergrenze
  shield?: number; shieldCap?: number;
  combo?: number;                       // erst Leben, dann Schild
  speedBoost?: { mul: number; duration: number };
  overTime?: number;                    // Wirkung über Sekunden verteilt (nach Anwendung)
  color: string;
}
export interface ThrowableDef {
  id: string; name: string; kind: 'throwable'; rarity: Rarity; flavor: string; stack: number;
  effect: 'frag' | 'smoke' | 'impulse';
  radius: number; damage: number; fuse: number; color: string;
}

export const CONSUMABLES: readonly ConsumableDef[] = [
  { id: 'c_verband', name: 'Verband', kind: 'consumable', rarity: Rarity.Common, flavor: '+15 Leben (bis 75).', useTime: 3.2, stack: 15, heal: 15, healCap: 75, color: '#f2e6d0' },
  { id: 'c_medkit', name: 'Medi-Koffer', kind: 'consumable', rarity: Rarity.Uncommon, flavor: 'Volle Heilung.', useTime: 9, stack: 3, heal: 100, healCap: 100, color: '#ff5a5a' },
  { id: 'c_schild_klein', name: 'Schildtropfen', kind: 'consumable', rarity: Rarity.Uncommon, flavor: '+25 Schild (bis 50).', useTime: 2, stack: 6, shield: 25, shieldCap: 50, color: '#5ab8ff' },
  { id: 'c_schild', name: 'Schildtrank', kind: 'consumable', rarity: Rarity.Rare, flavor: '+50 Schild.', useTime: 4.5, stack: 3, shield: 50, shieldCap: 100, color: '#2f7dff' },
  { id: 'c_quellwasser', name: 'Quellwasser', kind: 'consumable', rarity: Rarity.Epic, flavor: '+75 Leben/Schild über Zeit.', useTime: 1.6, stack: 4, combo: 75, overTime: 5, color: '#7affd8' },
  { id: 'c_sprintkraut', name: 'Sprintkraut', kind: 'consumable', rarity: Rarity.Rare, flavor: '+30 % Tempo für 10 s.', useTime: 1.0, stack: 3, speedBoost: { mul: 1.3, duration: 10 }, color: '#b6ff4d' },
];

export const THROWABLES: readonly ThrowableDef[] = [
  { id: 't_splitter', name: 'Splittergranate', kind: 'throwable', rarity: Rarity.Uncommon, flavor: '70 Flächenschaden.', stack: 6, effect: 'frag', radius: 6, damage: 70, fuse: 2.2, color: '#5d7a3a' },
  { id: 't_rauch', name: 'Nebeltopf', kind: 'throwable', rarity: Rarity.Common, flavor: 'Dichter Rauch, blockiert die Sicht für 12 s.', stack: 4, effect: 'smoke', radius: 7, damage: 0, fuse: 1.2, color: '#c9c9c9' },
  { id: 't_impuls', name: 'Impulsgranate', kind: 'throwable', rarity: Rarity.Rare, flavor: 'Schleudert alles in der Nähe weg – auch dich.', stack: 3, effect: 'impulse', radius: 6, damage: 0, fuse: 1.0, color: '#5af2ff' },
];

export const CONSUMABLE_BY_ID = new Map(CONSUMABLES.map((c) => [c.id, c]));
export const THROWABLE_BY_ID = new Map(THROWABLES.map((c) => [c.id, c]));

/** Munitionsmenge, die ein Munitionsstapel auf dem Boden enthält. */
export const AMMO_PICKUP: Record<AmmoType, number> = { light: 36, medium: 30, heavy: 6, shells: 8, rockets: 2, energy: 10 };
