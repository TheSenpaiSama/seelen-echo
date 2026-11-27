// Stil-Shader für (fast) alles im Spiel. Basis ist das günstige Lambert-Material von Three.js; seine
// Licht-Funktion wird durch eine eigene ersetzt:
//  - weiches, "gewickeltes" Diffuslicht mit sanfter Stufe (stilisiert statt hart)
//  - warmes Streulicht im Schattenübergang für Haut (Attribut surf.z)
//  - Glanzlicht je Vertex (surf.x), Selbstleuchten (surf.y)
//  - Randlicht in Himmelsfarbe (hebt Figuren vom Hintergrund ab)
//  - Varianten: prozedurale Gebäudemuster (Attribut pat), Terrain-Details, Laub mit Durchleuchtung, Wind
// Alles ohne Bildtexturen außer einer kleinen Rauschtextur – sparsam für Handys.
import * as THREE from 'three';

export const styleUniforms = {
  uTime: { value: 0 },
  uWind: { value: 1 },
  uRimColor: { value: new THREE.Color('#bfe3ff') },
  uRim: { value: 0.32 },
  uNoise: { value: null as THREE.Texture | null },
  uSunScatter: { value: new THREE.Color('#ffd2a8') },
};

export interface StyleOpts {
  color?: THREE.ColorRepresentation;
  vertexColors?: boolean;
  /** Attribut `surf` (vec3): Glanz, Selbstleuchten, Haut */
  surf?: boolean;
  /** Attribut `bake` (float): vorberechnete Sonnensichtbarkeit */
  bake?: boolean;
  /** Attribut `pat` (float): prozedurales Gebäudemuster aus Weltkoordinaten */
  pattern?: boolean;
  /** Terrain-Detailmodus, Attribut `tmat` (vec2: Fels, Sand) */
  terrain?: boolean;
  /** Laub: weiches Licht, Durchleuchtung */
  foliage?: boolean;
  /** Windstärke (0 = aus) und Referenzhöhe für die Biegung */
  wind?: number;
  windRef?: number;
  rim?: number;
  side?: THREE.Side;
  flatShading?: boolean;
  /** Gebackene Figurentexturen: Farbe (a = Glanz) und gepackte Normal-Map (rg = Normale, b = Leuchten, a = Haut) */
  map?: THREE.Texture | null;
  charNormal?: THREE.Texture | null;
  /** Gelee-Figur: eigene Uniforms je Instanz (Wackeln, Squash, Klarheit) */
  jelly?: JellyUniforms;
}

export interface JellyUniforms {
  uJig: { value: THREE.Vector3 };
  uSquash: { value: number };
  uJT: { value: number };
  uWob: { value: number };
  uJH: { value: number };
  uClarity: { value: number };
}
export function jellyUniforms(height: number, clarity: number): JellyUniforms {
  return { uJig: { value: new THREE.Vector3() }, uSquash: { value: 0 }, uJT: { value: Math.random() * 100 }, uWob: { value: 0.3 }, uJH: { value: height }, uClarity: { value: clarity } };
}

/** Kleine, kachelbare Rauschtextur (R: grob, G: fein, B: Flecken, A: Sprenkel). */
export function noiseTexture(): THREE.DataTexture {
  if (styleUniforms.uNoise.value) return styleUniforms.uNoise.value as THREE.DataTexture;
  const S = 256;
  const data = new Uint8Array(S * S * 4);
  const rnd = (x: number, y: number, s: number) => {
    let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };
  const vnoise = (x: number, y: number, f: number, s: number) => {
    const p = S / f;
    const fx = x / p, fy = y / p;
    const ix = Math.floor(fx), iy = Math.floor(fy);
    const tx = fx - ix, ty = fy - iy;
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const g = (a: number, b: number) => rnd(((a % f) + f) % f, ((b % f) + f) % f, s);
    const a = g(ix, iy), b = g(ix + 1, iy), c = g(ix, iy + 1), d = g(ix + 1, iy + 1);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = (y * S + x) * 4;
    const coarse = vnoise(x, y, 4, 1) * 0.5 + vnoise(x, y, 8, 2) * 0.3 + vnoise(x, y, 16, 3) * 0.2;
    const fine = vnoise(x, y, 32, 4) * 0.5 + vnoise(x, y, 64, 5) * 0.35 + vnoise(x, y, 128, 6) * 0.15;
    const blot = Math.min(1, Math.max(0, (vnoise(x, y, 12, 7) - 0.45) * 3));
    const speck = rnd(x, y, 9) > 0.86 ? 1 : rnd(x, y, 10) * 0.4;
    data[i] = coarse * 255; data[i + 1] = fine * 255; data[i + 2] = blot * 255; data[i + 3] = speck * 255;
  }
  const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  styleUniforms.uNoise.value = t;
  return t;
}

const LIGHT_FUNCS = /* glsl */ `
varying vec3 vViewPosition;
struct LambertMaterial { vec3 diffuseColor; float specularStrength; };

void RE_Direct_Lambert( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
  vec3 N = geometryNormal;
  vec3 L = directLight.direction;
  float ndl = dot( N, L );
  float wrap = mix( 0.28, 0.55, max( max( sSkin, sFoliage ), sJelly ) );
  float d = saturate( ( ndl + wrap ) / ( 1.0 + wrap ) );
  d = smoothstep( 0.0, 1.0, d );
  vec3 lc = directLight.color * sBake;
  vec3 diff = d * lc;
  // Warmes Streulicht im Übergang (Haut) – wirkt weich und lebendig
  diff += sSkin * lc * uSunScatter * ( 1.0 - abs( ndl ) ) * 0.35;
  // Gelee: Licht scheint durch
  diff += sJelly * lc * pow( saturate( dot( geometryViewDir, -L ) ), 2.0 ) * 0.7;
  // Laub: Licht scheint durch
  diff += sFoliage * lc * pow( saturate( dot( geometryViewDir, -L ) ), 3.0 ) * 0.45;
  reflectedLight.directDiffuse += diff * BRDF_Lambert( material.diffuseColor );
  if ( sGloss > 0.001 && ndl > 0.0 ) {
    vec3 H = normalize( L + geometryViewDir );
    float sp = pow( saturate( dot( N, H ) ), mix( 18.0, 140.0, sGloss ) + sJelly * 160.0 ) * sGloss * ( 1.4 + sJelly * 2.2 );
    reflectedLight.directSpecular += lc * sp;
  }
}
void RE_IndirectDiffuse_Lambert( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
  reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor ) * sAO;
}
#define RE_Direct RE_Direct_Lambert
#define RE_IndirectDiffuse RE_IndirectDiffuse_Lambert
`;

const PATTERN_FUNCS = /* glsl */ `
float hash12( vec2 p ) { vec3 p3 = fract( vec3( p.xyx ) * 0.1031 ); p3 += dot( p3, p3.yzx + 33.33 ); return fract( ( p3.x + p3.y ) * p3.z ); }
float lineAA( float x, float w ) { float fw = max( fwidth( x ), 1e-4 ); return 1.0 - smoothstep( w - fw, w + fw, abs( fract( x + 0.5 ) - 0.5 ) ); }
// Liefert Helligkeitsfaktor für das Muster
float patternShade( float pat, vec3 wp, vec3 wn, out float gloss ) {
  gloss = 0.0;
  vec3 an = abs( wn );
  vec2 p = an.y > max( an.x, an.z ) ? wp.xz : ( an.x > an.z ? vec2( wp.z, wp.y ) : vec2( wp.x, wp.y ) );
  float n = texture2D( uNoise, p * 0.11 ).r;
  float f = 1.0;
  if ( pat < 0.5 ) return 1.0;
  else if ( pat < 1.5 ) { // Putz
    f = 0.92 + 0.12 * n + 0.05 * texture2D( uNoise, p * 0.6 ).g;
  } else if ( pat < 2.5 ) { // Ziegel
    float row = floor( p.y / 0.24 );
    float bx = p.x / 0.52 + mod( row, 2.0 ) * 0.5;
    float id = hash12( vec2( floor( bx ), row ) );
    float mortar = max( lineAA( p.y / 0.24, 0.06 ), lineAA( bx, 0.035 ) * step( 0.2, an.y < 0.9 ? 1.0 : 0.0 ) );
    f = mix( 0.86 + id * 0.22, 0.7, mortar );
  } else if ( pat < 3.5 ) { // Dielen
    float b = p.y / 0.22;
    float id = hash12( vec2( floor( b ), 3.0 ) );
    float grain = texture2D( uNoise, vec2( p.x * 0.08, p.y * 1.7 ) ).g;
    f = ( 0.84 + id * 0.2 + grain * 0.12 ) * ( 1.0 - 0.35 * lineAA( b, 0.05 ) );
  } else if ( pat < 4.5 ) { // Wellblech
    f = 0.86 + 0.16 * sin( p.x * 41.9 ) * ( 1.0 - an.y ) + 0.08 * n;
    gloss = 0.35;
  } else if ( pat < 5.5 ) { // Beton-Platten
    f = ( 0.9 + 0.12 * n + 0.06 * texture2D( uNoise, p * 0.9 ).a ) * ( 1.0 - 0.18 * max( lineAA( p.x / 1.6, 0.012 ), lineAA( p.y / 1.6, 0.012 ) ) );
  } else if ( pat < 6.5 ) { // Naturstein
    float row = floor( p.y / 0.42 );
    float bx = p.x / ( 0.62 + 0.25 * hash12( vec2( row, 1.0 ) ) ) + hash12( vec2( row, 7.0 ) );
    float id = hash12( vec2( floor( bx ), row ) );
    float j = max( lineAA( p.y / 0.42, 0.07 ), lineAA( bx, 0.05 ) );
    f = mix( 0.8 + id * 0.3 + 0.1 * n, 0.62, j );
  } else if ( pat < 7.5 ) { // Dachziegel
    float row = p.y / 0.22 + p.x * 0.0;
    float col = p.x / 0.3 + mod( floor( row ), 2.0 ) * 0.5;
    float scal = fract( row ) - 0.25 * pow( abs( fract( col ) - 0.5 ) * 2.0, 2.0 );
    f = ( 0.82 + 0.2 * hash12( vec2( floor( col ), floor( row ) ) ) ) * mix( 0.68, 1.06, smoothstep( 0.0, 0.35, scal ) );
    gloss = 0.15;
  } else if ( pat < 8.5 ) { // Asphalt
    f = 0.9 + 0.18 * ( texture2D( uNoise, p * 0.7 ).a - 0.3 ) + 0.06 * n;
  } else { // Stoff
    f = 0.94 + 0.06 * sin( p.x * 220.0 ) * sin( p.y * 220.0 ) + 0.05 * n;
  }
  return f;
}
`;

export function makeStylized(o: StyleOpts = {}): THREE.MeshLambertMaterial {
  noiseTexture();
  const m = new THREE.MeshLambertMaterial({ color: o.color ?? 0xffffff, vertexColors: !!o.vertexColors, side: o.side ?? THREE.FrontSide, flatShading: !!o.flatShading });
  if (o.map) m.map = o.map;
  if (o.charNormal) { m.normalMap = o.charNormal; m.normalMapType = THREE.TangentSpaceNormalMap; }
  const defines: string[] = [];
  if (o.surf) defines.push('#define USE_SURF');
  if (o.bake) defines.push('#define USE_BAKE');
  if (o.pattern) defines.push('#define USE_PATTERN');
  if (o.terrain) defines.push('#define USE_TERRAIN');
  if (o.foliage) defines.push('#define USE_FOLIAGE');
  if (o.wind) defines.push('#define USE_WIND');
  if (o.map && o.charNormal) defines.push('#define USE_CHARTEX');
  if (o.jelly) defines.push('#define USE_JELLY');
  const rim = (o.rim ?? 1).toFixed(3);
  const windStr = (o.wind ?? 0).toFixed(3), windRef = (o.windRef ?? 6).toFixed(2);
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, styleUniforms);
    if (o.jelly) Object.assign(sh.uniforms, o.jelly);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
${defines.join('\n')}
uniform float uTime; uniform float uWind;
varying vec3 vSWorld; varying vec3 vSWorldN;
#ifdef USE_SURF
attribute vec3 surf; varying vec3 vSurf;
#endif
#ifdef USE_BAKE
attribute float bake; varying float vBake;
#endif
#ifdef USE_PATTERN
attribute float pat; varying float vPat;
#endif
#ifdef USE_TERRAIN
attribute vec2 tmat; varying vec2 vTmat;
#endif
#ifdef USE_JELLY
uniform vec3 uJig; uniform float uSquash; uniform float uJT; uniform float uWob; uniform float uJH;
varying vec3 vJObj;
#endif`)
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>
#ifdef USE_JELLY
{
  vJObj = position;
  float h = clamp( transformed.y / uJH, 0.0, 1.5 );
  float hh = h * h;
  // Nachschwingen: oben stärker als unten
  transformed += uJig * hh;
  // Squash & Stretch um den Boden, volumenerhaltend
  float sq = uSquash;
  transformed.y *= 1.0 - sq;
  transformed.xz *= 1.0 + sq * ( 0.55 + 0.35 * h );
  // Atmen / Wabern
  float w = sin( uJT * 5.5 + transformed.y * 7.0 ) * uWob;
  transformed.xz *= 1.0 + w * 0.025 * h;
  transformed.y *= 1.0 + sin( uJT * 2.2 ) * 0.012 * uWob;
  // Nicht in den Boden sinken: unten weich plattdrücken
  if ( transformed.y < 0.02 ) { float pen = 0.02 - transformed.y; transformed.y = 0.02 - pen * 0.15; transformed.xz *= 1.0 + pen * 1.4; }
}
#endif`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_WIND
{
  vec4 wpw = vec4( transformed, 1.0 );
  #ifdef USE_INSTANCING
    wpw = instanceMatrix * wpw;
  #endif
  wpw = modelMatrix * wpw;
  float hw = max( 0.0, transformed.y ) / ${windRef};
  float ph = wpw.x * 0.05 + wpw.z * 0.07;
  float sway = ( sin( uTime * 1.6 + ph ) * 0.6 + sin( uTime * 3.7 + ph * 2.3 ) * 0.25 ) * uWind * ${windStr};
  transformed.x += sway * hw * hw * 0.35;
  transformed.z += sway * hw * hw * 0.2;
}
#endif`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
{
  vec4 swp = vec4( transformed, 1.0 );
  #ifdef USE_INSTANCING
    swp = instanceMatrix * swp;
  #endif
  vSWorld = ( modelMatrix * swp ).xyz;
  vec3 sn = objectNormal;
  #ifdef USE_INSTANCING
    sn = mat3( instanceMatrix ) * sn;
  #endif
  vSWorldN = normalize( mat3( modelMatrix ) * sn );
}
#ifdef USE_SURF
vSurf = surf;
#endif
#ifdef USE_BAKE
vBake = bake;
#endif
#ifdef USE_PATTERN
vPat = pat;
#endif
#ifdef USE_TERRAIN
vTmat = tmat;
#endif`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
${defines.join('\n')}
uniform float uTime; uniform vec3 uRimColor; uniform float uRim; uniform sampler2D uNoise; uniform vec3 uSunScatter;
varying vec3 vSWorld; varying vec3 vSWorldN;
#ifdef USE_SURF
varying vec3 vSurf;
#endif
#ifdef USE_BAKE
varying float vBake;
#endif
#ifdef USE_PATTERN
varying float vPat;
#endif
#ifdef USE_TERRAIN
varying vec2 vTmat;
#endif
float sGloss = 0.0; float sEmit = 0.0; float sSkin = 0.0; float sFoliage = 0.0; float sBake = 1.0; float sAO = 1.0; float sJelly = 0.0;
#ifdef USE_JELLY
uniform float uClarity; varying vec3 vJObj;
#endif
${PATTERN_FUNCS}`)
      .replace('#include <lights_lambert_pars_fragment>', LIGHT_FUNCS)
      .replace('#include <normal_fragment_maps>', `
#ifdef USE_CHARTEX
  {
    vec4 nTex = texture2D( normalMap, vNormalMapUv );
    vec3 mapN = vec3( nTex.xy * 2.0 - 1.0, 0.0 );
    mapN.z = sqrt( saturate( 1.0 - dot( mapN.xy, mapN.xy ) ) );
    normal = normalize( tbn * mapN );
    sEmit = nTex.b; sSkin = saturate( nTex.a * 2.0 - 1.0 );
    #ifdef USE_JELLY
      sJelly = sSkin; sSkin = 0.0;
    #endif
  }
#else
  #include <normal_fragment_maps>
#endif`)
      .replace('#include <color_fragment>', `#include <color_fragment>
#ifdef USE_SURF
  sGloss = vSurf.x; sEmit = vSurf.y; sSkin = vSurf.z;
  #ifdef USE_JELLY
    sJelly = sSkin; sSkin = 0.0;
  #endif
#endif
#ifdef USE_CHARTEX
  sGloss = saturate( diffuseColor.a * 2.0 - 1.0 ); diffuseColor.a = 1.0;
#endif
#ifdef USE_BAKE
  sBake = vBake;
  sAO = mix( 0.72, 1.0, vBake );
#endif
#ifdef USE_FOLIAGE
  #ifdef USE_SURF
    sFoliage = vSurf.z; sSkin = 0.0;
  #else
    sFoliage = 1.0;
  #endif
#endif
#ifdef USE_PATTERN
  { float pg; diffuseColor.rgb *= patternShade( vPat, vSWorld, normalize( vSWorldN ), pg ); sGloss = max( sGloss, pg ); }
#endif
#ifdef USE_TERRAIN
  {
    vec2 tp = vSWorld.xz;
    float macro = texture2D( uNoise, tp * 0.0021 ).r;
    float mid = texture2D( uNoise, tp * 0.019 ).g;
    float fine = texture2D( uNoise, tp * 0.17 ).a;
    float rock = vTmat.x, sand = vTmat.y;
    vec3 c = diffuseColor.rgb;
    c *= 0.86 + 0.24 * macro;                      // große Farbvariation
    c *= mix( 0.93 + 0.12 * mid, 1.0, rock );       // Grasflecken
    c = mix( c, c * ( 0.85 + 0.3 * fine ), 0.55 );  // Halme / Körnung
    // Felsschichten an Hängen
    float strata = 0.85 + 0.15 * sin( vSWorld.y * 2.3 + mid * 6.0 );
    c = mix( c, c * strata, rock );
    // Sandriffel
    c = mix( c, c * ( 0.94 + 0.08 * sin( dot( tp, vec2( 0.9, 0.4 ) ) * 3.0 + mid * 4.0 ) ), sand );
    diffuseColor.rgb = c;
  }
#endif`)
      .replace('#include <opaque_fragment>', `
{
  // Randlicht in Himmelsfarbe
  float rimF = pow( 1.0 - saturate( abs( dot( normal, normalize( -vViewPosition ) ) ) ), 3.0 );
  float up = saturate( normalize( vSWorldN ).y * 0.5 + 0.5 );
  outgoingLight += uRimColor * rimF * uRim * ${rim} * ( 0.45 + 0.55 * up ) * ( 0.6 + 0.4 * sBake );
  outgoingLight += diffuseColor.rgb * sEmit * 2.2;
#ifdef USE_JELLY
  {
    vec3 V = normalize( -vViewPosition );
    float ndv = saturate( dot( normal, V ) );
    float jel = sJelly;
    float fr = pow( 1.0 - ndv, 2.4 );
    vec3 alb = diffuseColor.rgb;
    float aLum = dot( alb, vec3( 0.299, 0.587, 0.114 ) );
    vec3 albS = max( vec3( 0.0 ), mix( vec3( aLum ), alb, 1.45 ) );
    // Licht auf satter Grundfarbe; Kern (dickes Gelee) dunkler und tiefer
    vec3 lit = outgoingLight * ( albS / max( alb, vec3( 0.03 ) ) );
    vec3 jellyCol = lit * mix( 1.0, 0.62, ndv * ndv ) * 0.95;
    // gestreutes Innenlicht
    jellyCol += albS * ( 0.03 + 0.05 * uClarity );
    // farbiger Rand wie bei Gummibärchen
    jellyCol += albS * fr * ( 0.55 + 0.45 * uClarity );
    // Glanz: Himmel am Rand, weicher Studio-Glanzstreifen oben
    vec3 Rv = reflect( -V, normal );
    vec3 Rw = normalize( ( vec4( Rv, 0.0 ) * viewMatrix ).xyz );
    float skyR = smoothstep( -0.1, 0.9, Rw.y );
    jellyCol += vec3( 0.75, 0.85, 1.0 ) * skyR * fr * 0.35 * sGloss;
    float band = pow( saturate( dot( Rw, normalize( vec3( -0.35, 0.85, 0.4 ) ) ) ), 36.0 );
    jellyCol += vec3( 1.0 ) * band * 0.75 * sGloss;
    // Sprudel-Glitzer im Inneren: feine helle Pünktchen, einige funkeln
    vec3 gp = floor( vJObj * 140.0 );
    float g = fract( sin( dot( gp, vec3( 12.9898, 78.233, 37.719 ) ) ) * 43758.5453 );
    vec3 gc = fract( vJObj * 140.0 ) - 0.5;
    float dotm = smoothstep( 0.32, 0.12, length( gc ) );
    float tw = fract( g * 13.7 + dot( V, vec3( 3.1, 1.7, 2.3 ) ) * 1.5 );
    jellyCol += mix( alb, vec3( 1.0 ), 0.6 ) * step( 0.955, g ) * dotm * ( 0.25 + 0.9 * smoothstep( 0.7, 1.0, tw ) ) * uClarity;
    outgoingLight = mix( outgoingLight, jellyCol, jel );
  }
#endif
}
#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `sty|${defines.join(',')}|${rim}|${windStr}|${windRef}`;
  if (o.jelly) m.userData.jelly = o.jelly;
  return m;
}

/** Hilfsfunktion: `surf`-Attribut für eine Geometrie mit konstanten Werten anlegen. */
export function setSurf(geo: THREE.BufferGeometry, gloss: number, emit = 0, skin = 0) {
  const n = geo.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = gloss; a[i * 3 + 1] = emit; a[i * 3 + 2] = skin; }
  geo.setAttribute('surf', new THREE.BufferAttribute(a, 3));
  return geo;
}
