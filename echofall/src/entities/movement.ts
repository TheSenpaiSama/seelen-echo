// Bewegungsphysik für alle Akteure: Laufen, Sprinten, Ducken, Rutschen, Springen, Klettern über Kanten,
// Leitern, Schwimmen, Freier Fall, Gleiten, Kriechen (niedergeschlagen).
import * as THREE from 'three';
import type { Actor } from './actor';
import type { World } from '../world/world';
import { getWeapon } from '../data/weapons';
import { clamp, damp, dampAngle } from '../core/math';
import { bus } from '../core/events';
import { HALF, SEA_LEVEL } from '../world/mapdata';

export const MOVE = {
  gravity: 24, jump: 8.0, run: 6.0, sprint: 8.2, crouch: 3.0, swim: 3.4, crawl: 1.6,
  groundAccel: 55, airAccel: 10, slideSpeed: 12, slideTime: 0.85,
  freefall: 40, dive: 58, freefallSteer: 16, glideFall: 7.5, glideSpeed: 17, autoGlide: 95,
  step: 0.55, radius: 0.38, climb: 3.6,
};

const _d = new THREE.Vector3();

export function updateMovement(a: Actor, world: World, dt: number, time: number) {
  const inp = a.input;
  const col = world.col;
  a.yaw = inp.yaw;
  a.pitch = inp.pitch;
  const fwdX = Math.sin(a.yaw), fwdZ = Math.cos(a.yaw);
  // Lokale Eingabe -> Weltrichtung (rechts = -X bei Blick nach +Z)
  let mx = inp.moveZ * fwdX - inp.moveX * fwdZ;
  let mz = inp.moveZ * fwdZ + inp.moveX * fwdX;
  const ml = Math.hypot(mx, mz);
  if (ml > 1) { mx /= ml; mz /= ml; }
  const wantsMove = ml > 0.05;
  if (wantsMove) a.moveYaw = Math.atan2(mx, mz);
  const prevX = a.pos.x, prevZ = a.pos.z;

  switch (a.mode) {
    case 'bus':
      return;
    case 'freefall': {
      const dive = inp.dive || inp.moveZ > 0.6;
      a.vel.y = damp(a.vel.y, -(dive ? MOVE.dive : MOVE.freefall), 2, dt);
      const steer = MOVE.freefallSteer * (dive ? 1.2 : 1);
      a.vel.x = damp(a.vel.x, mx * steer, 2.5, dt);
      a.vel.z = damp(a.vel.z, mz * steer, 2.5, dt);
      a.pos.addScaledVector(a.vel, dt);
      const g = col.groundAt(a.pos.x, a.pos.z, a.pos.y + 1).y;
      const above = a.pos.y - Math.max(g, SEA_LEVEL);
      if (above < MOVE.autoGlide || (inp.deployGlider && above < 600)) {
        a.mode = 'glide';
        a.glideFromY = a.pos.y;
      }
      break;
    }
    case 'glide': {
      a.vel.y = damp(a.vel.y, -MOVE.glideFall - (inp.moveZ > 0.5 ? 3 : 0), 3, dt);
      const sp = MOVE.glideSpeed * (wantsMove ? 1 : 0.35);
      const dirX = wantsMove ? mx : fwdX, dirZ = wantsMove ? mz : fwdZ;
      a.vel.x = damp(a.vel.x, dirX * sp, 2, dt);
      a.vel.z = damp(a.vel.z, dirZ * sp, 2, dt);
      const before = a.pos.clone();
      a.pos.addScaledVector(a.vel, dt);
      a.stats.glideDistance += Math.hypot(a.pos.x - before.x, a.pos.z - before.z);
      col.resolveHorizontal(a.pos, MOVE.radius, 1.8, 0);
      const gr = col.groundAt(a.pos.x, a.pos.z, a.pos.y + 0.6);
      if (a.pos.y <= gr.y + 0.05 || (a.pos.y <= SEA_LEVEL - 0.5)) {
        a.pos.y = Math.max(gr.y, a.pos.y);
        a.vel.set(0, 0, 0);
        a.mode = gr.water || a.pos.y < SEA_LEVEL - 0.3 ? 'swim' : 'ground';
        a.grounded = true;
        a.fallStartY = a.pos.y;
        const poi = world.hf.poiAt(a.pos.x, a.pos.z);
        a.stats.landedAt = poi?.id ?? null;
        bus.emit('match:landed', { actorId: a.id, poi: poi?.id ?? null });
      }
      break;
    }
    case 'climb': {
      const l = a.ladder!;
      a.climbT += dt;
      if (a.climbT > 8 && !a.isPlayer) { a.mode = 'ground'; a.ladder = null; a.climbT = 0; a.vel.set(l.nx * 3, 2, l.nz * 3); break; }
      a.pos.x = damp(a.pos.x, l.x + l.nx * 0.42, 15, dt);
      a.pos.z = damp(a.pos.z, l.z + l.nz * 0.42, 15, dt);
      a.vel.set(0, inp.moveZ * MOVE.climb, 0);
      a.pos.y += a.vel.y * dt;
      a.moveYaw = Math.atan2(-l.nx, -l.nz);
      if (a.pos.y >= l.maxY - 0.2 && inp.moveZ > 0) {
        const ex = l.x - l.nx * 0.8, ez = l.z - l.nz * 0.8;
        const top = col.groundAt(ex, ez, l.maxY + 1.6).y;
        a.mantle = { fx: a.pos.x, fy: a.pos.y, fz: a.pos.z, tx: ex, ty: top, tz: ez, t: 0 };
        a.mode = 'mantle'; a.ladder = null;
      } else if (a.pos.y <= l.minY + 0.05 && inp.moveZ < 0) {
        a.mode = 'ground'; a.ladder = null;
      } else if (inp.jump) {
        a.mode = 'ground'; a.ladder = null;
        a.vel.set(l.nx * 4, 4, l.nz * 4);
      }
      const g = col.groundAt(a.pos.x, a.pos.z, a.pos.y + 0.1).y;
      if (a.pos.y < g) a.pos.y = g;
      break;
    }
    case 'mantle': {
      const m = a.mantle!;
      m.t += dt / 0.38;
      const t = clamp(m.t, 0, 1);
      const e = t * t * (3 - 2 * t);
      a.pos.set(m.fx + (m.tx - m.fx) * e, m.fy + (m.ty - m.fy) * Math.min(1, e * 1.6) + Math.sin(Math.PI * t) * 0.25, m.fz + (m.tz - m.fz) * e);
      a.vel.set(0, 0, 0);
      if (m.t >= 1) { a.mode = 'ground'; a.mantle = null; a.grounded = true; a.fallStartY = a.pos.y; }
      break;
    }
    case 'emote':
      if (wantsMove || inp.jump || inp.fire || inp.crouchPressed) { a.mode = 'ground'; a.emote = null; }
      else if (a.emote) a.emote.t += dt;
      groundPhysics(a, world, dt, 0, 0, false, time);
      break;
    case 'swim': {
      const sp = MOVE.swim;
      a.vel.x = damp(a.vel.x, mx * sp, 6, dt);
      a.vel.z = damp(a.vel.z, mz * sp, 6, dt);
      a.pos.x += a.vel.x * dt; a.pos.z += a.vel.z * dt;
      col.resolveHorizontal(a.pos, MOVE.radius, 1.8, MOVE.step);
      const gr = col.groundAt(a.pos.x, a.pos.z, a.pos.y + 1.2);
      const surf = SEA_LEVEL - 1.25 + Math.sin(time * 2.2) * 0.05;
      a.pos.y = damp(a.pos.y, Math.max(surf, gr.y), 8, dt);
      a.vel.y = 0;
      a.inWater = true;
      if (gr.y > SEA_LEVEL - 1.1) { a.mode = 'ground'; a.inWater = false; }
      footsteps(a, Math.hypot(a.pos.x - prevX, a.pos.z - prevZ), 'water', 0.5);
      break;
    }
    case 'downed': {
      groundPhysics(a, world, dt, mx * MOVE.crawl, mz * MOVE.crawl, wantsMove, time, true);
      break;
    }
    case 'dead':
      a.vel.set(0, 0, 0);
      return;
    case 'ground':
    case 'slide':
    default: {
      // Geschwindigkeit bestimmen
      const cur = a.inv.current;
      const wdef = cur?.kind === 'weapon' ? getWeapon(cur.id) : null;
      const busy = a.use !== null;
      const moveMul = (wdef ? wdef.moveMul : 1.04) * (inp.ads && wdef ? wdef.adsMoveMul : 1) * (busy ? 0.55 : 1) * a.speedBoostMul;
      const canSprint = inp.sprint && inp.moveZ > 0.4 && !inp.ads && !busy;
      a.sprinting = canSprint && !a.crouch && a.grounded && wantsMove;
      // Rutschen
      a.slideCd = Math.max(0, a.slideCd - dt);
      if (a.mode === 'ground' && a.sprinting && inp.crouchPressed && a.grounded && a.slideCd <= 0) {
        a.mode = 'slide';
        a.slideT = MOVE.slideTime;
        a.slideCd = 1.1;
        const hv = Math.hypot(a.vel.x, a.vel.z);
        const boost = Math.max(hv, MOVE.slideSpeed);
        const dirX = hv > 0.5 ? a.vel.x / hv : fwdX, dirZ = hv > 0.5 ? a.vel.z / hv : fwdZ;
        a.vel.x = dirX * boost; a.vel.z = dirZ * boost;
        a.noise = Math.max(a.noise, 0.5);
      } else if (a.mode === 'ground' && inp.crouchPressed && a.grounded) {
        a.crouch = !a.crouch;
      }
      if (a.mode === 'slide') {
        a.slideT -= dt;
        a.crouch = true;
        const hv = Math.hypot(a.vel.x, a.vel.z);
        // Bergab beschleunigt das Rutschen
        const n = world.hf.normalAt(a.pos.x, a.pos.z, { x: 0, y: 1, z: 0 });
        const downhill = hv > 0.1 ? (n.x * a.vel.x + n.z * a.vel.z) / hv : 0;
        const decel = (7 - downhill * 25) * dt;
        const nv = Math.max(0, hv - decel);
        if (hv > 0.01) { a.vel.x *= nv / hv; a.vel.z *= nv / hv; }
        // leichte Lenkung
        if (wantsMove && hv > 0.5) { const ang = Math.atan2(a.vel.x, a.vel.z); const na = dampAngle(ang, Math.atan2(mx, mz), 1.5, dt); a.vel.x = Math.sin(na) * nv; a.vel.z = Math.cos(na) * nv; }
        if (a.slideT <= 0 || nv < 4 || !a.grounded) a.mode = 'ground';
        if (inp.jump && a.grounded) { a.mode = 'ground'; a.crouch = false; a.vel.y = MOVE.jump * 0.95; a.grounded = false; }
        groundPhysics(a, world, dt, a.vel.x, a.vel.z, true, time, false, true);
        break;
      }
      if (a.sprinting && a.crouch) a.crouch = false;
      let speed = a.crouch ? MOVE.crouch : a.sprinting ? MOVE.sprint : MOVE.run;
      speed *= moveMul;
      // Rückwärts/seitwärts etwas langsamer
      if (inp.moveZ < -0.1) speed *= 0.85;
      // Springen
      if (inp.jump && a.grounded) {
        if (!tryMantle(a, world, fwdX, fwdZ)) {
          a.vel.y = MOVE.jump;
          a.grounded = false;
          if (a.crouch) a.crouch = false;
          a.noise = Math.max(a.noise, 0.3);
        }
      } else if (inp.jump && !a.grounded && a.vel.y < 3) {
        tryMantle(a, world, fwdX, fwdZ);
      }
      if ((a.mode as string) === 'mantle') break;
      // Leiter
      if (wantsMove && inp.moveZ > 0.3 && inp.climb) {
        for (const l of world.ctx.ladders) {
          if (a.pos.y < l.minY - 0.6 || a.pos.y > l.maxY - 0.3) continue;
          const lx = l.x + l.nx * 0.42, lz = l.z + l.nz * 0.42;
          if (Math.hypot(a.pos.x - lx, a.pos.z - lz) > 0.75) continue;
          // Blick zur Leiter
          if (fwdX * -l.nx + fwdZ * -l.nz < 0.3) continue;
          a.mode = 'climb'; a.ladder = l; a.crouch = false; a.vel.set(0, 0, 0); a.climbT = 0;
          break;
        }
        if ((a.mode as string) === 'climb') break;
      }
      groundPhysics(a, world, dt, mx * speed, mz * speed, wantsMove, time);
      break;
    }
  }

  // Kartengrenze
  const lim = HALF - 15;
  a.pos.x = clamp(a.pos.x, -lim, lim);
  a.pos.z = clamp(a.pos.z, -lim, lim);
  const moved = Math.hypot(a.pos.x - prevX, a.pos.z - prevZ);
  if (a.onFoot && moved < 5) a.stats.distance += moved;
}

function groundPhysics(a: Actor, world: World, dt: number, tvx: number, tvz: number, wantsMove: boolean, time: number, crawl = false, sliding = false) {
  const col = world.col;
  if (!sliding) {
    const acc = a.grounded ? MOVE.groundAccel : MOVE.airAccel;
    const dvx = tvx - a.vel.x, dvz = tvz - a.vel.z;
    const dl = Math.hypot(dvx, dvz);
    const maxDv = acc * dt * (wantsMove || !a.grounded ? 1 : 1.6);
    if (dl > maxDv) { a.vel.x += (dvx / dl) * maxDv; a.vel.z += (dvz / dl) * maxDv; } else { a.vel.x = tvx; a.vel.z = tvz; }
  }
  a.vel.y -= MOVE.gravity * dt;
  const height = a.height;
  // Horizontal in Teilschritten
  const hx = a.vel.x * dt, hz = a.vel.z * dt;
  const steps = Math.max(1, Math.ceil(Math.hypot(hx, hz) / 0.3));
  const wasGrounded = a.grounded;
  for (let i = 0; i < steps; i++) {
    a.pos.x += hx / steps; a.pos.z += hz / steps;
    if (col.resolveHorizontal(a.pos, MOVE.radius, height, a.grounded ? MOVE.step : 0.25)) {
      // Geschwindigkeit an Wand reduzieren (sonst "klebt" man)
    }
  }
  // Vertikal
  const ceiling = a.vel.y > 0 ? col.ceilingAt(a.pos.x, a.pos.z, a.pos.y + 0.1, MOVE.radius) : Infinity;
  let ny = a.pos.y + a.vel.y * dt;
  if (ny + height > ceiling) { ny = ceiling - height; a.vel.y = Math.min(0, a.vel.y); }
  const gr = col.groundAt(a.pos.x, a.pos.z, a.pos.y + MOVE.step, MOVE.radius * 0.55);
  // Wasser
  if (gr.y < SEA_LEVEL - 1.3 && ny < SEA_LEVEL - 1.1 && a.mode !== 'downed') {
    a.mode = 'swim'; a.crouch = false; a.pos.y = Math.max(ny, gr.y); a.vel.y = 0; a.grounded = false;
    return;
  }
  a.inWater = gr.y < SEA_LEVEL - 0.2;
  if (ny <= gr.y + 0.001 || (wasGrounded && a.vel.y <= 0 && a.pos.y - gr.y < 0.45)) {
    // Landung / Bodenkontakt (Hinabsteigen von Stufen wird "eingefangen")
    if (!wasGrounded) {
      const fall = a.fallStartY - gr.y;
      if (fall > 10 && a.mode !== 'downed') {
        a.fallDamage = Math.round((fall - 10) * 7);
      }
      a.noise = Math.max(a.noise, 0.4);
    }
    a.pos.y = gr.y;
    a.vel.y = 0;
    a.grounded = true;
    a.groundMat = gr.mat;
    a.fallStartY = a.pos.y;
  } else {
    a.pos.y = ny;
    if (a.grounded) a.fallStartY = a.pos.y;
    a.grounded = false;
    a.fallStartY = Math.max(a.fallStartY, a.pos.y);
  }
  const moved = Math.hypot(a.vel.x, a.vel.z) * dt;
  if (a.grounded) footsteps(a, moved, a.inWater ? 'water' : a.groundMat, crawl ? 0.1 : a.crouch ? 0.25 : a.sprinting ? 1 : 0.6);
  void time;
}

function footsteps(a: Actor, dist: number, surface: string, loud: number) {
  a.stepAccum += dist;
  const stride = a.sprinting ? 2.1 : a.crouch ? 1.2 : 1.7;
  if (a.stepAccum >= stride) {
    a.stepAccum = 0;
    a.noise = Math.max(a.noise, loud);
    bus.emit('footstep', { actorId: a.id, x: a.pos.x, y: a.pos.y, z: a.pos.z, surface, loud });
  }
}

/** Über Kanten klettern / über niedrige Hindernisse springen. */
export function tryMantle(a: Actor, world: World, fx: number, fz: number): boolean {
  if (a.downed || a.use) return false;
  const col = world.col;
  const feet = a.pos.y;
  for (const probe of [0.65, 0.95]) {
    const px = a.pos.x + fx * probe, pz = a.pos.z + fz * probe;
    const top = col.groundAt(px, pz, feet + 2.3, 0.15).y;
    const rise = top - feet;
    if (rise < 0.7 || rise > 2.3) continue;
    // Über dünne Hindernisse hinüber (Zäune, Mauern)
    const fx2 = a.pos.x + fx * 1.7, fz2 = a.pos.z + fz * 1.7;
    const beyond = col.groundAt(fx2, fz2, top + 0.1, 0.2).y;
    if (rise < 1.4 && beyond < top - 0.4 && col.isFree(fx2, beyond, fz2, 0.35, 1.7)) {
      a.mantle = { fx: a.pos.x, fy: feet, fz: a.pos.z, tx: fx2, ty: beyond, tz: fz2, t: 0 };
      a.mode = 'mantle'; a.crouch = false;
      return true;
    }
    if (!col.isFree(px, top, pz, 0.32, 1.7)) continue;
    // Kopf frei auf dem Weg?
    _d.set(fx, 0, fz);
    if (!col.lineOfSight(a.pos.x, top + 1.4, a.pos.z, px, top + 1.4, pz)) continue;
    a.mantle = { fx: a.pos.x, fy: feet, fz: a.pos.z, tx: px, ty: top, tz: pz, t: 0 };
    a.mode = 'mantle'; a.crouch = false;
    return true;
  }
  return false;
}
