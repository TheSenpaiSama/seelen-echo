// Kosmetische Inhalte. Keinerlei spielerische Vorteile – reine Optik.
import { Rarity } from './rarity';

export type CosmeticSlot = 'character' | 'backpack' | 'glider' | 'tool' | 'wrap' | 'emote';
export const SLOT_NAMES: Record<CosmeticSlot, string> = {
  character: 'Charakter', backpack: 'Rücken-Accessoire', glider: 'Gleiter', tool: 'Erntewerkzeug', wrap: 'Waffen-Design', emote: 'Emote',
};

export type HairStyle = 'short' | 'spiky' | 'bob' | 'ponytail' | 'mohawk' | 'long' | 'bald' | 'buns' | 'wild' | 'swept';
export type TopStyle = 'jacket' | 'hoodie' | 'shirt' | 'armor' | 'coat' | 'vest' | 'robe' | 'suit';
export type HatStyle = 'none' | 'beanie' | 'cap' | 'helmet' | 'turban' | 'hood' | 'aviator' | 'headphones' | 'tophat' | 'earhood';

export interface CharacterDesign {
  skin: string;
  height: number;       // 0.92 – 1.1
  build: number;        // Schulterbreite 0.9 – 1.25
  headShape: 'round' | 'square' | 'oval';
  eyes: string;
  brows: string;
  mouth: 'smile' | 'smirk' | 'neutral' | 'grin' | 'determined';
  freckles?: boolean;
  blush?: boolean;
  beard?: { color: string; style: 'full' | 'stubble' | 'goatee' | 'mustache' };
  hair: { style: HairStyle; color: string; highlight?: string };
  top: { style: TopStyle; main: string; accent: string; trim?: string; emblem?: string };
  pants: { main: string; accent?: string; style: 'pants' | 'shorts' | 'cargo' };
  shoes: string;
  gloves?: string;
  hat?: { style: HatStyle; color: string; accent?: string };
  mask?: { style: 'scarf' | 'echo' | 'visor' | 'glasses' | 'goggles'; color: string; glow?: string };
  belt?: string;
  scarf?: string;
  glow?: string;        // Emissive Akzentfarbe (Leuchtlinien)
}

export interface CosmeticBase {
  id: string; name: string; slot: CosmeticSlot; rarity: Rarity; price: number;
  source: 'default' | 'shop' | 'pass' | 'quest';
  description: string;
}
export interface CharacterCosmetic extends CosmeticBase { slot: 'character'; design: CharacterDesign; title: string }
export interface BackpackCosmetic extends CosmeticBase { slot: 'backpack'; style: 'pack' | 'satchel' | 'wings' | 'tank' | 'crystal' | 'quiver' | 'none'; colors: [string, string]; glow?: string }
export interface GliderCosmetic extends CosmeticBase { slot: 'glider'; style: 'wing' | 'kite' | 'umbrella' | 'manta' | 'leaf'; colors: [string, string, string]; glow?: string }
export interface ToolCosmetic extends CosmeticBase { slot: 'tool'; style: 'pick' | 'axe' | 'wrench' | 'sword' | 'paddle'; colors: [string, string]; glow?: string }
export interface WrapCosmetic extends CosmeticBase { slot: 'wrap'; colors: [string, string]; pattern: 'solid' | 'stripes' | 'camo' | 'glow' | 'gold' }
export interface EmoteCosmetic extends CosmeticBase { slot: 'emote'; anim: EmoteAnim }

export type EmoteAnim = 'wave' | 'hop' | 'robot' | 'cheer' | 'flex' | 'spin' | 'sit' | 'laugh';
export type Cosmetic = CharacterCosmetic | BackpackCosmetic | GliderCosmetic | ToolCosmetic | WrapCosmetic | EmoteCosmetic;

export const CHARACTERS: readonly CharacterCosmetic[] = [
  { id: 'ch_nova', name: 'Nova', title: 'Blubberblob', slot: 'character', rarity: Rarity.Uncommon, price: 0, source: 'default',
    description: 'Aus Quellwasser und guter Laune. Hinterlässt kleine Bläschen, wo sie hüpft.',
    design: { skin: '#f1c7a5', height: 1.0, build: 1.0, headShape: 'oval', eyes: '#3b6fd8', brows: '#6b3a1e', mouth: 'smirk', freckles: true,
      hair: { style: 'bob', color: '#d8622b', highlight: '#ff9a4d' }, top: { style: 'jacket', main: '#8a5a32', accent: '#f0e2c4', trim: '#c9a56b', emblem: '#ffd23f' },
      pants: { main: '#3d4a5c', style: 'cargo', accent: '#2c3646' }, shoes: '#3a2a1c', gloves: '#5b3a22', hat: { style: 'aviator', color: '#6b4426', accent: '#9fd8ff' }, scarf: '#e23b3b' } },
  { id: 'ch_bruno', name: 'Bruno', title: 'Goldmoos', slot: 'character', rarity: Rarity.Uncommon, price: 0, source: 'default',
    description: 'Eine uralte Gelee-Rinde mit Spross. Bewegt sich langsam, schlägt aber zu.',
    design: { skin: '#d9a07a', height: 1.08, build: 1.25, headShape: 'square', eyes: '#3a2a1a', brows: '#3e2412', mouth: 'grin', beard: { color: '#5a3416', style: 'full' },
      hair: { style: 'short', color: '#5a3416' }, top: { style: 'shirt', main: '#c0392b', accent: '#2b2b2b', trim: '#7a1f17' },
      pants: { main: '#38507a', style: 'pants' }, shoes: '#4a3020', belt: '#3a2614', hat: { style: 'beanie', color: '#e2a23b', accent: '#c97f16' } } },
  { id: 'ch_kiko', name: 'Kiko', title: 'Glutkopf', slot: 'character', rarity: Rarity.Rare, price: 1200, source: 'shop',
    description: 'Kleiner Kopf, große Flamme. Schnell beleidigt, schneller wieder da.',
    design: { skin: '#f5d0b5', height: 0.95, build: 0.92, headShape: 'round', eyes: '#2ec4b6', brows: '#2a2a2a', mouth: 'smile', blush: true,
      hair: { style: 'buns', color: '#ff5fa2', highlight: '#7ef0ff' }, top: { style: 'hoodie', main: '#2a2d43', accent: '#7ef0ff', trim: '#ff5fa2', emblem: '#ffe14d' },
      pants: { main: '#e8e8f0', style: 'shorts', accent: '#2a2d43' }, shoes: '#ff5fa2', hat: { style: 'headphones', color: '#1a1a24', accent: '#7ef0ff' } } },
  { id: 'ch_vale', name: 'Vale', title: 'Kristallherz', slot: 'character', rarity: Rarity.Epic, price: 1800, source: 'shop',
    description: 'Gewachsen in der Kristallgrotte. In den Adern knistert Echo-Energie.',
    design: { skin: '#c99b7b', height: 1.06, build: 1.18, headShape: 'square', eyes: '#7ef0ff', brows: '#222', mouth: 'determined',
      hair: { style: 'bald', color: '#222' }, top: { style: 'armor', main: '#5b6b82', accent: '#d9e2ec', trim: '#ffb347', emblem: '#7ef0ff' },
      pants: { main: '#3d4757', style: 'pants', accent: '#5b6b82' }, shoes: '#2b313b', gloves: '#3d4757', hat: { style: 'helmet', color: '#5b6b82', accent: '#7ef0ff' },
      mask: { style: 'visor', color: '#7ef0ff', glow: '#7ef0ff' }, glow: '#7ef0ff' } },
  { id: 'ch_mara', name: 'Mara', title: 'Dünenwackler', slot: 'character', rarity: Rarity.Rare, price: 1200, source: 'shop',
    description: 'Gestreift wie die Wüste bei Sonnenuntergang. Immer gut gelaunt.',
    design: { skin: '#a8714f', height: 1.02, build: 0.96, headShape: 'oval', eyes: '#6b4a1a', brows: '#2a1a10', mouth: 'neutral',
      hair: { style: 'long', color: '#1f1410' }, top: { style: 'robe', main: '#e0b778', accent: '#9c3d2a', trim: '#2f6f73' },
      pants: { main: '#6e4b2e', style: 'pants' }, shoes: '#5a3a22', hat: { style: 'turban', color: '#2f6f73', accent: '#e0b778' }, mask: { style: 'scarf', color: '#9c3d2a' }, belt: '#5a3a22' } },
  { id: 'ch_quill', name: 'Prof. Quill', title: 'Schleiergeist', slot: 'character', rarity: Rarity.Rare, price: 0, source: 'pass',
    description: 'Halb Gelee, halb Spuk. Hat die Spiralen in den Augen vom Schleier.',
    design: { skin: '#f0d5c0', height: 0.98, build: 0.95, headShape: 'oval', eyes: '#4a8a4a', brows: '#d8d8d8', mouth: 'grin', beard: { color: '#e0e0e0', style: 'mustache' },
      hair: { style: 'wild', color: '#e6e6e6' }, top: { style: 'coat', main: '#f4f4f0', accent: '#3a7bd5', trim: '#9aa6b2', emblem: '#3a7bd5' },
      pants: { main: '#4a4a52', style: 'pants' }, shoes: '#2a2a2a', mask: { style: 'glasses', color: '#2a2a2a' } } },
  { id: 'ch_flick', name: 'Flick', title: 'Fuchsgummi', slot: 'character', rarity: Rarity.Epic, price: 0, source: 'pass',
    description: 'Gepunktet, flink und neugierig. Findet jede Truhe zuerst.',
    design: { skin: '#f3cfb1', height: 0.97, build: 0.95, headShape: 'round', eyes: '#d98a1a', brows: '#8a3d10', mouth: 'smirk', freckles: true,
      hair: { style: 'swept', color: '#e0702a' }, top: { style: 'vest', main: '#3f6b3a', accent: '#e8d7b0', trim: '#e0702a' },
      pants: { main: '#5a4632', style: 'cargo' }, shoes: '#3a2a1a', gloves: '#5a4632', hat: { style: 'earhood', color: '#e0702a', accent: '#fff3e0' } } },
  { id: 'ch_echo', name: 'Echo', title: 'Nachtwabbel', slot: 'character', rarity: Rarity.Mythic, price: 0, source: 'pass',
    description: 'Schläft fast immer. Wenn nicht, leuchten die Sterne in ihm.',
    design: { skin: '#d8c8f0', height: 1.04, build: 1.0, headShape: 'oval', eyes: '#ffffff', brows: '#5a3a8a', mouth: 'neutral',
      hair: { style: 'long', color: '#2a1a4a', highlight: '#b37bff' }, top: { style: 'suit', main: '#1d1530', accent: '#b37bff', trim: '#ffe14d', emblem: '#ffe14d' },
      pants: { main: '#1d1530', style: 'pants', accent: '#b37bff' }, shoes: '#120c1e', gloves: '#2a1f44',
      hat: { style: 'hood', color: '#2a1f44', accent: '#b37bff' }, mask: { style: 'echo', color: '#f4f0ff', glow: '#b37bff' }, glow: '#b37bff' } },
  { id: 'ch_juno', name: 'Juno', title: 'Hafenhüpfer', slot: 'character', rarity: Rarity.Rare, price: 1200, source: 'shop',
    description: 'Riecht nach Meer und trägt einen Pilz als Hut. Fragt nicht, warum.',
    design: { skin: '#7a4f36', height: 1.03, build: 1.05, headShape: 'oval', eyes: '#2a1a10', brows: '#1a1010', mouth: 'smile',
      hair: { style: 'ponytail', color: '#1a1212', highlight: '#3a2a2a' }, top: { style: 'coat', main: '#1f3a5f', accent: '#f2d06b', trim: '#f2d06b', emblem: '#f2d06b' },
      pants: { main: '#ecebe4', style: 'pants' }, shoes: '#1a1a1a', hat: { style: 'cap', color: '#1f3a5f', accent: '#f2d06b' } } },
];

export const BACKPACKS: readonly BackpackCosmetic[] = [
  { id: 'bp_none', name: 'Kein Rucksack', slot: 'backpack', rarity: Rarity.Common, price: 0, source: 'default', description: 'Leichtes Gepäck.', style: 'none', colors: ['#000', '#000'] },
  { id: 'bp_trekker', name: 'Trekker', slot: 'backpack', rarity: Rarity.Uncommon, price: 0, source: 'default', description: 'Bewährter Wanderrucksack.', style: 'pack', colors: ['#3f6b3a', '#c9a56b'] },
  { id: 'bp_kurier', name: 'Kuriertasche', slot: 'backpack', rarity: Rarity.Uncommon, price: 400, source: 'shop', description: 'Für eilige Nachrichten.', style: 'satchel', colors: ['#8a5a32', '#f0e2c4'] },
  { id: 'bp_fluegel', name: 'Federflügel', slot: 'backpack', rarity: Rarity.Epic, price: 0, source: 'pass', description: 'Dekorativ. Leider nicht flugfähig.', style: 'wings', colors: ['#f4f0ff', '#b37bff'], glow: '#b37bff' },
  { id: 'bp_tank', name: 'Druckluft-Tank', slot: 'backpack', rarity: Rarity.Rare, price: 800, source: 'shop', description: 'Zischt gelegentlich.', style: 'tank', colors: ['#d9e2ec', '#ffb347'] },
  { id: 'bp_kristall', name: 'Echo-Kristall', slot: 'backpack', rarity: Rarity.Legendary, price: 0, source: 'pass', description: 'Pulsiert im Takt des Sturms.', style: 'crystal', colors: ['#2a1f44', '#7ef0ff'], glow: '#7ef0ff' },
  { id: 'bp_koecher', name: 'Waldköcher', slot: 'backpack', rarity: Rarity.Rare, price: 600, source: 'shop', description: 'Pfeile nicht inbegriffen.', style: 'quiver', colors: ['#5a4632', '#e0702a'] },
];

export const GLIDERS: readonly GliderCosmetic[] = [
  { id: 'gl_standard', name: 'Segelflügel', slot: 'glider', rarity: Rarity.Common, price: 0, source: 'default', description: 'Zuverlässig seit Tag eins.', style: 'wing', colors: ['#3a7bd5', '#ffffff', '#2a2a2a'] },
  { id: 'gl_drache', name: 'Papierdrache', slot: 'glider', rarity: Rarity.Uncommon, price: 500, source: 'shop', description: 'Handgefaltet.', style: 'kite', colors: ['#e23b3b', '#ffd23f', '#5a3416'] },
  { id: 'gl_schirm', name: 'Regenschirm', slot: 'glider', rarity: Rarity.Rare, price: 0, source: 'quest', description: 'Für Sieger. Und Regentage.', style: 'umbrella', colors: ['#2a2d43', '#ffe14d', '#1a1a1a'] },
  { id: 'gl_manta', name: 'Himmelsmanta', slot: 'glider', rarity: Rarity.Epic, price: 1100, source: 'shop', description: 'Gleitet wie im Ozean.', style: 'manta', colors: ['#1f3a5f', '#7ef0ff', '#0f1a2a'], glow: '#7ef0ff' },
  { id: 'gl_blatt', name: 'Riesenblatt', slot: 'glider', rarity: Rarity.Rare, price: 0, source: 'pass', description: 'Frisch vom Wipfelheim-Baum.', style: 'leaf', colors: ['#5fae3a', '#a8e05f', '#3a5a1a'] },
];

export const TOOLS: readonly ToolCosmetic[] = [
  { id: 'tl_pickel', name: 'Spitzhacke', slot: 'tool', rarity: Rarity.Common, price: 0, source: 'default', description: 'Klassiker.', style: 'pick', colors: ['#8a5a32', '#9aa6b2'] },
  { id: 'tl_axt', name: 'Holzfälleraxt', slot: 'tool', rarity: Rarity.Uncommon, price: 400, source: 'shop', description: 'Brunos Liebling.', style: 'axe', colors: ['#5a3416', '#c0392b'] },
  { id: 'tl_schluessel', name: 'Hafenschlüssel', slot: 'tool', rarity: Rarity.Rare, price: 0, source: 'pass', description: 'Passt auf jede Mutter.', style: 'wrench', colors: ['#3a3a3a', '#f2d06b'] },
  { id: 'tl_klinge', name: 'Echo-Klinge', slot: 'tool', rarity: Rarity.Legendary, price: 0, source: 'pass', description: 'Summt leise.', style: 'sword', colors: ['#1d1530', '#b37bff'], glow: '#b37bff' },
  { id: 'tl_paddel', name: 'Strandpaddel', slot: 'tool', rarity: Rarity.Uncommon, price: 300, source: 'shop', description: 'Für Kieselbucht-Urlauber.', style: 'paddle', colors: ['#2ec4b6', '#ffe14d'] },
];

export const WRAPS: readonly WrapCosmetic[] = [
  { id: 'wr_none', name: 'Werkslack', slot: 'wrap', rarity: Rarity.Common, price: 0, source: 'default', description: 'Wie aus der Fabrik.', colors: ['#2b2f36', '#4a505a'], pattern: 'solid' },
  { id: 'wr_wald', name: 'Waldtarn', slot: 'wrap', rarity: Rarity.Uncommon, price: 300, source: 'shop', description: 'Fast unsichtbar zwischen Kiefern.', colors: ['#3f6b3a', '#8a7a4a'], pattern: 'camo' },
  { id: 'wr_zebra', name: 'Kontrast', slot: 'wrap', rarity: Rarity.Rare, price: 600, source: 'shop', description: 'Schwarz. Weiß. Laut.', colors: ['#f0f0f0', '#1a1a1a'], pattern: 'stripes' },
  { id: 'wr_neon', name: 'Neonpuls', slot: 'wrap', rarity: Rarity.Epic, price: 0, source: 'pass', description: 'Leuchtet in der Nacht.', colors: ['#1a1030', '#ff5fa2'], pattern: 'glow' },
  { id: 'wr_gold', name: 'Siegergold', slot: 'wrap', rarity: Rarity.Legendary, price: 0, source: 'quest', description: 'Nur für die Besten.', colors: ['#ffcf4d', '#a8650a'], pattern: 'gold' },
  { id: 'wr_eis', name: 'Gletscher', slot: 'wrap', rarity: Rarity.Rare, price: 0, source: 'pass', description: 'Kühl bleiben.', colors: ['#dff4ff', '#5ab8ff'], pattern: 'stripes' },
];

export const EMOTES: readonly EmoteCosmetic[] = [
  { id: 'em_wave', name: 'Winken', slot: 'emote', rarity: Rarity.Common, price: 0, source: 'default', description: 'Hallo!', anim: 'wave' },
  { id: 'em_hop', name: 'Hüpftanz', slot: 'emote', rarity: Rarity.Uncommon, price: 0, source: 'default', description: 'Kann man nicht nicht mitmachen.', anim: 'hop' },
  { id: 'em_robot', name: 'Roboter', slot: 'emote', rarity: Rarity.Rare, price: 500, source: 'shop', description: 'Bieeep.', anim: 'robot' },
  { id: 'em_cheer', name: 'Jubel', slot: 'emote', rarity: Rarity.Uncommon, price: 0, source: 'pass', description: 'Für jeden kleinen Sieg.', anim: 'cheer' },
  { id: 'em_flex', name: 'Muskelspiel', slot: 'emote', rarity: Rarity.Rare, price: 500, source: 'shop', description: 'Nur Show.', anim: 'flex' },
  { id: 'em_spin', name: 'Pirouette', slot: 'emote', rarity: Rarity.Epic, price: 0, source: 'pass', description: 'Elegant bis schwindelig.', anim: 'spin' },
  { id: 'em_sit', name: 'Pause', slot: 'emote', rarity: Rarity.Uncommon, price: 300, source: 'shop', description: 'Kurz durchatmen.', anim: 'sit' },
  { id: 'em_laugh', name: 'Lachanfall', slot: 'emote', rarity: Rarity.Rare, price: 0, source: 'pass', description: 'Hahaha.', anim: 'laugh' },
];

export const ALL_COSMETICS: readonly Cosmetic[] = [...CHARACTERS, ...BACKPACKS, ...GLIDERS, ...TOOLS, ...WRAPS, ...EMOTES];

/** Nicht spielbare Figuren (NPCs). Tauchen weder im Spind noch im Shop auf. */
export const NPC_CHARACTERS: readonly CharacterCosmetic[] = [
  { id: 'npc_waechter', name: 'Schleier-Wächter', title: 'Feindlicher NPC', slot: 'character', rarity: Rarity.Epic, price: 0, source: 'default',
    description: 'Vom Schleier verhärtetes Kristallgelee. Verteidigt seinen Posten – und seine Beute.',
    design: { skin: '#3a2a55', height: 1.1, build: 1.2, headShape: 'square', eyes: '#d59bff', brows: '#1a1030', mouth: 'determined',
      hair: { style: 'bald', color: '#1a1030' }, top: { style: 'armor', main: '#2a2140', accent: '#6a3ad8', trim: '#d59bff', emblem: '#d59bff' },
      pants: { main: '#1d1530', style: 'pants', accent: '#6a3ad8' }, shoes: '#120c1e', gloves: '#2a2140', hat: { style: 'helmet', color: '#2a2140', accent: '#d59bff' },
      mask: { style: 'visor', color: '#d59bff', glow: '#d59bff' }, glow: '#d59bff' } },
];
export const COSMETIC_BY_ID = new Map<string, Cosmetic>([...ALL_COSMETICS, ...NPC_CHARACTERS].map((c) => [c.id, c]));
export function cosmetic<T extends Cosmetic = Cosmetic>(id: string): T {
  const c = COSMETIC_BY_ID.get(id);
  if (!c) throw new Error(`Unbekanntes Kosmetik-Item ${id}`);
  return c as T;
}
export const DEFAULT_OWNED = ALL_COSMETICS.filter((c) => c.source === 'default').map((c) => c.id);

export interface Loadout { character: string; backpack: string; glider: string; tool: string; wrap: string; emotes: string[] }
export const DEFAULT_LOADOUT: Loadout = { character: 'ch_nova', backpack: 'bp_trekker', glider: 'gl_standard', tool: 'tl_pickel', wrap: 'wr_none', emotes: ['em_wave', 'em_hop'] };
