// Kartendarstellung: vorgerendertes Inselbild (Schummerung, Biome, Straßen, Gebäude) + dynamische Ebenen
// (Sturmzonen, Spieler, Team, Markierungen, Versorgungslieferungen, Luftschiff-Route).
import type { World } from '../world/world';
import { HALF, WORLD_SIZE, POIS } from '../world/mapdata';
import type { Match } from '../match/match';

const BIOME_MAP: Record<string, [number, number, number]> = {
  ocean: [42, 120, 175], river: [60, 150, 200], beach: [240, 220, 165], plains: [130, 190, 85], forest: [70, 145, 60], farm: [190, 200, 100],
  mountain: [150, 140, 125], snow: [240, 244, 250], desert: [232, 196, 138], swamp: [100, 125, 75], city: [170, 172, 178],
};

export function renderMapBase(world: World, size = 1024): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const hf = world.hf;
  const n = { x: 0, y: 1, z: 0 };
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const x = -HALF + (px / size) * WORLD_SIZE, z = -HALF + (py / size) * WORLD_SIZE;
      const h = hf.heightAt(x, z);
      const b = hf.biomeAt(x, z);
      let [r, g, bl] = BIOME_MAP[b] ?? [128, 128, 128];
      if (h < 0) {
        const depth = Math.min(1, -h / 18);
        r = 70 - depth * 40; g = 175 - depth * 70; bl = 210 - depth * 40;
        if (-h < 1.2) { r += 40; g += 30; bl += 20; }
      } else {
        hf.normalAt(x, z, n);
        const shade = Math.max(0.55, Math.min(1.25, 0.85 + (n.x * -0.6 + n.z * -0.5) * 1.6));
        r *= shade; g *= shade; bl *= shade;
        const road = hf.roadAt(x, z);
        if (road > 0.3) { r = r * 0.4 + 120 * 0.6; g = g * 0.4 + 115 * 0.6; bl = bl * 0.4 + 108 * 0.6; }
      }
      const i = (py * size + px) * 4;
      img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = bl; img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  // Gebäude
  const s = size / WORLD_SIZE;
  ctx.fillStyle = 'rgba(245, 240, 230, 0.9)';
  ctx.strokeStyle = 'rgba(60, 50, 40, 0.6)';
  ctx.lineWidth = 1;
  for (const b of world.ctx.buildings) {
    const x = (b.minX + HALF) * s, y = (b.minZ + HALF) * s, w = (b.maxX - b.minX) * s, hh = (b.maxZ - b.minZ) * s;
    ctx.fillRect(x, y, Math.max(1.5, w), Math.max(1.5, hh));
    ctx.strokeRect(x, y, Math.max(1.5, w), Math.max(1.5, hh));
  }
  // Leichtes Gitter
  ctx.strokeStyle = 'rgba(255,255,255,0.07)';
  for (let i = 1; i < 8; i++) { ctx.beginPath(); ctx.moveTo((i * size) / 8, 0); ctx.lineTo((i * size) / 8, size); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, (i * size) / 8); ctx.lineTo(size, (i * size) / 8); ctx.stroke(); }
  return c;
}

export interface MapMarker { x: number; z: number; color: string; label?: string }

/** Zeichnet die Karte in einen Ziel-Canvas: view = sichtbarer Weltbereich (Mittelpunkt + Halbbreite). */
export function drawMap(ctx: CanvasRenderingContext2D, W: number, base: HTMLCanvasElement, view: { cx: number; cz: number; half: number }, match: Match | null, opts: { labels: boolean; markers: MapMarker[]; playerYaw: number; big: boolean }) {
  const toPx = (x: number, z: number) => [((x - (view.cx - view.half)) / (view.half * 2)) * W, ((z - (view.cz - view.half)) / (view.half * 2)) * W] as const;
  const scale = W / (view.half * 2);
  ctx.fillStyle = '#2a78b0';
  ctx.fillRect(0, 0, W, W);
  const bs = base.width / WORLD_SIZE;
  const sx = (view.cx - view.half + HALF) * bs, sy = (view.cz - view.half + HALF) * bs, sw = view.half * 2 * bs;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(base, sx, sy, sw, sw, 0, 0, W, W);
  if (match && !match.training) {
    const st = match.storm;
    // Sturm außerhalb der aktuellen Zone einfärben
    const [cx, cy] = toPx(st.cur.x, st.cur.z);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, W);
    ctx.arc(cx, cy, Math.max(0, st.cur.r * scale), 0, Math.PI * 2, true);
    ctx.fillStyle = 'rgba(138, 77, 255, 0.38)';
    ctx.fill('evenodd');
    ctx.restore();
    ctx.lineWidth = opts.big ? 3 : 2;
    ctx.strokeStyle = '#c9a0ff';
    ctx.beginPath(); ctx.arc(cx, cy, Math.max(0, st.cur.r * scale), 0, Math.PI * 2); ctx.stroke();
    if (st.state !== 'done') {
      const [nx, ny] = toPx(st.next.x, st.next.z);
      ctx.strokeStyle = 'rgba(255,255,255,0.95)';
      ctx.setLineDash([8, 6]);
      ctx.beginPath(); ctx.arc(nx, ny, Math.max(0, st.next.r * scale), 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      // Linie vom Spieler zur nächsten Zone
      const p = match.player;
      if (p.alive && Math.hypot(p.pos.x - st.next.x, p.pos.z - st.next.z) > st.next.r) {
        const [px, py] = toPx(p.pos.x, p.pos.z);
        const ang = Math.atan2(st.next.z - p.pos.z, st.next.x - p.pos.x);
        const ex = st.next.x - Math.cos(ang) * st.next.r, ez = st.next.z - Math.sin(ang) * st.next.r;
        const [qx, qy] = toPx(ex, ez);
        ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.setLineDash([3, 5]);
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(qx, qy); ctx.stroke(); ctx.setLineDash([]);
      }
    }
    // Luftschiff-Route
    if (match.phase === 'bus' || match.bus.active) {
      const [ax, ay] = toPx(match.bus.start.x, match.bus.start.z), [bx, by] = toPx(match.bus.end.x, match.bus.end.z);
      ctx.strokeStyle = 'rgba(255, 207, 77, 0.9)'; ctx.lineWidth = 3; ctx.setLineDash([10, 8]);
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); ctx.setLineDash([]);
      const [px, py] = toPx(match.bus.pos.x, match.bus.pos.z);
      ctx.fillStyle = '#ffcf4d'; ctx.beginPath(); ctx.arc(px, py, 6, 0, Math.PI * 2); ctx.fill();
    }
    // Versorgungslieferungen
    for (const c of match.loot.chests) {
      if (c.kind !== 'supply' || c.opened) continue;
      const [x, y] = toPx(c.pos.x, c.pos.z);
      ctx.fillStyle = '#2f6fbf'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
      ctx.fillRect(x - 6, y - 6, 12, 12); ctx.strokeRect(x - 6, y - 6, 12, 12);
    }
  }
  // Ortsnamen
  if (opts.labels) {
    ctx.textAlign = 'center';
    for (const p of POIS) {
      const [x, y] = toPx(p.x, p.z);
      if (x < -50 || y < -20 || x > W + 50 || y > W + 20) continue;
      const hot = match?.hotPoi === p.id;
      ctx.font = `${p.major ? 900 : 700} ${opts.big ? (p.major ? 15 : 12) : 10}px Nunito, sans-serif`;
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(10,8,26,0.8)'; ctx.strokeText(p.name.toUpperCase(), x, y);
      ctx.fillStyle = hot ? '#ffcf4d' : '#ffffff'; ctx.fillText(p.name.toUpperCase(), x, y);
      if (hot && opts.big) { ctx.font = '800 11px Nunito'; ctx.fillStyle = '#ffcf4d'; ctx.strokeText('★ GOLDRAUSCH', x, y + 14); ctx.fillText('★ GOLDRAUSCH', x, y + 14); }
    }
  }
  // Markierungen
  for (const m of opts.markers) {
    const [x, y] = toPx(m.x, m.z);
    ctx.fillStyle = m.color; ctx.strokeStyle = '#000'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 7, y - 14); ctx.arc(x, y - 16, 7, Math.PI * 0.85, Math.PI * 0.15); ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  // Wächter-Posten (feindliche NPCs)
  if (match && opts.big) {
    for (const a of match.actors) {
      if (!a.npc || !a.alive) continue;
      const [x, y] = toPx(a.pos.x, a.pos.z);
      ctx.fillStyle = '#d59bff'; ctx.strokeStyle = '#1a1030'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x, y - 6); ctx.lineTo(x + 5, y); ctx.lineTo(x, y + 6); ctx.lineTo(x - 5, y); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
  }
  // Team & Spieler
  if (match) {
    for (const a of match.actors) {
      if (a === match.player || a.team !== match.player.team || !a.alive) continue;
      const [x, y] = toPx(a.pos.x, a.pos.z);
      ctx.fillStyle = a.downed ? '#ff4d6b' : '#5fd35a'; ctx.strokeStyle = '#000'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    const p = match.player;
    const pos = p.mode === 'bus' ? match.bus.pos : p.pos;
    const [x, y] = toPx(pos.x, pos.z);
    ctx.save();
    ctx.translate(x, y);
    // Karten-Norden ist -Z (oben); Blickrichtung yaw: Vorwärts = (sin yaw, cos yaw)
    ctx.rotate(Math.PI - opts.playerYaw);
    ctx.fillStyle = '#ffcf4d'; ctx.strokeStyle = '#000'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(7, 7); ctx.lineTo(0, 3); ctx.lineTo(-7, 7); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }
}
