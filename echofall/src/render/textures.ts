// Prozedural erzeugte, nahtlos kachelnde Detailtexturen (Graustufen/hell, werden per Vertexfarbe eingefärbt).
import * as THREE from 'three';
import { Rng } from '../core/math';

type Painter = (ctx: CanvasRenderingContext2D, s: number, rng: Rng) => void;

function make(size: number, seed: number, paint: Painter, repeat = true): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  paint(ctx, size, new Rng(seed));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

function speckle(ctx: CanvasRenderingContext2D, s: number, rng: Rng, n: number, a: number, size = 2) {
  for (let i = 0; i < n; i++) {
    const v = rng.next() > 0.5 ? 255 : 0;
    ctx.fillStyle = `rgba(${v},${v},${v},${rng.next() * a})`;
    const r = rng.range(0.5, size);
    ctx.fillRect(rng.next() * s, rng.next() * s, r, r);
  }
}

const cache = new Map<string, THREE.Texture>();
function cached(key: string, f: () => THREE.Texture) {
  let t = cache.get(key);
  if (!t) cache.set(key, (t = f()));
  return t;
}

export const Tex = {
  plaster: () => cached('plaster', () => make(256, 1, (ctx, s, rng) => {
    ctx.fillStyle = '#f2f2f2'; ctx.fillRect(0, 0, s, s);
    speckle(ctx, s, rng, 4000, 0.06, 3);
    for (let i = 0; i < 30; i++) { ctx.fillStyle = `rgba(0,0,0,${rng.next() * 0.03})`; ctx.beginPath(); ctx.arc(rng.next() * s, rng.next() * s, rng.range(8, 40), 0, 7); ctx.fill(); }
  })),
  brick: () => cached('brick', () => make(256, 2, (ctx, s, rng) => {
    ctx.fillStyle = '#cfcfcf'; ctx.fillRect(0, 0, s, s);
    const rows = 8, bw = s / 4, bh = s / rows;
    for (let r = 0; r < rows; r++) for (let c = -1; c < 5; c++) {
      const off = (r % 2) * bw * 0.5;
      const g = 225 + Math.floor(rng.range(-22, 22));
      ctx.fillStyle = `rgb(${g},${g},${g})`;
      ctx.fillRect(c * bw + off + 2, r * bh + 2, bw - 4, bh - 4);
    }
    speckle(ctx, s, rng, 2500, 0.08);
  })),
  planks: () => cached('planks', () => make(256, 3, (ctx, s, rng) => {
    const n = 6, h = s / n;
    for (let i = 0; i < n; i++) {
      const g = 215 + Math.floor(rng.range(-25, 20));
      ctx.fillStyle = `rgb(${g},${g},${g})`; ctx.fillRect(0, i * h, s, h);
      for (let k = 0; k < 14; k++) { ctx.strokeStyle = `rgba(0,0,0,${rng.range(0.03, 0.09)})`; ctx.beginPath(); const y = i * h + rng.next() * h; ctx.moveTo(0, y); ctx.bezierCurveTo(s * 0.3, y + rng.range(-3, 3), s * 0.6, y + rng.range(-3, 3), s, y); ctx.stroke(); }
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(0, i * h, s, 2);
      ctx.fillStyle = 'rgba(0,0,0,0.18)'; const jx = rng.next() * s; ctx.fillRect(jx, i * h, 2, h);
    }
  })),
  metal: () => cached('metal', () => make(256, 4, (ctx, s, rng) => {
    ctx.fillStyle = '#d8d8d8'; ctx.fillRect(0, 0, s, s);
    for (let x = 0; x < s; x += 16) { const gr = ctx.createLinearGradient(x, 0, x + 16, 0); gr.addColorStop(0, 'rgba(255,255,255,0.18)'); gr.addColorStop(0.5, 'rgba(0,0,0,0.1)'); gr.addColorStop(1, 'rgba(255,255,255,0.18)'); ctx.fillStyle = gr; ctx.fillRect(x, 0, 16, s); }
    speckle(ctx, s, rng, 1500, 0.07);
    for (let i = 0; i < 12; i++) { ctx.fillStyle = `rgba(120,70,30,${rng.next() * 0.08})`; ctx.beginPath(); ctx.ellipse(rng.next() * s, rng.next() * s, rng.range(5, 30), rng.range(10, 50), 0, 0, 7); ctx.fill(); }
  })),
  concrete: () => cached('concrete', () => make(256, 5, (ctx, s, rng) => {
    ctx.fillStyle = '#e0e0e0'; ctx.fillRect(0, 0, s, s);
    speckle(ctx, s, rng, 6000, 0.1, 2.5);
    ctx.strokeStyle = 'rgba(0,0,0,0.12)'; ctx.lineWidth = 2; ctx.strokeRect(1, 1, s - 2, s - 2);
  })),
  stone: () => cached('stone', () => make(256, 6, (ctx, s, rng) => {
    ctx.fillStyle = '#9a9a9a'; ctx.fillRect(0, 0, s, s);
    const rows = 5, h = s / rows;
    for (let r = 0; r < rows; r++) {
      let x = (r % 2) * -30;
      while (x < s) {
        const w = rng.range(40, 80), g = 200 + Math.floor(rng.range(-30, 30));
        ctx.fillStyle = `rgb(${g},${g},${g})`;
        ctx.beginPath(); ctx.roundRect(x + 3, r * h + 3, w - 6, h - 6, 8); ctx.fill();
        x += w;
      }
    }
    speckle(ctx, s, rng, 3000, 0.08);
  })),
  roof: () => cached('roof', () => make(256, 7, (ctx, s, rng) => {
    ctx.fillStyle = '#bcbcbc'; ctx.fillRect(0, 0, s, s);
    const rows = 8, h = s / rows, w = s / 6;
    for (let r = 0; r < rows; r++) for (let c = -1; c < 7; c++) {
      const g = 225 + Math.floor(rng.range(-20, 20));
      ctx.fillStyle = `rgb(${g},${g},${g})`;
      const x = c * w + (r % 2) * w * 0.5;
      ctx.beginPath(); ctx.roundRect(x + 1, r * h, w - 2, h - 3, [0, 0, 10, 10]); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.15)'; ctx.fillRect(x + 1, r * h + h - 5, w - 2, 2);
    }
  })),
  asphalt: () => cached('asphalt', () => make(256, 8, (ctx, s, rng) => {
    ctx.fillStyle = '#d0d0d0'; ctx.fillRect(0, 0, s, s);
    speckle(ctx, s, rng, 9000, 0.12, 2);
  })),
  ground: () => cached('ground', () => make(512, 9, (ctx, s, rng) => {
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 260; i++) { const v = rng.next() > 0.5 ? 255 : 0; ctx.fillStyle = `rgba(${v},${v},${v},${rng.range(0.015, 0.05)})`; ctx.beginPath(); ctx.arc(rng.next() * s, rng.next() * s, rng.range(6, 40), 0, 7); ctx.fill(); }
    for (let i = 0; i < 9000; i++) { const v = rng.next() > 0.5 ? 255 : 0; ctx.fillStyle = `rgba(${v},${v},${v},${rng.range(0.03, 0.09)})`; ctx.fillRect(rng.next() * s, rng.next() * s, rng.range(1, 3), rng.range(1, 4)); }
  })),
  fabric: () => cached('fabric', () => make(128, 10, (ctx, s, rng) => {
    ctx.fillStyle = '#f4f4f4'; ctx.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 3) { ctx.fillStyle = `rgba(0,0,0,${0.03 + rng.next() * 0.02})`; ctx.fillRect(0, y, s, 1); }
    for (let x = 0; x < s; x += 3) { ctx.fillStyle = `rgba(0,0,0,${0.02 + rng.next() * 0.02})`; ctx.fillRect(x, 0, 1, s); }
  })),
  /** Weicher radialer Verlauf für Partikel, Lichthöfe und Schatten-Blobs */
  softDot: () => cached('softDot', () => make(64, 11, (ctx, s) => {
    const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,0.6)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
  }, false)),
  smoke: () => cached('smoke', () => make(128, 12, (ctx, s, rng) => {
    for (let i = 0; i < 18; i++) {
      const x = s / 2 + rng.range(-25, 25), y = s / 2 + rng.range(-25, 25), r = rng.range(20, 45);
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
    }
  }, false)),
  spark: () => cached('spark', () => make(64, 13, (ctx, s) => {
    const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.15, 'rgba(255,255,255,0.9)'); g.addColorStop(0.35, 'rgba(255,255,255,0.25)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fillRect(s / 2 - 1, 4, 2, s - 8); ctx.fillRect(4, s / 2 - 1, s - 8, 2);
  }, false)),
};
