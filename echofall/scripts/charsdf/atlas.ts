// UV-Abwicklung mit xatlas (WASM) für das Texturbacken der Figuren.
import { createRequire } from 'node:module';
import path from 'node:path';
// @ts-expect-error – ohne Typen
import { Api } from 'xatlasjs/dist/node/api.mjs';

const require = createRequire(import.meta.url);
const createXAtlasModule = require('xatlasjs/dist/node/xatlas.js');
const wasmPath = path.join(path.dirname(require.resolve('xatlasjs/dist/node/xatlas.js')), 'xatlas.wasm');

export interface AtlasInput { positions: Float32Array; indices: Uint16Array; scale: number }
export interface AtlasOutput { width: number; height: number; meshes: { positions: Float32Array; uvs: Float32Array; indices: Uint16Array; oldIndex: Uint16Array }[] }

let api: any = null;
async function getApi() {
  if (api) return api;
  const XAtlas = Api(createXAtlasModule);
  await new Promise<void>((res) => { api = new XAtlas(() => res(), () => wasmPath, undefined); });
  return api;
}

export async function unwrap(meshes: AtlasInput[], resolution: number, padding: number): Promise<AtlasOutput> {
  const a = await getApi();
  a.createAtlas();
  for (const m of meshes) a.addMesh(m.indices, m.positions, null, null, undefined, false, false, m.scale);
  // Texeldichte so wählen, dass alle Inseln (mit Rand) auf EINE Seite passen
  let area = 0;
  for (const m of meshes) {
    const P = m.positions, I = m.indices, s2 = m.scale * m.scale;
    for (let t = 0; t < I.length; t += 3) {
      const a0 = I[t] * 3, b0 = I[t + 1] * 3, c0 = I[t + 2] * 3;
      const ux = P[b0] - P[a0], uy = P[b0 + 1] - P[a0 + 1], uz = P[b0 + 2] - P[a0 + 2];
      const vx = P[c0] - P[a0], vy = P[c0 + 1] - P[a0 + 1], vz = P[c0 + 2] - P[a0 + 2];
      area += 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) * s2;
    }
  }
  let tpu = Math.sqrt((resolution * resolution * 0.55) / area);
  let res: any;
  for (let tries = 0; tries < 6; tries++) {
    res = a.generateAtlas({ maxIterations: 2, normalDeviationWeight: 2.5, roundnessWeight: 0.02, straightnessWeight: 6, maxCost: 2 }, { resolution: 0, texelsPerUnit: tpu, padding, bilinear: true, rotateCharts: true, bruteForce: false, blockAlign: false });
    if (res.atlasCount <= 1 && Math.max(res.width, res.height) <= resolution * 1.02) break;
    tpu *= 0.9 * resolution / Math.max(res.width, res.height, resolution * 1.05);
  }
  if (res.atlasCount > 1) throw new Error('Atlas passt nicht auf eine Seite');
  const out: AtlasOutput = { width: res.width, height: res.height, meshes: [] };
  // xatlas liefert normierte UVs; auf ein quadratisches Atlasformat (Seitenverhältnis erhalten) umrechnen
  const mx = Math.max(res.width, res.height), sx = res.width / mx, sy = res.height / mx;
  for (const mm of res.meshes) {
    const uv = new Float32Array(mm.vertex.coords1.length);
    for (let i = 0; i < uv.length; i += 2) { uv[i] = mm.vertex.coords1[i] * sx; uv[i + 1] = mm.vertex.coords1[i + 1] * sy; }
    out.meshes.push({ positions: mm.vertex.vertices, uvs: uv, indices: new Uint16Array(mm.index), oldIndex: new Uint16Array(mm.oldIndexes) });
  }
  a.destroyAtlas();
  return out;
}
