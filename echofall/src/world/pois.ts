// Komposition der benannten Orte. Jeder Ort hat eine eigene Identität, Bauweise und Lootdichte.
import * as THREE from 'three';
import type { BuildCtx } from './buildctx';
import { house, hall, tower, container, crate, barrel, fence, rock, STYLES, FH, type Side } from './structures';
import { POIS, ROADS, type PoiDef } from './mapdata';
import { distToPolyline } from '../core/math';

const sides = (...s: Side[]) => s;

export function buildAllPois(ctx: BuildCtx) {
  for (const p of POIS) {
    ctx.poi = p.id;
    switch (p.style) {
      case 'city': city(ctx, p); break;
      case 'mall': mall(ctx, p); break;
      case 'farm': farm(ctx, p); break;
      case 'beach': beach(ctx, p); break;
      case 'swamp': swamp(ctx, p); break;
      case 'industrial': industrial(ctx, p); break;
      case 'harbor': harbor(ctx, p); break;
      case 'desert': desert(ctx, p); break;
      case 'gas': gas(ctx, p); break;
      case 'castle': castle(ctx, p); break;
      case 'research': research(ctx, p); break;
      case 'village': village(ctx, p); break;
      case 'military': military(ctx, p); break;
      case 'lake': lake(ctx, p); break;
      case 'lighthouse': lighthouse(ctx, p); break;
      case 'cave': cave(ctx, p); break;
      case 'tower': lookout(ctx, p); break;
    }
  }
  ctx.poi = null;
  wilderness(ctx);
  bridges(ctx);
  streetLamps(ctx);
}

function nearRoad(x: number, z: number, margin: number) {
  for (const r of ROADS) if (distToPolyline(x, z, r).d < margin) return true;
  return false;
}

// ------------------------------------------------------------ Lichtstadt
function city(ctx: BuildCtx, p: PoiDef) {
  const rng = ctx.rng;
  const styles = [STYLES.cityA, STYLES.cityB, STYLES.cityC, STYLES.cityD, STYLES.cityE];
  const signs = ['#ff5fa2', '#5ab8ff', '#ffe14d', '#7affd8', '#ff8a3d'];
  const step = 42;
  for (let bx = -3; bx <= 3; bx++) for (let bz = -3; bz <= 3; bz++) {
    const cx = p.x + bx * step, cz = p.z + bz * step;
    const r = Math.hypot(cx - p.x, cz - p.z);
    if (r > p.r - 18) continue;
    if (Math.abs(bx) <= 0 && Math.abs(bz) <= 0) continue; // Platz
    if (nearRoad(cx, cz, 14)) {
      // Kleinere Bebauung neben Hauptstraßen
      if (rng.chance(0.5)) continue;
    }
    const central = 1 - r / p.r;
    const nb = rng.chance(0.55) ? 2 : 1;
    for (let k = 0; k < nb; k++) {
      const w = nb === 2 ? rng.range(11, 14) : rng.range(14, 20);
      const d = rng.range(10, 15);
      const ox = nb === 2 ? (k === 0 ? -8 : 8) : rng.range(-3, 3);
      const floors = Math.max(1, Math.min(6, Math.round(1.5 + central * 4 + rng.range(-0.8, 0.8))));
      const st = rng.pick(styles);
      const doors: Side[] = [rng.chance(0.5) ? 's' : 'n'];
      if (rng.chance(0.5)) doors.push(ox < 0 ? 'w' : 'e');
      if (floors > 1) { const i = doors.indexOf('n'); if (i >= 0) doors[i] = 's'; }
      house(ctx, { x: cx + ox, z: cz + rng.range(-3, 3), w, d, floors, style: st, doors: [...new Set(doors)], loot: 0.75, sign: floors <= 2 && rng.chance(0.5) ? rng.pick(signs) : undefined, vault: floors >= 4 && rng.chance(0.15) });
    }
    // Parkende Autos als Deckung
    if (rng.chance(0.6)) car(ctx, cx + rng.range(-14, 14), cz + 18, rng.chance(0.5) ? 0 : Math.PI);
  }
  // Zentraler Platz mit Echoturm
  const y = ctx.ground(p.x, p.z);
  ctx.solid(p.x - 26, y - 0.5, p.z - 26, p.x + 26, y + 0.08, p.z + 26, 'stone', '#c9c1b2', 'stone');
  echoTower(ctx, p.x, p.z, y);
  for (const [ox, oz] of [[-18, -18], [18, -18], [-18, 18], [18, 18]]) {
    planterTree(ctx, p.x + ox, p.z + oz, y);
    ctx.addLoot(p.x + ox * 0.6, y + 0.08, p.z + oz * 0.6);
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    bench(ctx, p.x + Math.cos(a) * 14, p.z + Math.sin(a) * 14, y + 0.08, a + Math.PI / 2);
  }
  ctx.addChest(p.x + 9, y + 0.08, p.z, Math.PI / 2, 'rareChest');
}

function echoTower(ctx: BuildCtx, x: number, z: number, y: number) {
  ctx.solid(x - 6, y, z - 6, x + 6, y + 1.2, z + 6, 'stone', '#b9b2a4', 'stone');
  ctx.solid(x - 4.5, y + 1.2, z - 4.5, x + 4.5, y + 22, z + 4.5, 'concrete', '#e9eef3', 'concrete');
  ctx.solid(x - 3.6, y + 22, z - 3.6, x + 3.6, y + 40, z + 3.6, 'concrete', '#dfe6ee', 'concrete');
  ctx.solid(x - 2.6, y + 40, z - 2.6, x + 2.6, y + 52, z + 2.6, 'concrete', '#d6dfe8', 'concrete');
  for (const h of [12, 22, 31, 40, 46, 52]) ctx.solid(x - 4.8, y + h - 0.3, z - 4.8, x + 4.8, y + h, z + 4.8, 'glow', '#7ef0ff', null, 0b110011);
  // Schwebender Echo-Kristall (animiert)
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(3.2, 0), new THREE.MeshStandardMaterial({ color: 0xb37bff, emissive: 0x8a4dff, emissiveIntensity: 1.6, roughness: 0.2, metalness: 0.2, flatShading: true }));
  crystal.position.set(x, y + 58, z);
  crystal.scale.set(1, 1.6, 1);
  ctx.dynamic.add(crystal);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(5.5, 0.25, 8, 48), new THREE.MeshStandardMaterial({ color: 0xffe14d, emissive: 0xffb800, emissiveIntensity: 1.2 }));
  ring.position.copy(crystal.position);
  ctx.dynamic.add(ring);
  ctx.animated.push({ update: (_dt, t) => { crystal.rotation.y = t * 0.5; crystal.position.y = y + 58 + Math.sin(t * 0.8) * 1.2; ring.rotation.x = Math.PI / 2 + Math.sin(t * 0.4) * 0.3; ring.rotation.z = t * 0.3; ring.position.y = crystal.position.y; } });
  ctx.lights.push({ x, y: y + 58, z, color: '#b37bff' });
  // Brunnen um den Turm
  const g = new THREE.TorusGeometry(8.5, 0.6, 8, 40); g.rotateX(Math.PI / 2); g.translate(x, y + 0.6, z);
  ctx.visual(g, '#cfc8ba', 'stone', x, z);
  const w = new THREE.CircleGeometry(8.2, 40); w.rotateX(-Math.PI / 2); w.translate(x, y + 0.45, z);
  ctx.visual(w, '#5ab8e8', 'glass', x, z);
}

function planterTree(ctx: BuildCtx, x: number, z: number, y: number) {
  ctx.solid(x - 1.3, y, z - 1.3, x + 1.3, y + 0.7, z + 1.3, 'stone', '#a39c8e', 'stone');
  const trunk = new THREE.CylinderGeometry(0.18, 0.28, 3.2, 8); trunk.translate(x, y + 2.2, z);
  ctx.visual(trunk, '#6b4426', 'wood', x, z);
  const crown = new THREE.IcosahedronGeometry(2.0, 1); crown.translate(x, y + 4.4, z);
  ctx.visual(crown, '#5fae3a', 'paint', x, z);
  ctx.col.addCyl(x, z, 0.3, y, y + 3.5, 'wood');
}

function bench(ctx: BuildCtx, x: number, z: number, y: number, rot: number) {
  const g = new THREE.BoxGeometry(1.8, 0.12, 0.5); g.rotateY(-rot); g.translate(x, y + 0.48, z);
  ctx.visual(g, '#8a5a32', 'wood', x, z);
  const b = new THREE.BoxGeometry(1.8, 0.45, 0.1); b.translate(0, 0, -0.22); b.rotateY(-rot); b.translate(x, y + 0.78, z);
  ctx.visual(b, '#8a5a32', 'wood', x, z);
  const l = new THREE.BoxGeometry(1.6, 0.45, 0.4); l.rotateY(-rot); l.translate(x, y + 0.22, z);
  ctx.visual(l, '#3a3f45', 'metal', x, z);
}

export function car(ctx: BuildCtx, x: number, z: number, rot: number, color?: string) {
  const y = ctx.ground(x, z);
  const c = color ?? ctx.rng.pick(['#e23b3b', '#3a7bd5', '#f2c14e', '#eef2f5', '#2f6f73', '#8e5a8c']);
  const along = Math.abs(Math.sin(rot)) < 0.5; // entlang x
  const L = 4.2, W = 1.9;
  const hx = along ? L / 2 : W / 2, hz = along ? W / 2 : L / 2;
  ctx.solid(x - hx, y + 0.35, z - hz, x + hx, y + 1.05, z + hz, 'paint', c, 'metal');
  const cab = 0.62;
  ctx.solid(x - hx * (along ? cab : 0.92), y + 1.05, z - hz * (along ? 0.92 : cab), x + hx * (along ? cab * 0.6 : 0.92), y + 1.65, z + hz * (along ? 0.92 : cab * 0.6), 'paint', c, 'metal');
  ctx.solid(x - hx * (along ? cab * 0.95 : 0.88), y + 1.1, z - hz * (along ? 0.95 : cab * 0.95), x + hx * (along ? cab * 0.55 : 0.88), y + 1.6, z + hz * (along ? 0.95 : cab * 0.55), 'glass', '#a9d8f0', null);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const wx = x + (along ? sx * hx * 0.62 : sx * hx), wz = z + (along ? sz * hz : sz * hz * 0.62);
    const wg = new THREE.CylinderGeometry(0.38, 0.38, 0.3, 14);
    if (along) wg.rotateX(Math.PI / 2); else wg.rotateZ(Math.PI / 2);
    wg.translate(wx, y + 0.38, wz);
    ctx.visual(wg, '#1e1e22', 'paint', wx, wz);
  }
}

function streetLamps(ctx: BuildCtx) {
  for (const road of ROADS) {
    for (let i = 0; i < road.length - 1; i++) {
      const [ax, az] = road[i], [bx, bz] = road[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      const nx = -(bz - az) / len, nz = (bx - ax) / len;
      for (let d = 20; d < len; d += 45) {
        const x = ax + ((bx - ax) * d) / len + nx * 6, z = az + ((bz - az) * d) / len + nz * 6;
        const y = ctx.ground(x, z);
        if (y < 0.5) continue;
        ctx.solid(x - 0.1, y, z - 0.1, x + 0.1, y + 5, z + 0.1, 'metal', '#3a3f45', null);
        ctx.solid(x - 0.35, y + 5, z - 0.35, x + 0.35, y + 5.25, z + 0.35, 'glow', '#ffe9b8', null);
        ctx.col.addCyl(x, z, 0.12, y, y + 5, 'metal');
      }
    }
  }
}

// ------------------------------------------------------------ Galeriepassage
function mall(ctx: BuildCtx, p: PoiDef) {
  house(ctx, { x: p.x, z: p.z, w: 38, d: 24, floors: 2, style: STYLES.mall, doors: sides('s', 'e', 'w'), loot: 1, sign: '#ff7f6b', furniture: true });
  house(ctx, { x: p.x - 30, z: p.z + 30, w: 14, d: 12, floors: 1, style: STYLES.cityB, doors: sides('s', 'e'), loot: 0.8, sign: '#5ab8ff' });
  house(ctx, { x: p.x + 30, z: p.z + 30, w: 14, d: 12, floors: 1, style: STYLES.cityC, doors: sides('s', 'w'), loot: 0.8, sign: '#ffe14d' });
  // Parkplatz
  const y = ctx.ground(p.x, p.z - 30);
  ctx.solid(p.x - 30, y - 0.4, p.z - 42, p.x + 30, y + 0.05, p.z - 18, 'asphalt', '#55595f', 'concrete');
  for (let i = -5; i <= 5; i++) ctx.solid(p.x + i * 5 - 0.06, y + 0.05, p.z - 40, p.x + i * 5 + 0.06, y + 0.07, p.z - 34, 'paint', '#f4f4f0', null);
  for (let i = 0; i < 6; i++) if (ctx.rng.chance(0.6)) car(ctx, p.x - 27.5 + i * 10, p.z - 37, Math.PI / 2);
  ctx.addChest(p.x, y + 0.05, p.z - 24, 0, 'chest');
}

// ------------------------------------------------------------ Mühlental
function farm(ctx: BuildCtx, p: PoiDef) {
  const rng = ctx.rng;
  hall(ctx, p.x + 25, p.z - 10, 22, 14, 7, STYLES.barn, sides('s', 'n'));
  house(ctx, { x: p.x - 18, z: p.z + 8, w: 12, d: 10, floors: 2, style: STYLES.cottage, doors: sides('s', 'e'), loot: 0.9 });
  house(ctx, { x: p.x - 40, z: p.z - 30, w: 10, d: 9, floors: 2, style: STYLES.cottageBlue, doors: sides('s'), loot: 0.8 });
  house(ctx, { x: p.x + 5, z: p.z + 45, w: 10, d: 8, floors: 1, style: STYLES.timber, doors: sides('w', 's'), loot: 0.7 });
  // Silos
  for (const [ox, oz] of [[48, 12], [54, 3]]) silo(ctx, p.x + ox, p.z + oz);
  // Windmühle
  windmill(ctx, p.x - 60, p.z + 50);
  // Heuballen
  for (let i = 0; i < 10; i++) {
    const x = p.x + rng.range(-90, 90), z = p.z + rng.range(-90, 90);
    if (Math.hypot(x - p.x, z - p.z) < 55) continue;
    const y = ctx.ground(x, z);
    const g = new THREE.CylinderGeometry(0.9, 0.9, 1.4, 14); g.rotateZ(Math.PI / 2); g.translate(x, y + 0.85, z);
    ctx.visual(g, '#e2c46b', 'cloth', x, z);
    ctx.col.addBox(x - 0.7, y, z - 0.85, x + 0.7, y + 1.7, z + 0.85, 'dirt');
    if (rng.chance(0.3)) ctx.addLoot(x + 1.5, y, z);
  }
  // Zäune um Weide
  fence(ctx, p.x - 30, p.z - 70, p.x + 40, p.z - 70);
  fence(ctx, p.x + 40, p.z - 70, p.x + 40, p.z - 35);
  fence(ctx, p.x - 30, p.z - 70, p.x - 30, p.z - 45);
  car(ctx, p.x + 10, p.z - 5, 0, '#5a7d4a');
}

function silo(ctx: BuildCtx, x: number, z: number) {
  const y = ctx.ground(x, z) - 0.5;
  const g = new THREE.CylinderGeometry(3, 3, 14, 20); g.translate(x, y + 7, z);
  ctx.visual(g, '#d8dde2', 'metalWall', x, z);
  const r = new THREE.SphereGeometry(3, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2); r.translate(x, y + 14, z);
  ctx.visual(r, '#b23a2e', 'metal', x, z);
  ctx.col.addCyl(x, z, 3, y, y + 14, 'metal');
  ctx.addLadder(x, z - 3.1, y + 0.5, y + 14, 0, -1);
  ctx.solid(x - 1.2, y + 14, z - 3.6, x + 1.2, y + 14.15, z - 1.8, 'metalWall', '#7d858f', 'metal');
  ctx.solid(x - 2.2, y + 14, z - 2.2, x + 2.2, y + 14.1, z + 2.2, 'metalWall', '#7d858f', 'metal');
  ctx.addLoot(x, y + 14.1, z);
}

function windmill(ctx: BuildCtx, x: number, z: number) {
  const y = ctx.ground(x, z);
  const g = new THREE.CylinderGeometry(2.6, 4.2, 14, 10); g.translate(x, y + 7, z);
  ctx.visual(g, '#efe6d2', 'plaster', x, z);
  const c = new THREE.ConeGeometry(3.4, 3.5, 10); c.translate(x, y + 15.7, z);
  ctx.visual(c, '#6b4426', 'roof', x, z);
  ctx.col.addCyl(x, z, 3.6, y - 1, y + 14, 'stone');
  const blades = new THREE.Group();
  const bm = new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.8 });
  const fm = new THREE.MeshStandardMaterial({ color: 0x6b4426, roughness: 0.8 });
  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Group();
    const spar = new THREE.Mesh(new THREE.BoxGeometry(0.3, 9, 0.2), fm); spar.position.y = 4.5; arm.add(spar);
    const sail = new THREE.Mesh(new THREE.BoxGeometry(1.8, 7, 0.06), bm); sail.position.set(1.0, 5.2, 0); arm.add(sail);
    arm.rotation.z = (i * Math.PI) / 2;
    blades.add(arm);
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.8, 12), fm); hub.rotation.x = Math.PI / 2; blades.add(hub);
  blades.position.set(x, y + 13, z - 3.6);
  blades.traverse((o) => { (o as THREE.Mesh).castShadow = true; });
  ctx.dynamic.add(blades);
  ctx.animated.push({ update: (dt) => { blades.rotation.z += dt * 0.6; } });
  ctx.addChest(x + 4.5, y, z + 1, -Math.PI / 2, 'chest');
}

// ------------------------------------------------------------ Kieselbucht
function beach(ctx: BuildCtx, p: PoiDef) {
  const rng = ctx.rng;
  const spots: [number, number][] = [[-30, -20], [-10, -32], [12, -24], [30, -10], [-28, 8], [26, 16], [0, 0]];
  spots.forEach(([ox, oz], i) => {
    const st = i % 2 ? STYLES.beach : STYLES.beach2;
    house(ctx, { x: p.x + ox, z: p.z + oz, w: rng.pick([8, 9, 10]), d: rng.pick([8, 9]), floors: i === 6 ? 2 : 1, style: st, doors: sides('s', i % 2 ? 'e' : 'w'), loot: 0.75, baseY: ctx.ground(p.x + ox, p.z + oz) + 0.8 });
  });
  // Rettungsschwimmer-Turm
  tower(ctx, p.x + 10, p.z + 45, 1, 3.5, 3, '#f4f4f0', { roof: '#e23b3b' });
  // Sonnenschirme
  for (let i = 0; i < 8; i++) umbrella(ctx, p.x + rng.range(-50, 50), p.z + rng.range(30, 70), rng.pick(['#ff7f6b', '#5ab8ff', '#ffe14d', '#7affd8']));
  pier(ctx, p.x - 20, p.z + 55, 0, 1, 40);
  boat(ctx, p.x - 14, p.z + 85);
}

function umbrella(ctx: BuildCtx, x: number, z: number, color: string) {
  const y = ctx.ground(x, z);
  if (y < 0.3) return;
  const pole = new THREE.CylinderGeometry(0.05, 0.05, 2.4, 6); pole.translate(x, y + 1.2, z);
  ctx.visual(pole, '#f4f4f0', 'paint', x, z);
  const top = new THREE.ConeGeometry(1.6, 0.6, 10); top.translate(x, y + 2.5, z);
  ctx.visual(top, color, 'cloth', x, z);
}

function pier(ctx: BuildCtx, x: number, z: number, dx: number, dz: number, len: number) {
  const w = 3;
  const y = 1.2;
  const x1 = x + dx * len, z1 = z + dz * len;
  const minX = Math.min(x, x1) - (dz ? w / 2 : 0), maxX = Math.max(x, x1) + (dz ? w / 2 : 0);
  const minZ = Math.min(z, z1) - (dx ? w / 2 : 0), maxZ = Math.max(z, z1) + (dx ? w / 2 : 0);
  ctx.solid(minX, y - 0.25, minZ, maxX, y, maxZ, 'wood', '#9a7b56', 'wood');
  for (let t = 0; t <= len; t += 4) {
    const px = x + dx * t, pz = z + dz * t;
    for (const s of [-1, 1]) {
      const qx = px + (dz ? s * w / 2 : 0), qz = pz + (dx ? s * w / 2 : 0);
      ctx.solid(qx - 0.15, -4, qz - 0.15, qx + 0.15, y + 0.4, qz + 0.15, 'wood', '#6b5638', null);
    }
  }
  ctx.addLoot(x1 - dx * 2, y, z1 - dz * 2);
}

function boat(ctx: BuildCtx, x: number, z: number) {
  const g = new THREE.CylinderGeometry(1.6, 1.0, 7, 10, 1, false, 0, Math.PI); g.rotateZ(Math.PI / 2); g.rotateX(Math.PI); g.translate(x, 0.4, z);
  ctx.visual(g, '#eef2f5', 'paint', x, z);
  ctx.solid(x - 3.3, 0.35, z - 1.4, x + 3.3, 0.5, z + 1.4, 'wood', '#9a7b56', 'wood');
  ctx.solid(x - 0.1, 0.5, z - 0.1, x + 0.1, 6, z + 0.1, 'wood', '#6b4426', null);
  const sail = new THREE.BufferGeometry();
  sail.setAttribute('position', new THREE.Float32BufferAttribute([x, 1.2, z, x, 5.8, z, x + 2.8, 1.2, z, x + 2.8, 1.2, z, x, 5.8, z, x, 1.2, z], 3));
  sail.computeVertexNormals();
  ctx.visual(sail, '#f4efe6', 'cloth', x, z);
}

// ------------------------------------------------------------ Nebelmoor
function swamp(ctx: BuildCtx, p: PoiDef) {
  const rng = ctx.rng;
  const huts: [number, number][] = [[-30, -20], [20, -30], [35, 15], [-15, 30], [-45, 25], [5, 5]];
  for (const [ox, oz] of huts) {
    const x = p.x + ox, z = p.z + oz;
    const g = Math.max(ctx.groundMax(x - 4, z - 4, x + 4, z + 4), 0);
    const baseY = g + 1.6;
    house(ctx, { x, z, w: 8, d: 7, floors: 1, style: STYLES.swamp, doors: sides('s'), loot: 0.85, baseY, furniture: true });
    // Stelzen + Steg
    for (const [sx, sz] of [[-4, -3.5], [4, -3.5], [-4, 3.5], [4, 3.5]]) ctx.solid(x + sx - 0.2, g - 2, z + sz - 0.2, x + sx + 0.2, baseY, z + sz + 0.2, 'wood', '#4f4232', 'wood');
  }
  // Stege zwischen den Hütten
  for (let i = 0; i < huts.length - 1; i++) {
    const [ax, az] = huts[i], [bx, bz] = huts[i + 1];
    walkway(ctx, p.x + ax, p.z + az - 5, p.x + bx, p.z + bz - 5);
  }
  // Ruinen
  for (let i = 0; i < 5; i++) {
    const x = p.x + rng.range(-80, 80), z = p.z + rng.range(-80, 80);
    const y = ctx.ground(x, z);
    const len = rng.range(4, 9), h = rng.range(1.2, 3.6);
    if (rng.chance(0.5)) ctx.solid(x - len / 2, y - 0.5, z - 0.4, x + len / 2, y + h, z + 0.4, 'stone', '#7f8173', 'stone');
    else ctx.solid(x - 0.4, y - 0.5, z - len / 2, x + 0.4, y + h, z + len / 2, 'stone', '#7f8173', 'stone');
    ctx.addLoot(x + 1.2, y, z + 1.2);
  }
  ctx.addChest(p.x + 60, ctx.ground(p.x + 60, p.z - 50), p.z - 50, 0, 'rareChest');
}

function walkway(ctx: BuildCtx, ax: number, az: number, bx: number, bz: number) {
  const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 2);
  for (let i = 0; i < n; i++) {
    const t = i / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
    const y = Math.max(0.6, ctx.ground(x, z) + 0.5);
    ctx.solid(x - 1, y - 0.15, z - 1, x + 1, y, z + 1, 'wood', '#6b5638', 'wood');
  }
}

// ------------------------------------------------------------ Rostwerk
function industrial(ctx: BuildCtx, p: PoiDef) {
  const rng = ctx.rng;
  hall(ctx, p.x - 35, p.z - 25, 32, 22, 8, STYLES.industrial, sides('s', 'e'));
  hall(ctx, p.x + 30, p.z + 30, 26, 18, 7, STYLES.industrial2, sides('w', 'n'));
  house(ctx, { x: p.x + 35, z: p.z - 35, w: 14, d: 10, floors: 3, style: STYLES.industrial, doors: sides('s', 'w'), loot: 0.9, vault: true });
  // Schornsteine mit Rauch
  for (const [ox, oz] of [[-5, 25], [3, 32]]) {
    const x = p.x + ox, z = p.z + oz, y = ctx.ground(x, z);
    const g = new THREE.CylinderGeometry(1.4, 2.1, 30, 14); g.translate(x, y + 15, z);
    ctx.visual(g, '#9c5a45', 'brick', x, z);
    for (let k = 0; k < 3; k++) ctx.solid(x - 1.9 + k * 0.15, y + 8 + k * 8, z - 1.9 + k * 0.15, x + 1.9 - k * 0.15, y + 8.5 + k * 8, z + 1.9 - k * 0.15, 'paint', '#f4f4f0', null);
    ctx.col.addCyl(x, z, 2.0, y - 1, y + 30, 'stone');
    ctx.smokeEmitters.push({ x, y: y + 30.5, z, rate: 3, color: '#9a9aa0' });
  }
  // Tanks
  for (const [ox, oz] of [[-60, 30], [-48, 40]]) {
    const x = p.x + ox, z = p.z + oz, y = ctx.ground(x, z);
    const g = new THREE.CylinderGeometry(5, 5, 9, 24); g.translate(x, y + 4.5, z);
    ctx.visual(g, '#e2e6ea', 'metalWall', x, z);
    const r = new THREE.CylinderGeometry(4.3, 5, 1, 24); r.translate(x, y + 9.5, z);
    ctx.visual(r, '#c4ccd3', 'metal', x, z);
    ctx.col.addCyl(x, z, 5, y - 1, y + 10, 'metal');
    ctx.addLadder(x, z - 5.1, y, y + 10, 0, -1);
    ctx.addLoot(x, y + 10, z);
  }
  // Container & Rohre
  const cols = ['#c4644a', '#3a7bd5', '#2f6f73', '#e2b33c', '#5fae3a'];
  for (let i = 0; i < 9; i++) {
    const x = p.x + rng.range(-70, 70), z = p.z + rng.range(-70, 70);
    if (Math.hypot(x - p.x + 35, z - p.z + 25) < 22 || Math.hypot(x - p.x - 30, z - p.z - 30) < 20 || Math.hypot(x - p.x - 35, z - p.z + 35) < 12) continue;
    container(ctx, x, ctx.ground(x, z), z, rng.chance(0.5), rng.pick(cols), rng.chance(0.35));
  }
  for (let i = 0; i < 6; i++) barrel(ctx, p.x + rng.range(-40, 40), ctx.ground(p.x, p.z), p.z + rng.range(5, 20), rng.pick(['#c0392b', '#e2b33c', '#3a7bd5']));
  // Rohrleitung
  const py = ctx.ground(p.x, p.z) + 4;
  const pg = new THREE.CylinderGeometry(0.6, 0.6, 50, 12); pg.rotateZ(Math.PI / 2); pg.translate(p.x - 10, py, p.z + 5);
  ctx.visual(pg, '#7d858f', 'metal', p.x, p.z);
  for (let k = -2; k <= 2; k++) ctx.solid(p.x - 10 + k * 10 - 0.2, py - 4.5, p.z + 4.6, p.x - 10 + k * 10 + 0.2, py, p.z + 5.4, 'metal', '#5a6068', 'metal');
}

// ------------------------------------------------------------ Ankerhafen
function harbor(ctx: BuildCtx, p: PoiDef) {
  const rng = ctx.rng;
  hall(ctx, p.x - 40, p.z - 30, 28, 18, 8, STYLES.industrial2, sides('s', 'n', 'e'));
  house(ctx, { x: p.x + 35, z: p.z - 40, w: 14, d: 10, floors: 2, style: STYLES.cityD, doors: sides('s', 'e'), loot: 0.9, sign: '#5ab8ff' });
  house(ctx, { x: p.x + 50, z: p.z - 10, w: 10, d: 9, floors: 1, style: STYLES.cottageBlue, doors: sides('w'), loot: 0.8 });
  const cols = ['#c4644a', '#3a7bd5', '#2f6f73', '#e2b33c', '#5fae3a', '#8e5a8c'];
  // Containerstapel
  for (let row = 0; row < 3; row++) for (let i = 0; i < 4; i++) {
    const x = p.x - 10 + i * 7.2, z = p.z + 5 + row * 3.4;
    const y = ctx.ground(x, z);
    container(ctx, x, y, z, false, rng.pick(cols), rng.chance(0.25));
    if (rng.chance(0.5)) container(ctx, x, y + 2.6, z, false, rng.pick(cols));
  }
  // Kräne
  for (const ox of [-20, 30]) crane(ctx, p.x + ox, p.z + 32);
  // Piers
  pier(ctx, p.x - 5, p.z + 40, 0, 1, 45);
  pier(ctx, p.x + 40, p.z + 40, 0, 1, 35);
  boat(ctx, p.x + 12, p.z + 70);
  boat(ctx, p.x + 55, p.z + 62);
  for (let i = 0; i < 6; i++) crate(ctx, p.x + rng.range(-30, 30), ctx.ground(p.x, p.z + 25), p.z + rng.range(22, 30));
}

function crane(ctx: BuildCtx, x: number, z: number) {
  const y = ctx.ground(x, z);
  const c = '#e2b33c';
  for (const [ox, oz] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) ctx.solid(x + ox - 0.4, y, z + oz - 0.4, x + ox + 0.4, y + 22, z + oz + 0.4, 'metal', c, 'metal');
  ctx.solid(x - 3.5, y + 22, z - 3.5, x + 3.5, y + 23, z + 3.5, 'metal', c, 'metal');
  ctx.solid(x - 1, y + 23, z - 16, x + 1, y + 24.5, z + 24, 'metal', c, null);
  ctx.solid(x - 2, y + 24.5, z - 3, x + 2, y + 27, z + 1, 'paint', '#eef2f5', null);
  ctx.addLadder(x - 3.5, z, y, y + 22, -1, 0);
  ctx.addLoot(x, y + 23, z);
  const cable = new THREE.CylinderGeometry(0.05, 0.05, 14, 4); cable.translate(x, y + 17, z + 20);
  ctx.visual(cable, '#2a2a2a', 'metal', x, z);
}

// ------------------------------------------------------------ Sonnenglut
function desert(ctx: BuildCtx, p: PoiDef) {
  const rng = ctx.rng;
  const spots: [number, number, number][] = [[-35, -30, 1], [-10, -40, 2], [20, -30, 1], [40, -5, 2], [-40, 5, 1], [-20, 30, 2], [15, 35, 1], [45, 30, 1], [0, 0, 2]];
  for (const [ox, oz, fl] of spots) {
    const st = rng.chance(0.5) ? STYLES.desert : STYLES.desert2;
    house(ctx, { x: p.x + ox, z: p.z + oz, w: fl === 2 ? 11 : rng.pick([8, 9, 10]), d: rng.pick([8, 9, 10]), floors: fl, style: st, doors: sides('s', rng.chance(0.5) ? 'e' : 'w'), loot: 0.8 });
  }
  // Wasserturm
  const x = p.x + 60, z = p.z - 40, y = ctx.ground(x, z);
  tower(ctx, x, z, 3, 4, 4, '#8a6a44');
  const t = new THREE.CylinderGeometry(2.6, 2.6, 3.2, 16); t.translate(x, y + 14, z);
  ctx.visual(t, '#c49a6c', 'wood', x, z);
  // Marktstände
  for (let i = 0; i < 5; i++) {
    const sx = p.x - 20 + i * 9, sz = p.z + 15, sy = ctx.ground(sx, sz);
    ctx.solid(sx - 1.5, sy, sz - 0.7, sx + 1.5, sy + 1.0, sz + 0.7, 'wood', '#9c5b33', 'wood');
    for (const [a, b] of [[-1.4, -0.6], [1.4, -0.6], [-1.4, 0.6], [1.4, 0.6]]) ctx.solid(sx + a - 0.05, sy, sz + b - 0.05, sx + a + 0.05, sy + 2.4, sz + b + 0.05, 'wood', '#6b4426', null);
    ctx.solid(sx - 1.7, sy + 2.4, sz - 0.9, sx + 1.7, sy + 2.5, sz + 0.9, 'cloth', rng.pick(['#c0392b', '#2f6f73', '#e0b778', '#8e5a8c']), null);
    if (rng.chance(0.5)) ctx.addLoot(sx, sy + 1.0, sz);
  }
  ctx.addChest(p.x, ctx.ground(p.x, p.z + 50), p.z + 50, 0, 'rareChest');
}

// ------------------------------------------------------------ Oasen-Tankstelle
function gas(ctx: BuildCtx, p: PoiDef) {
  const y = ctx.ground(p.x, p.z);
  house(ctx, { x: p.x + 14, z: p.z, w: 12, d: 9, floors: 1, style: STYLES.cityB, doors: sides('w', 's'), loot: 1, sign: '#ff8a3d' });
  ctx.solid(p.x - 16, y - 0.3, p.z - 12, p.x + 8, y + 0.05, p.z + 12, 'asphalt', '#55595f', 'concrete');
  // Dach auf Säulen
  for (const [ox, oz] of [[-12, -7], [2, -7], [-12, 7], [2, 7]]) ctx.solid(p.x + ox - 0.3, y, p.z + oz - 0.3, p.x + ox + 0.3, y + 5, p.z + oz + 0.3, 'paint', '#eef2f5', 'metal');
  ctx.solid(p.x - 14, y + 5, p.z - 9, p.x + 4, y + 5.6, p.z + 9, 'paint', '#ff8a3d', 'metal');
  ctx.solid(p.x - 14.05, y + 5.2, p.z - 9.05, p.x + 4.05, y + 5.4, p.z + 9.05, 'glow', '#fff1c9', null, 0b110011);
  for (const oz of [-3, 3]) for (const ox of [-8, -2]) {
    ctx.solid(p.x + ox - 0.4, y, p.z + oz - 0.6, p.x + ox + 0.4, y + 1.6, p.z + oz + 0.6, 'paint', '#e23b3b', 'metal');
    ctx.solid(p.x + ox - 0.3, y + 1.0, p.z + oz - 0.61, p.x + ox + 0.3, y + 1.4, p.z + oz - 0.6, 'glow', '#7affd8', null);
  }
  car(ctx, p.x - 5, p.z - 10, 0);
  ctx.addChest(p.x - 5, y + 0.05, p.z, 0, 'chest');
}

// ------------------------------------------------------------ Grauburg
function castle(ctx: BuildCtx, p: PoiDef) {
  const y = ctx.ground(p.x, p.z);
  const S = 30, H = 8, Wt = 2.2;
  const c = '#a8a49a';
  const walls: [number, number, number, number][] = [
    [p.x - S, p.z - S, p.x - 3, p.z - S + Wt], [p.x + 3, p.z - S, p.x + S, p.z - S + Wt],
    [p.x - S, p.z + S - Wt, p.x + S, p.z + S],
    [p.x - S, p.z - S, p.x - S + Wt, p.z + S], [p.x + S - Wt, p.z - S, p.x + S, p.z + S],
  ];
  for (const [a, b, cc, d] of walls) {
    ctx.solid(a, y - 2, b, cc, y + H, d, 'stone', c, 'stone');
    // Zinnen
    const along = cc - a > d - b;
    const len = along ? cc - a : d - b;
    for (let t = 0; t < len; t += 2.4) {
      if (along) ctx.solid(a + t, y + H, b, Math.min(cc, a + t + 1.2), y + H + 1.1, b + 0.6, 'stone', c, 'stone');
      else ctx.solid(a, y + H, b + t, a + 0.6, y + H + 1.1, Math.min(d, b + t + 1.2), 'stone', c, 'stone');
    }
  }
  // Torbogen
  ctx.solid(p.x - 3, y + 4.5, p.z - S, p.x + 3, y + H, p.z - S + Wt, 'stone', c, 'stone');
  // Ecktürme
  for (const [ox, oz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) tower(ctx, p.x + ox * (S - 1), p.z + oz * (S - 1), 3, 4, 6, '#9a968c', { roof: '#5d5d63', solidWalls: true, wallMat: 'stone' });
  // Rampen zur Mauerkrone (innen)
  ctx.col.addRamp({ minX: p.x - S + Wt, maxX: p.x - S + Wt + 2, minZ: p.z - 10, maxZ: p.z + 14, y0: y, y1: y + H, axis: 'z', dir: 1, mat: 'stone' });
  for (let i = 0; i < 16; i++) { const z0 = p.z - 10 + i * 1.5; ctx.solid(p.x - S + Wt, y, z0, p.x - S + Wt + 2, y + ((i + 1) * H) / 16, z0 + 1.5, 'stone', '#9a968c', null); }
  // Bergfried
  house(ctx, { x: p.x + 6, z: p.z + 8, w: 16, d: 14, floors: 3, style: STYLES.castle, doors: sides('s', 'w'), loot: 1, vault: true });
  // Brunnen
  const g = new THREE.CylinderGeometry(1.6, 1.6, 1, 14, 1, true); g.translate(p.x - 12, y + 0.5, p.z - 10);
  ctx.visual(g, '#8f8b80', 'stone', p.x, p.z);
  ctx.col.addCyl(p.x - 12, p.z - 10, 1.6, y - 1, y + 1, 'stone');
  ctx.addChest(p.x - 12, y, p.z + 15, 0, 'chest');
  for (let i = 0; i < 4; i++) ctx.addLoot(p.x + ctx.rng.range(-20, 20), y, p.z + ctx.rng.range(-20, 0));
}

// ------------------------------------------------------------ Gipfelstation
function research(ctx: BuildCtx, p: PoiDef) {
  const y = ctx.ground(p.x, p.z);
  house(ctx, { x: p.x, z: p.z - 10, w: 22, d: 14, floors: 2, style: STYLES.lab, doors: sides('s', 'e', 'w'), loot: 1, sign: '#36c5f0', vault: true });
  house(ctx, { x: p.x - 25, z: p.z + 18, w: 10, d: 8, floors: 1, style: STYLES.lab, doors: sides('e'), loot: 0.9 });
  // Antennenschüssel
  const dx = p.x + 25, dz = p.z + 18;
  ctx.solid(dx - 1, y, dz - 1, dx + 1, y + 6, dz + 1, 'metal', '#c4ccd3', 'metal');
  const dish = new THREE.SphereGeometry(6, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.32); dish.rotateX(-Math.PI * 0.75); dish.translate(dx, y + 9, dz);
  ctx.visual(dish, '#eef2f5', 'metal', dx, dz);
  ctx.col.addCyl(dx, dz, 1.2, y, y + 6, 'metal');
  // Hubschrauberlandeplatz
  ctx.solid(p.x - 8, y, p.z + 22, p.x + 8, y + 0.3, p.z + 38, 'concrete', '#5a6068', 'concrete');
  ctx.solid(p.x - 3, y + 0.3, p.z + 26, p.x - 2, y + 0.32, p.z + 34, 'paint', '#ffe14d', null);
  ctx.solid(p.x + 2, y + 0.3, p.z + 26, p.x + 3, y + 0.32, p.z + 34, 'paint', '#ffe14d', null);
  ctx.solid(p.x - 2, y + 0.3, p.z + 29.5, p.x + 2, y + 0.32, p.z + 30.5, 'paint', '#ffe14d', null);
  ctx.addChest(p.x, y + 0.3, p.z + 30, 0, 'rareChest');
  // Kristall-Eindämmung
  const cx = p.x - 22, cz = p.z - 18;
  ctx.solid(cx - 3, y, cz - 3, cx + 3, y + 0.6, cz + 3, 'metal', '#3a3f45', 'metal');
  const cr = new THREE.Mesh(new THREE.OctahedronGeometry(1.6, 0), new THREE.MeshStandardMaterial({ color: 0x7ef0ff, emissive: 0x36c5f0, emissiveIntensity: 1.8, flatShading: true }));
  cr.position.set(cx, y + 3, cz);
  ctx.dynamic.add(cr);
  ctx.animated.push({ update: (_d, t) => { cr.rotation.y = t; cr.position.y = y + 3 + Math.sin(t * 1.4) * 0.3; } });
  ctx.lights.push({ x: cx, y: y + 3, z: cz, color: '#7ef0ff' });
  for (const a of [0, 1, 2, 3]) { const ox = Math.cos(a * Math.PI / 2) * 2.6, oz = Math.sin(a * Math.PI / 2) * 2.6; ctx.solid(cx + ox - 0.15, y, cz + oz - 0.15, cx + ox + 0.15, y + 5, cz + oz + 0.15, 'metal', '#c4ccd3', 'metal'); }
}

// ------------------------------------------------------------ Wipfelheim
function village(ctx: BuildCtx, p: PoiDef) {
  const rng = ctx.rng;
  const spots: [number, number][] = [[-30, -25], [0, -35], [30, -20], [35, 15], [10, 30], [-25, 25], [-40, 0]];
  for (const [ox, oz] of spots) {
    house(ctx, { x: p.x + ox, z: p.z + oz, w: rng.pick([9, 10, 11]), d: rng.pick([8, 9]), floors: rng.chance(0.5) ? 2 : 1, style: rng.chance(0.5) ? STYLES.timber : STYLES.cottage, doors: sides('s', rng.chance(0.5) ? 'e' : 'w'), loot: 0.8 });
  }
  // Baumhaus
  const tx = p.x + 5, tz = p.z + 2;
  const g = ctx.ground(tx, tz);
  const trunk = new THREE.CylinderGeometry(1.1, 1.6, 18, 12); trunk.translate(tx, g + 9, tz);
  ctx.visual(trunk, '#6b4426', 'wood', tx, tz);
  ctx.col.addCyl(tx, tz, 1.3, g - 1, g + 16, 'wood');
  for (const [ox, oy, oz, r] of [[0, 19, 0, 6], [3, 17, 3, 4], [-3, 17.5, -2, 4.5], [2, 21, -2, 4]]) {
    const c = new THREE.IcosahedronGeometry(r, 1); c.translate(tx + ox, g + oy, tz + oz);
    ctx.visual(c, '#4f9a3a', 'paint', tx, tz);
  }
  const py = g + 9;
  ctx.solid(tx - 4, py - 0.25, tz - 4, tx + 4, py, tz + 4, 'wood', '#8a6038', 'wood');
  ctx.solid(tx - 4, py, tz - 4, tx + 4, py + 1, tz - 3.9, 'wood', '#6b4426', 'wood');
  ctx.solid(tx - 4, py, tz + 3.9, tx + 4, py + 1, tz + 4, 'wood', '#6b4426', 'wood');
  ctx.solid(tx + 3.9, py, tz - 4, tx + 4, py + 1, tz + 4, 'wood', '#6b4426', 'wood');
  ctx.addLadder(tx - 4.2, tz, g, py, -1, 0);
  ctx.addChest(tx + 2.5, py, tz + 2.5, Math.PI, 'chest');
  ctx.addLoot(tx - 2, py, tz - 2);
  // Dorfbrunnen
  const wx = p.x - 10, wz = p.z - 5, wy = ctx.ground(wx, wz);
  const wg = new THREE.CylinderGeometry(1.3, 1.4, 1.0, 14, 1, true); wg.translate(wx, wy + 0.5, wz);
  ctx.visual(wg, '#8f8b80', 'stone', wx, wz);
  ctx.col.addCyl(wx, wz, 1.4, wy - 1, wy + 1, 'stone');
  const roof = new THREE.ConeGeometry(2, 1.2, 4); roof.rotateY(Math.PI / 4); roof.translate(wx, wy + 3.2, wz);
  ctx.visual(roof, '#b5533c', 'roof', wx, wz);
}

// ------------------------------------------------------------ Fort Eisenzahn
function military(ctx: BuildCtx, p: PoiDef) {
  const rng = ctx.rng;
  const y = ctx.ground(p.x, p.z);
  // Mauer mit Toren
  const S = 55;
  const wallSeg = (a: number, b: number, c: number, d: number) => ctx.solid(a, y - 1, b, c, y + 3.2, d, 'concrete', '#8a9070', 'concrete');
  wallSeg(p.x - S, p.z - S, p.x - 5, p.z - S + 0.8); wallSeg(p.x + 5, p.z - S, p.x + S, p.z - S + 0.8);
  wallSeg(p.x - S, p.z + S - 0.8, p.x - 5, p.z + S); wallSeg(p.x + 5, p.z + S - 0.8, p.x + S, p.z + S);
  wallSeg(p.x - S, p.z - S, p.x - S + 0.8, p.z + S); wallSeg(p.x + S - 0.8, p.z - S, p.x + S, p.z + S);
  house(ctx, { x: p.x - 20, z: p.z - 25, w: 20, d: 9, floors: 1, style: STYLES.military, doors: sides('s', 'n'), loot: 1 });
  house(ctx, { x: p.x + 22, z: p.z - 25, w: 20, d: 9, floors: 1, style: STYLES.military, doors: sides('s', 'n'), loot: 1 });
  house(ctx, { x: p.x - 25, z: p.z + 22, w: 12, d: 10, floors: 2, style: STYLES.military, doors: sides('s'), loot: 1, vault: true });
  hall(ctx, p.x + 22, p.z + 25, 24, 18, 7, STYLES.military, sides('s'));
  tower(ctx, p.x - S + 4, p.z - S + 4, 3, 3.5, 4, '#5a5f4c', { roof: '#4f5440' });
  tower(ctx, p.x + S - 4, p.z + S - 4, 3, 3.5, 4, '#5a5f4c', { roof: '#4f5440' });
  // Sandsack-Deckungen
  for (let i = 0; i < 10; i++) {
    const x = p.x + rng.range(-45, 45), z = p.z + rng.range(-45, 45);
    if (Math.abs(x - p.x) < 35 && Math.abs(z - p.z) > 15 && Math.abs(z - p.z) < 36) continue;
    const gy = ctx.ground(x, z);
    const along = rng.chance(0.5);
    ctx.solid(x - (along ? 2 : 0.5), gy - 0.2, z - (along ? 0.5 : 2), x + (along ? 2 : 0.5), gy + 1.1, z + (along ? 0.5 : 2), 'cloth', '#b8a77a', 'dirt');
  }
  for (let i = 0; i < 4; i++) container(ctx, p.x + rng.range(-40, 40), y, p.z + rng.range(-8, 8), true, '#5a6340', rng.chance(0.5));
  ctx.addChest(p.x, y, p.z, 0, 'rareChest');
}

// ------------------------------------------------------------ Spiegelsee
function lake(ctx: BuildCtx, p: PoiDef) {
  // Hütte am Ufer + Steg
  const hx = p.x + 120, hz = p.z + 40;
  house(ctx, { x: hx, z: hz, w: 9, d: 8, floors: 1, style: STYLES.timber, doors: sides('w', 's'), loot: 0.9 });
  pier(ctx, hx - 8, hz, -1, 0, 28);
  boat(ctx, hx - 30, hz + 5);
}

// ------------------------------------------------------------ Leuchtturminsel
function lighthouse(ctx: BuildCtx, p: PoiDef) {
  tower(ctx, p.x, p.z, 6, 4, 5, '#f4f4f0', { solidWalls: true, wallMat: 'plaster', lamp: '#fff1c9' });
  // Rote Streifen (Optik)
  const y = ctx.ground(p.x, p.z);
  for (const h of [6, 14, 22]) ctx.solid(p.x - 2.56, y + h, p.z - 2.56, p.x + 2.56, y + h + 2, p.z + 2.56, 'paint', '#d64541', null, 0b110011);
  house(ctx, { x: p.x + 12, z: p.z + 6, w: 8, d: 7, floors: 1, style: STYLES.cottageBlue, doors: sides('w'), loot: 1 });
  ctx.addChest(p.x - 8, ctx.ground(p.x - 8, p.z + 6), p.z + 6, 0, 'rareChest');
}

// ------------------------------------------------------------ Kristallgrotte
function cave(ctx: BuildCtx, p: PoiDef) {
  const len = 28, w = 7, h = 5;
  const x0 = p.x - len / 2, x1 = p.x + len / 2;
  const y = ctx.groundMax(x0, p.z - w, x1, p.z + w) - 1.2;
  const rc = '#7a7468';
  // Boden, Wände, Decke als Felsformation
  ctx.solid(x0 - 2, y - 3, p.z - w / 2 - 3, x1 + 2, y, p.z + w / 2 + 3, 'stone', '#6f695d', 'stone');
  ctx.solid(x0, y, p.z - w / 2 - 3, x1, y + h + 3, p.z - w / 2, 'stone', rc, 'stone');
  ctx.solid(x0, y, p.z + w / 2, x1, y + h + 3, p.z + w / 2 + 3, 'stone', rc, 'stone');
  ctx.solid(x0 - 2, y + h, p.z - w / 2 - 3, x1 + 2, y + h + 4, p.z + w / 2 + 3, 'stone', rc, 'stone');
  // Unregelmäßige Felsen außen
  for (let i = 0; i < 10; i++) rock(ctx, p.x + ctx.rng.range(-18, 18), p.z + ctx.rng.range(-9, 9) + (i % 2 ? 7 : -7), ctx.rng.range(2.5, 4.5), '#857f73');
  // Leuchtende Kristalle
  for (let i = 0; i < 9; i++) {
    const cx = ctx.rng.range(x0 + 2, x1 - 2), cz = p.z + (ctx.rng.chance(0.5) ? -1 : 1) * ctx.rng.range(1.8, 3.1);
    const g = new THREE.OctahedronGeometry(ctx.rng.range(0.4, 0.9), 0); g.scale(1, 2.2, 1); g.rotateZ(ctx.rng.range(-0.4, 0.4)); g.translate(cx, y + 0.8, cz);
    ctx.visual(g, ctx.rng.pick(['#b37bff', '#7ef0ff', '#ff5fa2']), 'glow', cx, cz);
  }
  ctx.lights.push({ x: p.x, y: y + 3, z: p.z, color: '#b37bff' });
  ctx.addChest(p.x, y, p.z, 0, 'rareChest');
  ctx.addLoot(p.x - 6, y, p.z, 'chest');
  ctx.addLoot(p.x + 6, y, p.z, 'chest');
}

// ------------------------------------------------------------ Aussichtstürme
function lookout(ctx: BuildCtx, p: PoiDef) {
  tower(ctx, p.x, p.z, 4, 4, 5, '#8a6a44', { roof: '#5d5d63' });
  if (p.id === 'funkturm') {
    const y = ctx.ground(p.x, p.z) + 16;
    ctx.solid(p.x - 0.15, y + 2.4, p.z - 0.15, p.x + 0.15, y + 18, p.z + 0.15, 'metal', '#c0392b', null);
    ctx.solid(p.x - 0.3, y + 18, p.z - 0.3, p.x + 0.3, y + 18.6, p.z + 0.3, 'glow', '#ff4d4d', null);
  }
}

// ------------------------------------------------------------ Wildnis: einzelne Häuser, Camps, Felsen, Bodenloot
function wilderness(ctx: BuildCtx) {
  const rng = ctx.rng;
  let placed = 0, tries = 0;
  while (placed < 16 && tries < 400) {
    tries++;
    const x = rng.range(-760, 760), z = rng.range(-760, 760);
    const y = ctx.ground(x, z);
    if (y < 2 || y > 60) continue;
    if (POIS.some((p) => Math.hypot(x - p.x, z - p.z) < p.r + 60)) continue;
    const slope = Math.abs(ctx.ground(x + 6, z) - ctx.ground(x - 6, z)) + Math.abs(ctx.ground(x, z + 6) - ctx.ground(x, z - 6));
    if (slope > 4) continue;
    const biome = ctx.hf.biomeAt(x, z);
    const st = biome === 'desert' ? STYLES.desert : biome === 'forest' ? STYLES.timber : biome === 'swamp' ? STYLES.swamp : rng.pick([STYLES.cottage, STYLES.cottageBlue, STYLES.timber]);
    house(ctx, { x, z, w: rng.pick([8, 9, 10]), d: rng.pick([7, 8, 9]), floors: rng.chance(0.3) ? 2 : 1, style: st, doors: sides('s'), loot: 0.9 });
    placed++;
  }
  // Camps mit Zelten
  let camps = 0; tries = 0;
  while (camps < 10 && tries < 300) {
    tries++;
    const x = rng.range(-720, 720), z = rng.range(-720, 720);
    const y = ctx.ground(x, z);
    if (y < 2 || y > 70 || POIS.some((p) => Math.hypot(x - p.x, z - p.z) < p.r + 40)) continue;
    for (let i = 0; i < 2; i++) tent(ctx, x + (i ? 4 : -4), z + rng.range(-2, 2), rng.pick(['#e2b33c', '#3a7bd5', '#c0392b', '#5fae3a']));
    const fy = ctx.ground(x, z + 4);
    const fire = new THREE.ConeGeometry(0.5, 0.6, 6); fire.translate(x, fy + 0.3, z + 4);
    ctx.visual(fire, '#ff9a3d', 'glow', x, z);
    ctx.smokeEmitters.push({ x, y: fy + 0.8, z: z + 4, rate: 0.8, color: '#c8c8c8' });
    ctx.addChest(x, y, z - 3, 0, 'chest');
    ctx.addLoot(x + 2, y, z + 6);
    camps++;
  }
  // Felsen und Bodenloot in der Natur
  for (let i = 0; i < 220; i++) {
    const x = rng.range(-800, 800), z = rng.range(-800, 800);
    const y = ctx.ground(x, z);
    if (y < 1 || POIS.some((p) => Math.hypot(x - p.x, z - p.z) < p.r + 10)) continue;
    const b = ctx.hf.biomeAt(x, z);
    if (b === 'city' || b === 'river') continue;
    if (nearRoad(x, z, 8)) continue;
    rock(ctx, x, z, rng.range(1.2, b === 'mountain' || b === 'snow' ? 4.5 : 2.8), b === 'desert' ? '#c49a6c' : b === 'snow' ? '#c9ccd1' : '#8d8a84');
    if (rng.chance(0.25)) ctx.addLoot(x + 2.5, ctx.ground(x + 2.5, z), z);
  }
}

function tent(ctx: BuildCtx, x: number, z: number, color: string) {
  const y = ctx.ground(x, z);
  const g = new THREE.ConeGeometry(1.8, 2.2, 4); g.rotateY(Math.PI / 4); g.translate(x, y + 1.1, z);
  ctx.visual(g, color, 'cloth', x, z);
  ctx.col.addBox(x - 1.1, y, z - 1.1, x + 1.1, y + 1.6, z + 1.1, 'dirt');
}

// ------------------------------------------------------------ Brücken über den Fluss
function bridges(ctx: BuildCtx) {
  for (const road of ROADS) {
    for (let i = 0; i < road.length - 1; i++) {
      const [ax, az] = road[i], [bx, bz] = road[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      const dx = (bx - ax) / len, dz = (bz - az) / len;
      let start = -1;
      for (let t = 0; t <= len; t += 2) {
        const x = ax + dx * t, z = az + dz * t;
        const wet = ctx.ground(x, z) < 0.8;
        if (wet && start < 0) start = t;
        if ((!wet || t + 2 > len) && start >= 0) {
          const s0 = Math.max(0, start - 8), s1 = Math.min(len, t + 8);
          buildBridge(ctx, ax + dx * s0, az + dz * s0, ax + dx * s1, az + dz * s1);
          start = -1;
        }
      }
    }
  }
}

function buildBridge(ctx: BuildCtx, ax: number, az: number, bx: number, bz: number) {
  const y = Math.max(ctx.ground(ax, az), ctx.ground(bx, bz), 1.5) + 0.6;
  const len = Math.hypot(bx - ax, bz - az);
  const n = Math.ceil(len / 3);
  const w = 6;
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n;
    const x0 = ax + (bx - ax) * t0, z0 = az + (bz - az) * t0, x1 = ax + (bx - ax) * t1, z1 = az + (bz - az) * t1;
    const along = Math.abs(bx - ax) > Math.abs(bz - az);
    const minX = Math.min(x0, x1) - (along ? 0.1 : w / 2), maxX = Math.max(x0, x1) + (along ? 0.1 : w / 2);
    const minZ = Math.min(z0, z1) - (along ? w / 2 : 0.1), maxZ = Math.max(z0, z1) + (along ? w / 2 : 0.1);
    ctx.solid(minX, y - 0.6, minZ, maxX, y, maxZ, 'wood', '#9a7b56', 'wood');
    if (along) { ctx.solid(minX, y, minZ, maxX, y + 1, minZ + 0.2, 'wood', '#6b4426', 'wood'); ctx.solid(minX, y, maxZ - 0.2, maxX, y + 1, maxZ, 'wood', '#6b4426', 'wood'); }
    else { ctx.solid(minX, y, minZ, minX + 0.2, y + 1, maxZ, 'wood', '#6b4426', 'wood'); ctx.solid(maxX - 0.2, y, minZ, maxX, y + 1, maxZ, 'wood', '#6b4426', 'wood'); }
    if (i % 3 === 0) ctx.solid((x0 + x1) / 2 - 0.4, -6, (z0 + z1) / 2 - 0.4, (x0 + x1) / 2 + 0.4, y - 0.6, (z0 + z1) / 2 + 0.4, 'stone', '#8d8478', 'stone');
  }
  // Rampen an den Enden, falls Höhenunterschied
  for (const [ex, ez, sgn] of [[ax, az, -1], [bx, bz, 1]] as const) {
    const gy = ctx.ground(ex, ez);
    if (y - gy > 0.4) {
      const dx = (bx - ax) / len, dz = (bz - az) / len;
      const rl = Math.min(8, (y - gy) * 4);
      const rx = ex + dx * sgn * rl, rz = ez + dz * sgn * rl;
      const along = Math.abs(dx) > Math.abs(dz);
      ctx.col.addRamp({
        minX: Math.min(ex, rx) - (along ? 0 : w / 2), maxX: Math.max(ex, rx) + (along ? 0 : w / 2),
        minZ: Math.min(ez, rz) - (along ? w / 2 : 0), maxZ: Math.max(ez, rz) + (along ? w / 2 : 0),
        y0: ctx.ground(rx, rz), y1: y, axis: along ? 'x' : 'z', dir: (along ? (rx < ex ? 1 : -1) : (rz < ez ? 1 : -1)) as 1 | -1, mat: 'wood',
      });
    }
  }
}

export { FH };
