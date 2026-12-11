/* Sky, clouds, stars, sun and moon, and the image-based light that follows them.
   Time of day is a preset blended over a couple of seconds, never a hard cut. */

import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { clamp, lerp, damp, tex, bus, FOG_GLSL } from './core_slimshi.js';
import { backdropTexForSpot, customTexRecord } from './customtex_slimshi.js';
import { windNow, WEATHER_PRESETS, setWeatherPreset, getWeatherPreset } from './conditions_slimshi.js';
import { SHARED, gustAt } from './nature_slimshi.js';

/* Live 3D wind vector + traveling gust envelope, shared with foliage (SHARED.uWind /
   SHARED.uWindDir / SHARED.uGustNow) so rain, petals, reeds, boughs and lanterns lean together. */
function ensureSharedWindUniforms() {
  if (!SHARED.uWindDir) SHARED.uWindDir = { value: new THREE.Vector2(0.83, 0.55) };
  if (!SHARED.uGustNow) SHARED.uGustNow = { value: 1 };
  return SHARED;
}
ensureSharedWindUniforms();

const WEATHER_COPY_KEYS = ['cloud', 'fogMul', 'fogFall', 'sunMul', 'rain', 'wind', 'wave', 'grey', 'snow', 'storm'];
function copyWeatherPreset(dst, name) {
  const src = WEATHER[name] || WEATHER.clear;
  for (let i = 0; i < WEATHER_COPY_KEYS.length; i++) {
    const k = WEATHER_COPY_KEYS[i];
    dst[k] = src[k];
  }
  if (dst.snow == null) dst.snow = 0;
  if (dst.storm == null) dst.storm = 0;
  dst.windX = dst.windX || 0.42;
  dst.windZ = dst.windZ || 0.18;
  dst.gustNow = dst.gustNow || 1;
  return dst;
}

/* Shared live atmospheric uniforms driven every frame by createSky(), consumed by
   createVistaHorizon() so distant mountain/cliff/alpine panoramas automatically inherit
   dawn golden mist, midday Rayleigh blue, sunset amber glow, night moonlight and storm haze. */
export const VISTA_LIGHT = {
  uTime: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0, 0.4, -0.9) },
  uSunCol: { value: new THREE.Color(1, 0.95, 0.88) },
  uSkyTint: { value: new THREE.Color(0x9ec0de) },
  uHorizonCol: { value: new THREE.Color(0xc4d4dd) },
  uDayLum: { value: 1.0 },
  uWarmth: { value: 0.2 },
  uNight: { value: 0.0 },
  uGrey: { value: 0.0 },
  uFogDensity: { value: 0.0016 },
  uFogFalloff: { value: 0.05 }
};

let SHARED_VISTA_GEO = null;
let FALLBACK_VISTA_TEX = null;

function getVistaCylinderGeo() {
  if (SHARED_VISTA_GEO) return SHARED_VISTA_GEO;
  // Open-ended unit cylinder (radius 1, height 1, y in [0..1]); continuous 0..1 UVs avoid atan2 mip seams
  const g = new THREE.CylinderGeometry(1, 1, 1, 128, 12, true);
  g.translate(0, 0.5, 0);
  g.userData.shared = true;
  SHARED_VISTA_GEO = g;
  return g;
}

function getFallbackVistaTex() {
  if (FALLBACK_VISTA_TEX) return FALLBACK_VISTA_TEX;
  const data = new Uint8Array([165, 182, 196, 255]);
  const t = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  t.userData.shared = true;
  FALLBACK_VISTA_TEX = t;
  return t;
}

const VISTA_VERT = /* glsl */`
varying vec2 vUv;
varying vec3 vWorldPos;
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const VISTA_FRAG = /* glsl */`
uniform sampler2D uMap;
uniform float uHasTex;
uniform float uMistOnly;
uniform float uLandwardOnly;
uniform float uRepeatX;
uniform float uAzimShift;
uniform float uOpacity;
uniform float uHazeMix;
uniform float uBotFeather;
uniform float uTopFeather;
uniform float uContrast;
uniform float uTime;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uSkyTint;
uniform vec3 uHorizonCol;
uniform float uDayLum;
uniform float uWarmth;
uniform float uNight;
uniform float uGrey;
uniform float uFogDensity;
uniform float uFogFalloff;
varying vec2 vUv;
varying vec3 vWorldPos;

${FOG_GLSL}

float vhHash(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}
float vhNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(vhHash(i), vhHash(i + vec2(1.0, 0.0)), f.x),
             mix(vhHash(i + vec2(0.0, 1.0)), vhHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float vhFbm(vec2 p) {
  return vhNoise(p) * 0.55 + vhNoise(p * 2.13 + 5.7) * 0.30 + vhNoise(p * 4.41 + 11.3) * 0.15;
}
// Horizontally periodic value noise (modulo exact integer period per), enabling completely
// seamless 360-degree lateral silk-ribbon mountain/sea mist advection across vUv.x = 0..1
float vhNoiseWrap(vec2 p, float per) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float x0 = mod(i.x, per), x1 = mod(i.x + 1.0, per);
  return mix(mix(vhHash(vec2(x0, i.y)), vhHash(vec2(x1, i.y)), f.x),
             mix(vhHash(vec2(x0, i.y + 1.0)), vhHash(vec2(x1, i.y + 1.0)), f.x), f.y);
}

void main() {
  float v = clamp(vUv.y, 0.008, 0.992);
  // The cylinder starts at +Z, on the landward side of the coast.
  float landward = 1.0;
  if (uLandwardOnly > 0.5) {
    landward = smoothstep(0.0, 0.26, cos(vUv.x * 6.2831853));
    if (landward < 0.003) discard;
  }

  // Organic ridge & mist undulation so top and bottom edges never read as flat geometric rings
  float ang = (vUv.x + uAzimShift) * 6.2831853;
  vec2 ringP = vec2(cos(ang), sin(ang));
  float mistDrift = vhFbm(ringP * 3.2 + vec2(uTime * 0.004, -uTime * 0.003));
  float crestWave = (vhFbm(ringP * 5.5 + 3.1) - 0.5) * 0.09;
  // Integer repeats and periodic offsets keep the wrap continuous.
  vec2 suv = vec2(vUv.x * uRepeatX + uAzimShift + ringP.y * 0.12,
                  clamp(v + crestWave * 0.32, 0.008, 0.992));
  vec3 dir = normalize(vWorldPos - cameraPosition);
  float fog = heightFogAmount(cameraPosition, vWorldPos, uFogDensity, uFogFalloff);

  // Bottom feather: melts seamlessly into horizon fog & valley mist banks
  float botStart = 0.015 + mistDrift * 0.045;
  float botEnd = uBotFeather + mistDrift * 0.08;
  float botAlpha = smoothstep(botStart, botEnd, v);

  // Top feather: dissolves smoothly into the live Three.js Sky dome & cloud deck
  float topStart = uTopFeather + crestWave;
  float topAlpha = 1.0 - smoothstep(topStart, min(0.97, topStart + 0.28), v);

  vec3 col;
  float alpha;

  if (uMistOnly > 0.5) {
    // Subtle waterline atmospheric mist veil only — zero texture sampling, zero ghost building silhouettes
    float lowWaist = smoothstep(0.012, 0.14, v) * (1.0 - smoothstep(0.22, uTopFeather, v));
    float driftM1 = (vUv.x + uAzimShift) * 7.0 + uTime * 0.0075;
    float mSilk1 = vhNoiseWrap(vec2(driftM1, v * 16.0 + (mistDrift - 0.5) * 1.1), 7.0);
    float driftM2 = (vUv.x + uAzimShift * 1.6) * 15.0 - uTime * 0.011 + mSilk1 * 0.55;
    float mSilk2 = vhNoiseWrap(vec2(driftM2, v * 30.0 - mSilk1 * 0.8), 15.0);
    float veil = 0.45 + 0.55 * smoothstep(0.32, 0.82, mSilk1 * 0.6 + mSilk2 * 0.4);
    float sunMuM = max(dot(dir, normalize(uSunDir)), 0.0);
    float mieM = pow(sunMuM, 5.0) * 0.38 + pow(sunMuM, 16.0) * 0.45;
    col = uHorizonCol * (1.03 - uNight * 0.14)
      + uSunCol * (0.10 + 0.38 * mieM) * (0.20 + 0.75 * uWarmth) * (1.0 - uNight * 0.85) * (1.0 - uGrey * 0.55)
      + vec3(0.028, 0.046, 0.082) * uNight;
    col = mix(col, uHorizonCol, fog);
    alpha = clamp(lowWaist * veil * uOpacity * mix(0.35, 1.0, fog), 0.0, 1.0);
  } else {
    vec3 raw = vec3(0.45, 0.52, 0.58);
    if (uHasTex > 0.5) {
      raw = texture2D(uMap, suv).rgb;
    } else {
      // Graceful procedural shanshui silhouette while high-res panorama streams in
      float ridgeH = 0.36 + vhFbm(ringP * 2.2 + 1.7) * 0.28;
      float inMtn = 1.0 - smoothstep(ridgeH - 0.04, ridgeH + 0.06, v);
      raw = mix(vec3(0.68, 0.76, 0.84), vec3(0.24, 0.32, 0.36), inMtn);
    }

    // Extract luminance & micro-relief contrast while neutralizing baked photo colour temperature
    // when the live sky is at midday, overcast, or night; retain warm golden chroma at dawn/sunset!
    float lum = dot(raw, vec3(0.299, 0.587, 0.114));
    float shapedLum = clamp(0.5 + (lum - 0.5) * uContrast, 0.03, 1.35);
    vec3 neutralTone = vec3(shapedLum) * mix(vec3(0.76, 0.85, 0.96), vec3(0.95, 0.97, 1.0), smoothstep(0.2, 0.75, v));
    float keepWarmChroma = clamp(0.24 + uWarmth * 0.68, 0.0, 0.90) * (1.0 - uNight * 0.88) * (1.0 - uGrey * 0.75);
    vec3 baseDetail = mix(neutralTone, raw, keepWarmChroma);

    // Directional solar scattering: peaks & mist facing the sun catch warm rim/forward glow;
    // opposite azimuth cools into deep Rayleigh blue-slate shadow
    vec2 sunXZ = length(uSunDir.xz) > 1e-3 ? normalize(uSunDir.xz) : vec2(0.0, -1.0);
    vec2 viewXZ = length(dir.xz) > 1e-3 ? normalize(dir.xz) : vec2(0.0, -1.0);
    float azimAlign = dot(viewXZ, sunXZ) * 0.5 + 0.5;
    float sunMu = max(dot(dir, normalize(uSunDir)), 0.0);
    float mieGlow = pow(sunMu, 5.0) * 0.42 + pow(sunMu, 18.0) * 0.55;

    // Relight by live time-of-day luminance, sky hemisphere tint, and low-sun golden/rose warmth
    vec3 envLight = mix(uSkyTint, uHorizonCol, 0.45) * uDayLum;
    vec3 lit = baseDetail * (envLight * 1.45 + uSunCol * (0.18 + 0.34 * pow(azimAlign, 2.0)) * (1.0 - uNight * 0.82));
    lit += uSunCol * mieGlow * (0.22 + 0.48 * uWarmth) * (0.35 + 0.65 * shapedLum) * (1.0 - uGrey * 0.65);

    // Night moonlight: cool silver-indigo mountain silhouettes with faint snow/ridge sheen
    if (uNight > 0.01) {
      vec3 moonCol = vec3(0.055, 0.082, 0.145) * (0.35 + 1.15 * shapedLum) + uHorizonCol * 0.45;
      lit = mix(lit, moonCol, uNight * 0.86);
    }

    // Height-dependent atmospheric perspective:
    // - Lower third melts into exact horizon fog colour (zero seam with water/ground haze)
    // - Middle band carries aerial-perspective haze (thickening naturally in mist/rain weather)
    // - Upper third blends toward sky dome colour before alpha reaches zero
    float lowMist = 1.0 - smoothstep(0.04, uBotFeather + 0.18, v);
    float highSky = smoothstep(topStart - 0.14, min(0.96, topStart + 0.24), v);
    vec3 skyMatch = mix(uHorizonCol, uSkyTint * uDayLum + uSunCol * mieGlow * 0.35, smoothstep(0.15, 0.85, v));

    col = mix(lit, uHorizonCol, mix(uHazeMix, 1.0, max(fog, lowMist)));

    // Delicate slow-drifting horizontal silk-ribbon mountain/sea mist along the mid-lower waist:
    // two sheared periodic octaves pool in dark ravines while sunlit rocky crests pierce through
    float layerParallax = 0.72 + uHazeMix * 0.78;
    float waistBand = smoothstep(0.045, 0.23, v) * (1.0 - smoothstep(0.35, 0.68, v));
    float driftX1 = (vUv.x + uAzimShift) * 8.0 + uTime * 0.0085 * layerParallax;
    float silk1 = vhNoiseWrap(vec2(driftX1, v * 20.0 + (mistDrift - 0.5) * 1.35), 8.0);
    float driftX2 = (vUv.x + uAzimShift * 1.7) * 18.0 + uTime * 0.0145 * layerParallax + silk1 * 0.65;
    float silk2 = vhNoiseWrap(vec2(driftX2, v * 38.0 - silk1 * 0.9), 18.0);
    float ribbon = smoothstep(0.43, 0.79, silk1 * 0.58 + silk2 * 0.42) + smoothstep(0.58, 0.88, silk2) * 0.38;
    float valleyPool = 0.40 + 0.60 * (1.0 - smoothstep(0.26, 0.78, shapedLum));
    float mistMood = clamp(0.26 + uWarmth * 0.44 + fog * 0.48 + uGrey * 0.18, 0.20, 0.88);
    float silkVeil = clamp(ribbon * waistBand * valleyPool * mistMood * 0.62, 0.0, 0.68);
    vec3 mistCol = uHorizonCol * (1.05 - uNight * 0.16)
      + uSunCol * (0.12 + 0.44 * mieGlow) * (0.22 + 0.78 * uWarmth) * (1.0 - uNight * 0.85) * (1.0 - uGrey * 0.55)
      + vec3(0.032, 0.052, 0.092) * uNight;
    col = mix(col, mistCol, silkVeil);

    col = mix(col, skyMatch, highSky * 0.82);

    // Let bright sky feather into the dome and ease dark silhouettes into their full opacity.
    float skyPixelSoft = 1.0 - smoothstep(0.52, 0.86, v) * smoothstep(0.62, 0.92, lum) * 0.54;
    float solidMid = smoothstep(botEnd - 0.06, botEnd + 0.08, v) * (1.0 - smoothstep(topStart - 0.02, topStart + 0.04, v)) * (1.0 - smoothstep(0.60, 0.68, lum));
    float baseAlpha = botAlpha * topAlpha * skyPixelSoft * uOpacity + silkVeil * botAlpha * topAlpha * 0.18;
    alpha = clamp(mix(baseAlpha, max(baseAlpha, uOpacity), solidMid), 0.0, 1.0);
  }

  alpha *= landward;
  if (alpha < 0.003) discard;
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/* Multi-layer Atmospheric Vista Horizon Cylinder behind the 3D landscape.
   Never casts shadows, never participates in collisions or GTAO (`userData.ridge = true`,
   `userData.noAO = true`, `userData.noMerge = true`), and blends seamlessly between horizon
   fog below and the live Sky dome above across all times of day & weather presets. */
export function createVistaHorizon(spotId, opts = {}) {
  const {
    center = [0, 0],
    innerRadius = 1080,
    outerRadius = 1360,
    innerHeight = 420,
    outerHeight = 560,
    yOffset = -28,
    opacity = 1.0,
    botFeather = 0.28,
    topFeather = 0.66,
    backdropFile = null
  } = opts;

  const group = new THREE.Group();
  group.name = `vista-horizon-${spotId}`;
  group.userData.ridge = true;
  group.userData.noAO = true;
  group.userData.noMerge = true;

  const geo = getVistaCylinderGeo();
  const fallback = getFallbackVistaTex();
  const rec = backdropFile
    ? customTexRecord(backdropFile, { srgb: true, clampEdge: false })
    : backdropTexForSpot(spotId);

  const isArchVista = spotId === 'ditch' || spotId === 'harbor' || spotId === 'villa' || spotId === 'neighbor';
  // Beyond the farthest ridge ring (3312 m at the ice spot), including the coast's offset.
  // Scale height with radius to preserve the panorama's angle above the horizon.
  const scale = spotId === 'ditch' || spotId === 'harbor' ? 1 : Math.max(1, 3500 / innerRadius);
  const layers = [
    {
      r: outerRadius, h: outerHeight, y: yOffset,
      opacity: (isArchVista ? 1.0 : 0.98) * opacity, hazeMix: isArchVista ? 0.24 : 0.26,
      botF: botFeather, topF: topFeather, mistOnly: false, azimShift: 0.0,
      renderOrder: 0.2
    },
    {
      r: innerRadius, h: innerHeight, y: yOffset - 8,
      opacity: 0.22 * opacity, hazeMix: 0.88,
      botF: Math.min(0.24, botFeather), topF: 0.38, mistOnly: true, azimShift: 0.37,
      renderOrder: 0.4
    }
  ];

  const texMats = [];
  for (const L of layers) {
    const useTex = !L.mistOnly;
    const uniforms = {
      uMap: { value: useTex && rec && rec.loaded ? rec.tex : fallback },
      uHasTex: { value: useTex && rec && rec.loaded ? 1 : 0 },
      uMistOnly: { value: L.mistOnly ? 1 : 0 },
      uLandwardOnly: { value: spotId === 'coast' ? 1 : 0 },
      uRepeatX: { value: 3 },
      uAzimShift: { value: L.azimShift },
      uOpacity: { value: L.opacity },
      uHazeMix: { value: L.hazeMix },
      uBotFeather: { value: L.botF },
      uTopFeather: { value: L.topF },
      uContrast: { value: 1.08 },
      uTime: VISTA_LIGHT.uTime,
      uSunDir: VISTA_LIGHT.uSunDir,
      uSunCol: VISTA_LIGHT.uSunCol,
      uSkyTint: VISTA_LIGHT.uSkyTint,
      uHorizonCol: VISTA_LIGHT.uHorizonCol,
      uDayLum: VISTA_LIGHT.uDayLum,
      uWarmth: VISTA_LIGHT.uWarmth,
      uNight: VISTA_LIGHT.uNight,
      uGrey: VISTA_LIGHT.uGrey,
      uFogDensity: VISTA_LIGHT.uFogDensity,
      uFogFalloff: VISTA_LIGHT.uFogFalloff
    };
    const mat = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: VISTA_VERT,
      fragmentShader: VISTA_FRAG,
      side: THREE.BackSide,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      fog: false
    });
    if (useTex) texMats.push(mat);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(center[0], L.y * scale, center[1]);
    mesh.scale.set(L.r * scale, L.h * scale, L.r * scale);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    mesh.renderOrder = L.renderOrder;
    mesh.userData.ridge = true;
    mesh.userData.noAO = true;
    mesh.userData.noMerge = true;
    group.add(mesh);
  }

  if (rec && !rec.loaded && !rec.failed && texMats.length) {
    rec.clones.push((loadedTex) => {
      loadedTex.userData.shared = true;
      for (const m of texMats) {
        m.uniforms.uMap.value = loadedTex;
        m.uniforms.uHasTex.value = 1;
      }
    });
  }

  return group;
}

export const TIMES = {
  dawn: {
    elev: 3.5, azim: 118, turbidity: 6.5, rayleigh: 2.6, mie: 0.006, mieG: 0.86, exposure: 0.62,
    sun: 0xffb27a, sunI: 2.1, hemiSky: 0x9fb6cc, hemiGround: 0x3b3a30, hemiI: 0.55, envI: 0.75,
    fog: 0xb9c3c6, fogD: 0.0035, fogF: 0.10, cloud: 0.42, cloudLit: [1.35, 0.95, 0.75], cloudDark: [0.30, 0.30, 0.36],
    tint: [1.02, 0.99, 0.97], lift: [0.015, 0.012, 0.02], sat: 1.02, stars: 0.0, night: 0
  },
  morning: {
    elev: 16, azim: 128, turbidity: 2.6, rayleigh: 1.7, mie: 0.0028, mieG: 0.8, exposure: 0.5,
    sun: 0xfff0dc, sunI: 3.0, hemiSky: 0xb8d2ea, hemiGround: 0x48503a, hemiI: 0.6, envI: 0.9,
    fog: 0xd2dede, fogD: 0.0022, fogF: 0.072, cloud: 0.38, cloudLit: [1.42, 1.40, 1.34], cloudDark: [0.54, 0.60, 0.68],
    tint: [1.01, 1.0, 0.99], lift: [0.008, 0.012, 0.022], sat: 1.03, stars: 0.0, night: 0
  },
  noon: {
    elev: 58, azim: 170, turbidity: 2.2, rayleigh: 1.25, mie: 0.0022, mieG: 0.78, exposure: 0.42,
    sun: 0xfffaf0, sunI: 3.4, hemiSky: 0xbcd8f2, hemiGround: 0x505a40, hemiI: 0.62, envI: 1.0,
    fog: 0xc9d9e6, fogD: 0.0011, fogF: 0.05, cloud: 0.34, cloudLit: [1.7, 1.7, 1.68], cloudDark: [0.62, 0.66, 0.74],
    tint: [1.0, 1.0, 1.0], lift: [0, 0, 0], sat: 1.04, stars: 0.0, night: 0
  },
  golden: {
    elev: 7, azim: 248, turbidity: 7.5, rayleigh: 2.2, mie: 0.007, mieG: 0.88, exposure: 0.58,
    sun: 0xffc27a, sunI: 2.8, hemiSky: 0xa9b8c8, hemiGround: 0x4a3e2c, hemiI: 0.5, envI: 0.85,
    fog: 0xd6c0a0, fogD: 0.002, fogF: 0.07, cloud: 0.45, cloudLit: [1.6, 1.1, 0.7], cloudDark: [0.42, 0.36, 0.40],
    tint: [1.04, 1.0, 0.94], lift: [0.02, 0.01, 0.0], sat: 1.08, stars: 0.0, night: 0
  },
  dusk: {
    elev: -1.5, azim: 258, turbidity: 9, rayleigh: 3.2, mie: 0.01, mieG: 0.9, exposure: 0.85,
    sun: 0xff8a5a, sunI: 0.7, hemiSky: 0x6c7896, hemiGround: 0x2a2428, hemiI: 0.42, envI: 0.65,
    fog: 0x6e6a7a, fogD: 0.003, fogF: 0.08, cloud: 0.5, cloudLit: [1.1, 0.55, 0.45], cloudDark: [0.18, 0.16, 0.24],
    tint: [1.0, 0.97, 1.02], lift: [0.02, 0.012, 0.03], sat: 1.05, stars: 0.25, night: 0.3
  },
  night: {
    elev: -18, azim: 300, turbidity: 2, rayleigh: 0.4, mie: 0.002, mieG: 0.8, exposure: 1.35,
    sun: 0x9fb4e0, sunI: 0.55, hemiSky: 0x34476a, hemiGround: 0x101418, hemiI: 0.62, envI: 0.6,
    fog: 0x141c2a, fogD: 0.0035, fogF: 0.06, cloud: 0.3, cloudLit: [0.18, 0.2, 0.28], cloudDark: [0.03, 0.035, 0.05],
    tint: [0.96, 1.0, 1.08], lift: [0.008, 0.012, 0.03], sat: 0.9, stars: 1.0, night: 1
  }
};

export const WEATHER = {
  clear:  { cloud: 0.16,  fogMul: 1.0, fogFall: 1.0, sunMul: 1.0, rain: 0, wind: 0.6, wave: 1.0, grey: 0 },
  cloudy: { cloud: 0.32, fogMul: 1.5, fogFall: 1.0, sunMul: 0.55, rain: 0, wind: 0.9, wave: 1.2, grey: 0.35 },
  mist:   { cloud: 0.12, fogMul: 9.0, fogFall: 6.0, sunMul: 0.75, rain: 0, wind: 0.25, wave: 0.55, grey: 0.2 },
  rain:   { cloud: 0.5,  fogMul: 3.0, fogFall: 1.0, sunMul: 0.3, rain: 1, wind: 1.3, wave: 1.5, grey: 0.6 },
  snow:   { cloud: 0.55, fogMul: 4.0, fogFall: 1.3, sunMul: 0.35, rain: 0, snow: 1, wind: 1.0, wave: 1.0, grey: 0.55 },
  storm:  { cloud: 0.85, fogMul: 3.2, fogFall: 1.0, sunMul: 0.15, rain: 1.4, wind: 2.0, wave: 1.55, grey: 0.8, storm: 1 }
};

/* ---------- the sun's real path ----------
   Position from the standard solar geometry: latitude, the day of the year (declination) and
   the hour (hour angle). Azimuth is measured from north, clockwise, which is the convention the
   presets already use (east 90, south 180, west 270), so the sun rises in the east, crosses the
   south at noon and sets in the west, higher in summer and lower in winter. */
export const LAT = 30;          // a mid-latitude, southern-China-ish sky
const D2R = Math.PI / 180;
export function declination(day) { return 23.44 * Math.sin(2 * Math.PI * (284 + day) / 365); }
export function solar(hour, day, lat = LAT) {
  const phi = lat * D2R, dec = declination(day) * D2R, H = (hour - 12) * 15 * D2R;
  const sinEl = Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H);
  const elev = Math.asin(clamp(sinEl, -1, 1)) / D2R;
  let az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi)) / D2R + 180;
  return { elev, azim: (az + 360) % 360 };
}
/* sunrise and sunset in local solar hours (refraction and the disc's size included) */
export function sunTimes(day, lat = LAT) {
  const phi = lat * D2R, dec = declination(day) * D2R, h0 = -0.83 * D2R;
  const c = (Math.sin(h0) - Math.sin(phi) * Math.sin(dec)) / (Math.cos(phi) * Math.cos(dec));
  const H0 = Math.acos(clamp(c, -1, 1)) / D2R / 15;
  return { rise: 12 - H0, set: 12 + H0 };
}
/* the hour a preset name stands for on a given day, so the old named times still work */
export function hourFor(name, day) {
  const { rise, set } = sunTimes(day);
  return { dawn: rise + 0.2, morning: rise + 2.6, noon: 12.3, golden: set - 0.85, dusk: set + 0.25, night: 22.5 }[name] ?? 9;
}
/* the look of the sky is keyed by how high the sun is, separately before and after noon:
   the morning goes night → dawn → morning → noon, the evening noon → golden → dusk → night */
const RAMP_AM = [[-14, 'night'], [-2.5, 'dawn'], [5, 'dawn'], [16, 'morning'], [42, 'noon']];
const RAMP_PM = [[-14, 'night'], [-3, 'dusk'], [1.5, 'golden'], [9, 'golden'], [24, 'morning'], [42, 'noon']];
export function rampAt(elev, am) {
  const R = am ? RAMP_AM : RAMP_PM;
  if (elev <= R[0][0]) return [R[0][1], R[0][1], 0];
  for (let i = 1; i < R.length; i++) {
    if (elev <= R[i][0]) { const t = (elev - R[i - 1][0]) / (R[i][0] - R[i - 1][0]); return [R[i - 1][1], R[i][1], t * t * (3 - 2 * t)]; }
  }
  const L = R[R.length - 1][1]; return [L, L, 0];
}
export function nameAt(hour, day) {
  const { elev } = solar(hour, day);
  const am = hour < 12.3;
  const [a, b, t] = rampAt(elev, am);
  return t < 0.5 ? a : b;
}
export const SEASONS = ['winter', 'spring', 'summer', 'autumn'];
export function seasonOf(day) { return day < 60 || day >= 335 ? 'winter' : day < 152 ? 'spring' : day < 244 ? 'summer' : 'autumn'; }

const CLOUD_VERT = /* glsl */`
varying vec3 vDir;
void main(){
  vDir = normalize((modelMatrix * vec4(position, 1.0)).xyz - cameraPosition);
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;
const CLOUD_FRAG = /* glsl */`
uniform sampler2D uNoise; uniform float uTime, uCover, uNight;
uniform vec2 uWindOff;
uniform vec3 uSunDir, uLit, uDark;
varying vec3 vDir;
// procedural value noise, so cloud shapes never show a texture's repeat (4 octaves + clear-sky early-out)
float h2(vec2 p){ p = fract(p * vec2(233.34, 851.73)); p += dot(p, p + 23.45); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ float a = 0.533333, s = 0.0; mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 4; i++) { s += a * vn(p); p = m * p; a *= 0.5; } return s; }
// a cloud deck: domain-warped fbm gives cumulus heaps with torn edges and clear blue between
float deck(vec2 p, float thr){
  vec2 q = vec2(fbm(p + vec2(0.0, 0.0)), fbm(p + vec2(5.2, 1.3)));
  float n = fbm(p + 1.7 * q);
  return smoothstep(thr, thr + 0.085, n) * (0.75 + 0.25 * smoothstep(thr, thr + 0.3, n));
}
void main(){
  vec3 d = normalize(vDir);
  if (d.y < 0.0) discard;
  // the deck sits on a plane 1.5 km up: project the view ray onto it, so clouds shrink and
  // crowd toward the horizon as real ones do
  float yy = max(d.y, 0.035);
  vec2 p = d.xz / yy * 0.55;
  vec2 wind = vec2(uTime * 0.0032, uTime * 0.0012) + uWindOff;
  float cover = clamp(uCover, 0.0, 1.0);
  float thr = mix(0.60, 0.24, cover);
  float c = deck(p * 0.55 + wind, thr);
  // a second, higher thin layer of cirrus streaks
  float ci = smoothstep(0.55, 0.85, fbm(vec2(p.x * 0.35, p.y * 1.3) + wind * 2.0)) * (0.25 + 0.35 * (1.0 - cover));
  if (c < 0.002 && ci < 0.002) discard;
  // self-shadowing: sample the deck toward the sun only where cumulus density is non-zero
  vec2 toSun = normalize(uSunDir.xz + 1e-4) * 0.06;
  float cs = c > 0.003 ? deck(p * 0.55 + wind + toSun, thr) : 0.0;
  float shade = clamp(0.42 + (c - cs) * 2.6 + (1.0 - c) * 0.45, 0.0, 1.0);
  vec3 col = mix(uDark, uLit, shade);
  // forward scattering round the sun: thin cloud edges glow
  float mu = max(dot(d, normalize(uSunDir)), 0.0);
  float edge = c * (1.0 - c) * 4.0;
  col += uLit * (pow(mu, 8.0) * 0.9 + pow(mu, 40.0) * 1.6) * (0.35 + edge);
  // the deck fades into haze at the horizon and thins straight overhead
  float horizon = smoothstep(0.02, 0.16, d.y);
  float a = max(c * mix(0.75, 0.98, cover), ci * 0.55) * horizon;
  col = mix(col, uLit * 1.05, ci * (1.0 - c) * 0.6);
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const CALM_FLORA_SPOTS = new Set(['villa', 'stream', 'reservoir']);

const RAIN_VEIL_VERT = /* glsl */`
attribute vec4 aSeed;
uniform vec3 uCam, uSunDir, uBox;
uniform vec2 uWindXZ;
uniform float uTime, uAmt, uAlpha, uGust;
varying float vAlong, vSide, vFade, vGlint;
void main() {
  if (uAlpha <= 0.001 || aSeed.w > uAmt) {
    vAlong = 0.0; vSide = 0.0; vFade = 0.0; vGlint = 0.0;
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec3 localP = (instanceMatrix * vec4(position, 1.0)).xyz;
  float fallSpd = 8.5 + aSeed.z * 3.4;
  float shearVar = 0.82 + 0.38 * fract(aSeed.x * 19.3 + aSeed.y * 7.1);
  // Newtonian quadratic drag: F ∝ ½ρv² so streak lean follows |v|·v, then gust envelope
  float spd = length(uWindXZ);
  vec2 windQ = uWindXZ * (0.62 + 0.48 * spd) * (0.52 + 0.48 * uGust);
  vec3 v = vec3(windQ.x * 2.55 * shearVar, -fallSpd, windQ.y * 2.55 * shearVar);
  vec3 travel = v * uTime;
  vec3 p = mod(aSeed.xyz * uBox + travel - uCam + uBox * 0.5, uBox) - uBox * 0.5 + uCam;
  vec3 toCamVec = uCam - p;
  float d = length(toCamVec) + 1e-4;
  vec3 toCam = toCamVec / d;
  vec3 axis = normalize(v);
  vec3 side = cross(axis, toCam);
  float sideLen = length(side);
  side = sideLen > 1e-4 ? (side / sideLen) : vec3(1.0, 0.0, 0.0);
  float len = length(v) * (0.036 + 0.024 * fract(aSeed.x * 37.1));
  float wid = max(0.0026 + 0.0022 * fract(aSeed.y * 23.7), d * 0.0016);
  vec3 wp = p + side * localP.x * wid - axis * (localP.y + 0.5) * len;
  vAlong = localP.y + 0.5;
  vSide = localP.x * 2.0;
  float skyRim = 0.55 + 0.45 * clamp(toCam.y * 0.6 + 0.5, 0.0, 1.0);
  float sunFwd = pow(max(dot(-toCam, normalize(vec3(uSunDir.x, max(uSunDir.y, 0.08), uSunDir.z))), 0.0), 4.0);
  vGlint = clamp(skyRim * 0.58 + sunFwd * 0.65 + 0.22 * fract(aSeed.z * 43.9), 0.0, 1.25);
  vFade = smoothstep(0.65, 2.2, d) * (1.0 - smoothstep(13.0, 26.0, d)) * min(1.0, 0.0052 / wid + 0.22);
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`;

const RAIN_VEIL_FRAG = /* glsl */`
uniform vec3 uSkyCol, uSilverCol;
uniform float uAlpha;
varying float vAlong, vSide, vFade, vGlint;
void main() {
  if (vFade <= 0.001) discard;
  float core = exp(-vSide * vSide * 5.8);
  float bead = smoothstep(0.22, 0.02, vAlong) * core;
  float streak = smoothstep(0.0, 0.09, vAlong) * pow(max(0.0, 1.0 - vAlong), 1.05) * (0.35 + 0.65 * core);
  float a = (streak + bead * 0.35) * vFade * uAlpha;
  if (a < 0.0025) discard;
  vec3 col = mix(uSkyCol, uSilverCol, clamp(core * (0.42 + 0.58 * vGlint) + bead * 0.35, 0.0, 1.0));
  gl_FragColor = vec4(col, min(a, 0.56));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const FLORA_VERT = /* glsl */`
attribute vec4 aSeed;
uniform vec3 uCam, uSunDir, uBox;
uniform vec2 uDrift, uWindXZ;
uniform float uTime, uWaterLevel, uDensity, uAlpha, uLeafRatio, uNight, uGust;
varying vec2 vUv;
varying float vKind, vFade, vShade, vBacklit, vTintVar;
void main() {
  float pick = fract(aSeed.w * 13.73 + aSeed.x * 3.17);
  if (uAlpha <= 0.001 || pick > uDensity) {
    vUv = vec2(0.0); vKind = 0.0; vFade = 0.0; vShade = 0.0; vBacklit = 0.0; vTintVar = 0.0;
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vKind = step(1.0 - uLeafRatio, fract(aSeed.w * 47.31 + aSeed.y * 5.9));
  vTintVar = fract(aSeed.z * 29.4 + aSeed.w * 11.3);
  vUv = uv * 2.0 - 1.0;

  float ph = aSeed.w * 62.83 + aSeed.x * 19.1;
  float fallSpd = mix(0.40, 0.62, vKind) * (0.82 + 0.36 * fract(aSeed.y * 17.9));
  vec3 center = uCam + vec3(0.0, 2.35, 0.0);
  vec3 travel = vec3(uDrift.x * (0.85 + 0.32 * aSeed.z), -uTime * fallSpd, uDrift.y * (0.85 + 0.32 * aSeed.z));
  vec3 baseP = mod(aSeed.xyz * uBox + travel - center + uBox * 0.5, uBox) - uBox * 0.5 + center;

  // Aerodynamic phugoid figure-8 leaf/petal glide, quadratic wind drag & gust thermals
  float sw1 = sin(uTime * (1.25 + 0.45 * aSeed.x) + ph);
  float sw2 = cos(uTime * (0.88 + 0.35 * aSeed.y) + ph * 1.37);
  float spd = length(uWindXZ);
  vec2 windQ = uWindXZ * (0.62 + 0.48 * spd) * (0.50 + 0.50 * uGust);
  baseP.x += sw1 * 0.36 + windQ.x * (0.22 + 0.16 * sw2);
  baseP.z += sw2 * 0.34 + windQ.y * (0.22 + 0.16 * sw1);
  baseP.y += sin(uTime * 1.85 + ph * 0.7) * 0.09;

  vec3 localP = (instanceMatrix * vec4(position, 1.0)).xyz;
  float sizeVar = 0.82 + 0.38 * fract(aSeed.x * 41.7);
  vec3 cardScale = mix(vec3(0.032, 0.039, 0.032), vec3(0.022, 0.088, 0.022), vKind) * sizeVar;
  vec3 sc = localP * cardScale;

  // 3D tumble & bank into the wind
  float yaw = ph + uTime * (0.72 + 0.48 * aSeed.z) + sw2 * 0.55;
  float roll = sw1 * 0.95 + length(uWindXZ) * (0.22 + 0.20 * uGust);
  float pitch = 0.45 * sin(uTime * 1.62 + ph * 1.1) + 0.35;
  float cy = cos(yaw), sy = sin(yaw);
  float cr = cos(roll), sr = sin(roll);
  float cp = cos(pitch), sp = sin(pitch);

  vec3 r1 = vec3(sc.x * cr - sc.y * sr, sc.x * sr + sc.y * cr, sc.z);
  vec3 r2 = vec3(r1.x, r1.y * cp - r1.z * sp, r1.y * sp + r1.z * cp);
  vec3 rotP = vec3(r2.x * cy + r2.z * sy, r2.y, -r2.x * sy + r2.z * cy);

  vec3 n0 = vec3(0.0, 0.0, 1.0);
  vec3 nr1 = vec3(-n0.y * sr, n0.y * cr, n0.z);
  vec3 nr2 = vec3(nr1.x, nr1.y * cp - nr1.z * sp, nr1.y * sp + nr1.z * cp);
  vec3 worldN = normalize(vec3(nr2.x * cy + nr2.z * sy, nr2.y, -nr2.x * sy + nr2.z * cy));

  vec3 wp = baseP + rotP;
  float d = length(uCam - wp);
  float aboveWater = smoothstep(uWaterLevel + 0.04, uWaterLevel + 0.44, wp.y);
  vFade = uAlpha * aboveWater * smoothstep(0.65, 1.85, d) * (1.0 - smoothstep(15.5, 25.5, d));

  vec3 L = normalize(vec3(uSunDir.x, max(uSunDir.y, 0.10), uSunDir.z));
  vShade = 0.52 + 0.48 * abs(dot(worldN, L));
  vBacklit = pow(max(0.0, 1.0 - abs(dot(worldN, L))), 2.0) * (1.0 - uNight * 0.85);
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`;

const FLORA_FRAG = /* glsl */`
uniform vec3 uSunCol, uSkyCol;
uniform float uAutumn, uNight;
varying vec2 vUv;
varying float vKind, vFade, vShade, vBacklit, vTintVar;
void main() {
  if (vFade <= 0.003) discard;
  float mask = 0.0;
  vec3 baseCol;
  if (vKind < 0.5) {
    // Heart-notched peach / cherry blossom petal silhouette
    float u = vUv.x;
    float v = vUv.y;
    float widthCurve = clamp((1.0 - v * v * 0.72) * (0.72 + 0.28 * smoothstep(-0.9, 0.35, v)), 0.0, 1.0);
    float tipNotch = smoothstep(0.52, 1.0, v) * exp(-abs(u) * 6.5) * 0.34;
    float d = abs(u) - max(0.0, widthCurve * 0.78 - tipNotch);
    float ends = 1.0 - smoothstep(0.82, 1.02, abs(v));
    mask = (1.0 - smoothstep(-0.08, 0.09, d)) * ends;
    vec3 springInner = mix(vec3(0.96, 0.64, 0.74), vec3(0.99, 0.78, 0.84), vTintVar);
    vec3 springOuter = mix(vec3(1.0, 0.92, 0.94), vec3(1.0, 0.96, 0.95), vTintVar);
    vec3 springCol = mix(springInner, springOuter, smoothstep(-0.35, 0.75, v) * 0.75 + abs(u) * 0.25);
    vec3 autumnCol = mix(vec3(0.94, 0.56, 0.24), vec3(0.98, 0.78, 0.34), vTintVar * 0.7 + 0.3 * smoothstep(-0.4, 0.7, v));
    baseCol = mix(springCol, autumnCol, uAutumn * 0.85);
  } else {
    // Slender lanceolate bamboo / willow leaf blade with subtle midrib
    float u = vUv.x;
    float v = vUv.y;
    float arch = max(0.0, 1.0 - v * v) * (0.86 - 0.16 * v);
    mask = 1.0 - smoothstep(arch * 0.68, arch * 0.96 + 0.02, abs(u));
    float midrib = exp(-abs(u) * 14.0) * (1.0 - abs(v) * 0.6);
    vec3 greenCol = mix(vec3(0.34, 0.51, 0.27), vec3(0.49, 0.63, 0.34), vTintVar * 0.65 + midrib * 0.35);
    vec3 goldLeaf = mix(vec3(0.68, 0.56, 0.24), vec3(0.84, 0.70, 0.30), vTintVar);
    baseCol = mix(greenCol, goldLeaf, uAutumn * 0.72);
  }
  float a = mask * vFade;
  if (a < 0.01) discard;
  vec3 ambient = uSkyCol * (0.52 + 0.28 * (1.0 - uNight));
  vec3 direct = uSunCol * vShade * (0.58 + 0.42 * vBacklit) * (1.0 - uNight * 0.78);
  vec3 lit = baseCol * (ambient + direct) + baseCol * uSunCol * vBacklit * 0.24;
  lit *= mix(1.0, 0.26, uNight);
  gl_FragColor = vec4(lit, min(a, 0.92));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function fillIdentityInstances(instMesh, count) {
  const idM = new THREE.Matrix4();
  for (let i = 0; i < count; i++) instMesh.setMatrixAt(i, idM);
  instMesh.instanceMatrix.needsUpdate = true;
}

function createSkyRainVeil(count = 1600) {
  const base = new THREE.PlaneGeometry(1, 1, 1, 1);
  const geo = base.clone();
  const seed = new Float32Array(count * 4);
  for (let i = 0; i < count * 4; i++) seed[i] = Math.random();
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
  const uniforms = {
    uCam: { value: new THREE.Vector3() },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uBox: { value: new THREE.Vector3(34, 20, 34) },
    uWindXZ: { value: new THREE.Vector2(0.5, 0.2) },
    uGust: { value: 1 },
    uTime: { value: 0 },
    uAmt: { value: 0 },
    uAlpha: { value: 0 },
    uSkyCol: { value: new THREE.Color(0.72, 0.78, 0.85) },
    uSilverCol: { value: new THREE.Color(1.18, 1.24, 1.32) }
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: RAIN_VEIL_VERT,
    fragmentShader: RAIN_VEIL_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  fillIdentityInstances(mesh, count);
  mesh.name = 'sky-wind-rain-veil';
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.renderOrder = 8.8;
  mesh.layers.set(1);
  mesh.userData.noAO = true;
  mesh.userData.noReflect = true;
  mesh.userData.keep = true;
  mesh.visible = true;
  return { mesh, uniforms };
}

function createDriftingFlora(count = 96) {
  const geo = new THREE.PlaneGeometry(1, 1, 2, 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i), py = pos.getY(i);
    pos.setZ(i, (px * px * 0.24 - py * py * 0.08));
  }
  pos.needsUpdate = true;
  const seed = new Float32Array(count * 4);
  for (let i = 0; i < count * 4; i++) seed[i] = Math.random();
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
  const uniforms = {
    uCam: { value: new THREE.Vector3() },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uBox: { value: new THREE.Vector3(28, 10.5, 28) },
    uDrift: { value: new THREE.Vector2(0, 0) },
    uWindXZ: { value: new THREE.Vector2(0.4, 0.18) },
    uGust: { value: 1 },
    uTime: { value: 0 },
    uWaterLevel: { value: 0 },
    uDensity: { value: 0.75 },
    uAlpha: { value: 0 },
    uLeafRatio: { value: 0.35 },
    uAutumn: { value: 0 },
    uNight: { value: 0 },
    uSunCol: { value: new THREE.Color(1, 0.96, 0.9) },
    uSkyCol: { value: new THREE.Color(0.75, 0.84, 0.94) }
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: FLORA_VERT,
    fragmentShader: FLORA_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  fillIdentityInstances(mesh, count);
  mesh.name = 'sky-drifting-flora';
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.renderOrder = 7.4;
  mesh.layers.set(1);
  mesh.userData.noAO = true;
  mesh.userData.noReflect = true;
  mesh.userData.keep = true;
  mesh.visible = true;
  return { mesh, uniforms };
}

export function createSky(scene, renderer) {
  const sky = new Sky();
  sky.scale.setScalar(4000);
  sky.frustumCulled = false;
  scene.add(sky);
  const su = sky.material.uniforms;

  const noise = tex('cloudnoise_slimshi.jpg', { srgb: false });
  const cloudMat = new THREE.ShaderMaterial({
    uniforms: {
      uNoise: { value: noise }, uTime: { value: 0 }, uCover: { value: 0.4 }, uNight: { value: 0 },
      uWindOff: { value: new THREE.Vector2(0, 0) },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uLit: { value: new THREE.Color(1, 1, 1) }, uDark: { value: new THREE.Color(0.5, 0.5, 0.5) }
    },
    vertexShader: CLOUD_VERT, fragmentShader: CLOUD_FRAG,
    transparent: true, depthWrite: false, side: THREE.BackSide
  });
  const clouds = new THREE.Mesh(new THREE.SphereGeometry(1800, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), cloudMat);
  clouds.frustumCulled = false;
  clouds.renderOrder = -1;
  scene.add(clouds);

  // Stars: a fixed random field on the upper hemisphere.
  const N = 1600;
  const sp = new Float32Array(N * 3), ss = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const u = Math.random(), v = Math.random() * 0.95 + 0.05;
    const th = u * Math.PI * 2, ph = Math.acos(v);
    sp[i * 3] = Math.sin(ph) * Math.cos(th) * 1500;
    sp[i * 3 + 1] = Math.cos(ph) * 1500;
    sp[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * 1500;
    ss[i] = Math.pow(Math.random(), 6) * 3.5 + 0.6;
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  sg.setAttribute('aSize', new THREE.BufferAttribute(ss, 1));
  const starMat = new THREE.ShaderMaterial({
    uniforms: { uAlpha: { value: 0 }, uTime: { value: 0 } },
    vertexShader: `attribute float aSize; varying float vTw; uniform float uTime;
      void main(){ vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww;
      vTw = 0.7 + 0.3 * sin(uTime * 2.0 + position.x * 13.0); gl_PointSize = aSize; }`,
    fragmentShader: `uniform float uAlpha; varying float vTw;
      void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, d) * uAlpha * vTw;
      gl_FragColor = vec4(vec3(1.6, 1.7, 2.0) * a, a); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
  });
  const stars = new THREE.Points(sg, starMat);
  stars.frustumCulled = false;
  scene.add(stars);

  const moon = new THREE.Mesh(
    new THREE.CircleGeometry(26, 32),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.4, 2.2), transparent: true, opacity: 0, fog: false, depthWrite: false })
  );
  const moonGlow = new THREE.Mesh(
    new THREE.CircleGeometry(110, 32),
    new THREE.ShaderMaterial({
      uniforms: { uA: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform float uA; varying vec2 vUv; void main(){ float d = length(vUv - 0.5) * 2.0; float a = pow(max(0.0, 1.0 - d), 3.0) * uA; gl_FragColor = vec4(vec3(0.5, 0.6, 0.85) * a, a); }',
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
    })
  );
  scene.add(moon, moonGlow);

  const rainVeil = createSkyRainVeil(1600);
  const flora = createDriftingFlora(96);
  scene.add(rainVeil.mesh, flora.mesh);

  let activeSpotId = 'reservoir';
  let activeSeason = 'spring';
  const offSpotLoaded = bus.on('spot-loaded', (ev) => {
    if (ev && ev.spot && ev.spot.id) activeSpotId = ev.spot.id;
  });
  const offSeason = bus.on('season', (s) => {
    if (typeof s === 'string' && s) activeSeason = s;
  });

  const sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1536, 1536);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  const sc = sun.shadow.camera;
  sc.left = -28; sc.right = 28; sc.top = 28; sc.bottom = -28; sc.near = 1; sc.far = 260;
  // layer 2 holds small things kept out of the water mirror; they still cast shadows
  sc.layers.enable(2);
  scene.add(sun, sun.target);
  const applyShadowMapQuality = (q) => {
    const want = (q && Number.isFinite(q.shadows) && q.shadows > 0) ? q.shadows : 1536;
    if (sun.shadow.mapSize.x !== want || sun.shadow.mapSize.y !== want) {
      sun.shadow.mapSize.set(want, want);
      if (sun.shadow.map) {
        sun.shadow.map.dispose();
        sun.shadow.map = null;
      }
      renderer.shadowMap.needsUpdate = true;
    }
  };
  const offQuality = bus.on('quality', applyShadowMapQuality);
  const hemi = new THREE.HemisphereLight(0xbcd8f2, 0x505a40, 0.6);
  scene.add(hemi);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const envSky = new Sky();
  envSky.scale.setScalar(1000);
  envScene.add(envSky);
  let envRT = null;

  const state = {
    sky, clouds, stars, sun, hemi, moon,
    rainVeil: rainVeil.mesh, flora: flora.mesh,
    wind: { x: 0.42, z: 0.18, speed: 0.46, gust: 1, dirRad: 0.4, gustNow: 1 },
    current: { ...TIMES.morning }, target: { ...TIMES.morning },
    weather: copyWeatherPreset({
      cloud: 0.16, fogMul: 1, fogFall: 1, sunMul: 1, rain: 0, wind: 0.6, wave: 1, grey: 0,
      snow: 0, storm: 0, windX: 0.42, windZ: 0.18, gustNow: 1
    }, 'clear'), weatherName: 'clear', timeName: 'morning',
    focus: new THREE.Vector3(0, 0, -10),
    sunDir: new THREE.Vector3(0, 1, 0),
    envDirty: true, envTimer: 0, blend: 1, holdEnv: false,
    fog: null
  };

  const keysNum = ['elev', 'azim', 'turbidity', 'rayleigh', 'mie', 'mieG', 'exposure', 'sunI', 'hemiI', 'envI', 'fogD', 'fogF', 'cloud', 'sat', 'stars', 'night'];
  const keysCol = ['sun', 'hemiSky', 'hemiGround', 'fog'];
  const keysArr = ['cloudLit', 'cloudDark', 'tint', 'lift'];
  const colA = new THREE.Color(), colB = new THREE.Color();

  function blendInto(dst, a, b, t) {
    for (const k of keysNum) dst[k] = lerp(a[k], b[k], t);
    for (const k of keysCol) { colA.set(a[k]); colB.set(b[k]); dst[k] = colA.lerp(colB, t).getHex(); }
    for (const k of keysArr) dst[k] = a[k].map((v, i) => lerp(v, b[k][i], t));
  }

  let from = { ...TIMES.morning };
  state.blendDur = 2.2;
  /* clock mode: the sky follows a running clock rather than a named preset. setClock(hour, day)
     turns it on; setTime(name) still works and simply turns it off. */
  state.clock = null;
  const rampA = {}, rampB = {};
  state.setClock = (hour, day, weatherName = state.weatherName) => {
    const first = !state.clock;
    // a jump in time (not the clock ticking) needs the sky probe redone at once
    if (first || Math.abs(state.clock.hour - hour) > 0.2 || state.clock.day !== day) state.envDirty = true;
    state.clock = { hour, day };
    if (weatherName !== state.weatherName || first) { state.weatherName = weatherName; copyWeatherPreset(state.weather, weatherName); state.envDirty = true; }
    state.blend = 1;
  };
  state.clockOff = () => { state.clock = null; };
  function clockSky() {
    const { hour, day } = state.clock;
    const sp = solar(hour, day);
    const [a, b, t] = rampAt(sp.elev, hour < 12.3);
    blendInto(state.current, TIMES[a], TIMES[b], t);
    state.current.elev = sp.elev; state.current.azim = sp.azim;
    state.timeName = t < 0.5 ? a : b;
  }
  state.setTime = (name, weatherName = state.weatherName, instant = false, dur = 2.2) => {
    state.clock = null;
    state.blendDur = dur;
    state.timeName = name;
    state.weatherName = weatherName;
    copyWeatherPreset(state.weather, weatherName);
    from = { ...state.current };
    state.target = { ...TIMES[name] };
    state.blend = instant ? 1 : 0;
    if (instant) blendInto(state.current, state.target, state.target, 1);
    state.envDirty = true;
  };

  const _moonDir = new THREE.Vector3();
  const _greyCol = new THREE.Color();
  function applySky(c, w) {
    const phi = THREE.MathUtils.degToRad(90 - c.elev);
    const theta = THREE.MathUtils.degToRad(c.azim);
    state.sunDir.setFromSphericalCoords(1, phi, theta);
    for (const u of [su, envSky.material.uniforms]) {
      u.turbidity.value = w.storm ? Math.min(c.turbidity, 3) : c.turbidity + w.grey * 6;
      u.rayleigh.value = c.rayleigh * (1 - w.grey * 0.5);
      u.mieCoefficient.value = c.mie;
      u.mieDirectionalG.value = c.mieG;
      u.sunPosition.value.copy(state.sunDir);
    }
    // a storm darkens everything and takes the colour out of a low sun
    renderer.toneMappingExposure = c.exposure * (w.storm ? 0.72 : 1);
    // The light comes from the sun while it is up, then from the moon.
    const up = clamp((c.elev + 2) / 6);
    _moonDir.set(-state.sunDir.x, Math.abs(state.sunDir.y) + 0.35, -state.sunDir.z).normalize();
    const lightDir = up > 0.02 ? state.sunDir : _moonDir;
    sun.position.copy(state.focus).addScaledVector(lightDir, 120);
    sun.target.position.copy(state.focus);
    sun.color.set(c.sun);
    sun.intensity = c.sunI * w.sunMul * (up > 0.02 ? 1 : 0.6);
    hemi.color.set(c.hemiSky);
    hemi.groundColor.set(c.hemiGround);
    hemi.intensity = c.hemiI * (1 + w.grey * 0.25);
    const cu = cloudMat.uniforms;
    cu.uCover.value = clamp(c.cloud + w.cloud, 0, 0.92);
    cu.uSunDir.value.copy(state.sunDir);
    const grey = w.grey;
    _greyCol.setRGB(0.55, 0.57, 0.6).multiplyScalar(c.night ? 0.2 : 1);
    cu.uLit.value.setRGB(...c.cloudLit).lerp(_greyCol, grey * 0.7);
    cu.uDark.value.setRGB(...c.cloudDark).multiplyScalar(1 - grey * 0.35);
    starMat.uniforms.uAlpha.value = c.stars * (1 - grey);
    moon.position.copy(_moonDir).multiplyScalar(1400);
    moon.lookAt(0, 0, 0);
    moonGlow.position.copy(_moonDir).multiplyScalar(1390);
    moonGlow.lookAt(0, 0, 0);
    moon.material.opacity = c.night * (1 - grey * 0.8);
    moonGlow.material.uniforms.uA.value = c.night * 0.5 * (1 - grey * 0.6);
    if (state.fog) {
      state.fog.color.set(c.fog);
      if (grey > 0) {
        _greyCol.setHex(0x8c949a).multiplyScalar(c.night ? 0.25 : 1);
        state.fog.color.lerp(_greyCol, grey * 0.5);
      }
      if (w.storm) {
        _greyCol.setHex(0x3c434a).multiplyScalar(c.night ? 0.3 : 1);
        state.fog.color.lerp(_greyCol, 0.65);
      }
      state.fog.near = c.fogD * w.fogMul;
      state.fog.far = c.fogF * (w.fogFall || 1);
    }
    // Synchronize shared VISTA_LIGHT uniforms so all spot vista horizon rings relight seamlessly
    VISTA_LIGHT.uSunDir.value.copy(state.sunDir);
    VISTA_LIGHT.uSunCol.value.copy(sun.color).multiplyScalar(Math.min(1.5, sun.intensity * 0.42));
    VISTA_LIGHT.uSkyTint.value.copy(hemi.color);
    if (state.fog) {
      VISTA_LIGHT.uHorizonCol.value.copy(state.fog.color);
      VISTA_LIGHT.uFogDensity.value = state.fog.near;
      VISTA_LIGHT.uFogFalloff.value = state.fog.far;
    } else {
      VISTA_LIGHT.uHorizonCol.value.set(c.fog);
      VISTA_LIGHT.uFogDensity.value = c.fogD * w.fogMul;
      VISTA_LIGHT.uFogFalloff.value = c.fogF * (w.fogFall || 1);
    }
    const lowSun = smoothstepJS(-4, 4, c.elev) * (1 - smoothstepJS(9, 24, c.elev));
    VISTA_LIGHT.uWarmth.value = clamp(lowSun * (1 - grey * 0.75), 0, 1);
    VISTA_LIGHT.uDayLum.value = clamp(0.08 + 0.92 * smoothstepJS(-6, 16, c.elev), 0.07, 1.05) * (w.storm ? 0.62 : 1 - grey * 0.22);
    VISTA_LIGHT.uNight.value = c.night;
    VISTA_LIGHT.uGrey.value = grey;
  }

  /* Weather over the time of day. Under rain or a grey sky the light is flat and colourless:
     the time-of-day colour (a dusk's mauve, a dawn's pink) is drained from the grade, the fog,
     the sky light and the clouds, so a wet evening reads grey-blue, not purple. And near
     sunset, when the low sun is behind a hill or a cliff, the open sky still lights everything
     in shade: the sky light is raised so dusk is dark but readable. */
  const nc = new THREE.Color(), nc2 = new THREE.Color();
  function neutral(hex, k, cool = 0.03) {
    nc.set(hex);
    const l = nc.r * 0.3 + nc.g * 0.59 + nc.b * 0.11;
    nc2.setRGB(l * (1 - cool), l, l * (1 + cool));
    return nc.lerp(nc2, k).getHex();
  }
  function tintToward(hex, targetHex, k) {
    colA.set(hex);
    colB.set(targetHex);
    return colA.lerp(colB, k).getHex();
  }
  function weatherLook(c, w) {
    const g = clamp(w.grey * 1.25, 0, 1);
    if (g > 0) {
      c.tint = c.tint.map((v) => lerp(v, 1, g * 0.9));
      c.lift = c.lift.map((v, i) => lerp(v, [0.012, 0.013, 0.015][i], g));
      c.sat = c.sat * (1 - 0.16 * g);
      c.fog = neutral(c.fog, g * 0.85);
      c.hemiSky = neutral(c.hemiSky, g * 0.7, 0.05);
      c.hemiGround = neutral(c.hemiGround, g * 0.6);
      const nl = (a) => { const l = a[0] * 0.3 + a[1] * 0.59 + a[2] * 0.11; return a.map((v, i) => lerp(v, l * [0.97, 1, 1.04][i], g * 0.85)); };
      c.cloudLit = nl(c.cloudLit); c.cloudDark = nl(c.cloudDark);
    }
    const morningMist = smoothstepJS(-1, 7, c.elev) * (1 - smoothstepJS(16, 28, c.elev)) * (1 - g * 0.7) * (w.storm ? 0.25 : 1);
    if (morningMist > 0.001) {
      c.fogD = c.fogD * (1 + morningMist * 0.55);
      c.fogF = c.fogF * (1 + morningMist * 0.20);
      c.exposure = c.exposure * (1 - morningMist * 0.05);
      c.fog = tintToward(c.fog, 0xdfe7e3, morningMist * 0.36);
      c.hemiSky = tintToward(c.hemiSky, 0xd5e1e4, morningMist * 0.22);
      c.cloudLit = c.cloudLit.map((v, i) => lerp(v, [1.26, 1.28, 1.23][i], morningMist * 0.34));
    }
    // twilight fill: strongest with the sun just below the horizon, none in full day or night
    const tw = smoothstepJS(10, 1, c.elev) * smoothstepJS(-10, -2, c.elev) + 0.35 * smoothstepJS(1, -2, c.elev) * smoothstepJS(-10, -4, c.elev);
    c.hemiI = c.hemiI * (1 + tw * 1.3);
    c.envI = c.envI * (1 + tw * 0.8);
    c.exposure = c.exposure * (1 + tw * 0.22);
  }
  function smoothstepJS(a, b, x) { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }

  state.envIntensity = 1;
  let clockEnvT = 0, lastEnvElev = -999, lastEnvAzim = -999;
  let warmParticleFrames = 0, rainVeilAmt = 0, floraAlpha = 0, autumnSmooth = 0;
  const windVecXZ = new THREE.Vector2(0.42, 0.18);
  const _veilBaseCol = new THREE.Color();
  state.update = (dt, time) => {
    const safeDt = clamp(Number.isFinite(dt) ? dt : 0.016, 0, 0.25);
    if (state.clock) {
      clockSky();
      // refresh the sky probe only when calm and the sun has actually moved > 1°, never mid-fight/reveal
      clockEnvT += dt;
      if (!state.holdEnv && clockEnvT > 6.0 && (Math.abs(state.current.elev - lastEnvElev) > 1.0 || Math.abs(state.current.azim - lastEnvAzim) > 2.0)) {
        clockEnvT = 0;
        state.envDirty = true;
      }
    } else if (state.blend < 1) {
      state.blend = Math.min(1, state.blend + dt / state.blendDur);
      const t = state.blend * state.blend * (3 - 2 * state.blend);
      blendInto(state.current, from, state.target, t);
      state.envTimer += dt;
      if (!state.holdEnv && (state.envTimer > 0.8 || state.blend >= 1)) { state.envDirty = true; state.envTimer = 0; }
    } else {
      // rebuilt every frame so the weather adjustment below never compounds
      blendInto(state.current, state.target, state.target, 1);
    }
    weatherLook(state.current, state.weather);
    applySky(state.current, state.weather);

    // Sync live wind vector from conditions_slimshi.js + attach weather preset helpers on __fida
    const fida = typeof window !== 'undefined' && window.__fida ? window.__fida : null;
    if (fida && !fida.setWeatherPreset) {
      fida.WEATHER_PRESETS = WEATHER_PRESETS;
      fida.setWeatherPreset = setWeatherPreset;
      fida.getWeatherPreset = getWeatherPreset;
    }
    const g = fida && fida.game ? fida.game : null;
    if (g && g.spotDef && g.spotDef.id) activeSpotId = g.spotDef.id;
    const liveDay = (state.clock && state.clock.day) || (g && g.day) || 105;
    const liveHour = (state.clock && state.clock.hour) ?? (g && g.hour) ?? 9;
    activeSeason = seasonOf(liveDay);
    windNow({ spotId: activeSpotId, weather: state.weatherName, hour: liveHour, time, out: state.wind });
    windVecXZ.x += (state.wind.x - windVecXZ.x) * Math.min(1, safeDt * 2.5);
    windVecXZ.y += (state.wind.z - windVecXZ.y) * Math.min(1, safeDt * 2.5);
    const camForGust = (g && g.camera && g.camera.position) ? g.camera.position : sky.position;
    const liveSpeed = Math.hypot(windVecXZ.x, windVecXZ.y);
    const gustNow = gustAt(camForGust.x || 0, camForGust.z || 0, time, liveSpeed || SHARED.uWind.value);
    state.wind.gustNow = gustNow;
    const wLive = state.weather;
    wLive.windX = windVecXZ.x;
    wLive.windZ = windVecXZ.y;
    wLive.gustNow = gustNow;
    // Scalar SHARED.uWind (foliage amplitude) + live speed so game_slimshi.js keep the same contract
    wLive.wind = liveSpeed;
    SHARED.uWind.value = liveSpeed;
    SHARED.uWindDir.value.set(windVecXZ.x, windVecXZ.y);
    SHARED.uGustNow.value = gustNow;
    if (g && g.fx) g.fx.rainWind = liveSpeed;

    cloudMat.uniforms.uTime.value = time;
    cloudMat.uniforms.uWindOff.value.x += windVecXZ.x * safeDt * 0.0045;
    cloudMat.uniforms.uWindOff.value.y += windVecXZ.y * safeDt * 0.0045;
    starMat.uniforms.uTime.value = time;
    VISTA_LIGHT.uTime.value = time;

    const camPos = (g && g.camera && g.camera.position) ? g.camera.position : sky.position;
    const q = (fida && fida.engine && fida.engine.quality) || null;
    const lowQ = !!(q && (q.fastPath || q.low || q.name === 'low'));
    const hideAtmos = !!(g && (g.view === 'aquarium' || g.state === 'cook' || g.state === 'reveal'));

    // 1. Wind-sheared specular silver rain veil
    const rainGoal = hideAtmos ? 0 : clamp(state.weather.rain || 0, 0, 1.5);
    rainVeilAmt = damp(rainVeilAmt, rainGoal, rainGoal > rainVeilAmt ? 1.8 : 3.4, safeDt);
    const warmingNow = warmParticleFrames < 2;
    if (warmingNow || rainVeilAmt > 0.008) {
      rainVeil.mesh.visible = true;
      const ru = rainVeil.uniforms;
      ru.uCam.value.copy(camPos);
      ru.uSunDir.value.copy(state.sunDir);
      ru.uWindXZ.value.copy(windVecXZ);
      if (ru.uGust) ru.uGust.value = gustNow;
      ru.uTime.value = time;
      ru.uAmt.value = warmingNow && rainVeilAmt <= 0.008 ? 0.0 : clamp((lowQ ? 0.36 : 0.62) * Math.min(1.25, rainVeilAmt), 0, 1);
      ru.uAlpha.value = warmingNow && rainVeilAmt <= 0.008 ? 0.0 : (0.24 + 0.18 * Math.min(1, rainVeilAmt));
      if (state.fog) _veilBaseCol.copy(state.fog.color).multiplyScalar(1.32).addScalar(0.06);
      else _veilBaseCol.copy(hemi.color).multiplyScalar(0.85);
      ru.uSkyCol.value.copy(_veilBaseCol);
      ru.uSilverCol.value.setRGB(
        _veilBaseCol.r * 1.52 + 0.14,
        _veilBaseCol.g * 1.52 + 0.17,
        _veilBaseCol.b * 1.52 + 0.21
      );
    } else {
      rainVeil.mesh.visible = false;
    }

    // 2. Gentle drifting blossom petals & bamboo leaves over calm freshwater spots
    const isFreezingOrStorming = state.weatherName === 'snow'
      || !!state.weather.snow
      || state.weatherName === 'storm'
      || !!state.weather.storm
      || activeSpotId === 'ice';
    const calmFresh = CALM_FLORA_SPOTS.has(activeSpotId)
      && !isFreezingOrStorming
      && !hideAtmos;
    floraAlpha = damp(floraAlpha, calmFresh ? 1 : 0, 2.2, safeDt);
    autumnSmooth = damp(autumnSmooth, activeSeason === 'autumn' ? 1 : 0, 1.5, safeDt);
    const floraDrag = (0.62 + 0.48 * liveSpeed) * (0.50 + 0.50 * gustNow);
    flora.uniforms.uDrift.value.x += windVecXZ.x * floraDrag * safeDt * 0.92;
    flora.uniforms.uDrift.value.y += windVecXZ.y * floraDrag * safeDt * 0.92;
    if (warmingNow || floraAlpha > 0.005) {
      flora.mesh.visible = true;
      const fu = flora.uniforms;
      fu.uCam.value.copy(camPos);
      fu.uSunDir.value.copy(state.sunDir);
      fu.uWindXZ.value.copy(windVecXZ);
      if (fu.uGust) fu.uGust.value = gustNow;
      fu.uTime.value = time;
      fu.uWaterLevel.value = (g && g.water && Number.isFinite(g.water.level)) ? g.water.level : 0;
      const seasonDens = activeSeason === 'winter' ? 0.68 : 1.0;
      const baseDens = (activeSpotId === 'villa' ? 0.92 : activeSpotId === 'stream' ? 0.74 : 0.56) * seasonDens;
      fu.uDensity.value = baseDens * (lowQ ? 0.48 : 1.0) * (rainVeilAmt > 0.2 ? 0.68 : 1.0);
      const baseLeafRatio = activeSpotId === 'villa' ? 0.34 : activeSpotId === 'stream' ? 0.74 : 0.68;
      fu.uLeafRatio.value = activeSeason === 'winter' ? Math.max(baseLeafRatio, 0.72) : baseLeafRatio;
      fu.uAutumn.value = autumnSmooth;
      fu.uNight.value = state.current.night;
      fu.uSunCol.value.copy(sun.color).multiplyScalar(Math.min(1.45, 0.35 + sun.intensity * 0.32));
      fu.uSkyCol.value.copy(hemi.color);
      fu.uAlpha.value = warmingNow && floraAlpha <= 0.005 ? 0.0 : floraAlpha * 0.92;
    } else {
      flora.mesh.visible = false;
    }
    if (warmParticleFrames < 4) warmParticleFrames++;

    state.envIntensity = state.current.envI * (1 - state.weather.grey * 0.3);
    if (state.envDirty) {
      state.envDirty = false;
      lastEnvElev = state.current.elev;
      lastEnvAzim = state.current.azim;
      clockEnvT = 0;
      const envKey = `${Math.round(state.current.elev / 6)}_${Math.round(state.current.azim / 24)}_${state.weatherName}`;
      if (!state._envCache) state._envCache = new Map();
      const cachedRT = state._envCache.get(envKey);
      if (cachedRT) {
        envRT = cachedRT;
        scene.environment = envRT.texture;
      } else {
        const nextRT = pmrem.fromScene(envScene, 0.035, 0.1, 2000);
        if (state._envCache.size >= 10) {
          const oldestKey = state._envCache.keys().next().value;
          const oldestRT = state._envCache.get(oldestKey);
          state._envCache.delete(oldestKey);
          if (oldestRT && oldestRT !== nextRT) oldestRT.dispose();
        }
        state._envCache.set(envKey, nextRT);
        envRT = nextRT;
        scene.environment = envRT.texture;
      }
    }
    for (const m of state.envMaterials) m.envMapIntensity = state.envIntensity;
  };
  state.envMaterials = new Set();
  state.dispose = () => {
    if (typeof offQuality === 'function') offQuality();
    if (typeof offSpotLoaded === 'function') offSpotLoaded();
    if (typeof offSeason === 'function') offSeason();
    if (state._envCache) {
      for (const rt of state._envCache.values()) rt.dispose();
      state._envCache.clear();
    } else if (envRT) {
      envRT.dispose();
    }
    pmrem.dispose();
  };
  state.setTime('morning', 'clear', true);
  return state;
}
