// Aussehen der Jelly-Blob-Figuren (eigene Designs). Wird vom Offline-Modellierer gelesen
// (scripts/charsdf/blob.ts) und zur Laufzeit für Effekte (Glanz, Farbe der Partikel) genutzt.

export type BlobShape = 'marshmallow' | 'bean' | 'tall' | 'tub' | 'ghost' | 'crystal';
export type BlobEyes = 'cute' | 'glow' | 'angry' | 'spiral' | 'sleepy' | 'star' | 'happy';
export type BlobMouth = 'dot' | 'smile' | 'grin' | 'flat' | 'o' | 'cat' | 'none';
export type BlobTopper = 'bubbles' | 'sprout' | 'flame' | 'shards' | 'zzz' | 'ears' | 'horns' | 'halo' | 'sail' | 'mushroom' | 'none';
export type BlobPattern = 'plain' | 'speckle' | 'cracks' | 'veins' | 'stars' | 'drips' | 'stripes' | 'spots';
export type BlobEmblem = 'drop' | 'leaf' | 'flame' | 'star' | 'moon' | 'anchor' | 'bolt' | 'heart' | 'gear' | 'skull' | 'none';

export interface BlobDesign {
  shape: BlobShape;
  /** Farbe oben / unten (Verlauf) */
  top: string;
  bottom: string;
  /** Zusatzfarbe für Muster, Embleme, Topper */
  accent: string;
  eyes: BlobEyes;
  eyeColor: string;
  mouth: BlobMouth;
  topper: BlobTopper;
  pattern: BlobPattern;
  emblem: BlobEmblem;
  /** Leuchtfarbe (Muster/Augen) */
  glow?: string;
  /** 0 = milchig, 1 = sehr durchscheinend */
  clarity: number;
  /** Größe relativ (0.9 – 1.1) */
  size: number;
  blush?: boolean;
}

export const BLOBS: Record<string, BlobDesign> = {
  ch_nova: { shape: 'marshmallow', top: '#7fe7ff', bottom: '#2fa8e8', accent: '#e8fbff', eyes: 'cute', eyeColor: '#10131c', mouth: 'dot', topper: 'bubbles', pattern: 'speckle', emblem: 'drop', clarity: 0.9, size: 1, blush: true },
  ch_bruno: { shape: 'tub', top: '#e8c64a', bottom: '#b8922a', accent: '#5e4a1c', eyes: 'glow', eyeColor: '#c48bff', mouth: 'none', topper: 'sprout', pattern: 'cracks', emblem: 'leaf', glow: '#c48bff', clarity: 0.45, size: 1.06 },
  ch_kiko: { shape: 'bean', top: '#ff6a7a', bottom: '#7ee08a', accent: '#ffd36b', eyes: 'angry', eyeColor: '#1a1012', mouth: 'flat', topper: 'flame', pattern: 'plain', emblem: 'flame', glow: '#ffb0d0', clarity: 0.7, size: 0.96 },
  ch_vale: { shape: 'crystal', top: '#a9d4ff', bottom: '#5b7fd8', accent: '#e6d4ff', eyes: 'glow', eyeColor: '#f19bff', mouth: 'none', topper: 'shards', pattern: 'veins', emblem: 'bolt', glow: '#d07bff', clarity: 0.8, size: 1.04 },
  ch_mara: { shape: 'tall', top: '#ffd9a0', bottom: '#f08a5a', accent: '#fff3d6', eyes: 'happy', eyeColor: '#2a1a14', mouth: 'smile', topper: 'sail', pattern: 'stripes', emblem: 'star', clarity: 0.55, size: 1 },
  ch_quill: { shape: 'ghost', top: '#d9b8ff', bottom: '#9be38a', accent: '#ffffff', eyes: 'spiral', eyeColor: '#ff5fa2', mouth: 'flat', topper: 'none', pattern: 'drips', emblem: 'none', clarity: 0.75, size: 0.98 },
  ch_flick: { shape: 'bean', top: '#ffb060', bottom: '#e8662a', accent: '#fff1e0', eyes: 'cute', eyeColor: '#10131c', mouth: 'cat', topper: 'ears', pattern: 'spots', emblem: 'heart', clarity: 0.6, size: 0.95, blush: true },
  ch_echo: { shape: 'tub', top: '#3b2f7a', bottom: '#120d2e', accent: '#b9a8ff', eyes: 'sleepy', eyeColor: '#d9ccff', mouth: 'flat', topper: 'zzz', pattern: 'stars', emblem: 'moon', glow: '#b9a8ff', clarity: 0.65, size: 1.02 },
  ch_juno: { shape: 'marshmallow', top: '#7ff0d0', bottom: '#1f7a9a', accent: '#ffe17a', eyes: 'star', eyeColor: '#10131c', mouth: 'grin', topper: 'mushroom', pattern: 'spots', emblem: 'anchor', clarity: 0.7, size: 1, blush: true },
  npc_waechter: { shape: 'crystal', top: '#4a2f8a', bottom: '#1a1033', accent: '#d59bff', eyes: 'glow', eyeColor: '#ff6af0', mouth: 'none', topper: 'horns', pattern: 'veins', emblem: 'skull', glow: '#d59bff', clarity: 0.6, size: 1.12 },
};

/** Größenfaktor des humanoiden Hilfsskeletts für Blobs (Waffenhaltung und Animation laufen darüber). */
export const BLOB_RIG_SCALE = 0.62;
