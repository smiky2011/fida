/* New methods: fly fishing on the stream, ice fishing through a drilled hole. They reuse
   the shared fight model and the feel/sound helpers from modes_slimshi.js. */

import { rodFor, rodPowerFor, rigFit } from './gear_slimshi.js';
import * as THREE from 'three';
import { clamp, lerp, damp, rand, pick, smooth, bus, V } from './core_slimshi.js';
import { createLeader, MAT } from './tackle_slimshi.js';
import { createRod } from './rod_slimshi.js';
import { buildReelSpecForTheme } from './reels_slimshi.js';
import { holdBase } from './body_slimshi.js';
import { flyReel, tubeLine, createFly, inlineReel, auger, tipUp, iceJig, springBobber } from './tackle2_slimshi.js';
import { SHARED } from './nature_slimshi.js';
const SHARED_TIME = SHARED.uTime;
import { createFight, fightFeel, baseRig, hookedModel, releaseHookedFish, yawDir, yawRight, keepWet, hookedPose, pumpInput, pumpTauLiftFor, underwaterFishVisibility, fightAnimParams, makeUnderwaterPipController, swingHoistPitchAdd } from './modes_slimshi.js';
import { createLine, createRodLine, hangRope } from './line_slimshi.js';
import { profile, rollBite, biteRate, lineFor, selfHook } from './profile_slimshi.js';
import { SPECIES } from './content_slimshi.js';
import { sfx, setContinuous, fightSfx, panFromWorld } from './audio_slimshi.js';
import { disposeTree } from './props_slimshi.js';
import { customCutoutAlphaTex } from './customtex_slimshi.js';
import { castAim } from './castaim_slimshi.js';

const UP = new THREE.Vector3(0, 1, 0);
/* how far a fly fisher's line hand travels in one strip (an arm's length, near enough) */
const STRIP_LEN = 0.42;
const W = Array.from({ length: 32 }, () => new THREE.Vector3());
const WQ = new THREE.Quaternion();          // scratch for the frame clamp
/* Traveling U-loop nose radius: tight sweet-spot ~0.28 m, open/late ~0.52 m */
const FLY_LOOP_R_MIN = 0.28;
const FLY_LOOP_R_MAX = 0.52;

/* Selectable first-person hold & slack presets for fly and ice fishing:
   - profile.settings.flyHold:  'natural' (default, lower-right comfort zone) | 'compact' | 'classic'
   - profile.settings.flySlack: 'catenary' (default, strip-responsive 16-pt catenary) | 'deep' | 'tight'
   - profile.settings.iceHold:  'natural' (default, raised right-angled clear of hint UI) | 'high' | 'classic' */
export const FLY_HOLD_MODES = {
  natural: { right: 0.145, up: -0.105, fwd: 0.16, readyPitch: 0.27, driftPitch: 0.09, readyYaw: -0.09 },
  compact: { right: 0.175, up: -0.125, fwd: 0.19, readyPitch: 0.24, driftPitch: 0.07, readyYaw: -0.11 },
  classic: { right: 0.04,  up: -0.03,  fwd: 0.05, readyPitch: 0.35, driftPitch: 0.0,  readyYaw: 0.0 }
};
export const FLY_SLACK_MODES = {
  catenary: { baseExtra: 0.15, stripGain: 0.68, maxExtra: 1.75, sideDrape: 0.19 },
  deep:     { baseExtra: 0.68, stripGain: 0.88, maxExtra: 2.30, sideDrape: 0.22 },
  tight:    { baseExtra: 0.07, stripGain: 0.32, maxExtra: 0.75, sideDrape: 0.14 }
};
export const ICE_HOLD_MODES = {
  natural: { sitBack: 0.78, sitY: -0.56, camPitch: -0.245, camYaw: -0.025, right: 0.035, up: -0.008, fwd: 0.06, tipHoverY: 0.45 },
  high:    { sitBack: 0.80, sitY: -0.54, camPitch: -0.225, camYaw: -0.025, right: 0.045, up: 0.035,  fwd: 0.05, tipHoverY: 0.50 },
  classic: { sitBack: 0.62, sitY: -0.62, camPitch: -0.16,  camYaw: -0.09,  right: 0.06,  up: 0.025,  fwd: 0.0,  tipHoverY: 0.18 }
};

/* ---------- 飞蝇钓 ---------- */

export function createFlyMode(game) {
  if (profile && profile.settings) {
    if (!profile.settings.flyHold) profile.settings.flyHold = 'natural';
    if (!profile.settings.flySlack) profile.settings.flySlack = 'catenary';
  }
  const R = baseRig(game);
  const { scene, spot, fx, water } = game;
  const flyActionId = 'L';
  const reel = flyReel(buildReelSpecForTheme({ kind: 'fly' }, flyActionId, { lineColor: 0xd8dfc0 }));
  const rod = createRod({ ...rodFor('fly', { length: 2.75, butt: 0.0095, tip: 0.0012, guides: 10, reel, handle: 0.17, stiffness: 1.0, tipColor: 0x2a3a2a, blankColor: 0x2c3424, decal: 'FIDA FLY', decalSub: '9 ft  #5', decalBg: '#26301f', lineColor: 0xd8dfc0 }), actionId: flyActionId });
  const N = 44;
  const tube = tubeLine(N, 0.0012, 0xd8dfc0);      // a #5 floater is about 1.1 mm: an olive-cream line, not neon
  // 16-point physical catenary slack loop under the reel & stripping guide (+ 4 guide blend points)
  const SLACK_N = 16, SLACK_TUBE_N = 20;
  const slackPts = Array.from({ length: SLACK_N }, () => new THREE.Vector3());
  const slackSmooth = Array.from({ length: SLACK_N }, () => new THREE.Vector3());
  const slackTubePts = Array.from({ length: SLACK_TUBE_N }, () => new THREE.Vector3());
  const slackTube = tubeLine(SLACK_TUBE_N, 0.00108, 0xd8dfc0);
  slackTube.mesh.traverse((o) => { if (o.isMesh || o.isLine) o.layers.set(1); });
  const leader = createLeader(0xe8f0e8, 0.55);
  const fly = createFly(profile.fly || 'dry');

  /* 3D Silk Luminous Cast Trail + Rod-Tip Sweet-Spot Breathing Halo + Drift Micro-Meniscus:
     Gives complete beginners zero-barrier visual intuition for the 10-to-2 false-cast rhythm,
     drag-free stream drift tracking, and trout surface-sip strike timing. */
  const TRAIL_ROWS = 7;
  const trailHist = Array.from({ length: TRAIL_ROWS }, () => Array.from({ length: N }, () => new THREE.Vector3()));
  let trailPrimed = false;
  const silkGeo = new THREE.BufferGeometry();
  const silkPosArr = new Float32Array(TRAIL_ROWS * N * 3);
  const silkUvArr = new Float32Array(TRAIL_ROWS * N * 2);
  const silkIdx = [];
  for (let r = 0; r < TRAIL_ROWS; r++) {
    for (let i = 0; i < N; i++) {
      const vi = r * N + i;
      silkUvArr[vi * 2] = i / (N - 1);
      silkUvArr[vi * 2 + 1] = r / (TRAIL_ROWS - 1);
      if (r < TRAIL_ROWS - 1 && i < N - 1) {
        const a = vi, b2 = vi + 1, c2 = vi + N, d2 = vi + N + 1;
        silkIdx.push(a, c2, b2, b2, c2, d2);
      }
    }
  }
  silkGeo.setAttribute('position', new THREE.BufferAttribute(silkPosArr, 3));
  silkGeo.setAttribute('uv', new THREE.BufferAttribute(silkUvArr, 2));
  silkGeo.setIndex(silkIdx);
  const silkMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: SHARED_TIME,
      uAlpha: { value: 0 },
      uSweet: { value: 0 },
      uOver: { value: 0 },
      uShoot: { value: 0 }
    },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform float uTime, uAlpha, uSweet, uOver, uShoot;
      varying vec2 vUv;
      void main() {
        float along = smoothstep(0.0, 0.09, vUv.x) * (1.0 - 0.32 * smoothstep(0.88, 1.0, vUv.x));
        float across = pow(max(0.0, 1.0 - vUv.y), 1.65);
        float core = exp(-vUv.y * 5.2);
        // Subtle silk-thread wave flowing from rod tip toward the unrolling loop
        float wave = 0.84 + 0.16 * sin(vUv.x * 16.0 - uTime * 7.5);
        vec3 baseCol = vec3(0.68, 0.82, 0.80);
        vec3 emeraldGold = mix(vec3(0.28, 0.88, 0.62), vec3(0.96, 0.84, 0.38), smoothstep(0.22, 0.88, vUv.x + 0.12 * sin(uTime * 6.0)));
        vec3 col = mix(baseCol, emeraldGold, clamp(uSweet + uShoot * 0.75, 0.0, 1.0));
        col = mix(col, vec3(0.82, 0.46, 0.26), uOver * 0.75);
        float a = uAlpha * along * (across * 0.22 + core * (0.16 + 0.24 * max(uSweet, uShoot))) * wave * (1.0 - uOver * 0.35);
        gl_FragColor = vec4(col * a, a);
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending
  });
  const silkRibbon = new THREE.Mesh(silkGeo, silkMat);
  silkRibbon.frustumCulled = false;
  silkRibbon.renderOrder = 4;
  silkRibbon.visible = false;
  silkRibbon.userData.noAO = true;

  const tipHaloMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: SHARED_TIME,
      uAlpha: { value: 0 },
      uProg: { value: 0 },
      uSweet: { value: 0 },
      uOver: { value: 0 }
    },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform float uTime, uAlpha, uProg, uSweet, uOver;
      varying vec2 vUv;
      void main() {
        vec2 d = vUv - 0.5;
        float r = length(d) * 2.0;
        if (r > 1.0) discard;
        float breath = 1.0 + 0.08 * sin(uTime * 11.0) * uSweet;
        // Contracting outer cadence ring meets the inner sweet-spot ring at uProg -> 0.90
        float outerR = mix(0.82, 0.38, clamp(uProg / 0.92, 0.0, 1.0)) * breath;
        float outerRing = exp(-pow((r - outerR) / 0.055, 2.0)) * (0.35 + 0.55 * uSweet);
        float innerRing = exp(-pow((r - 0.38 * breath) / 0.065, 2.0)) * (0.25 + 0.75 * uSweet);
        float coreGlow = exp(-r * r * 9.5) * (0.22 + 0.58 * uSweet);
        vec3 col = mix(vec3(0.68, 0.85, 0.82), mix(vec3(0.30, 0.92, 0.64), vec3(0.98, 0.86, 0.40), 0.45 + 0.35 * sin(uTime * 8.0)), uSweet);
        col = mix(col, vec3(0.85, 0.45, 0.25), uOver * 0.8);
        float a = uAlpha * (outerRing + innerRing + coreGlow) * (1.0 - smoothstep(0.86, 1.0, r)) * (1.0 - uOver * 0.4);
        gl_FragColor = vec4(col * a, a);
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending
  });
  const tipHalo = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.22), tipHaloMat);
  tipHalo.frustumCulled = false;
  tipHalo.renderOrder = 5;
  tipHalo.visible = false;
  tipHalo.userData.noAO = true;

  const meniscusMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: SHARED_TIME,
      uAlpha: { value: 0 },
      uDrag: { value: 0 },
      uPreRise: { value: 0 },
      uSip: { value: 0 },
      uSipProg: { value: 0 }
    },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      varying vec3 vWorld;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */`
      uniform float uTime, uAlpha, uDrag, uPreRise, uSip, uSipProg;
      varying vec2 vUv;
      varying vec3 vWorld;
      void main() {
        vec2 d = (vUv - 0.5) * 0.72; // physical metres across the 0.72 m water patch
        float r = length(d);
        if (r > 0.35) discard;
        float camDist = distance(cameraPosition, vWorld);
        // Close-up PIP (< 0.85 m) shows only the true 2.2 cm hackle surface-tension dimple;
        // stream view smoothly adds a delicate sunlit water-film finder ring for instant tracking.
        float farView = smoothstep(0.75, 2.6, camDist);
        float dimple = exp(-pow((r - 0.022) / 0.006, 2.0)) * 0.36;
        float finderR = mix(0.055, 0.135, smoothstep(2.0, 14.0, camDist)) * (1.0 + 0.05 * sin(uTime * 4.2));
        float finder = exp(-pow((r - finderR) / (0.011 + 0.006 * farView), 2.0)) * farView * (0.44 + 0.18 * uPreRise);
        float preShadow = exp(-pow((r - (0.045 + 0.02 * sin(uTime * 9.0))) / 0.014, 2.0)) * uPreRise * 0.35;

        // Trout surface-sip concentric ripples & strike-now pulse
        float r1 = mix(0.025, 0.29, pow(clamp(uSipProg, 0.0, 1.0), 0.72));
        float r2 = mix(0.015, 0.19, pow(clamp(uSipProg * 1.15 - 0.12, 0.0, 1.0), 0.78));
        float sipWave = (exp(-pow((r - r1) / 0.014, 2.0)) * (1.0 - uSipProg * 0.65)
                       + exp(-pow((r - r2) / 0.012, 2.0)) * (1.0 - uSipProg * 0.45)) * uSip * 0.92;
        float strikeRing = exp(-pow((r - (0.085 + 0.025 * sin(uTime * 18.0))) / 0.016, 2.0)) * uSip * farView * 0.85;

        vec3 cleanCol = mix(vec3(0.76, 0.95, 0.88), vec3(0.98, 0.72, 0.30), clamp(uDrag * 1.4, 0.0, 1.0));
        vec3 sipCol = mix(vec3(0.45, 0.98, 0.76), vec3(1.0, 0.90, 0.46), 0.5 + 0.5 * sin(uTime * 16.0));
        vec3 col = mix(cleanCol, sipCol, clamp(uSip * 0.85, 0.0, 1.0));
        float a = uAlpha * clamp(dimple + finder + preShadow + sipWave + strikeRing, 0.0, 0.95) * (1.0 - smoothstep(0.30, 0.35, r));
        gl_FragColor = vec4(col * a, a);
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending
  });
  const flyMeniscus = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), meniscusMat);
  flyMeniscus.rotation.x = -Math.PI / 2;
  flyMeniscus.scale.setScalar(0.72);
  flyMeniscus.frustumCulled = false;
  flyMeniscus.renderOrder = 3;
  flyMeniscus.visible = false;
  flyMeniscus.userData.noAO = true;

  scene.add(rod.group, tube.mesh, slackTube.mesh, leader.mesh, fly, silkRibbon, tipHalo, flyMeniscus);
  R.parts = [rod.group, tube.mesh, slackTube.mesh, leader.mesh, fly, silkRibbon, tipHalo, flyMeniscus];
  /* 指哪抛哪: shared landing reticle (built once; compiled by warmup via R.parts) + scratch */
  const AIM = castAim(game);
  R.parts.push(AIM.group);
  const flyAimDir = new THREE.Vector3(), flyAimTo = new THREE.Vector3();
  R.rod = rod; R.line = { vib: 0 };
  // the line from the reel, through the catenary slack loop (or line hand), up the guides to the tip-top
  const rodLine = createRodLine(rod, game, { color: 0xd8dfc0 });
  R.rodLine = rodLine;
  R.slackPts = slackPts;
  R.holdModes = FLY_HOLD_MODES;
  R.slackModes = FLY_SLACK_MODES;
  const cam = game.camera;
  const p = Array.from({ length: N }, () => new THREE.Vector3());
  const q = Array.from({ length: N }, () => new THREE.Vector3());
  R.ropePts = p;                      // the fly line itself, for the probes
  R.L = 4; R.Lmax = 24;
  R.pitch = 0.28; R.yaw = 0;
  R.flyPos = new THREE.Vector3();
  R.drag = 0; R.mendT = 0; R.dragMode = 0;
  R.loopR = 0.40; R.mendAmp = 0; R.mendWaveS = 0;
  R.mendAxis = new THREE.Vector3(1, 0, 0);
  R.tension = 0;
  R.stripPool = 0; R.slackExtra = 0.002;
  const slackDown = new THREE.Vector3(0, -1, 0);
  const slackSway = new THREE.Vector3(), prevButt = new THREE.Vector3();
  let buttPrimed = false, lastRippleT = 0;

  const getFlyHold = () => FLY_HOLD_MODES[(profile && profile.settings && profile.settings.flyHold) || 'natural'] || FLY_HOLD_MODES.natural;
  const getFlySlack = () => FLY_SLACK_MODES[(profile && profile.settings && profile.settings.flySlack) || 'catenary'] || FLY_SLACK_MODES.catenary;

  function tintRodLineIvory() {
    const geo = rodLine.mesh && rodLine.mesh.geometry;
    if (!geo || !geo.attributes.color) return;
    const colArr = geo.attributes.color.array;
    const cnt = geo.drawRange && Number.isFinite(geo.drawRange.count) ? Math.min(colArr.length / 3, geo.drawRange.count) : (rodLine.path ? rodLine.path.length : 0);
    for (let i = 0; i < cnt; i++) {
      colArr[i * 3] = 0.96; colArr[i * 3 + 1] = 0.97; colArr[i * 3 + 2] = 0.92;
    }
    geo.attributes.color.needsUpdate = true;
  }

  /* Upgrade the reel-to-stripping-guide line path: collapses 100% taut onto the straight chord
     from the fly-reel spool exit through every snake guide when reeling (`R.slackExtra < 0.012`),
     and forms a modest 16-sample physical hand-haul catenary during active aerial false-casting. */
  const origRodLineUpdate = rodLine.update;
  rodLine.update = () => {
    const handsOn = !!(game.arms && game.arms.right && game.arms.right.group && game.arms.right.group.visible);
    if (handsOn) {
      slackTube.mesh.visible = false;
      origRodLineUpdate();
      tintRodLineIvory();
      return;
    }
    rod.lineVia = null;
    rod.lineVia2 = null;
    origRodLineUpdate();
    const g0 = rod.guidePoints && rod.guidePoints[0];
    if (!g0 || !rodLine.path || rodLine.path.length < 2) {
      slackTube.mesh.visible = false;
      tintRodLineIvory();
      return;
    }
    const ex = rodLine.exit;
    const extra = R.slackExtra != null ? R.slackExtra : 0.002;
    if (extra < 0.012) {
      // Collapse flush onto the straight chord ex -> g0 and hide dangling slackTube:
      // fly line runs 100% taut from the fly-reel spool exit straight through every snake guide!
      for (let i = 0; i < SLACK_N; i++) slackPts[i].lerpVectors(ex, g0, i / (SLACK_N - 1));
      slackTube.mesh.visible = false;
      tintRodLineIvory();
      return;
    }
    const chord = ex.distanceTo(g0);
    const smCfg = getFlySlack();
    const loopLen = Math.max(chord * 1.004, chord + extra);
    const fw = W[18].set(-Math.sin(game.camYaw), 0, -Math.cos(game.camYaw));
    const rt = W[22].set(Math.cos(game.camYaw), 0, -Math.sin(game.camYaw));
    const pullBack = (R.pullS || 0) * 0.42;
    const drape = smCfg.sideDrape || 0.19;
    // Slight inward drape toward the stripping-hand side opens the hanging catenary in 3D view
    // so foreshortening along the blank never pinches it into a narrow V.
    slackDown.set(
      slackSway.x - fw.x * pullBack - rt.x * drape + Math.sin((R.t || 0) * 1.6) * 0.022,
      -1,
      slackSway.z - fw.z * pullBack - rt.z * drape + Math.cos((R.t || 0) * 1.3) * 0.022
    ).normalize();
    hangRope(ex, g0, loopLen, slackDown, slackPts, 0, SLACK_N - 1);

    // Keep interior catenary samples clear of the cork/blank underside and softly drape onto water/bank
    let touchedSurface = false;
    const gside = W[19].set(0, -1, 0).addScaledVector(rod.axis, rod.axis.y);
    if (gside.lengthSq() < 1e-6) gside.set(0, -1, 0); else gside.normalize();
    const s0 = -(rod.handleLen || 0.17) - 0.03;
    for (let i = 1; i < SLACK_N - 1; i++) {
      const pt = slackPts[i];
      // Clear cork grip & rod axis
      const rel = W[20].subVectors(pt, rod.base);
      const st = clamp(rel.dot(rod.axis), s0, rod.length * 0.45);
      const onAxis = W[21].copy(rod.base).addScaledVector(rod.axis, st);
      const clearR = (rod.surfaceR ? rod.surfaceR(Math.max(0, st)) : 0.014) + 0.005;
      const dBlank = pt.distanceTo(onAxis);
      if (dBlank < clearR) {
        if (dBlank < 1e-5) pt.copy(onAxis).addScaledVector(gside, clearR);
        else pt.sub(onAxis).multiplyScalar(clearR / dBlank).add(onAxis);
      }
      // Surface-tension water film contact & gentle downstream drift
      const wy = water ? water.heightAt(pt.x, pt.z, game.time) : -99;
      const gy = spot && spot.heightFn ? spot.heightFn(pt.x, pt.z) : -99;
      if (gy < wy - 0.01) {
        const filmY = wy + 0.0022;
        const hAbove = pt.y - filmY;
        if (hAbove < 0.032) {
          touchedSurface = true;
          const dip = Math.max(0, -hAbove);
          const wetW = clamp(dip / 0.09, 0, 1) * Math.sin(Math.PI * i / (SLACK_N - 1));
          if (wetW > 0.01 && spot && spot.flowAt) {
            const fl = spot.flowAt(pt.x, pt.z);
            const driftAmt = (0.065 + Math.min(0.16, dip * 0.35)) * wetW;
            const rip = Math.sin((R.t || 0) * 2.7 + i * 0.55) * 0.009 * wetW;
            pt.x += fl.x * driftAmt - fl.y * rip;
            pt.z += fl.y * driftAmt + fl.x * rip;
            if (dip > 0.025 && (R.t || 0) - lastRippleT > 0.55 && water.addRipple) {
              lastRippleT = R.t || 0;
              water.addRipple(pt.x, pt.z, 0.05);
            }
          }
          const wy2 = water ? water.heightAt(pt.x, pt.z, game.time) + 0.0022 : filmY;
          const h2 = pt.y - wy2;
          // C1 exponential meniscus blend: zero sharp corner where line meets water surface
          pt.y = wy2 + 0.016 * Math.log1p(Math.exp(clamp(h2, -0.4, 0.08) / 0.016));
        }
      } else {
        const gTop = gy + 0.012;
        const hG = pt.y - gTop;
        if (hG < 0.026) {
          touchedSurface = true;
          pt.y = gTop + 0.014 * Math.log1p(Math.exp(clamp(hG, -0.4, 0.07) / 0.014));
        }
      }
    }
    if (touchedSurface) {
      for (let i = 0; i < SLACK_N; i++) slackSmooth[i].copy(slackPts[i]);
      for (let i = 1; i < SLACK_N - 1; i++) {
        slackPts[i].x = slackSmooth[i].x * 0.72 + (slackSmooth[i - 1].x + slackSmooth[i + 1].x) * 0.14;
        slackPts[i].z = slackSmooth[i].z * 0.72 + (slackSmooth[i - 1].z + slackSmooth[i + 1].z) * 0.14;
        const midY = slackSmooth[i].y * 0.76 + (slackSmooth[i - 1].y + slackSmooth[i + 1].y) * 0.12;
        const floorY = Math.max(
          water ? water.heightAt(slackPts[i].x, slackPts[i].z, game.time) + 0.002 : -99,
          spot && spot.heightFn ? spot.heightFn(slackPts[i].x, slackPts[i].z) + 0.012 : -99
        );
        slackPts[i].y = Math.max(floorY, midY);
      }
    }

    // Feed 3D slack tube: 0..15 = full-thickness catenary, 16..19 = seamless taper up first guides
    for (let i = 0; i < SLACK_N; i++) slackTubePts[i].copy(slackPts[i]);
    const gps = rod.guidePoints;
    for (let k = 0; k < SLACK_TUBE_N - SLACK_N; k++) {
      const gi = Math.min(gps.length - 1, k + 1);
      slackTubePts[SLACK_N + k].copy(gps[gi]);
    }
    slackTube.mesh.visible = rod.group.visible && game.state !== 'idle';
    slackTube.set(slackTubePts, cam.position);

    // Splice the 16-point catenary into rodLine.path & geometry so guide line + probes see the true curve
    const oldPath = rodLine.path;
    let g0Idx = 1;
    let bestD = 1e9;
    for (let i = 1; i < oldPath.length; i++) {
      const d = oldPath[i].distanceToSquared(g0);
      if (d < bestD) { bestD = d; g0Idx = i; if (d < 1e-8) break; }
    }
    const tailLen = Math.max(0, oldPath.length - (g0Idx + 1));
    const total = Math.min(480, SLACK_N + tailLen);
    const geo = rodLine.mesh.geometry;
    const posArr = geo.attributes.position.array;
    const colArr = geo.attributes.color.array;
    const newPath = [];
    for (let i = 0; i < total; i++) {
      const src = i < SLACK_N ? slackPts[i] : oldPath[g0Idx + 1 + (i - SLACK_N)];
      newPath.push(src.clone());
      posArr[i * 3] = src.x; posArr[i * 3 + 1] = src.y; posArr[i * 3 + 2] = src.z;
      // Uniform warm ivory-cream tint so the monochrome #5 PVC fly line matches tubeLine
      colArr[i * 3] = 0.96; colArr[i * 3 + 1] = 0.97; colArr[i * 3 + 2] = 0.92;
    }
    geo.setDrawRange(0, total);
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
    rodLine.path = newPath;
  };
  rodLine.mesh.onBeforeRender = () => rodLine.update();

  function butt() {
    const out = holdBase(cam, game.camYaw, rod.kind, V[13], { lead: R.fight ? R.fight.close || 0 : 0 });
    const handsOn = !!(game.arms && game.arms.right && game.arms.right.group && game.arms.right.group.visible);
    if (!handsOn) {
      const hm = getFlyHold();
      // Tuck cork grip & fly reel into the lower-right comfort zone during ready/drift, easing
      // smoothly during casting strokes and fights so nothing blocks the stream center.
      const restW = (R.state === 'ready' || R.state === 'drift') ? 1.0 : R.state === 'settle' ? 0.82 : 0.45;
      R.holdBlend = R.holdBlend == null ? restW : R.holdBlend + (restW - R.holdBlend) * 0.16;
      const k = R.holdBlend;
      const cR = W[22].set(1, 0, 0).applyQuaternion(cam.quaternion);
      const cU = W[23].set(0, 1, 0).applyQuaternion(cam.quaternion);
      const cF = W[17].set(0, 0, -1).applyQuaternion(cam.quaternion);
      out.addScaledVector(cR, hm.right * k).addScaledVector(cU, hm.up * k).addScaledVector(cF, hm.fwd * k);
    }
    return out;
  }

  /* the line at rest: down from the tip to the water, then lying out in front */
  function resetRope(tip) {
    const seg = R.L / (N - 1);
    const fwd = yawDir(R.yaw, 0, W[0]);
    let x = 0, y = tip.y;
    for (let i = 0; i < N; i++) {
      p[i].copy(tip).addScaledVector(fwd, x); p[i].y = y;
      const wy = water.heightAt(p[i].x, p[i].z, game.time);
      if (y - seg * 0.8 > wy) { y -= seg * 0.8; x += seg * 0.6; } else { y = wy; x += seg * 0.95; }
      q[i].copy(p[i]);
    }
    R.ropeInit = true;
  }

  /* one verlet step; gravity is light while casting (air holds the line up) */
  function stepRope(dt, tip, endPin, { g = 9.8, airDrag = 0.985, flow = false } = {}) {
    const seg = R.L / (N - 1);
    const gg = g * dt * dt;
    for (let i = 1; i < N; i++) {
      if (i === N - 1 && endPin) continue;
      const v = W[1].subVectors(p[i], q[i]);
      const wy = water.heightAt(p[i].x, p[i].z, game.time);
      const wet = p[i].y <= wy + 0.004;
      if (wet) {
        // floating line: its velocity relaxes toward the current under it
        v.y = 0;
        if (flow && spot.flowAt && spot.heightFn(p[i].x, p[i].z) < wy - 0.03) {
          const f = spot.flowAt(p[i].x, p[i].z);
          /* Parabolic Poiseuille/channel shear: mid-stream (fast) water drags the
             floating belly downstream harder than bankside water, bowing a downstream U. */
          const fSpd = Math.hypot(f.x, f.y);
          const shear = 0.30 + 0.58 * clamp(fSpd / 1.15, 0, 1);
          v.multiplyScalar(0.78);
          v.x += f.x * dt * shear;
          v.z += f.y * dt * shear;
        }
        else v.multiplyScalar(0.6);
      } else v.multiplyScalar(airDrag);
      q[i].copy(p[i]);
      p[i].add(v);
      p[i].y -= wet ? 0 : gg;
      if (p[i].y < wy) p[i].y = wy;          // fly line floats
      const gy = spot.heightFn(p[i].x, p[i].z);
      if (p[i].y < gy + 0.02) p[i].y = gy + 0.02;
    }
    p[0].copy(rod.tipRing || tip); if (endPin) p[N - 1].copy(endPin);
    for (let k = 0; k < 12; k++) {
      for (let i = 0; i < N - 1; i++) {
        const d = W[2].subVectors(p[i + 1], p[i]);
        const len = d.length() || 1e-6;
        if (len <= seg) continue;
        const diff = (len - seg) / len;
        const wa = i === 0 ? 0 : 0.5, wb = (i + 1 === N - 1 && endPin) ? 0 : 0.5;
        const s = wa + wb || 1;
        p[i].addScaledVector(d, diff * (wa / s));
        p[i + 1].addScaledVector(d, -diff * (wb / s));
      }
      p[0].copy(rod.tipRing || tip); if (endPin) p[N - 1].copy(endPin);
    }
    // the bank has the last word: a line pulled tight across it lies on it, not through it;
    // soften the air-to-water / bank transition so a floating fly line meets the film tangentially
    for (let i = 1; i < N - 1; i++) {
      const wy = water.heightAt(p[i].x, p[i].z, game.time);
      const gy = spot.heightFn(p[i].x, p[i].z);
      const surf = Math.max(wy, gy + 0.02);
      if (p[i].y < surf) p[i].y = surf;
    }
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 1; i < N - 1; i++) {
        const wy = water.heightAt(p[i].x, p[i].z, game.time);
        const gy = spot.heightFn(p[i].x, p[i].z);
        const surf = Math.max(wy, gy + 0.02);
        if (p[i].y < surf + 0.08 && (p[i - 1].y > surf + 0.015 || p[i + 1].y > surf + 0.015)) {
          p[i].x = p[i].x * 0.7 + (p[i - 1].x + p[i + 1].x) * 0.15;
          p[i].z = p[i].z * 0.7 + (p[i - 1].z + p[i + 1].z) * 0.15;
          p[i].y = Math.max(surf, p[i].y * 0.64 + (p[i - 1].y + p[i + 1].y) * 0.18);
        }
      }
    }
    tube.set(p, cam.position);
  }

  const fwdDir = () => yawDir(R.yaw, 0, W[3]);

  R.reset = () => {
    R.headDir = null; R.headPitch = 0; R.mouthPos = null; R.roll = 0; R.rollSide = 0;
    if (R.rise && R.rise.model) releaseHookedFish(game, R.rise.model);
    R.state = 'ready'; R.L = 1.65; R.casts = 0; R.loopH = 0.6; R.loopR = 0.40; R.shoot = 0; R.ropeInit = false;
    R.mendAmp = 0; R.mendWaveS = 0; R.mendT = 0;
    R.rise = null; R.dragMode = 0; R.stripPool = 0; R.slackExtra = 0.002; R.sweetSpot = 0; R.inSweetSpot = false; R.risePulse = 0;
    R._retrievePull = 0; R._sweetCued = false; trailPrimed = false; buttPrimed = false;
    silkRibbon.visible = false; tipHalo.visible = false; flyMeniscus.visible = false;
    bus.emit('fly-meter', null);
    bus.emit('hint', 'flyReady');
  };

  function grade(text) { bus.emit('cast-grade', text); }

  /* ---------- the casting loop ----------
     A fly cast is a loop that rolls out: the rod leg lies straight from the tip to the loop
     front, the fly leg runs back the other way, parallel and offset by the loop height. The
     front travels from the tip to full length; each point of line blends toward that shape,
     so the line peels off the water, rolls over and straightens. dir = -1 back, +1 forward. */
  function startStroke(kind) {
    if (!['back', 'fwd'].includes(R.state)) trailPrimed = false;
    if (kind === 'back' && R.L < 5.5) R.L = 5.5;
    R.state = kind; R.strokeT = 0; R.overT = 0; R.dropped = false;
    if (kind === 'back') { R.loopH = R.loopH || 0.6; R._sweetCued = false; }
    R.strokeLen = 0.32 + R.L * 0.03;
    sfx.whoosh(0.3 + R.L / 40);
    R.swish = 1;
  }
  function loop(dt, dir) {
    R.strokeT += dt;
    const u = clamp(R.strokeT / R.strokeLen, 0, 1);
    if (u >= 1) R.overT += dt;
    const tip = rod.tipPos;
    const fwd = fwdDir();
    // the rod leg aims a little up behind on the back cast and level in front on the forward cast
    const lift = dir < 0 ? 0.22 : -0.03;
    const legDir = W[4].copy(fwd).multiplyScalar(dir * Math.cos(lift)).addScaledVector(UP, Math.sin(lift)).normalize();
    // Unit offset in the loop plane (perpendicular to the rod leg). Backcast: fly leg below;
    // forward delivery: fly (upper) leg rolls over the stationary rod (lower) leg.
    const offHat = W[5].copy(UP).addScaledVector(legDir, -legDir.y);
    if (offHat.lengthSq() < 1e-8) offHat.set(0, 1, 0); else offHat.normalize();
    if (dir < 0) offHat.multiplyScalar(-1);
    /* True traveling U-loop nose radius: 0.28–0.52 m. Sweet-spot timing tightens the
       rolling 鞭梢环; late/open casts keep a fat loop. Unrolling itself conserves
       momentum by shrinking the nose as fly-leg mass peels onto the rod leg. */
    const gradeR = R.lastGrade === 'great' ? FLY_LOOP_R_MIN
      : R.lastGrade === 'good' ? 0.36
      : R.lastGrade === 'late' ? 0.48
      : R.lastGrade === 'early' ? 0.42
      : R.lastGrade === 'drop' ? FLY_LOOP_R_MAX
      : clamp((R.loopR || (R.loopH || 0.6) * 0.5), FLY_LOOP_R_MIN, FLY_LOOP_R_MAX);
    const unrollTight = dir > 0
      ? (0.16 + (R.lastGrade === 'great' ? 0.12 : R.lastGrade === 'good' ? 0.06 : 0))
      : 0.05;
    const r = clamp(gradeR * (1 - unrollTight * u), FLY_LOOP_R_MIN, FLY_LOOP_R_MAX);
    R.loopR = r;
    R.loopH = r * 2;
    const front = u * R.L;
    const turn = Math.PI * r;
    for (let i = 1; i < N; i++) {
      const sArc = (i / (N - 1)) * R.L;
      const tgt = W[6];
      if (sArc <= front) {
        tgt.copy(tip).addScaledVector(legDir, sArc);
      } else {
        const over = sArc - front;
        if (over < turn) {
          const a = over / r;
          tgt.copy(tip).addScaledVector(legDir, front + Math.sin(a) * r).addScaledVector(offHat, r * (1 - Math.cos(a)));
        } else {
          tgt.copy(tip).addScaledVector(legDir, front - (over - turn)).addScaledVector(offHat, r * 2);
        }
      }
      // held too long behind: the straight line sags
      if (u >= 1 && dir < 0) tgt.y -= Math.min(R.overT, 1.5) ** 2 * 1.2 * (i / (N - 1));
      // Forward delivery: leader + dry fly stay slightly elevated until the traveling
      // nose reaches them, so they land last (轻落水面) instead of slapping as a parabola.
      if (dir > 0 && sArc > R.L * 0.88) {
        const tail = (sArc / R.L - 0.88) / 0.12;
        if (sArc > front + turn * 0.35 || u < 0.94) tgt.y += (0.09 + r * 0.16) * (1 - u) * tail;
      }
      // Traveling-wave stiffness: rod leg already laid (stiff), nose follows, fly leg lags
      const inRod = sArc <= front;
      const inNose = !inRod && sArc <= front + turn;
      const k = inRod ? 26 : inNose ? 16 : 7.4;
      q[i].copy(p[i]);
      p[i].lerp(tgt, 1 - Math.exp(-k * dt));
      const wy = water.heightAt(p[i].x, p[i].z, game.time);
      if (p[i].y < wy) p[i].y = wy;
    }
    p[0].copy(rod.tipRing || tip);
    tube.set(p, cam.position);
    const sweetRaw = dir < 0
      ? (u < 0.72 ? 0 : R.overT < 0.35 ? smooth(0.72, 0.94, u) : clamp(1 - (R.overT - 0.35) / 0.25, 0, 1))
      : 0;
    R.sweetSpot = sweetRaw;
    R.inSweetSpot = dir < 0 && u >= 0.75 && R.overT < 0.35;
    if (dir < 0 && u >= 0.88 && R.overT < 0.15 && !R._sweetCued) {
      R._sweetCued = true;
      if (sfx.flySweet) sfx.flySweet(0.45 + R.L / 42);
    }
    bus.emit('fly-meter', { dir, u, over: R.overT, sweet: sweetRaw, sweetSpot: R.inSweetSpot });
    return u;
  }

  R.update = (dt, inp) => {
    R.t += dt;
    R.rod.tremble = 0; R.line.vib = 0;
    const hm = getFlyHold();
    // a copy: V[13] is a shared scratch vector and is overwritten long before the line hand
    // reads the grip below (which put the hand ~6 m away)
    const b = (R.bHold || (R.bHold = new THREE.Vector3())).copy(butt());
    // Gentle pendulum sway on the hanging slack catenary when the rod moves laterally
    if (buttPrimed && dt > 1e-4) {
      const vx = clamp((b.x - prevButt.x) / dt, -2.5, 2.5);
      const vz = clamp((b.z - prevButt.z) / dt, -2.5, 2.5);
      slackSway.x = damp(slackSway.x, -vx * 0.14, 7, dt);
      slackSway.z = damp(slackSway.z, -vz * 0.14, 7, dt);
    } else buttPrimed = true;
    prevButt.copy(b);

    let pitchT = hm.readyPitch;
    if (['ready', 'back', 'fwd', 'settle'].includes(R.state)) {
      const yawBias = R.state === 'ready' ? hm.readyYaw : 0;
      R.yaw = damp(R.yaw, game.camYaw + yawBias + clamp(inp.nx * 0.5, -0.5, 0.5), 6, dt);
    }
    const tip = rod.tipPos;

    if (R.state === 'ready' && inp.pressed) {
      startStroke('back');
    } else if (R.state === 'drift' && inp.keyR) {
      setContinuous({ reel: 0 });
      R.reset();
      resetRope(tip);
      stepRope(dt, tip, null, { g: 9.8 });
    } else if (R.state === 'drift' && inp.space && !(R.rise && R.rise.phase === 'sip')) {
      const pickRip = clamp(0.28 + R.L * 0.034, 0.30, 1.08);
      fx.splash(R.flyPos.x, R.flyPos.z, clamp(0.16 + R.L * 0.015, 0.18, 0.55));
      water.addRipple(R.flyPos.x, R.flyPos.z, pickRip);
      fightSfx.zip(0.25);
      if (sfx.lineSlice) sfx.lineSlice(clamp(0.22 + R.L * 0.02, 0.2, 0.75), 0.8 + R.L * 0.05, 0.45);
      if (R.rise) { bus.emit('result', 'early'); removeRise(true); }
      startStroke('back');
    }
    /* 指哪抛哪 (fly): where the fly will touch down if the loop is delivered now — the false-cast
       line length (plus what this release would shoot) laid out along the casting yaw — and
       whether that is water or bank. Hidden once the line is settling / drifting. */
    if ((R.state === 'ready' || R.state === 'back' || R.state === 'fwd') && !game.photo) {
      let Lp, spreadK, kind = 'ok';
      if (R.state === 'back') {
        const uB = clamp((R.strokeT || 0) / Math.max(1e-3, R.strokeLen || 0.4), 0, 1);
        const gainB = uB < 0.75 ? -0.3 : uB < 1 ? 1.4 : R.overT < 0.35 ? 2.4 : R.overT < 0.8 ? 0.6 : -1;
        Lp = clamp(R.L + gainB, 4, R.Lmax);
        spreadK = 0.04 * (1 - 0.7 * (R.sweetSpot || 0));
        if (R.inSweetSpot) kind = 'tight';
      } else if (R.state === 'fwd') {
        Lp = Math.min(R.Lmax, R.L + (R.shoot || 0));
        spreadK = R.lastGrade === 'great' ? 0.012 : R.lastGrade === 'good' ? 0.02 : 0.035;
      } else {
        Lp = Math.max(R.L, 5.5);
        spreadK = 0.04;
      }
      const aimYaw = game.camYaw + clamp(inp.nx * 0.5, -0.5, 0.5);
      const fd = yawDir(aimYaw, 0, flyAimDir);
      // the line is laid from the tip (~rod length out, a couple of metres up): the drop to the
      // film eats some of it, so the fly lands a little short of tip + line length
      const rodL = rod.length || 2.75;
      const tipH = Math.max(0.3, b.y + rodL * 0.12 - water.heightAt(b.x, b.z, game.time));
      const layL = Lp * 0.99;
      const reachH = rodL * 0.97 + Math.sqrt(Math.max(layL * 0.25, layL * layL - tipH * tipH));
      flyAimTo.set(b.x + fd.x * reachH, 0, b.z + fd.z * reachH);
      const wyA = water.heightAt(flyAimTo.x, flyAimTo.z, game.time);
      const gyA = spot.heightFn(flyAimTo.x, flyAimTo.z);
      flyAimTo.y = Math.max(wyA, gyA + 0.02);
      if (gyA > wyA - 0.05) kind = 'bad';
      else if (Lp >= R.Lmax - 0.01 && kind === 'ok') kind = 'max';
      AIM.show(flyAimTo, 0.22 + Lp * spreadK, kind, null, 0);
    } else AIM.hide();
    if (R.state === 'back') {
      pitchT = 1.72;
      const u = loop(dt, -1);
      if (u >= 1 && R.overT > 0.8 && !R.dropped) { R.dropped = true; grade('drop'); }
      if (inp.released) {
        // release timing sets the forward loop and how much line it can shoot
        let gain, q;
        if (u < 0.75) { gain = -0.3; q = 'early'; R.loopR = 0.42; R.loopH = 0.84; }
        else if (u < 1) { gain = 1.4; q = 'good'; R.loopR = 0.36; R.loopH = 0.72; }
        else if (R.overT < 0.35) { gain = 2.4; q = 'great'; R.loopR = FLY_LOOP_R_MIN; R.loopH = 0.56; }
        else if (R.overT < 0.8) { gain = 0.6; q = 'late'; R.loopR = 0.48; R.loopH = 0.96; }
        else { gain = -1; q = 'drop'; R.loopR = FLY_LOOP_R_MAX; R.loopH = 1.04; }
        if (q !== 'drop' || !R.dropped) grade(q);
        R.lastGrade = q;
        if (q === 'great') fightSfx.zip(0.35 + R.L / 50);
        R.shoot = Math.max(0, gain);
        R.L = clamp(R.L + Math.min(0, gain), 4, R.Lmax);
        startStroke('fwd');
        R.casts++;
      }
    } else if (R.state === 'fwd') {
      pitchT = 0.2;
      // line shoots through the guides while the loop unrolls, drawing from the stripped slack loop
      if (R.shoot > 0) {
        const d = Math.min(R.shoot, dt * 6);
        R.shoot -= d; R.L = Math.min(R.Lmax, R.L + d);
        R.stripPool = Math.max(0, (R.stripPool || 0) - d * 0.38);
      }
      const u = loop(dt, 1);
      if (inp.pressed) startStroke('back');
      else if (u >= 1) { R.state = 'settle'; R.settleT = 0; }
    } else if (R.state === 'settle') {
      // Traveling turnover: rod-leg lays first, leader+dry fly kiss the film last (轻落水面)
      R.settleT += dt;
      pitchT = 0.12;
      const fwdS = fwdDir();
      const waveSpd = 9.4 + (R.lastGrade === 'great' ? 2.2 : R.lastGrade === 'good' ? 1.0 : 0);
      const waveS = Math.min(R.L + 0.62, R.settleT * waveSpd);
      const flyKindSettle = profile.fly || 'dry';
      const flyDelay = flyKindSettle === 'dry' ? 0.48 : flyKindSettle === 'nymph' ? 0.20 : 0.06;
      const segS = R.L / (N - 1);
      p[0].copy(rod.tipRing || tip);
      for (let i = 1; i < N; i++) {
        const sArc = (i / (N - 1)) * R.L;
        const isFly = i === N - 1;
        const delay = isFly ? flyDelay : Math.max(0, (sArc - R.L * 0.86) / Math.max(0.08, R.L * 0.14)) * flyDelay * 0.6;
        const laid = clamp((waveS - sArc - delay) / 0.92, 0, 1);
        const laidS = laid * laid * (3 - 2 * laid);
        const along = sArc * (0.96 + 0.03 * laidS);
        W[24].copy(tip).addScaledVector(fwdS, along);
        const wyS = water.heightAt(W[24].x, W[24].z, game.time);
        const gyS = spot.heightFn(W[24].x, W[24].z);
        const surfS = Math.max(wyS, gyS + 0.02);
        const airH = (1 - laidS) * (0.20 + (R.loopR || 0.36) * (1 - sArc / Math.max(0.2, R.L)));
        W[24].y = surfS + airH;
        const kS = 5.2 + laidS * 14;
        q[i].copy(p[i]);
        p[i].lerp(W[24], 1 - Math.exp(-kS * dt));
        if (laidS > 0.55) p[i].y = Math.max(surfS, p[i].y);
      }
      for (let pass = 0; pass < 4; pass++) {
        for (let i = 0; i < N - 1; i++) {
          const d = W[2].subVectors(p[i + 1], p[i]);
          const len = d.length() || 1e-6;
          if (len <= segS) continue;
          const diff = (len - segS) / len;
          const wa = i === 0 ? 0 : 0.5;
          p[i].addScaledVector(d, diff * (wa / (wa + 0.5)));
          p[i + 1].addScaledVector(d, -diff * (0.5 / (wa + 0.5)));
        }
        p[0].copy(rod.tipRing || tip);
      }
      tube.set(p, cam.position);
      if (inp.pressed) startStroke('back');
      else {
        const end = p[N - 1];
        const wy = water.heightAt(end.x, end.z, game.time);
        if (end.y < wy + 0.03 || R.settleT > 1.6) {
          if (spot.heightFn(end.x, end.z) > wy - 0.05) { bus.emit('toast', 'flyBank'); R.state = 'ready'; }
          else {
            R.flyPos.set(end.x, wy, end.z);
            R.state = 'drift'; R.driftT = 0; R.drag = 0; R.nextRise = rand(2, 6);
            // a good loop turns over and lays the line down with a little slack
            R.slack = R.L * ({ great: 0.14, good: 0.1, late: 0.06, early: 0.02, drop: 0.03 }[R.lastGrade] || 0.08);
            const flyKind = profile.fly || 'dry';
            const flyMassG = flyKind === 'streamer' ? 1.85 : flyKind === 'nymph' ? 0.65 : 0.18;
            const flySettleV = flyKind === 'streamer' ? 3.4 : flyKind === 'nymph' ? 2.5 : 1.75;
            const entryScale = fx.baitEntry
              ? fx.baitEntry(end.x, end.z, { massG: flyMassG, speed: flySettleV })
              : (flyKind === 'streamer' ? 0.42 : flyKind === 'nymph' ? 0.28 : 0.20);
            if (!fx.baitEntry) {
              fx.splash(end.x, end.z, entryScale);
              water.addRipple(end.x, end.z, entryScale);
            }
            sfx.waterEntry({ weightG: flyMassG, pan: panFromWorld(game, end.x, end.z), kind: 'fly' });
            bus.emit('hint', 'flyDrift');
          }
        }
      }
    } else if (R.state === 'drift') {
      R.driftT += dt;
      const gearMul = inp.gearMul || 1;
      const reelingDrift = !!inp.down && !(R.rise && R.rise.phase === 'sip');
      pitchT = reelingDrift ? Math.max(0.06, hm.driftPitch - 0.03) : hm.driftPitch;
      R.yaw = damp(
        R.yaw,
        Math.atan2(-(R.flyPos.x - cam.position.x), -(R.flyPos.z - cam.position.z)) * 0.52 + game.camYaw * 0.48 - 0.05,
        reelingDrift ? 3.4 : 1.8,
        dt
      );
      const f = spot.flowAt(R.flyPos.x, R.flyPos.z);
      const flowDir = W[5].set(f.x, 0, f.y);
      if (flowDir.lengthSq() < 1e-6) flowDir.set(1, 0, 0);
      flowDir.normalize();
      const mid = p[N >> 1];
      const fm = spot.heightFn(mid.x, mid.z) < 0 ? spot.flowAt(mid.x, mid.z) : W[9].set(0, 0, 0);
      const eat = 0.06 + Math.abs(Math.hypot(f.x, f.y) - Math.hypot(fm.x, fm.y)) * 0.35 + Math.max(0, W[10].subVectors(R.flyPos, cam.position).dot(flowDir)) * 0.012;
      R.slack = Math.max(0, R.slack - (eat + (reelingDrift ? 3.6 * gearMul : 0)) * dt);
      const keyMend = !!(game.input && game.input.keyRightPressed && !game.uiBlock && !game.photo);
      if (keyMend) R._mendKeyConsumed = true;
      if (!reelingDrift && ((inp.rightPressed && !R._mendKeyConsumed) || keyMend)) {
        const add = Math.min(R.L * 0.3 - R.slack, R.L * 0.12 + 0.6);
        R.slack += Math.max(0, add);
        /* Seed an upstream U near the rod; the traveling wave then flips the downstream
           belly as it propagates toward the fly (RMB / K 翻线防拖漂). */
        for (let i = 2; i < Math.min(9, N - 1); i++) {
          const w = Math.sin(Math.PI * i / (N - 1)) * 0.28;
          p[i].addScaledVector(flowDir, -(0.14 + R.L * 0.014) * w);
          p[i].y += 0.055 * w;
        }
        R.mendAmp = 0.52 + R.L * 0.07;
        R.mendWaveS = 0;
        R.mendAxis.copy(flowDir);
        R.mendT = 0.62; sfx.whoosh(0.2); fightSfx.zip(0.12);
        water.addRipple(mid.x, mid.z, clamp(0.28 + R.L * 0.022, 0.30, 0.78));
        if (R.rise && R.rise.phase === 'up' && Math.random() < 0.35) { removeRise(true); bus.emit('cast-grade', 'spook'); }
        else bus.emit('cast-grade', 'mend');
      }
      if (game.input && game.input.rightReleased) R._mendKeyConsumed = false;
      R.mendT = Math.max(0, R.mendT - dt);
      if (R.mendT > 0) pitchT = 0.6;
      if ((R.mendAmp || 0) > 0.004) {
        const axis = R.mendAxis;
        R.mendWaveS = (R.mendWaveS || 0) + dt * (7.6 + R.L * 0.38);
        const sWave = R.mendWaveS;
        const width = 0.88 + R.L * 0.036;
        const inv2w = 1 / (2 * width * width);
        for (let i = 2; i < N - 1; i++) {
          const s = (i / (N - 1)) * R.L;
          const ds = s - sWave;
          const env = Math.exp(-ds * ds * inv2w);
          if (env < 0.012) continue;
          const uArc = Math.sin(Math.PI * i / (N - 1));
          const kick = R.mendAmp * env * uArc;
          p[i].x -= axis.x * kick * dt * 9.4;
          p[i].z -= axis.z * kick * dt * 9.4;
          p[i].y += 0.09 * env * uArc * Math.max(0, 1 - sWave / Math.max(0.5, R.L));
        }
        R.mendAmp *= Math.exp(-dt * 2.35);
      }
      const dragT = clamp(1 - R.slack / (0.035 * R.L + 0.15), 0, 1);
      R.drag = damp(R.drag, reelingDrift ? 1 : dragT, reelingDrift ? 10 : 4, dt);
      const swing = W[11].subVectors(tip, R.flyPos).setY(0);
      swing.addScaledVector(flowDir, -swing.dot(flowDir)).normalize();
      const skateVx = swing.x * R.drag * 0.45 + flowDir.x * R.drag * 0.2;
      const skateVz = swing.z * R.drag * 0.45 + flowDir.z * R.drag * 0.2;
      const pullBlend = reelingDrift ? (R.slack < 0.12 ? 1.0 : clamp(1 - R.slack / 0.30, 0.22, 1.0)) : 0;
      R._retrievePull = pullBlend;
      let retVx = 0, retVz = 0;
      if (reelingDrift && pullBlend > 0) {
        const toTipX = tip.x - R.flyPos.x, toTipZ = tip.z - R.flyPos.z;
        const hDist0 = Math.hypot(toTipX, toTipZ);
        if (hDist0 > 1e-4) {
          const retrieveSpd = (1.45 + 0.55 * gearMul) * pullBlend;
          const stepM = Math.min(Math.max(0, hDist0 - 0.15), retrieveSpd * dt);
          retVx = (toTipX / hDist0) * (stepM / Math.max(1e-4, dt));
          retVz = (toTipZ / hDist0) * (stepM / Math.max(1e-4, dt));
        }
      }
      const streamKeep = 1 - pullBlend * 0.90;
      const moveVx = (f.x * (1 - R.drag * 0.4) + skateVx) * streamKeep + retVx;
      const moveVz = (f.y * (1 - R.drag * 0.4) + skateVz) * streamKeep + retVz;
      R.flyPos.x += moveVx * dt;
      R.flyPos.z += moveVz * dt;
      const wyFly = water.heightAt(R.flyPos.x, R.flyPos.z, game.time);
      const gyFly = spot.heightFn(R.flyPos.x, R.flyPos.z);
      R.flyPos.y = Math.max(wyFly + 0.004, gyFly + 0.012);
      const wakeSpd = Math.hypot(moveVx, moveVz);
      if ((R.drag > 0.25 || reelingDrift) && wakeSpd > 0.08 && gyFly < wyFly + 0.01) {
        if ((profile.fly || 'dry') === 'dry' && water.emitWake) water.emitWake(R.flyPos.x, R.flyPos.z, moveVx, moveVz, clamp(0.14 + wakeSpd * 0.20, 0.14, 0.72));
        if (fx.lineSlice) fx.lineSlice(R.flyPos.x, R.flyPos.z, moveVx, moveVz, clamp(0.18 + (reelingDrift ? 0.38 : R.drag * 0.45), 0.18, 0.72));
        else if (Math.random() < dt * 14 * Math.max(R.drag, pullBlend)) water.addRipple(R.flyPos.x, R.flyPos.z, clamp(0.18 + wakeSpd * 0.35, 0.18, 0.85));
      }
      if (reelingDrift) {
        R.L = Math.max(1.25, tip.distanceTo(R.flyPos) * 1.003 + R.slack * 0.35);
        stepRope(dt, tip, R.flyPos, { g: 9.8, flow: pullBlend < 0.6 });
        // Pull intermediate rope vertices smoothly onto the straight taut line between tipRing and R.flyPos!
        const a0 = rod.tipRing || tip;
        const tautLerp = 1 - Math.exp(-(10 + 20 * pullBlend) * dt);
        for (let i = 1; i < N - 1; i++) {
          const u = i / (N - 1);
          W[12].lerpVectors(a0, R.flyPos, u);
          const wyI = water.heightAt(W[12].x, W[12].z, game.time);
          const gyI = spot.heightFn(W[12].x, W[12].z);
          const sagTaut = 0.012 * (1 - pullBlend * 0.65) * Math.sin(Math.PI * u);
          W[12].y = Math.max(Math.max(wyI + 0.002, gyI + 0.016), W[12].y - sagTaut);
          p[i].lerp(W[12], tautLerp);
          q[i].copy(p[i]);
        }
        tube.set(p, cam.position);
      } else {
        const Lnow = R.L;
        R.L = Math.max(R.L, tip.distanceTo(R.flyPos) * 1.01 + R.slack * 0.5);
        stepRope(dt, tip, R.flyPos, { g: 9.8, flow: true });
        R.L = Lnow;
      }
      const horizToTip = Math.hypot(R.flyPos.x - tip.x, R.flyPos.z - tip.z);
      if (reelingDrift && horizToTip < 1.35 && !(R.rise && R.rise.phase === 'sip')) {
        setContinuous({ reel: 0 });
        R.reset();
        resetRope(tip);
        stepRope(dt, tip, null, { g: 9.8 });
      } else {
        updateRise(dt, inp);
        const along = W[8].subVectors(R.flyPos, cam.position).dot(flowDir);
        if ((along > 9 || R.driftT > 30 || !spot.fishZone(R.flyPos.x, R.flyPos.z) && R.driftT > 3) && !R.rise) bus.emit('hint', 'flyPick');
      }
    } else if (R.state === 'fight' || R.state === 'landing') {
      const fgt = R.fight;
      const pumpLift = pumpInput(game, inp);
      const usePump = ((profile && profile.settings && profile.settings.fightControl) || 'pump') !== 'classic';
      const flyWt = (R.catch && R.catch.weightKg) || 1;
      const topFlyPitch = flyWt < 1.2 ? 1.14 : flyWt <= 8 ? 1.11 : 1.08;
      const isJumping = fgt.behaviour === 'jump' && fgt.jumpT >= 0 && fgt.jumpT < 1.1;
      const curDepth = R.fishPos && !isJumping ? Math.max(0, water.heightAt(R.fishPos.x, R.fishPos.z, game.time) - R.fishPos.y) : fgt.fishDepth;
      if (R.state === 'fight') {
        fgt.dragKg = lineFor('fly').breakKg * (game.dragFrac ? game.dragFrac() : 0.45);
        fgt.step(dt, {
          reel: inp.down, pumpLift, pitch: R.pitch, topPitch: topFlyPitch, rodLen: rod.length,
          side: clamp(inp.nx * 1.3, -1, 1), gear: inp.gearMul || 1,
          rodAngle: Math.asin(clamp(rod.axis.y, -1, 1)),
          fishDepth: curDepth, fishPos: R.fishPos, spot, anglerPos: cam.position, rodYaw: R.yaw
        });
        if (fgt.result) return R.lose(fgt.result);
        bus.emit('hint', fgt.canLand ? 'land' : 'fight');
        if (fgt.canLand && (inp.space || (game.controlMode && game.controlMode.isMouseScheme && game.controlMode.isMouseScheme() && inp.rightPressed))) R.land();
      } else if (fgt) {
        fgt.tension = damp(fgt.tension, 0.06, 6, dt);
      }
      const activeFlyPump = !!(R.state === 'fight' && fgt && fgt.pumpLift);
      const flyTauL = (fgt && fgt.tauLift) || pumpTauLiftFor(flyWt);
      R.pumpVisK = damp(R.pumpVisK || 0, activeFlyPump ? 1 : 0, activeFlyPump ? (1 / flyTauL) : 8.6, dt);
      b.y += 0.13 * (R.pumpVisK || 0);
      pitchT = R.state === 'landing'
        ? 0.74 + swingHoistPitchAdd(game)
        : usePump
          ? (activeFlyPump ? topFlyPitch : (fgt.canLand ? 0.78 : (inp.down ? 0.16 : 0.24)))
          : (inp.down ? 0.85 : 0.62);
      const out = yawDir(R.yaw + fgt.lateral * 0.5, 0, W[9]);
      const fp = W[10].copy(cam.position).addScaledVector(out, fgt.dist + 1.5);
      // a hooked trout runs downstream with the current
      if (spot.flowAt) { const f = spot.flowAt(fp.x, fp.z); fp.x += f.x * (1 - fgt.stamina) * 2; }
      const wy = water.heightAt(fp.x, fp.z, game.time);
      const bottom = clamp(spot.depthAt(fp.x, fp.z), 0.3, 3);
      const subY = wy - 0.12 - (bottom - 0.25) * fgt.depthFrac;
      fgt.fishDepth = Math.max(0, wy - subY);
      fp.y = subY;
      const jumpingNow = fgt.behaviour === 'jump' && fgt.jumpT >= 0 && fgt.jumpT < 1.1;
      if (jumpingNow) {
        const u = fgt.jumpT / 1.1;
        const apexH = 0.5 + R.catch.weightKg * 0.12;
        fp.y = wy + Math.sin(Math.PI * u) * apexH;
        if (R._flyBreachId !== fgt.jumpCount) {
          R._flyBreachId = fgt.jumpCount;
          R._breachId = fgt.jumpCount;
          fx.splash(fp.x, fp.z, 0.8);
          sfx.splash(0.7);
          const hx = R.headDir ? R.headDir.x : out.x, hz = R.headDir ? R.headDir.z : out.z;
          const szM = R.catch && R.catch.lengthCm ? R.catch.lengthCm / 100 : 0.38;
          const jSpd = 1.9 + Math.min(1.6, szM * 1.4);
          if (fx.breachArc) fx.breachArc(fp.x, wy, fp.z, hx * jSpd, hz * jSpd, szM, apexH);
        }
        if (u > 0.97 && R._flyReentryId !== fgt.jumpCount) {
          R._flyReentryId = fgt.jumpCount;
          fx.splash(fp.x, fp.z, 1.0);
          sfx.splash(0.9);
        }
      }
      keepWet(spot, water, game.time, fp, R, { air: jumpingNow });
      if (R.state === 'landing') fp.copy(game.netPose ? game.netPose.pos : R.landPos);
      R.fishPos = (R.fishPos || fp.clone()).lerp(fp, 1 - Math.exp(-5 * dt));
      let mouthF = hookedPose(R, R.fish, R.fishPos, W[12].subVectors(tip, R.fishPos), fgt, dt, game.time, { jump: jumpingNow });
      if (R.hookAt) { const d = W[13].subVectors(R.hookAt, mouthF); R.fishPos.add(d); R.fish.group.position.add(d); R.fish.group.updateMatrixWorld(true); mouthF = mouthF.clone().add(d); R.hookAt = null; }
      R.fish.animate(game.time, fightAnimParams(fgt, R, game.time, { jump: jumpingNow }));
      const wyFish = water.heightAt(R.fishPos.x, R.fishPos.z, game.time);
      underwaterFishVisibility(game, spot.id, R.fishPos, wyFish, {
        airborne: jumpingNow,
        landing: R.state === 'landing',
        fish: R.fish
      });
      R.mouthPos = (R.mouthPos || new THREE.Vector3()).copy(mouthF);
      // what the strip took comes off the line that is out; the fight's own distance is the
      // floor, so a strip can never pull the fish through the rod tip
      R.stripIn = (R.stripIn || 0) + (R.stripM || 0);
      const landSag = R.state === 'landing' ? smooth(0.22, 0.06, fgt.tension) * 0.055 : 0;
      R.L = Math.max(R.state === 'landing' ? 0.8 : 1.6, tip.distanceTo(mouthF) * 1.015 + landSag);
      stepRope(dt, tip, mouthF, { g: 9.8 });
      R.tension = fgt.tension;
      // Fly reel cranking: forward (+1) when gaining line, smooth -0.55 reverse via ~0.11s flywheel when fish runs!
      const flyDragOut = R.state === 'fight' && fgt.paying
        ? clamp((fgt.tension - fgt.dragKg) / Math.max(0.15, fgt.dragKg * 0.3) + 0.42, 0, 1.35)
        : 0;
      const flyFwdRate = (R.state === 'fight' && !fgt.paying && inp.down)
        ? 12 * (inp.gearMul || 1) * (fgt.reelTurnMul || 1)
        : 0;
      reel.turn(flyFwdRate, dt, { gear: inp.gear || game.reelGear || 3, dragOut: flyDragOut });
      { const dp = fgt.paid - (R.paid0 || 0); R.paid0 = fgt.paid; if (dp > 0 && reel.payOut) reel.payOut(dp); }
      if (R.state === 'fight') {
        let flyEntry = R.fishPos;
        for (let i = 1; i < N; i++) {
          const qi = p[i];
          if (qi.y <= water.heightAt(qi.x, qi.z, game.time) + 0.015) { flyEntry = qi; break; }
        }
        fightFeel(R, game, fgt, inp, dt, flyEntry, !fgt.paying && inp.down ? 0.6 * (inp.gearMul || 1) : 0, fgt.paying ? clamp((fgt.tension - fgt.dragKg) / (fgt.dragKg * 0.3) + 0.4, 0, 1) : 0);
      }
    } else if (R.state === 'ready') {
      if (!R.ropeInit && R.t > 0.05) resetRope(tip);
      stepRope(dt, tip, null, { g: 9.8 });
    }
    if (R.state !== 'fight' && R.state !== 'landing') {
      R.pumpVisK = damp(R.pumpVisK || 0, 0, 8, dt);
      if (R.state !== 'drift') R._retrievePull = 0;
      // Reeling line in fly drift turns the fly reel forward (+1) smoothly onto the spool!
      const stripRate = (R.state === 'drift' && inp.down)
        ? 11.5 * (inp.gearMul || 1)
        : 0;
      reel.turn(stripRate, dt, { gear: inp.gear || game.reelGear || 3, dragOut: 0, stripRetrieve: true });
      setContinuous({ reel: stripRate > 0 ? 0.42 * (inp.gearMul || 1) : 0, gear: game.reelGear });
    }
    if (!['back', 'fwd'].includes(R.state) && R._meter !== false) { bus.emit('fly-meter', null); R._meter = false; }
    if (['back', 'fwd'].includes(R.state)) R._meter = true;
    // the casting stroke: a fast tilt with a hard stop; fight lift damped by fish weight `tauLift`
    const flyTauNow = (R.fight && R.fight.tauLift) || 0.22;
    const flyPitchRate = R.state === 'back' ? 11 : R.state === 'fwd' ? 13 : R.state === 'fight' ? (R.fight && R.fight.pumpLift ? (1 / flyTauNow) : 8.6) : 6;
    R.pitch = damp(R.pitch, pitchT, flyPitchRate, dt);
    // look up a little while the line is in the air so the loop shows; anchor water horizon during fight pump
    R.camBias = ['back', 'fwd'].includes(R.state)
      ? { pitch: 0.32, yaw: 0 }
      : R.state === 'settle'
        ? { pitch: 0.12, yaw: 0 }
        : (R.state === 'fight' && (R.pumpVisK || 0) > 0.01)
          ? { pitch: -0.14 * R.pumpVisK, yaw: 0 }
          : null;
    rod.pose(b, yawDir(R.yaw, R.pitch, W[11]));
    // load: line pull bends the rod; the casting stroke loads it too
    R.flyNod = Math.max(0, (R.flyNod || 0) - dt * 3.5);
    const force = V[11];
    const flyFree = R.state === 'back' || R.state === 'fwd';
    if (R.state === 'fight' || R.state === 'landing') {
      const tgt = R.mouthPos || R.fishPos;
      const dTip = W[7].subVectors(tgt, tip);
      const sp = dTip.length();
      if (sp > 1e-4) dTip.multiplyScalar(1 / sp); else dTip.set(0, -1, 0);
      const anch = W[8].copy(rod.base).addScaledVector(rod.axis, rod.length * 0.55);
      const dCh = W[9].subVectors(tgt, anch);
      const cl = dCh.length();
      const cw = cl > 1e-4 ? clamp((sp - rod.length * 0.35) / (rod.length * 0.65), 0, 0.55) : 0;
      if (cw > 0) {
        dCh.multiplyScalar(1 / cl);
        force.copy(dTip).lerp(dCh, cw);
        if (force.lengthSq() < 1e-6) force.copy(dTip); else force.normalize();
      } else force.copy(dTip);
      force.multiplyScalar(R.tension * 9.8);
    } else if (flyFree) {
      force.subVectors(p[N - 1], tip).normalize().multiplyScalar(0.8 + R.L * 0.08);
    } else if (((R.flyNod || 0) > 0.01 || (R._retrievePull || 0) > 0.05) && R.state === 'drift') {
      force.subVectors(R.flyPos, tip).normalize().multiplyScalar(0.4 + (R.flyNod || 0) * 8 + (R._retrievePull || 0) * 0.65);
    } else {
      force.set(0, -0.35, 0);
    }
    rod.load(
      force,
      (R.state === 'back' ? (R.strokeT < 0.25 ? 0.5 : 0.1) : R.state === 'fwd' ? (R.strokeT < 0.2 ? 0.45 : 0.08) : 0) + (R.flyNod || 0),
      flyFree ? { freeImpulse: true } : null
    );
    rod.update(dt);
    // the line hand: the left hand holds the line below the stripping guide. It hauls on
    // each stroke (a short sharp pull down) and strips slack in during the drift and the
    // fight; the line runs reel → hand → guides
    {
      // the line hand belongs to the body, not to the rod: it sits by the hip and pulls down
      // and back, whatever the casting arm is doing
      const fw = W[13].set(-Math.sin(game.camYaw), 0, -Math.cos(game.camYaw));
      const rr = W[14].set(Math.cos(game.camYaw), 0, -Math.sin(game.camYaw));
      const lh = R.lineHand || (R.lineHand = new THREE.Vector3());
      lh.copy(b).addScaledVector(rr, -0.15).addScaledVector(fw, 0.07).add(W[15].set(0, 0.01, 0));
      const rup = UP;
      const ax = W[0].copy(fw);
      /* The strip. There is no crank on a fly reel: line is won by the line hand pulling it
         through the rod hand's fingers, an ARM'S LENGTH at a time. A strip is one cycle:
         0.42 s pulling back and down with the fingers closed on the line, then 0.26 s reaching
         forward again with them open to take a fresh hold. `R.stripM` is how much line that
         pull has taken this frame; the mode subtracts it from the line that is out, so the
         fish really does come nearer by the length of the pull. The old motion was a 9 cm
         twitch at 1.4 Hz that took in nothing. */
      const stripping = (R.state === 'fight' && inp.down) || (R.state === 'drift' && inp.down);
      R.stripT = R.stripT == null ? 0 : R.stripT;
      R.stripM = 0;
      let pull = 0, open = false;
      if (R.state === 'back' || R.state === 'fwd') {
        // the haul: one sharp pull inside the casting stroke
        pull = Math.sin(clamp(R.strokeT / (R.strokeLen * 0.7), 0, 1) * Math.PI) * 0.22;
        R.stripT = 0;
      } else if (stripping) {
        const PULL = 0.42, BACK = 0.26, CYC = PULL + BACK;
        R.stripT = (R.stripT + dt) % CYC;
        if (R.stripT < PULL) {
          // the pull: eased in and out, so the hand accelerates and stops like an arm
          const u = R.stripT / PULL, sm = u * u * (3 - 2 * u);
          pull = sm * STRIP_LEN;
          // the line that came in this frame is the distance the hand moved
          const du = Math.min(1, (R.stripT + dt) / PULL);
          R.stripM = Math.max(0, (du * du * (3 - 2 * du) - sm) * STRIP_LEN);
        } else {
          const u = (R.stripT - PULL) / BACK, sm = u * u * (3 - 2 * u);
          pull = (1 - sm) * STRIP_LEN;
          open = true;                       // the fingers let the line slide as the hand reaches
        }
      } else { R.stripT = 0; pull = R.state === 'drift' ? 0.03 : 0.01; }
      // the hand stops stripping the way an arm does: it lets the line go and comes back, it
      // does not teleport to its rest place the frame the player lets go of the button
      R.pullS = R.pullS == null ? pull : R.pullS + clamp(pull - R.pullS, -dt * 1.1, dt * 2.2);
      pull = R.pullS;
      R.lineHandOpen = open;
      // a strip goes BACK along the body and only a little down: pulling it mostly downward
      // took the line hand off the bottom of the screen at the end of an arm's length
      lh.addScaledVector(ax, -pull * 0.88).addScaledVector(rup, -pull * 0.2);
      /* A strip takes the hand the better part of half a metre back toward the hip, which in a
         first-person view is off the bottom of the picture. The hand is kept inside the frame
         (with the glove's own width to spare) the same way the rod's base is: the strip still
         reads as a long pull, it just finishes at the frame's edge instead of below it. */
      {
        const c = game.camera;
        W[16].copy(lh).sub(c.position).applyQuaternion(WQ.copy(c.quaternion).invert());
        const d = Math.max(0.12, -W[16].z);
        const halfV = THREE.MathUtils.degToRad(c.fov) * 0.5;
        const limV = Math.tan(halfV * 0.80) * d, limH = Math.tan(Math.atan(Math.tan(halfV) * c.aspect) * 0.86) * d;
        W[16].y = clamp(W[16].y, -limV, limV);
        W[16].x = clamp(W[16].x, -limH, limH);
        lh.copy(W[16]).applyQuaternion(c.quaternion).add(c.position);
      }
      const reelingOnReel = (R.state === 'drift' || R.state === 'fight' || R.state === 'landing') && !!inp.down;
      const handsOn = !!(game.arms && game.arms.right && game.arms.right.group && game.arms.right.group.visible);
      if (!handsOn) {
        /* When cranking (`inp.down` in drift/fight), rapidly wind `R.stripPool` and `R.slackExtra`
           down to 0 so the fly line runs 100% taut from the fly-reel spool exit straight through
           every snake guide! Only show a modest hand-haul loop (<= 0.28 m) during active aerial
           false-casting (`back`/`fwd`), settling back to taut once on the reel! */
        const sm = getFlySlack();
        const manualStrip = typeof R.strip === 'number' ? clamp(R.strip * 0.28, 0, 0.28) : 0;
        if (reelingOnReel) {
          R.stripPool = damp(R.stripPool || 0, 0, 18, dt);
          if (R.stripPool < 0.001) R.stripPool = 0;
          R.slackExtra = damp(R.slackExtra == null ? 0.002 : R.slackExtra, 0.002, 14, dt);
        } else if (R.state === 'back' || R.state === 'fwd') {
          const castScale = sm === FLY_SLACK_MODES.tight ? 0.65 : sm === FLY_SLACK_MODES.deep ? 1.0 : 0.85;
          const haulLoop = clamp((0.055 + pull * 0.72) * castScale + (R.stripPool || 0) * 0.4, 0.04, 0.28);
          R.slackExtra = damp(R.slackExtra == null ? haulLoop : R.slackExtra, haulLoop, 9.5, dt);
        } else {
          R.stripPool = damp(R.stripPool || 0, 0, 4.5, dt);
          const settleLoop = R.state === 'settle' ? clamp(0.10 * Math.exp(-(R.settleT || 0) * 2.4), 0.002, 0.12) : 0.002;
          const wantExtra = Math.max(settleLoop, manualStrip);
          R.slackExtra = damp(R.slackExtra == null ? wantExtra : R.slackExtra, wantExtra, 7.5, dt);
        }
        rod.lineVia = null;
        rod.lineVia2 = null;
        R.lineHandOpen = false;
      } else {
        rod.lineVia = lh;
        const ra = game.arms && game.arms.right;
        const bones = ra && ra._lineBones;
        const tip = bones && bones['index-finger-tip'];
        if (tip && ra.group.visible) {
          ra.hand.group.updateMatrixWorld(true);
          const q = (rod.lineVia2 || (rod.lineVia2 = new THREE.Vector3()));
          // the pad's underside: the bone sits on the finger's axis, the line runs under the tip
          q.copy(tip.getWorldPosition(q)).addScaledVector(UP, -0.006);
        } else rod.lineVia2 = null;
      }
    }
    rodLine.update();
    // the spool: the fly line that is out is R.L (the rope's own length)
    if (reel.setLineOut) reel.setLineOut(R.L);
    // fly and leader at the end of the line
    const end = R.state === 'drift' ? R.flyPos : p[N - 1];
    fly.visible = !(R.rise && R.rise.phase === 'sip') && R.state !== 'fight' && R.state !== 'landing' && R.state !== 'reveal';
    fly.position.copy(end);
    const dir = W[0].subVectors(end, p[N - 3]);
    if (dir.lengthSq() > 1e-6) fly.lookAt(end.x + dir.x, end.y, end.z + dir.z);
    // the tube draws the tapered leader itself; this is only the last hand-span of tippet
    leader.set(p[N - 1], end);
    // a streamer's marabou breathes in the current
    if (fly.userData.tail) fly.userData.tail.children.forEach((m, i) => { m.rotation.x = Math.sin(R.t * 7 + i) * 0.12; m.rotation.y = Math.sin(R.t * 5.3 + i * 1.7) * 0.1; });

    /* Update 3D Silk Cast Ribbon & Rod-Tip Sweet-Spot Breathing Halo */
    const inCastAir = R.state === 'back' || R.state === 'fwd';
    const castVisTarget = inCastAir ? 1.0 : R.state === 'settle' && R.settleT < 0.35 ? 0.45 : 0.0;
    R._silkAlpha = damp(R._silkAlpha || 0, castVisTarget, inCastAir ? 14 : 9, dt);
    if (!inCastAir) { R.sweetSpot = damp(R.sweetSpot || 0, 0, 10, dt); R.inSweetSpot = false; }
    if (R._silkAlpha > 0.012 && rod.group.visible) {
      if (!trailPrimed) {
        for (let r = 0; r < TRAIL_ROWS; r++) for (let i = 0; i < N; i++) trailHist[r][i].copy(p[i]);
        trailPrimed = true;
      } else {
        for (let i = 0; i < N; i++) trailHist[0][i].copy(p[i]);
        const follow = 1 - Math.exp(-26 * dt);
        for (let r = 1; r < TRAIL_ROWS; r++) {
          for (let i = 0; i < N; i++) trailHist[r][i].lerp(trailHist[r - 1][i], follow);
        }
      }
      const sweetAura = (R.sweetSpot || 0) * 0.042 + 0.016;
      for (let r = 0; r < TRAIL_ROWS; r++) {
        const rv = r / (TRAIL_ROWS - 1);
        for (let i = 0; i < N; i++) {
          const vi = (r * N + i) * 3;
          const belly = Math.sin(Math.PI * (i / (N - 1)));
          const src = trailHist[r][i];
          silkPosArr[vi] = src.x;
          silkPosArr[vi + 1] = src.y - rv * sweetAura * belly;
          silkPosArr[vi + 2] = src.z;
        }
      }
      silkGeo.attributes.position.needsUpdate = true;
      silkMat.uniforms.uAlpha.value = R._silkAlpha;
      silkMat.uniforms.uSweet.value = R.sweetSpot || 0;
      silkMat.uniforms.uOver.value = R.state === 'back' ? clamp((R.overT - 0.35) / 0.45, 0, 1) : 0;
      silkMat.uniforms.uShoot.value = R.state === 'fwd' && (R.lastGrade === 'great' || R.lastGrade === 'good')
        ? clamp(1 - R.strokeT / Math.max(0.25, R.strokeLen), 0, 1) * (R.lastGrade === 'great' ? 1.0 : 0.65)
        : 0;
      silkRibbon.visible = true;

      const tipAnchor = rod.tipRing || rod.tipPos;
      tipHalo.position.copy(tipAnchor);
      tipHalo.quaternion.copy(cam.quaternion);
      const dCam = clamp(cam.position.distanceTo(tipAnchor), 0.5, 3.2);
      tipHalo.scale.setScalar(0.75 + dCam * 0.22);
      tipHaloMat.uniforms.uAlpha.value = R._silkAlpha * (R.state === 'back' ? 0.95 : 0.62);
      tipHaloMat.uniforms.uProg.value = R.state === 'back' ? clamp(R.strokeT / Math.max(0.1, R.strokeLen), 0, 1) : 1.0;
      tipHaloMat.uniforms.uSweet.value = R.state === 'back' ? (R.sweetSpot || 0) : silkMat.uniforms.uShoot.value;
      tipHaloMat.uniforms.uOver.value = silkMat.uniforms.uOver.value;
      tipHalo.visible = true;
    } else {
      silkRibbon.visible = false;
      tipHalo.visible = false;
      if (R.state !== 'settle') trailPrimed = false;
    }

    /* Update Drift Micro-Meniscus Water-Tension Halo & Trout Rise Strike Visual Pulse */
    R.risePulse = Math.max(0, (R.risePulse || 0) - dt * 1.4);
    const inDrift = R.state === 'drift';
    R._meniscusAlpha = damp(R._meniscusAlpha || 0, inDrift ? 1.0 : 0.0, inDrift ? 12 : 14, dt);
    if (R._meniscusAlpha > 0.01 && rod.group.visible) {
      const wyM = water.heightAt(R.flyPos.x, R.flyPos.z, game.time);
      flyMeniscus.position.set(R.flyPos.x, wyM + 0.0035, R.flyPos.z);
      const isSip = !!(R.rise && R.rise.phase === 'sip');
      const isUp = !!(R.rise && R.rise.phase === 'up');
      meniscusMat.uniforms.uAlpha.value = R._meniscusAlpha;
      meniscusMat.uniforms.uDrag.value = R.drag || 0;
      meniscusMat.uniforms.uPreRise.value = damp(meniscusMat.uniforms.uPreRise.value, isUp ? 1.0 : 0.0, 6, dt);
      meniscusMat.uniforms.uSip.value = damp(meniscusMat.uniforms.uSip.value, isSip ? 1.0 : (R.risePulse || 0) * 0.5, isSip ? 24 : 9, dt);
      meniscusMat.uniforms.uSipProg.value = isSip ? clamp(R.rise.t / 0.85, 0, 1) : clamp(1 - (R.risePulse || 0), 0, 1);
      flyMeniscus.visible = true;
    } else {
      flyMeniscus.visible = false;
    }
  };

  /* ---------- rises ---------- */
  function updateRise(dt, inp) {
    const fit = rigFit(spot.id, 'fly');
    if (!R.rise) {
      if (inp.down && (profile.fly || 'dry') !== 'streamer') return;
      if (inp.down && Math.hypot(R.flyPos.x - rod.tipPos.x, R.flyPos.z - rod.tipPos.z) < 2.8) return;
      R.nextRise -= dt;
      if (R.nextRise > 0 || game.scared || !spot.fishZone(R.flyPos.x, R.flyPos.z)) return;
      const rate = biteRate({ spotId: spot.id, mode: 'fly', chumActive: 0, time: game.timeName }) * fit;
      R.nextRise = clamp(-Math.log(1 - Math.random()) * 60 / Math.max(0.05, rate), 2, 20);
      const c = rollBite({ spotId: spot.id, mode: 'fly', lure: profile.fly || 'dry' });
      if (c.kind !== 'fish') return;
      const model = hookedModel(game, c, { preferPool: true });
      const start = R.flyPos.clone().add(W[1].set(rand(-0.6, 0.6), -0.9, rand(-0.6, 0.6)));
      model.group.position.copy(start);
      underwaterFishVisibility(game, spot.id, start, water.heightAt(start.x, start.z, game.time), { fish: model });
      scene.add(model.group);
      R.rise = { c, model, start, t: 0, phase: 'up' };
      return;
    }
    const r = R.rise;
    r.t += dt;
    const g = r.model.group;
    if (r.phase === 'up') {
      // the fish comes up under the fly and looks
      const target = W[2].copy(R.flyPos).add(W[3].set(0, -0.12, 0));
      g.position.lerp(target, 1 - Math.exp(-dt * 2.4));
      g.lookAt(R.flyPos.x, R.flyPos.y, R.flyPos.z);
      r.model.animate(game.time, { speed: 1.2 });
      underwaterFishVisibility(game, spot.id, g.position, water.heightAt(g.position.x, g.position.z, game.time), { fish: r.model });
      if (r.t > 0.9) {
        if (R.drag > 0.18 || (fit < 0.72 && Math.random() < (0.75 - fit) * 0.6)) {
          // a dragging fly or thick stiff leader in gin-clear stream: it turns away
          r.phase = 'refuse'; r.t = 0; water.addRipple(R.flyPos.x, R.flyPos.z, 0.15);
          bus.emit('cast-grade', 'refuse');
        } else {
          r.phase = 'sip'; r.t = 0; R.flyNod = 0.22; R.risePulse = 1.0;
          if (rod.exciteTip) rod.exciteTip(0.62, 4.4);
          if (water.emitPop) water.emitPop(R.flyPos.x, R.flyPos.z, 0.18);
          water.addRipple(R.flyPos.x, R.flyPos.z, 0.65);
          setTimeout(() => { if (water && water.addRipple) water.addRipple(R.flyPos.x, R.flyPos.z, 0.38); }, 95);
          fx.splash(R.flyPos.x, R.flyPos.z, 0.28);
          fightSfx.gulp(); bus.emit('signal', 'bite');
        }
      }
    } else if (r.phase === 'sip') {
      g.position.y = damp(g.position.y, R.flyPos.y - 0.05, 8, dt);
      r.model.animate(game.time, { speed: 1.6, struggle: 0.2 });
      underwaterFishVisibility(game, spot.id, g.position, water.heightAt(g.position.x, g.position.z, game.time), { fish: r.model });
      rod.tremble = Math.max(rod.tremble || 0, 0.56 + 0.18 * Math.abs(Math.sin(r.t * 22)));
      R.line.vib = 0.01;
      if (inp.pressed || inp.space) {
        if (r.t > 0.12) { const c = r.c, m = r.model; R.rise = null; return R.hook(c, m); }
        bus.emit('result', 'early'); removeRise(true);
      } else if (r.t > 0.85 && selfHook('fly', 'wait', r.c)) { const c = r.c, m = r.model; R.rise = null; bus.emit('result', 'selfHook'); return R.hook(c, m); }
      else if (r.t > 0.85) { bus.emit('result', 'late'); removeRise(true); }
    } else if (r.phase === 'refuse' || r.phase === 'leave') {
      g.position.y -= dt * 0.9;
      g.rotateY(dt * 2.5);
      r.model.animate(game.time, { speed: 2.2 });
      underwaterFishVisibility(game, spot.id, g.position, water.heightAt(g.position.x, g.position.z, game.time), { fish: r.model });
      if (r.t > 1.4) removeRise(false);
    }
  }
  function removeRise(swimAway) {
    if (!R.rise) return;
    if (swimAway) { R.rise.phase = 'leave'; R.rise.t = 0; return; }
    releaseHookedFish(game, R.rise.model); R.rise = null;
  }

  R.hook = (c, model = null) => {
    R.state = 'fight'; R.catch = c;
    R._flyBreachId = 0; R._flyReentryId = 0;
    if (R.rise && R.rise.model && R.rise.model !== model) {
      releaseHookedFish(game, R.rise.model);
    }
    R.rise = null;
    if (R.fish && R.fish !== model) {
      releaseHookedFish(game, R.fish);
      R.fish = null;
    }
    R.hookAt = R.flyPos.clone();      // the jaw takes the fly's place: the line does not jump
    game.modeLineKg = lineFor('fly').breakKg; game.modeRodK = rodPowerFor('fly'); R.paid0 = 0; R.fight = createFight(c, { mode: 'lure', gearMode: 'fly', lineKg: lineFor('fly').breakKg, dragKg: lineFor('fly').breakKg * 0.4, maxDist: 60, landDist: 2.4, rodLen: rod.length, initialDepth: 0.45 });
    R.fight.dist = Math.max(2, cam.position.distanceTo(R.flyPos) - 1.5);
    R.fish = model || hookedModel(game, c, { preferPool: true });
    if (!model) {
      R.fish.group.position.copy(R.flyPos);
      scene.add(R.fish.group);
    }
    R.fishPos = R.fish.group.position.clone();
    underwaterFishVisibility(game, spot.id, R.fishPos, water.heightAt(R.fishPos.x, R.fishPos.z, game.time), { fish: R.fish });
    sfx.whoosh(0.6);
    bus.emit('hooked', { c, quality: 1 });
  };
  R.forceHook = () => { if (R.state === 'drift') R.hook(rollBite({ spotId: spot.id, mode: 'fly', lure: profile.fly || 'dry' })); };
  R.land = () => {
    R.state = 'landing';
    setContinuous({});
    R.landPos = R.fishPos.clone(); R.landPos.y = water.heightAt(R.landPos.x, R.landPos.z, game.time) - 0.05;
    bus.emit('landing', { pos: R.landPos.clone(), c: R.catch });
    // a fish the tackle easily out-holds is swung out whole; anything near its limit needs the net
    if (game.canSwing(R.catch)) game.swingLand(R.landPos, R.catch, () => R.finishLanding());
    else game.netScoop(R.landPos, () => R.finishLanding());
  };
  R.finishLanding = () => {
    if (R.fish) { releaseHookedFish(game, R.fish); R.fish = null; }
    R.fight = null; setContinuous({});
    R.state = 'reveal';
    bus.emit('landed', R.catch);
  };
  R.lose = (why) => {
    if (why === 'snap' || why === 'spooled' || why === 'abrasion') sfx.snap();
    if (R.fish) { releaseHookedFish(game, R.fish); R.fish = null; }
    R.fight = null; R.catch = null; setContinuous({});
    bus.emit('result', why);
    R.reset();
  };
  R.afterReveal = () => R.reset();
  R.focus = () => (R.state === 'drift' ? R.flyPos : null);

  // the fly cam: low on the water, downstream of the fly, looking up the current at it
  const pipCam = new THREE.PerspectiveCamera(34, 1, 0.01, 200);
  R.pipInfo = () => {
    if (R.state !== 'drift') return null;
    const f = spot.flowAt(R.flyPos.x, R.flyPos.z);
    const fd = W[4].set(f.x, 0, f.y); if (fd.lengthSq() < 1e-6) fd.set(1, 0, 0); fd.normalize();
    const side = W[5].crossVectors(fd, UP).normalize();
    pipCam.position.copy(R.flyPos).addScaledVector(fd, 0.32).addScaledVector(side, 0.14);
    const meanY = Number.isFinite(water.level) ? water.level : water.heightAt(pipCam.position.x, pipCam.position.z, game.time);
    pipCam.position.y = meanY + 0.05;
    pipCam.lookAt(R.flyPos.x, R.flyPos.y + 0.01, R.flyPos.z);
    return { camera: pipCam, label: 'fly', hide: [rod.group, tube.mesh, slackTube.mesh, silkRibbon, tipHalo], drag: R.drag };
  };
  R.dispose = () => {
    R.parts.forEach((o) => scene.remove(o));
    silkGeo.dispose(); silkMat.dispose();
    tipHalo.geometry.dispose(); tipHaloMat.dispose();
    flyMeniscus.geometry.dispose(); meniscusMat.dispose();
    if (R.fish) { releaseHookedFish(game, R.fish); R.fish = null; }
    if (R.rise) { releaseHookedFish(game, R.rise.model); R.rise = null; }
    bus.emit('fly-meter', null);
  };
  R.reset();
  return R;
}

export const MODE_BUILDERS2 = { fly: createFlyMode };

/* ---------- 冰钓 ----------
   Drill a hole with the hand auger, sit on the bucket, drop a small jig to the depth the
   flasher shows, and work it: lift, let it flutter down, pause. Fish come in on the
   flasher as marks rising toward the jig; the spring bobber dips on a bite and a sharp
   lift sets the hook. A tip-up waits at a second hole; when its flag springs up, run over
   (T) and pull the fish in hand over hand. R moves to the next spot on the lake. */

export function createIceMode(game) {
  if (profile && profile.settings && !profile.settings.iceHold) profile.settings.iceHold = 'natural';
  const R = baseRig(game);
  R.holdModes = ICE_HOLD_MODES;
  const getIceHold = () => ICE_HOLD_MODES[(profile && profile.settings && profile.settings.iceHold) || 'natural'] || ICE_HOLD_MODES.natural;
  const { scene, spot, fx, water } = game;
  const cam = game.camera;
  const ICE = spot.iceT || 0.32;
  const iceActionId = 'UL';
  const reel = inlineReel(buildReelSpecForTheme({ kind: 'inline' }, iceActionId, { lineColor: 0xe8f0f0 }));
  const rod = createRod({ ...rodFor('ice', { length: 0.86, butt: 0.0075, tip: 0.0011, guides: 4, reel, handle: 0.16, stiffness: 0.75, tipColor: 0xff6a1a, decal: 'FIDA ICE', decalSub: '28" UL', decalBg: '#14324a' }), actionId: iceActionId });
  const rodLine = createRodLine(rod, game, { color: 0xe8f0f0 });
  R.rodLine = rodLine;
  const bob = springBobber();
  const jig = iceJig();
  // the line: from the spring bobber's eye, over the ice rim, down the bore to the jig. A rope of
  // one length, its bore wall solid: nothing crosses the ice sheet, the rim or the drill.
  const line = createLine({ points: 26, opacity: 0.85, color: 0xe8f0f0 });
  line.heightAt = (x, z, t) => water.heightAt(x, z, t);
  line.floatOnFilm = false; line.sunkDepth = 0.01; line.sink = true;
  const lineMesh = line.mesh;
  // the ice: its sheet is solid at the bore's rim. A point inside the sheet's thickness but
  // outside the bore is pushed in through the wall; a point under the sheet's surface outside
  // the bore is lifted onto it. (The bore is cut out of the ice sheet mesh, so this is the only
  // solid the line can meet up here.)
  line.colliders = [{ fn: (q) => {
    // only the sheet's own thickness is solid: above it is air, below it open water
    if (q.y > 0.004 || q.y < -ICE) return false;
    const dx = q.x - R.holePos.x, dz = q.z - R.holePos.z, r = Math.hypot(dx, dz);
    if (r < HR - 0.008) return false;                       // down the bore
    if (r < 1e-4) return false;
    // in the ice: pushed in to the bore's wall (the shorter way out of a 10 cm bore)
    q.x = R.holePos.x + dx / r * (HR - 0.01); q.z = R.holePos.z + dz / r * (HR - 0.01);
    return true;
  } }];
  R.iceLine = line;
  const aug = auger();
  const tu = tipUp();
  scene.add(rod.group, bob.group, jig, lineMesh, aug.group, tu.group);
  R.parts = [rod.group, bob.group, jig, lineMesh, aug.group, tu.group];
  R.rod = rod; R.line = { vib: 0 };
  R.camOffset = new THREE.Vector3();
  R.fovT = 56;
  R.camBias = null;

  /* the hole: a 16 cm bore through clear blue ice with stacked growth layers, a wet grey
     ring of slush at the rim, and the shavings the auger threw out lying in a soft low ring */
  const HR = 0.105;   // a 21 cm bore: an 8-inch auger
  // the bore wall: clear ice, lit from above, going dark toward the water
  const iceWallMat = new THREE.MeshPhysicalMaterial({ color: 0x5c93a8, roughness: 0.1, transmission: 0.25, thickness: 0.05, side: THREE.BackSide, emissive: 0x08202a, emissiveIntensity: 0.25 });
  iceWallMat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vIY;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvIY = position.y;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vIY;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        // growth layers in the ice and trapped bubbles; whiter snow-ice in the top few cm
        float band = 0.85 + 0.15 * sin(vIY * 160.0) * sin(vIY * 37.0);
        diffuseColor.rgb *= band;
        // white snow-ice in the top 3 cm, then the bore darkens down toward the water
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.91, 0.95), smoothstep(-0.03, 0.0, vIY));
        diffuseColor.rgb *= 0.35 + 0.65 * smoothstep(-0.22, -0.01, vIY);`);
  };
  const shavingMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
  function makeHole() {
    const g = new THREE.Group();
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(HR, HR * 0.98, ICE, 40, 8, true), iceWallMat);
    wall.position.y = -ICE / 2;
    // the shavings: a low lumpy ring from the rim out, wet and grey near the water
    {
      const RS = 48, AS = 64;
      const pos = [], col = [], idx = [];
      for (let i = 0; i <= RS; i++) for (let j = 0; j <= AS; j++) {
        const u = i / RS, a = (j / AS) * Math.PI * 2;
        // an irregular ring 25–35 cm out, thrown further on one side
        const rOut = 0.165 + 0.022 * Math.sin(a * 3 + 0.7) * Math.sin(a * 2) + 0.022 * Math.cos(a - 0.6) + 0.008 * Math.sin(a * 9);
        const r = lerp(HR, rOut, Math.pow(u, 1.15));
        // thicker on the side the auger threw them, lumpy everywhere
        const side = 0.65 + 0.35 * Math.cos(a - 0.6);
        const n = 0.7 + 0.3 * Math.sin(a * 7 + u * 9) * Math.sin(a * 3 + 1.1) + 0.15 * Math.sin(a * 19 + u * 30);
        // chips, not a sheet: a lumpy low bank that is highest just outside the rim
        const lump = 0.6 + 0.4 * Math.sin(a * 13 + u * 21) * Math.sin(a * 5 + u * 8 + 0.6) + 0.25 * Math.sin(a * 31 + u * 44);
        const h = 0.045 * Math.sin(Math.PI * Math.min(1, u * 1.3)) * Math.pow(1 - u, 1.1) * side * n * lump;
        pos.push(Math.cos(a) * r, h, Math.sin(a) * r);
        // shavings match the snow, wet grey slush at the lip, a darker damp ring under them
        const wet = 1 - smooth(0.0, 0.22, u);
        const c = lerp(0.74, 0.36, wet) * (0.92 + 0.08 * Math.sin(a * 17 + 2.3) * Math.sin(a * 7));
        col.push(c * 0.95, c * 0.98, c);
      }
      for (let i = 0; i < RS; i++) for (let j = 0; j < AS; j++) { const a0 = i * (AS + 1) + j, b0 = a0 + AS + 1; idx.push(a0, a0 + 1, b0, b0, a0 + 1, b0 + 1); }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      geo.setIndex(idx); geo.computeVertexNormals();
      const ring = new THREE.Mesh(geo, shavingMat); ring.receiveShadow = true; ring.castShadow = true;
      g.add(ring);
    }
    g.add(wall);
    // the water in the bore: dark, a few cm below the ice surface, slush floating on it
    const hw = new THREE.Mesh(new THREE.CircleGeometry(HR * 0.99, 40), new THREE.MeshPhysicalMaterial({ color: 0x050c10, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.05 }));
    hw.rotation.x = -Math.PI / 2; hw.position.y = -0.03; g.add(hw);
    const slushTex = customCutoutAlphaTex('ice_auger_slush_snow_ring_cutout', {
      size: 512,
      low: 8,
      high: 42,
      chromaWeight: 0.54,
      clampEdge: true
    });
    const slushG = new THREE.RingGeometry(HR * 0.62, HR * 0.99, 40, 2);
    const slushM = new THREE.Mesh(slushG, new THREE.MeshStandardMaterial({
      map: slushTex,
      alphaMap: slushTex,
      color: 0xd7e3ea,
      side: THREE.DoubleSide,
      transparent: true,
      alphaTest: 0.10,
      roughness: 0.5,
      depthWrite: false
    }));
    slushM.rotation.x = -Math.PI / 2; slushM.position.y = -0.028; g.add(slushM);
    // a few loose chips on top
    const chipGeo = new THREE.DodecahedronGeometry(0.008, 0); chipGeo.scale(1.3, 0.4, 1);
    const chips = new THREE.InstancedMesh(chipGeo, new THREE.MeshStandardMaterial({ color: 0xe8f0f4, roughness: 0.3 }), 70);
    const o = new THREE.Object3D();
    for (let i = 0; i < 70; i++) {
      const a = rand(-3, 3), r = HR + 0.02 + Math.pow(Math.random(), 1.6) * 0.16;
      o.position.set(Math.cos(a) * r, 0.02 * Math.max(0, 1 - r / 0.25) + 0.004, Math.sin(a) * r);
      o.rotation.set(rand(-0.3, 0.3), rand(0, 6), rand(-0.3, 0.3)); o.scale.setScalar(rand(0.4, 1.4));
      o.updateMatrix(); chips.setMatrixAt(i, o.matrix);
    }
    chips.castShadow = true;
    g.add(chips);
    // seen from below: daylight pouring through the hole
    const glow = new THREE.Mesh(new THREE.CircleGeometry(HR, 24), new THREE.MeshBasicMaterial({ color: 0xdff4ff }));
    glow.rotation.x = Math.PI / 2; glow.position.y = -ICE - 0.002;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(HR, 0.9, 6, 20, 1, true), new THREE.ShaderMaterial({
      uniforms: { uTime: SHARED_TIME },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform float uTime; varying vec2 vUv; void main(){ float a = pow(vUv.y, 2.2) * 0.22 * (0.8 + 0.2 * sin(vUv.x * 40.0 + uTime)); gl_FragColor = vec4(vec3(0.75, 0.92, 1.0) * a, 1.0); }',
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
    }));
    shaft.position.y = -ICE - 3;
    g.add(glow, shaft);
    g.visible = false;
    return g;
  }
  const hole = makeHole();
  const tipHole = makeHole();
  scene.add(hole, tipHole);

  R.spotIdx = 0;
  R.holePos = new THREE.Vector3();
  R.tipPos = new THREE.Vector3();
  R.jigPos = new THREE.Vector3();
  R.jigDepth = 0; R.jigV = 0;
  R.fishers = [];
  R.flasher = {
    maxD: 12,
    bottom: 6,
    jig: 0,
    fish: [],
    inZone: false,
    mergeLock: false,
    bite: false,
    closeness: 0,
    status: 'scan',
    promptZh: '',
    promptEn: ''
  };

  /* Spring-bobber bead bite pulse + circular flasher dial intuitive status overlay */
  const bobPulseMat = new THREE.ShaderMaterial({
    uniforms: { uTime: SHARED_TIME, uAlpha: { value: 0 }, uBite: { value: 0 } },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      uniform float uTime, uAlpha, uBite;
      varying vec2 vUv;
      void main() {
        float r = length(vUv - 0.5) * 2.0;
        if (r > 1.0) discard;
        float ringR = mix(0.32, 0.78, fract(uTime * 2.6));
        float ring = exp(-pow((r - ringR) / 0.11, 2.0)) * (1.0 - ringR) * uBite;
        float core = exp(-r * r * 7.5) * (0.35 + 0.65 * uBite);
        vec3 col = mix(vec3(1.0, 0.68, 0.24), vec3(1.0, 0.42, 0.12), uBite * 0.6);
        float a = uAlpha * (core + ring * 1.15) * (1.0 - smoothstep(0.82, 1.0, r));
        gl_FragColor = vec4(col * a, a);
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending
  });
  const bobPulse = new THREE.Mesh(new THREE.PlaneGeometry(0.075, 0.075), bobPulseMat);
  bobPulse.frustumCulled = false;
  bobPulse.renderOrder = 5;
  bobPulse.visible = false;
  bobPulse.userData.noAO = true;
  scene.add(bobPulse);
  R.parts.push(bobPulse);

  let flasherCueEl = null, lastCueKey = '';
  function hideFlasherCue() {
    if (flasherCueEl && flasherCueEl.style.opacity !== '0') {
      flasherCueEl.style.opacity = '0';
      flasherCueEl.style.transform = 'translateX(-50%) scale(0.95)';
    }
    lastCueKey = '';
  }
  function syncFlasherCue() {
    if (typeof document === 'undefined') return;
    const flEl = document.getElementById('flasher');
    if (!flEl || flEl.classList.contains('hidden')) { hideFlasherCue(); return; }
    const rect = flEl.getBoundingClientRect();
    if (rect.width < 24 || rect.height < 24) { hideFlasherCue(); return; }
    // Avoid duplicate label if another HUD layer already renders the exact convergence prompt
    if (flEl.dataset && flEl.dataset.nativeCue === '1') { hideFlasherCue(); return; }
    const isEn = document.documentElement.lang === 'en' || (profile && profile.lang === 'en');
    const txt = isEn ? R.flasher.promptEn : R.flasher.promptZh;
    if (!txt) { hideFlasherCue(); return; }
    if (!flasherCueEl || !flasherCueEl.isConnected) {
      flasherCueEl = document.getElementById('ice-flasher-cue') || document.createElement('div');
      flasherCueEl.id = 'ice-flasher-cue';
      Object.assign(flasherCueEl.style, {
        position: 'fixed',
        zIndex: '28',
        pointerEvents: 'none',
        whiteSpace: 'nowrap',
        padding: '3px 9px',
        borderRadius: '999px',
        fontSize: '11.5px',
        fontWeight: '600',
        letterSpacing: '0.02em',
        lineHeight: '1.35',
        backdropFilter: 'blur(5px)',
        transition: 'opacity 0.14s ease, transform 0.14s ease, background 0.14s ease, border-color 0.14s ease',
        opacity: '0',
        transform: 'translateX(-50%) scale(0.95)'
      });
      document.body.appendChild(flasherCueEl);
    }
    flasherCueEl.style.left = `${Math.round(rect.left + rect.width * 0.5)}px`;
    flasherCueEl.style.top = `${Math.max(8, Math.round(rect.top - 24))}px`;
    const key = `${R.flasher.status}|${txt}`;
    if (key !== lastCueKey) {
      lastCueKey = key;
      flasherCueEl.textContent = txt;
      if (R.flasher.bite) {
        Object.assign(flasherCueEl.style, {
          color: '#fff9eb',
          background: 'rgba(186, 52, 18, 0.90)',
          border: '1px solid rgba(255, 212, 118, 0.92)',
          boxShadow: '0 2px 12px rgba(255, 108, 36, 0.48)'
        });
      } else if (R.flasher.mergeLock) {
        Object.assign(flasherCueEl.style, {
          color: '#f7fbf4',
          background: 'rgba(20, 52, 42, 0.88)',
          border: '1px solid rgba(114, 232, 168, 0.78)',
          boxShadow: '0 2px 10px rgba(38, 168, 112, 0.32)'
        });
      } else {
        Object.assign(flasherCueEl.style, {
          color: '#f8f2e4',
          background: 'rgba(24, 34, 42, 0.84)',
          border: '1px solid rgba(246, 188, 88, 0.62)',
          boxShadow: '0 2px 8px rgba(0, 0, 0, 0.28)'
        });
      }
    }
    const pulseScale = R.flasher.bite ? 1 + 0.04 * Math.sin((R.t || 0) * 16) : 1;
    flasherCueEl.style.opacity = '1';
    flasherCueEl.style.transform = `translateX(-50%) scale(${pulseScale.toFixed(3)})`;
  }

  const flasherProxyCanvas = document.createElement('canvas');
  flasherProxyCanvas.width = flasherProxyCanvas.height = 440;
  {
    const g = flasherProxyCanvas.getContext('2d');
    g.fillStyle = '#091017';
    g.fillRect(0, 0, 440, 440);
    g.strokeStyle = '#1f3944';
    g.lineWidth = 12;
    g.beginPath();
    g.arc(220, 220, 162, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = '#9cff8a';
    g.font = '700 32px Inter, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('FLASHER', 220, 220);
  }
  const flasherScreenTex = new THREE.CanvasTexture(flasherProxyCanvas);
  flasherScreenTex.colorSpace = THREE.SRGBColorSpace;
  flasherScreenTex.generateMipmaps = false;
  flasherScreenTex.minFilter = THREE.LinearFilter;
  flasherScreenTex.magFilter = THREE.LinearFilter;

  function makeIceFlasherUnit() {
    const root = new THREE.Group();
    const pod = new THREE.Group();
    root.add(pod);

    const shellMat = new THREE.MeshStandardMaterial({ color: 0x22272b, roughness: 0.54, metalness: 0.18 });
    const crimsonMat = new THREE.MeshStandardMaterial({ color: 0x8e1f21, roughness: 0.42, metalness: 0.12 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x88929b, roughness: 0.26, metalness: 0.66 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xbc8e3f, roughness: 0.34, metalness: 0.72 });
    const rubberMat = new THREE.MeshStandardMaterial({ color: 0x202327, roughness: 0.92, metalness: 0.02 });
    const snowMat = new THREE.MeshStandardMaterial({ color: 0xf2f7fb, roughness: 0.98, metalness: 0.0, transparent: true, opacity: 0.88 });
    const screenMat = new THREE.MeshStandardMaterial({
      map: flasherScreenTex,
      emissiveMap: flasherScreenTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 1.35,
      roughness: 0.18,
      metalness: 0.04
    });

    const sled = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.022, 0.22), rubberMat);
    sled.position.y = 0.012;
    root.add(sled);
    const sledLip = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.010, 0.24), snowMat);
    sledLip.position.set(0, 0.025, 0.0);
    root.add(sledLip);

    const shell = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.14, 0.18), shellMat);
    shell.position.y = 0.10;
    pod.add(shell);
    const shellCap = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.028, 0.19), crimsonMat);
    shellCap.position.set(0, 0.17, 0.0);
    pod.add(shellCap);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.205, 0.105, 0.11), shellMat);
    visor.position.set(0, 0.117, 0.076);
    pod.add(visor);
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.176, 0.095, 0.014), trimMat);
    bezel.position.set(0, 0.116, 0.137);
    pod.add(bezel);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.156, 0.084), screenMat);
    screen.position.set(0, 0.116, 0.1455);
    pod.add(screen);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.064, 0.008, 10, 28, Math.PI), trimMat);
    handle.rotation.z = Math.PI;
    handle.position.set(0, 0.196, -0.012);
    pod.add(handle);
    const handleLegL = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.050, 12), trimMat);
    handleLegL.position.set(-0.054, 0.176, -0.012);
    const handleLegR = handleLegL.clone();
    handleLegR.position.x = 0.054;
    pod.add(handleLegL, handleLegR);
    for (let i = 0; i < 2; i++) {
      const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.020, 18), brassMat);
      knob.rotation.x = Math.PI / 2;
      knob.position.set(-0.050 + i * 0.10, 0.074, 0.103);
      pod.add(knob);
      const grip = new THREE.Mesh(new THREE.TorusGeometry(0.0145, 0.0032, 6, 18), rubberMat);
      grip.rotation.y = Math.PI / 2;
      grip.position.copy(knob.position).add(W[21].set(0, 0, 0.0105));
      pod.add(grip);
    }
    const snowDust = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.010, 0.11), snowMat);
    snowDust.position.set(0.012, 0.175, 0.010);
    pod.add(snowDust);
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.16, 10), rubberMat);
    cable.position.set(-0.084, 0.055, -0.032);
    cable.rotation.z = 0.54;
    root.add(cable);

    pod.rotation.x = -0.18;
    root.position.y = 0.002;
    root.traverse((o) => {
      if (o.isMesh) {
        o.frustumCulled = false;
        o.castShadow = false;
        o.receiveShadow = true;
        o.userData = o.userData || {};
        o.userData.noAO = true;
      }
    });
    return { group: root, screenMat };
  }

  const flasherUnit = makeIceFlasherUnit();
  scene.add(flasherUnit.group);
  R.parts.push(flasherUnit.group);
  let liveFlasherCanvas = null;
  let nextFlasherTexAt = 0;
  function syncFlasherScreen(force = false) {
    const flEl = typeof document !== 'undefined' ? document.getElementById('flasher') : null;
    const canvas = flEl && flEl.querySelector ? flEl.querySelector('canvas') : null;
    if (canvas && canvas.width > 0 && flasherScreenTex.image !== canvas) {
      flasherScreenTex.image = canvas;
      liveFlasherCanvas = canvas;
      flasherScreenTex.needsUpdate = true;
    } else if (canvas) {
      liveFlasherCanvas = canvas;
    }
    if (force || ((R.t || 0) >= nextFlasherTexAt && (liveFlasherCanvas || canvas))) {
      flasherScreenTex.needsUpdate = true;
      nextFlasherTexAt = (R.t || 0) + 0.05;
    }
    flasherUnit.screenMat.emissiveIntensity = R.flasher.bite ? 1.95 : R.flasher.mergeLock ? 1.58 : 1.35;
  }
  function placeFlasherUnit() {
    const side = rightDir();
    const back = fwdDir();
    const gp = flasherUnit.group.position;
    gp.copy(R.holePos).addScaledVector(side, 0.42).addScaledVector(back, -0.12);
    gp.y = Math.max(0, spot.heightFn ? spot.heightFn(gp.x, gp.z) : 0) + 0.002;
    const eye = W[22].copy(R.holePos).addScaledVector(back, -0.54).addScaledVector(side, 0.08);
    const dx = eye.x - gp.x;
    const dz = eye.z - gp.z;
    flasherUnit.group.rotation.y = Math.atan2(dx, dz);
  }

  const fwdDir = () => yawDir(game.camYaw, 0, W[3]);
  const rightDir = () => yawRight(game.camYaw, W[4]);

  function place(idx) {
    const hs = spot.holes[idx];
    R.spotIdx = idx;
    R.holePos.set(hs.x, 0, hs.z);
    // the angler stands 0.85 m behind the hole to drill, facing the camera's way
    const stand = W[0].copy(R.holePos).addScaledVector(fwdDir(), -0.3);
    R.standTarget = new THREE.Vector3(stand.x - spot.angler.x, 0, stand.z - spot.angler.z);
    R.bottom = spot.depthAt(hs.x, hs.z);
    R.flasher.maxD = Math.ceil((R.bottom + 1) / 3) * 3;
    R.flasher.bottom = R.bottom;
    placeFlasherUnit();
    R.tipPos.copy(R.holePos).addScaledVector(rightDir(), 2.0).addScaledVector(fwdDir(), 2.2);
    tu.group.position.copy(R.tipPos); tu.group.rotation.y = game.camYaw + 0.4;
    tipHole.position.copy(R.tipPos); tipHole.visible = true;
    tu.flagArm.rotation.z = Math.PI / 2 - 0.1;
    R.flag = null; R.nextFlag = rand(70, 160);
  }

  R.reset = () => {
    R.headDir = null; R.headPitch = 0; R.mouthPos = null; R.roll = 0; R.rollSide = 0;
    R.state = 'drill'; R.drill = 0; R.crankA = 0; R.augT = 0;
    hole.visible = false; water.mesh.visible = false; bobPulse.visible = false;
    R.flasher.inZone = false; R.flasher.mergeLock = false; R.flasher.bite = false; R.flasher.promptZh = ''; R.flasher.promptEn = '';
    hideFlasherCue();
    if (spot.cutHole) spot.cutHole(0, 0, 0);
    aug.group.visible = true; aug.group.rotation.set(0, 0, 0);
    R.jigDepth = 0; R.jigV = 0; R.letting = false;
    R.jigGlideX = 0; R.jigGlideZ = 0; R.jigFlutterT = 0; R.jigFallSide = 1;
    reel.setBail(false);
    clearFishers();
    place(R.spotIdx);
    flasherUnit.group.visible = false;
    bus.emit('hint', 'iceDrill');
  };
  R.resetAfterCatch = () => {
    R.state = 'ready'; R.jigDepth = 0; R.jigV = 0; R.letting = false; R.fight = null; R.fish = null;
    R.jigGlideX = 0; R.jigGlideZ = 0; R.jigFlutterT = 0;
    reel.setBail(false);
    bobPulse.visible = false;
    R.flasher.inZone = false; R.flasher.mergeLock = false; R.flasher.bite = false; R.flasher.promptZh = ''; R.flasher.promptEn = '';
    hideFlasherCue();
    rod.group.visible = true; lineMesh.visible = true; jig.visible = true;
    bus.emit('hint', 'iceReady');
  };

  function clearFishers() { R.fishers.forEach((f) => releaseHookedFish(game, f.model)); R.fishers = []; }

  /* ---------- per frame ---------- */
  let crunchT = 0, breathT = 2;
  R.update = (dt, inp) => {
    R.t += dt;
    rod.tremble = 0;
    const ih = getIceHold();
    // walking between holes and sitting down on the bucket
    const sitting = ['ready', 'drop', 'jig', 'bite', 'fight', 'landing', 'reveal'].includes(R.state) && !R.walking;
    const target = W[1].copy(R.walkTo || R.standTarget || W[2].set(0, 0, 0));
    if (!R.walkTo) target.addScaledVector(fwdDir(), -(R.sitBack || 0));
    const before = R.camOffset.clone();
    R.camOffset.x = damp(R.camOffset.x, target.x, R.walkTo ? 1.6 : 4, dt);
    R.camOffset.z = damp(R.camOffset.z, target.z, R.walkTo ? 1.6 : 4, dt);
    const moving = before.distanceTo(R.camOffset) / Math.max(dt, 1e-3);
    R.walkPhase = (R.walkPhase || 0) + moving * dt * 5.5;
    const bobY = moving > 0.3 ? Math.abs(Math.sin(R.walkPhase)) * 0.035 : 0;
    R.camOffset.y = damp(R.camOffset.y, (sitting ? ih.sitY : 0) + bobY, 3, dt);
    // sitting down means a step back onto the bucket, framing the hole cleanly above the bottom UI
    R.sitBack = damp(R.sitBack || 0, sitting && !R.handing ? ih.sitBack : 0, 3, dt);
    const fb = fwdDir();
    R.camOffset.x -= fb.x * (R.sitBack - (R._sb || 0)); R.camOffset.z -= fb.z * (R.sitBack - (R._sb || 0));
    R._sb = R.sitBack;
    if (moving > 0.3 && Math.random() < dt * moving * 2.2) sfx.crunch(0.35);       // footsteps in snow
    // breath in the cold air
    breathT -= dt;
    if (breathT <= 0) {
      breathT = rand(3.2, 4.6);
      const at = W[5].copy(cam.position).addScaledVector(fwdDir(), 0.5); at.y -= 0.18;
      const day = game.sky ? 1 - game.sky.current.night * 0.8 : 1;
      for (let i = 0; i < 6; i++) fx.normal.spawn(at.x + rand(-0.03, 0.03), at.y, at.z + rand(-0.03, 0.03), { life: 1.4 + Math.random(), vx: fwdDir().x * 0.3 + rand(-0.05, 0.05), vy: 0.1, vz: fwdDir().z * 0.3, drag: 1.2, size: 0.035, grow: 2.5, alpha: 0.07 * day, color: [0.92, 0.95, 1.0] });
    }
    // relocate
    if (inp.keyR && ['drill', 'ready', 'jig', 'drop'].includes(R.state)) {
      R.spotIdx = (R.spotIdx + 1) % spot.holes.length;
      reel.turn(0, dt);
      R.reset();
      bus.emit('toast', `iceMove:${R.spotIdx}`);
    }
    tipUpUpdate(dt, inp);
    const b = holdBase(cam, game.camYaw, 'inline', V[13], { lead: R.fight ? (R.holeK || 0) : 0 });
    const handsOn = !!(game.arms && game.arms.right && game.arms.right.group && game.arms.right.group.visible);
    if (!handsOn && sitting) {
      // Raise the short UL ice rod and place its handle on the right so the blank, orange tip
      // and spring bobber angle cleanly toward the hole center well above the bottom UI bar.
      const cR = W[18].set(1, 0, 0).applyQuaternion(cam.quaternion);
      const cU = W[19].set(0, 1, 0).applyQuaternion(cam.quaternion);
      const cF = W[20].set(0, 0, -1).applyQuaternion(cam.quaternion);
      b.addScaledVector(cR, ih.right).addScaledVector(cU, ih.up).addScaledVector(cF, ih.fwd);
    }
    let liftTipAdd = 0;
    if (R.state === 'drill') {
      drillUpdate(dt, inp);
      rod.group.visible = false; bob.group.visible = false; bobPulse.visible = false; lineMesh.visible = false; jig.visible = false;
      flasherUnit.group.visible = false;
      hideFlasherCue();
      R.camBias = { pitch: -0.62, yaw: 0 };
      return;
    }
    // seated: frame the water hole comfortably above the bottom hint bar, rod entering from right
    R.camBias = R.state === 'hand' || R.state === 'tipland' ? { pitch: -0.62, yaw: 0 } : { pitch: ih.camPitch, yaw: ih.camYaw };
    // as a fish comes up the bore the angler leans over the hole to see it
    if (R.state === 'fight' && R.holeK > 0.01) R.camBias = { pitch: lerp(ih.camPitch, -0.34, R.holeK), yaw: lerp(ih.camYaw, 0.02, R.holeK) };
    if (R.state === 'hand' || R.state === 'tipland') { bobPulse.visible = false; hideFlasherCue(); handUpdate(dt, inp); return; }
    placeFlasherUnit();
    flasherUnit.group.visible = hole.visible && !['hand', 'tipland'].includes(R.state);
    syncFlasherScreen();
    rod.group.visible = true; bob.group.visible = true; lineMesh.visible = R.state !== 'reveal'; jig.visible = !['fight', 'landing', 'reveal'].includes(R.state);
    if (R.state === 'ready') {
      R.jigDepth = 0;
      if (inp.pressed) { R.state = 'drop'; reel.setBail(true); sfx.click(); bus.emit('hint', 'iceDrop'); }
    } else if (R.state === 'drop') {
      // free spool: the jig flutters down; click again to stop it, or it stops on the bottom
      R.jigV = damp(R.jigV, -0.95, 3, dt);
      R.jigDepth = Math.min(R.bottom - 0.05, R.jigDepth - R.jigV * dt);
      // free spool: the spool runs on its own as the jig takes line; the handle stays still
      reel.turn(0, dt); if (reel.payOut) reel.payOut(Math.max(0, -R.jigV) * dt);
      if (inp.pressed || R.jigDepth >= R.bottom - 0.06) {
        if (R.jigDepth >= R.bottom - 0.06) { sfx.thud(); bus.emit('cast-grade', 'bottom'); }
        R.state = 'jig'; reel.setBail(false); R.lastLift = R.t; R.liftCount = 0; R.nextFish = rand(3, 8);
        bus.emit('hint', 'iceJig');
      }
    } else if (R.state === 'jig' || R.state === 'bite') {
      jigUpdate(dt, inp);
      const biteTipNod = R.state === 'bite' ? -(0.052 + 0.068 * (R.dipT || 0.7)) : -(R.probeDip || 0) * 0.06;
      liftTipAdd = (R.liftT || 0) * 0.28 + biteTipNod;
    } else if (R.state === 'fight' || R.state === 'landing') {
      fightUpdate(dt, inp);
      const iceActivePump = !!(R.state === 'fight' && R.fight && R.fight.pumpLift);
      const iceTau = (R.fight && R.fight.tauLift) || pumpTauLiftFor((R.catch && R.catch.weightKg) || 0.8);
      R.pumpVisK = damp(R.pumpVisK || 0, iceActivePump ? 1 : 0, iceActivePump ? (1 / iceTau) : 8.6, dt);
      b.y += 0.11 * (R.pumpVisK || 0);
      const iceUsePump = ((profile && profile.settings && profile.settings.fightControl) || 'pump') !== 'classic';
      liftTipAdd = R.state === 'landing' ? 0.38 + swingHoistPitchAdd(game) : iceUsePump ? (iceActivePump ? 0.62 : (inp.down ? 0.06 : 0.14)) : (inp.down ? 0.30 : 0.14);
    } else if (R.state === 'reveal') {
      R.pumpVisK = 0;
      liftTipAdd = 0.12;
    } else {
      R.pumpVisK = damp(R.pumpVisK || 0, 0, 8, dt);
    }
    R.liftT = Math.max(0, (R.liftT || 0) - dt * 3.2);
    // Aim diagonally from the raised right-hand grip so the spring bobber's eye hovers cleanly
    // over the center of the water bore, with both rod and hole well above the bottom UI bar.
    {
      const dx = R.holePos.x - b.x, dz = R.holePos.z - b.z, h = Math.hypot(dx, dz), L = rod.length;
      const yawH = Math.atan2(-dx, -dz);
      let wantPitch;
      if (!handsOn && sitting) {
        const wantTipY = ih.tipHoverY + liftTipAdd;
        wantPitch = Math.atan2(wantTipY - b.y, Math.max(0.22, h - 0.085));
      } else {
        const aimPitch = h < L * 0.98 ? -Math.acos(clamp(h / L, 0, 1)) : -0.05;
        wantPitch = aimPitch + liftTipAdd * 1.4;
      }
      const iceTauNow = (R.fight && R.fight.tauLift) || 0.20;
      const pRate = R.state === 'fight' ? (R.fight && R.fight.pumpLift ? (1 / iceTauNow) : 9.2) : 12;
      R.pitch = damp(R.pitch == null ? wantPitch : R.pitch, clamp(wantPitch, -1.15, 0.96), pRate, dt);
      rod.pose(b, yawDir(yawH, R.pitch, W[6]));
    }
    // the line pulls the tip toward the hole; a fish pulls hard
    R.iceNod = Math.max(0, (R.iceNod || 0) - dt * 3.5);
    R.probeDip = damp(R.probeDip || 0, 0, 8, dt);
    const tip = rod.tipPos;
    const pullTarget = (R.state === 'fight' || R.state === 'landing')
      ? (R.state === 'fight' && R.mouthPos ? R.mouthPos : (R.fishPos || R.holePos))
      : R.holePos;
    const pull = (R.state === 'fight' || R.state === 'landing')
      ? (R.tension || 0.06) * 9.8
      : 0.25 + ((R.biteDip || 0) * 2.35 + (R.probeDip || 0) * 0.55) * 1.95;
    const force = W[7].subVectors(pullTarget, tip);
    if (force.lengthSq() > 1e-6) force.normalize().multiplyScalar(pull);
    else force.set(0, -pull, 0);
    rod.load(force, R.iceNod || 0);
    rod.update(dt);
    rodLine.update();
    // the spool: the line out is the jig's depth plus the bit above the ice
    if (reel.setLineOut) reel.setLineOut(R.jigDepth + ICE + 0.5);
    // the spring bobber on the tip: crisp fast-attack downward snap on a bite
    R.biteDip = damp(R.biteDip || 0, R.state === 'bite' ? R.dipT : 0, R.state === 'bite' ? 32 : 16, dt);
    const fightBob = R.state === 'fight' ? 0.9 : R.state === 'landing' ? clamp((R.tension || 0.06) * 0.75, 0.04, 0.9) : 0;
    bob.set(tip, rod.axis, clamp((R.biteDip || 0) * 1.05 + (R.probeDip || 0) + fightBob + (R.state === 'drop' ? 0.1 : 0) + Math.sin(R.t * 2.1) * 0.01, 0, 1));
    bob.group.updateMatrixWorld(true);
    const bobEnd = bob.endPos(W[8]);
    // Subtle strike-bead glint on the flat spring bobber eye when a fish probes or bites
    const wantBobGlow = R.state === 'bite' ? 1.0 : (R.probeDip || 0) > 0.04 ? 0.35 : 0.0;
    R._bobGlow = damp(R._bobGlow || 0, wantBobGlow, wantBobGlow > 0.5 ? 24 : 10, dt);
    if (R._bobGlow > 0.02 && bob.group.visible) {
      bobPulse.position.copy(bobEnd);
      bobPulse.quaternion.copy(cam.quaternion);
      bobPulseMat.uniforms.uAlpha.value = R._bobGlow;
      bobPulseMat.uniforms.uBite.value = R.state === 'bite' ? 1.0 : 0.0;
      bobPulse.visible = true;
    } else {
      bobPulse.visible = false;
    }
    // the jig on the line
    const target2 = R.state === 'fight' || R.state === 'landing'
      ? (R.state === 'fight' && R.mouthPos ? R.mouthPos : R.fishPos)
      : R.jigPos.set(
        R.holePos.x + (R.jigGlideX || 0) + Math.sin(R.t * 0.7) * 0.03 * R.jigDepth * 0.2,
        -ICE - R.jigDepth,
        R.holePos.z + (R.jigGlideZ || 0) + Math.cos(R.t * 0.5) * 0.03 * R.jigDepth * 0.2
      );
    // back to just under the hole after a fish: reeled up, not snapped there
    if (R.state === 'ready' || R.state === 'reveal') {
      const want = W[11].set(R.holePos.x, water.level - 0.08, R.holePos.z);
      if (R.jigPos.distanceTo(want) > 0.2) R.jigPos.lerp(want, 1 - Math.exp(-6 * dt)); else R.jigPos.copy(want);
    }
    jig.position.copy(R.jigPos);
    jig.rotation.set(0.2 + (R.jigV > 0.2 ? -0.6 : R.jigV < -0.2 ? 0.5 : 0), R.t * 0.4 + Math.sin(R.t * 9) * (Math.abs(R.jigV) * 0.6), Math.sin(R.t * 13) * Math.abs(R.jigV) * 0.4);
    // line: from the bobber's end straight down through the hole to the jig
    const top = W[9].set(bobEnd.x, water.level, bobEnd.z);
    top.x = lerp(top.x, R.holePos.x, 0.5); top.z = lerp(top.z, R.holePos.z, 0.5);
    // the jig's weight holds it straight; in landing, soft guide slack drapes cleanly to the fish
    const iceLandSlack = R.state === 'landing' ? smooth(0.20, 0.065, R.tension || 0.06) * 0.028 : 0;
    line.length = Math.max(bobEnd.distanceTo(target2) * 1.002 + iceLandSlack, 0.05);
    line.step(dt, bobEnd, target2, { time: game.time });
    // the circular flasher: mark convergence detection (`inZone` / `mergeLock` / `bite`)
    const jigD = ['drop', 'jig', 'bite'].includes(R.state)
      ? clamp(-(R.jigPos.y + ICE), 0, R.bottom)
      : R.state === 'fight'
        ? clamp(-(R.fishPos.y + ICE), 0, R.bottom)
        : -1;
    let anyInZone = false, anyMerge = false, bestClose = 0;
    const fishMarks = R.fishers.map((f) => {
      const fd = clamp(-(f.pos.y + ICE), 0, R.bottom);
      const near = clamp(1 - Math.hypot(f.pos.x - R.holePos.x, f.pos.z - R.holePos.z) / 2.5, 0, 1);
      const dd = jigD >= 0 ? Math.abs(fd - jigD) : 99;
      const inZone = ['jig', 'bite'].includes(R.state) && near > 0.28 && dd < 0.95;
      const mergeLock = ['jig', 'bite'].includes(R.state) && ((near > 0.58 && dd < 0.34) || (R.state === 'bite' && f === R.biter));
      const closeness = jigD >= 0 ? clamp(1 - dd / 1.1, 0, 1) * near : 0;
      if (inZone) anyInZone = true;
      if (mergeLock) anyMerge = true;
      if (closeness > bestClose) bestClose = closeness;
      return {
        d: fd,
        s: Math.min(1, f.c.weightKg / 3 + 0.3),
        near,
        interest: f.interest,
        inZone,
        mergeLock
      };
    });
    const isBite = R.state === 'bite';
    R.flasher.jig = jigD;
    R.flasher.fish = R.state === 'fight'
      ? [{ d: jigD, s: 1, near: 1, interest: 1, inZone: true, mergeLock: true }]
      : fishMarks;
    R.flasher.inZone = isBite || anyInZone;
    R.flasher.mergeLock = isBite || anyMerge;
    R.flasher.bite = isBite;
    R.flasher.closeness = isBite ? 1 : bestClose;
    const nextStatus = isBite ? 'bite' : anyMerge ? 'mergeLock' : anyInZone ? 'inZone' : 'scan';
    const prevStatus = R.flasher.status;
    R.flasher.status = nextStatus;
    R.flasher.promptZh = isBite
      ? '★ 点头了 · 提竿！'
      : anyMerge
        ? '● 鱼饵重合 · 轻抖等顿口'
        : anyInZone
          ? '◎ 鱼影靠拢 · 稳住停顿'
          : '';
    R.flasher.promptEn = isBite
      ? '★ Bobber nod · Strike!'
      : anyMerge
        ? '● Marks merged · Micro-shimmy & pause'
        : anyInZone
          ? '◎ Fish rising · Hold steady'
          : '';
    if (nextStatus !== prevStatus) bus.emit('flasher-state', R.flasher);
    syncFlasherCue();
  };

  /* ---------- drilling ---------- */
  function drillUpdate(dt, inp) {
    const gp = W[0].copy(R.holePos);
    const down = inp.down;
    if (down) {
      R.crankA += dt * 9;
      R.drill = Math.min(1, R.drill + dt / 3.2);
      crunchT -= dt;
      if (crunchT <= 0) { crunchT = 0.075 + Math.random() * 0.04; sfx.crunch(0.6 + R.drill * 0.4); }
      // chips spin off the flights
      for (let i = 0; i < 3; i++) {
        const a = R.crankA * 3 + Math.random() * 6;
        fx.normal.spawn(gp.x + Math.cos(a) * 0.08, 0.04, gp.z + Math.sin(a) * 0.08, {
          life: 0.5 + Math.random() * 0.4, vx: Math.cos(a) * rand(0.4, 1.2), vy: rand(0.4, 1.4), vz: Math.sin(a) * rand(0.4, 1.2), grav: 9.8, drag: 0.8,
          size: 0.012 + Math.random() * 0.016, alpha: 0.95, color: [0.95, 0.98, 1.0]
        });
      }
      game.shake = Math.max(game.shake || 0, 0.12);
    }
    aug.spin(R.crankA);
    const sink = R.drill * (ICE + 0.06);
    aug.group.position.set(gp.x, -sink, gp.z);
    if (R.drill >= 1 && R.state === 'drill') {
      // through: water rushes up the hole
      sfx.gurgle(); sfx.splash(0.4);
      for (let i = 0; i < 50; i++) {
        const a = Math.random() * 6.28;
        fx.normal.spawn(gp.x + Math.cos(a) * 0.05, 0.02, gp.z + Math.sin(a) * 0.05, { life: 0.6, vx: Math.cos(a) * 0.5, vy: rand(0.5, 1.6), vz: Math.sin(a) * 0.5, grav: 9.8, drag: 0.6, size: 0.012, alpha: 0.7, color: [0.55, 0.7, 0.78] });
      }
      hole.position.copy(gp); hole.visible = true;
      // cut the bore out of the ice sheet, or the solid sheet hides everything below it
      if (spot.cutHole) spot.cutHole(gp.x, gp.z, HR);
      water.mesh.position.set(gp.x, water.level, gp.z); water.mesh.visible = true;
      R.state = 'augerOut'; R.augT = 0;
      bus.emit('cast-grade', 'through');
    }
    // hands: right on the crank grip going round, left on the top knob
    R.armsPose = () => {
      aug.grip.updateWorldMatrix(true, false); aug.top.updateWorldMatrix(true, false);
      const gw = aug.grip.getWorldPosition(W[1]);
      const top = aug.top.getWorldPosition(W[2]).add(W[7].set(0, 0.03, 0));
      // right hand round the turning grip, thumb up; left hand cupped over the knob, pressing down
      return { right: { at: gw, axis: W[3].set(0, 1, 0), palm: W[4].subVectors(top, gw).setY(0).normalize(), pose: 'grip' }, left: { at: top, axis: W[5].copy(fwdDir()), palm: W[6].set(0, -1, 0), pose: 'rest' } };
    };
  }

  R.armsCustom = (arms, camera) => {
    /* The auger is turned by the drill, not by a hand in front of the lens: a hand that drags
       the forearm round about the elbow reads as a puppet, so while the hole is being cut the
       hands are simply not shown (the user allowed this outright). */
    if (R.state === 'drill') { arms.free(camera, {}); return true; }
    if (R.state === 'augerOut') { arms.free(camera, {}); return true; }
    if ((R.state === 'hand' || R.state === 'tipland') && R.handPose) { arms.free(camera, R.handPose); return true; }
    return false;
  };

  const prevUpdate = R.update;
  R.update = (dt, inp) => {
    if (R.state === 'augerOut') {
      // lift the auger clear and lay it on the ice
      R.augT += dt;
      const u = clamp(R.augT / 1.2, 0, 1);
      const side = W[0].copy(R.holePos).addScaledVector(rightDir(), -0.75).addScaledVector(fwdDir(), 0.3);
      aug.group.position.lerpVectors(R.holePos, side, smooth(0.45, 1, u));
      aug.group.position.y = Math.sin(Math.PI * Math.min(1, u * 1.4)) * 0.6 + (u > 0.7 ? -0.02 : 0);
      aug.group.rotation.z = smooth(0.4, 1, u) * (Math.PI / 2 - 0.05);
      aug.group.rotation.y = game.camYaw + 0.3;
      R.camBias = { pitch: -0.15, yaw: 0 };
      if (u >= 1) { R.state = 'ready'; bus.emit('hint', 'iceReady'); }
      return prevUpdate(dt, { ...inp, pressed: false, down: false });
    }
    return prevUpdate(dt, inp);
  };

  /* ---------- jigging and the fish that come to it ---------- */
  function jigUpdate(dt, inp) {
    // tap: lift the jig; hold: reel up slowly; right click: shimmy in place
    if (inp.pressed) {
      R.pressT = R.t;
      if (R.state === 'bite') return setHook();
      R.jigV = 1.3; R.liftT = 1; R.jigFallSide = -(R.jigFallSide || 1); R.lifts = (R.lifts || []).filter((t) => R.t - t < 4); R.lifts.push(R.t);
      R.lastLift = R.t; sfx.whoosh(0.08);
    }
    const lettingNow = !!(inp.letOut && R.state === 'jig');
    const windingNow = !!(inp.down && !lettingNow && R.t - (R.pressT || 0) > 0.3);
    if (windingNow) { R.jigDepth = Math.max(0.3, R.jigDepth - dt * 0.45 * (inp.gearMul || 1)); reel.turn(12 * (inp.gearMul || 1), dt, { gear: inp.gear || game.reelGear || 3, dragOut: 0 }); R.lastLift = R.t; }
    if (inp.rightPressed || (game.input && game.input.keyRightPressed && !game.uiBlock && !game.photo)) { R.shimmy = 1.2; R.lastLift = R.t - 0.4; }
    R.shimmy = Math.max(0, (R.shimmy || 0) - dt);
    // hold F: depress the free-spool trigger and let the jig drop deeper while crank stays still
    if (lettingNow) {
      if (!R.letting) { R.letting = true; reel.setBail(true); sfx.click(); }
      R.jigDepth = Math.min(R.bottom - 0.05, R.jigDepth + dt * 0.9);
      if (reel.payOut) reel.payOut(0.9 * dt);
      R.jigV = -0.4;
    } else if (R.letting) { R.letting = false; reel.setBail(false); sfx.click(); R.lastLift = R.t; }
    if (!windingNow) reel.turn(0, dt, { gear: inp.gear || game.reelGear || 3, dragOut: 0 });
    // Tungsten ice jig: fast initial lift, then a damped fall to terminal speed with a side-to-side flutter.
    const fallTarget = R.letting ? -0.42 : (R.shimmy > 0 ? -0.34 : -0.58);
    R.jigV = R.jigV > 0.18 ? damp(R.jigV, 0, 4.5, dt) : damp(R.jigV, fallTarget, 2.4, dt);
    R.jigDepth = clamp(R.jigDepth - R.jigV * dt * 0.55 + (R.jigV < 0.3 ? dt * 0.12 : 0) * 0, 0.2, R.bottom - 0.05);
    R.liftOffset = damp(R.liftOffset || 0, R.jigV > 0.2 ? 0.28 : 0, R.jigV > 0.2 ? 14 : 2.2, dt);
    R.jigPos.y = -ICE - R.jigDepth + R.liftOffset + (R.shimmy > 0 ? Math.sin(R.t * 40) * 0.008 : 0);
    const fallSpeed = Math.max(0, -R.jigV);
    if (fallSpeed > 0.08 || R.state === 'drop' || R.letting) {
      R.jigFlutterT = (R.jigFlutterT || 0) + dt * (5.4 + fallSpeed * 6.8 + (R.state === 'drop' ? 1.6 : 0));
      const glideAmp = clamp(0.004 + fallSpeed * 0.018 + (R.state === 'drop' ? 0.006 : 0), 0.004, 0.032);
      const glideSide = R.jigFallSide || 1;
      R.jigGlideX = damp(R.jigGlideX || 0, Math.sin(R.jigFlutterT) * glideAmp * glideSide, 5.2, dt);
      R.jigGlideZ = damp(R.jigGlideZ || 0, Math.cos(R.jigFlutterT * 0.63) * glideAmp * 0.58, 4.6, dt);
    } else {
      R.jigGlideX = damp(R.jigGlideX || 0, 0, 7.5, dt);
      R.jigGlideZ = damp(R.jigGlideZ || 0, 0, 7.5, dt);
    }
    // fish arrive
    const fit = rigFit(spot.id, 'ice');
    R.nextFish -= dt;
    if (R.nextFish <= 0 && R.fishers.length < 2 && !game.scared) {
      const ch = game.chumAt(R.holePos);
      const rate = biteRate({ spotId: spot.id, mode: 'ice', chumActive: ch, time: game.timeName }) * fit;
      R.nextFish = clamp(-Math.log(1 - Math.random()) * 45 / Math.max(0.05, rate), 4, 30);
      const c = rollBite({ spotId: spot.id, mode: 'ice', depth: R.jigDepth + ICE, chum: ch });
      if (c.kind === 'fish') {
        const model = hookedModel(game, c, { preferPool: true });
        const a = Math.random() * 6.28;
        const pos = new THREE.Vector3(R.holePos.x + Math.cos(a) * 4, -ICE - clamp(R.jigDepth + rand(-1.5, 2.5), 0.5, R.bottom - 0.2), R.holePos.z + Math.sin(a) * 4);
        model.group.position.copy(pos);
        underwaterFishVisibility(game, spot.id, pos, water.level, { fish: model, holePos: R.holePos });
        scene.add(model.group);
        R.fishers.push({ c, model, pos, interest: 0.4, t: 0, missed: 0 });
      }
    }
    const still = R.t - (R.lastLift || 0);
    const lifts = (R.lifts || []).filter((t) => R.t - t < 4).length;
    for (let i = R.fishers.length - 1; i >= 0; i--) {
      const fo = R.fishers[i];
      fo.t += dt;
      // likes: a lift or two then a pause, or a shimmy; dislikes: frantic jigging or a jig left dead too long
      let like = 0;
      if (still < 0.4) like = lifts > 6 ? -0.5 : 0.25;
      else if (still < 3.5) like = 0.45;
      else like = -0.12;
      if (R.shimmy > 0) like += 0.35;
      fo.interest = clamp(fo.interest + like * (0.8 + 0.2 * fit) * dt * 0.45, 0, 1);
      const to = W[0].copy(R.jigPos).add(W[1].set(Math.sin(fo.t) * 0.4 * (1 - fo.interest), -0.25 * (1 - fo.interest), Math.cos(fo.t * 0.8) * 0.4 * (1 - fo.interest)));
      fo.pos.lerp(to, 1 - Math.exp(-dt * (0.35 + fo.interest * 1.4)));
      fo.model.group.position.copy(fo.pos);
      fo.model.group.lookAt(R.jigPos);
      fo.model.animate(game.time, { speed: 0.6 + fo.interest });
      underwaterFishVisibility(game, spot.id, fo.pos, water.level, { fish: fo.model, holePos: R.holePos });
      const close = fo.pos.distanceTo(R.jigPos) < 0.35;
      // Blind-fishing subtle nibble tremor on spring bobber & orange UL tip when fish probes jig
      if (R.state === 'jig' && close && fo.interest > 0.52) {
        R.probeDip = Math.max(R.probeDip || 0, (0.12 + 0.14 * Math.abs(Math.sin(R.t * 16))) * fo.interest);
        rod.tremble = Math.max(rod.tremble || 0, 0.48 + 0.24 * fo.interest);
        if (!fo._probed && fo.interest > 0.64) {
          fo._probed = true; sfx.tick();
          if (water && water.addRipple) water.addRipple(R.holePos.x, R.holePos.z, 0.045);
        }
      }
      if (R.state === 'jig' && close && fo.interest > 0.72 && still > 0.5 && Math.random() < dt * 1.8 * clamp(fit, 0.65, 1.35)) {
        R.state = 'bite'; R.biteT = 0; R.biter = fo; R.dipT = 0.98;
        R.iceNod = 0.38;
        if (rod.exciteTip) rod.exciteTip(0.75, 4.2);
        if (water && water.addRipple) water.addRipple(R.holePos.x, R.holePos.z, 0.18);
        sfx.tick(); bus.emit('signal', 'bite');
      }
      if (fo.interest <= 0.02 || fo.t > 40) { releaseHookedFish(game, fo.model); R.fishers.splice(i, 1); }
    }
    if (R.state === 'bite') {
      R.biteT += dt;
      // Sharp immediate downward spring-bobber nod (cos starts at peak 1.0 on frame 0!)
      const nodPulse = Math.pow(Math.abs(Math.cos(R.biteT * 11.2)), 0.72);
      R.dipT = 0.38 + 0.62 * nodPulse;
      rod.tremble = Math.max(rod.tremble || 0, 0.85 + 0.32 * Math.abs(Math.sin(R.biteT * 24)));
      R.line.vib = 0.018;
      R.iceNod = Math.max(R.iceNod || 0, 0.16 + 0.24 * R.dipT);
      if (R.biteT > 1.0 && R.biter && selfHook('ice', 'wait', R.biter.c)) {
        // nobody struck and it hooked itself on the lift
        bus.emit('result', 'selfHook');
        setHook();
      } else if (R.biteT > 1.0) {
        // it let go
        R.state = 'jig'; R.biter.interest *= 0.6; R.biter.missed++; R.biter = null;
        bus.emit('result', 'late');
      }
    }
  }

  function setHook() {
    const fo = R.biter;
    R.fishers = R.fishers.filter((f) => f !== fo);
    clearFishers();
    R.biter = null;
    R.hook(fo.c, fo.model);
  }

  R.hook = (c, model = null) => {
    R.state = 'fight'; R.catch = c; R.letting = false;
    if (reel.bailOpen) reel.setBail(false);
    for (let i = 0; i < R.fishers.length; i++) {
      const fo = R.fishers[i];
      if (fo && fo.model && fo.model !== model) releaseHookedFish(game, fo.model);
    }
    R.fishers = [];
    R.biter = null;
    if (R.fish && R.fish !== model) {
      releaseHookedFish(game, R.fish);
      R.fish = null;
    }
    R.hookAt = R.jigPos.clone();      // the jaw takes the jig's place: the line does not jump
    const lk = lineFor('ice').breakKg;
    // through a hole: the run is bounded by the bore, not by open water
    game.modeLineKg = lk; game.modeRodK = rodPowerFor('ice'); R.paid0 = 0; R.fight = createFight(c, { mode: 'lure', gearMode: 'ice', lineKg: lk, dragKg: lk * 0.4, maxDist: R.bottom + 16, landDist: 1.0, holdDist: R.bottom + 3, rodLen: rod.length * 1.35, initialDepth: Math.max(0.5, R.jigDepth + ICE) });
    R.fight.dist = R.jigDepth + 0.3;
    R.fish = model || hookedModel(game, c, { preferPool: true });
    if (!model) {
      R.fish.group.position.copy(R.jigPos);
      scene.add(R.fish.group);
    }
    R.fishPos = R.fish.group.position.clone();
    underwaterFishVisibility(game, spot.id, R.fishPos, water.level, { fish: R.fish, holePos: R.holePos });
    R.liftT = 1;
    sfx.whoosh(0.4);
    bus.emit('hooked', { c, quality: 1 });
  };
  R.forceHook = () => { if (['jig', 'bite'].includes(R.state)) R.hook(rollBite({ spotId: spot.id, mode: 'ice', depth: R.jigDepth + ICE })); };

  function fightUpdate(dt, inp) {
    const f = R.fight;
    if (R.state === 'fight') {
      const pumpLift = pumpInput(game, inp);
      const curDepth = R.fishPos ? Math.max(0, water.level - R.fishPos.y) : (R.jigDepth + ICE);
      f.dragKg = lineFor('ice').breakKg * (game.dragFrac ? game.dragFrac() : 0.45);
      f.step(dt, {
        reel: inp.down, pumpLift, pitch: R.pitch, topPitch: 0.35, rodLen: rod.length * 1.35,
        side: clamp(inp.nx * 1.4, -1, 1), gear: inp.gearMul || 1,
        rodAngle: Math.asin(clamp(rod.axis.y, -1, 1)),
        fishDepth: curDepth, fishPos: R.fishPos, spot
      });
      if (f.result) return R.lose(f.result);
      bus.emit('hint', f.canLand ? 'iceLand' : 'fight');
      if (f.canLand && (inp.space || (game.controlMode && game.controlMode.isMouseScheme && game.controlMode.isMouseScheme() && inp.rightPressed))) { R.state = 'landing'; R.landT = 0; setContinuous({}); sfx.splash(0.5); }
      // under the ice the fish is below the hole, out to the side when it runs
      const vert = Math.min(Math.max(0.15, f.dist), R.bottom - 0.2);
      const horiz = Math.sqrt(Math.max(0, f.dist * f.dist - vert * vert)) + Math.abs(f.lateral) * 0.6;
      const dir = W[0].set(Math.cos(f.heading + f.lateral), 0, Math.sin(f.heading + f.lateral));
      const fp = W[1].copy(R.holePos).addScaledVector(dir, horiz);
      fp.y = -ICE - vert;
      // the last of it: the beaten fish is drawn up into the bore, nose first, and shows in the
      // hole just under the slush — the moment an ice angler waits for
      const ck = clamp(((f.close || 0) - 0.45) / 0.45, 0, 1) * clamp((0.45 - f.stamina) / 0.3, 0, 1);
      R.holeK = damp(R.holeK || 0, f.canLand ? 1 : ck, 1.5, dt);
      if (R.holeK > 0.001) {
        fp.x = lerp(fp.x, R.holePos.x, R.holeK); fp.z = lerp(fp.z, R.holePos.z, R.holeK);
        fp.y = lerp(fp.y, -ICE + 0.1, R.holeK * R.holeK);
      }
      R.fishPos.lerp(fp, 1 - Math.exp(-4 * dt));
      R.mouthPos = (R.mouthPos || new THREE.Vector3()).copy(hookedPose(R, R.fish, R.fishPos, W[12].subVectors(R.holePos, R.fishPos).setY(0), f, dt, game.time));
      if (R.hookAt) { const d = W[13].subVectors(R.hookAt, R.mouthPos); R.fishPos.add(d); R.fish.group.position.add(d); R.fish.group.updateMatrixWorld(true); R.mouthPos.add(d); R.hookAt = null; }
      R.fish.animate(game.time, fightAnimParams(f, R, game.time));
      underwaterFishVisibility(game, spot.id, R.fishPos, water.level, { fish: R.fish, holePos: R.holePos });
      R.tension = f.tension;
      const iceDragOut = f.paying ? clamp((f.tension - f.dragKg) / Math.max(0.15, f.dragKg * 0.3) + 0.42, 0, 1.35) : 0;
      reel.turn(!f.paying && inp.down ? 14 * (inp.gearMul || 1) * (f.reelTurnMul || 1) : 0, dt, { gear: inp.gear || game.reelGear || 3, dragOut: iceDragOut });
      { const dp = f.paid - (R.paid0 || 0); R.paid0 = f.paid; if (dp > 0 && reel.payOut) reel.payOut(dp); }
      fightFeel(R, game, f, inp, dt, null, !f.paying && inp.down ? 0.6 * (inp.gearMul || 1) : 0, f.paying ? clamp((f.tension - f.dragKg) / (f.dragKg * 0.3) + 0.4, 0, 1) : 0);
    } else {
      // landing: up through the hole head first, then onto the ice to flop beside it; smoothly unload line tension
      if (f) f.tension = damp(f.tension, 0.06, 6, dt);
      R.tension = f ? f.tension : damp(R.tension || 0.2, 0.06, 6, dt);
      reel.turn(0, dt);
      R.landT += dt;
      const u = R.landT;
      const len = R.catch.lengthCm ? R.catch.lengthCm / 100 : 0.4;
      const g = R.fish.group;
      underwaterFishVisibility(game, spot.id, g.position, water.level, { landing: true, fish: R.fish });
      if (u < 0.7) {
        const k = u / 0.7;
        g.position.set(R.holePos.x, lerp(R.fishPos.y, len * 0.62 + 0.12, smooth(0, 1, k)), R.holePos.z);
        g.lookAt(R.holePos.x, g.position.y + 1, R.holePos.z + 0.001);
        if (k > 0.5 && !R.splashed) { R.splashed = true; fx.normal.spawn(R.holePos.x, 0.05, R.holePos.z, { life: 0.5, vy: 1.4, grav: 9.8, size: 0.03, alpha: 0.6 }); sfx.splash(0.6); for (let i = 0; i < 20; i++) fx.normal.spawn(R.holePos.x, 0.02, R.holePos.z, { life: 0.6, vx: rand(-0.8, 0.8), vy: rand(0.6, 1.8), vz: rand(-0.8, 0.8), grav: 9.8, size: 0.012, alpha: 0.7, color: [0.6, 0.72, 0.8] }); }
      } else {
        const k = clamp((u - 0.7) / 0.5, 0, 1);
        const smK = smooth(0, 1, k);
        const restP = W[2].copy(R.holePos).addScaledVector(rightDir(), 0.36 + len * 0.12).addScaledVector(fwdDir(), -0.1);
        const iceTop = spot.heightFn ? Math.max(0, spot.heightFn(restP.x, restP.z)) : 0;
        const halfThick = Math.max(0.028, len * 0.09);
        const pitch = -Math.PI / 2 * (1 - smK);
        const flopDecay = 1 - clamp((u - 1.2) / 1.5, 0, 1);
        const restY = iceTop + halfThick + 0.018 + Math.abs(Math.sin(u * 7)) * 0.055 * flopDecay;
        g.position.lerpVectors(W[3].set(R.holePos.x, len * 0.62 + 0.12, R.holePos.z), restP.setY(restY), smK);
        g.position.y += Math.sin(smK * Math.PI) * (0.14 + len * 0.22);
        const minRimY = iceTop + Math.abs(Math.sin(-pitch)) * len * 0.58 + halfThick + 0.02;
        if (smK > 0.18 && g.position.y < minRimY) g.position.y = minRimY;
        g.rotation.order = 'YXZ';
        g.rotation.set(pitch, lerp(0, game.camYaw + 1.2, smK), Math.PI / 2 * smK + Math.sin(u * 14) * 0.25 * flopDecay);
        if (k >= 1 && !R.thudded) { R.thudded = true; sfx.thud(); fightSfx.thrash(0.4); }
      }
      R.fish.animate(game.time, { speed: 1.5, struggle: 0.8 });
      R.fishPos.copy(g.position);
      if (u > 2.6) {
        R.splashed = R.thudded = false;
        bus.emit('landing', { pos: R.fishPos.clone(), c: R.catch, noNet: true });
        R.finishLanding();
      }
    }
  }

  R.finishLanding = () => {
    if (R.fish) { releaseHookedFish(game, R.fish); R.fish = null; }
    R.fight = null; setContinuous({});
    R.state = R.state === 'tipland' ? 'reveal' : 'reveal';
    R.afterTip = R.handing; R.handing = false;
    if (R.afterTip) bus.emit('tipup-catch', R.catch);
    bus.emit('landed', R.catch);
  };
  R.lose = (why) => {
    if (why === 'snap' || why === 'spooled' || why === 'abrasion') sfx.snap();
    if (R.fish) { releaseHookedFish(game, R.fish); R.fish = null; }
    R.fight = null; R.catch = null; setContinuous({});
    bus.emit('result', why);
    if (R.handing) { R.handing = false; R.walkTo = null; }
    R.resetAfterCatch();
  };
  R.afterReveal = () => { if (R.afterTip) { R.walkTo = null; R.afterTip = false; } R.resetAfterCatch(); };

  /* ---------- the tip-up ---------- */
  function tipUpUpdate(dt, inp) {
    const arm = tu.flagArm;
    if (!R.flag) {
      R.nextFlag -= dt;
      arm.rotation.z = damp(arm.rotation.z, Math.PI / 2 - 0.1, 4, dt);
      if (R.nextFlag <= 0 && ['jig', 'ready', 'drop'].includes(R.state)) {
        const d = spot.depthAt(R.tipPos.x, R.tipPos.z);
        const c = rollBite({ spotId: spot.id, mode: 'ice', depth: d * 0.6 });
        if (c.kind === 'fish') { R.flag = { t: 0, c }; sfx.boing(); bus.emit('signal', 'flag'); bus.emit('hint', 'iceFlag'); }
        R.nextFlag = rand(80, 180);
      }
      return;
    }
    R.flag.t += dt;
    // the flag springs up and wobbles on its spring
    const k = R.flag.t;
    arm.rotation.z = Math.sin(k * 14) * 0.25 * Math.exp(-k * 2.2) + 0.05 * Math.sin(game.time * 3);
    if (R.flag.t > 30 && !R.handing) { R.flag = null; bus.emit('result', 'tipLost'); bus.emit('hint', R.state === 'jig' ? 'iceJig' : 'iceReady'); return; }
    if (inp.keyT && !R.handing && ['jig', 'ready', 'drop', 'bite'].includes(R.state)) {
      // run over: leave the rod by the hole, take the tip-up line in hand
      R.prevState = R.state;
      R.handing = true;
      R.walkTo = new THREE.Vector3().copy(R.tipPos).addScaledVector(fwdDir(), -0.55).sub(W[0].set(spot.angler.x, 0, spot.angler.z)).setY(0);
      R.state = 'hand';
      clearFishers();
      R.handFight = createFight(R.flag.c, { mode: 'tai', rod: false, lineKg: 14, dragKg: null, maxDist: spot.depthAt(R.tipPos.x, R.tipPos.z) + 6, landDist: 1.2 });
      R.handFight.dist = spot.depthAt(R.tipPos.x, R.tipPos.z) * 0.7;
      R.catch = R.flag.c;
      R.fish = hookedModel(game, R.flag.c, { preferPool: true });
      R.fishPos = new THREE.Vector3(R.tipPos.x, -ICE - 2, R.tipPos.z);
      R.fish.group.position.copy(R.fishPos);
      underwaterFishVisibility(game, spot.id, R.fishPos, water.level, { fish: R.fish, holePos: R.tipPos });
      scene.add(R.fish.group);
      R.flag = null;
      bus.emit('hooked', { c: R.catch, quality: 1 });
    }
  }

  /* hand over hand on the tip-up line: hold to pull, let go to let it run through the fingers */
  const handLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0x2a2a2a }));
  handLine.frustumCulled = false; handLine.visible = false;
  scene.add(handLine);
  function handUpdate(dt, inp) {
    rod.group.visible = false; bob.group.visible = false; lineMesh.visible = false; jig.visible = false;
    handLine.visible = R.state === 'hand';
    const f = R.handFight;
    if (R.state === 'hand') {
      const there = R.camOffset.distanceTo(R.walkTo) < 0.25;
      if (!there) { bus.emit('hint', 'iceRun'); return; }
      R.fight = f;
      f.step(dt, { lift: inp.down, side: clamp(inp.nx * 1.4, -1, 1), gear: 1 });
      if (f.result) { handLine.visible = false; return R.lose(f.result); }
      bus.emit('hint', f.canLand ? 'iceLand' : 'iceHand');
      const vert = Math.min(Math.max(0.15, f.dist), spot.depthAt(R.tipPos.x, R.tipPos.z) - 0.2);
      const dir = W[0].set(Math.cos(f.heading + f.lateral), 0, Math.sin(f.heading + f.lateral));
      const horiz = Math.sqrt(Math.max(0, f.dist * f.dist - vert * vert));
      const fp = W[1].copy(R.tipPos).addScaledVector(dir, horiz); fp.y = -ICE - vert;
      R.fishPos.lerp(fp, 1 - Math.exp(-4 * dt));
      R.mouthPos = (R.mouthPos || new THREE.Vector3()).copy(hookedPose(R, R.fish, R.fishPos, W[12].subVectors(R.tipPos, R.fishPos).setY(0), f, dt, game.time));
      R.fish.animate(game.time, fightAnimParams(f, R, game.time));
      underwaterFishVisibility(game, spot.id, R.fishPos, water.level, { fish: R.fish, holePos: R.tipPos });
      R.tension = f.tension;
      fightFeel(R, game, f, { ...inp }, dt, null, inp.down ? 0.0 : 0, !inp.down && f.behaviour === 'run' ? 0.5 : 0);
      // hands: alternate pulling the line up out of the hole
      R.pullPh = (R.pullPh || 0) + (inp.down ? dt * 4.5 : 0);
      const up = W[2].set(0, 1, 0);
      const base = W[3].copy(R.tipPos); base.y = 0.35;
      const rp = W[4].copy(base).addScaledVector(rightDir(), 0.1).add(W[5].set(0, 0.15 + Math.max(0, Math.sin(R.pullPh)) * 0.3, 0));
      const lp = W[6].copy(base).addScaledVector(rightDir(), -0.1).add(W[7].set(0, 0.15 + Math.max(0, -Math.sin(R.pullPh)) * 0.3, 0));
      R.handPose = { right: { at: rp.clone(), axis: up.clone(), palm: rightDir().clone().negate(), pose: 'grip' }, left: { at: lp.clone(), axis: up.clone(), palm: rightDir().clone(), pose: 'grip' } };
      const hp = handLine.geometry.attributes.position;
      const hi = rp.y > lp.y ? rp : lp;
      hp.setXYZ(0, hi.x, hi.y, hi.z); hp.setXYZ(1, R.tipPos.x, 0.02, R.tipPos.z); const mp = R.mouthPos || R.fishPos; hp.setXYZ(2, mp.x, mp.y, mp.z);
      hp.needsUpdate = true;
      if (f.canLand && (inp.space || (game.controlMode && game.controlMode.isMouseScheme && game.controlMode.isMouseScheme() && inp.rightPressed))) { R.state = 'tipland'; R.landT = 0; R.holeSave = R.holePos.clone(); R.holePos.copy(R.tipPos); }
    } else if (R.state === 'tipland') {
      R.state = 'landing';
      R.fight = f;
      fightUpdate(dt, inp);
      if (R.state === 'landing') R.state = 'tipland';
      if (!R.fish) { R.holePos.copy(R.holeSave); }
    }
  }

  // under the ice: beside the jig, a little below, looking at it (or at the fish)
  const pipCam = new THREE.PerspectiveCamera(50, 1, 0.02, 60);
  const icePipCtrl = makeUnderwaterPipController();
  const icePipHide = icePipCtrl.bind((visit) => {
    if (R.fish && R.fishPos) {
      visit(R.fish, pipCam.position.distanceTo(R.fishPos), 2.4);
    }
    for (let i = 0; i < R.fishers.length; i++) {
      const fo = R.fishers[i];
      if (fo && fo.model && fo.pos) visit(fo.model, pipCam.position.distanceTo(fo.pos), 2.4);
    }
  });
  R.pipInfo = () => {
    if (!['drop', 'jig', 'bite', 'fight'].includes(R.state)) return null;
    const target = R.state === 'fight' && R.fishPos ? R.fishPos : R.jigPos;
    const side = rightDir();
    pipCam.position.copy(target).addScaledVector(side, 0.7).addScaledVector(fwdDir(), 0.35);
    pipCam.position.y = Math.min(target.y + 0.12, -ICE - 0.08);
    pipCam.lookAt(target);
    return {
      camera: pipCam,
      label: 'hole',
      under: true,
      hide: icePipHide,
      prepare: icePipCtrl.prepare,
      restore: icePipCtrl.restore
    };
  };
  R.focus = () => null;
  R.baitPos = () => (['drop', 'jig', 'bite'].includes(R.state) ? R.holePos : null);
  R.dispose = () => {
    R.parts.forEach((o) => scene.remove(o));
    bobPulse.geometry.dispose(); bobPulseMat.dispose();
    if (flasherCueEl && flasherCueEl.parentNode) { flasherCueEl.parentNode.removeChild(flasherCueEl); flasherCueEl = null; }
    flasherScreenTex.dispose();
    disposeTree(flasherUnit.group);
    scene.remove(hole, tipHole, handLine);
    disposeTree(hole);
    disposeTree(tipHole);
    disposeTree(handLine);
    clearFishers();
    if (R.fish) { releaseHookedFish(game, R.fish); R.fish = null; }
    water.mesh.visible = false;
  };
  R.reset();
  return R;
}

MODE_BUILDERS2.ice = createIceMode;
