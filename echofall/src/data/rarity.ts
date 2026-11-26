// Seltenheitssystem: Farben, Effekte und Werte-Multiplikatoren pro Stufe.

export enum Rarity { Common = 0, Uncommon = 1, Rare = 2, Epic = 3, Legendary = 4, Mythic = 5 }

export interface RarityDef {
  id: Rarity;
  key: string;
  name: string;
  color: string;      // Hauptfarbe (UI, Lichtstrahl)
  dark: string;       // dunkler Verlauf für Karten
  glow: number;       // Intensität des Bodeneffekts
  beam: number;       // Höhe des Lichtstrahls über Bodenloot (0 = keiner)
  /** Werte-Modifikatoren für Waffen */
  damage: number;
  reload: number;     // Faktor auf Nachladezeit (kleiner = schneller)
  spread: number;     // Faktor auf Streuung
  recoil: number;     // Faktor auf Rückstoß
  mag: number;        // Faktor auf Magazingröße (gerundet)
  /** Grundton (Hz) für den Aufheben-Sound – höhere Seltenheit = hellerer Klang */
  chime: number;
}

export const RARITIES: readonly RarityDef[] = [
  { id: 0, key: 'common',    name: 'Gewöhnlich',  color: '#b9c3cf', dark: '#5d6670', glow: 0.25, beam: 0,  damage: 1.00, reload: 1.00, spread: 1.00, recoil: 1.00, mag: 1.00, chime: 392 },
  { id: 1, key: 'uncommon',  name: 'Ungewöhnlich', color: '#5fd35a', dark: '#1f6b27', glow: 0.45, beam: 0,  damage: 1.05, reload: 0.96, spread: 0.96, recoil: 0.95, mag: 1.00, chime: 440 },
  { id: 2, key: 'rare',      name: 'Selten',      color: '#3fa3ff', dark: '#174d8f', glow: 0.65, beam: 3,  damage: 1.10, reload: 0.92, spread: 0.92, recoil: 0.90, mag: 1.00, chime: 523 },
  { id: 3, key: 'epic',      name: 'Episch',      color: '#b65cff', dark: '#5a1f94', glow: 0.85, beam: 5,  damage: 1.16, reload: 0.87, spread: 0.88, recoil: 0.85, mag: 1.10, chime: 587 },
  { id: 4, key: 'legendary', name: 'Legendär',    color: '#ffab2e', dark: '#9a5300', glow: 1.05, beam: 7,  damage: 1.22, reload: 0.82, spread: 0.84, recoil: 0.80, mag: 1.15, chime: 659 },
  { id: 5, key: 'mythic',    name: 'Mythisch',    color: '#ffe14d', dark: '#a8650a', glow: 1.40, beam: 10, damage: 1.30, reload: 0.78, spread: 0.80, recoil: 0.75, mag: 1.20, chime: 784 },
];

export const rarityDef = (r: Rarity) => RARITIES[r];
