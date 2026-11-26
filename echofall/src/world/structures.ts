// Bausteine der Welt: begehbare Häuser (mehrstöckig, Türen, Fenster, Treppen), Türme mit Leitern,
// Lagerhallen, Requisiten (Container, Kisten, Fässer, Zäune …).
import * as THREE from 'three';
import type { BuildCtx, BuildingNav } from './buildctx';
import type { MatKey } from '../render/materials';
import type { SurfaceMat } from './collision';

export type Side = 'n' | 's' | 'e' | 'w';

export interface BuildingStyle {
  wall: MatKey; wallColor: string; trim: string; surface: SurfaceMat;
  floorMat: MatKey; floorColor: string;
  roof: 'flat' | 'gable' | 'none'; roofMat: MatKey; roofColor: string;
  base: MatKey; baseColor: string;
  doorColor: string;
  awning?: string;
}

export const STYLES: Record<string, BuildingStyle> = {
  cityA: { wall: 'brick', wallColor: '#c9744f', trim: '#efe3cf', surface: 'concrete', floorMat: 'wood', floorColor: '#b78a5c', roof: 'flat', roofMat: 'concrete', roofColor: '#8f8f96', base: 'concrete', baseColor: '#9a9a9a', doorColor: '#3b5b7a' },
  cityB: { wall: 'plaster', wallColor: '#7fb5c9', trim: '#ffffff', surface: 'concrete', floorMat: 'concrete', floorColor: '#bdb6aa', roof: 'flat', roofMat: 'concrete', roofColor: '#8a8f99', base: 'concrete', baseColor: '#8a8a8a', doorColor: '#f2c14e' },
  cityC: { wall: 'plaster', wallColor: '#f0d58c', trim: '#c96a3b', surface: 'concrete', floorMat: 'wood', floorColor: '#c49a6c', roof: 'flat', roofMat: 'concrete', roofColor: '#9a948a', base: 'stone', baseColor: '#8c8378', doorColor: '#6b3a2a' },
  cityD: { wall: 'concrete', wallColor: '#d7dde4', trim: '#4a90c2', surface: 'concrete', floorMat: 'concrete', floorColor: '#c8c8c8', roof: 'flat', roofMat: 'concrete', roofColor: '#7d838c', base: 'concrete', baseColor: '#6c737c', doorColor: '#2c3e50' },
  cityE: { wall: 'brick', wallColor: '#8e5a8c', trim: '#f4e1b0', surface: 'concrete', floorMat: 'wood', floorColor: '#a67c52', roof: 'flat', roofMat: 'concrete', roofColor: '#7f7a85', base: 'concrete', baseColor: '#777', doorColor: '#f4e1b0' },
  cottage: { wall: 'plaster', wallColor: '#f3ead7', trim: '#6b4226', surface: 'wood', floorMat: 'wood', floorColor: '#a8774a', roof: 'gable', roofMat: 'roof', roofColor: '#b5533c', base: 'stone', baseColor: '#8d8478', doorColor: '#5a7d4a' },
  cottageBlue: { wall: 'wood', wallColor: '#8fb3d9', trim: '#ffffff', surface: 'wood', floorMat: 'wood', floorColor: '#a8774a', roof: 'gable', roofMat: 'roof', roofColor: '#4f5d75', base: 'stone', baseColor: '#8d8478', doorColor: '#c0392b' },
  barn: { wall: 'wood', wallColor: '#b23a2e', trim: '#f4efe6', surface: 'wood', floorMat: 'wood', floorColor: '#9c7648', roof: 'gable', roofMat: 'roof', roofColor: '#5d5d63', base: 'stone', baseColor: '#7c7468', doorColor: '#f4efe6' },
  beach: { wall: 'wood', wallColor: '#f7c6a3', trim: '#ffffff', surface: 'wood', floorMat: 'wood', floorColor: '#d8b98a', roof: 'gable', roofMat: 'roof', roofColor: '#3fa7a0', base: 'wood', baseColor: '#9a7b56', doorColor: '#3fa7a0', awning: '#ff7f6b' },
  beach2: { wall: 'wood', wallColor: '#bfe3d0', trim: '#ffffff', surface: 'wood', floorMat: 'wood', floorColor: '#d8b98a', roof: 'gable', roofMat: 'roof', roofColor: '#e8875b', base: 'wood', baseColor: '#9a7b56', doorColor: '#e8875b', awning: '#5ab8ff' },
  swamp: { wall: 'wood', wallColor: '#6f6a4f', trim: '#4a3f2a', surface: 'wood', floorMat: 'wood', floorColor: '#6b5638', roof: 'gable', roofMat: 'roof', roofColor: '#4d5a3a', base: 'wood', baseColor: '#4f4232', doorColor: '#3a3326' },
  industrial: { wall: 'metalWall', wallColor: '#a7b0b8', trim: '#e2b33c', surface: 'metal', floorMat: 'concrete', floorColor: '#9d9d9d', roof: 'flat', roofMat: 'metalWall', roofColor: '#7c858d', base: 'concrete', baseColor: '#808080', doorColor: '#e2b33c' },
  industrial2: { wall: 'metalWall', wallColor: '#c4644a', trim: '#2f3640', surface: 'metal', floorMat: 'concrete', floorColor: '#9d9d9d', roof: 'flat', roofMat: 'metalWall', roofColor: '#6c737a', base: 'concrete', baseColor: '#808080', doorColor: '#2f3640' },
  desert: { wall: 'plaster', wallColor: '#e2b884', trim: '#9c5b33', surface: 'stone', floorMat: 'stone', floorColor: '#c9a27a', roof: 'flat', roofMat: 'plaster', roofColor: '#d5a873', base: 'plaster', baseColor: '#c49a6c', doorColor: '#2f6f73', awning: '#2f6f73' },
  desert2: { wall: 'plaster', wallColor: '#f1d3a8', trim: '#c0392b', surface: 'stone', floorMat: 'stone', floorColor: '#c9a27a', roof: 'flat', roofMat: 'plaster', roofColor: '#e1bd8f', base: 'plaster', baseColor: '#c49a6c', doorColor: '#7a3b2a', awning: '#e0b778' },
  castle: { wall: 'stone', wallColor: '#a8a49a', trim: '#6f6a60', surface: 'stone', floorMat: 'wood', floorColor: '#8a6a44', roof: 'flat', roofMat: 'stone', roofColor: '#8f8b80', base: 'stone', baseColor: '#7d796f', doorColor: '#5a3a1e' },
  lab: { wall: 'concrete', wallColor: '#eef2f5', trim: '#36c5f0', surface: 'concrete', floorMat: 'concrete', floorColor: '#dfe5ea', roof: 'flat', roofMat: 'concrete', roofColor: '#c4ccd3', base: 'concrete', baseColor: '#9aa3ab', doorColor: '#36c5f0' },
  military: { wall: 'concrete', wallColor: '#8a9070', trim: '#4f5440', surface: 'concrete', floorMat: 'concrete', floorColor: '#8c8c80', roof: 'flat', roofMat: 'concrete', roofColor: '#6f7560', base: 'concrete', baseColor: '#666b58', doorColor: '#3e4433' },
  timber: { wall: 'wood', wallColor: '#9b6b43', trim: '#4a2f1c', surface: 'wood', floorMat: 'wood', floorColor: '#8a6038', roof: 'gable', roofMat: 'roof', roofColor: '#3f6b3a', base: 'stone', baseColor: '#7d796f', doorColor: '#4a2f1c' },
  mall: { wall: 'concrete', wallColor: '#f4f1ea', trim: '#ff7f6b', surface: 'concrete', floorMat: 'concrete', floorColor: '#e8e2d6', roof: 'flat', roofMat: 'concrete', roofColor: '#b9b4aa', base: 'concrete', baseColor: '#a0a0a0', doorColor: '#5ab8ff', awning: '#ff7f6b' },
};

const T = 0.3;          // Wandstärke
export const FH = 3.4;  // Geschosshöhe
const SLAB = 0.25;
const DOOR_W = 1.5, DOOR_H = 2.5;
const WIN_W = 1.3, WIN_Y0 = 1.0, WIN_Y1 = 2.3;

interface Opening { a: number; b: number; y0: number; y1: number; door?: boolean; window?: boolean }

/** Wand mit Öffnungen entlang einer Achse (Weltkoordinaten). */
function wall(ctx: BuildCtx, axis: 'x' | 'z', fixMin: number, fixMax: number, from: number, to: number, yb: number, yt: number, ops: Opening[], st: BuildingStyle, outward: number) {
  const box = (a: number, b: number, y0: number, y1: number, mat: MatKey = st.wall, color: string = st.wallColor, surf: SurfaceMat | null = st.surface) =>
    axis === 'x' ? ctx.solid(a, y0, fixMin, b, y1, fixMax, mat, color, surf) : ctx.solid(fixMin, y0, a, fixMax, y1, b, mat, color, surf);
  const sorted = [...ops].sort((p, q) => p.a - q.a);
  let cur = from;
  for (const o of sorted) {
    if (o.a > cur) box(cur, o.a, yb, yt);
    if (o.y0 > 0) box(o.a, o.b, yb, yb + o.y0);
    if (yb + o.y1 < yt) box(o.a, o.b, yb + o.y1, yt);
    // Rahmen / Fensterbank (nur Optik, dünn, nach außen versetzt)
    if (o.window) {
      const f0 = outward > 0 ? fixMax : fixMin - 0.08, f1 = f0 + 0.08;
      const fb = (a: number, b: number, y0: number, y1: number) =>
        axis === 'x' ? ctx.solid(a, y0, f0, b, y1, f1, 'paint', st.trim, null) : ctx.solid(f0, y0, a, f1, y1, b, 'paint', st.trim, null);
      fb(o.a - 0.1, o.b + 0.1, yb + o.y0 - 0.12, yb + o.y0);
      fb(o.a - 0.1, o.b + 0.1, yb + o.y1, yb + o.y1 + 0.1);
      fb(o.a - 0.1, o.a, yb + o.y0, yb + o.y1);
      fb(o.b, o.b + 0.1, yb + o.y0, yb + o.y1);
      // Fensterkreuz-Sprosse
      const mid = (o.a + o.b) / 2;
      const g0 = (fixMin + fixMax) / 2 - 0.02, g1 = g0 + 0.04;
      if (axis === 'x') ctx.solid(mid - 0.03, yb + o.y0, g0, mid + 0.03, yb + o.y1, g1, 'paint', st.trim, null);
      else ctx.solid(g0, yb + o.y0, mid - 0.03, g1, yb + o.y1, mid + 0.03, 'paint', st.trim, null);
    }
    if (o.door) {
      const f0 = outward > 0 ? fixMax : fixMin - 0.1, f1 = f0 + 0.1;
      const fb = (a: number, b: number, y0: number, y1: number) =>
        axis === 'x' ? ctx.solid(a, y0, f0, b, y1, f1, 'paint', st.trim, null) : ctx.solid(f0, y0, a, f1, y1, b, 'paint', st.trim, null);
      fb(o.a - 0.15, o.a, yb, yb + o.y1 + 0.15);
      fb(o.b, o.b + 0.15, yb, yb + o.y1 + 0.15);
      fb(o.a - 0.15, o.b + 0.15, yb + o.y1, yb + o.y1 + 0.15);
    }
    cur = Math.max(cur, o.b);
  }
  if (cur < to) box(cur, to, yb, yt);
}

export interface HouseSpec {
  x: number; z: number; w: number; d: number; floors: number; style: BuildingStyle;
  doors: Side[]; loot?: number; interior?: boolean; windows?: boolean; furniture?: boolean; baseY?: number;
  /** Versteckter Raum hinter zerstörbarer Wand (Tresor-Loot) */
  vault?: boolean;
  rooftop?: boolean;
  sign?: string;
}

/** Baut ein begehbares Haus. Liefert die Navigationsdaten. */
export function house(ctx: BuildCtx, s: HouseSpec): BuildingNav {
  const { w, d, style: st } = s;
  // Ohne Platz für ein Treppenhaus gibt es keine oberen Etagen (sonst wären sie unerreichbar)
  const floors = s.floors > 1 && !(w >= 10 && d >= 8) ? 1 : s.floors;
  const minX = s.x - w / 2, maxX = s.x + w / 2, minZ = s.z - d / 2, maxZ = s.z + d / 2;
  const gmax = ctx.groundMax(minX, minZ, maxX, maxZ), gmin = ctx.groundMin(minX, minZ, maxX, maxZ);
  const y0 = s.baseY ?? gmax + 0.1;
  const ft = (f: number) => y0 + SLAB + f * FH; // Oberkante Boden der Etage f
  const rng = ctx.rng;
  const nav: BuildingNav = { id: ctx.buildings.length, poi: ctx.poi, minX, minZ, maxX, maxZ, baseY: ft(0), floorH: FH, floors, doors: [], stairs: [], passages: [] };

  // Fundament bis unter das Terrain
  ctx.solid(minX - 0.15, Math.min(gmin, y0) - 1.5, minZ - 0.15, maxX + 0.15, ft(0), maxZ + 0.15, st.base, st.baseColor, 'concrete');
  // Eingangsstufen
  const hasStairs = floors > 1 && w >= 10 && d >= 8;
  const sx0 = minX + T + 1.6, L = FH * 1.55, sx1 = sx0 + L;
  const laneA0 = maxZ - T - 1.5, laneA1 = maxZ - T, laneB0 = maxZ - T - 3.0, laneB1 = laneA0;
  const bandMin = hasStairs ? laneB0 : maxZ - T;

  // Partitionswand-Position
  const partition = (s.interior ?? true) && w >= 12;
  const xp = maxX - T - Math.max(3.5, w * 0.38);
  const partDoorZ = minZ + T + (bandMin - minZ - T) * 0.5;
  if (partition) nav.passages.push({ x: xp, z: partDoorZ });
  // Das Treppenhaus-Band verbindet ebenfalls beide Hälften
  if (partition && hasStairs) nav.passages.push({ x: xp, z: (bandMin + maxZ - T) / 2 });

  for (let f = 0; f < floors; f++) {
    const yb = ft(f), yt = ft(f + 1) - (f === floors - 1 ? 0 : 0);
    // Öffnungen je Seite
    const sideOps = (side: Side, len0: number, len1: number): Opening[] => {
      const ops: Opening[] = [];
      let doorPos: number | null = null;
      if (f === 0 && s.doors.includes(side)) {
        if (side === 'e' || side === 'w') doorPos = (len0 + Math.min(len1, bandMin)) / 2;
        else doorPos = (len0 + len1) / 2 + (partition && side === 's' ? -(maxX - xp) / 2 + 0.0 : 0);
        if (side === 's' && partition) doorPos = (minX + xp) / 2;
        ops.push({ a: doorPos - DOOR_W / 2, b: doorPos + DOOR_W / 2, y0: 0, y1: DOOR_H, door: true });
      }
      if (s.windows !== false) {
        const len = len1 - len0;
        const n = Math.max(0, Math.floor((len - 1.5) / 3.3));
        for (let i = 0; i < n; i++) {
          const c = len0 + ((i + 0.5) * len) / n;
          if (doorPos !== null && Math.abs(c - doorPos) < 1.9) continue;
          if (partition && (side === 'n' || side === 's') && Math.abs(c - xp) < 1.1) continue;
          ops.push({ a: c - WIN_W / 2, b: c + WIN_W / 2, y0: WIN_Y0, y1: WIN_Y1, window: true });
        }
      }
      return ops;
    };
    wall(ctx, 'x', minZ, minZ + T, minX, maxX, yb, yt, sideOps('s', minX, maxX), st, -1);
    wall(ctx, 'x', maxZ - T, maxZ, minX, maxX, yb, yt, sideOps('n', minX, maxX), st, 1);
    wall(ctx, 'z', minX, minX + T, minZ + T, maxZ - T, yb, yt, sideOps('w', minZ + T, maxZ - T), st, -1);
    wall(ctx, 'z', maxX - T, maxX, minZ + T, maxZ - T, yb, yt, sideOps('e', minZ + T, maxZ - T), st, 1);

    // Geschossdecke (Boden der Etage f+1) mit Treppenloch
    const slabY0 = ft(f + 1) - SLAB, slabY1 = ft(f + 1);
    const isRoof = f === floors - 1;
    const iX0 = minX + T, iX1 = maxX - T, iZ0 = minZ + T, iZ1 = maxZ - T;
    if (!isRoof && hasStairs) {
      const lane = f % 2 === 0 ? [laneA0, laneA1] : [laneB0, laneB1];
      // Decke um das Loch herum
      ctx.solid(iX0, slabY0, iZ0, iX1, slabY1, lane[0], st.floorMat, st.floorColor, st.surface);
      if (lane[1] < iZ1) ctx.solid(iX0, slabY0, lane[1], iX1, slabY1, iZ1, st.floorMat, st.floorColor, st.surface);
      ctx.solid(iX0, slabY0, lane[0], sx0, slabY1, lane[1], st.floorMat, st.floorColor, st.surface);
      ctx.solid(sx1, slabY0, lane[0], iX1, slabY1, lane[1], st.floorMat, st.floorColor, st.surface);
      // Geländer: Sackgassen-Kante und Innenkanten
      const railY0 = slabY1, railY1 = slabY1 + 1.0, rc = st.trim;
      const deadX = f % 2 === 0 ? sx0 : sx1;
      ctx.solid(deadX - 0.06, railY0, lane[0], deadX + 0.06, railY1, lane[1], 'paint', rc, 'metal');
      if (f % 2 === 0) {
        ctx.solid(sx0, railY0, lane[0] - 0.06, sx1, railY1, lane[0] + 0.06, 'paint', rc, 'metal');
      } else {
        ctx.solid(sx0, railY0, lane[0] - 0.06, sx1, railY1, lane[0] + 0.06, 'paint', rc, 'metal');
        ctx.solid(sx0, railY0, lane[1] - 0.06, sx1, railY1, lane[1] + 0.06, 'paint', rc, 'metal');
      }
    } else {
      ctx.solid(iX0, slabY0, iZ0, iX1, slabY1, iZ1, isRoof ? st.roofMat : st.floorMat, isRoof ? st.roofColor : st.floorColor, st.surface);
    }
    // Innenboden-Optik der Etage f (dünne Lage, damit das Bodenmaterial sichtbar ist)
    if (f === 0) ctx.solid(iX0, yb - 0.02, iZ0, iX1, yb, iZ1, st.floorMat, st.floorColor, null);

    // Treppe f -> f+1
    if (!isRoof && hasStairs) {
      const even = f % 2 === 0;
      const lz0 = even ? laneA0 : laneB0, lz1 = even ? laneA1 : laneB1;
      ctx.col.addRamp({ minX: sx0, maxX: sx1, minZ: lz0, maxZ: lz1, y0: yb, y1: ft(f + 1), axis: 'x', dir: even ? 1 : -1, mat: 'wood' });
      const steps = 14;
      for (let i = 0; i < steps; i++) {
        const sxA = even ? sx0 + (L * i) / steps : sx1 - (L * (i + 1)) / steps;
        const sxB = sxA + L / steps;
        const top = yb + ((i + 1) * (ft(f + 1) - yb)) / steps;
        ctx.solid(sxA, Math.max(yb, top - 0.6), lz0 + 0.05, sxB, top, lz1 - 0.05, 'wood', st.floorColor, null);
      }
      nav.stairs.push({
        bottom: { x: even ? sx0 - 0.8 : sx1 + 0.8, y: yb, z: (lz0 + lz1) / 2 },
        top: { x: even ? sx1 + 0.8 : sx0 - 0.8, y: ft(f + 1), z: (lz0 + lz1) / 2 },
      });
    }

    // Trennwand mit Durchgang
    if (partition) {
      const ops: Opening[] = [{ a: partDoorZ - 0.7, b: partDoorZ + 0.7, y0: 0, y1: 2.4 }];
      wall(ctx, 'z', xp - T / 2, xp + T / 2, minZ + T, bandMin, yb, ft(f + 1) - SLAB, ops, { ...st, wall: 'plaster', wallColor: '#ece6da' }, 1);
    }

    // Möbel & Loot
    if (s.furniture !== false) furnishFloor(ctx, s, f, yb, iX0, iX1, iZ0, hasStairs ? laneB0 : iZ1, partition ? xp : null);
    const lootChance = s.loot ?? 0.6;
    const rx0 = iX0 + 0.9, rx1 = iX1 - 0.9, rz0 = iZ0 + 0.9, rz1 = (hasStairs ? laneB0 : iZ1) - 0.9;
    if (rx1 > rx0 && rz1 > rz0) {
      if (rng.chance(lootChance)) {
        // Truhe an einer Wand
        const alongX = rng.chance(0.5);
        const cx = alongX ? rng.range(rx0, rx1) : rng.chance(0.5) ? iX0 + 0.55 : iX1 - 0.55;
        const cz = alongX ? (rng.chance(0.5) ? iZ0 + 0.55 : rz1 + 0.35) : rng.range(rz0, rz1);
        const rot = alongX ? (cz < s.z ? 0 : Math.PI) : cx < s.x ? Math.PI / 2 : -Math.PI / 2;
        ctx.addChest(cx, yb, cz, rot, rng.chance(0.07) ? 'rareChest' : 'chest', true, nav.id, f);
      }
      const nl = rng.int(0, 2);
      for (let i = 0; i < nl; i++) ctx.addLoot(rng.range(rx0, rx1), yb, rng.range(rz0, rz1));
      if (rng.chance(0.25)) ctx.addChest(rng.range(rx0, rx1), yb, rng.range(rz0, rz1), rng.range(0, 6.28), 'ammoBox', true, nav.id, f);
    }
  }

  // Dach
  const top = ft(floors);
  if (st.roof === 'flat' || st.roof === 'none') {
    if (st.roof === 'flat') {
      // Brüstung
      const pc = st.trim;
      ctx.solid(minX, top, minZ, maxX, top + 0.8, minZ + 0.25, st.wall, st.wallColor, st.surface);
      ctx.solid(minX, top, maxZ - 0.25, maxX, top + 0.8, maxZ, st.wall, st.wallColor, st.surface);
      ctx.solid(minX, top, minZ + 0.25, minX + 0.25, top + 0.8, maxZ - 0.25, st.wall, st.wallColor, st.surface);
      ctx.solid(maxX - 0.25, top, minZ + 0.25, maxX, top + 0.8, maxZ - 0.25, st.wall, st.wallColor, st.surface);
      ctx.solid(minX - 0.08, top + 0.8, minZ - 0.08, maxX + 0.08, top + 0.92, maxZ + 0.08, 'paint', pc, null);
      if (s.rooftop !== false && w * d > 60) rooftopClutter(ctx, minX, minZ, maxX, maxZ, top);
    }
  } else {
    gableRoof(ctx, minX - 0.4, minZ - 0.4, maxX + 0.4, maxZ + 0.4, top, st, w >= d ? 'x' : 'z');
  }
  // Gesimsband zwischen den Etagen (Optik)
  for (let f = 1; f < floors; f++) {
    const y = ft(f) - 0.12;
    ctx.solid(minX - 0.06, y, minZ - 0.06, maxX + 0.06, y + 0.18, maxZ + 0.06, 'paint', st.trim, null, 0b110011);
  }
  // Markise über Türen
  if (st.awning) for (const side of s.doors) awning(ctx, side, minX, minZ, maxX, maxZ, ft(0) + DOOR_H + 0.35, st.awning, partition ? xp : null, bandMin);
  if (s.sign) shopSign(ctx, s, minX, minZ, maxX, ft(0) + DOOR_H + 0.9, s.sign);

  // Türen & Navigation
  for (const side of s.doors) {
    const dz = (minZ + T + Math.min(maxZ - T, bandMin)) / 2;
    let dx = (minX + maxX) / 2;
    if (side === 's' && partition) dx = (minX + xp) / 2;
    let hx = 0, hz = 0, axis: 'x' | 'z' = 'x', outX = 0, outZ = 0, inX = 0, inZ = 0;
    if (side === 's') { hx = dx - DOOR_W / 2; hz = minZ + T / 2; axis = 'x'; outX = dx; outZ = minZ - 1.4; inX = dx; inZ = minZ + 1.6; }
    if (side === 'n') { hx = dx - DOOR_W / 2; hz = maxZ - T / 2; axis = 'x'; outX = dx; outZ = maxZ + 1.4; inX = dx; inZ = maxZ - 1.6; }
    if (side === 'w') { hx = minX + T / 2; hz = dz - DOOR_W / 2; axis = 'z'; outX = minX - 1.4; outZ = dz; inX = minX + 1.6; inZ = dz; }
    if (side === 'e') { hx = maxX - T / 2; hz = dz - DOOR_W / 2; axis = 'z'; outX = maxX + 1.4; outZ = dz; inX = maxX - 1.6; inZ = dz; }
    addDoor(ctx, hx, hz, ft(0), axis, st.doorColor, side === 's' || side === 'e' ? 1 : -1);
    nav.doors.push({ out: { x: outX, y: ctx.ground(outX, outZ), z: outZ }, in: { x: inX, y: ft(0), z: inZ } });
    // Treppenstufen vor der Tür, falls das Fundament hoch steht
    const rise = ft(0) - ctx.ground(outX, outZ);
    if (rise > 0.35) {
      const n = Math.min(6, Math.ceil(rise / 0.35));
      for (let i = 0; i < n; i++) {
        const h = ft(0) - (rise * i) / n;
        const off = 0.5 + i * 0.45;
        if (side === 's') ctx.solid(dx - 1.1, h - 2, minZ - off, dx + 1.1, h, minZ - off + 0.45, st.base, st.baseColor, 'concrete');
        if (side === 'n') ctx.solid(dx - 1.1, h - 2, maxZ + off - 0.45, dx + 1.1, h, maxZ + off, st.base, st.baseColor, 'concrete');
        if (side === 'w') ctx.solid(minX - off, h - 2, dz - 1.1, minX - off + 0.45, h, dz + 1.1, st.base, st.baseColor, 'concrete');
        if (side === 'e') ctx.solid(maxX + off - 0.45, h - 2, dz - 1.1, maxX + off, h, dz + 1.1, st.base, st.baseColor, 'concrete');
      }
    }
  }

  // Versteckter Tresorraum (an der Ostwand außen angebaut, Zugang durch zerstörbare Wandplatte)
  if (s.vault) {
    const vx0 = maxX, vx1 = maxX + 3.2, vz0 = s.z - 1.6, vz1 = s.z + 1.6, vy = ft(0);
    ctx.solid(vx0, y0 - 1, vz0 - T, vx1 + T, vy + 3.0, vz0, 'concrete', '#6f7560', 'concrete');
    ctx.solid(vx0, y0 - 1, vz1, vx1 + T, vy + 3.0, vz1 + T, 'concrete', '#6f7560', 'concrete');
    ctx.solid(vx1, y0 - 1, vz0, vx1 + T, vy + 3.0, vz1, 'concrete', '#6f7560', 'concrete');
    ctx.solid(vx0, vy + 2.7, vz0, vx1, vy + 3.0, vz1, 'concrete', '#6f7560', 'concrete');
    ctx.solid(vx0, y0 - 1, vz0, vx1, vy, vz1, 'concrete', '#5a5f4c', 'concrete');
    ctx.addChest(vx0 + 1.8, vy, s.z, -Math.PI / 2, 'rareChest', true, nav.id, 0);
    ctx.addLoot(vx0 + 1.0, vy, s.z + 1.0, 'vault');
    ctx.lights.push({ x: vx0 + 1.6, y: vy + 2.4, z: s.z, color: '#ffd27a' });
  }

  ctx.buildings.push(nav);
  return nav;
}

function addDoor(ctx: BuildCtx, hx: number, hz: number, y: number, axis: 'x' | 'z', color: string, openSign: number) {
  const box = axis === 'x'
    ? ctx.col.addBox(hx, y, hz - 0.06, hx + DOOR_W, y + DOOR_H, hz + 0.06, 'wood', 'door')
    : ctx.col.addBox(hx - 0.06, y, hz, hx + 0.06, y + DOOR_H, hz + DOOR_W, 'wood', 'door');
  const door = { id: ctx.doors.length, hx, hz, y, axis, width: DOOR_W, height: DOOR_H, color, box, open: false, openSign, angle: 0 };
  box.ref = door;
  ctx.doors.push(door);
}

function gableRoof(ctx: BuildCtx, minX: number, minZ: number, maxX: number, maxZ: number, y: number, st: BuildingStyle, ridge: 'x' | 'z') {
  const span = ridge === 'x' ? maxZ - minZ : maxX - minX;
  const h = Math.min(4.2, span * 0.42);
  const mid = ridge === 'x' ? (minZ + maxZ) / 2 : (minX + maxX) / 2;
  // Begehbare Dachflächen als Rampen
  if (ridge === 'x') {
    ctx.col.addRamp({ minX, maxX, minZ, maxZ: mid, y0: y, y1: y + h, axis: 'z', dir: 1, mat: 'wood' });
    ctx.col.addRamp({ minX, maxX, minZ: mid, maxZ, y0: y, y1: y + h, axis: 'z', dir: -1, mat: 'wood' });
  } else {
    ctx.col.addRamp({ minX, maxX: mid, minZ, maxZ, y0: y, y1: y + h, axis: 'x', dir: 1, mat: 'wood' });
    ctx.col.addRamp({ minX: mid, maxX, minZ, maxZ, y0: y, y1: y + h, axis: 'x', dir: -1, mat: 'wood' });
  }
  // Optik: Prisma aus zwei geneigten Platten + Giebeldreiecke
  const len = ridge === 'x' ? maxX - minX : maxZ - minZ;
  const slopeLen = Math.hypot(span / 2, h);
  const ang = Math.atan2(h, span / 2);
  const tile = 2;
  for (const sgn of [-1, 1]) {
    const g = new THREE.BoxGeometry(ridge === 'x' ? len : slopeLen, 0.22, ridge === 'x' ? slopeLen : len);
    // UVs grob skalieren
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (ridge === 'x' ? len : slopeLen) / tile, uv.getY(i) * slopeLen / tile);
    const m = new THREE.Matrix4();
    if (ridge === 'x') m.makeRotationX(-sgn * ang); else m.makeRotationZ(sgn * ang);
    g.applyMatrix4(m);
    const cx = ridge === 'x' ? (minX + maxX) / 2 : mid - sgn * (span / 4);
    const cz = ridge === 'x' ? mid - sgn * (span / 4) : (minZ + maxZ) / 2;
    g.translate(cx, y + h / 2 + 0.1, cz);
    ctx.visual(g, st.roofColor, st.roofMat, cx, cz);
  }
  // Giebel
  const shape = new THREE.Shape();
  shape.moveTo(-span / 2 + 0.4, 0); shape.lineTo(span / 2 - 0.4, 0); shape.lineTo(0, h - 0.15); shape.closePath();
  const gg = new THREE.ExtrudeGeometry(shape, { depth: 0.3, bevelEnabled: false });
  for (const end of [0, 1]) {
    const g = gg.clone();
    const m = new THREE.Matrix4();
    if (ridge === 'x') {
      m.makeRotationY(Math.PI / 2);
      g.applyMatrix4(m);
      g.translate(end ? maxX - 0.7 : minX + 0.4, y, mid);
    } else {
      g.translate(mid, y, end ? maxZ - 0.7 : minZ + 0.4);
    }
    ctx.visual(g, st.wallColor, 'paint', mid, mid);
  }
  // Schornstein
  if (ctx.rng.chance(0.6)) {
    const cx = ridge === 'x' ? minX + (maxX - minX) * 0.3 : mid + span * 0.18;
    const cz = ridge === 'x' ? mid + span * 0.18 : minZ + (maxZ - minZ) * 0.3;
    ctx.solid(cx - 0.45, y + h * 0.3, cz - 0.45, cx + 0.45, y + h + 1.1, cz + 0.45, 'brick', '#9c5a45', 'stone');
    if (ctx.rng.chance(0.5)) ctx.smokeEmitters.push({ x: cx, y: y + h + 1.2, z: cz, rate: 0.6, color: '#d8d8d8' });
  }
}

function awning(ctx: BuildCtx, side: Side, minX: number, minZ: number, maxX: number, maxZ: number, y: number, color: string, xp: number | null, bandMin: number) {
  const dx = side === 's' && xp !== null ? (minX + xp) / 2 : (minX + maxX) / 2;
  const dz = (minZ + T + Math.min(maxZ - T, bandMin)) / 2;
  const depth = 1.4, half = 1.4;
  const stripe = (x0: number, z0: number, x1: number, z1: number) => ctx.solid(x0, y, z0, x1, y + 0.12, z1, 'cloth', color, null);
  if (side === 's') stripe(dx - half, minZ - depth, dx + half, minZ);
  if (side === 'n') stripe(dx - half, maxZ, dx + half, maxZ + depth);
  if (side === 'w') stripe(minX - depth, dz - half, minX, dz + half);
  if (side === 'e') stripe(maxX, dz - half, maxX + depth, dz + half);
}

function shopSign(ctx: BuildCtx, s: HouseSpec, minX: number, minZ: number, maxX: number, y: number, color: string) {
  const w = Math.min(5, (maxX - minX) * 0.6);
  const cx = (minX + maxX) / 2 - (s.w >= 12 ? (maxX - minX) * 0.18 : 0);
  // Dunkler Rahmen an der Wand, davor die leuchtende Schildfläche
  ctx.solid(cx - w / 2 - 0.1, y - 0.08, minZ - 0.12, cx + w / 2 + 0.1, y + 0.88, minZ, 'paint', '#2a2a30', null);
  ctx.solid(cx - w / 2, y, minZ - 0.2, cx + w / 2, y + 0.8, minZ - 0.12, 'glow', color, null);
}

function rooftopClutter(ctx: BuildCtx, minX: number, minZ: number, maxX: number, maxZ: number, y: number) {
  const rng = ctx.rng;
  const n = rng.int(1, 3);
  for (let i = 0; i < n; i++) {
    const kind = rng.int(0, 2);
    const cx = rng.range(minX + 2, maxX - 2), cz = rng.range(minZ + 2, maxZ - 2);
    if (kind === 0) { // Klimaanlage
      ctx.solid(cx - 0.8, y, cz - 0.6, cx + 0.8, y + 1.0, cz + 0.6, 'metalWall', '#c8ced4', 'metal');
      ctx.solid(cx - 0.5, y + 1.0, cz - 0.4, cx + 0.5, y + 1.05, cz + 0.4, 'paint', '#3a3f45', null);
    } else if (kind === 1) { // Wassertank auf Stelzen
      const g = new THREE.CylinderGeometry(1.1, 1.1, 2.0, 14);
      g.translate(cx, y + 2.6, cz);
      ctx.visual(g, '#8a6a44', 'wood', cx, cz);
      const r = new THREE.ConeGeometry(1.25, 0.8, 14); r.translate(cx, y + 4.0, cz);
      ctx.visual(r, '#5d5d63', 'roof', cx, cz);
      for (const [ox, oz] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]]) ctx.solid(cx + ox - 0.08, y, cz + oz - 0.08, cx + ox + 0.08, y + 1.6, cz + oz + 0.08, 'wood', '#5a4632', null);
      ctx.col.addCyl(cx, cz, 1.1, y + 1.6, y + 3.6, 'wood');
    } else { // Lüftungsschacht
      ctx.solid(cx - 0.4, y, cz - 0.4, cx + 0.4, y + 1.4, cz + 0.4, 'metalWall', '#9aa3ad', 'metal');
      ctx.solid(cx - 0.55, y + 1.4, cz - 0.55, cx + 0.55, y + 1.55, cz + 0.55, 'metalWall', '#7d858f', null);
    }
  }
}

/** Einrichtung: Tische, Regale, Betten, Sofas, Kisten – als Deckung und Atmosphäre. */
function furnishFloor(ctx: BuildCtx, s: HouseSpec, f: number, y: number, x0: number, x1: number, z0: number, z1: number, xp: number | null) {
  const rng = ctx.rng;
  const items = rng.int(1, 3) + (s.w * s.d > 120 ? 1 : 0);
  const wood = ['#8a5a32', '#a8774a', '#6b4426', '#c49a6c'];
  const fabric = ['#c0392b', '#3a7bd5', '#2f6f73', '#e0b778', '#8e5a8c', '#5fae3a'];
  for (let i = 0; i < items; i++) {
    const kind = rng.int(0, 5);
    // Entlang einer Wand platzieren (Süd- oder Westwand), mit Abstand zu Türöffnungen in der Mitte
    const onSouth = rng.chance(0.5);
    let cx: number, cz: number;
    if (onSouth) { cx = rng.chance(0.5) ? rng.range(x0 + 1, (x0 + x1) / 2 - 1.6) : rng.range((x0 + x1) / 2 + 1.6, x1 - 1); cz = z0 + 0.6; }
    else { cx = x0 + 0.6; cz = rng.range(z0 + 1.5, z1 - 1.5); }
    if (xp !== null && Math.abs(cx - xp) < 1.2) continue;
    if (!(cx > x0 && cx < x1 && cz > z0 && cz < z1)) continue;
    const c = rng.pick(wood);
    switch (kind) {
      case 0: { // Tisch
        const tx = onSouth ? cx : cx + 0.6, tz = onSouth ? cz + 0.6 : cz;
        ctx.solid(tx - 0.8, y + 0.72, tz - 0.5, tx + 0.8, y + 0.82, tz + 0.5, 'wood', c, 'wood');
        for (const [ox, oz] of [[-0.7, -0.4], [0.7, -0.4], [-0.7, 0.4], [0.7, 0.4]]) ctx.solid(tx + ox - 0.05, y, tz + oz - 0.05, tx + ox + 0.05, y + 0.72, tz + oz + 0.05, 'wood', c, null);
        break;
      }
      case 1: { // Regal
        const w = 1.6, dep = 0.45;
        const bx0 = onSouth ? cx - w / 2 : x0, bz0 = onSouth ? z0 : cz - w / 2;
        const bx1 = onSouth ? cx + w / 2 : x0 + dep, bz1 = onSouth ? z0 + dep : cz + w / 2;
        ctx.solid(bx0, y, bz0, bx1, y + 1.9, bz1, 'wood', c, 'wood');
        for (let k = 0; k < 3; k++) ctx.solid(bx0 + 0.05, y + 0.4 + k * 0.5, bz0 + 0.03, bx1 - 0.05, y + 0.6 + k * 0.5, bz1 - 0.03, 'paint', rng.pick(fabric), null);
        break;
      }
      case 2: { // Bett / Sofa
        const sofa = rng.chance(0.5);
        const col = rng.pick(fabric);
        const w = sofa ? 2.0 : 2.1, dep = sofa ? 0.9 : 1.3;
        const bx0 = onSouth ? cx - w / 2 : x0, bz0 = onSouth ? z0 : cz - w / 2;
        const bx1 = onSouth ? cx + w / 2 : x0 + dep, bz1 = onSouth ? z0 + dep : cz + w / 2;
        ctx.solid(bx0, y, bz0, bx1, y + 0.45, bz1, 'cloth', col, 'wood');
        if (sofa) { if (onSouth) ctx.solid(bx0, y + 0.45, bz0, bx1, y + 0.95, bz0 + 0.25, 'cloth', col, null); else ctx.solid(bx0, y + 0.45, bz0, bx0 + 0.25, y + 0.95, bz1, 'cloth', col, null); }
        else ctx.solid(bx0 + 0.1, y + 0.45, bz0 + 0.1, onSouth ? bx0 + 0.6 : bx1 - 0.1, y + 0.6, onSouth ? bz1 - 0.1 : bz0 + 0.6, 'cloth', '#f4f4f0', null);
        break;
      }
      case 3: { // Zerstörbare Holzkiste
        const kx = onSouth ? cx : cx + 0.3, kz = onSouth ? cz + 0.3 : cz;
        crate(ctx, kx, y, kz, 0.9);
        break;
      }
      case 4: { // Kühlschrank / Schrank
        const bx0 = onSouth ? cx - 0.45 : x0, bz0 = onSouth ? z0 : cz - 0.45;
        ctx.solid(bx0, y, bz0, bx0 + 0.9, y + 2.0, bz0 + 0.7, 'paint', rng.chance(0.5) ? '#eef2f5' : c, 'metal');
        break;
      }
      default: { // Pflanze
        const g = new THREE.CylinderGeometry(0.25, 0.2, 0.45, 10); g.translate(cx, y + 0.225, cz + (onSouth ? 0.3 : 0));
        ctx.visual(g, '#b5533c', 'paint', cx, cz);
        const l = new THREE.IcosahedronGeometry(0.45, 1); l.translate(cx, y + 0.85, cz + (onSouth ? 0.3 : 0));
        ctx.visual(l, '#4f9a3a', 'paint', cx, cz);
      }
    }
  }
  // Deckenlampe (Optik)
  const lx = (x0 + x1) / 2, lz = (z0 + z1) / 2, ly = y + FH - SLAB - 0.15;
  ctx.solid(lx - 0.3, ly, lz - 0.3, lx + 0.3, ly + 0.12, lz + 0.3, 'glow', '#ffe9b8', null);
  if (f === 0 && ctx.rng.chance(0.15)) ctx.lights.push({ x: lx, y: ly - 0.2, z: lz, color: '#ffd9a0' });
}

/** Zerstörbare Holzkiste – gibt manchmal Munition frei. */
export function crate(ctx: BuildCtx, x: number, y: number, z: number, size = 1.0) {
  const h = size / 2;
  ctx.addBreakable(x - h, y, z - h, x + h, y + size, z + h, 'crate', '#b58552', 60, ctx.rng.chance(0.35) ? 'ammoBox' : null);
}
export function barrel(ctx: BuildCtx, x: number, y: number, z: number, color = '#c0392b') {
  ctx.addBreakable(x - 0.4, y, z - 0.4, x + 0.4, y + 1.2, z + 0.4, 'barrel', color, 80, null);
}

/** Schiffscontainer (optional mit Türen offen und Loot). */
export function container(ctx: BuildCtx, x: number, y: number, z: number, alongX: boolean, color: string, open = false) {
  const L = 6.1, W = 2.45, H = 2.6;
  const minX = alongX ? x - L / 2 : x - W / 2, maxX = alongX ? x + L / 2 : x + W / 2;
  const minZ = alongX ? z - W / 2 : z - L / 2, maxZ = alongX ? z + W / 2 : z + L / 2;
  if (!open) {
    ctx.solid(minX, y, minZ, maxX, y + H, maxZ, 'metalWall', color, 'metal');
  } else {
    const t = 0.12;
    ctx.solid(minX, y, minZ, maxX, y + t, maxZ, 'metalWall', color, 'metal');
    ctx.solid(minX, y + H - t, minZ, maxX, y + H, maxZ, 'metalWall', color, 'metal');
    if (alongX) {
      ctx.solid(minX, y, minZ, maxX, y + H, minZ + t, 'metalWall', color, 'metal');
      ctx.solid(minX, y, maxZ - t, maxX, y + H, maxZ, 'metalWall', color, 'metal');
      ctx.solid(minX, y, minZ, minX + t, y + H, maxZ, 'metalWall', color, 'metal');
    } else {
      ctx.solid(minX, y, minZ, minX + t, y + H, maxZ, 'metalWall', color, 'metal');
      ctx.solid(maxX - t, y, minZ, maxX, y + H, maxZ, 'metalWall', color, 'metal');
      ctx.solid(minX, y, minZ, maxX, y + H, minZ + t, 'metalWall', color, 'metal');
    }
    if (ctx.rng.chance(0.6)) ctx.addChest(x, y + t, z, alongX ? -Math.PI / 2 : Math.PI, ctx.rng.chance(0.15) ? 'rareChest' : 'chest');
    else ctx.addLoot(x, y + t, z);
  }
  // Rippen-Optik
  for (let i = 0; i < 2; i++) {
    const e = i === 0 ? -1 : 1;
    if (alongX) ctx.solid(x + e * (L / 2 - 0.08) - 0.08, y, minZ - 0.03, x + e * (L / 2 - 0.08) + 0.08, y + H, maxZ + 0.03, 'paint', '#2f3640', null);
    else ctx.solid(minX - 0.03, y, z + e * (L / 2 - 0.08) - 0.08, maxX + 0.03, y + H, z + e * (L / 2 - 0.08) + 0.08, 'paint', '#2f3640', null);
  }
}

/** Offener Turm mit Plattformen und Leiter (Aussichtsturm, Wachturm, Leuchtturm-Gerüst). */
export function tower(ctx: BuildCtx, x: number, z: number, levels: number, levelH: number, size: number, color: string, opts: { roof?: string; lamp?: string; solidWalls?: boolean; wallMat?: MatKey } = {}) {
  const g = ctx.ground(x, z);
  const h = size / 2;
  const top = g + levels * levelH;
  // Pfosten
  for (const [ox, oz] of [[-h, -h], [h, -h], [-h, h], [h, h]]) ctx.solid(x + ox - 0.2, g - 1, z + oz - 0.2, x + ox + 0.2, top + 1.2, z + oz + 0.2, opts.wallMat ?? 'wood', color, 'wood');
  if (opts.solidWalls) {
    const t = 0.35;
    for (let l = 0; l < levels; l++) {
      const y0 = g + l * levelH, y1 = y0 + levelH;
      const winY0 = y0 + levelH * 0.45, winY1 = y0 + levelH * 0.75;
      ctx.solid(x - h, y0, z - h, x + h, y1, z - h + t, opts.wallMat ?? 'stone', color, 'stone');
      ctx.solid(x - h, y0, z + h - t, x - 0.6, y1, z + h, opts.wallMat ?? 'stone', color, 'stone');
      ctx.solid(x + 0.6, y0, z + h - t, x + h, y1, z + h, opts.wallMat ?? 'stone', color, 'stone');
      ctx.solid(x - 0.6, y0, z + h - t, x + 0.6, winY0, z + h, opts.wallMat ?? 'stone', color, 'stone');
      ctx.solid(x - 0.6, winY1, z + h - t, x + 0.6, y1, z + h, opts.wallMat ?? 'stone', color, 'stone');
      ctx.solid(x - h, y0, z - h + t, x - h + t, y1, z + h - t, opts.wallMat ?? 'stone', color, 'stone');
      ctx.solid(x + h - t, y0, z - h + t, x + h, y1, z + h - t, opts.wallMat ?? 'stone', color, 'stone');
    }
  }
  // Plattformen mit Leiterloch
  for (let l = 1; l <= levels; l++) {
    const y = g + l * levelH;
    const hole = 0.7;
    ctx.solid(x - h, y - 0.2, z - h, x + h, y, z - hole, 'wood', '#8a6a44', 'wood');
    ctx.solid(x - h, y - 0.2, z + hole, x + h, y, z + h, 'wood', '#8a6a44', 'wood');
    ctx.solid(x - h, y - 0.2, z - hole, x - hole, y, z + hole, 'wood', '#8a6a44', 'wood');
    ctx.solid(x + hole, y - 0.2, z - hole, x + h, y, z + hole, 'wood', '#8a6a44', 'wood');
    if (l === levels) {
      // Geländer oben
      ctx.solid(x - h, y, z - h, x + h, y + 1.0, z - h + 0.1, 'wood', color, 'wood');
      ctx.solid(x - h, y, z + h - 0.1, x + h, y + 1.0, z + h, 'wood', color, 'wood');
      ctx.solid(x - h, y, z - h, x - h + 0.1, y + 1.0, z + h, 'wood', color, 'wood');
      ctx.solid(x + h - 0.1, y, z - h, x + h, y + 1.0, z + h, 'wood', color, 'wood');
      ctx.addLoot(x + h * 0.5, y, z + h * 0.5);
      if (ctx.rng.chance(0.6)) ctx.addChest(x - h * 0.55, y, z - h * 0.4, 0, 'chest');
    }
  }
  ctx.addLadder(x - 0.0, z + 0.25, g, top, 0, -1, 0.8);
  if (opts.roof) {
    const r = new THREE.ConeGeometry(size * 0.85, 2.4, 4); r.rotateY(Math.PI / 4); r.translate(x, top + 2.5, z);
    ctx.visual(r, opts.roof, 'roof', x, z);
  }
  if (opts.lamp) {
    ctx.solid(x - 0.6, top + 1.0, z - 0.6, x + 0.6, top + 2.2, z + 0.6, 'glow', opts.lamp, null);
    ctx.lights.push({ x, y: top + 1.6, z, color: opts.lamp });
  }
  ctx.buildings.push({ id: ctx.buildings.length, poi: ctx.poi, minX: x - h, minZ: z - h, maxX: x + h, maxZ: z + h, baseY: g, floorH: levelH, floors: levels, doors: [], stairs: [], passages: [] });
  return top;
}

/** Große Halle (Lager, Scheune, Fabrikhalle) mit Galerie und Leiter. */
export function hall(ctx: BuildCtx, x: number, z: number, w: number, d: number, height: number, st: BuildingStyle, doorSides: Side[], opts: { gallery?: boolean; loot?: number } = {}) {
  const minX = x - w / 2, maxX = x + w / 2, minZ = z - d / 2, maxZ = z + d / 2;
  const y0 = ctx.groundMax(minX, minZ, maxX, maxZ) + 0.1;
  const gmin = ctx.groundMin(minX, minZ, maxX, maxZ);
  ctx.solid(minX - 0.2, gmin - 1.5, minZ - 0.2, maxX + 0.2, y0 + 0.2, maxZ + 0.2, st.base, st.baseColor, 'concrete');
  const yb = y0 + 0.2, yt = yb + height;
  const bigDoor = 4.2;
  const ops = (side: Side, a: number, b: number): Opening[] => {
    const o: Opening[] = [];
    if (doorSides.includes(side)) { const c = (a + b) / 2; o.push({ a: c - bigDoor / 2, b: c + bigDoor / 2, y0: 0, y1: 4.2, door: true }); }
    const n = Math.floor((b - a) / 5);
    for (let i = 0; i < n; i++) { const c = a + ((i + 0.5) * (b - a)) / n; if (o.some((q) => Math.abs((q.a + q.b) / 2 - c) < 3.4)) continue; o.push({ a: c - 1.4, b: c + 1.4, y0: height - 2.2, y1: height - 0.8, window: true }); }
    return o;
  };
  wall(ctx, 'x', minZ, minZ + T, minX, maxX, yb, yt, ops('s', minX, maxX), st, -1);
  wall(ctx, 'x', maxZ - T, maxZ, minX, maxX, yb, yt, ops('n', minX, maxX), st, 1);
  wall(ctx, 'z', minX, minX + T, minZ + T, maxZ - T, yb, yt, ops('w', minZ + T, maxZ - T), st, -1);
  wall(ctx, 'z', maxX - T, maxX, minZ + T, maxZ - T, yb, yt, ops('e', minZ + T, maxZ - T), st, 1);
  ctx.solid(minX + T, yb - 0.02, minZ + T, maxX - T, yb, maxZ - T, st.floorMat, st.floorColor, null);
  if (st.roof === 'gable') gableRoof(ctx, minX - 0.4, minZ - 0.4, maxX + 0.4, maxZ + 0.4, yt, st, w >= d ? 'x' : 'z');
  else ctx.solid(minX, yt, minZ, maxX, yt + 0.3, maxZ, st.roofMat, st.roofColor, st.surface);
  const nav: BuildingNav = { id: ctx.buildings.length, poi: ctx.poi, minX, minZ, maxX, maxZ, baseY: yb, floorH: height, floors: 1, doors: [], stairs: [], passages: [] };
  // Galerie an der Nordwand mit Leiter
  if (opts.gallery !== false && height >= 5.5) {
    const gy = yb + height * 0.5;
    ctx.solid(minX + T, gy - 0.25, maxZ - T - 3, maxX - T, gy, maxZ - T, 'metalWall', '#7d858f', 'metal');
    ctx.solid(minX + T, gy, maxZ - T - 3.05, maxX - T - 2, gy + 1.0, maxZ - T - 2.95, 'paint', st.trim, 'metal');
    ctx.addLadder(maxX - T - 1.0, maxZ - T - 3.3, yb, gy, 0, -1);
    ctx.addChest((minX + maxX) / 2, gy, maxZ - T - 1.2, Math.PI, ctx.rng.chance(0.2) ? 'rareChest' : 'chest', true, nav.id, 1);
  }
  // Inhalt: Kisten, Paletten, Loot
  const rng = ctx.rng;
  for (let i = 0; i < Math.floor((w * d) / 60); i++) {
    const cx = rng.range(minX + 2.5, maxX - 2.5), cz = rng.range(minZ + 2.5, maxZ - 4);
    if (rng.chance(0.5)) { crate(ctx, cx, yb, cz, 1.1); if (rng.chance(0.4)) crate(ctx, cx, yb + 1.1, cz, 0.9); }
    else ctx.solid(cx - 1.2, yb, cz - 0.6, cx + 1.2, yb + 1.3, cz + 0.6, 'wood', '#a8774a', 'wood');
  }
  for (let i = 0; i < Math.ceil((w * d) / 150); i++) ctx.addLoot(rng.range(minX + 2, maxX - 2), yb, rng.range(minZ + 2, maxZ - 4));
  if (rng.chance(opts.loot ?? 0.8)) ctx.addChest(rng.range(minX + 2, maxX - 2), yb, minZ + T + 0.6, 0, 'chest', true, nav.id, 0);
  for (const side of doorSides) {
    const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
    const p = side === 's' ? [cx, minZ] : side === 'n' ? [cx, maxZ] : side === 'w' ? [minX, cz] : [maxX, cz];
    const nx = side === 'e' ? 1 : side === 'w' ? -1 : 0, nz = side === 'n' ? 1 : side === 's' ? -1 : 0;
    nav.doors.push({ out: { x: p[0] + nx * 1.6, y: ctx.ground(p[0] + nx * 1.6, p[1] + nz * 1.6), z: p[1] + nz * 1.6 }, in: { x: p[0] - nx * 1.8, y: yb, z: p[1] - nz * 1.8 } });
  }
  ctx.buildings.push(nav);
  return nav;
}

export function fence(ctx: BuildCtx, ax: number, az: number, bx: number, bz: number, color = '#a8774a') {
  const len = Math.hypot(bx - ax, bz - az);
  const n = Math.max(1, Math.round(len / 2.4));
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t, y = ctx.ground(x, z);
    ctx.solid(x - 0.08, y - 0.3, z - 0.08, x + 0.08, y + 1.1, z + 0.08, 'wood', color, null);
    if (i < n) {
      const t2 = (i + 1) / n, x2 = ax + (bx - ax) * t2, z2 = az + (bz - az) * t2, y2 = ctx.ground(x2, z2);
      const ym = Math.min(y, y2);
      for (const hy of [0.45, 0.9]) {
        const minX = Math.min(x, x2) - 0.04, maxX = Math.max(x, x2) + 0.04, minZ = Math.min(z, z2) - 0.04, maxZ = Math.max(z, z2) + 0.04;
        ctx.solid(minX, ym + hy, minZ, maxX, ym + hy + 0.1, maxZ, 'wood', color, null);
      }
      // Zaun als niedrige Kollision (überspringbar)
      const minX = Math.min(x, x2) - 0.06, maxX = Math.max(x, x2) + 0.06, minZ = Math.min(z, z2) - 0.06, maxZ = Math.max(z, z2) + 0.06;
      const b = ctx.col.addBox(minX, ym - 0.3, minZ, maxX, ym + 1.0, maxZ, 'wood');
      b.seeThrough = true;
    }
  }
}

/** Felsbrocken (Deckung). */
export function rock(ctx: BuildCtx, x: number, z: number, r: number, color = '#8d8a84') {
  const y = ctx.ground(x, z);
  const g = new THREE.DodecahedronGeometry(r, 1);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const n = 1 + ctx.hf.noise.noise(pos.getX(i) * 0.9 + x, pos.getZ(i) * 0.9 + z) * 0.18;
    pos.setXYZ(i, pos.getX(i) * n, pos.getY(i) * n * 0.7, pos.getZ(i) * n);
  }
  g.computeVertexNormals();
  g.translate(x, y + r * 0.25, z);
  ctx.visual(g, color, 'stone', x, z);
  ctx.col.addBox(x - r * 0.75, y - 1, z - r * 0.75, x + r * 0.75, y + r * 0.85, z + r * 0.75, 'stone');
}
