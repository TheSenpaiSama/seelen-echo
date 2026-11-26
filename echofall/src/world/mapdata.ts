// Handgestaltetes Layout der Insel "Aurelis": Orte, Fluss, Straßen, Biome.
// Die Karte ist nicht zufällig – Positionen und Charakter jedes Ortes sind festgelegt;
// Rauschen liefert nur Detail (Hügel, Küstenlinie, Vegetationsstreuung).

export const WORLD_SIZE = 2048;
export const HALF = WORLD_SIZE / 2;
export const SEA_LEVEL = 0;
export const MAP_SEED = 1337;

export type PoiStyle = 'city' | 'farm' | 'beach' | 'swamp' | 'industrial' | 'harbor' | 'desert' | 'gas' | 'mall' | 'castle'
  | 'research' | 'village' | 'military' | 'lake' | 'lighthouse' | 'cave' | 'tower';

export interface PoiDef {
  id: string; name: string; x: number; z: number; r: number; style: PoiStyle;
  /** Zielhöhe beim Einebnen; undefined = natürliche Höhe im Zentrum */
  height?: number; flatten?: number; major: boolean;
  /** Bots wählen Landeplätze gewichtet nach Lootreichtum */
  lootValue: number;
}

export const POIS: readonly PoiDef[] = [
  { id: 'lichtstadt', name: 'Lichtstadt', x: 0, z: 0, r: 175, style: 'city', height: 8, flatten: 1, major: true, lootValue: 10 },
  { id: 'galerie', name: 'Galeriepassage', x: -40, z: 330, r: 70, style: 'mall', flatten: 1, major: true, lootValue: 6 },
  { id: 'muehlental', name: 'Mühlental', x: -580, z: -20, r: 125, style: 'farm', flatten: 0.85, major: true, lootValue: 6 },
  { id: 'kieselbucht', name: 'Kieselbucht', x: -380, z: 630, r: 90, style: 'beach', height: 3.2, flatten: 0.9, major: true, lootValue: 5 },
  { id: 'nebelmoor', name: 'Nebelmoor', x: -580, z: 360, r: 110, style: 'swamp', major: true, lootValue: 5 },
  { id: 'rostwerk', name: 'Rostwerk', x: 560, z: -60, r: 130, style: 'industrial', flatten: 1, major: true, lootValue: 8 },
  { id: 'ankerhafen', name: 'Ankerhafen', x: 110, z: 715, r: 105, style: 'harbor', height: 2.6, flatten: 1, major: true, lootValue: 7 },
  { id: 'sonnenglut', name: 'Sonnenglut', x: 480, z: 430, r: 110, style: 'desert', flatten: 0.9, major: true, lootValue: 6 },
  { id: 'oase', name: 'Oasen-Tankstelle', x: 300, z: 190, r: 45, style: 'gas', flatten: 1, major: false, lootValue: 3 },
  { id: 'grauburg', name: 'Grauburg', x: 300, z: -430, r: 75, style: 'castle', flatten: 1, major: true, lootValue: 7 },
  { id: 'gipfelstation', name: 'Gipfelstation', x: 540, z: -500, r: 60, style: 'research', flatten: 1, major: true, lootValue: 8 },
  { id: 'wipfelheim', name: 'Wipfelheim', x: -90, z: -560, r: 95, style: 'village', flatten: 0.8, major: true, lootValue: 5 },
  { id: 'eisenzahn', name: 'Fort Eisenzahn', x: -660, z: -270, r: 90, style: 'military', flatten: 1, major: true, lootValue: 8 },
  { id: 'spiegelsee', name: 'Spiegelsee', x: -420, z: -390, r: 60, style: 'lake', major: false, lootValue: 2 },
  { id: 'leuchtturm', name: 'Leuchtturminsel', x: 765, z: 650, r: 50, style: 'lighthouse', height: 6, flatten: 1, major: false, lootValue: 4 },
  { id: 'kristallgrotte', name: 'Kristallgrotte', x: 660, z: -300, r: 35, style: 'cave', major: false, lootValue: 5 },
  { id: 'funkturm', name: 'Funkturm', x: 220, z: -250, r: 30, style: 'tower', flatten: 1, major: false, lootValue: 2 },
  { id: 'duenenblick', name: 'Dünenblick', x: 260, z: 560, r: 30, style: 'tower', flatten: 1, major: false, lootValue: 2 },
];
export const POI_BY_ID = new Map(POIS.map((p) => [p.id, p]));

/** Flusslauf vom Spiegelsee bis zur Südküste */
export const RIVER: readonly [number, number][] = [
  [-400, -330], [-330, -220], [-280, -80], [-262, 60], [-215, 200], [-175, 330], [-160, 470], [-130, 620], [-110, 760], [-95, 1000],
];
export const RIVER_WIDTH = 13;

export const LAKE = { x: -420, z: -390, r: 125 };

/** Straßen verbinden die großen Orte */
export const ROADS: readonly (readonly [number, number][])[] = [
  [[0, 0], [-260, 10], [-580, -20]],
  [[0, 0], [0, 200], [-40, 330], [40, 520], [110, 700]],
  [[0, 0], [250, -30], [560, -60]],
  [[0, 0], [150, 120], [300, 190], [400, 320], [480, 430]],
  [[0, 0], [60, -230], [220, -250], [300, -430]],
  [[0, 0], [-40, -300], [-90, -560]],
  [[-580, -20], [-640, -150], [-660, -270]],
  [[-40, 330], [-220, 480], [-380, 630]],
  [[-580, -20], [-570, 200], [-580, 360]],
  [[560, -60], [540, -300], [540, -500]],
];
export const ROAD_WIDTH = 7;

/** Brücken an Kreuzungen von Straßen mit dem Fluss (werden in der Welt als begehbare Strukturen gebaut) */
export const BRIDGES: readonly { x: number; z: number; ax: number; az: number; len: number }[] = [];

export type Biome = 'ocean' | 'beach' | 'plains' | 'forest' | 'farm' | 'mountain' | 'snow' | 'desert' | 'swamp' | 'city' | 'river';

export const BIOME_NAMES: Record<Biome, string> = {
  ocean: 'Meer', beach: 'Strand', plains: 'Grasland', forest: 'Wald', farm: 'Felder', mountain: 'Gebirge', snow: 'Gipfel', desert: 'Wüste', swamp: 'Sumpf', city: 'Stadt', river: 'Fluss',
};

export const MOUNTAIN_CENTER = { x: 560, z: -470, r: 400 };
export const DESERT_CENTER = { x: 470, z: 470, r: 330 };
export const SWAMP_CENTER = { x: -560, z: 380, r: 230 };
export const FOREST_ZONES = [
  { x: -120, z: -520, r: 300 }, { x: -650, z: -420, r: 200 }, { x: 150, z: -420, r: 160 }, { x: -280, z: 200, r: 130 },
];
export const FARM_CENTER = { x: -580, z: -20, r: 230 };
