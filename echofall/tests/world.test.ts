import { describe, it, expect } from 'vitest';
import { Heightfield } from '../src/world/heightfield';
import { CollisionWorld } from '../src/world/collision';
import { POIS } from '../src/world/mapdata';

const hf = new Heightfield();

describe('Heightfield', () => {
  it('hat Land in der Mitte und Meer am Rand', () => {
    expect(hf.heightAt(0, 0)).toBeGreaterThan(2);
    expect(hf.heightAt(1000, 1000)).toBeLessThan(-5);
    expect(hf.heightAt(-1000, 0)).toBeLessThan(-5);
  });
  it('alle benannten Orte liegen auf Land', () => {
    for (const p of POIS) {
      if (p.style === 'lake') continue;
      expect(hf.heightAt(p.x, p.z), p.name).toBeGreaterThan(0.3);
    }
  });
  it('Gebirge im Nordosten ist hoch', () => {
    let max = 0;
    for (let x = 400; x < 700; x += 10) for (let z = -650; z < -350; z += 10) max = Math.max(max, hf.heightAt(x, z));
    expect(max).toBeGreaterThan(60);
  });
  it('Fluss und See liegen unter Wasser', () => {
    expect(hf.heightAt(-420, -390)).toBeLessThan(0);
    expect(hf.heightAt(-262, 60)).toBeLessThan(0);
  });
});

describe('CollisionWorld', () => {
  const col = new CollisionWorld(hf);
  const box = col.addBox(10, 5, 10, 14, 9, 14, 'concrete');
  col.addRamp({ minX: 20, maxX: 30, minZ: 0, maxZ: 2, y0: 10, y1: 15, axis: 'x', dir: 1, mat: 'wood' });
  col.addCyl(40, 40, 1, 0, 20, 'wood');

  it('Raycast trifft Box mit korrekter Normalen', () => {
    const h = col.raycast(0, 7, 12, 1, 0, 0, 100)!;
    expect(h.kind).toBe('box');
    expect(h.t).toBeCloseTo(10, 4);
    expect(h.nx).toBe(-1);
    expect(h.box).toBe(box);
  });
  it('Raycast trifft Rampe', () => {
    const h = col.raycast(25, 30, 1, 0, -1, 0, 100)!;
    expect(h.kind).toBe('ramp');
    expect(h.y).toBeCloseTo(12.5, 3);
  });
  it('Raycast trifft Zylinder', () => {
    const h = col.raycast(30, 10, 40, 1, 0, 0, 100)!;
    expect(h.kind).toBe('cyl');
    expect(h.x).toBeCloseTo(39, 3);
  });
  it('Raycast trifft Terrain', () => {
    const g = hf.heightAt(100, 100);
    const h = col.raycast(100, g + 50, 100, 0, -1, 0, 200)!;
    expect(h.kind === 'terrain' || h.kind === 'water').toBe(true);
    expect(h.y).toBeCloseTo(Math.max(g, 0), 1);
  });
  it('groundAt erkennt Boxoberkante und Rampenhöhe', () => {
    expect(col.groundAt(12, 12, 9.2).y).toBeCloseTo(9, 4);
    expect(col.groundAt(25, 1, 13).y).toBeCloseTo(12.5, 3);
  });
  it('resolveHorizontal schiebt aus der Box', () => {
    const p = { x: 9.8, y: 5, z: 12 };
    col.resolveHorizontal(p, 0.4, 1.8, 0.5);
    expect(p.x).toBeCloseTo(9.6, 4);
  });
  it('Sichtlinie wird von Box blockiert', () => {
    expect(col.lineOfSight(0, 7, 12, 20, 7, 12)).toBe(false);
    expect(col.lineOfSight(0, 20, 12, 20, 20, 12)).toBe(true);
  });
});
