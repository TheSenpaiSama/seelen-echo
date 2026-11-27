// Gebackene Spielfiguren (siehe scripts/build-characters.ts): Binärformat, Laden und Dekodieren zur Laufzeit.
// Je Figur: <id>.json (gzip als Base64; drei Detailstufen), <id>_c.webp (Farbe + Glanz), <id>_n.webp (Normale xy, Leuchten, Haut).
import * as THREE from 'three';

export const CHAR_FORMAT_VERSION = 2;

/** Oberflächenwerte je Material: Glanz, Selbstleuchten, Haut-Streulicht */
export const MAT_SURF: Record<string, [number, number, number]> = {
  jelly: [0.78, 0, 1], skin: [0.14, 0, 1], cloth: [0.03, 0, 0], leather: [0.32, 0, 0], metal: [0.72, 0, 0], glow: [0, 1, 0], hair: [0.4, 0, 0.15],
  rubber: [0.06, 0, 0], glass: [0.9, 0.12, 0], paint: [0.22, 0, 0], eye: [0.95, 0.04, 0], lip: [0.35, 0, 0.7],
};

export interface CharAssets { lods: THREE.BufferGeometry[]; color: THREE.Texture | null; normal: THREE.Texture | null }

const assets = new Map<string, CharAssets>();

async function gunzip(buf: ArrayBuffer): Promise<ArrayBuffer> {
  const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));
  return await new Response(stream).arrayBuffer();
}

async function loadTexture(url: string, srgb: boolean): Promise<THREE.Texture | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const bmp = await createImageBitmap(await res.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const t = new THREE.Texture(bmp as unknown as HTMLImageElement);
    t.flipY = false;
    t.premultiplyAlpha = false;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 2;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.needsUpdate = true;
    return t;
  } catch { return null; }
}

function decode(buf: ArrayBuffer): THREE.BufferGeometry[] {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== CHAR_FORMAT_VERSION) throw new Error('Falsche Figurendaten-Version');
  const min = [dv.getFloat32(4, true), dv.getFloat32(8, true), dv.getFloat32(12, true)];
  const max = [dv.getFloat32(16, true), dv.getFloat32(20, true), dv.getFloat32(24, true)];
  let o = 64;
  const align = (n: number) => { if (o % n) o += n - (o % n); };
  const geos: THREE.BufferGeometry[] = [];
  for (let L = 0; L < 3; L++) {
    const nv = dv.getUint32(28 + L * 12, true), ni = dv.getUint32(32 + L * 12, true), hasUV = dv.getUint32(36 + L * 12, true) === 1;
    const qp = new Uint16Array(buf, o, nv * 3); o += nv * 6;
    const qn = new Int8Array(buf, o, nv * 3); o += nv * 3;
    const g = new THREE.BufferGeometry();
    if (hasUV) {
      align(2);
      const qu = new Uint16Array(buf, o, nv * 2); o += nv * 4;
      const uv = new Float32Array(nv * 2);
      for (let i = 0; i < nv * 2; i++) uv[i] = qu[i] / 65535;
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    } else {
      const col = new Uint8Array(buf, o, nv * 3); o += nv * 3;
      const surf = new Uint8Array(buf, o, nv * 3); o += nv * 3;
      const lin = new Float32Array(nv * 3);
      for (let i = 0; i < nv * 3; i++) lin[i] = Math.pow(col[i] / 255, 2.2);
      g.setAttribute('color', new THREE.BufferAttribute(lin, 3));
      g.setAttribute('surf', new THREE.BufferAttribute(surf.slice(), 3, true));
    }
    const si = new Uint8Array(buf, o, nv * 4).slice(); o += nv * 4;
    const sw = new Uint8Array(buf, o, nv * 4).slice(); o += nv * 4;
    align(2);
    const idx = new Uint16Array(buf, o, ni).slice(); o += ni * 2;
    align(4);
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3);
    for (let i = 0; i < nv * 3; i++) {
      const k = i % 3;
      pos[i] = min[k] + (qp[i] / 65535) * (max[k] - min[k]);
      nor[i] = qn[i] / 127;
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4, true));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeBoundingBox();
    // Großzügige Kugel: Wackeln, Squash und Animation dürfen nicht abgeschnitten werden
    const sph = g.boundingBox!.getBoundingSphere(new THREE.Sphere());
    sph.radius *= 1.35;
    g.boundingSphere = sph;
    geos.push(g);
  }
  return geos;
}

/** Lädt alle Figuren (Geometrie + Texturen). Fehler einzelner Dateien führen zu Ersatzgeometrie, nicht zum Abbruch. */
export async function loadCharacterData(): Promise<void> {
  const { CHAR_IDS, CHAR_HASH } = await import('./charManifest.gen');
  const base = `${import.meta.env.BASE_URL}chars/`;
  await Promise.all(CHAR_IDS.map(async (id) => {
    if (assets.has(id)) return;
    try {
      const res = await fetch(`${base}${id}.json?v=${CHAR_HASH}`);
      if (!res.ok) return;
      const { gz } = (await res.json()) as { gz: string };
      const lods = decode(await gunzip(Uint8Array.from(atob(gz), (c) => c.charCodeAt(0)).buffer));
      const [color, normal] = await Promise.all([loadTexture(`${base}${id}_c.webp?v=${CHAR_HASH}`, true), loadTexture(`${base}${id}_n.webp?v=${CHAR_HASH}`, false)]);
      assets.set(id, { lods, color, normal });
    } catch (e) { console.warn('Figur nicht geladen:', id, e); }
  }));
}

export function characterAssets(id: string): CharAssets | null { return assets.get(id) ?? null; }
