/* Terrain and far-landscape kit. Everything the land needs to stop reading as a green
   lump: erosive height noise, a ground shader that blends grass / dirt / rock / wet mud /
   bed with weights from slope, height and noise, triplanar sampling on steep faces, macro
   colour variation, and clipmap terrain so a 2 km horizon stays detailed near the angler.
   Also: instanced forest cover (several species, per-tree hue/scale/lean) and a layered
   far ridge band with haze. Uses the shared height fog — it adds none of its own. */

import * as THREE from 'three';
import { tex } from './core_slimshi.js';
import { SHARED, SEASON_GLSL, simplex, fbm, smooth, clamp, seeded, foliageMaterial, broadleafTemplate, pineTemplate, willowTemplate, scatterInstances, cardGeometry, forest, terrainTiles, shoreLumps } from './nature_slimshi.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WORLDQ } from './optimize_slimshi.js';

/* ---------- noise ---------- */

/* Ridged multifractal: sharp crests, wide valleys — ridges and gullies rather than blobs. */
export function ridged(x, z, oct = 5, lac = 2.03, gain = 0.5, seed = 0) {
  let a = 1, f = 1, s = 0, n = 0, w = 1;
  for (let i = 0; i < oct; i++) {
    let v = 1 - Math.abs(simplex.noise((x + seed) * f, (z - seed) * f));
    v *= v;
    v *= w;                       // each octave is masked by the last: crests stay crests
    w = clamp(v * 1.6, 0, 1);
    s += a * v; n += a; a *= gain; f *= lac;
  }
  return s / n;
}

/* A domain warp: push the sample point around by low-frequency noise before asking the
   height function, so ridges bend and basins are irregular instead of radially centred. */
export function warp(x, z, amp = 30, freq = 0.004, seed = 1) {
  const nx = simplex.noise(x * freq + seed * 7.1, z * freq - seed * 3.3);
  const nz = simplex.noise(x * freq - seed * 5.7 + 11, z * freq + seed * 9.4);
  return [x + nx * amp, z + nz * amp];
}

/* Eroded fbm (after Quilez): each octave is damped by the slope the earlier octaves built,
   so fine bumps gather in the valleys and flats while the steep flanks stay clean and
   streaked — the look of land that water has worked on, not of a noise texture. */
export function eroded(x, z, oct = 6, seed = 0) {
  let a = 0, b = 1, f = 1, dx = 0, dz = 0, n = 0;
  const e = 0.01;
  for (let i = 0; i < oct; i++) {
    const px = x * f + seed * 3.7 + i * 17.1, pz = z * f - seed * 1.3 + i * 9.7;
    const h0 = simplex.noise(px, pz);
    dx += (simplex.noise(px + e, pz) - h0) / e;
    dz += (simplex.noise(px, pz + e) - h0) / e;
    a += b * h0 / (1 + dx * dx + dz * dz);
    n += b; b *= 0.5; f *= 2.02;
  }
  return a / n;
}

/* A heightfield for land forms: warped ridges and eroded slopes added to a shaped layout.
   `base(x, z)` → { y, relief, rough }: y is the form's own height, relief the amplitude of
   the mountain noise there (0 at the shore so the waterline never moves), rough a small
   ground roughness in metres. */
export function terrainFn(base, { seed = 1, relief = 1, gully = 1, ridgeFreq = 0.0024, erodeFreq = 0.0075 } = {}) {
  return (x, z) => {
    const b = base(x, z);
    let y = b.y;
    const rel = b.relief * relief;
    if (rel > 0.01) {
      const [wx, wz] = warp(x, z, 55, 0.0021, seed);
      // broad ridges with sharp-ish crests; the eroded term carves their flanks
      const r = Math.pow(ridged(wx * ridgeFreq, wz * ridgeFreq, 4, 2.0, 0.42, seed * 13), 0.8) - 0.38;
      const e = eroded(wx * erodeFreq, wz * erodeFreq, 6, seed);
      // gullies: drainage lines down the slopes
      const gl = Math.abs(fbm(wx * 0.011 + 4, wz * 0.011 - 2, 3));
      const g = Math.pow(Math.max(0, 1 - gl * 4.5), 2.2);
      y += rel * (r * 0.8 + e * 0.5) - g * gully * Math.min(1, rel / 14) * 3.2;
    }
    if (b.rough) y += b.rough * (fbm(x * 0.09, z * 0.09, 2) + fbm(x * 0.31, z * 0.31, 2) * 0.3);
    return y;
  };
}

/* ---------- ground material ---------- */

const GROUND_GLSL = `
  varying vec3 vGW; varying vec3 vGN;
  float gW_g, gW_d, gW_r, gW_m, gW_b, gW_s, gWet, gMac;
  vec2 gUv;
  uniform sampler2D tGAlbedo, tGNormal, tGDirt, tGDirtN, tGRock, tGRockN, tGScrub, tSBed, tSBedN;
  uniform sampler2D tMacro, tDetailN, tWetD;
  uniform float uRepeat, uRockSlope, uWetBand, uSandBand, uRockBand, uRockTop, uDry, uWaterLevel, uMacroAmt, uStrata, uSnow, uDebug;
  uniform sampler2D tForest; uniform vec4 uForestRect; uniform float uForestOn;
  uniform vec3 uTintWarm, uTintCool, uRockTint;
  float gTn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
    float a = fract(sin(dot(i, vec2(127.1, 311.7))) * 43758.5453), b = fract(sin(dot(i + vec2(1,0), vec2(127.1, 311.7))) * 43758.5453);
    float c2 = fract(sin(dot(i + vec2(0,1), vec2(127.1, 311.7))) * 43758.5453), d = fract(sin(dot(i + vec2(1,1), vec2(127.1, 311.7))) * 43758.5453);
    return mix(mix(a, b, f.x), mix(c2, d, f.x), f.y); }
  /* triplanar: weight each axis by how much the face looks along it, so a cliff face is
     mapped in the plane it actually faces and never stretched */
  vec3 tri(sampler2D t, vec3 p, vec3 n, float sc, float k){
    vec3 w = pow(abs(n), vec3(4.0)); w /= (w.x + w.y + w.z + 1e-4);
    return texture2D(t, p.zy * sc).rgb * w.x + texture2D(t, p.xz * sc).rgb * w.y + texture2D(t, p.xy * sc).rgb * w.z;
  }
  vec3 triN(sampler2D t, vec3 p, vec3 n, float sc){
    vec3 w = pow(abs(n), vec3(4.0)); w /= (w.x + w.y + w.z + 1e-4);
    return (texture2D(t, p.zy * sc).xyz * 2.0 - 1.0) * w.x + (texture2D(t, p.xz * sc).xyz * 2.0 - 1.0) * w.y + (texture2D(t, p.xy * sc).xyz * 2.0 - 1.0) * w.z;
  }
`;

export function groundMaterial({
  grassTint = 0xffffff, rockSlope = 0.55, wetBand = 0.6, sandBand = 0, rockBand = 0, rockTop = 1e4,
  repeat = 0.18, dry = 0, forest = null, macro = 1, strata = 0, snow = 0,
  warm = [1.06, 1.02, 0.86], cool = [0.78, 0.88, 0.72], rockTint = [1, 1, 1], footPath = 0
} = {}) {
  const mat = new THREE.MeshStandardMaterial({ map: tex('grass_albedo_slimshi.jpg'), roughness: 0.94, color: grassTint });
  const u = {
    tGAlbedo: { value: tex('grass_albedo_slimshi.jpg') },
    tGNormal: { value: tex('grass_normal_slimshi.jpg', { srgb: false }) },
    tGDirt: { value: tex('mud_albedo_slimshi.jpg') },
    tGDirtN: { value: tex('mud_normal_slimshi.jpg', { srgb: false }) },
    tGRock: { value: tex('rock_albedo_slimshi.jpg') },
    tGRockN: { value: tex('rock_normal_slimshi.jpg', { srgb: false }) },
    tGScrub: { value: tex('./assets_slimshi/scan/dry_river_pebbles_diff_slimshi.jpg') },
    tSBed: { value: tex('lakebed_albedo_slimshi.jpg') },
    tSBedN: { value: tex('lakebed_normal_slimshi.jpg', { srgb: false }) },
    tMacro: { value: tex('./assets_slimshi/scan/aerial_grass_rock_diff_slimshi.jpg') },
    tDetailN: { value: tex('./assets_slimshi/scan/sparse_grass_nor_slimshi.jpg', { srgb: false }) },
    tWetD: { value: tex('./assets_slimshi/scan/brown_mud_leaves_01_diff_slimshi.jpg') },
    uRepeat: { value: repeat }, uRockSlope: { value: rockSlope }, uWetBand: { value: wetBand },
    uSandBand: { value: sandBand }, uRockBand: { value: rockBand }, uRockTop: { value: rockTop },
    uDry: { value: dry }, uMacroAmt: { value: macro }, uStrata: { value: strata }, uSnow: { value: snow },
    tForest: { value: forest ? forest.texture : null },
    uForestRect: { value: forest ? forest.rect : new THREE.Vector4(0, 0, 1, 1) },
    uForestOn: { value: forest ? 1 : 0 },
    uDebug: { value: 0 },
    uTintWarm: { value: new THREE.Vector3(...warm) }, uTintCool: { value: new THREE.Vector3(...cool) },
    uRockTint: { value: new THREE.Vector3(...rockTint) }
  };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u, { uTime: SHARED.uTime, uWaterLevel: SHARED.uWaterLevel, uCaustic: SHARED.uCaustic, uSunDir: SHARED.uSunDir, uSeason: SHARED.uSeason, uHour: SHARED.uHour });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGW; varying vec3 vGN;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvGW = (modelMatrix * vec4(transformed, 1.0)).xyz; vGN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        ${GROUND_GLSL}
        ${SEASON_GLSL}
        uniform float uTime; uniform vec3 uSunDir; uniform sampler2D uCaustic;`)
      .replace('#include <map_fragment>', `
        gUv = vGW.xz * uRepeat;
        vec3 gN = normalize(vGN);
        float slope = 1.0 - clamp(gN.y, 0.0, 1.0);
        float nBig = gTn(vGW.xz * 0.013);
        float nMid = gTn(vGW.xz * 0.22);
        float hAbove = vGW.y - uWaterLevel;
        // ---- weights -------------------------------------------------------
        float rockLine = uRockSlope - smoothstep(150.0, 900.0, length(cameraPosition - vGW)) * 0.16 + (nBig - 0.5) * 0.16 + (nMid - 0.5) * 0.05;
        gW_r = smoothstep(rockLine - 0.10, rockLine + 0.06, slope);
        // bare crowns high on the mountain, above the tree line
        gW_r = max(gW_r, smoothstep(uRockTop - 18.0 + (nBig - 0.5) * 14.0, uRockTop + 6.0, hAbove) * 0.85);
        // a rocky shore band above the water (coast cliffs, reservoir flanks)
        if (uRockBand > 0.0) gW_r = max(gW_r, 1.0 - smoothstep(uRockBand * 0.6, uRockBand * (1.0 + (nBig - 0.5) * 0.4), hAbove));
        // scree slopes: mid-frequency patches on moderate slopes
        float scree = smoothstep(0.30, 0.55, slope + (nMid - 0.5) * 0.2) * smoothstep(0.55, 0.8, nBig);
        gW_r = max(gW_r, scree * 0.8);
        // dry dirt: noise patches, more where uDry (the ditch verge, harvested fields)
        gW_d = smoothstep(0.58, 0.86, gTn(vGW.xz * 0.045 + 9.0) * 0.6 + gTn(vGW.xz * 0.012 + 2.0) * 0.4 + uDry * 0.5) * (1.0 - gW_r) * 0.8;
        gW_d = max(gW_d, uDry * 0.5 * (1.0 - gW_r));
        // wet margin: ragged, follows the ground noise
        float bandTop = uWetBand * (0.7 + nMid * 0.8 + (gTn(vGW.xz * 0.09) - 0.5) * 0.6);
        gWet = (1.0 - smoothstep(0.02, bandTop, hAbove + (nMid - 0.5) * 0.3)) * (1.0 - smoothstep(-0.02, 0.2, hAbove - uWetBand * 2.5));
        gW_m = gWet;
        // under water: bed
        gW_b = 1.0 - smoothstep(-0.35, 0.02, hAbove);
        float dry0 = 1.0 - max(gW_b, gW_m);
        // grass everywhere else, with light scrub on the dry patches
        gW_g = dry0 * (1.0 - gW_r);
        gW_d *= dry0;
        gW_s = smoothstep(0.7, 0.92, gTn(vGW.xz * 0.09 + 21.0) * 0.6 + gTn(vGW.xz * 0.02) * 0.4) * gW_g * 0.35;
        // ---- albedo --------------------------------------------------------
        // two scales of every layer, blended by distance: the near tile for detail, a tile
        // eight times larger far off, so the repeat never shows as stripes on a far slope
        float gDist = length(cameraPosition - vGW);
        float gFar = smoothstep(35.0, 220.0, gDist);
        vec3 cg = mix(tri(tGAlbedo, vGW, gN, uRepeat, 1.0), tri(tGAlbedo, vGW, gN, uRepeat * 0.11, 1.0), gFar);
        vec3 cd = mix(tri(tGDirt, vGW, gN, uRepeat * 1.4, 1.0), tri(tGDirt, vGW, gN, uRepeat * 0.15, 1.0), gFar);
        // bare earth is lighter and drier than the mud at the waterline, and the leaf-litter
        // map only breaks it up — multiplying two albedos together is what made it read black
        cd = mix(cd * 1.55, texture2D(tWetD, gUv * 0.5).rgb * 1.3, 0.3);
        vec3 cr = mix(tri(tGRock, vGW, gN, uRepeat * 0.62, 1.0), tri(tGRock, vGW, gN, uRepeat * 0.08, 1.0), gFar) * uRockTint;
        // far off, a little broken shading so a hillside at a kilometre is not one flat wash:
        // value noise only — an aerial photograph tiled at this size paints dark blobs
        float aerN = gTn(vGW.xz * 0.09) * 0.5 + gTn(vGW.xz * 0.31) * 0.3 + gTn(vGW.xz * 0.9) * 0.2;
        float gAer = smoothstep(120.0, 500.0, gDist) * 0.22;
        // strata: horizontal bands climbing a cliff face, warped a little
        if (uStrata > 0.0) {
          float band = sin((vGW.y + gTn(vGW.xz * 0.06) * 2.5) * uStrata);
          cr *= 1.0 + band * 0.13 * gW_r;
        }
        vec3 cs = tri(tGScrub, vGW, gN, uRepeat * 1.6, 1.0);
        vec3 cb = texture2D(tSBed, gUv * 0.8).rgb;
        vec3 c = cg * (1.0 + (aerN - 0.5) * gAer * 1.4);
        c = mix(c, cb, gW_b);
        c = mix(c, cs, gW_s * (1.0 - gW_b));
        c = mix(c, cd, gW_d * (1.0 - gW_b * 0.7));
        c = mix(c, cr, gW_r * (1.0 - gW_b * 0.6));
        // ---- macro colour: two scales of large-map colour, so tiling never shows ----
        float lf = gTn(vGW.xz * 0.0045) * 0.55 + gTn(vGW.xz * 0.016 + 3.0) * 0.3 + gTn(vGW.xz * 0.055) * 0.15;
        gMac = lf;
        vec3 warmC = uTintWarm * (0.86 + lf * 0.34);
        vec3 coolC = uTintCool * (0.84 + (1.0 - lf) * 0.36);
        vec3 tint = mix(coolC, warmC, smoothstep(0.25, 0.75, lf) * uMacroAmt);
        c *= mix(vec3(1.0), tint, 1.0 - gW_b * 0.6);
        // a parkland read: greener in the hollows and by the water, browner on tops and dry
        c *= mix(vec3(1.0), vec3(0.9, 1.03, 0.86), smoothstep(0.2, 0.8, 1.0 - hAbove / 60.0) * 0.5 * (1.0 - gW_r));
        if (uForestOn > 0.5) {
          vec2 fuv = (vGW.xz - uForestRect.xy) / uForestRect.zw;
          float fo = (fuv.x > 0.0 && fuv.x < 1.0 && fuv.y > 0.0 && fuv.y < 1.0) ? texture2D(tForest, fuv).r : 0.0;
          // under woodland: needle and leaf litter, a little browner — not a dark stain, since the
          // trees themselves are what make a wood read dark from afar
          c = mix(c, c * vec3(0.9, 0.84, 0.72), smoothstep(0.4, 0.95, fo) * (1.0 - gW_b) * (1.0 - gW_r) * 0.6);
        }
        // wet: soaked earth, darker and a touch redder at the edge
        vec3 wetC = mix(c, texture2D(tWetD, gUv * 2.2).rgb * 0.45, 0.35);
        c = mix(c, wetC * 0.55, gW_m * 0.8);
        c *= mix(1.0, 0.42, gWet * 0.8);
        // under water: silt, then caustics
        if (hAbove < 0.0) {
          float depth = -hAbove;
          float ca = texture2D(uCaustic, vGW.xz * 0.19 + vec2(uTime * 0.03, uTime * 0.021)).r;
          float cb2 = texture2D(uCaustic, vGW.xz * 0.15 - vec2(uTime * 0.025, -uTime * 0.017)).r;
          // caustics: soft light that brightens the bed's own colour, absent in the first few
          // centimetres (the surface there is too shallow to focus) and gone by two metres
          float caus = smoothstep(0.15, 0.85, min(ca, cb2)) * smoothstep(0.03, 0.35, depth) * exp(-depth * 1.1) * clamp(uSunDir.y * 3.0, 0.0, 1.0);
          c *= 1.0 + vec3(0.42, 0.5, 0.46) * caus;
          // silt: the bed goes dark olive-brown fast, so the shallows are not pale plaster
          c = mix(c, c * vec3(0.55, 0.6, 0.48), smoothstep(0.0, 0.25, depth) * 0.6);
          c *= mix(vec3(1.0), vec3(0.6, 0.78, 0.72), clamp(depth * 0.35, 0.0, 1.0));
        }
        // the year on the ground: fresh in spring, straw in autumn, dead and frosted in winter
        {
          float gLum = dot(c, vec3(0.3, 0.6, 0.1));
          float gh = gTn(vGW.xz * 0.02 + 5.0);
          vec3 gSpring = mix(c, vec3(gLum) * vec3(1.08, 1.22, 0.7), 0.4);
          vec3 gAutumn = mix(c, vec3(gLum) * vec3(1.4, 1.14, 0.58), 0.45 + gh * 0.25);
          vec3 gWinter = mix(c, vec3(gLum) * vec3(1.26, 1.04, 0.72), 0.7) * 0.86;
          vec3 gSeason = gSpring * uSeason.x + c * uSeason.y + gAutumn * uSeason.z + gWinter * uSeason.w;
          // bare rock and the bed under the water keep their own colour
          c = mix(c, gSeason, (1.0 - gW_r) * (1.0 - gW_b));
          float fr = frostAmount() * (1.0 - gW_b) * smoothstep(0.45, 0.85, gN.y) * smoothstep(0.35, 0.65, gTn(vGW.xz * 0.12));
          c = mix(c, vec3(0.82, 0.86, 0.92), fr * 0.5);
        }
        // snow on flat ground
        if (uSnow > 0.0) c = mix(c, vec3(0.86, 0.89, 0.94) * (0.9 + gTn(vGW.xz * 0.3) * 0.1), uSnow * smoothstep(0.35, 0.8, gN.y) * smoothstep(0.4, 0.7, gTn(vGW.xz * 0.05)));
        diffuseColor.rgb *= c;
        if (uDebug > 0.5) {
          vec3 dbg = vec3(gW_r, gW_g * 0.6 + gW_s, gW_d);
          if (uDebug > 1.5) dbg = vec3(gWet, gW_m, gW_b);
          if (uDebug > 2.5) dbg = vec3(gMac);
          if (uDebug > 3.5) dbg = vec3(uForestOn > 0.5 ? texture2D(tForest, (vGW.xz - uForestRect.xy) / uForestRect.zw).r : 0.0);
          diffuseColor.rgb = dbg;
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.3, gWet * 0.9);
        roughnessFactor = mix(roughnessFactor, 0.42, gW_b * 0.5);
        roughnessFactor = mix(roughnessFactor, 0.86, gW_r * 0.4);
        #ifdef RAINWET
        {
          // puddles: in the hollows of flat ground, dark still water that mirrors the sky
          float pn = gTn(vGW.xz * 0.42) * 0.65 + gTn(vGW.xz * 1.7 + 3.0) * 0.35;
          float pud = uRainWet * smoothstep(0.64, 0.7, pn) * smoothstep(0.93, 0.99, gN.y) * (1.0 - gW_b) * (1.0 - gW_r) * smoothstep(0.08, 0.3, hAbove);
          diffuseColor.rgb *= 1.0 - 0.55 * pud;
          roughnessFactor = mix(roughnessFactor, 0.03, pud);
        }
        #endif`)
      .replace('#include <normal_fragment_maps>', `
        {
          // triplanar normals on the rock, planar on the flats, plus fine detail near the eye
          vec3 tn = triN(tGNormal, vGW, gN, uRepeat);
          vec3 tr = triN(tGRockN, vGW, gN, uRepeat * 0.62);
          vec3 td = triN(tGDirtN, vGW, gN, uRepeat * 1.4);
          vec3 tb = texture2D(tSBedN, gUv * 0.8).xyz * 2.0 - 1.0;
          vec3 t2 = tn;
          t2 = mix(t2, td, gW_d); t2 = mix(t2, tb, gW_b); t2 = mix(t2, tr, gW_r);
          float dFade = 1.0 - smoothstep(8.0, 34.0, length(cameraPosition - vGW));
          vec3 dDet = texture2D(tDetailN, vGW.xz * uRepeat * 9.0 + vGW.y * 0.3).xyz * 2.0 - 1.0;
          t2 = normalize(mix(t2, normalize(t2 + dDet * vec3(0.7, 0.7, 0.3)), dFade * 0.5));
          vec3 wN = gN;
          vec3 wT = normalize(cross(vec3(0.0, 0.0, 1.0), wN) + 1e-4);
          vec3 wB = normalize(cross(wN, wT));
          vec3 pert = normalize(wT * t2.x * 0.85 + wB * t2.y * 0.85 + wN * t2.z);
          normal = normalize((viewMatrix * vec4(pert, 0.0)).xyz);
        }`);
  };
  mat.userData.u = u;          // a handle for the dev overlay to poke the weights
  mat.customProgramCacheKey = () => 'ground2';
  return mat;
}

/* ---------- far ridges ---------- */

/* Distant silhouettes shaded from foot to crest and lit/fogged by the live scene.
   Partial arcs start at +X and sweep toward +Z. */
export function farRidges({ radius = 900, height = 140, color = 0x41564c, seed = 5, center = [0, 0], layers = 3, jag = 1, arc = Math.PI * 2 } = {}) {
  const group = new THREE.Group();
  const seg = Math.ceil(900 * arc / (Math.PI * 2));
  const rows = 6;
  const baseC = new THREE.Color(color);
  const baseY = -20;
  const partial = arc < Math.PI * 2;
  const edgeFeather = Math.min(arc * 0.5, 0.25);
  for (let layer = 0; layer < layers; layer++) {
    const r = radius * (1 + layer * 0.42);
    const positions = [], colors = [], idx = [];
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * arc;
      const ca = Math.cos(a), sa = Math.sin(a);
      // three octaves of a ridged profile around the circle: sharp peaks, broad valleys
      let hh = 0;
      hh += Math.pow(1 - Math.abs(fbm(ca * 1.7 + seed + layer * 7, sa * 1.7 + layer * 3, 4)), 1.6) * 0.55;
      hh += Math.pow(1 - Math.abs(fbm(ca * 4.3 + seed * 3, sa * 4.3 + layer, 3)), 2.2) * 0.3;
      hh += Math.pow(1 - Math.abs(fbm(ca * 11 + layer * 5, sa * 11 + seed, 2)), 2.0) * 0.15;
      const top = height * (0.4 + layer * 0.34) * (0.35 + hh * 1.2 * jag) + 8;
      const x = center[0] + ca * r, z = center[1] + sa * r;
      const edge = partial ? smooth(0, edgeFeather, Math.min(a, arc - a)) : 1;
      const relief = 1 + (top - baseY - 1) * edge;
      for (let row = 0; row <= rows; row++) {
        const t = row / rows;
        const shade = 0.68 + (0.30 + hh * 0.24) * smooth(0, 1, t);
        positions.push(x, baseY + t * relief, z);
        colors.push(baseC.r * shade, baseC.g * shade, baseC.b * shade);
        if (i < seg && row < rows) {
          const b = i * (rows + 1) + row;
          const next = b + rows + 1;
          idx.push(b, next, b + 1, b + 1, next, next + 1);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }));
    m.userData.ridge = true;
    group.add(m);
  }
  return group;
}

/* ---------- graded ground mesh ----------
   One static mesh whose cells grow with distance from a centre: sub-metre where the angler
   stands, metres at a hundred, tens of metres on the far hills. A single mesh means no seams
   and no rebuild when the camera moves; the grade puts the triangles where the pixels are.
   It covers a couple of kilometres, so the horizon is real ground, not a painted band. */
export function gradedTerrain(heightFn, { cx = 0, cz = 0, half = 1300, growth = 0.025, material, centreRes = 0.4, maxCell = 60 } = {}) {
  const pos1 = [0];
  while (pos1[pos1.length - 1] < half) { const e = pos1[pos1.length - 1]; pos1.push(e + Math.min(maxCell, Math.max(centreRes, e * growth))); }
  const axis = pos1.slice(1).reverse().map((v) => -v).concat(pos1);
  const n = axis.length - 1;
  const N = n + 1;
  const pos = new Float32Array(N * N * 3);
  let k = 0;
  const rng = seeded(12345);
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      // jitter interior vertices by a fraction of the local cell, so ridges are not grid rows
      const wx = i > 0 && i < n ? Math.min(axis[i + 1] - axis[i], axis[i] - axis[i - 1]) : 0;
      const wz = j > 0 && j < n ? Math.min(axis[j + 1] - axis[j], axis[j] - axis[j - 1]) : 0;
      const x = cx + axis[i] + wx * (rng() - 0.5) * 0.5, z = cz + axis[j] + wz * (rng() - 0.5) * 0.5;
      pos[k] = x; pos[k + 1] = shoreLumps(x, heightFn(x, z), z); pos[k + 2] = z;
      k += 3;
    }
  }
  const idx = new Uint32Array(n * n * 6);
  k = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = j * N + i, b = a + 1, c = a + N, d = c + 1;
    // split each quad along the diagonal whose ends are closer in height, so ridges and
    // gullies run along the triangulation instead of being cut across it
    const ya = pos[a * 3 + 1], yb = pos[b * 3 + 1], yc = pos[c * 3 + 1], yd = pos[d * 3 + 1];
    if (Math.abs(ya - yd) < Math.abs(yb - yc)) { idx[k++] = a; idx[k++] = c; idx[k++] = d; idx[k++] = a; idx[k++] = d; idx[k++] = b; }
    else { idx[k++] = a; idx[k++] = c; idx[k++] = b; idx[k++] = b; idx[k++] = c; idx[k++] = d; }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeVertexNormals();
  return terrainTiles(g, n, n, material, n * n);
}

/* ---------- tree impostors ----------
   A far tree is the near tree, photographed: each template is rendered once from two sides
   (unlit albedo, with the crown's own self-shadow baked in from the inside out) into a small
   atlas, and the far forest is instanced crossed cards carrying those pictures. Same species,
   same colours, same silhouettes as the trees near the angler, at four triangles a tree. */
let BAKER = null;
function baker() {
  if (BAKER) return BAKER;
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 512;
  const r = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true, premultipliedAlpha: false });
  r.setPixelRatio(1);
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.toneMapping = THREE.NoToneMapping;
  r.setClearColor(0x000000, 0);
  BAKER = { r, canvas };
  return BAKER;
}
/* geometry → a clone with a baked occlusion colour: dark at the core of the crown and low
   down, bright at the outer, upper shell, the way light gets into a real tree */
function withOcclusion(geo, H, R, lo = 0.42) {
  const g = geo.clone();
  const p = g.attributes.position;
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const rad = Math.hypot(x, z) / Math.max(0.01, R);
    const up = y / Math.max(0.01, H);
    const o = Math.min(1, lo + (1 - lo) * (0.55 * Math.min(1, rad * 1.1) + 0.45 * up));
    col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = o;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
const impostorCache = new Map();
export function bakeImpostor(template, { leafMap, leafColor = 0xffffff, barkMap = null, barkColor = 0x8a7a68, px = 160, key = '' } = {}) {
  const ck = key || template.kind + Math.random();
  if (impostorCache.has(ck)) return impostorCache.get(ck);
  template.leaves.computeBoundingBox(); template.wood.computeBoundingBox();
  const bb = template.leaves.boundingBox.clone().union(template.wood.boundingBox);
  const R = Math.max(Math.abs(bb.min.x), Math.abs(bb.max.x), Math.abs(bb.min.z), Math.abs(bb.max.z)) * 1.02;
  // the picture starts a little under the ground line (the trunk runs on below it), so a far
  // tree on a slope stands in the hill instead of on a cut-off edge
  const y0 = Math.max(bb.min.y, -0.6);
  const H = (bb.max.y - y0) * 1.01;
  const fw = px, fh = Math.min(512, Math.round(px * H / (2 * R)));
  const out = document.createElement('canvas'); out.width = fw * 2; out.height = fh;
  const ctx2 = out.getContext('2d', { willReadFrequently: true });
  const tex2 = new THREE.CanvasTexture(out);
  tex2.colorSpace = THREE.SRGBColorSpace;
  tex2.anisotropy = 4;
  tex2.userData.shared = true;     // cached by key for the session
  const res = { map: tex2, R, H, y0, aspect: (2 * R) / H };
  impostorCache.set(ck, res);
  const draw = () => {
    const { r } = baker();
    r.setSize(fw * 2, fh, false);
    const scene = new THREE.Scene();
    const leafM = new THREE.MeshBasicMaterial({ map: leafMap, color: leafColor, vertexColors: true, alphaTest: 0.4, side: THREE.DoubleSide });
    const woodM = new THREE.MeshBasicMaterial({ map: barkMap, color: barkColor, vertexColors: true });
    const grp = new THREE.Group();
    grp.add(new THREE.Mesh(withOcclusion(template.wood, H, R, 0.35), woodM));
    grp.add(new THREE.Mesh(withOcclusion(template.leaves, H, R, 0.4), leafM));
    scene.add(grp);
    const cam = new THREE.OrthographicCamera(-R, R, y0 + H, y0, -R * 4, R * 4);
    r.setScissorTest(true);
    r.setClearColor(0x000000, 0);
    for (let f = 0; f < 2; f++) {
      grp.rotation.y = f * Math.PI / 2;
      r.setViewport(f * fw, 0, fw, fh); r.setScissor(f * fw, 0, fw, fh);
      r.clear();
      cam.position.set(0, 0, R * 2); cam.lookAt(0, 0, 0);
      cam.updateProjectionMatrix();
      r.render(scene, cam);
    }
    r.setScissorTest(false);
    ctx2.clearRect(0, 0, out.width, out.height);
    ctx2.drawImage(r.domElement, 0, 0);
    // bleed the colour of every opaque texel into its transparent neighbours, so mip levels
    // of the cut-out do not fringe dark at the leaf edges
    const im = ctx2.getImageData(0, 0, out.width, out.height), d = im.data, W = out.width, Hh = out.height;
    for (let pass = 0; pass < 2; pass++) {
      const src = new Uint8ClampedArray(d);
      for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        if (src[i + 3] > 8) continue;
        let rr = 0, gg = 0, bb2 = 0, n = 0;
        for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const xx = x + ox, yy = y + oy;
          if (xx < 0 || yy < 0 || xx >= W || yy >= Hh) continue;
          const j = (yy * W + xx) * 4;
          if (src[j + 3] > 8) { rr += src[j]; gg += src[j + 1]; bb2 += src[j + 2]; n++; }
        }
        if (n) { d[i] = rr / n; d[i + 1] = gg / n; d[i + 2] = bb2 / n; }
      }
    }
    ctx2.putImageData(im, 0, 0);
    tex2.needsUpdate = true;
    grp.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    leafM.dispose(); woodM.dispose();
  };
  // the leaf picture must be in before it can be photographed
  const ok = () => leafMap && leafMap.image && leafMap.image.width && (!barkMap || (barkMap.image && barkMap.image.width));
  if (ok()) draw();
  else { const t = setInterval(() => { if (!document.hidden && ok()) { clearInterval(t); draw(); } }, 100); }
  return res;
}

/* Instanced impostor cards for one template: two crossed quads, each showing one baked
   view, normals bent out like a soft dome so the sun lights one side of the crown. */
export function impostorForest(imp, points, { tint = 0.24, alphaTest = 0.42, color = 0xffffff, leaf = 'broadleaf' } = {}) {
  const W = imp.R * 2, H = imp.H;
  const parts = [];
  for (let f = 0; f < 2; f++) {
    const g = new THREE.PlaneGeometry(W, H, 1, 1);
    g.translate(0, H / 2 + (imp.y0 || 0), 0);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) + f) * 0.5);
    g.rotateY(f * Math.PI / 2);
    const p = g.attributes.position, nrm = g.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      const v = new THREE.Vector3(p.getX(i) / imp.R, 0.55 + (p.getY(i) / H) * 0.6, p.getZ(i) / imp.R).normalize();
      nrm.setXYZ(i, v.x, v.y, v.z);
    }
    parts.push(g);
  }
  const geo = mergeGeometries(parts);
  const mat = new THREE.MeshStandardMaterial({ map: imp.map, color, alphaTest, side: THREE.DoubleSide, roughness: 0.92, alphaToCoverage: true });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uSunDir = SHARED.uSunDir; sh.uniforms.uSunCol = SHARED.uSunCol;
    sh.uniforms.uSeason = SHARED.uSeason; sh.uniforms.uHour = SHARED.uHour;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vPlantH;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 ipos = vec3(0.0);
        #ifdef USE_INSTANCING
          ipos = instanceMatrix[3].xyz;
        #endif
        vPlantH = fract(sin(dot(floor(ipos.xz * 4.0 + 0.5), vec2(12.9898, 78.233))) * 43758.5453);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec3 uSunDir, uSunCol; varying float vPlantH;
        ${SEASON_GLSL}`)
      .replace('#include <alphatest_fragment>', `
        ${leaf === 'broadleaf' ? `{
          // the far wood loses its leaves too: the card is eaten away from the inside out
          float gone = uSeason.w * 0.7;
          if (gone > 0.0) diffuseColor.a *= smoothstep(gone - 0.08, gone + 0.08, seaNoise(vMapUv * 40.0 + vPlantH * 7.0) * 0.6 + seaNoise(vMapUv * 110.0) * 0.4);
        }` : ''}
        #include <alphatest_fragment>`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        diffuseColor.rgb = ${leaf === 'evergreen' ? 'seasonNeedle' : 'seasonLeaf'}(diffuseColor.rgb, vPlantH);
        {
          vec3 vdir = normalize(vViewPosition);
          vec3 sdir = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz);
          float back = pow(max(dot(vdir, sdir), 0.0), 4.0);
          totalEmissiveRadiance += diffuseColor.rgb * uSunCol * back * 0.3 * clamp(uSunDir.y * 4.0, 0.0, 1.0);
        }`);
  };
  mat.customProgramCacheKey = () => 'impostor-' + leaf;
  const m = scatterInstances(geo, mat, null, points, { castShadow: false, receiveShadow: true, detail: false, tint });
  m.userData.impostor = true;
  return m;
}

/* A mixed forest over a whole landscape, in distance bands from the eye: real trees close in
   (the nearest with shadows), impostors of the same trees beyond. species: [{ tpl, mat (a
   foliageMaterial), leafMap, leafColor, weight(x, z, y) → 0..1, s: [min, max] }].
   density(x, z) → 0..1. Returns a group. */
export function mixedForest({ heightFn, density, area, count, species, eye, nearR = 110, shadowR = 38, rng, sink = 0.08, skip = null, maxSlope = 1.3 }) {
  const group = new THREE.Group();
  // real trees no further out than the quality allows; impostors take over beyond
  nearR = Math.min(nearR, WORLDQ.treeNear); shadowR = Math.min(shadowR, nearR);
  const near = species.map(() => []), nearS = species.map(() => []), far = species.map(() => []);
  let n = 0;
  const wts = new Array(species.length);
  for (let tries = 0; tries < count * 14 && n < count; tries++) {
    const x = area.x + rng() * area.w, z = area.z + rng() * area.h;
    const d0 = density(x, z);
    if (d0 <= 0 || rng() > d0) continue;
    if (skip && skip(x, z)) continue;
    const y = heightFn(x, z);
    // no trees on cliffs: check the slope over a couple of metres
    const sl = Math.hypot(heightFn(x + 1.5, z) - heightFn(x - 1.5, z), heightFn(x, z + 1.5) - heightFn(x, z - 1.5)) / 3;
    if (sl > maxSlope) continue;
    let tot = 0;
    for (let i = 0; i < species.length; i++) { wts[i] = Math.max(0, species[i].weight(x, z, y)); tot += wts[i]; }
    if (tot <= 0) continue;
    let t = rng() * tot, k = 0;
    for (; k < species.length - 1; k++) { t -= wts[k]; if (t <= 0) break; }
    const sp = species[k];
    const [s0, s1] = sp.s || [0.75, 1.3];
    // trunks run on a metre under the ground, so on a slope the tree is set by its uphill side
    // only a little; the flare then meets the soil on the downhill side too
    const pt = { x, y: y - sink - sl * 0.25, z, ry: rng() * Math.PI * 2, s: s0 + rng() * (s1 - s0), sy: 0.88 + rng() * 0.3, rx: (rng() - 0.5) * 0.06, rz: (rng() - 0.5) * 0.06 };
    const d = Math.hypot(x - eye.x, z - eye.z);
    (d < shadowR ? nearS : d < nearR ? near : far)[k].push(pt);
    n++;
  }
  species.forEach((sp, k) => {
    if (nearS[k].length) group.add(forest(sp.tpl, sp.mat, nearS[k]));
    if (near[k].length) group.add(forest(sp.tpl, sp.mat, near[k], null, { shadow: false }));
    if (far[k].length) {
      const imp = bakeImpostor(sp.tpl, { leafMap: sp.leafMap, leafColor: sp.leafColor ?? 0xffffff, barkMap: tex('bark_albedo_slimshi.jpg'), key: sp.key });
      group.add(impostorForest(imp, far[k], { tint: 0.26, leaf: sp.tpl.kind === 'pine' ? 'evergreen' : 'broadleaf' }));
    }
  });
  group.userData.counts = { nearS: nearS.map((a) => a.length), near: near.map((a) => a.length), far: far.map((a) => a.length) };
  return group;
}

/* ---------- rock masses: sea stacks, headlands, islands ----------
   A closed mesh built on a cylindrical grid: the radius at each height comes from a ridged
   profile plus per-column noise, so the silhouette has buttresses, notches and an overhang
   or two instead of being a cone. The top is closed, the base is pushed below the sea bed,
   and a slight batter leans the whole mass. Material: triplanar rock with strata and a wet
   band, from groundMaterial. */
export function rockMass(seed = 1, { R = 8, H = 14, cols = 36, rows = 18, taper = 0.55, strata = 1.0, batter = 0.1, base = -4 } = {}) {
  const rng = seeded(seed * 97 + 11);
  const pos = [], idx = [];
  const phase = rng() * 6.283;
  const rng0 = rng();
  const rad = (t, a) => {
    const body = (1 - Math.pow(t, 1.3) * taper);
    const ribs = 1 + 0.17 * Math.sin(a * (3 + Math.floor(rng0 * 4)) + phase + t * 1.4)
      + 0.1 * Math.sin(a * 7 + phase * 2 - t * 2.2);
    const grain = 1 + ridged(Math.cos(a) * 1.7 + seed, Math.sin(a) * 1.7 + t * 2.6, 3, 2.1, 0.5, seed) * 0.22 - 0.1;
    // a notch cut into one flank, and a flare at the foot where the debris piles up
    const notch = 1 - 0.3 * Math.exp(-Math.pow((a - phase) / 0.5, 2)) * smooth(0.15, 0.7, t);
    const foot = 1 + 0.35 * Math.exp(-t * 6.0);
    return R * body * ribs * grain * notch * foot;
  };
  for (let j = 0; j <= rows; j++) {
    const t = j / rows;
    let y = base + (H - base) * Math.pow(t, 0.92);
    const lean = batter * H * t * t;
    for (let i = 0; i <= cols; i++) {
      const a = (i / cols) * Math.PI * 2;
      const r = Math.max(0.25, rad(t, a));
      // the summit is broken, not sawn: the top ring rises and falls round the rim
      const rim = t > 0.82 ? (t - 0.82) / 0.18 : 0;
      const jag = rim * H * 0.1 * (ridged(Math.cos(a) * 3.1 + seed * 2, Math.sin(a) * 3.1, 3, 2.1, 0.5, seed) - 0.35);
      pos.push(Math.cos(a) * r + lean, y + jag, Math.sin(a) * r);
    }
  }
  // the cap: a ring of vertices pulled to a rough point
  const capStart = (rows + 1) * (cols + 1);
  pos.push(batter * H + (rng() - 0.5) * R * 0.12, H + R * 0.16 * (0.4 + rng()), (rng() - 0.5) * R * 0.12);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const a = j * (cols + 1) + i, b = a + 1, c = a + cols + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  for (let i = 0; i < cols; i++) {
    const a = rows * (cols + 1) + i;
    idx.push(a, a + 1, capStart);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/* The material for sea stacks, cliffs and skerries: all rock, strata bands, a dark wet band
   at the waterline and barnacle-pale rock above it. */
export function cliffMaterial({ strata = 1.2, wet = 1.6, tint = [0.62, 0.62, 0.6], repeat = 0.11 } = {}) {
  return groundMaterial({
    grassTint: 0xb4b4ae, rockSlope: 0.02, wetBand: wet, repeat, macro: 0.6, strata, rockTop: 1e4,
    rockTint: tint, warm: [1.0, 0.98, 0.94], cool: [0.84, 0.88, 0.92]
  });
}

/* An island: a heightfield over a disc with a ridged crest, rock at the waterline and
   vegetation colour on top. One mesh, one material; `h(x, z)` is returned so callers can
   plant on it. */
export function islandMesh(seed = 1, { r = 60, h = 30, n = 40, material = null, grassFrom = 0.25 } = {}) {
  const rng = seeded(seed * 53 + 3);
  const ph = rng() * 6.283, ph2 = rng() * 6.283;
  const shape = (x, z) => {
    const d = Math.hypot(x, z) / r;
    if (d > 1.25) return -6;
    const a = Math.atan2(z, x);
    // the coastline wanders; two or three summits, not one cone
    const edge = 1 + 0.22 * Math.sin(a * 3 + ph) + 0.12 * Math.sin(a * 5 + ph2) + 0.07 * Math.sin(a * 9);
    const t = 1 - d / edge;
    if (t <= 0) return -6 * Math.min(1, (d / edge - 1) * 4);
    const ridge = ridged(x * 0.012 + seed, z * 0.012 - seed, 4, 2.1, 0.5, seed) ;
    const peaks = Math.pow(smooth(0, 0.85, t), 1.25);
    return h * peaks * (0.5 + ridge * 0.9) + eroded(x * 0.03, z * 0.03, 4, seed) * h * 0.1 - 1.5;
  };
  const geo = new THREE.PlaneGeometry(r * 2.6, r * 2.6, n, n);
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, shape(p.getX(i), p.getZ(i)));
  geo.computeVertexNormals();
  const mat = material || groundMaterial({
    rockSlope: 0.42, wetBand: 1.6, repeat: 0.1, rockBand: h * 0.22, rockTop: h * 0.8, macro: 0.8, strata: 0.5,
    grassTint: 0xdfe6c6, warm: [1.0, 0.98, 0.82], cool: [0.74, 0.84, 0.72]
  });
  const m = new THREE.Mesh(geo, mat);
  m.receiveShadow = true; m.castShadow = false;
  m.userData.heightFn = shape;
  return m;
}
