// Dynamisches Wetter: weiche Übergänge zwischen Zuständen, Regen-Partikel, Blitze, Nebel, Wind.
// Spielerische Auswirkungen: Sichtweite (Bots) und Hörweite (Schritte/Schüsse).
import * as THREE from 'three';
import { lerp, Rng, clamp } from '../core/math';
import { bus } from '../core/events';
import type { Sky } from './sky';
import { windUniforms } from '../render/materials';

export type WeatherKind = 'clear' | 'cloudy' | 'rain' | 'heavyRain' | 'fog' | 'storm';

export const WEATHER_NAMES: Record<WeatherKind, string> = {
  clear: 'Sonnig', cloudy: 'Bewölkt', rain: 'Regen', heavyRain: 'Starkregen', fog: 'Nebel', storm: 'Gewitter',
};

interface WeatherParams {
  top: string; horizon: string; fogColor: string; fogNear: number; fogFar: number;
  sun: number; hemi: number; cloud: number; dark: number; rain: number; wind: number; lightning: number;
  sight: number; hearing: number;
}

const P: Record<WeatherKind, WeatherParams> = {
  clear:     { top: '#3a8ae0', horizon: '#c4e6ff', fogColor: '#cfe6f7', fogNear: 260, fogFar: 1500, sun: 3.0, hemi: 0.85, cloud: 0.3, dark: 0, rain: 0, wind: 0.7, lightning: 0, sight: 1, hearing: 1 },
  cloudy:    { top: '#6c8fb3', horizon: '#c9d6e2', fogColor: '#c3cfd9', fogNear: 220, fogFar: 1200, sun: 1.4, hemi: 1.2, cloud: 0.8, dark: 0.15, rain: 0, wind: 1.0, lightning: 0, sight: 0.95, hearing: 1 },
  rain:      { top: '#56677a', horizon: '#9aa8b5', fogColor: '#8f9aa5', fogNear: 120, fogFar: 700, sun: 0.7, hemi: 1.0, cloud: 1, dark: 0.45, rain: 0.55, wind: 1.4, lightning: 0, sight: 0.8, hearing: 0.8 },
  heavyRain: { top: '#3f4b58', horizon: '#7b8794', fogColor: '#727d88', fogNear: 60, fogFar: 420, sun: 0.4, hemi: 0.85, cloud: 1, dark: 0.65, rain: 1, wind: 2.0, lightning: 0.05, sight: 0.6, hearing: 0.6 },
  fog:       { top: '#a6b2bd', horizon: '#d4dade', fogColor: '#cdd3d8', fogNear: 15, fogFar: 230, sun: 1.0, hemi: 1.3, cloud: 0.7, dark: 0.1, rain: 0, wind: 0.3, lightning: 0, sight: 0.45, hearing: 1 },
  storm:     { top: '#2c3340', horizon: '#5d6773', fogColor: '#58616b', fogNear: 60, fogFar: 520, sun: 0.35, hemi: 0.75, cloud: 1, dark: 0.8, rain: 0.85, wind: 2.4, lightning: 0.25, sight: 0.65, hearing: 0.65 },
};

export class Weather {
  kind: WeatherKind = 'clear';
  private target: WeatherParams = { ...P.clear };
  private cur: WeatherParams = { ...P.clear };
  private timer = 0;
  private rng: Rng;
  private rain: THREE.LineSegments;
  private rainPos: Float32Array;
  private rainVel: Float32Array;
  private flash = 0;
  private nextLightning = 5;
  readonly wind = new THREE.Vector2(1, 0.3);
  /** Faktoren für Gameplay (Bots) */
  sight = 1;
  hearing = 1;
  stormOverride = 0; // Dunkelheit durch den Schleier in späten Phasen
  enabled = true;

  constructor(private scene: THREE.Scene, private sky: Sky, seed: number) {
    this.rng = new Rng(seed);
    const N = 5000;
    this.rainPos = new Float32Array(N * 6);
    this.rainVel = new Float32Array(N);
    for (let i = 0; i < N; i++) this.resetDrop(i, 0, 0, 0, true);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.rainPos, 3));
    this.rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xc9d8e8, transparent: true, opacity: 0.5, depthWrite: false }));
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    scene.add(this.rain);
    scene.fog = new THREE.Fog(P.clear.fogColor, P.clear.fogNear, P.clear.fogFar);
  }

  private resetDrop(i: number, cx: number, cy: number, cz: number, randomY: boolean) {
    const x = cx + this.rng.range(-40, 40), z = cz + this.rng.range(-40, 40);
    const y = cy + (randomY ? this.rng.range(-10, 30) : this.rng.range(20, 30));
    const o = i * 6;
    this.rainPos[o] = x; this.rainPos[o + 1] = y; this.rainPos[o + 2] = z;
    this.rainPos[o + 3] = x; this.rainPos[o + 4] = y - 0.9; this.rainPos[o + 5] = z;
    this.rainVel[i] = this.rng.range(28, 36);
  }

  set(kind: WeatherKind, instant = false) {
    this.kind = kind;
    this.target = { ...P[kind] };
    if (instant) this.cur = { ...P[kind] };
    bus.emit('weather:change', { kind });
  }

  randomize(seedish: number) {
    const r = new Rng(seedish).next();
    const k: WeatherKind = r < 0.38 ? 'clear' : r < 0.6 ? 'cloudy' : r < 0.75 ? 'rain' : r < 0.85 ? 'fog' : r < 0.93 ? 'heavyRain' : 'storm';
    this.set(k, true);
    this.timer = this.rng.range(150, 260);
  }

  update(dt: number, cam: THREE.Vector3, viewDistance: number) {
    // Wetterwechsel im Laufe der Runde
    this.timer -= dt;
    if (this.enabled && this.timer <= 0) {
      const next: Record<WeatherKind, WeatherKind[]> = {
        clear: ['cloudy', 'clear', 'fog'], cloudy: ['rain', 'clear', 'storm'], rain: ['heavyRain', 'cloudy'],
        heavyRain: ['storm', 'rain'], fog: ['cloudy', 'clear'], storm: ['rain', 'cloudy'],
      };
      this.set(this.rng.pick(next[this.kind]));
      this.timer = this.rng.range(140, 240);
    }
    const k = 1 - Math.exp(-dt * 0.25);
    const c = this.cur, t = this.target;
    for (const key of ['fogNear', 'fogFar', 'sun', 'hemi', 'cloud', 'dark', 'rain', 'wind', 'lightning', 'sight', 'hearing'] as const) c[key] = lerp(c[key], t[key], k);
    const lerpCol = (a: string, b: string) => new THREE.Color(a).lerp(new THREE.Color(b), k).getStyle();
    c.top = lerpCol(c.top, t.top); c.horizon = lerpCol(c.horizon, t.horizon); c.fogColor = lerpCol(c.fogColor, t.fogColor);

    const veil = this.stormOverride;
    const fog = this.scene.fog as THREE.Fog;
    fog.color.set(c.fogColor).lerp(new THREE.Color('#5b4a7a'), veil * 0.35);
    fog.near = c.fogNear;
    fog.far = Math.min(c.fogFar, viewDistance);
    this.sky.uniforms.uTop.value.set(c.top).lerp(new THREE.Color('#3b2a5a'), veil * 0.3);
    this.sky.uniforms.uHorizon.value.copy(fog.color);
    this.sky.uniforms.uBottom.value.copy(fog.color);
    this.sky.uniforms.uSunSize.value = clamp(1 - c.dark * 1.2, 0, 1);
    this.sky.cloudCover = c.cloud;
    this.sky.cloudDarkness = c.dark;
    this.sky.sun.intensity = c.sun * (1 - veil * 0.3);
    this.sky.hemi.intensity = c.hemi;
    this.wind.set(Math.cos(0.4) * c.wind, Math.sin(0.4) * c.wind);
    windUniforms.uWind.value = 0.6 + c.wind * 0.5;
    this.sight = c.sight;
    this.hearing = c.hearing;

    // Regen
    const rainAmt = c.rain;
    this.rain.visible = rainAmt > 0.03;
    if (this.rain.visible) {
      const n = Math.floor((this.rainPos.length / 6) * rainAmt);
      const geo = this.rain.geometry;
      geo.setDrawRange(0, n * 2);
      const wx = this.wind.x * 1.5, wz = this.wind.y * 1.5;
      for (let i = 0; i < n; i++) {
        const o = i * 6;
        const v = this.rainVel[i] * dt;
        this.rainPos[o] += wx * dt; this.rainPos[o + 2] += wz * dt; this.rainPos[o + 1] -= v;
        this.rainPos[o + 3] = this.rainPos[o] - wx * 0.03; this.rainPos[o + 5] = this.rainPos[o + 2] - wz * 0.03; this.rainPos[o + 4] = this.rainPos[o + 1] + 0.9;
        if (this.rainPos[o + 1] < cam.y - 15 || Math.abs(this.rainPos[o] - cam.x) > 45 || Math.abs(this.rainPos[o + 2] - cam.z) > 45) this.resetDrop(i, cam.x, cam.y, cam.z, false);
      }
      (geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (this.rain.material as THREE.LineBasicMaterial).opacity = 0.25 + rainAmt * 0.35;
    }

    // Blitze
    this.flash = Math.max(0, this.flash - dt * 4);
    if (c.lightning > 0.04) {
      this.nextLightning -= dt;
      if (this.nextLightning <= 0) {
        this.flash = 1;
        this.nextLightning = this.rng.range(4, 14) / (c.lightning * 4);
        bus.emit('thunder', { delay: this.rng.range(0.4, 2.5), intensity: this.rng.range(0.5, 1) });
      }
    }
    this.sky.ambient.intensity = 0.08 + this.flash * 3.5;
  }

  /** Aktuelle Parameter (für Audio) */
  get rainAmount() { return this.cur.rain; }
  get windAmount() { return this.cur.wind; }
}
