/* 海钓: fishing from a boat over deep water, with three rigs.

   jig       铁板. The clutch is thrown with the thumb, the drum runs free and a 200 g jig falls
             under its own weight, fluttering; the thumb rides the spool and feathers it as the
             bottom comes up. The bottom is felt as the line going slack. The lever goes back
             with a clack and the jig is worked up through the fish the sounder shows.
   live      活饵. A small fish caught earlier (the live well, or one from the aquarium) is hooked
             through the back on a circle hook below an egg sinker and sent down. It swims on
             its leader; when a predator closes on it the bait panics and the rod tip knocks, and
             the sounder shows a big mark rising to it. The take: line goes, the clicker screams,
             a count of two, then the hook is set.
   topwater  水面系. Birds working and fish boiling on the surface; a popper or a pencil is cast
             from the boat into it and chugged or walked back, and the strike is a blow-up.

   The sounder tells the truth: every fish layer carries the actual fish in it (a list of
   catches with their sizes), arches are drawn from those, and a bite from a layer is one of
   them. Rigs are switched with B (R.setRig(name), R.rigs), the topwater lure with V. */

import * as THREE from 'three';
import { clamp, lerp, damp, rand, smooth, bus, noise1, weightedPick } from './core_slimshi.js';
import { createLine, createLeader, createLure } from './tackle_slimshi.js';
import { buildFish, LOOKS } from './fish_slimshi.js';
import { profile, save, rollBite, biteRate, lineFor, makeFish as makeCatch, isDev, dev, selfHook } from './profile_slimshi.js';
import { takeLiveBait, liveBaitPull } from './bait_slimshi.js';
import { disposeTree } from './props_slimshi.js';
import { SPECIES, SPOTS, tackleFor } from './content_slimshi.js';
import { reelFor, buildReelSpecForTheme } from './reels_slimshi.js';
import { createRod } from './rod_slimshi.js';
import { holdBase, holdsFor } from './body_slimshi.js';
import { sfx, setContinuous, fightSfx } from './audio_slimshi.js';
import { yawDir, createFight, fightFeel, hookedPose, baseRig, hookedModel, releaseHookedFish, optimizeLiveFishGroup, pumpInput, pumpTauLiftFor, underwaterFishVisibility, fightAnimParams, makeUnderwaterPipController, swingHoistPitchAdd } from './modes_slimshi.js';
import { seaSfx } from './seasound_slimshi.js';
import { pencilLure, seaPopper, liveRig, gull, chumChunk, slickMaterial, foamMaterial } from './seagear_slimshi.js';
import { registerSeaText } from './seatext_slimshi.js';
import { rodFor, rodPowerFor, hookFor, hookFit, rigFit } from './gear_slimshi.js';
import { nearestCover } from './structure_slimshi.js';
import { boatRide, HULL } from './boat_slimshi.js';
import { createRodLine, hullCollider, endEaser } from './line_slimshi.js';
import { createHookPhysics } from './hookphys_slimshi.js';
import { spotHydrology } from './conditions_slimshi.js';
import { enforceCameraSafeShell, obstacleRodLift } from './contact_slimshi.js';
import { castAim, aimSpread, scatterInto } from './castaim_slimshi.js';

const UP = new THREE.Vector3(0, 1, 0);
const W = Array.from({ length: 48 }, () => new THREE.Vector3());
const Q = new THREE.Quaternion();
export const SEA_RIGS = ['jig', 'live', 'topwater'];
const VMAX_JIG = 6.6;        // m/s, a 200 g jig on PE 3 falling on a free drum
const VMAX_LIVE = 3.6;       // a 120 g sinker dragging a kicking bait, sent down fast
const LEADER = 1.4;          // live-bait leader, m
const LIVE_MAX_CM = 50;      // what fits the live well and a 6/0 circle hook
const PELAGIC_SPIRAL_SPECIES = new Set(['bluefin', 'yellowtail', 'skipjack', 'seabream', 'mackerel', 'horsemackerel']);

/* the popping outfit: a long, stiff rod and a big spinning reel */
const POP_TK = {
  zh: '2.4 米波爬竿 · 8000 型纺车轮', en: '2.4 m popping rod · 8000 spinning reel',
  rod: { length: 2.4, butt: 0.0165, tip: 0.0031, guides: 8, stiffness: 2.3, tipColor: 0x101214, decal: 'FIDA GT', decalSub: 'PE 5-8  MAX 120 g' },
  reel: { kind: 'spin', size: 1.5 }, cast: 62, spool: 260
};

/* ---------- who lives where ---------- */
const seaPool = () => Object.entries(SPECIES).filter(([, s]) => (s.where.harbor || 0) > 0);
const depthFit = (s, d) => (d >= s.depth[0] && d <= s.depth[1] ? 1 : Math.max(0.05, 1 - Math.min(Math.abs(d - s.depth[0]), Math.abs(d - s.depth[1])) / 12));

/* 18-segment flexible fluid catenary fluorocarbon leader (S -> live-bait hook eye / predator jaw).
   Gently bows with undercurrent and bait wake at rest; snaps taut with micro-tremor when
   bt.nervous > 0.3 or during a predator run ('take'). */
function createFlexLeader(color = 0xdfe8e2, opacity = 0.58, segs = 18) {
  const N = segs + 1;
  const arr = new Float32Array(N * 3);
  const geo = new THREE.BufferGeometry();
  const attr = new THREE.BufferAttribute(arr, 3).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', attr);
  const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
  const mesh = new THREE.Line(geo, mat);
  mesh.frustumCulled = false;
  const pts = Array.from({ length: N }, () => new THREE.Vector3());
  const offs = Array.from({ length: N }, () => new THREE.Vector3());
  const chord = new THREE.Vector3();
  const perp = new THREE.Vector3();
  const goalOff = new THREE.Vector3();
  let inited = false;

  function writeAttr() {
    for (let i = 0; i < N; i++) {
      const p = pts[i];
      arr[i * 3] = p.x;
      arr[i * 3 + 1] = p.y;
      arr[i * 3 + 2] = p.z;
    }
    attr.needsUpdate = true;
  }

  return {
    mesh,
    pts,
    segs,
    taut: 0,
    reset() { inited = false; this.taut = 0; for (let i = 0; i < N; i++) offs[i].set(0, 0, 0); },
    set(a, b) { this.step(a, b, 1 / 60, {}); },
    step(a, b, dt = 1 / 60, opts = {}) {
      const t = opts.time || 0;
      const nervous = opts.nervous || 0;
      const vigor = opts.vigor != null ? opts.vigor : 0.6;
      const taking = !!opts.taking;
      const dropping = !!opts.dropping;
      const totalLen = opts.totalLen || LEADER;
      const drift = opts.drift || null;

      chord.subVectors(b, a);
      const span = chord.length();
      // Horizontal perpendicular to the leader chord for swimming wake wave
      perp.set(-chord.z, 0, chord.x);
      if (perp.lengthSq() < 1e-6) perp.set(0, 0, 1);
      else perp.normalize();

      const panicK = nervous > 0.22 ? smooth(0.22, 0.70, nervous) : 0;
      const dropTaut = dropping ? (span >= totalLen * 0.88 ? 0.95 : smooth(totalLen * 0.68, totalLen * 0.88, span) * 0.95) : 0;
      const geomK = smooth(totalLen * 0.76, totalLen * 0.99, span);
      const taut = clamp(Math.max(geomK, panicK, dropTaut, taking ? 1 : 0), 0, 1);
      this.taut = taut;
      const relax = 1 - taut * 0.94;
      const slackRatio = clamp((totalLen - Math.min(totalLen, span)) / totalLen, 0.04, 1);

      const sagY = dropping
        ? (0.055 * Math.min(1, span / totalLen)) * Math.max(0, 1 - dropTaut / 0.95) * (1 - panicK * 0.8)
        : -(0.055 + 0.16 * slackRatio) * relax;
      const driftBow = (0.065 + 0.14 * slackRatio) * relax * (dropping ? Math.max(0.06, 1 - dropTaut) : 1);
      const waveAmp = (0.024 + 0.042 * slackRatio) * relax * (dropping ? Math.max(0.10, 1 - dropTaut * 0.92) : 1);
      const vibAmp = taking ? 0.0055 : (panicK > 0 ? 0.0042 * panicK : (dropping && dropTaut > 0.5 ? 0.0016 * dropTaut : 0));

      const kDamp = !inited ? 1 : (1 - Math.exp(-lerp(8.0, 36.0, Math.max(panicK, dropTaut, taking ? 1 : 0)) * Math.max(1e-3, dt)));

      pts[0].copy(a);
      pts[N - 1].copy(b);
      for (let i = 1; i < N - 1; i++) {
        const u = i / segs;
        const arch = Math.sin(Math.PI * u);
        goalOff.set(0, sagY * arch, 0);
        if (drift) goalOff.addScaledVector(drift, driftBow * arch);
        const sWave = Math.sin(u * Math.PI * 2.1 - t * (2.2 + vigor * 1.5)) * waveAmp * arch;
        goalOff.addScaledVector(perp, sWave);
        if (vibAmp > 0) {
          const tremor = Math.sin(u * Math.PI * 3.0 + t * 46.0) * Math.cos(t * 31.0 + i * 1.7) * vibAmp * arch;
          goalOff.addScaledVector(perp, tremor);
          goalOff.y += tremor * 0.55;
        }
        if (!inited) offs[i].copy(goalOff);
        else offs[i].lerp(goalOff, kDamp);
        pts[i].lerpVectors(a, b, u).add(offs[i]);
      }
      inited = true;
      mat.opacity = opacity + 0.22 * Math.max(panicK, dropTaut * 0.6, taking ? 1 : 0);
      writeAttr();
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    }
  };
}

export function createSea(game) {
  registerSeaText();
  const R = baseRig(game);
  const { scene, spot, fx, water } = game;
  const spotDef = SPOTS.find((s) => s.id === spot.id) || { quality: [30, 100] };
  const cam = game.camera;
  const zh = () => profile.settings.lang !== 'en';

  /* the boat rides the sea it floats in (boat_slimshi.boatRide: the sea's own height function
     sampled over the waterplane), and its skin cuts its hole in the sea. The swim may already
     do this itself; otherwise the sea mode puts it in place. */
  const hull = spot.root ? spot.root.children.find((o) => o.userData && o.userData.isHull && o.position.x * o.position.x + o.position.z * o.position.z < 4) : null;
  R.hull = hull;
  if (hull && spot.boat && !spot.boat.ride) {
    const ride = boatRide(hull, water, { angler: spot.angler });
    spot.boat.ride = ride;
    spot.boat.update = (dt, t) => ride.update(dt, t);
  }
  if (hull && water.setHull) water.setHull(hull, hull.userData.footprint);
  // the hull as the line's collider: below the sheer the line cannot pass through the skin; it
  // goes over the gunwale and down the outside
  const hullC = hull ? hullCollider(hull, (u, y) => (y < HULL.sheerAt(u) + 0.03 ? HULL.halfWidthAt(u, y) : 0), { Z0: HULL.Z0, L: HULL.L, top: 1.6 }) : null;

  /* ---------- tackle ---------- */
  const TK = tackleFor(spot.id, 'sea');
  const seaLine = lineFor('sea');
  const seaLineColor = seaLine
    ? (seaLine.breakKg >= 120 ? 0x86e8ff : seaLine.breakKg >= 80 ? 0xffd86d : seaLine.breakKg >= 40 ? 0x58d39f : seaLine.breakKg >= 20 ? 0x6ab7ff : 0xf4a7b8)
    : 0x4aa870;
  const reel = reelFor(buildReelSpecForTheme(TK.reel, 'H', { lineColor: seaLineColor }));
  // the player's rod length and power (the tackle box) apply to the jigging rod; the popping
  // rod keeps its own length and takes the chosen power
  const jigRod = createRod({ ...rodFor('sea', TK.rod), actionId: 'H', reel, handle: 0.34, blankColor: 0x3a0c10, decalBg: '#3a0c0e', lineColor: seaLineColor });
  const popReel = reelFor(buildReelSpecForTheme(POP_TK.reel, 'MH', { lineColor: 0xd8e4ea }));
  const popRod = createRod({ ...rodFor('sea', POP_TK.rod), actionId: 'MH', length: POP_TK.rod.length, butt: POP_TK.rod.butt, decalSub: POP_TK.rod.decalSub, reel: popReel, handle: 0.44, blankColor: 0x16202c, decalBg: '#141c26', lineColor: 0xd8e4ea });
  const LIVE_TK = { ...TK, zh: TK.zh + ' · 活饵组', en: TK.en + ' · live-bait rig' };
  // the parts of the conventional reel that move on their own: the clutch lever and the drum
  const rbody = reel.group.children[0];
  const lever = reel.lever || (rbody && rbody.children.find((c) => !c.isMesh && Math.abs(c.position.x - 0.047) < 2e-3 && Math.abs(c.position.y - 0.062) < 2e-3)) || null;
  const leverTip = new THREE.Vector3(0.003, 0.041, 0);
  const exit0 = reel.lineExit ? reel.lineExit.clone() : null;

  const line = createLine({ points: 36, opacity: 0.85, color: 0x4aa870 });
  line.heightAt = (x, z, t) => water.heightAt(x, z, t);
  if (hullC) line.colliders = [hullC];
  // the line along each rod, from the reel's real exit through the guides
  const jigLine = createRodLine(jigRod, game, { color: 0x4aa870 }), popLine = createRodLine(popRod, game, { color: 0xd8e4ea });
  R.lineEnd = new THREE.Vector3();
  const endEase = endEaser(0.35);
  R.railLift = 0;

  /* The rod against the boat. Held over the side it must pass over the bow rail's tubes and the
     gunwale cap, never through them; lifted in a fight, swept round at the net, pointed down a
     dive. How deep the rod (butt end to tip, straight) would sit in a rail tube, the cap or
     the deck, in metres; 0 when clear. */
  const RAIL_R = 0.0115, inv = new THREE.Matrix4(), rq = new THREE.Vector3(), rd = new THREE.Vector3();
  // the blank's bend from the last frame, as offsets from its straight axis: a loaded rod curves
  // down toward the fish, and it is the curved blank that must clear the rail
  const bendOff = [];
  function sampleBend(rod) {
    const n = rod.P.length - 1;
    for (let i = 0; i <= n; i++) (bendOff[i] || (bendOff[i] = new THREE.Vector3())).copy(rod.P[i]).sub(rd.copy(rod.base).addScaledVector(rod.axis, i / n * rod.length));
    bendOff.length = n + 1;
  }
  function rodInBoat(base, axis, len) {
    if (!hull) return 0;
    // Evaluate clearance in heave-only level hull coordinates so ocean roll/pitch swells never
    // pump railLift up and down or wobble the rod tip across the screen.
    const hx = hull.position.x, hy = hull.position.y, hz = hull.position.z;
    let worst = 0;
    const nb = bendOff.length - 1;
    for (let s = -0.4; s <= len; s += 0.03) {
      rq.copy(base).addScaledVector(axis, s);
      if (s > 0 && nb > 0) { const f = Math.min(nb, s / len * nb), i0 = Math.floor(f), i1 = Math.min(nb, i0 + 1); rq.addScaledVector(bendOff[i0], 1 - (f - i0)).addScaledVector(bendOff[i1], f - i0); }
      rq.x -= hx; rq.y -= hy; rq.z -= hz;
      const rr = s < 0.6 ? 0.016 : 0.009;
      // Center console + raked windscreen (cz = 1.4, x in [-0.66, 0.66], z in [0.78, 2.02])
      if (s > 0.15 && Math.abs(rq.x) < 0.66 + rr && rq.z > 0.78 - rr && rq.z < 2.02 + rr && rq.y < HULL.TOE + 1.22 + rr) {
        worst = Math.max(worst, HULL.TOE + 1.22 + rr - rq.y);
      }
      // Leaning post & backrest (x in [-0.52, 0.52], z in [2.32, 3.00])
      if (s > 0.15 && Math.abs(rq.x) < 0.52 + rr && rq.z > 2.32 - rr && rq.z < 3.00 + rr && rq.y < HULL.TOE + 1.14 + rr) {
        worst = Math.max(worst, HULL.TOE + 1.14 + rr - rq.y);
      }
      // Transom bench & twin outboard engine cowls (z in [-6.30, -5.12])
      if (s > 0.15 && rq.z < -5.12 + rr && rq.z > -6.30 - rr && Math.abs(rq.x) < 1.28 + rr) {
        const sternH = (Math.abs(rq.x) < 0.76 ? 1.38 : 1.08) + rr;
        if (rq.y < sternH) worst = Math.max(worst, sternH - rq.y);
      }
      const u = (rq.z - HULL.Z0) / HULL.L;
      if (u < 0 || u > 1) continue;
      const sh = HULL.sheerAt(u), ax = Math.abs(rq.x);
      // the bow rail: two stainless tubes over the cap, forward of amidships
      if (u > 0.57 && u < 0.985) {
        const bx = Math.max(0.02, HULL.beamAt(u) - 0.06);
        for (const h of [0.6, 0.33]) { const d = Math.hypot(ax - bx, rq.y - (sh + h)); worst = Math.max(worst, RAIL_R + rr + 0.004 - d); }
      }
      // the gunwale and the topsides: solid between the liner and the skin, under the cap
      if (rq.y < sh + rr) {
        const hw = HULL.halfWidthAt(u, Math.min(rq.y, sh - 0.001));
        if (ax < hw + rr && ax > hw - 0.16 - rr) worst = Math.max(worst, Math.min(hw + rr - ax, ax - (hw - 0.16 - rr), sh + rr - rq.y));
      }
      // the deck
      if (rq.y < HULL.TOE + rr && ax < HULL.halfWidthAt(u, HULL.TOE)) worst = Math.max(worst, HULL.TOE + rr - rq.y);
    }
    return worst;
  }
  /* the smallest change of the rod's pitch that clears the boat & cabin windscreen */
  function railClearance(base, yaw, pitch, len) {
    if (rodInBoat(base, yawDir(yaw, pitch, rd), len) <= 0) return 0;
    for (let k = 1; k <= 38; k++) {
      for (const sg of [1, -1]) {
        const d = sg * k * 0.025;
        if (sg < 0 && k > 10) continue;
        if (pitch + d > 1.38) continue;
        if (rodInBoat(base, yawDir(yaw, pitch + d, rd), len) <= 0) return d;
      }
    }
    return Math.max(0, 1.15 - pitch);
  }
  line.weight = 0.00006;                               // PE braid: thin, light, floats
  const subLine = createLeader(0x4aa870, 0.7);        // the main line below the surface, for the inset
  const jig = createLure('jig');
  jig.group.scale.setScalar(1.6);                      // a 200 g slow-pitch jig is ~16 cm
  const rig = liveRig();
  const leaderLine = createFlexLeader(0xdfe8e2, 0.58, 18);
  const popper = seaPopper();
  const pencil = pencilLure();
  scene.add(jigRod.group, popRod.group, line.mesh, subLine.mesh, jig.group, rig.sinker, rig.bead, rig.swivel, leaderLine.mesh, popper.group, pencil.group);
  R.parts = [jigRod.group, popRod.group, line.mesh, subLine.mesh, jig.group, rig.sinker, rig.bead, rig.swivel, leaderLine.mesh, popper.group, pencil.group];
  // the circle hook rides in the bait's back, so it is parented to the bait when one is on
  const hookHolder = new THREE.Group(); hookHolder.add(rig.hook);

  R.tackle = TK; R.rod = jigRod; R.line = line; R.leaderLine = leaderLine;
  R.swivelTop = new THREE.Vector3();
  R.rigs = SEA_RIGS.slice();
  R.rig = SEA_RIGS.includes(profile.seaRig) ? profile.seaRig : 'jig';
  R.topLure = profile.seaTopLure === 'pencil' ? 'pencil' : 'popper';
  R.pitch = 0.3; R.yaw = 0; R.depthM = 0; R.dropV = 0;
  R.jigPos = new THREE.Vector3(); R.sinkerPos = new THREE.Vector3(); R.lurePos = new THREE.Vector3(); R.lureVel = new THREE.Vector3();
  R.jerkT = 9; R.layers = [];
  R.tension = 0; R.drag = 12;
  R.slack = 0; R.thumbBrake = 0; R.flag = null;
  R.liveWell = [];
  R.chums = [];
  R.handAt = 'knob'; R.handAnim = null;
  R.leverA = -0.35; R.leverV = 0; R.leverT = -0.35;
  R.peel = 0;
  R.bottomBase = 70; R.bottomM = 70; R.groundSeed = Math.random() * 100; R.hard = 0.7; R.thermo = 36;
  R.drift = new THREE.Vector3();
  R.curVec = new THREE.Vector3();
  R.curDriftM = 0; R.scopeDeg = 0; R.reefHung = false;
  const seaHydro = spotHydrology('harbor', spot.seaZoneId || 'kuroshio', 0);
  const hookPhysJig = createHookPhysics({ mode: 'sea', hangLen: 0.68, subLen: 0.12, massG: 200, lureId: 'jig' });
  const hookPhysTop = createHookPhysics({ mode: 'sea', hangLen: 0.66, subLen: 0.12, massG: 85, lureId: 'popper' });
  const seaColliders = hullC ? [hullC] : [];
  const deckAtBoat = (x, z) => {
    if (!hull) return -1e9;
    const lx = x - hull.position.x, lz = z - hull.position.z;
    const u = (lz - HULL.Z0) / HULL.L;
    if (u < 0.02 || u > 0.96) return -1e9;
    const beam = HULL.beamAt(u);
    if (Math.abs(lx) < beam - 0.12) return hull.position.y + HULL.TOE;
    if (Math.abs(lx) <= beam + 0.04) return hull.position.y + HULL.sheerAt(u) + 0.008;
    return -1e9;
  };
  const seaZoneNow = () => (spot && spot.seaZoneId) || 'kuroshio';
  const stationNow = () => (spot && spot.stationId) || 'port';

  function butt() { return holdBase(cam, game.camYaw, R.rod.kind, W[40], { lead: R.fight ? R.fight.close || 0 : 0 }); }
  // which rail the angler fishes from (port: -x), and how far the hull's side stands out
  const SIDE = Math.sign(spot.angler.x || -1);
  const HULL_HALF = 1.52;
  function show(o, on) { o.userData.keepHidden = !on; o.visible = on && game.state !== 'idle'; }

  /* ---------- the ground under the boat, and what is in the water over it ---------- */
  function rollQ(bias = 0) {
    const [lo, hi] = spotDef.quality || [30, 100];
    const r = (Math.random() + Math.random() + Math.random() * 1.2) / 3.2 + bias;
    return Math.round(lerp(lo, hi, clamp(r + (Math.random() < 0.06 ? 0.3 : 0))));
  }
  // the rarest giants mostly come in at the small end of their run (a 120 cm bluefin, not a 250)
  const qFor = (id, bias = 0) => rollQ(bias - ((SPECIES[id].rarity || 0) >= 4 ? 0.32 : 0));
  function speciesFor(depth, w = () => 1) {
    const zn = seaZoneNow();
    const zoneW = (id) => {
      if (zn === 'reef') return (id === 'grouper' || id === 'seabream') ? 1.75 : id === 'yellowtail' ? 1.25 : 0.85;
      if (zn === 'trench') return (id === 'bluefin' || id === 'hairtail' || id === 'grouper') ? 1.65 : 0.9;
      return (id === 'skipjack' || id === 'yellowtail' || id === 'bluefin' || id === 'mackerel') ? 1.35 : 1.0;
    };
    const p = weightedPick(seaPool(), ([id, s]) => s.where.harbor * depthFit(s, depth) * zoneW(id) * w(s));
    return p ? p[0] : 'mackerel';
  }
  function makeLayer(depth, spread, kind) {
    const l = { depth, spread, seed: Math.random() * 100, bait: 0, fish: [], kind };
    if (kind === 'bait') {
      // a bait ball (sardine, small scad: not a catch, a cloud on the sounder) with hunters round it
      l.bait = rand(0.45, 1);
      const n = Math.random() < 0.6 ? 1 + ((Math.random() * 3) | 0) : 0;
      for (let i = 0; i < n; i++) { const id = speciesFor(depth, (s) => (s.len[1] >= 80 ? 2 : 0.4)); l.fish.push(makeCatch(id, SPECIES[id], qFor(id, 0.12))); }
    } else if (kind === 'school') {
      // a school is one kind of fish of about one size
      const id = speciesFor(depth, (s) => (s.lure.jig || 0.3));
      const qm = qFor(id, 0);
      const n = 3 + ((Math.random() * 7) | 0);
      for (let i = 0; i < n; i++) l.fish.push(makeCatch(id, SPECIES[id], clamp(Math.round(qm + rand(-9, 9)), 0, 100)));
      l.bait = Math.random() < 0.3 ? rand(0.2, 0.45) : 0;
    } else {
      const n = 2 + ((Math.random() * 4) | 0);
      for (let i = 0; i < n; i++) { const id = speciesFor(depth); l.fish.push(makeCatch(id, SPECIES[id], qFor(id, 0))); }
    }
    summarize(l);
    return l;
  }
  // what the layer is made of, for anyone who wants it at a glance: count and how big (0..1)
  function summarize(l) {
    l.count = l.fish.length + Math.round(l.bait * 6);
    l.big = l.fish.length ? l.fish.reduce((a, f) => a + clamp(f.lengthCm / 150), 0) / l.fish.length : 0;
    l.maxCm = l.fish.reduce((a, f) => Math.max(a, f.lengthCm), 0);
  }
  function rollLayers() {
    R.layers.forEach(dropSchool);
    R.layers = [];
    const zn = seaZoneNow();
    // Differentiate depth, reef hardness & thermocline strictly by active seaZone ('reef' 38m | 'kuroshio' 70m | 'trench' 130m)!
    if (zn === 'reef') {
      R.bottomBase = rand(32, 44);
      R.hard = rand(0.80, 0.98);
      R.thermo = rand(20, 26);
    } else if (zn === 'trench') {
      R.bottomBase = rand(116, 144);
      R.hard = rand(0.55, 0.85);
      R.thermo = rand(56, 68);
    } else {
      R.bottomBase = rand(62, 78);
      R.hard = rand(0.45, 0.78);
      R.thermo = rand(30, 42);
    }
    R.groundSeed = Math.random() * 100;
    R.groundId = Math.random().toString(36).slice(2, 7);
    const n = 2 + ((Math.random() * 3) | 0);
    for (let i = 0; i < n; i++) {
      const near = zn === 'reef' ? (i === n - 1 || Math.random() < 0.7) : Math.random() < 0.5;
      const d = clamp(near ? R.bottomBase - rand(2, 11) : rand(10, R.bottomBase * 0.72), 6, R.bottomBase - 2);
      const kind = i === 0 && zn !== 'trench' ? 'bait' : Math.random() < 0.55 ? 'school' : Math.random() < 0.5 ? 'bait' : 'mixed';
      R.layers.push(makeLayer(d, rand(3.5, 8.5), kind));
    }
    R.layers.sort((a, b) => a.depth - b.depth);
  }
  const bottomAt = (t) => {
    const zn = seaZoneNow();
    const rugosity = zn === 'reef' ? 4.8 : zn === 'trench' ? 6.2 : 2.6;
    return R.bottomBase + noise1(t * (zn === 'reef' ? 0.032 : 0.018) + R.groundSeed) * rugosity + noise1(t * 0.08 + R.groundSeed * 3) * (zn === 'reef' ? 1.5 : 0.8);
  };

  /* the bite comes from a fish that is there; junk, specials and the developer's target still
     come from the shared roll (strictly guarding ecology so freshwater devTarget never spawns at sea!) */
  function devTargetAllowedHere() {
    if (!(isDev && profile.devTarget && SPECIES[profile.devTarget.id])) return false;
    if (dev && dev.forceBypassEco) return true;
    return (SPECIES[profile.devTarget.id].where[spot.id] || 0) > 0;
  }
  function forced() {
    return (devTargetAllowedHere() ? SPECIES[profile.devTarget.id] : null) || dev.nextKind || dev.nextSpecies;
  }
  function seaRollBite(args) {
    if (!(isDev && profile.devTarget && SPECIES[profile.devTarget.id]) || devTargetAllowedHere()) {
      return rollBite(args);
    }
    const savedTarget = profile.devTarget;
    profile.devTarget = null;
    try {
      return rollBite(args);
    } finally {
      profile.devTarget = savedTarget;
    }
  }
  function takeFrom(l, w) {
    if (!l || !l.fish.length) return null;
    // (weightedPick returns the first item when every weight is zero: nothing fits, nothing bites)
    if (!l.fish.some((x) => w(x) > 0)) return null;
    const f = weightedPick(l.fish, w);
    if (!f) return null;
    l.fish.splice(l.fish.indexOf(f), 1);
    summarize(l);
    if (l.schoolModels) dropSchool(l);
    return { ...f, at: Date.now() };
  }
  function biteFor(lureKind, depth, layer) {
    const chum = seaChum(depth);
    const f = forced();
    const shared = seaRollBite({ spotId: spot.id, mode: 'sea', lure: lureKind, depth, chum });
    if (f || shared.kind !== 'fish') return shared;
    // the hook sorts them too: a fish too small for it cannot take it
    const hook = hookFor('sea');
    // a sabiki string takes the small fish the shared roll picked, not the sounder's big marks
    if (hook.sabiki) return shared;
    const reefBottom = seaZoneNow() === 'reef' && depth >= R.bottomM - 9.5;
    const c = takeFrom(layer, (x) => {
      const spBonus = reefBottom && (x.id === 'grouper' || x.id === 'seabream') ? 1.85 : 1;
      return (SPECIES[x.id].lure[lureKind] || 0.3) * spBonus * (x.id === shared.id ? 1.5 : 1) * (hookFit(hook, x.weightKg).take >= 1 ? 1 : 0);
    });
    return c || shared;
  }
  function nearLayer(d) {
    // Port rail ('port') cross-current drift holds vertical slow-pitch jigs in the golden sonar target band 35% longer!
    const spreadMul = stationNow() === 'port' ? 1.35 : 1.0;
    let best = null, bd = 1e9;
    for (const l of R.layers) {
      const k = Math.abs(l.depth - d);
      if (k < l.spread * spreadMul && k < bd && (l.fish.length || l.bait)) { bd = k; best = l; }
    }
    return best;
  }

  /* ---------- sea chum: cut bait over the side; it sinks slowly, and a slick drifts off ---------- */
  const slickMat = slickMaterial();
  function seaChum(depth) {
    let f = 0;
    for (const c of R.chums) {
      const age = game.time - c.t;
      // the chunks reach a depth only after they have sunk to it
      f += smooth(0, 25, age - depth / 0.32) * (1 - smooth(160, 320, age));
    }
    // a ground-bait ball thrown the ordinary way (game.doChum) also works once it has sunk to
    // the rig: it lands over the line (game.target follows the rig) and goes down slowly
    const bp = R.baitPos && R.baitPos();
    if (bp && game.chumAt) {
      const k = game.chumAt(bp);
      if (k > 0) {
        const newest = (game.chum.balls || []).reduce((t, b) => Math.max(t, b.t), -1e9);
        f = Math.max(f, k * 1.4 * smooth(0, 25, game.time - newest - depth / 0.32));
      }
    }
    return clamp(f / 1.4, 0, 1);
  }
  R.doChum = () => {
    if (profile.chum <= 0) { bus.emit('toast', 'noChum'); return false; }
    profile.chum -= 1; save();
    const at = entryPoint(W[30]).clone();
    const from = cam.position.clone().add(W[31].set(0.2, -0.35, 0).applyQuaternion(cam.quaternion));
    const pieces = [];
    for (let i = 0; i < 9; i++) {
      const m = chumChunk();
      m.position.copy(from);
      scene.add(m);
      const to = at.clone().add(W[32].set(rand(-1.4, 1.4), 0, rand(-1.4, 1.4)));
      pieces.push({ m, from: from.clone(), to, t: -i * 0.035, dur: 0.45 + Math.random() * 0.25, sink: 0, spin: new THREE.Vector3(rand(-6, 6), rand(-6, 6), rand(-6, 6)), landed: false });
    }
    const slick = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), slickMat.clone());
    slick.rotation.x = -Math.PI / 2; slick.position.copy(at); slick.renderOrder = 2;
    slick.visible = false;
    scene.add(slick);
    R.chums.push({ t: game.time + 0.6, at: at.clone(), pieces, slick });
    if (R.chums.length > 3) { const old = R.chums.shift(); disposeChum(old); }
    // the HUD's chum chip and the whole-swim chum use the shared list: put the spot under the boat
    const c = game.chum;
    c.balls = (c.balls || []).filter((b) => game.time - b.t < 300).slice(-2);
    c.balls.push({ at: at.clone().setY(0), t: game.time + 0.6 });
    c.at.copy(at); c.until = game.time + 300; c.strength = 1;
    sfx.whoosh(0.3);
    bus.emit('chum');
    bus.emit('toast', 'seaChum');
    return true;
  };
  function disposeChum(c) {
    for (const p of c.pieces) { scene.remove(p.m); p.m.geometry.dispose(); }
    scene.remove(c.slick); c.slick.geometry.dispose(); c.slick.material.dispose();
  }
  function updateChums(dt) {
    for (const c of R.chums) {
      for (const p of c.pieces) {
        if (!p.m.parent) continue;
        p.t += dt;
        if (p.t < 0) continue;
        if (!p.landed) {
          const u = Math.min(1, p.t / p.dur);
          const wy = water.heightAt(p.to.x, p.to.z, game.time);
          p.m.position.lerpVectors(p.from, W[33].copy(p.to).setY(wy), u);
          p.m.position.y += Math.sin(Math.PI * u) * 0.8;
          p.m.rotation.x += p.spin.x * dt; p.m.rotation.y += p.spin.y * dt;
          if (u >= 1) { p.landed = true; fx.splash(p.to.x, p.to.z, 0.12, [0.8, 0.7, 0.62]); if (Math.random() < 0.4) sfx.plop(0.12); }
        } else {
          // sinking, tumbling slowly, drifting with the water; gone from sight a few metres down
          p.sink += dt * 0.32;
          p.m.position.addScaledVector(R.drift, dt * 0.12);
          const wy = water.heightAt(p.m.position.x, p.m.position.z, game.time);
          p.m.position.y = wy - 0.03 - p.sink;
          p.m.rotation.x += dt * 0.8; p.m.rotation.z += dt * 0.5;
          if (p.sink > 5) { scene.remove(p.m); }
        }
      }
      // the slick: oil from the cut bait spreading and drifting down-current
      const age = game.time - c.t;
      const s = c.slick;
      if (age > 0 && age < 330) {
        s.visible = true;
        const r = 1.2 + Math.sqrt(age) * 0.55;
        s.scale.set(r * 1.6, r * 0.9, 1);
        s.rotation.z = Math.atan2(R.drift.x, R.drift.z);
        s.position.copy(c.at).addScaledVector(R.drift, age * 0.06 + r * 0.4);
        s.position.y = water.heightAt(s.position.x, s.position.z, game.time) + 0.03;
        s.material.opacity = 0.13 * smooth(0, 6, age) * (1 - smooth(200, 330, age));
      } else s.visible = false;
    }
  }

  /* ---------- rigs ---------- */
  function applyRig() {
    const r = R.rig;
    show(jigRod.group, r !== 'topwater'); show(popRod.group, r === 'topwater');
    R.rod = r === 'topwater' ? popRod : jigRod;
    R.tackle = r === 'topwater' ? POP_TK : r === 'live' ? LIVE_TK : TK;
    line.mesh.material.color.set(r === 'topwater' ? 0xd8e4ea : 0x4aa870);
    show(jig.group, r === 'jig');
    for (const o of [rig.sinker, rig.bead, rig.swivel, leaderLine.mesh]) show(o, r === 'live');
    show(popper.group, r === 'topwater' && R.topLure === 'popper');
    show(pencil.group, r === 'topwater' && R.topLure === 'pencil');
    if (R.bait) show(R.bait.model.group, r === 'live');
    R.lure = r === 'topwater' ? (R.topLure === 'pencil' ? pencil : popper) : null;
    // another rod in the hands: the line takes its new shape at once, not dragged from the old,
    // and the new rig hangs under the new tip from the first frame
    line.snap(); leaderLine.reset(); endEase.reset(); R.snapHang = 2;
  }
  R.setRig = (name) => {
    if (!SEA_RIGS.includes(name)) return false;
    if (!['ready', 'reveal'].includes(R.state)) { bus.emit('toast', 'rigBusy'); return false; }
    if (name === 'live' && !R.bait && !loadBait()) { bus.emit('toast', 'noLive'); return false; }
    R.rig = name; profile.seaRig = name; save();
    if (name === 'live' && lineFor('sea').breakKg < 20) bus.emit('toast', 'lineThin');
    else bus.emit('toast', name === 'jig' ? 'rigJig' : name === 'live' ? 'rigLive' : R.topLure === 'pencil' ? 'topPencil' : 'topPopper');
    applyRig();
    R.reset();
    bus.emit('spot-loaded', { spot: game.spotDef, mode: game.modeId });
    bus.emit('sea-rig', name);
    return true;
  };
  R.nextRig = () => {
    if (!['ready', 'reveal'].includes(R.state)) { bus.emit('toast', 'rigBusy'); return false; }
    const i = SEA_RIGS.indexOf(R.rig);
    const next = SEA_RIGS[(i + 1) % SEA_RIGS.length];
    // no bait in the well: skip the live rig rather than stop on a refusal
    if (next === 'live' && !R.bait && !R.liveWell.length && !isDev && !(profile.aquarium || []).some((x) => R.canLiveBait(x))) { bus.emit('toast', 'noLive'); return R.setRig(SEA_RIGS[(i + 2) % SEA_RIGS.length]); }
    return R.setRig(next);
  };
  R.setTopLure = (k) => {
    if (k !== 'popper' && k !== 'pencil') return false;
    if (R.rig === 'topwater' && R.state !== 'ready') { bus.emit('toast', 'rigBusy'); return false; }
    R.topLure = k; profile.seaTopLure = k; save();
    applyRig();
    if (R.rig === 'topwater') bus.emit('toast', k === 'pencil' ? 'topPencil' : 'topPopper');
    return true;
  };

  /* ---------- live bait: the live well ---------- */
  R.canLiveBait = (c) => !!c && c.kind === 'fish' && c.lengthCm <= LIVE_MAX_CM && SPECIES[c.id] && (SPECIES[c.id].where.harbor || SPECIES[c.id].where.coast);
  R.addLiveBait = (c) => {
    if (!R.canLiveBait(c) || c.liveWell) return false;
    c.liveWell = true;
    R.liveWell.push({ ...c });
    if (R.liveWell.length > 6) R.liveWell.shift();
    bus.emit('toast', 'liveIn:' + (R.liveWell.length + (R.bait ? 1 : 0)));
    return true;
  };
  function loadBait() {
    let c = R.liveWell.shift();
    // the bait bucket (caught on a sabiki, or bought at the bait shop)
    if (!c) c = takeLiveBait('sea');
    if (!c) {
      const i = (profile.aquarium || []).findIndex((x) => R.canLiveBait(x));
      if (i >= 0) { c = profile.aquarium.splice(i, 1)[0]; save(); bus.emit('toast', 'fromTank'); }
    }
    if (!c && isDev) c = makeCatch('mackerel', SPECIES.mackerel, 35);
    if (!c) return false;
    setBait(c);
    return true;
  }
  function setBait(c) {
    if (R.bait) dropBait();
    const model = hookedModel(game, c, { preferPool: true });
    const s = c.lengthCm / 100;
    const L = LOOKS[SPECIES[c.id].look] || { h: 0.1 };
    // through the back, ahead of the dorsal fin: the hook rides on top, point up
    hookHolder.position.set(0, (L.h || 0.1) * 0.98, 0.12);
    hookHolder.scale.setScalar(1 / s);
    hookHolder.rotation.set(0, Math.PI / 2, 0);
    hookHolder.frustumCulled = false;
    model.group.add(hookHolder);
    model.group.frustumCulled = false;
    model.group.traverse((o) => { o.frustumCulled = false; });
    scene.add(model.group);
    R.bait = { c, model, vigor: 1, pos: new THREE.Vector3(), vel: new THREE.Vector3(), head: new THREE.Vector3(0, 0, 1), nervous: 0, turnT: 0, eaten: false, born: game.time };
    R.bait.model.group.visible = false;
    show(model.group, R.rig === 'live');
    R.parts.push(model.group);
  }
  function dropBait() {
    if (!R.bait) return;
    hookHolder.removeFromParent();
    releaseHookedFish(game, R.bait.model);
    const i = R.parts.indexOf(R.bait.model.group); if (i >= 0) R.parts.splice(i, 1);
    R.bait = null;
  }
  function dropPendingModel() {
    if (!R.pendingModel) return;
    releaseHookedFish(game, R.pendingModel);
    R.pendingModel = null;
  }
  function dropStrikeModel() {
    if (!R.strikeModel) return;
    releaseHookedFish(game, R.strikeModel);
    R.strikeModel = null;
  }

  /* ---------- the conventional reel: the lever, the thumb, line peeling off ---------- */
  function leverTo(open) {
    R.leverT = open ? 0.6 : -0.35;
    reel.setBail(open);
    if (lever) lever.rotation.x = R.leverA;
    seaSfx.lever(open);
  }
  function updateReel(dt) {
    if (lever) {
      // a stiff detent spring: the lever snaps to its stop and rings a little
      const k = 1400, c = 2 * Math.sqrt(k) * 0.42;
      R.leverV += (k * (R.leverT - R.leverA) - c * R.leverV) * dt;
      R.leverA += R.leverV * dt;
      lever.rotation.x = R.leverA;
    }
    // line comes off the drum in a lay from side to side, so the exit walks across it
    if (exit0 && reel.lineExit) reel.lineExit.x = exit0.x + Math.sin(R.peel) * 0.0105;
  }
  function payOut(m) {
    if (m <= 0) return;
    if (R.rod === jigRod) { if (reel.payOut) reel.payOut(m); R.peel += m / 2.2; }
    else if (popReel.payOut) popReel.payOut(m);
  }
  /* the right hand's moves: knob → lever → thumb on the spool, and back */
  function handTo(to, dur = 0.34, at = null) {
    if (R.handAt === to && !R.handAnim) return;
    R.handAnim = { from: R.handAnim ? R.handAnim.to : R.handAt, to, t: 0, dur, at, fired: false };
  }
  function updateHand(dt) {
    const H = R.handAnim;
    if (!H) return;
    H.t += dt;
    if (!H.fired && H.t >= H.dur * 0.45) { H.fired = true; if (H.at) H.at(); }
    if (H.t >= H.dur) { R.handAt = H.to; R.handAnim = null; }
  }
  const tmpM = new THREE.Matrix4();
  function reelAxes() {
    reel.group.updateMatrixWorld(true);
    tmpM.extractRotation(reel.group.matrixWorld);
    return { right: W[20].set(1, 0, 0).applyMatrix4(tmpM).normalize(), up: W[21].set(0, 1, 0).applyMatrix4(tmpM).normalize(), back: W[22].set(0, 0, 1).applyMatrix4(tmpM).normalize() };
  }
  /* holds are blended in the hand's own frame (xAx: toward the index side, yAx: out of the back
     of the hand). The knob hold from holdsFor carries xAx/yAx; the thumb and lever holds here are
     written as the older {thumb, palm} pair, which for a right hand means xAx = −thumb,
     yAx = −palm (body_slimshi's reach). Mixing the two conventions flipped the hand half a turn
     at the start of every move, so everything is converted first. */
  const frameOf = (h) => (h.xAx ? { x: h.xAx, y: h.yAx } : { x: h.thumb.clone().negate(), y: h.palm.clone().negate() });
  const blend = (a, b, k) => {
    const fa = frameOf(a), fb = frameOf(b);
    const y = new THREE.Vector3().lerpVectors(fa.y, fb.y, k).normalize();
    const x = new THREE.Vector3().lerpVectors(fa.x, fb.x, k); x.addScaledVector(y, -x.dot(y)).normalize();
    const n = k < 0.5 ? a : b;
    // the surfaces the hand closes on, and the thumb's target, belong to whichever hold is nearer
    // the nearer hold's surfaces, roles and thumb target come with it, or the blended hand
    // would be fitted as a fist round a reel it is only resting a thumb on
    return { at: new THREE.Vector3().lerpVectors(a.at, b.at, k), xAx: x, yAx: y, pose: n.pose, r: n.r,
      shapes: n.shapes, clear: n.clear, roles: n.roles, palmWant: n.palmWant, mayCurl: n.mayCurl,
      search: n.search, range: n.range, id: n.id, crank: n.crank, thumbT: n.thumbT };
  };
  R.thumbTarget = new THREE.Vector3();
  // the free-spool hand, in the reel's own axes (right, up, back)
  R.thumbAxes = { thumb: [1, 0, 0], palm: [0, -1, 0], off: [0, 0, 0], pose: 'line' };
  function thumbHold() {
    const ax = reelAxes();
    // the thumb pad on the line, a little behind the top of the drum
    const press = R.thumbBrake * 0.0012 + Math.sin(R.t * 23) * 0.00025 * (R.state === 'drop' ? 1 : 0);
    rbody.updateMatrixWorld(true);
    R.thumbTarget.set(0.004, 0.05 + 0.0362 * 0.84 - press / 0.76, 0.0362 * 0.54).applyMatrix4(rbody.matrixWorld);
    const at = W[23].copy(R.thumbTarget).addScaledVector(ax.right, 0.013).addScaledVector(ax.up, -0.006).addScaledVector(ax.back, 0.004);
    const A = R.thumbAxes, o = A.off;
    at.addScaledVector(ax.right, o[0]).addScaledVector(ax.up, o[1]).addScaledVector(ax.back, o[2]);
    const dir = (k, out) => out.set(0, 0, 0).addScaledVector(ax.right, k[0]).addScaledVector(ax.up, k[1]).addScaledVector(ax.back, k[2]).normalize().clone();
    /* The free-spool hand: the thumb's pad presses the line on the drum and the fingers curl
       against the reel's frame beside it — they hold nothing. Giving them the reel's whole
       body to close on (which is what this used to do) pushed the hand 100 mm off the drum,
       because four fingers cannot wrap a 90 mm reel. So: nothing to hold, everything to keep
       clear of, and the thumb aimed at the spool (body_slimshi's fit lets the pad rest on the
       part it presses while the fingers still avoid it). */
    const sh = reel.shapes ? reel.shapes([]) : [];
    return { at: at.clone(), thumb: dir(A.thumb, W[24]), palm: dir(A.palm, W[25]), pose: A.pose,
      shapes: [], clear: sh, roles: ['curl', 'curl', 'curl', 'curl'], palmWant: 0, id: 'R:spool',
      thumbT: { point: R.thumbTarget.clone(), press: true } };
  }
  function leverHold() {
    const ax = reelAxes();
    const p = lever ? lever.localToWorld(W[26].copy(leverTip)) : W[26].copy(jigRod.reelMount);
    // the clutch lever is thrown with the thumb and index: a pinch, the rest of the hand clear
    // of the reel it is reaching across
    const sh = reel.shapes ? reel.shapes([]) : [];
    return { at: p.clone().addScaledVector(ax.right, 0.005), thumb: W[27].copy(ax.up).multiplyScalar(0.3).addScaledVector(ax.back, -0.9).normalize().clone(),
      palm: ax.right.clone().negate(), pose: 'pinch', shapes: [], clear: sh, roles: ['pad', 'pad', 'curl', 'curl'], palmWant: 0, id: 'L:lever',
      thumbT: { point: p.clone(), press: true } };
  }
  /* The hands on a jigging rod since the cranks moved to the left: the RIGHT hand grips the
     foregrip with its THUMB resting above the reel (that thumb is the one that feathers the
     spool), and the LEFT hand winds. So there is no hand to move between knob and spool any
     more — the thumb is on the hand that never leaves the rod. The spool braking is a small
     press of that thumb, fed to the hold as `thumbPress`, exactly as on the baitcaster. */
  R.armsCustom = (arms, camera) => {
    if (R.rod !== jigRod) return false;
    if (!R.handAnim && R.handAt === 'knob') return false;
    if (!R.handAnim && R.handAt !== 'thumb') return false;
    const holds = holdsFor(jigRod, 'conv', arms.body, { thumbPress: clamp(R.thumbBrake + 0.12, 0, 1) });
    const lev = leverHold();
    let h, thumbK;
    const H = R.handAnim;
    if (H && H.to === 'thumb') {
      // the (rare) moment the hand comes over the lever: the LEFT hand pinches the lever tip
      const u = clamp(H.t / H.dur);
      h = blend(holds.left, lev, smooth(0, 1, u));
      thumbK = smooth(0.7, 1, u);
    } else { h = holds.left; thumbK = 0; }
    if (h) holds.left = h;
    arms.solve(camera, game.camYaw, holds, game.time);
    return true;
  };

  /* ---------- where the line goes in ---------- */
  function entryPoint(out) {
    const tip = R.rod.tipPos;
    out.copy(tip).addScaledVector(yawDir(R.yaw, 0, W[0]), 0.25);
    // Keep water entry safely outboard of the hull rail when alongside the hull, without forcing
    // port-rail X when already clear aft of the transom ('stern') or forward of the stem ('bow')!
    const st = stationNow();
    const hx = hull ? hull.position.x : 0;
    const hz = hull ? hull.position.z : 0;
    const lz = out.z - hz;
    const u = (lz - HULL.Z0) / HULL.L;
    const clearStern = st === 'stern' && (lz < HULL.Z0 - 0.78 || (lz < HULL.Z0 - 0.12 && Math.abs(out.x - hx) > 0.84));
    const clearBow = st === 'bow' && u > 1.0;
    if (!clearStern && !clearBow) {
      const localHalf = (st === 'bow' && u >= 0.55 && u <= 1.0) ? HULL.beamAt(u) : HULL_HALF;
      const reqOut = localHalf + 0.22;
      if ((out.x - hx) * SIDE < reqOut) out.x = hx + SIDE * reqOut;
    }
    // Real current scope: Kuroshio (0.62 m/s) leans the water entry markedly down-current!
    const curShift = 0.14 + Math.min(7.5, (R.entryLeadM || 0.18) + R.depthM * 0.026 + (R.curDriftM || 0) * 0.28);
    out.addScaledVector(R.drift, curShift);
    out.y = water.heightAt(out.x, out.z, game.time);
    return out;
  }

  /* ---------- reset ---------- */
  R.reset = () => {
    R.headDir = null; R.headPitch = 0; R.mouthPos = null; R.roll = 0; R.rollSide = 0; R.lureHead = null;
    R._pelagicSpiralW = 0; R._pelagicSpiralBank = 0; R._seaBreachId = 0; R._seaReentryId = 0; R._topRmbConsumed = false;
    R.state = 'ready'; R.depthM = 0; R.dropV = 0; R.slack = 0; R.thumbBrake = 0; R.falling = false; R.letting = false;
    R.pendingBite = null; R.flag = null; R.charge = 0; R.lineOut = 0.68; R.jigNod = 0; R.jigTapT = 0; R.seaPumpPitch = 0.2;
    R.walkYaw = 0; R.walkHeel = 0; R.popChugK = 0; R.walkSide = 1;
    R.curDriftM = 0; R.scopeDeg = 0; R.depthShear = 0; R.entryLeadM = 0.18; R.reefHung = false;
    dropPendingModel(); dropStrikeModel();
    if (R.handAt !== 'knob' || R.handAnim) { R.handAnim = null; R.handAt = 'knob'; }
    if (R.leverT !== -0.35) leverTo(false);
    reel.bailOpen = false; popReel.setBail(false);
    seaSfx.whirr(0);
    clearPredator(false);
    if (!R.layers.length || Math.random() < 0.35 || !R.layers.some((l) => l.fish.length)) rollLayers();
    if (R.rig === 'live' && !R.bait && !loadBait()) { R.rig = 'jig'; applyRig(); bus.emit('toast', 'noLive'); }
    if (R.bait) { R.bait.eaten = false; R.bait.model.group.visible = R.rig === 'live' && game.state !== 'idle'; R.bait.placed = false; }
    leaderLine.reset();
    hookPhysJig.reset(jigRod.tipPos.lengthSq() > 0.01 ? jigRod.tipPos : null);
    hookPhysTop.reset(popRod.tipPos.lengthSq() > 0.01 ? popRod.tipPos : null);
    bus.emit('hint', R.rig === 'jig' ? 'seaReady' : R.rig === 'live' ? 'liveReady' : 'topReady');
  };

  /* ---------- the frame ---------- */
  R.update = (dt, inp) => {
    R.t += dt;
    jigRod.tremble = 0; popRod.tremble = 0; line.vib = 0;
    const zn = seaZoneNow();
    spotHydrology('harbor', zn, game.time, seaHydro);
    // Combine real sea-zone current vector (Kuroshio 0.62 m/s, Reef 0.16 m/s, Trench 0.30 m/s)
    // with outboard beam drift so underwater rigs never drift into the hull keel
    const curSpd = Math.hypot(seaHydro.currentX, seaHydro.currentZ);
    R.curVec.set(SIDE * Math.max(0.28, Math.abs(seaHydro.currentX)), 0, seaHydro.currentZ - 0.12).normalize();
    R.drift.copy(R.curVec);
    // Accumulate real lateral current blow (Kuroshio pushes light M-power jigs diagonally; heavy H/XH holds bottom!)
    const rodHold = clamp(rodPowerFor('sea'), 0.72, 1.45);
    if (R.rig !== 'topwater' && R.depthM > 0.8 && !['ready', 'throw', 'fight', 'landing', 'reveal'].includes(R.state)) {
      const zoneShear = zn === 'kuroshio' ? 1.18 : zn === 'trench' ? 0.90 : 0.58;
      const depthShear = clamp((0.20 + smooth(2, 28, R.depthM) * 0.44 + smooth(28, 90, R.depthM) * 0.28) * zoneShear, 0.18, 1.08);
      const rigSinkHold = R.rig === 'live' ? 1.22 : 1.05;
      const targetDrift = R.depthM * curSpd * depthShear * (R.rig === 'live' ? 0.56 : 0.74) / (rodHold * rigSinkHold);
      const buildRate = R.state === 'drop' || R.letting ? 1.45 : (inp.down ? 0.85 : 0.55);
      R.depthShear = damp(R.depthShear || depthShear, depthShear, 2.8, dt);
      R.entryLeadM = damp(R.entryLeadM || 0.18, clamp(0.14 + targetDrift * 0.34 + depthShear * 0.22, 0.14, 2.4), 2.2, dt);
      if (inp.down && !R.letting) {
        R.curDriftM = damp(R.curDriftM || 0, targetDrift * 0.72, 1.2, dt);
      } else {
        R.curDriftM = damp(R.curDriftM || 0, targetDrift, buildRate, dt);
      }
      R.scopeDeg = Math.round(THREE.MathUtils.radToDeg(Math.atan2(R.curDriftM || 0, Math.max(1, R.depthM))));
    } else {
      R.curDriftM = damp(R.curDriftM || 0, 0, 4, dt);
      R.depthShear = damp(R.depthShear || 0, 0, 3.2, dt);
      R.entryLeadM = damp(R.entryLeadM || 0.18, 0.18, 3.2, dt);
      R.scopeDeg = 0;
    }

    R.bottomM = bottomAt(game.time);
    const lineKg = lineFor('sea').breakKg;
    if (game.dragFrac) {
      R.drag = clamp(lineKg * game.dragFrac(), lineKg * 0.15, lineKg * 0.90);
    } else {
      R.drag = clamp(R.drag + inp.dragDelta * lineKg * 0.05, lineKg * 0.15, lineKg * 0.95);
    }
    const hitKey = (k) => game.input && game.input.hit && game.input.hit(k) && !game.uiBlock && !game.photo;
    if (hitKey('KeyB')) R.nextRig();
    if (hitKey('KeyV')) {
      if (R.rig === 'topwater') R.setTopLure(R.topLure === 'popper' ? 'pencil' : 'popper');
      else if (R.rig === 'live' && R.state === 'ready') { if (R.liveWell.length || (profile.aquarium || []).some((x) => R.canLiveBait(x))) { loadBait(); bus.emit('toast', 'baitNext:' + R.liveWell.length); R.reset(); } else bus.emit('toast', 'noLive'); }
    }
    if (R.flag && (R.flag.until || 0) < game.time) R.flag = null;
    updateHand(dt);
    updateReel(dt);
    updateChums(dt);
    updateBoil(dt);
    let pitchT = 0.25;
    if (R.state === 'fight' || R.state === 'landing') pitchT = updateFight(dt, inp);
    else if (R.state === 'reveal') pitchT = 0.3;
    else if (R.rig === 'jig') pitchT = updateJig(dt, inp);
    else if (R.rig === 'live') pitchT = updateLive(dt, inp);
    else pitchT = updateTop(dt, inp);
    finish(dt, inp, pitchT);
  };

  /* ---------- jig ---------- */
  function startDrop(kind) {
    // the hand goes to the lever, throws it, and the thumb settles on the spool; the drum is
    // free the moment the lever moves
    handTo('thumb', 0.3, () => {
      leverTo(true);
      R.state = 'drop'; R.dropV = 0.5; R.dropT = 0;
      if (R.depthM < 0.3) {
        const e = entryPoint(W[1]);
        // Heavy 200g offshore slow-pitch jig vs 120g sinker + live bait heavy plunge (1.70–2.25)
        const massG = kind === 'live' ? 120 + ((R.bait && R.bait.c && R.bait.c.weightKg ? R.bait.c.weightKg * 1000 : 85)) : 200;
        const plungeScale = fx.baitEntry
          ? fx.baitEntry(e.x, e.z, { massG, speed: kind === 'live' ? 4.8 : 6.2 })
          : (kind === 'live' ? 1.98 : 1.78);
        if (!fx.baitEntry) fx.splash(e.x, e.z, plungeScale);
        sfx.plop(kind === 'live' ? 1.35 : 1.15);
        sfx.splash(kind === 'live' ? 0.95 : 0.78);
      }
      bus.emit('hint', kind === 'live' ? 'liveDrop' : 'seaDrop');
    });
    R.state = 'throw';
  }
  function engage(next) {
    R.dropV = 0;
    R.state = next;
    seaSfx.whirr(0);
    setContinuous({});
    handTo('knob', 0.3, () => { leverTo(false); });
    R.flag = { text: zh() ? '合线' : 'ENGAGED', d: R.depthM, until: game.time + 1.2, color: '#9fe6c8' };
  }
  function touchBottom(kind) {
    R.depthM = R.bottomM;
    R.state = 'bottom'; R.bottomT = 0;
    R.overrun = R.dropV * 0.1;          // the drum runs on a turn or two before the thumb stops it
    R.dropV = 0;
    sfx.thud(); sfx.tick();
    bus.emit('signal', 'bottom');
    bus.emit('hint', kind === 'live' ? 'liveDrop' : 'seaBottom');
    R.flag = { text: zh() ? '触底 BTM' : 'BOTTOM', d: R.bottomM, until: game.time + 3, color: '#ffd24a' };
  }
  function dropStep(dt, vmax, feather = 1) {
    // the thumb feathers the drum harder as the bottom comes up; in strong Kuroshio cross-current,
    // excessive line scope slows vertical sink unless paired with heavy H/XH jigging tackle!
    const toBottom = R.bottomM - R.depthM;
    R.thumbBrake = damp(R.thumbBrake, clamp(1 - toBottom / 10, 0, 1) * 0.55 * feather, 5, dt);
    const scopeRatio = (R.curDriftM || 0) / Math.max(6, R.depthM);
    const curSinkPenalty = 1 / (1 + scopeRatio * 0.45);
    const vT = vmax * (1 - R.thumbBrake) * curSinkPenalty;
    R.dropV = R.dropV < vT ? Math.min(vT, R.dropV + 9 * dt) : damp(R.dropV, vT, 6, dt);
    R.dropT = (R.dropT || 0) + dt;
    const before = R.depthM;
    // a flat jig falls in swoops: it glides, flips and glides the other way
    const flutter = 0.82 + 0.18 * Math.sin(R.dropT * 7.5);
    R.depthM = Math.min(R.bottomM, R.depthM + R.dropV * flutter * dt);
    const paid = (R.depthM - before) * (1.03 + scopeRatio * 0.16);
    payOut(paid);
    seaSfx.whirr(clamp(R.dropV / VMAX_JIG), R.thumbBrake);
    setContinuous({ cut: 0.2 + 0.15 * R.dropV / VMAX_JIG, reel: 0 });
    return R.depthM >= R.bottomM - 0.01;
  }
  // fishing straight down, the rod is held out over the rail, square to the hull;
  // in 'ready' state, full 360° free-look turns the held rod smoothly with your gaze!
  const OUT_YAW = () => (stationNow() === 'bow' ? game.camYaw : game.camYaw - SIDE * 0.3);
  function updateJig(dt, inp) {
    let pitchT = 0.25;
    if (R.state === 'ready') {
      const gazeYaw = game.camYaw + (game.lookYaw || 0);
      R.yaw = damp(R.yaw, gazeYaw + clamp(inp.nx * 0.32, -0.32, 0.32), 7.5, dt);
      // Lowering gaze (-62°..+56°) dips the jigging rod tip so the 200g jig touches & rests on the non-skid deck!
      pitchT = clamp(0.24 + (game.lookPitch || 0) * 0.72 + (inp.ny || 0) * 0.12, -0.52, 0.46);
      R.depthM = 0;
      if (inp.pressed) startDrop('jig');
    } else {
      R.yaw = damp(R.yaw, OUT_YAW() + clamp(inp.nx * 0.3, -0.3, 0.3), 5, dt);
      if (R.state === 'throw') {
        pitchT = 0.22;
        reel.turn(0, dt);
      } else if (R.state === 'drop') {
        pitchT = 0.12;
        reel.turn(0, dt);
        const hitB = dropStep(dt, VMAX_JIG);
        // a jig fluttering down through fish gets hit
        jigBites(dt, true);
        if (R.state !== 'drop') return pitchT;
        if (inp.pressed && R.depthM > 1) { engage('jig'); bus.emit('hint', 'seaJig'); }
        else if (hitB) touchBottom('jig');
      } else if (R.state === 'bottom') {
        pitchT = 0.12;
        reel.turn(0, dt);
        R.bottomT += dt;
        const isReef = seaZoneNow() === 'reef';
        // Reef snag warning & snag hang if jig is left dragging across jagged 38m coral/wreck pinnacles!
        if (isReef && R.bottomT > 0.68 && !R.reefHung) {
          R.flag = { text: zh() ? '⚠️ 暗礁易挂 · 速抬竿' : '⚠️ REEF SNAG · LIFT!', d: R.bottomM, until: game.time + 0.6, color: '#ff784e' };
          jigRod.tremble = Math.max(jigRod.tremble || 0, 0.45);
          if (R.bottomT > 1.85) {
            R.reefHung = true;
            sfx.tick();
            R.flag = { text: zh() ? '磕礁挂底 · 右键弹竿解挂' : 'HUNG ON REEF · POP ROD!', d: R.bottomM, until: game.time + 2.5, color: '#ff5238' };
          }
        }
        if (R.reefHung) {
          R.slack = damp(R.slack, 0, 8, dt);
          jigRod.tremble = Math.max(jigRod.tremble || 0, 0.72);
          line.vib = Math.max(line.vib || 0, 0.014);
          pitchT = inp.down ? 0.48 : 0.18;
          if (inp.rightPressed || inp.space || inp.pressed) {
            R.reefHung = false;
            sfx.whoosh(0.28); sfx.click();
            engage('jig');
            R.depthM = R.bottomM - 0.85;
            bus.emit('hint', 'seaJig');
          }
          return pitchT;
        }
        // slack: the jig lies on the bed and the drift keeps drawing a little line off
        R.slack = damp(R.slack, 1.1, 3, dt);
        if (R.overrun > 0) { const o = Math.min(R.overrun, dt * 1.2); R.overrun -= o; payOut(o); seaSfx.whirr(clamp(R.overrun * 4), 1); } else seaSfx.whirr(0);
        if (inp.pressed || R.bottomT > 2.6) { engage('jig'); bus.emit('hint', 'seaJig'); R.depthM = R.bottomM - 0.4; }
      } else if (R.state === 'jig' || R.state === 'bite') {
        R.slack = damp(R.slack, 0, 4, dt);
        // hold F: throw the lever again and let the jig fall back down
        if (inp.letOut && R.state === 'jig') {
          if (!R.letting) { R.letting = true; handTo('thumb', 0.24, () => leverTo(true)); }
          if (reel.bailOpen) {
            const before = R.depthM;
            R.depthM = Math.min(R.bottomM - 0.2, R.depthM + 3.4 * dt);
            payOut(R.depthM - before);
            seaSfx.whirr(0.5, 0.3);
            R.falling = true;
          }
        } else if (R.letting) { R.letting = false; R.falling = false; seaSfx.whirr(0); handTo('knob', 0.26, () => leverTo(false)); }
        const dragSlow = seaZoneNow() === 'trench' && R.depthM > 62 ? 0.86 : 1.0;
        const canWind = inp.down && !R.letting && !reel.bailOpen && R.handAt === 'knob' && !R.handAnim;
        if (canWind) R.depthM = Math.max(0, R.depthM - 0.9 * (inp.gearMul || 1) * dragSlow * dt);
        reel.turn(canWind ? 12 * (inp.gearMul || 1) : 0, dt, { gear: inp.gear || game.reelGear || 3, dragOut: 0 });
        if (!R.letting) setContinuous({ reel: canWind ? 0.7 * (inp.gearMul || 1) : 0, gear: game.reelGear });
        R.jerkT += dt;
        const keyJigNow = !!(game.input && game.input.keyRightPressed && !game.uiBlock && !game.photo);
        if (keyJigNow) R._jigKeyConsumed = true;
        if (((inp.rightPressed && !R._jigKeyConsumed) || keyJigNow || inp.space) && R.state === 'jig') {
          R.jerkT = 0; R.depthM = Math.max(0, R.depthM - 0.8 * dragSlow); sfx.whoosh(0.25);
          const gap = R.t - (R.lastJerk || 0);
          const portKeep = stationNow() === 'port' ? 0.78 : 0.7;
          R.rhythm = clamp((R.rhythm || 0) * portKeep + (gap > 0.42 && gap < 1.4 ? 0.36 : -0.15), 0, 1);
          R.lastJerk = R.t;
        }
        if (game.input && game.input.rightReleased) R._jigKeyConsumed = false;
        pitchT = R.jerkT < 0.25 ? 0.75 : 0.2;
        if (R.depthM < 0.5 && R.state === 'jig') { R.reset(); return pitchT; }
        if (R.state === 'jig') jigBites(dt, R.falling);
        if (R.state === 'bite') {
          R.biteT += dt;
          pitchT = -0.05;
          // Blind-fishing solid jig-rod transmission: sharp multi-nod slam & line vibration
          jigRod.tremble = Math.max(jigRod.tremble || 0, 0.94 + 0.32 * Math.abs(Math.sin(R.biteT * 25)));
          line.vib = Math.max(line.vib || 0, 0.018);
          R.jigNod = Math.max(R.jigNod || 0, Math.exp(-R.biteT * 3.2) * 0.28 + Math.abs(Math.sin(R.biteT * 19)) * 0.12);
          if (inp.space || inp.rightPressed || inp.pressed) { const c = R.pendingBite, m = R.pendingModel; R.pendingBite = null; R.pendingModel = null; R.hook(c, { model: m }); }
          else if (R.biteT > 1.0 && selfHook('sea', R.letting ? 'letout' : 'retrieve', R.pendingBite)) { const c = R.pendingBite, m = R.pendingModel; R.pendingBite = null; R.pendingModel = null; bus.emit('result', 'selfHook'); R.hook(c, { model: m }); }
          else if (R.biteT > 1.0) { dropPendingModel(); R.pendingBite = null; R.state = 'jig'; bus.emit('result', 'late'); bus.emit('hint', 'seaJig'); }
        }
      }
    }
    return pitchT;
  }
  function jigBites(dt, falling) {
    if (game.scared) return;
    const fit = rigFit(spot.id, 'sea');
    const zn = seaZoneNow();
    const st = stationNow();
    const l = nearLayer(R.depthM);
    const chum = seaChum(R.depthM);
    // Reef 38m bottom slow-pitch grouper/bream ×1.6; Port rail ×1.28; Kuroshio wide-scope penalty if light jig blown off-cone!
    const reefBottomBonus = zn === 'reef' && R.depthM >= R.bottomM - 9.5 ? 1.60 : 1.0;
    const portRailBonus = st === 'port' ? 1.28 : 1.0;
    const scopeRatio = (R.curDriftM || 0) / Math.max(8, R.depthM);
    const kuroshioScopeFit = zn === 'kuroshio' ? clamp(1.18 - Math.max(0, scopeRatio - 0.26) * 1.15, 0.55, 1.18) : 1.0;
    const rate = biteRate({ spotId: spot.id, mode: 'sea', chumActive: chum, time: game.timeName }) * fit * reefBottomBonus * portRailBonus * kuroshioScopeFit;
    const hasFish = l && l.fish.length;
    // Blind-fishing pre-bite probe taps when working a jig through an active fish layer
    if (hasFish && R.state === 'jig' && (R.rhythm > 0.22 || falling)) {
      R.jigTapT = (R.jigTapT || 0) - dt;
      if (R.jigTapT <= 0 && Math.random() < 0.45) {
        R.jigTapT = rand(0.55, 1.25);
        R.jigNod = Math.max(R.jigNod || 0, 0.075);
        jigRod.tremble = Math.max(jigRod.tremble || 0, 0.56);
        line.vib = Math.max(line.vib || 0, 0.007);
      } else if (R.jigTapT <= 0) R.jigTapT = rand(0.4, 0.9);
    }
    const p = hasFish ? rate / 60 * (0.6 + Math.max(R.rhythm || 0, falling ? 0.7 : 0) * 2.4) * (R.jerkT < 1.5 || falling ? 1.4 : 0.4) * Math.min(1.5, 0.5 + l.fish.length * 0.15) : 0.004 * fit * reefBottomBonus;
    if (Math.random() < p * dt * 2.2) {
      if (R.state === 'drop') {
        // hit on the fall: the drum stops dead under the thumb — engage and strike
        engage('jig');
      }
      R.state = 'bite'; R.biteT = 0; R.jigNod = 0.34;
      const entB = entryPoint(W[2]);
      water.addRipple(entB.x, entB.z, 0.26);
      R.pendingBite = biteFor('jig', R.depthM, l);
      dropPendingModel();
      R.pendingModel = hookedModel(game, R.pendingBite, { preferPool: true });
      sfx.tick(); bus.emit('signal', 'bite'); bus.emit('hint', 'lureBite');
    }
  }

  /* ---------- live bait ---------- */
  R.pred = null;
  function clearPredator(keepModel) {
    const P = R.pred;
    if (!P) return;
    if (!keepModel && P.model) releaseHookedFish(game, P.model);
    R.pred = null;
  }
  function spawnPredator() {
    const b = R.bait;
    // a hunter from a layer near the bait if there is a big one there (what the sounder showed);
    // otherwise something pelagic passing through
    let c = null;
    const f = forced();
    const layer = R.layers.find((l) => Math.abs(l.depth - R.depthM) < l.spread + 14 && l.fish.some((x) => x.lengthCm >= 70));
    const shared = seaRollBite({ spotId: spot.id, mode: 'sea', lure: 'live', depth: R.depthM, chum: seaChum(R.depthM) });
    if (f || shared.kind !== 'fish') c = shared;
    else if (layer && Math.random() < 0.7) c = takeFrom(layer, (x) => (x.lengthCm >= 70 && hookFit(hookFor('sea'), x.weightKg).take >= 1 ? x.lengthCm * (liveBaitPull(b.c.id, x.id) ?? 1) : 0));
    if (!c) {
      const d = R.depthM;
      const hook = hookFor('sea');
      const maxKg = (s) => s.a * Math.pow(s.len[1], s.b) / 1000;
      // by mass, not length: a metre of hairtail weighs two kilos; tuna and amberjack are what a
      // live bait is for
      // a known bait fish brings its own hunters (BAITFISH); any other small fish, the big ones
      const pull = (id) => liveBaitPull(b.c.id, id);
      const sternBoost = (id) => (stationNow() === 'stern' && (id === 'marlin' || id === 'yellowtail') ? 1.45 : 1.0);
      const pick = weightedPick(seaPool(), ([id, s]) => s.where.harbor * depthFit(s, d) * sternBoost(id) * (pull(id) ?? (maxKg(s) >= 25 ? 8 : maxKg(s) >= 6 ? 1.0 : 0.1)) * (maxKg(s) >= hook.min ? 1 : 0));
      const id = pick ? pick[0] : 'yellowtail';
      // what comes to a live bait is the bigger end of the run, and big enough for the hook
      let q = (SPECIES[id].rarity || 0) >= 4 ? qFor(id, 0.1) : Math.max(rollQ(0.1), Math.round(rand(50, 95)));
      c = makeCatch(id, SPECIES[id], q);
      while (c.weightKg < hook.min && q < 100) { q = Math.min(100, q + 6); c = makeCatch(id, SPECIES[id], q); }
    }
    // it comes up from below: on the sounder a thick mark rising toward the bait's trace
    const ang = rand(0, Math.PI * 2), hr = rand(0.6, 2.6);
    const startD = Math.min(R.bottomM - 2, R.depthM + rand(11, 22));
    const wy0 = water.heightAt(b.pos.x, b.pos.z, game.time);
    const start = new THREE.Vector3(R.sinkerPos.x + Math.cos(ang) * hr, wy0 - Math.max(startD, R.depthM + 4), R.sinkerPos.z + Math.sin(ang) * hr);
    if (start.x * SIDE < HULL_HALF + 1) start.x = SIDE * (HULL_HALF + 1);
    let model = null;
    if (c.kind === 'fish' || c.kind === 'shiba') {
      model = hookedModel(game, c, { preferPool: true });
      model.group.position.copy(start);
      underwaterFishVisibility(game, spot.id, start, wy0, { fish: model });
      scene.add(model.group);
    }
    R.pred = { c, model, pos: start, vel: new THREE.Vector3(), t: 0, phase: 'approach', circleT: 0, refuse: Math.random() < 0.22 * (1.2 - b.vigor * 0.4), L: c.lengthCm || 120, ang: Math.random() * 6.28 };
    bus.emit('hint', 'liveSoak');
  }
  function updatePredator(dt) {
    const P = R.pred, b = R.bait;
    if (!P || !b) return;
    P.t += dt;
    const to = W[3].subVectors(b.pos, P.pos);
    const dist = to.length();
    let speed = 1.8, aim = W[4];
    if (P.phase === 'approach') {
      // rising in slow spirals under the bait
      P.ang += dt * 0.5;
      aim.copy(b.pos).add(W[5].set(Math.cos(P.ang) * 1.8, -1.2, Math.sin(P.ang) * 1.8));
      speed = 1.25 + 0.5 * smooth(18, 6, dist);
      if (dist < 3.4) { P.phase = 'circle'; P.circleT = rand(1.4, 3.2); }
    } else if (P.phase === 'circle') {
      P.ang += dt * 0.9;
      aim.copy(b.pos).add(W[5].set(Math.cos(P.ang) * 2.4, -0.3 + Math.sin(P.t * 2) * 0.4, Math.sin(P.ang) * 2.4));
      speed = 1.3;
      P.circleT -= dt;
      if (P.circleT <= 0) { P.phase = P.refuse ? 'leave' : 'strike'; if (P.phase === 'strike') fightSfx.run(0.6); }
    } else if (P.phase === 'strike') {
      aim.copy(b.pos); speed = 6.5;
      if (dist < 0.35 + P.L / 300) { take(); return; }
    } else if (P.phase === 'leave') {
      aim.copy(P.pos).addScaledVector(W[5].copy(to).normalize().negate(), 6).add(W[6].set(0, -3, 0)); speed = 2.2;
      if (dist > 22) { clearPredator(false); bus.emit('hint', 'liveSoak'); R.nextPred = rand(12, 30); return; }
    }
    const dir = W[7].subVectors(aim, P.pos);
    const dl = dir.length();
    if (dl > 1e-3) dir.multiplyScalar(1 / dl);
    P.vel.lerp(dir.multiplyScalar(speed), 1 - Math.exp(-(P.phase === 'strike' ? 6 : 1.8) * dt));
    P.pos.addScaledVector(P.vel, dt);
    const wy = water.heightAt(P.pos.x, P.pos.z, game.time);
    P.pos.y = Math.min(P.pos.y, wy - 1.2);
    keepFishOffHull(P.pos, (P.L || 120) / 100, P.vel);
    if (P.model) {
      P.model.group.position.copy(P.pos);
      P.model.group.lookAt(W[8].copy(P.pos).add(P.vel));
      P.model.animate(game.time, { speed: 0.8 + P.vel.length() * 0.6, struggle: 0 });
      underwaterFishVisibility(game, spot.id, P.pos, wy, { fish: P.model });
    }
    // the bait knows: it panics as the hunter closes, with a sharp dart inside 5 m
    const nFar = P.phase === 'leave' ? 0 : smooth(16, 2.5, dist);
    const nClose = P.phase === 'leave' ? 0 : smooth(5.0, 0.55, dist);
    const n = Math.max(nFar, nClose);
    b.nervous = Math.max(b.nervous, n);
    if (nClose > 0.35 && R.state === 'soak' && !R.nervousShown) { R.nervousShown = true; bus.emit('hint', 'liveNervous'); bus.emit('signal', 'knock'); }
    else if (nFar > 0.35 && R.state === 'soak' && !R.nervousShown) { R.nervousShown = true; bus.emit('hint', 'liveNervous'); bus.emit('signal', 'knock'); }
  }
  function sonarPredatorPanic(b) {
    if (!b || b.eaten || !b.placed || !b.pos) return 0;
    let n = 0;
    const wyB = water.heightAt(b.pos.x, b.pos.z, game.time);
    const baitD = Math.max(0.4, wyB - b.pos.y);
    for (let i = 0; i < (R.layers || []).length; i++) {
      const l = R.layers[i];
      if (!l || !(l.maxCm >= 70)) continue;
      const dDepth = Math.abs((l.depth || 0) - baitD);
      if (dDepth >= 12) continue;
      const depthK = smooth(12, 2.2, dDepth);
      const sizeK = clamp(((l.maxCm || 70) - 55) / 90, 0.15, 1);
      n = Math.max(n, depthK * sizeK * 0.46);
    }
    if (R.state === 'soak' && R.nextPred != null && R.nextPred < 5.2) {
      n = Math.max(n, smooth(5.2, 0.12, R.nextPred) * 0.50);
    }
    if (R.state === 'take') n = 1;
    return n;
  }
  function take() {
    const P = R.pred, b = R.bait;
    R.state = 'take'; R.takeT = 0;
    b.eaten = true;
    if (P.model) { b.model.group.visible = false; b.model.group.userData.keepHidden = true; }
    seaSfx.knock(1.4); sfx.thud();
    bus.emit('signal', 'take'); bus.emit('hint', 'liveTake');
    R.flag = { text: zh() ? '吃饵！' : 'TAKE!', d: R.depthM, until: game.time + 2.5, color: '#ff8a6a' };
    R.takeDir = W[9].copy(P.vel).setY(0).normalize().clone();
    if (!Number.isFinite(R.takeDir.x) || R.takeDir.lengthSq() < 0.5) R.takeDir.copy(R.drift);
  }
  function updateBait(dt, S, mode) {
    const b = R.bait;
    if (!b || b.eaten) return;
    const wy = water.heightAt(S.x, S.z, game.time);
    const size = b.c.lengthCm / 100;
    const top = wy - 0.08 - size * 0.12;
    b.vigor = clamp(1 - (game.time - b.born) / 420, 0.15, 1);
    b.nervous = damp(b.nervous, 0, 0.6, dt);
    b.nervous = Math.max(b.nervous, sonarPredatorPanic(b));
    if (!b.placed) {
      b.pos.copy(S).add(W[10].set(SIDE * 0.20, 0.22, -0.14));
      b.pos.y = Math.min(b.pos.y, top - 0.16);
      b.lookDir = b.head.clone();
      b.placed = true;
    }
    if (mode === 'drop') {
      const sinkDepth = top - S.y;
      const latPerp = W[12].set(-R.drift.z, 0, R.drift.x);
      if (latPerp.lengthSq() < 1e-6) latPerp.set(0, 0, 1); else latPerp.normalize();
      // Taut tow direction directly above & slightly up-current of the plummeting sinker S
      const towDir = W[11].set(-R.drift.x * 0.24, 1.0, -R.drift.z * 0.24).normalize();
      if (S.y > top - LEADER) {
        // Phase 1 (Initial Entry 0 .. LEADER depth, S.y > top - LEADER):
        // Dense 120g lead sinker plummets first at VMAX_LIVE while the live baitfish stays swimming
        // naturally just below the surface (top - 0.18m, NEVER jumping above top!) as |b.pos - S| extends smoothly from ~0.25m up to LEADER!
        const uPhase1 = clamp(sinkDepth / LEADER, 0, 1);
        const surfY = top - 0.18 + Math.sin(R.t * 2.5) * 0.022;
        const towY = S.y + towDir.y * (LEADER * 0.97);
        const wantY = Math.min(top - 0.06, lerp(surfY, Math.min(surfY, towY), smooth(0.76, 1.0, uPhase1)));
        const swimR = lerp(0.25, 0.034, smooth(0.12, 0.94, uPhase1));
        const upCur = lerp(0.08, LEADER * 0.97 * 0.233, smooth(0.08, 1.0, uPhase1));
        const want = W[10].set(
          S.x - R.drift.x * upCur + latPerp.x * Math.sin(R.t * 2.4) * swimR,
          wantY,
          S.z - R.drift.z * upCur + latPerp.z * Math.cos(R.t * 1.9) * swimR
        );
        const prevX = b.pos.x, prevY = b.pos.y, prevZ = b.pos.z;
        b.pos.lerp(want, 1 - Math.exp(-12 * dt));
        const r1 = W[14].subVectors(b.pos, S);
        const d1 = r1.length();
        if (d1 > LEADER) b.pos.copy(S).addScaledVector(r1, LEADER / d1);
        if (dt > 1e-4) b.vel.set((b.pos.x - prevX) / dt, (b.pos.y - prevY) / dt, (b.pos.z - prevZ) / dt);
        b.head.set(
          -R.drift.x * 0.65 + latPerp.x * Math.cos(R.t * 2.4) * 0.45,
          0.08 + 0.28 * uPhase1,
          -R.drift.z * 0.65 - latPerp.z * Math.sin(R.t * 1.9) * 0.45
        ).normalize();
      } else {
        // Phase 2 (Deep Towed Descent S.y <= top - LEADER, Sinker Faster Than Fish!):
        // Hydrodynamic drag pulls the 1.4m leader TAUT and the plummeting sinker tows the kicking baitfish
        // downward directly above & slightly up-current of S with subtle tail-kick oscillation!
        const kickOsc = Math.sin(R.t * 7.2) * 0.032;
        const want = W[10].copy(S).addScaledVector(towDir, LEADER * 0.97).addScaledVector(latPerp, kickOsc);
        want.y = Math.min(want.y, top - 0.14);
        const prevX = b.pos.x, prevY = b.pos.y, prevZ = b.pos.z;
        b.pos.lerp(want, 1 - Math.exp(-24 * dt));
        const rTow = W[14].subVectors(b.pos, S);
        const dTow = rTow.length();
        if (dTow > LEADER) {
          b.pos.copy(S).addScaledVector(rTow, LEADER / dTow);
        } else if (dTow < LEADER * 0.92 && sinkDepth > LEADER * 1.12) {
          b.pos.copy(S).addScaledVector(dTow > 1e-4 ? rTow.multiplyScalar(1 / dTow) : towDir, LEADER * 0.96);
        }
        if (dt > 1e-4) b.vel.set((b.pos.x - prevX) / dt, (b.pos.y - prevY) / dt, (b.pos.z - prevZ) / dt);
        b.head.set(
          -R.drift.x * 0.65 + latPerp.x * Math.cos(R.t * 7.2) * 0.22,
          0.48,
          -R.drift.z * 0.65 + latPerp.z * Math.cos(R.t * 7.2) * 0.22
        ).normalize();
      }
    } else {
      // Phase 3 (Target Depth soak / rail ready): sinker stopped -> downward tow vanishes ->
      // baitfish swims freely around S within radius LEADER while leader relaxes into current arc!
      b.turnT -= dt;
      const sp = (0.32 + 0.25 * b.vigor) * (1 + b.nervous * 2.6);
      if (b.turnT <= 0) {
        b.turnT = rand(0.8, 2.2) / (1 + b.nervous * 3);
        const a = Math.atan2(b.head.x, b.head.z) + rand(-1.4, 1.4) * (0.6 + b.nervous);
        b.head.set(Math.sin(a), rand(-0.2, 0.25), Math.cos(a)).normalize();
        if (R.pred && b.nervous > 0.4) {
          // away from the hunter
          const away = W[12].subVectors(b.pos, R.pred.pos).setY(0).normalize();
          b.head.lerp(away, 0.6).normalize();
        }
      }
      b.vel.lerp(W[13].copy(b.head).multiplyScalar(sp), 1 - Math.exp(-3 * dt));
      b.pos.addScaledVector(b.vel, dt);
      b.closeDartT = (b.closeDartT || 0) - dt;
      if (R.pred && R.pred.phase !== 'leave') {
        const pd = b.pos.distanceTo(R.pred.pos);
        if (pd < 5) {
          b.nervous = Math.max(b.nervous, smooth(5, 0.45, pd));
          const shiver = (0.008 + 0.016 * b.nervous) * smooth(5, 0.8, pd);
          b.pos.x += Math.sin(R.t * 31.0) * shiver;
          b.pos.z += Math.cos(R.t * 37.0) * shiver * 0.85;
          if (b.closeDartT <= 0) {
            b.closeDartT = rand(0.16, 0.40);
            b.dartAt = game.time;
            b.dartSide = Math.sign(b.pos.x - R.pred.pos.x) || 1;
            const away = W[12].subVectors(b.pos, R.pred.pos).setY(0);
            if (away.lengthSq() > 1e-6) away.normalize(); else away.set(b.dartSide, 0, 0);
            b.head.lerp(away, 0.72).normalize();
            b.vel.addScaledVector(away, 0.55 + (5 - pd) * 0.14);
          }
        }
      }
      // at the rail, before it is sent down, it swims just under the surface
      if (R.state === 'ready' || R.state === 'throw') b.pos.y = damp(b.pos.y, top - 0.18, 3, dt);
      // the leader holds it: never further than its length from the swivel
      const r = W[14].subVectors(b.pos, S);
      const L = r.length();
      if (L > LEADER) { r.multiplyScalar(LEADER / L); b.pos.copy(S).add(r); const out = r.normalize(); b.vel.addScaledVector(out, -b.vel.dot(out)); b.head.addScaledVector(out, -1.2).normalize(); }
      // a bait does not dive under its own sinker for long, and stays clear of the hull side
      if (b.pos.y < S.y - LEADER * 0.6) b.vel.y += dt * 1.5;
      const hx = hull ? hull.position.x : 0;
      const hz = hull ? hull.position.z : 0;
      const bLz = b.pos.z - hz;
      if (bLz > HULL.Z0 - 0.78 && bLz < HULL.Z0 + HULL.L + 0.25) {
        const clear = HULL_HALF + 0.3 + size * 0.5;
        if ((b.pos.x - hx) * SIDE < clear) { b.pos.x += SIDE * (clear - (b.pos.x - hx) * SIDE) * Math.min(1, dt * 6); if (b.vel.x * SIDE < 0) b.vel.x *= -0.5; }
      }
    }
    const wyNow = water.heightAt(b.pos.x, b.pos.z, game.time);
    const topNow = wyNow - 0.08 - size * 0.12;
    b.pos.y = Math.min(b.pos.y, topNow);
    const g = b.model.group;
    g.position.copy(b.pos);
    const wantFace = mode === 'drop' ? b.head : (b.vel.lengthSq() > 1e-4 ? W[18].copy(b.vel).normalize() : b.head);
    b.lookDir = (b.lookDir || wantFace.clone()).lerp(wantFace, 1 - Math.exp(-9 * dt)).normalize();
    g.lookAt(W[19].copy(b.pos).add(b.lookDir));
    b.model.animate(game.time, {
      speed: 1.2 + b.nervous * 3 + (mode === 'drop' ? 1.65 : 0),
      struggle: 0.12 + b.nervous * 0.7 + (mode === 'drop' ? 0.38 : 0),
      bend: Math.sin(R.t * (mode === 'drop' ? 5.2 : 2.3)) * 0.2 * (1 + b.nervous),
      alarm: b.nervous,
      dart: b.dartAt || undefined,
      dartSide: b.dartSide
    });
    if (R.rig === 'live' && game.state !== 'idle') {
      underwaterFishVisibility(game, spot.id, b.pos, wyNow, { fish: b.model });
      g.userData.keepHidden = !g.visible;
    }
  }
  function updateLive(dt, inp) {
    let pitchT = 0.22;
    const b = R.bait;
    if (!b) { R.reset(); return pitchT; }
    // Stern fighting cockpit ('stern') drifts live bait straight down the chum slick (+40% predator rate!)
    const sternMul = stationNow() === 'stern' ? 1.40 : 1.0;
    if (R.state === 'ready') {
      const gazeYaw = game.camYaw + (game.lookYaw || 0);
      R.yaw = damp(R.yaw, gazeYaw + clamp(inp.nx * 0.3, -0.3, 0.3), 6.5, dt);
      pitchT = clamp(0.22 + (game.lookPitch || 0) * 0.65, -0.45, 0.42);
      // the bait swims at the surface by the boat, the sinker just under it
      R.depthM = 0.45;
      if (inp.pressed) startDrop('live');
    } else {
      R.yaw = damp(R.yaw, OUT_YAW() + clamp(inp.nx * 0.3, -0.3, 0.3), 5, dt);
      if (R.state === 'throw') {
        pitchT = 0.2;
        reel.turn(0, dt);
      } else if (R.state === 'drop') {
        pitchT = 0.14;
        reel.turn(0, dt);
        const hitB = dropStep(dt, VMAX_LIVE, 0.35);
        if (inp.pressed && R.depthM > 3) { engage('soak'); bus.emit('hint', 'liveSoak'); R.nextPred = rand(5, 14) / sternMul; }
        else if (hitB) { touchBottom('live'); }
      } else if (R.state === 'bottom') {
        // a live bait is fished off the bottom: the sinker taps down and the rig comes up a few turns
        reel.turn(0, dt);
        R.bottomT += dt;
        R.slack = damp(R.slack, 0.9, 3, dt);
        if (R.overrun > 0) { const o = Math.min(R.overrun, dt * 1.2); R.overrun -= o; payOut(o); }
        if (inp.pressed || R.bottomT > 1.2) { engage('soak'); R.depthM = R.bottomM - 3; bus.emit('hint', 'liveSoak'); R.nextPred = rand(5, 14) / sternMul; }
      } else if (R.state === 'soak') {
        R.slack = damp(R.slack, 0, 3, dt);
        pitchT = 0.2;
        if (inp.letOut) {
          if (!R.letting) { R.letting = true; handTo('thumb', 0.24, () => leverTo(true)); }
          if (reel.bailOpen) { const before = R.depthM; R.depthM = Math.min(R.bottomM - 0.5, R.depthM + 1.6 * dt); payOut(R.depthM - before); seaSfx.whirr(0.25, 0.5); }
        } else if (R.letting) { R.letting = false; seaSfx.whirr(0); handTo('knob', 0.26, () => leverTo(false)); }
        const canWindLive = inp.down && !R.letting && !reel.bailOpen && R.handAt === 'knob' && !R.handAnim;
        if (canWindLive) R.depthM = Math.max(1.5, R.depthM - 0.9 * (inp.gearMul || 1) * dt);
        reel.turn(canWindLive ? 12 * (inp.gearMul || 1) : 0, dt, { gear: inp.gear || game.reelGear || 3, dragOut: 0 });
        if (!R.letting) setContinuous({ reel: canWindLive ? 0.7 * (inp.gearMul || 1) : 0, gear: game.reelGear });
        if (R.depthM <= 1.5 && inp.down) { R.reset(); return pitchT; }
        // a hunter finds the bait: +40% faster in the stern chum slick!
        if (!R.pred && !game.scared) {
          R.nextPred = (R.nextPred ?? 10) - dt;
          if (R.nextPred <= 0) {
            const rate = biteRate({ spotId: spot.id, mode: 'sea', chumActive: seaChum(R.depthM), time: game.timeName }) * rigFit(spot.id, 'sea') * sternMul * (0.8 + b.vigor) * (1 + (nearLayer(R.depthM) ? nearLayer(R.depthM).big : 0));
            R.nextPred = clamp(-Math.log(1 - Math.random()) * 60 / Math.max(0.2, rate), 5, 60);
            R.nervousShown = false;
            spawnPredator();
          }
        }
        updatePredator(dt);
        // the rod tip: small nods as the bait swims, sharp knocks & quiver when it panics
        if (b.nervous > 0.22) {
          jigRod.tremble = Math.max(jigRod.tremble || 0, 0.48 + b.nervous * 0.48);
          line.vib = Math.max(line.vib || 0, 0.006 + b.nervous * 0.01);
        }
        R.knockT = (R.knockT || 0) - dt;
        if (b.nervous > 0.35 && R.knockT <= 0) {
          R.knockT = rand(0.18, 0.7) / (0.4 + b.nervous);
          R.knock = 0.18 + b.nervous * 0.28;
          if (jigRod.exciteTip) jigRod.exciteTip(0.55 + b.nervous * 0.45, 9.8);
          seaSfx.knock(0.5 + b.nervous * 0.6);
        }
        if (b.vigor <= 0.16 && !R.pred) { bus.emit('result', 'baitDead'); dropBait(); R.reset(); }
      } else if (R.state === 'take') {
        // line going against a light drag, the clicker screaming; count, then set the hook
        R.takeT += dt;
        pitchT = -0.04;
        jigRod.tremble = Math.max(jigRod.tremble || 0, 0.82 + 0.26 * Math.abs(Math.sin(R.takeT * 18)));
        line.vib = Math.max(line.vib || 0, 0.018);
        const run = 2.2 + Math.min(3, (R.pred.c.weightKg || 10) * 0.05);
        const entT = entryPoint(W[2]);
        if (fx.lineSlice) fx.lineSlice(entT.x, entT.z, R.takeDir.x * run * 0.65, R.takeDir.z * run * 0.65, 0.78);
        else if (Math.random() < dt * 6) water.addRipple(entT.x, entT.z, clamp(0.95 + run * 0.25, 0.95, 2.05));
        payOut(run * dt); seaSfx.ratchet(run, dt);
        R.depthM = Math.min(R.bottomM - 0.5, R.depthM + run * 0.35 * dt);
        if (R.pred.model) {
          R.pred.pos.addScaledVector(R.takeDir, run * dt).y -= run * 0.3 * dt;
          R.pred.model.group.position.copy(R.pred.pos);
          R.pred.model.group.lookAt(W[8].copy(R.pred.pos).addScaledVector(R.takeDir, 1).add(W[9].set(0, -0.3, 0)));
          R.pred.model.animate(game.time, { speed: 3, struggle: 0.2 });
          const wyPred = water.heightAt(R.pred.pos.x, R.pred.pos.z, game.time);
          underwaterFishVisibility(game, spot.id, R.pred.pos, wyPred, { fish: R.pred.model });
        }
        const strike = inp.pressed || inp.space || inp.rightPressed;
        if (strike && R.takeT < 0.55) { bus.emit('result', 'early'); clearPredator(false); dropBait(); R.reset(); return pitchT; }
        if (strike || R.takeT > 3.3) {
          // a circle hook sets itself as the fish turns on a tight line — most of the time
          if (!strike && Math.random() < 0.25) { bus.emit('result', 'spit'); clearPredator(false); dropBait(); R.reset(); return pitchT; }
          const c = R.pred.c;
          const model = R.pred.model;
          R.pred = null;
          R.hook(c, { model });
        }
      }
    }
    return pitchT;
  }

  /* ---------- topwater: boils, birds, casting a surface lure ---------- */
  R.boil = null; R.nextBoil = rand(4, 12);
  const gulls = [];
  for (let i = 0; i < 9; i++) {
    const gl = gull();
    gl.group.visible = false;
    scene.add(gl.group);
    gulls.push({ g: gl, phase: Math.random() * 6, a: Math.random() * 6.28, r: rand(4, 11), h: rand(4, 10), dive: -1, sp: rand(0.35, 0.6), pos: new THREE.Vector3() });
  }
  let jumper = null;
  // foam patches: each burst leaves a lacy white patch that spreads and fades in a couple of seconds
  const foams = [];
  for (let i = 0; i < 10; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), foamMaterial());
    m.rotation.x = -Math.PI / 2; m.visible = false; m.renderOrder = 3; m.frustumCulled = false;
    scene.add(m);
    foams.push({ m, t: 9, life: 2, s: 1 });
  }
  let foamI = 0;
  function foamAt(x, z, size) {
    const F = foams[foamI++ % foams.length];
    F.m.position.set(x, 0, z); F.m.rotation.z = Math.random() * 6.28;
    F.t = 0; F.life = rand(1.6, 2.8); F.s = size;
  }
  function updateFoam(dt) {
    for (const F of foams) {
      F.t += dt;
      const on = F.t < F.life && game.state !== 'idle';
      F.m.visible = on;
      if (!on) continue;
      const k = F.t / F.life;
      const sc = F.s * (0.6 + 0.7 * Math.sqrt(k));
      F.m.scale.set(sc, sc, 1);
      F.m.position.y = water.heightAt(F.m.position.x, F.m.position.z, game.time) + 0.04;
      F.m.material.opacity = 1 - smooth(0.35, 1, k);
    }
  }
  function spawnBoil() {
    const onBow = stationNow() === 'bow';
    const yaw = game.camYaw + (onBow ? rand(-0.42, 0.42) : -SIDE * 0.2 + rand(-0.45, 0.45));
    const dist = rand(onBow ? 18 : 20, onBow ? 34 : 36);
    const pos = cam.position.clone().addScaledVector(yawDir(yaw, 0, W[0]), dist); pos.y = 0;
    // Bow windward casting platform boosts Tuna & pelagic boil encounters by +45%!
    const tunaMul = onBow ? 1.45 : 1.0;
    const pickS = weightedPick(seaPool(), ([id, s]) => s.where.harbor * ({
      skipjack: 3 * tunaMul, mackerel: 2.2, yellowtail: 1.5, seabass: 1, bluefin: 0.65 * tunaMul, marlin: 0.25 * tunaMul
    }[id] || 0));
    const id = pickS ? pickS[0] : 'skipjack';
    const qm = qFor(id, onBow ? 0.10 : 0.05);
    const school = [];
    for (let i = 0; i < 6 + ((Math.random() * 8) | 0); i++) school.push(makeCatch(id, SPECIES[id], clamp(Math.round(qm + rand(-10, 10)), 0, 100)));
    R.boil = { pos, vel: new THREE.Vector3(rand(-0.5, 0.5), 0, rand(-0.5, 0.5)), t: 0, life: rand(32, 55), r: rand(3, 5.5), id, school, k: 0, splashT: 0, birdT: 0 };
    gulls.forEach((g, i) => { g.a = (i / gulls.length) * 6.28 + rand(-0.3, 0.3); g.r = rand(3, 10); g.h = rand(3.5, 9); g.dive = -1; g.pos.copy(pos).add(W[1].set(Math.cos(g.a) * 60, 25, Math.sin(g.a) * 60)); });
    if (R.rig === 'topwater' || Math.random() < 0.5) bus.emit('toast', 'boilOn');
    if (R.rig === 'topwater' && R.state === 'ready') bus.emit('signal', 'boil');
  }
  function updateBoil(dt) {
    updateFoam(dt);
    R.nextBoil -= dt;
    if (!R.boil && R.nextBoil <= 0 && game.state === 'play') spawnBoil();
    const B = R.boil;
    for (const g of gulls) g.g.group.visible = !!B && game.state !== 'idle';
    if (!B) return;
    B.t += dt;
    B.k = smooth(0, 4, B.t) * (1 - smooth(B.life - 6, B.life, B.t));
    B.pos.addScaledVector(B.vel, dt);
    if (B.t > B.life || !B.school.length) {
      R.boil = null; R.nextBoil = rand(22, 55);
      if (jumper) { releaseHookedFish(game, jumper.m); jumper = null; }
      if (R.rig === 'topwater') bus.emit('toast', 'boilOff');
      return;
    }
    const dcam = cam.position.distanceTo(B.pos);
    // white water: fish crashing through bait, the bait skittering out of the way
    B.splashT -= dt;
    if (B.splashT <= 0) {
      B.splashT = rand(0.05, 0.22) / Math.max(0.2, B.k);
      const a = Math.random() * 6.28, d = Math.sqrt(Math.random()) * B.r;
      const x = B.pos.x + Math.cos(a) * d, z = B.pos.z + Math.sin(a) * d;
      const big = Math.random() < 0.3;
      // seen from 20-40 m a boil is white water: big, frequent bursts and a ring of ripples
      fx.splash(x, z, big ? rand(1.0, 1.7) : rand(0.4, 0.75));
      foamAt(x, z, big ? rand(1.6, 2.8) : rand(0.7, 1.3));
      // white water that reads from 30 m: soft foam puffs that hang a moment and fall back
      const wyB = water.heightAt(x, z, game.time);
      // and the spray thrown up by a fish crashing through bait, high enough to show over the swell
      if (big) for (let i = 0; i < 16; i++) { const aa = Math.random() * 6.28, sp = rand(0.3, 1.6); fx.normal.spawn(x, wyB + 0.05, z, { life: rand(0.8, 1.3), vx: Math.cos(aa) * sp, vy: rand(3.5, 6.8), vz: Math.sin(aa) * sp, grav: 9.8, drag: 0.45, size: rand(0.16, 0.36), grow: 1.5, alpha: 0.8, color: [0.95, 0.97, 0.98], water: 'above' }); }
      for (let i = 0; i < (big ? 6 : 2); i++) fx.normal.spawn(x + rand(-0.4, 0.4), wyB + 0.05, z + rand(-0.4, 0.4), { life: rand(0.7, 1.3), vx: rand(-0.5, 0.5), vy: rand(0.6, big ? 2.4 : 1.2), vz: rand(-0.5, 0.5), grav: 3, drag: 1.2, size: big ? 0.35 : 0.2, grow: 2.2, alpha: 0.4, color: [0.92, 0.95, 0.97] });
      // the water has 16 ripple slots shared with the lure's wake: only the big bursts get one
      if (big && game.time - (B.lastRipple || 0) > 0.6) { B.lastRipple = game.time; water.addRipple(x, z, 1.2); }
      if (Math.random() < 0.5) {
        // a spray of tiny bait leaping clear
        const wy = water.heightAt(x, z, game.time);
        for (let i = 0; i < 10; i++) { const aa = Math.random() * 6.28, sp = rand(0.6, 2); fx.normal.spawn(x, wy + 0.02, z, { life: rand(0.3, 0.6), vx: Math.cos(aa) * sp, vy: rand(0.8, 1.8), vz: Math.sin(aa) * sp, grav: 9.8, size: 0.02, alpha: 0.9, color: [0.82, 0.86, 0.9], water: 'above' }); }
      }
      if (big || Math.random() < 0.3) seaSfx.boil(dcam);
    }
    // now and then one of the hunters clears the water
    if (!jumper && Math.random() < dt * 0.25 * B.k) {
      const c = B.school[(Math.random() * B.school.length) | 0];
      const m = hookedModel(game, c, { preferPool: true });
      scene.add(m.group);
      const a = Math.random() * 6.28, d = Math.random() * B.r;
      jumper = { m, from: new THREE.Vector3(B.pos.x + Math.cos(a) * d, 0, B.pos.z + Math.sin(a) * d), dir: new THREE.Vector3(Math.cos(a + 1.6), 0, Math.sin(a + 1.6)), t: 0, dur: rand(0.5, 0.8), h: 0.4 + c.lengthCm / 200 };
      fx.splash(jumper.from.x, jumper.from.z, 0.7);
    }
    if (jumper) {
      jumper.t += dt;
      const u = jumper.t / jumper.dur;
      const p = W[2].copy(jumper.from).addScaledVector(jumper.dir, u * 1.4);
      const wy = water.heightAt(p.x, p.z, game.time);
      p.y = wy + Math.sin(Math.PI * Math.min(1, u)) * jumper.h - 0.15;
      jumper.m.group.position.copy(p);
      jumper.m.group.lookAt(W[3].copy(p).add(jumper.dir).add(W[4].set(0, Math.cos(Math.PI * u) * jumper.h * 2.2, 0)));
      jumper.m.animate(game.time, { speed: 2.5, struggle: 0.5 });
      if (u >= 1) { fx.splash(p.x, p.z, 0.9); seaSfx.boil(dcam * 0.7); releaseHookedFish(game, jumper.m); jumper = null; }
    }
    // the birds: circling low over it, dropping in on the bait
    for (const g of gulls) {
      g.phase += dt * (g.dive >= 0 ? 4 : 9);
      let target;
      if (g.dive >= 0) {
        g.dive += dt;
        const u = g.dive / 1.3;
        target = W[5].set(B.pos.x + Math.cos(g.a) * g.r * 0.5, lerp(g.h, -0.1, Math.min(1, u * 1.6)), B.pos.z + Math.sin(g.a) * g.r * 0.5);
        if (u > 0.6 && !g.splashed) { g.splashed = true; fx.splash(target.x, target.z, 0.35); }
        if (u > 1) { g.dive = -1; g.splashed = false; }
      } else {
        g.a += dt * g.sp * (g.r > 6 ? 0.8 : 1.2);
        target = W[5].set(B.pos.x + Math.cos(g.a) * g.r, g.h + Math.sin(g.phase * 0.1) * 0.8, B.pos.z + Math.sin(g.a) * g.r);
        if (Math.random() < dt * 0.12 * B.k) g.dive = 0;
        if (Math.random() < dt * 0.05) seaSfx.gull(dcam);
      }
      const prev = W[6].copy(g.pos);
      g.pos.lerp(target, 1 - Math.exp(-dt * (g.dive >= 0 ? 4 : 1.2)));
      g.g.group.position.copy(g.pos);
      const v = W[7].subVectors(g.pos, prev);
      if (v.lengthSq() > 1e-8) { g.g.group.lookAt(W[8].copy(g.pos).add(v)); g.g.group.rotateZ(-clamp(g.sp * (g.r > 6 ? 0.5 : 0.8), 0, 0.6)); }
      g.g.pose(g.phase, g.dive >= 0 ? 0 : (Math.sin(g.phase * 0.13) > 0.2 ? 1 : 0.2), g.dive >= 0 ? clamp((g.dive / 1.3) * 2 - 0.3, 0, 1) : 0);
    }
  }
  /* 指哪抛哪: shared landing reticle (built once; compiled by warmup via R.parts). Other rigs
     never call show(), so the reticle self-hides the frame after a rig switch. */
  const TOP_AIM = castAim(game);
  R.parts.push(TOP_AIM.group);
  const topAimTo = new THREE.Vector3();
  function updateTop(dt, inp) {
    let pitchT = 0.35;
    if (R.state !== 'ready') TOP_AIM.hide();
    if (R.state === 'ready') {
      const gazeYaw = game.camYaw + (game.lookYaw || 0);
      // zero-GC cursor raycast; the cursor's water point IS the landing spot (clamped to reach)
      const hit = TOP_AIM.waterHit(inp.nx, inp.ny);
      let topMax = false;
      if ((game.lookPitch || 0) > -0.28 || inp.down) {
        let dx = TOP_AIM.rayDirX, dz = TOP_AIM.rayDirZ, rawD = 1e9;
        if (hit) { dx = hit.x - cam.position.x; dz = hit.z - cam.position.z; rawD = Math.hypot(dx, dz); }
        const dist = clamp(rawD, 8, POP_TK.cast);
        topMax = rawD > POP_TK.cast + 0.05;
        let yaw = Math.atan2(-dx, -dz);
        let dy = Math.atan2(Math.sin(yaw - gazeYaw), Math.cos(yaw - gazeYaw));
        yaw = gazeYaw + clamp(dy, -0.85, 0.85);
        R.aimYaw = yaw; R.aimDist = dist;
        R.yaw = damp(R.yaw, yaw, 10, dt);
      } else {
        R.yaw = damp(R.yaw, gazeYaw + clamp(inp.nx * 0.35, -0.35, 0.35), 9, dt);
        R.aimYaw = R.yaw;
      }
      if (inp.down) R.charge = clamp(R.charge + dt / 1.1, 0, 1);
      const idlePitch = clamp(0.28 + (game.lookPitch || 0) * 0.72 + (inp.ny || 0) * 0.12, -0.52, 0.48);
      pitchT = R.charge > 0.01 ? 0.3 + Math.pow(R.charge, 0.45) * 1.05 : idlePitch;
      R.lureVel.set(0, 0, 0);
      // charge tightens the scatter ring around the aimed spot instead of shortening the cast
      const aimD = Math.max(8, R.aimDist || 30);
      const spreadR = aimSpread(aimD, R.charge, 0.9);
      topAimTo.copy(cam.position).addScaledVector(yawDir(R.aimYaw || R.yaw, 0, W[2]), aimD); topAimTo.y = 0;
      if (spot.clampInWater) spot.clampInWater(topAimTo, 0.85);
      topAimTo.y = water.heightAt(topAimTo.x, topAimTo.z, game.time);
      TOP_AIM.show(topAimTo, spreadR, topMax ? 'max' : R.charge > 0.92 ? 'tight' : 'ok', R.charge > 0.02 ? popRod.tipPos : null, 2.5 + aimD * 0.16);
      if (inp.released && R.charge > 0.08) {
        R.state = 'cast'; R.castT = 0;
        TOP_AIM.hide();
        const dist = aimD;
        R.castTo = cam.position.clone().addScaledVector(yawDir(R.aimYaw || R.yaw, 0, W[2]), dist); R.castTo.y = 0;
        scatterInto(R.castTo, spreadR);
        {
          // the scatter never carries a cast past the outfit's reach
          const sx = R.castTo.x - cam.position.x, sz = R.castTo.z - cam.position.z, sd = Math.hypot(sx, sz);
          if (sd > POP_TK.cast) { R.castTo.x = cam.position.x + sx / sd * POP_TK.cast; R.castTo.z = cam.position.z + sz / sd * POP_TK.cast; }
        }
        if (spot.clampInWater) spot.clampInWater(R.castTo, 0.85);
        R.castFrom = R.lurePos.clone();
        R.castDur = 0.6 + dist / 30;
        popReel.setBail(true);
        sfx.whoosh(0.6 + R.charge * 0.5); fightSfx.zip(R.castDur);
        bus.emit('hint', '');
      }
    } else if (R.state === 'cast') {
      R.castT += dt;
      pitchT = R.castT < 0.09 ? 1.42 : R.castT < 0.2 ? -0.14 : R.castT < 0.3 ? 0.24 : 0.15;
      const u = clamp((R.castT - 0.1) / R.castDur);
      if (R.castT < 0.1) {
        // carried round under the tip in the forward stroke; the flight starts from there
        R.lurePos.copy(popRod.tipPos); R.lurePos.y -= 0.3 + (R.lure ? R.lure.length * 0.5 : 0.08);
        R.castFrom.copy(R.lurePos);
      } else {
        const p = W[3].lerpVectors(R.castFrom, R.castTo, u);
        p.y = lerp(R.castFrom.y, water.heightAt(R.castTo.x, R.castTo.z, game.time), u) + Math.sin(Math.PI * u) * (2.5 + R.castFrom.distanceTo(R.castTo) * 0.16);
        const prev = W[4].copy(R.lurePos);
        R.lurePos.copy(p);
        R.lureVel.subVectors(p, prev).multiplyScalar(1 / Math.max(dt, 1e-3));
        payOut(prev.distanceTo(p));
        popReel.turn(0, dt);
        R.lineOut = Math.max(R.lineOut || 0, popRod.tipPos.distanceTo(p) * (1 + 0.04 * Math.sin(Math.PI * u)) + 0.4 * u);
      }
      if (u >= 1) {
        R.state = 'retrieve';
        const castImpactSpd = clamp(Math.hypot(R.lureVel.x, R.lureVel.z, R.lureVel.y), 7.5, 22);
        const topMassG = R.topLure === 'popper' ? 95 : 80;
        R.lurePos.y = water.heightAt(R.lurePos.x, R.lurePos.z, game.time);
        const topEntryScale = fx.baitEntry
          ? fx.baitEntry(R.lurePos.x, R.lurePos.z, { massG: topMassG, speed: castImpactSpd })
          : clamp(1.65 + (castImpactSpd - 8) * 0.05, 1.65, 2.35);
        if (!fx.baitEntry) fx.splash(R.lurePos.x, R.lurePos.z, topEntryScale);
        sfx.plop(clamp(0.88 + topEntryScale * 0.25, 0.9, 1.45));
        sfx.splash(clamp(0.72 + topEntryScale * 0.24, 0.72, 1.32));
        popReel.setBail(false); sfx.click();
        R.lureVel.set(0, 0, 0);
        R.slackL = 0.6;
        R.lastWork = -9; R.follow = null;
        bus.emit('hint', 'topRetrieve');
      }
    } else if (R.state === 'retrieve' || R.state === 'strike') {
      pitchT = 0.12;
      const toTip = W[5].subVectors(popRod.tipPos, R.lurePos); toTip.y = 0;
      const horiz = toTip.length(); toTip.normalize();
      const reeling = inp.down ? 1 : 0;
      const speed = reeling * 1.05 * (inp.gearMul || 1);
      // slack first: the lure only comes once the line is tight
      const slackNow = Math.max(0, (R.lineOut || 0) - popRod.tipPos.distanceTo(R.lurePos));
      const pullK = clamp(1 - (slackNow - 0.03) / 0.3, 0, 1);
      R.lureVel.x = damp(R.lureVel.x, toTip.x * speed * pullK, 3, dt);
      R.lureVel.z = damp(R.lureVel.z, toTip.z * speed * pullK, 3, dt);
      R.lureVel.y = 0;
      const giTop = game.input;
      const canTopRmb = !game.uiBlock && !game.photo;
      if (giTop && giTop.rightPressed && canTopRmb) {
        R._topRmbAt = R.t; R._topRmbMoved = 0; R._topRmbConsumed = false;
      }
      if (giTop && giTop.right) R._topRmbMoved = (R._topRmbMoved || 0) + Math.abs(inp.dx || 0) + Math.abs(inp.dy || 0);
      let topTwitch = false;
      if (R.state === 'retrieve') {
        if ((giTop && giTop.keyRightPressed && canTopRmb) || (giTop && giTop.rightPressed && canTopRmb && inp.down)) {
          topTwitch = true; R._topRmbConsumed = true;
        } else if (!R._topRmbConsumed && (inp.rightPressed || (giTop && giTop.rightReleased && canTopRmb && (R.t - (R._topRmbAt ?? -9)) < 0.45 && (R._topRmbMoved || 0) <= 18))) {
          topTwitch = true; R._topRmbConsumed = true;
        }
      }
      if (giTop && giTop.rightReleased && !inp.rightPressed) R._topRmbConsumed = false;
      if (topTwitch && R.state === 'retrieve') {
        R.lastWork = R.t;
        if (popRod.exciteTip) popRod.exciteTip(0.45, 6.8);
        if (R.topLure === 'popper') {
          // the cup bites the water: energetic speed-scaled chug ring and forward droplets ahead of the nose
          R.popChugK = 1;
          R.lureVel.addScaledVector(toTip, 1.45);
          const chugSpd = Math.hypot(R.lureVel.x, R.lureVel.z);
          const nose = W[6].copy(R.lurePos).addScaledVector(toTip, 0.16);
          const wyN = water.heightAt(nose.x, nose.z, game.time);
          if (water.emitWake) water.emitWake(R.lurePos.x, R.lurePos.z, R.lureVel.x, R.lureVel.z, clamp(0.45 + chugSpd * 0.30, 0.45, 1.28));
          if (water.emitPop) water.emitPop(nose.x, nose.z, clamp(0.16 + chugSpd * 0.05, 0.16, 0.32));
          water.addRipple(nose.x, nose.z, clamp(0.85 + chugSpd * 0.45, 0.85, 1.95));
          const baseA = Math.atan2(toTip.z, toTip.x);
          for (let k = 0; k < 7; k++) {
            const a = baseA + (k - 3) * 0.15 + rand(-0.08, 0.08);
            const sp = 1.15 + Math.random() * 0.75;
            fx.normal.spawn(nose.x, wyN + 0.015, nose.z, {
              life: 0.30 + Math.random() * 0.18,
              vx: Math.cos(a) * sp, vy: 0.75 + Math.random() * 0.55, vz: Math.sin(a) * sp,
              grav: 9.8, drag: 0.85, size: 0.007 + Math.random() * 0.004, alpha: 0.80,
              color: [0.90, 0.95, 0.98], water: 'above'
            });
          }
          seaSfx.chug(1); pitchT = -0.10;
        } else {
          // Walk-the-dog: each twitch snaps the nose to the opposite side and leaves a gliding
          // surface slide that the next twitch picks up on the other shoulder.
          R.walkSide = -(R.walkSide || 1);
          R.walkYaw = R.walkSide * 0.63;
          R.walkHeel = -R.walkSide * 0.18;
          const side = W[6].set(-toTip.z, 0, toTip.x).multiplyScalar(R.walkSide);
          R.lureVel.addScaledVector(toTip, 0.92).addScaledVector(side, 1.10);
          const walkSpd = Math.hypot(R.lureVel.x, R.lureVel.z);
          if (water.emitWake) water.emitWake(R.lurePos.x, R.lurePos.z, R.lureVel.x, R.lureVel.z, clamp(0.26 + walkSpd * 0.24, 0.26, 1.0));
          fx.lineSpray(R.lurePos.x, R.lurePos.z, clamp(0.35 + walkSpd * 0.25, 0.35, 0.95));
          water.addRipple(R.lurePos.x, R.lurePos.z, clamp(0.55 + walkSpd * 0.36, 0.55, 1.45));
          seaSfx.spit(1); pitchT = -0.05;
        }
        sfx.tick();
      }
      R.lurePos.addScaledVector(R.lureVel, dt);
      popReel.turn(reeling * 14 * (inp.gearMul || 1), dt, { gear: inp.gear || game.reelGear || 3, dragOut: 0 });
      const vmag = Math.hypot(R.lureVel.x, R.lureVel.z);
      const topCutLv = vmag < 0.05 ? 0 : vmag < 0.25 ? 0.03 : clamp(0.08 + vmag * 0.28, 0.08, 0.85);
      setContinuous({ reel: reeling * 0.8 * (inp.gearMul || 1), cut: topCutLv, gear: game.reelGear });
      if (vmag > 0.08) {
        if (water.emitWake) water.emitWake(R.lurePos.x, R.lurePos.z, R.lureVel.x, R.lureVel.z, clamp(0.18 + vmag * 0.22, 0.18, 0.96));
        if (fx.lineSlice) fx.lineSlice(R.lurePos.x, R.lurePos.z, R.lureVel.x, R.lureVel.z, clamp(0.28 + pullK * 0.45, 0.2, 0.85));
        else if (Math.random() < dt * 8) water.addRipple(R.lurePos.x, R.lurePos.z, clamp(0.22 + vmag * 0.58, 0.22, 1.65));
      }
      // floating in the film: a popper rides tail down with its face out, a pencil lies with a
      // third of its back above the water
      R.lurePos.y = water.heightAt(R.lurePos.x, R.lurePos.z, game.time) + (R.topLure === 'pencil' ? 0.005 : 0.004);
      // line out moves with the reel only; never shorter than the straight path
      if (reeling) R.lineOut -= speed * dt * 1.15;
      R.lineOut = Math.max(R.lineOut || 0, popRod.tipPos.distanceTo(R.lurePos) * 1.001 + 0.01);
      if (horiz < 2.6 && R.state === 'retrieve') { R.reset(); return pitchT; }
      if (R.state === 'retrieve') topStrikes(dt, vmag);
      if (R.state === 'strike') {
        R.strikeT += dt;
        pitchT = -0.02;
        popRod.tremble = Math.max(popRod.tremble || 0, 0.90 + 0.28 * Math.abs(Math.sin(R.strikeT * 22)));
        line.vib = Math.max(line.vib || 0, 0.016);
        const strike = inp.pressed || inp.space || inp.rightPressed;
        if (strike && R.strikeT < 0.16 && Math.random() < 0.7) { dropStrikeModel(); bus.emit('result', 'early'); R.state = 'retrieve'; R.pendingBite = null; bus.emit('hint', 'topRetrieve'); }
        else if (strike) { const c = R.pendingBite; R.pendingBite = null; R.hook(c, { model: R.strikeModel }); R.strikeModel = null; }
        else if (R.strikeT > 1.25) { dropStrikeModel(); bus.emit('result', 'spit'); R.state = 'retrieve'; R.pendingBite = null; bus.emit('hint', 'topRetrieve'); }
      }
      if (R.strikeModel && R.state === 'strike') {
        // the fish that blew up turns down with the lure
        const m = R.strikeModel, u = clamp(R.strikeT / 0.4);
        const p = W[7].copy(R.lurePos);
        const wyS = water.heightAt(p.x, p.z, game.time);
        p.y = wyS + Math.sin(Math.PI * Math.min(1, u)) * 0.25 - 0.25 * u;
        m.group.position.copy(p);
        m.group.lookAt(W[8].copy(p).add(W[9].copy(R.strikeDir)).add(W[10].set(0, 0.8 - 1.8 * u, 0)));
        m.animate(game.time, { speed: 3, struggle: 0.8 });
        underwaterFishVisibility(game, spot.id, p, wyS, { airborne: p.y >= wyS - 0.04, fish: m });
      }
    }
    return pitchT;
  }
  function topStrikes(dt, vmag) {
    const B = R.boil;
    const working = R.t - (R.lastWork || -9) < 0.9 || vmag > 0.45;
    const d = B ? Math.hypot(R.lurePos.x - B.pos.x, R.lurePos.z - B.pos.z) : 1e9;
    const inBoil = B && d < B.r + 4;
    const fit = rigFit(spot.id, 'sea');
    // Bow casting platform ('bow'): +45% topwater popper/pencil strike probability!
    const bowMul = stationNow() === 'bow' ? 1.45 : 1.0;
    const rate = (inBoil ? (0.12 + (working ? 0.42 : 0.05)) * B.k * (R.topLure === 'pencil' ? 1.1 : 1) : working ? 0.012 : 0.002) * fit * bowMul;
    // a fish comes up behind it first: a bulge and a wake before the strike
    if (!R.follow && Math.random() < rate * dt * 3) R.follow = { t: 0, dur: rand(0.5, 1.4) };
    if (R.follow) {
      R.follow.t += dt;
      popRod.tremble = Math.max(popRod.tremble || 0, 0.46);
      const back = W[11].copy(R.lureVel).setY(0); if (back.lengthSq() < 1e-4) back.subVectors(popRod.tipPos, R.lurePos).setY(0); back.normalize();
      if (water.emitWake) water.emitWake(R.lurePos.x - back.x * 0.52, R.lurePos.z - back.z * 0.52, back.x * 0.55, back.z * 0.55, 0.32);
      if (Math.random() < dt * 14) water.addRipple(R.lurePos.x - back.x * 0.6, R.lurePos.z - back.z * 0.6, 0.3);
      if (R.follow.t > R.follow.dur) { R.follow = null; blowUp(B, inBoil); }
    }
  }
  function blowUp(B, inBoil) {
    // a surface strike: white water where the lure was, the fish half out of it
    const p = R.lurePos;
    fx.splash(p.x, p.z, 1.35); fx.splash(p.x + rand(-0.3, 0.3), p.z + rand(-0.3, 0.3), 0.9);
    foamAt(p.x, p.z, 2.2);
    if (water.emitPop) water.emitPop(p.x, p.z, 0.34);
    water.addRipple(p.x, p.z, 1.6); water.addRipple(p.x, p.z, 1.0, 0.25);
    seaSfx.blowup(1); sfx.splash(1.1);
    game.shake = Math.max(game.shake, 0.5);
    let c = null;
    const f = forced();
    const onBow = stationNow() === 'bow';
    const shared = seaRollBite({ spotId: spot.id, mode: 'sea', lure: 'popper', depth: 0, chum: 0 });
    if (f || shared.kind !== 'fish') c = shared;
    else if (inBoil && B.school.some((x) => hookFit(hookFor('sea'), x.weightKg).take >= 1)) { const ok = B.school.filter((x) => hookFit(hookFor('sea'), x.weightKg).take >= 1); const pickF = ok[(Math.random() * ok.length) | 0]; B.school.splice(B.school.indexOf(pickF), 1); c = { ...pickF, at: Date.now() }; }
    else {
      const poolIds = onBow
        ? ['skipjack', 'bluefin', 'yellowtail', 'skipjack', 'marlin']
        : ['skipjack', 'mackerel', 'seabass', 'yellowtail'];
      const id = poolIds[(Math.random() * poolIds.length) | 0];
      c = makeCatch(id, SPECIES[id], rollQ(onBow ? 0.08 : 0));
    }
    if (Math.random() < 0.28) {
      // it missed: the lure is knocked aside, and the fish may come again
      R.lureVel.add(W[12].set(rand(-1.2, 1.2), 0, rand(-1.2, 1.2)));
      bus.emit('result', 'missBlow');
      if (inBoil && c.kind === 'fish') B.school.push(c);
      return;
    }
    R.state = 'strike'; R.strikeT = 0; R.pendingBite = c;
    if (c.kind === 'fish') {
      const m = hookedModel(game, c, { preferPool: true });
      scene.add(m.group);
      R.strikeModel = m;
      R.strikeDir = W[13].subVectors(R.lurePos, popRod.tipPos).setY(0).normalize().clone();
    }
    bus.emit('signal', 'bite'); bus.emit('hint', 'topStrike');
  }

  /* ---------- the fight (all rigs) ---------- */
  /* The end of a sea fight. A vertical fight's line length says little about how near the fish
     is, so the sea keeps its own 'close' (0..1) from how deep the fish is and how much line is
     left: the eye leans out over the gunwale and looks down the hull, the rod hand sweeps up
     and out of the way, and the beaten fish comes up beside the boat — first a flash of flank
     far down, then it planes up and lies on the surface by the rail where the net can reach it.
     A big fish does not come quietly: short pumps, and once or twice a last dive along the hull
     that has to be steered out with side pressure before the line chafes on the chine. */
  R.camOffset = new THREE.Vector3();
  const flashTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 2, 64, 64, 62);
    gr.addColorStop(0, 'rgba(235,248,255,1)'); gr.addColorStop(0.35, 'rgba(170,215,235,.55)'); gr.addColorStop(1, 'rgba(120,180,210,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const flash = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: flashTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: true }));
  flash.rotation.x = -Math.PI / 2; flash.renderOrder = 4; flash.visible = false;
  scene.add(flash);
  function seaClose(f, depthNow, dt) {
    const near = clamp((8 - depthNow * 1.1 - f.dist * 0.5) / 5.5, 0, 1);
    const spent = clamp((0.55 - f.stamina) / 0.45, 0, 1);
    let t = near * (0.45 + 0.55 * spent);
    // a beaten fish right under the rod is the end of the fight whatever the line says: the
    // angler leans out over the gunwale and the fish comes up where the net can reach it
    t = Math.max(t, clamp((0.42 - f.stamina) / 0.28, 0, 1) * clamp((5 - depthNow) / 3.5, 0, 1) * clamp((7 - f.dist) / 4, 0, 1));
    if (f.canLand) t = Math.max(t, 0.92);
    if (R.dive) t = Math.max(t, f.close || 0);           // the dive keeps the angler leaning out
    if (R.state === 'landing') t = 1;
    f.close = damp(f.close || 0, t, 2.2, dt);
    return f.close;
  }
  function updateFight(dt, inp) {
    const f = R.fight;
    const rod = R.rod, rl = rod === popRod ? popReel : reel;
    const pumpLift = pumpInput(game, inp) || inp.dy < -2.5;
    const usePump = ((profile && profile.settings && profile.settings.fightControl) || 'pump') !== 'classic';
    const size = R.catch && R.catch.lengthCm ? R.catch.lengthCm / 100 : 0.4;
    const kg = R.catch && R.catch.weightKg ? R.catch.weightKg : 1;
    const side = clamp(inp.nx * 1.2, -1, 1);
    const vertical = R.fightGeom !== 'horizontal';
    const topSeaPitch = kg < 1.2 ? 1.14 : kg <= 8 ? 1.11 : 1.08;
    const tauSea = (f && f.tauLift) || pumpTauLiftFor(kg);
    R.seaPumpPitch = damp(R.seaPumpPitch == null ? 0.20 : R.seaPumpPitch, pumpLift ? topSeaPitch : (inp.down ? 0.14 : 0.22), pumpLift ? (1 / tauSea) : 8.6, dt);
    if (R.state === 'fight') {
      f.dragKg = R.drag;
      const isJumping = f.behaviour === 'jump' && f.jumpT >= 0 && f.jumpT < 1.1;
      const curFishDepth = vertical ? R.depthM : (R.fishPos && !isJumping ? Math.max(0, water.heightAt(R.fishPos.x, R.fishPos.z, game.time) - R.fishPos.y) : R.depthM);
      let cov = R.fishPos ? nearestCover(spot, R.fishPos) : null;
      // Deep benthic reef dwellers (grouper, red sea bream, amberjack) bolt for rocky seabed caves when near bottom
      if (!cov && vertical && R.catch && ['grouper', 'seabream', 'yellowtail'].includes(R.catch.id) && R.hard > 0.45) {
        const clearance = R.bottomM - R.depthM;
        if (clearance < 9.0) {
          const px = R.fishPos ? R.fishPos.x : cam.position.x, pz = R.fishPos ? R.fishPos.z : cam.position.z;
          cov = { type: 'reef', x: px, y: -R.bottomM, z: pz, r: 2.6, dist: Math.max(0, clearance), edge: clearance - 1.8, inside: clearance < 1.8, abrasion: 0.90 };
        }
      }
      f.step(dt, {
        reel: inp.down, pumpLift, pitch: R.seaPumpPitch, topPitch: topSeaPitch, rodLen: rod.length * 1.1,
        side, pump: inp.dy < -2.5, gear: inp.gearMul || 1,
        rodAngle: Math.asin(clamp(R.rod.axis.y, -1, 1)),
        fishDepth: curFishDepth, fishPos: R.fishPos, spot, cover: cov, anglerPos: cam.position, rodYaw: R.yaw
      });
      if (f.result) { R.lose(f.result); return 0.25; }
      // Abyssal Trench (130m): hooked pelagic/deep-sea giants (>8 kg) unleash signature vertical sounding power-dives!
      if (seaZoneNow() === 'trench' && vertical && kg >= 8 && f.stamina > 0.28 && (f.behaviour === 'dig' || f.behaviour === 'deep_sink' || f.behaviour === 'run' || f.behaviour === 'steady_drive')) {
        const divePull = Math.min(f.dragKg * 1.04, f.peak * 0.78 * f.stamina);
        f.tension = damp(f.tension, Math.max(f.tension, divePull), 6, dt);
        if (!pumpLift && (f.behaviour === 'dig' || f.behaviour === 'deep_sink')) {
          const abyssDrop = (0.45 + Math.min(0.85, kg * 0.015)) * f.stamina * dt;
          f.dist = Math.min(f.maxDist - 2, f.dist + abyssDrop);
          f.paid += abyssDrop;
          f.depthFrac = damp(f.depthFrac, 0.96, 2.4, dt);
          rod.tremble = Math.max(rod.tremble || 0, 0.78);
          line.vib = Math.max(line.vib || 0, 0.015);
        }
      }
      // a last dive along the hull: the fish takes line and heads for the keel; pushing the rod
      // the other way (side pressure) turns it out, leaving it there chafes the line on the chine
      const closeNow = f.close || 0;
      if (f.canLand) R.beaten = true;
      if (!R.dive && !R.beaten && f.stamina > 0.3 && (R.dives || 0) < 2 && kg > 3 && closeNow > 0.4 && f.stamina > 0.12 && f.stamina < 0.5 && Math.random() < dt * 0.35) {
        R.dive = { t: 0, dur: rand(2.2, 3.6), side: Math.random() < 0.5 ? -1 : 1, k: 0, chafe: 0 };
        R.dives = (R.dives || 0) + 1;
        if (rod.exciteTip) rod.exciteTip(0.95, 9.8);
        fightSfx.run(Math.min(1.4, kg / 8)); sfx.splash(0.5);
        bus.emit('hint', 'seaDive'); bus.emit('signal', 'dive');
      }
      if (R.dive) {
        const D = R.dive;
        D.t += dt;
        const steer = -side * D.side > 0.3 || pumpLift;
        if (steer) D.t += dt * 1.4;
        else if (D.k > 0.5 && inp.down && f.peak > 9) D.chafe += dt * (side * D.side > 0.3 ? 1 : 0.35);
        D.k = smooth(0, 0.5, D.t) * (1 - smooth(D.dur - 0.7, D.dur, D.t));
        f.dist += (1.3 * D.k) * dt; f.paid += 1.3 * D.k * dt;
        f.tension = Math.max(f.tension, Math.min(f.dragKg * 1.01, f.peak * 0.6 * D.k));
        if (steer) f.stamina = Math.max(0, f.stamina - dt * 0.03);
        f.canLand = false;
        if (D.chafe > 2.3) { R.dive = null; bus.emit('toast', 'chafe'); R.lose('snap'); return 0.25; }
        if (D.t >= D.dur) { R.dive = null; bus.emit('hint', 'fight'); }
      }
      if (!R.dive) bus.emit('hint', f.canLand ? 'land' : 'fight');
      if (f.canLand && (inp.space || (game.controlMode && game.controlMode.isMouseScheme && game.controlMode.isMouseScheme() && inp.rightPressed))) R.land();
    }
    // how deep the fish is cannot outrun the line that is out
    R.depthM = vertical ? clamp(f.dist * (0.55 + 0.4 * f.depthFrac), 0.4, R.bottomM) : clamp(0.5 + f.depthFrac * Math.min(20, f.dist * 0.45), 0.4, R.bottomM);
    if (R.state === 'landing') {
      f.tension = damp(f.tension, 0.06, 6, dt);
      rl.turn(0, dt, { gear: inp.gear || game.reelGear || 3, dragOut: 0 });
    } else {
      const seaDragOut = (f.paying || R.dive)
        ? clamp((f.tension - f.dragKg) / Math.max(0.25, f.dragKg * 0.25) + 0.42 + (R.dive ? 0.45 : 0), 0, 1.35)
        : 0;
      rl.turn(!f.paying && inp.down ? 12 * (inp.gearMul || 1) * (f.reelTurnMul || 1) : 0, dt, { gear: inp.gear || game.reelGear || 3, dragOut: seaDragOut });
      const dp = f.paid - (R.paid0 || 0); R.paid0 = f.paid; if (dp > 0) payOut(dp);
    }
    R.tension = f.tension;
    let close = f.close || 0;
    if (R.fish) {
      const out = yawDir(R.yaw + f.lateral * 0.4, 0, W[14]);
      const fp = W[15].copy(cam.position).addScaledVector(out, vertical ? 2 + f.dist * 0.25 : 2 + f.dist);
      let wy = water.heightAt(fp.x, fp.z, game.time);
      R.depthCap = damp(R.depthCap == null ? 4 + f.depthFrac * 10 : R.depthCap, 4 + f.depthFrac * 10, 0.5, dt);
      fp.y = wy - (vertical ? Math.min(R.depthM, R.depthCap) : 0.3 + Math.min(R.depthM, 2 + f.depthFrac * 8));
      close = seaClose(f, Math.max(0, wy - fp.y), dt);
      const hullSafe = HULL_HALF + size * 0.22 + 0.25;
      const rail = W[18].set(SIDE * Math.max(HULL_HALF + 0.95 + size * 0.4, hullSafe + 0.35), 0, cam.position.z + out.z * 0.9 + f.lateral * 0.35);
      const bk = smooth(0.35, 0.9, close);
      fp.x = lerp(fp.x, rail.x, bk); fp.z = lerp(fp.z, rail.z, bk);
      wy = water.heightAt(fp.x, fp.z, game.time);
      const endT = Math.max(f.wallowK || 0, f.canLand ? 1 : 0);
      R.depthCap = Math.min(R.depthCap, lerp(12, 0.9, smooth(0.35, 0.95, close)));
      R.endK = damp(R.endK || 0, R.dive ? 0 : endT, R.dive ? 3 : f.canLand ? 2.6 : 1.5, dt);

      // Signature Pelagic Rising Spiral (`盘旋起色`): respects body-length R_min & maxYawRate so big tuna never spin wildly
      const jumping = f.behaviour === 'jump' && f.jumpT >= 0 && f.jumpT < 1.1;
      const isPelagicSpiral = R.catch && (R.catch.kind === 'shiba' || PELAGIC_SPIRAL_SPECIES.has(R.catch.id));
      if (isPelagicSpiral && R.state === 'fight' && !jumping && !R.dive && f.dist < 7.5 && R.depthM < 5.5) {
        const sDir = R.spiralDir || (R.spiralDir = Math.random() < 0.5 ? 1 : -1);
        const spiralR = Math.max(0.85, size * 1.65) * lerp(0.85, 1.35, clamp(f.stamina, 0.15, 1));
        const spiralMaxRate = clamp(2.6 / Math.max(0.35, size * 1.6), 0.75, 2.2) * 0.68;
        const spiralOmega = Math.min(spiralMaxRate, (0.95 + 0.55 * f.stamina) / Math.max(0.95, spiralR * 0.85));
        R.spiralAngle = (R.spiralAngle || 0) + dt * spiralOmega * sDir;
        const spiralW = smooth(7.5, 5.0, f.dist) * smooth(5.5, 3.5, R.depthM) * (1 - smooth(0.76, 0.98, R.endK || 0));
        const cx = SIDE * Math.max(HULL_HALF + 1.28 + spiralR * 0.58, hullSafe + 0.48);
        const cz = cam.position.z + out.z * 1.05;
        fp.x = lerp(fp.x, cx + Math.cos(R.spiralAngle) * spiralR, spiralW);
        fp.z = lerp(fp.z, cz + Math.sin(R.spiralAngle) * spiralR, spiralW);
        wy = water.heightAt(fp.x, fp.z, game.time);
        const colourDepth = lerp(0.45, 2.55, clamp(R.depthM / 5.5, 0, 1));
        fp.y = lerp(fp.y, wy - colourDepth, spiralW * 0.72);
        (R._pelagicSpiralTangent || (R._pelagicSpiralTangent = new THREE.Vector3())).set(
          -Math.sin(R.spiralAngle) * sDir, 0, Math.cos(R.spiralAngle) * sDir
        );
        R._pelagicSpiralW = spiralW;
        R._pelagicSpiralBank = -sDir * lerp(0.36, 0.54, f.stamina) * spiralW;
      } else {
        R._pelagicSpiralW = damp(R._pelagicSpiralW || 0, 0, 5, dt);
        R._pelagicSpiralBank = damp(R._pelagicSpiralBank || 0, 0, 5, dt);
      }

      if (R.endK > 0.001) fp.y = lerp(fp.y, wy - 0.04 - size * 0.04, R.endK);
      if (jumping) {
        const u = f.jumpT / 1.1;
        const apexH = 0.65 + Math.min(1.5, kg * 0.04);
        fp.y = wy + Math.sin(Math.PI * u) * apexH;
        if (R._seaBreachId !== f.jumpCount) {
          R._seaBreachId = f.jumpCount;
          R._breachId = f.jumpCount;
          fx.splash(fp.x, fp.z, 1.1);
          sfx.splash(0.9);
          const hx = R.headDir ? R.headDir.x : out.x, hz = R.headDir ? R.headDir.z : out.z;
          const jSpd = 2.0 + Math.min(1.8, size * 1.4);
          if (fx.breachArc) fx.breachArc(fp.x, wy, fp.z, hx * jSpd, hz * jSpd, size, apexH);
        }
        if (u > 0.96 && R._seaReentryId !== f.jumpCount) {
          R._seaReentryId = f.jumpCount;
          fx.splash(fp.x, fp.z, 1.3);
          sfx.splash(1.0);
        }
      }
      if (R.dive) {
        const D = R.dive;
        fp.y -= 4.5 * D.k;
        fp.x = lerp(fp.x, SIDE * (hullSafe + 0.12), D.k * 0.8);
        fp.z += D.side * 2.6 * D.k;
      }
      if (R.state !== 'landing') keepFishOffHull(fp, size, R.headDir);
      if (R.endK > 0.55 && !R.surfaced) { R.surfaced = true; fx.splash(fp.x, fp.z, 0.6 + Math.min(1, size)); sfx.splash(0.6 + Math.min(0.6, kg / 15)); water.addRipple(fp.x, fp.z, 0.9); }
      if (R.endK < 0.2) R.surfaced = false;
      if (R.state === 'landing') { fp.copy(game.netPose ? game.netPose.pos : R.landPos); R.depthM = Math.max(0.15, R.depthM - 8 * dt); }
      R.fishPos = (R.fishPos || fp.clone()).lerp(fp, 1 - Math.exp(-(R.state === 'landing' ? 16 : jumping ? 10 : 3.5) * dt));
      if (R.state !== 'landing') keepFishOffHull(R.fishPos, size, R.headDir);
      R.mouthPos = (R.mouthPos || new THREE.Vector3()).copy(hookedPose(R, R.fish, R.fishPos, W[16].subVectors(cam.position, R.fishPos), f, dt, game.time, { jump: jumping }));
      if (R.hookAt) {
        const d = W[16].subVectors(R.hookAt, R.mouthPos);
        R.fishPos.add(d);
        if (R.state !== 'landing') keepFishOffHull(R.fishPos, size, R.headDir);
        R.fish.group.position.copy(R.fishPos);
        R.fish.group.updateMatrixWorld(true);
        R.mouthPos.copy(R.fish.mouthLocal || W[16].set(0, 0, 0.47)).applyMatrix4(R.fish.group.matrixWorld);
        R.hookAt = null;
      }
      const animP = fightAnimParams(f, R, game.time, { jump: jumping });
      if (R.dive) animP.speed = Math.max(animP.speed || 2, 2.85);
      R.fish.animate(game.time, animP);
      const wyNow = water.heightAt(R.fishPos.x, R.fishPos.z, game.time);
      underwaterFishVisibility(game, spot.id, R.fishPos, wyNow, {
        airborne: jumping,
        landing: R.state === 'landing',
        fish: R.fish
      });
      flash.visible = false;
    } else flash.visible = false;
    if (R.state === 'fight') {
      const ent = entryPoint(W[17]);
      fightFeel(R, game, f, inp, dt, ent, !f.paying && inp.down ? 0.7 * (inp.gearMul || 1) : 0, f.paying || R.dive ? clamp((f.tension - f.dragKg) / (f.dragKg * 0.25) + 0.4 + (R.dive ? 0.5 : 0), 0, 1) : 0);
    }
    if (R.fishPos) {
      const d = W[19].subVectors(R.fishPos, cam.position);
      const yawTo = Math.atan2(-d.x, -d.z);
      let dy = Math.atan2(Math.sin(yawTo - R.yaw), Math.cos(yawTo - R.yaw));
      R.yaw += dy * (1 - Math.exp(-(0.6 + close * 2.5) * dt)) * (vertical ? close : 0.6);
    }
    let pitchT;
    const activeSeaPump = !!(R.state === 'fight' && f && f.pumpLift);
    if (R.state === 'landing') {
      pitchT = 0.70 + swingHoistPitchAdd(game);
    } else if (usePump) {
      const hiP = lerp(topSeaPitch, 0.78, smooth(0.45, 0.95, close));
      const loP = lerp(0.10, -0.14, smooth(0.25, 0.92, close));
      pitchT = activeSeaPump ? hiP : (inp.down ? loP : loP + 0.06);
    } else {
      pitchT = lerp(inp.down ? 0.56 : 0.34, 0.24, smooth(0.25, 0.92, close));
    }
    if (R.dive) pitchT = lerp(pitchT, 0.06, R.dive.k);
    return pitchT;
  }

  /* ---------- pose the rod, the rig and the line ---------- */
  const tieW = new THREE.Vector3();
  function finish(dt, inp, pitchT) {
    const rod = R.rod;
    R.jigNod = Math.max(0, (R.jigNod || 0) - dt * 3.8);
    // leaning out over the gunwale to look down the hull at the fish
    const lean = R.fight ? smooth(0.25, 0.95, R.fight.close || 0) : 0;
    const seaPumpActive = !!(R.state === 'fight' && R.fight && R.fight.pumpLift);
    const seaTauNow = (R.fight && R.fight.tauLift) || 0.24;
    R.pumpVisK = damp(R.pumpVisK || 0, seaPumpActive ? 1 : 0, seaPumpActive ? (1 / seaTauNow) : 8.6, dt);
    R.camOffset.x = damp(R.camOffset.x, SIDE * 0.5 * lean, 3, dt);
    R.camOffset.y = damp(R.camOffset.y, -0.16 * lean, 3, dt);
    R.camOffset.z = 0;
    R.camBias = (lean > 0.01 || (R.pumpVisK || 0) > 0.01)
      ? { yaw: -SIDE * 0.3 * lean, pitch: -0.12 * lean - 0.12 * (R.pumpVisK || 0) }
      : null;
    const b = butt();
    if (lean > 0.01) b.x += SIDE * 0.16 * lean;
    if ((R.pumpVisK || 0) > 0.002) b.y += 0.13 * R.pumpVisK;
    const fast = R.rig === 'topwater' && (R.state === 'cast' || (R.state === 'ready' && R.charge > 0));
    const pRate = fast ? (R.state === 'cast' ? 22 : 11) : R.state === 'fight' ? (seaPumpActive ? (1 / seaTauNow) : 8.6) : 9;
    R.pitch = damp(R.pitch, pitchT, pRate, dt);
    // over the rail & clear of center-console windscreen / leaning post / outboards (in roll-decoupled hull frame)
    sampleBend(rod);
    const needBoat = railClearance(b, R.yaw, R.pitch, rod.length);
    const needObs = obstacleRodLift(game, b, R.yaw, R.pitch, rod.length, 0.95);
    const need = Math.max(needBoat, needObs);
    R.railLift = Math.abs(need) > Math.abs(R.railLift) - 1e-4 && need !== 0 ? need : damp(R.railLift, need, 6, dt);
    if (Math.abs(R.railLift) > 1e-4 && rodInBoat(b, yawDir(R.yaw, R.pitch + R.railLift, W[34]), rod.length) > 0) R.railLift = need;
    let pitchEff = R.pitch + R.railLift;
    const camFwd = W[43].set(0, 0, -1).applyQuaternion(cam.quaternion);
    const rollStabilize = -(cam.rotation.z || 0) * 0.88;
    const castingOverhead = R.rig === 'topwater' && (R.state === 'cast' || (R.state === 'ready' && R.charge > 0.06));
    if (!castingOverhead && R.railLift < 0.06) {
      const qInv = Q.copy(cam.quaternion).invert();
      const halfTan = Math.tan(THREE.MathUtils.degToRad(cam.fov || 50) * 0.5);
      const maxNdcY = R.state === 'fight' ? lerp(0.68, 0.93, R.pumpVisK || 0) : R.state === 'landing' ? (game.swingAnim ? 0.94 : 0.80) : 0.64;
      const tipNdcY = (pTest) => {
        const ax = yawDir(R.yaw, pTest, W[44]).applyAxisAngle(camFwd, rollStabilize);
        const tp = W[45].copy(b).addScaledVector(ax, rod.length).sub(cam.position).applyQuaternion(qInv);
        return tp.y / (Math.max(0.18, -tp.z) * halfTan);
      };
      if (tipNdcY(pitchEff) > maxNdcY) {
        let lo = -0.60, hi = pitchEff;
        for (let it = 0; it < 10; it++) {
          const mid = (lo + hi) * 0.5;
          if (tipNdcY(mid) > maxNdcY) hi = mid; else lo = mid;
        }
        pitchEff = lo;
        R.pitch = Math.min(R.pitch, pitchEff - R.railLift);
      }
    }
    const rodAxis = yawDir(R.yaw, pitchEff, W[34]).applyAxisAngle(camFwd, rollStabilize).normalize();
    rod.pose(b, rodAxis);
    if (hullC) hullC.sync();
    const fighting = R.state === 'fight' || R.state === 'landing';
    const hanging = R.state === 'ready' || R.state === 'throw';
    const rl = rod === popRod ? popLine : jigLine;
    (rod === popRod ? jigLine : popLine).mesh.visible = false;
    rl.mesh.visible = true;
    let rodPreStepped = false;
    if (hanging && R.rig !== 'live') {
      const hangF = W[37].set(0, R.rig === 'jig' ? (hookPhysJig.onGround ? -0.35 : -1.5) : -0.4, 0);
      const hangEx = R.rig === 'topwater' && R.state === 'ready' ? R.charge * 0.25 : 0;
      rod.load(hangF, hangEx, R.rig === 'topwater' ? { freeImpulse: true } : null);
      rod.update(dt);
      rl.update();
      rodPreStepped = true;
    }
    const tip = rodPreStepped ? rl.ring : rod.tipPos;
    const entry = entryPoint(W[35]);
    const gazeY = game.camYaw + (game.lookYaw || 0);
    let end = W[36];
    const force = W[37].set(0, -1, 0);
    let extra = 0;
    const thermoDrag = seaZoneNow() === 'trench' && R.depthM > 62 ? 1.38 : seaHydro.dragMul || 1.0;

    // the rig itself
    if (R.rig === 'jig') {
      if (R.state === 'ready' || R.state === 'throw') {
        const hp = hookPhysJig.stepAerial(dt, tip, {
          hangLen: 0.68,
          subLen: 0.10,
          radius: 0.025,
          wind: line.wind,
          deckAt: deckAtBoat,
          colliders: seaColliders
        });
        enforceCameraSafeShell(hp.pos, cam.position, 0.36, gazeY);
        jig.group.quaternion.copy(hp.quat);
        W[0].copy(jig.tieLocal).multiplyScalar(1.6).applyQuaternion(jig.group.quaternion);
        R.jigPos.copy(hp.pos).sub(W[0]);
        const dkY = deckAtBoat(R.jigPos.x, R.jigPos.z);
        if (R.jigPos.y < dkY + 0.024) R.jigPos.y = dkY + 0.024;
        enforceCameraSafeShell(R.jigPos, cam.position, 0.36, gazeY);
        jig.group.position.copy(R.jigPos);
        if (jig.update) jig.update(dt, clamp(hp.vel.length() * 0.35, 0, 0.6));
        const JF = R.jigFall || (R.jigFall = {});
        JF.x0 = R.jigPos.x; JF.y0 = R.jigPos.y; JF.z0 = R.jigPos.z; JF.t = 0; JF.on = true;
      } else {
        // Real lateral ocean current (0.62 m/s Kuroshio) sweeps underwater jig down-current along R.drift!
        R.jigPos.copy(entry).addScaledVector(R.drift, R.curDriftM || 0);
        R.jigPos.y -= R.depthM;
        const JF = R.jigFall;
        if (JF && JF.on) {
          JF.t += dt;
          const y = JF.y0 - 4.9 * JF.t * JF.t, k = smooth(0, 0.5, JF.t);
          if (y > R.jigPos.y) { R.jigPos.set(lerp(JF.x0, R.jigPos.x, k), y, lerp(JF.z0, R.jigPos.z, k)); }
          else JF.on = false;
        }
        const bedWorldY = water.heightAt(R.jigPos.x, R.jigPos.z, game.time) - R.bottomM;
        if (R.state === 'drop') {
          const ph = (R.dropT || 0) * 7.5;
          R.jigPos.addScaledVector(W[0].set(-R.drift.z, 0, R.drift.x), Math.sin(ph) * 0.14);
        }
        const hp = hookPhysJig.stepLureUnderwater(dt, R.jigPos, null, {
          time: R.t,
          lureId: 'jig',
          currentX: seaHydro.currentX,
          currentZ: seaHydro.currentZ,
          falling: R.state === 'drop' || R.falling,
          bedY: bedWorldY,
          clearance: 0.025,
          toTip: W[0].subVectors(entry, R.jigPos),
          fx,
          sfx
        });
        if (hp.bottomTap > 0.04) {
          R.jigNod = Math.max(R.jigNod || 0, hp.bottomTap * 0.14);
          jigRod.tremble = Math.max(jigRod.tremble || 0, 0.45 + hp.bottomTap * 0.35);
        }
        jig.group.position.copy(R.jigPos);
        jig.group.quaternion.copy(hp.quat);
        if (jig.update) jig.update(dt, R.state === 'drop' || R.jerkT < 0.35 ? 1.0 : 0.35);
      }
      jig.group.updateMatrixWorld(true);
      tieW.copy(jig.tieLocal).applyMatrix4(jig.group.matrixWorld);
      jig.group.visible = !fighting && R.state !== 'reveal' && game.state !== 'idle';
      end.copy(R.state === 'ready' || R.state === 'throw' ? tieW : entry);
      if (R.state === 'ready' || R.state === 'throw' || R.state === 'bottom') {
        force.set(0, R.state === 'bottom' ? (R.reefHung ? -18 : -0.25) : (hookPhysJig.onGround ? -0.35 : -1.5), 0);
      } else {
        const jMag = (R.state === 'drop' ? 2.2 : R.state === 'bite' ? 48 : 6.2) * thermoDrag;
        force.subVectors(tieW, tip);
        if (force.lengthSq() > 1e-6) force.normalize().multiplyScalar(jMag); else force.set(0, -jMag, 0);
      }
      extra = (R.jerkT < 0.2 ? 0.25 * thermoDrag : 0) + (R.jigNod || 0);
      if (R.depthM > 0.5 && !fighting) subLine.set(tieW, W[38].copy(tieW).addScaledVector(W[39].subVectors(entry, tieW).normalize(), Math.min(8, R.depthM)));
      subLine.mesh.visible = R.depthM > 0.5 && !fighting && game.state !== 'idle';
    } else if (R.rig === 'live') {
      const bt = R.bait;
      if (R.state === 'ready' || R.state === 'throw') { R.sinkerPos.copy(entry); R.sinkerPos.y -= 0.45; }
      else {
        R.sinkerPos.copy(entry).addScaledVector(R.drift, (R.curDriftM || 0) * 0.82);
        R.sinkerPos.y -= R.depthM;
      }
      // Align the through-bored 120g olive sinker, cushion bead, and barrel swivel coaxially along the taut main line!
      const rigUp = W[43].subVectors(tip, R.sinkerPos);
      if (rigUp.lengthSq() > 1e-5) rigUp.normalize(); else rigUp.set(0, 1, 0);
      if (R.state === 'bottom') rigUp.lerp(UP, 0.55).normalize();
      Q.setFromUnitVectors(UP, rigUp);
      rig.sinker.position.copy(R.sinkerPos).addScaledVector(rigUp, 0.030);
      rig.sinker.quaternion.copy(Q);
      rig.bead.position.copy(R.sinkerPos).addScaledVector(rigUp, -0.003);
      rig.bead.quaternion.copy(Q);
      R.swivelTop.copy(R.sinkerPos).addScaledVector(rigUp, -0.014);
      rig.swivel.position.copy(R.swivelTop);
      rig.swivel.quaternion.copy(Q);
      const S = W[41].copy(R.sinkerPos).addScaledVector(rigUp, -0.022);
      if (!fighting && R.state !== 'reveal') updateBait(dt, S, R.state === 'drop' ? 'drop' : 'swim');
      if (bt && !bt.eaten && !fighting) {
        bt.model.group.updateMatrixWorld(true);
        rig.hook.updateMatrixWorld(true);
        const eye = rig.hook.localToWorld(W[42].set(0, 0.0242 * 1.3, 0));
        leaderLine.step(S, eye, dt, {
          time: game.time,
          drift: R.drift,
          nervous: bt.nervous || 0,
          vigor: bt.vigor != null ? bt.vigor : 0.7,
          dropping: R.state === 'drop',
          taking: false
        });
        leaderLine.mesh.visible = game.state !== 'idle';
      } else if (R.state === 'take' && R.pred && R.pred.model) {
        R.pred.model.group.updateMatrixWorld(true);
        const mouth = W[42].copy(R.pred.model.mouthLocal || W[42].set(0, 0, 0.47)).applyMatrix4(R.pred.model.group.matrixWorld);
        leaderLine.step(S, mouth, dt, {
          time: game.time,
          drift: R.drift,
          nervous: 1,
          taking: true
        });
        leaderLine.mesh.visible = game.state !== 'idle';
      } else leaderLine.mesh.visible = false;
      for (const o of [rig.sinker, rig.bead, rig.swivel]) o.visible = !fighting && R.state !== 'reveal' && game.state !== 'idle';
      end.copy(R.swivelTop);
      if (R.state === 'bottom') force.set(0, -0.4, 0);
      else if (R.state === 'take') force.copy(R.takeDir).multiplyScalar(60).add(W[0].set(0, -90, 0));
      else {
        force.subVectors(R.sinkerPos, tip);
        if (force.lengthSq() > 1e-6) force.normalize().multiplyScalar(4.2); else force.set(0, -4.2, 0);
      }
      if (R.state === 'take') extra = 0.22 + 0.11 * Math.abs(Math.sin((R.takeT || 0) * 16));
      else if (R.knock > 0) { extra = R.knock; R.knock = Math.max(0, R.knock - dt * 2.2); jigRod.tremble = Math.max(jigRod.tremble || 0, 0.65); }
      else if (bt && R.state === 'soak') extra = Math.max(0, Math.sin(R.t * 3.1) * Math.sin(R.t * 1.7)) * 0.04 * (1 + bt.nervous * 2.2);
      if (R.depthM > 0.5 && !fighting) subLine.set(S, W[38].copy(S).addScaledVector(W[39].subVectors(entry, S).normalize(), Math.min(8, R.depthM)));
      subLine.mesh.visible = R.depthM > 0.5 && !fighting && R.state !== 'ready' && game.state !== 'idle';
    } else {
      subLine.mesh.visible = false;
      const L = R.lure;
      let hs = 0;
      if (L) {
        L.group.visible = !fighting && R.state !== 'reveal' && game.state !== 'idle';
        const head = W[0].copy(R.lureVel); head.y = 0;
        hs = head.length();
        if (hs > 0.05) R.lureHead = (R.lureHead || head.clone().normalize()).lerp(head.multiplyScalar(1 / hs), 1 - Math.exp(-(R.topLure === 'pencil' ? 10 : 6) * dt)).normalize();
        else if (!R.lureHead) R.lureHead = new THREE.Vector3().subVectors(tip, R.lurePos).setY(0).normalize();
        if (R.state === 'ready') {
          // 3D Spherical Pendulum from popping-rod tip + fiberglass diamond non-skid deck rest!
          const hp = hookPhysTop.stepAerial(dt, tip, {
            hangLen: 0.66,
            subLen: 0.10,
            radius: 0.025,
            wind: line.wind,
            deckAt: deckAtBoat,
            colliders: seaColliders,
            floatOnWater: true,
            waterAt: (x, z) => water.heightAt(x, z, game.time)
          });
          enforceCameraSafeShell(hp.pos, cam.position, 0.36, gazeY);
          L.group.quaternion.copy(hp.quat);
          W[1].copy(L.tieLocal).applyQuaternion(L.group.quaternion);
          R.lurePos.copy(hp.pos).sub(W[1]);
          const dkY = deckAtBoat(R.lurePos.x, R.lurePos.z);
          if (R.lurePos.y < dkY + 0.024) R.lurePos.y = dkY + 0.024;
          enforceCameraSafeShell(R.lurePos, cam.position, 0.36, gazeY);
          L.group.position.copy(R.lurePos);
          R.hangK = damp(R.hangK || 0, 1 - hp.groundLie, 6, dt);
        } else if (R.state === 'cast') {
          enforceCameraSafeShell(R.lurePos, cam.position, 0.36, gazeY);
          L.group.position.copy(R.lurePos);
          L.group.lookAt(W[2].copy(R.lurePos).add(R.lureVel));
          R.hangK = damp(R.hangK || 0, 0, 6, dt);
        } else {
          // on the water: a popper sits tail down, a pencil lies nearly flat; the swell & current tip it
          R.lurePos.x += seaHydro.currentX * dt * 0.35;
          R.lurePos.z += seaHydro.currentZ * dt * 0.35;
          enforceCameraSafeShell(R.lurePos, cam.position, 0.36, gazeY);
          L.group.position.copy(R.lurePos);
          const workAge = R.t - (R.lastWork || -9);
          const workK = workAge >= 0 && workAge < 0.34 ? Math.pow(1 - workAge / 0.34, 1.15) : 0;
          R.walkYaw = damp(R.walkYaw || 0, 0, 7.5, dt);
          R.walkHeel = damp(R.walkHeel || 0, 0, 8.5, dt);
          R.popChugK = damp(R.popChugK || 0, 0, 10.5, dt);
          const pitchL = R.topLure === 'popper'
            ? 0.42 + (R.popChugK || 0) * 0.10 - clamp(hs, 0, 1) * 0.04
            : 0.08;
          L.group.lookAt(R.lurePos.x + R.lureHead.x, R.lurePos.y + Math.tan(pitchL), R.lurePos.z + R.lureHead.z);
          if (R.topLure === 'pencil') {
            const glideYaw = inp.down ? Math.sin(R.t * (3.5 + hs * 1.8)) * clamp(hs, 0, 1) * 0.18 : 0;
            L.group.rotateY((R.walkYaw || 0) * workK + glideYaw);
            L.group.rotateZ((R.walkHeel || 0) * workK + Math.sin(R.t * 5) * 0.05 + glideYaw * -0.28);
          } else {
            L.group.rotateY(Math.sin(R.t * 4.2) * 0.03 * clamp(hs, 0, 1));
            L.group.rotateZ(-0.04 - Math.min(0.10, hs * 0.06));
          }
          R.hangK = damp(R.hangK || 0, 0, 6, dt);
        }
        L.group.updateMatrixWorld(true);
        tieW.copy(L.tieLocal).applyMatrix4(L.group.matrixWorld);
        if (L.update) L.update(dt, clamp(hs, 0, 1), R.hangK);
      }
      end.copy(tieW);
      if (R.state === 'retrieve') {
        const spanTop = tip.distanceTo(R.lurePos);
        const pullKTop = clamp(1 - Math.max(0, (R.lineOut || spanTop) - spanTop - 0.01) / 0.22, 0, 1);
        const dtWork = R.t - (R.lastWork || -9);
        const workPull = dtWork >= 0 && dtWork < 0.32 ? (1 - dtWork / 0.32) * 0.35 : 0;
        const moveKTop = Math.max(inp.down ? 0.85 : 0, clamp((hs - 0.06) / 0.8, 0, 1));
        const topPullKg = pullKTop * ((R.topLure === 'popper' ? 0.28 : 0.20) * moveKTop + workPull);
        R.topPullKg = damp(R.topPullKg || 0, topPullKg, topPullKg > (R.topPullKg || 0) ? 18 : 10, dt);
        if (pullKTop < 0.02 || (topPullKg < 0.01 && R.topPullKg < 0.055)) R.topPullKg = 0;
        if (R.topPullKg > 0.06) force.subVectors(R.lurePos, tip).normalize().multiplyScalar(R.topPullKg * 9.8);
        else force.set(0, -0.35, 0);
      } else if (R.state === 'strike') {
        R.topPullKg = 1.25;
        force.subVectors(R.lurePos, tip).normalize().multiplyScalar(R.topPullKg * 9.8);
      } else {
        R.topPullKg = 0;
        force.set(0, -0.4, 0);
      }
      extra = R.state === 'ready' ? R.charge * 0.25 : R.state === 'cast' && R.castT < 0.2 ? 0.5 : R.state === 'strike' ? (0.26 * Math.exp(-(R.strikeT || 0) * 3) + 0.1 * Math.abs(Math.sin((R.strikeT || 0) * 20))) : 0;
    }
    if (fighting && R.fishPos) end.copy(R.mouthPos || R.fishPos);
    if (fighting) {
      const dTip = W[0].subVectors(end, tip);
      const sp = dTip.length();
      if (sp > 1e-4) dTip.multiplyScalar(1 / sp); else dTip.set(0, -1, 0);
      const anch = W[1].copy(rod.base).addScaledVector(rod.axis, rod.length * 0.55);
      const dCh = W[2].subVectors(end, anch);
      const cl = dCh.length();
      const cw = cl > 1e-4 ? clamp((sp - rod.length * 0.35) / (rod.length * 0.65), 0, 0.55) : 0;
      if (cw > 0) {
        dCh.multiplyScalar(1 / cl);
        force.copy(dTip).lerp(dCh, cw);
        if (force.lengthSq() < 1e-6) force.copy(dTip); else force.normalize();
      } else force.copy(dTip);
      force.multiplyScalar((R.tension || 0) * 9.8);
    }
    // under the water the line runs on to the rig itself: the jig's tie, the live rig's swivel
    // after the landing the tackle comes back up to the tip (the fish is in the net or on deck)
    if (R.state === 'reveal') end.copy(tip).y -= R.rig === 'topwater' ? 0.3 : 0.36;
    const lineEnd = R.lineEnd.copy(end);
    if (!fighting && R.state !== 'reveal') {
      if (R.rig === 'jig' && !hanging) lineEnd.copy(tieW);
      else if (R.rig === 'live') lineEnd.copy(R.swivelTop);
    }
    subLine.mesh.visible = false; subLine.mesh.userData.keepHidden = true;   // the line itself goes down now
    updateSchool(dt);
    if (!rodPreStepped) {
      const seaFree = R.rig === 'topwater' && (R.state === 'ready' || R.state === 'cast');
      rod.load(force, extra, seaFree ? { freeImpulse: true } : null);
      rod.update(dt);
      rl.update();
    }
    const a = rl.ring, span = a.distanceTo(lineEnd);
    if (hullC) hullC.sync();
    const scopeRatio = (R.curDriftM || 0) / Math.max(4, R.depthM || 1);
    line.current = W[1].copy(R.drift).multiplyScalar(0.22 + 0.18 * clamp(scopeRatio + (R.depthShear || 0) * 0.25, 0, 1));
    const seaLandingSoft = R.state === 'landing' && (R.tension || 0) <= 0.16;
    if (fighting) {
      if (seaLandingSoft) {
        line.loadKg = null;
        line.length = span + smooth(0.16, 0.06, R.tension || 0.06) * 0.04;
      } else {
        line.loadKg = Math.max(0.02, R.tension);
      }
    } else if (R.rig === 'topwater' && (R.topPullKg || 0) > 0.06 && (R.state === 'retrieve' || R.state === 'strike')) {
      line.loadKg = R.topPullKg;
    } else if (R.rig === 'jig' && R.state === 'bite') {
      line.loadKg = 2.8;
    } else if (R.rig === 'live' && R.state === 'take') {
      line.loadKg = 3.2;
    } else if (R.rig === 'live' && R.state !== 'reveal') {
      if (R.state === 'bottom') {
        line.loadKg = null;
        line.length = span * 1.004 + Math.min(0.22, R.slack * 0.25);
      } else {
        line.loadKg = R.state === 'drop' ? 1.85 : 1.35;
      }
    } else if (R.rig === 'jig' && !hanging && R.state !== 'reveal') {
      if (R.state === 'bottom' && !R.reefHung) {
        line.loadKg = null;
        line.length = span * 1.004 + Math.min(0.22, R.slack * 0.25);
      } else {
        line.loadKg = R.state === 'drop' ? 1.85 : 1.35;
      }
    } else {
      line.loadKg = null;
      if (R.rig === 'topwater') line.length = hanging ? Math.max(span, hookPhysTop.hangLen) : Math.max(span, R.lineOut || span);
      else if (hanging) line.length = R.rig === 'jig' ? Math.max(span, hookPhysJig.hangLen) : span * 1.002;
      else line.length = span * 1.004 + Math.min(0.22, R.slack * 0.25);
    }
    const deckHanging = hanging && R.rig !== 'live';
    line.groundAt = deckHanging ? deckAtBoat : null;
    line.sink = !deckHanging && !(R.rig === 'topwater' && R.state === 'cast');
    // (a fresh rig: its first frames snap, until the new rod's tip is where it is drawn)
    if (R.snapHang) { R.snapHang--; line.snap(); }
    const changed = R.state !== R.prevLineState; R.prevLineState = R.state;
    line.step(dt, a, endEase.step(lineEnd, dt, changed), { time: game.time });
    R.lineOut = line.length;
    // the spool shows what is left on it: one source of truth, the line that is out
    const rl2 = rod === popRod ? popReel : reel;
    if (rl2.setLineOut) rl2.setLineOut(R.lineOut);
    // the idle rod is never seen, but keep it posed with the active one so nothing is stale
  }

  /* ---------- hook, land, lose ---------- */
  R.hook = (c, { model = null } = {}) => {
    R.state = 'fight'; R.catch = c;
    seaSfx.whirr(0);
    if (R.handAt !== 'knob' || R.handAnim) { R.handAnim = null; R.handAt = 'knob'; leverTo(false); }
    const lk = lineFor('sea').breakKg;
    R.fightGeom = R.rig === 'topwater' ? 'horizontal' : 'vertical';
    R.dive = null; R.dives = 0; R.endK = 0; R.surfaced = false; R.pumpPh = 0; R.beaten = false; R.seaPumpPitch = 0.2;
    R.spiralAngle = Math.random() * Math.PI * 2; R.spiralDir = Math.random() < 0.5 ? 1 : -1;
    R._pelagicSpiralW = 0; R._pelagicSpiralBank = 0; R._seaBreachId = 0; R._seaReentryId = 0;
    const initD = R.rig === 'topwater' ? 0.45 : Math.max(1.2, R.depthM);
    game.modeLineKg = lk; game.modeRodK = rodPowerFor('sea'); R.paid0 = 0; R.fight = createFight(c, { mode: 'sea', gearMode: 'sea', lineKg: lk, dragKg: R.drag, maxDist: R.rig === 'topwater' ? POP_TK.spool : 220, landDist: 2.5, rodLen: R.rod.length * 1.1, initialDepth: initD });
    R.fight.dist = R.fightGeom === 'horizontal' ? Math.max(3, Math.hypot(R.lurePos.x - cam.position.x, R.lurePos.z - cam.position.z) - 2) : R.depthM / 1.6 + 2;
    // a fish is never hooked with more line out than the reel holds: a long cast used to put the
    // fight at (or past) the spool limit and it reported 'spooled' in the first seconds
    R.fight.dist = Math.min(R.fight.dist, R.fight.maxDist - 4);
    R.tension = R.fight.tension || 0;
    if (R.pendingModel && R.pendingModel !== model) dropPendingModel();
    else R.pendingModel = null;
    if (R.strikeModel && R.strikeModel !== model) dropStrikeModel();
    else R.strikeModel = null;
    if (R.pred) {
      if (R.pred.model && R.pred.model !== model) clearPredator(false);
      else R.pred = null;
    }
    if (R.rig === 'live' && R.bait && (!R.bait.model || R.bait.model !== model)) dropBait();
    if (jumper && jumper.m && jumper.m !== model) { releaseHookedFish(game, jumper.m); jumper = null; }
    if (R.fish && R.fish !== model) { releaseHookedFish(game, R.fish); R.fish = null; }
    R.fish = model || hookedModel(game, c, { preferPool: true });
    if (!R.fish.group.parent) scene.add(R.fish.group);
    // the fish starts where the hook was taken (not where the last one was netted), and only
    // rises to the depth the fight is played at over the next seconds
    const at = R.rig === 'jig' ? tieW : R.rig === 'live' ? R.sinkerPos : R.lurePos;
    R.fishPos = at.clone(); R.hookAt = at.clone();
    R.fish.group.position.copy(R.fishPos);
    underwaterFishVisibility(game, spot.id, R.fishPos, water.heightAt(R.fishPos.x, R.fishPos.z, game.time), { fish: R.fish });
    R.depthCap = Math.max(1, water.heightAt(at.x, at.z, game.time) - at.y);
    if (R.rig === 'live' && R.bait) dropBait();
    sfx.whoosh(0.8);
    R.flag = { text: zh() ? '中鱼' : 'FISH ON', d: R.depthM, until: game.time + 2, color: '#ff8a6a' };
    bus.emit('hooked', { c, quality: 1 });
  };
  R.land = () => {
    R.state = 'landing';
    setContinuous({});
    R.landPos = R.fishPos.clone();
    R.landPos.y = water.heightAt(R.landPos.x, R.landPos.z, game.time) - 0.1;
    bus.emit('landing', { pos: R.landPos.clone(), c: R.catch });
    // a fish the tackle easily out-holds is swung out whole; anything near its limit needs the net
    if (game.canSwing(R.catch)) game.swingLand(R.landPos, R.catch, () => R.finishLanding());
    else game.netScoop(R.landPos, () => R.finishLanding());
  };
  R.finishLanding = () => {
    flash.visible = false;
    if (R.fish) { releaseHookedFish(game, R.fish); R.fish = null; }
    R.fight = null; setContinuous({});
    R.state = 'reveal';
    R.lastLanded = R.catch;
    bus.emit('landed', R.catch);
  };
  R.lose = (why) => {
    R.dive = null; flash.visible = false;
    if (why === 'snap' || why === 'abrasion') sfx.snap();
    if (R.fish) { releaseHookedFish(game, R.fish); R.fish = null; }
    R.fight = null; R.catch = null; setContinuous({});
    bus.emit('result', why);
    R.reset();
  };
  R.afterReveal = () => {
    // a small fish off the deck goes in the live well unless the slip already did that
    const c = R.lastLanded; R.lastLanded = null;
    // (when the slip has its own 活舱 button, game.liveWellButton is set and the choice is the player's)
    if (c && !game.liveWellButton && R.canLiveBait(c) && !c.liveWell) R.addLiveBait(c);
    R.reset();
  };
  R.forceHook = () => {
    if (R.state === 'fight' || R.state === 'landing' || R.state === 'reveal') return;
    if (R.rig === 'topwater') { if (!['retrieve', 'strike'].includes(R.state)) { R.lurePos.copy(cam.position).addScaledVector(yawDir(game.camYaw, 0, W[0]), 20); } R.hook(seaRollBite({ spotId: spot.id, mode: 'sea', lure: 'popper', depth: 0 })); return; }
    if (R.depthM < 5) R.depthM = 30;
    const l = nearLayer(R.depthM) || R.layers.find((x) => x.fish.length);
    R.hook(biteFor('jig', R.depthM, l));
  };

  /* ---------- what the sounder and the HUD read ---------- */
  R.sonarFeed = () => {
    const targets = [];
    let lure = null, alert = null;
    const fighting = R.state === 'fight' || R.state === 'landing';
    if (fighting && R.catch) { targets.push({ kind: 'fish', d: R.depthM, L: R.catch.lengthCm || 80, kg: R.catch.weightKg, s: 1 }); lure = { kind: 'fish', d: R.depthM }; }
    else if (R.rig === 'jig') {
      const fl = R.state === 'drop' ? Math.sin((R.dropT || 0) * 7.5) * 0.8 : 0;
      lure = R.state === 'ready' || R.state === 'throw' ? null : { kind: 'jig', d: R.depthM + fl, v: R.state === 'drop' ? R.dropV : 0 };
    } else if (R.rig === 'live') {
      if (R.state !== 'ready' && R.state !== 'throw') lure = { kind: 'sinker', d: R.depthM };
      const bt = R.bait;
      const wy = water.heightAt(R.sinkerPos.x, R.sinkerPos.z, game.time);
      if (bt && !bt.eaten && R.state !== 'ready') targets.push({ kind: 'bait', d: wy - bt.pos.y, L: bt.c.lengthCm, kg: bt.c.weightKg });
      const P = R.pred;
      if (P) {
        const d = wy - P.pos.y;
        // only what is inside the cone shows: about 10° either side, so ~0.18 × depth across
        const h = Math.hypot(P.pos.x - R.sinkerPos.x, P.pos.z - R.sinkerPos.z);
        const s = clamp(1.25 - h / Math.max(2.5, d * 0.18));
        if (s > 0.05) targets.push({ kind: 'fish', d, L: P.L, kg: P.c.weightKg, s: 0.6 + s * 0.4 });
        if (P.phase !== 'leave' && h < 10) alert = { d: wy - (bt ? bt.pos.y : R.sinkerPos.y) };
      }
    } else lure = { kind: 'pop', d: 0 };
    const zhs = zh();
    const scopeTxt = (R.scopeDeg && R.scopeDeg >= 6 && R.depthM > 3) ? ` · ${zhs ? '流斜' : 'Scope'} ${R.scopeDeg}°` : '';
    let rigLabel;
    if (R.rig === 'jig') rigLabel = (zhs ? '铁板 200 g' : 'Jig 200 g') + scopeTxt;
    else if (R.rig === 'live') {
      const bt = R.bait;
      const dots = bt ? '●'.repeat(Math.max(1, Math.round(bt.vigor * 4))) + '○'.repeat(4 - Math.max(1, Math.round(bt.vigor * 4))) : '';
      rigLabel = (bt ? `${zhs ? '活饵' : 'Live'} ${zhs ? SPECIES[bt.c.id].zh : SPECIES[bt.c.id].en} ${Math.round(bt.c.lengthCm)}cm ${dots}` : (zhs ? '活饵 —' : 'Live —')) + scopeTxt;
    } else rigLabel = zhs ? (R.topLure === 'pencil' ? '水面 铅笔' : '水面 波爬') : (R.topLure === 'pencil' ? 'Top · pencil' : 'Top · popper');
    return {
      bottom: R.bottomM, groundId: R.groundId, hard: R.hard, thermo: R.thermo, layers: R.layers, lure, targets, alert,
      modeState: R.state, rigKind: R.rig,
      takeProg: R.state === 'take' ? clamp((R.takeT || 0) / 0.85, 0, 1) : null,
      flag: R.flag ? { ...R.flag, k: clamp((R.flag.until - game.time) / 0.6) } : null,
      rigLabel
    };
  };

  /* ---------- the underwater inset ---------- */
  const pipCam = new THREE.PerspectiveCamera(55, 1, 0.02, 80);
  const seaPipCtrl = makeUnderwaterPipController();
  const seaPipHide = seaPipCtrl.bind((visit) => {
    if (R.bait && !R.bait.eaten && R.bait.model && R.bait.pos) {
      visit(R.bait.model, pipCam.position.distanceTo(R.bait.pos), 6.5);
    }
    if (R.pred && R.pred.model && R.pred.pos) {
      visit(R.pred.model, pipCam.position.distanceTo(R.pred.pos), 14.0);
    }
    if (R.strikeModel && R.strikeModel.group) {
      visit(R.strikeModel, pipCam.position.distanceTo(R.strikeModel.group.position), 3.2);
    }
  });
  // the sounder sits where the inset usually goes; at sea the inset sits just left of it
  R.pipCenter = () => {
    const E = game.engine, aspect = E.width / E.height, r = (aspect > 1 ? 0.15 : 0.12) * E.height;
    const sonarW = E.width <= 860 ? 150 : 210, sonarR = E.width <= 860 ? 86 : 152;
    // on a narrow screen the sounder takes that whole side: keep the inset's own radius clear
    // of the left edge rather than letting it slide off (it was centred at -51 px on a 390 px
    // phone), and sit it a little higher
    return [Math.max((r + 12) / E.width, 1 - (sonarR + sonarW + 18 + r) / E.width), aspect > 1 ? 0.5 : 0.42];
  };
  /* open water has nothing behind it: without a backdrop the inset would show the sky dome's
     underside. A dark gradient shell round the inset camera, on a layer only it renders: the
     light from above, the blue going to black below. */
  const ABYSS_LAYER = 5;
  pipCam.layers.enable(ABYSS_LAYER);
  const abyssMat = new THREE.ShaderMaterial({
    uniforms: { uTop: { value: new THREE.Color() }, uBot: { value: new THREE.Color() } },
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 uTop; uniform vec3 uBot; varying vec3 vD; void main(){ float k = smoothstep(-0.9, 0.6, vD.y); gl_FragColor = vec4(mix(uBot, uTop, k), 1.0); }',
    side: THREE.BackSide, depthWrite: true, fog: false
  });
  const abyss = new THREE.Mesh(new THREE.SphereGeometry(55, 24, 16), abyssMat);
  abyss.layers.set(ABYSS_LAYER); abyss.frustumCulled = false; abyss.renderOrder = -5; abyss.userData.noAO = true;
  scene.add(abyss);
  const tintC = new THREE.Color();
  function placeAbyss() {
    abyss.position.copy(pipCam.position);
    const depth = Math.max(0, water.heightAt(pipCam.position.x, pipCam.position.z, game.time) - pipCam.position.y);
    const light = 0.45 + 0.75 * clamp(game.sky.sunDir.y * 3, 0.15, 1);
    tintC.set(spot.underTint != null ? spot.underTint : 0x1f6070).multiplyScalar(light);
    abyssMat.uniforms.uTop.value.copy(tintC).multiplyScalar(Math.exp(-depth / 45));
    abyssMat.uniforms.uBot.value.copy(tintC).multiplyScalar(0.12 * Math.exp(-depth / 30));
  }
  const keepOffHull = (p, pad = 0) => { if (p.x * SIDE < HULL_HALF + 0.45 + pad) p.x = SIDE * (HULL_HALF + 0.45 + pad); return p; };
  function keepFishOffHull(p, size = 0.5, headDir = null) {
    const safeX = HULL_HALF + size * 0.22 + 0.25;
    const hz = hull ? hull.position.z : 0;
    const hy = hull ? hull.position.y : 0;
    const hz0 = hz + HULL.Z0 - size * 0.55 - 0.35;
    const hz1 = hz + HULL.Z0 + HULL.L + size * 0.55 + 0.35;
    const inHullSpan = p.z > hz0 && p.z < hz1 && p.y > hy - 3.4;
    let reqX = safeX;
    if (inHullSpan) {
      let noseX = size * 0.28;
      if (headDir) {
        const hl = Math.hypot(headDir.x, headDir.z);
        if (hl > 1e-4) noseX = Math.max(size * 0.22, Math.abs(headDir.x / hl) * size * 0.50);
      }
      reqX = Math.max(safeX, HULL_HALF + 0.25 + noseX);
    }
    if (p.x * SIDE < reqX) p.x = SIDE * reqX;
    return p;
  }
  R.pipInfo = () => {
    if (game.photo) return null;
    if (R.rig === 'live' && R.bait && ['soak', 'drop', 'take', 'bottom'].includes(R.state)) {
      const b = R.bait;
      const tgt = W[43].copy(b.eaten && R.pred ? R.pred.pos : b.pos);
      // frame the bait, and the hunter too once it is close
      if (R.pred && !b.eaten) { const d = R.pred.pos.distanceTo(b.pos); if (d < 9) tgt.lerp(R.pred.pos, 0.4 * smooth(9, 3, d)); }
      // clean slightly-above underwater side angle (normalized side & back vectors, >= 0.88m clear of wagging tail)
      const side = W[44].set(-R.drift.z, 0, R.drift.x);
      if (side.lengthSq() > 1e-6) side.normalize();
      else side.set(1, 0, 0);
      if (side.x * SIDE < 0 && tgt.x * SIDE < HULL_HALF + 1.45) side.negate();
      const back = W[45].set(R.drift.x, 0, R.drift.z);
      if (back.lengthSq() > 1e-6) back.normalize();
      else back.set(-side.z, 0, side.x);
      const near = R.pred && !b.eaten ? smooth(12, 3, R.pred.pos.distanceTo(b.pos)) : 0;
      const distMul = 1 + near * 1.35 + (b.eaten ? 1.35 : 0);
      pipCam.position.copy(tgt).addScaledVector(side, 0.88 * distMul).addScaledVector(back, 0.28 * distMul);
      keepOffHull(pipCam.position);
      const wy = water.heightAt(pipCam.position.x, pipCam.position.z, game.time);
      pipCam.position.y = Math.min(wy - 0.26, tgt.y + 0.06 - near * 0.24);
      const dxC = pipCam.position.x - tgt.x, dyC = pipCam.position.y - tgt.y, dzC = pipCam.position.z - tgt.z;
      if (Math.hypot(dxC, dyC, dzC) < 0.90) {
        const hLen = Math.hypot(dxC, dzC);
        const needH = Math.sqrt(Math.max(0.82 - dyC * dyC, 0.78));
        if (hLen > 1e-4) {
          pipCam.position.x = tgt.x + (dxC / hLen) * needH;
          pipCam.position.z = tgt.z + (dzC / hLen) * needH;
        } else {
          pipCam.position.x = tgt.x + SIDE * needH;
        }
        keepOffHull(pipCam.position);
      }
      pipCam.lookAt(tgt);
      placeAbyss();
      return { camera: pipCam, label: 'live', under: true, center: R.pipCenter(), hide: seaPipHide, prepare: seaPipCtrl.prepare, restore: seaPipCtrl.restore };
    }
    if (R.rig === 'jig' && ['drop', 'jig', 'bite', 'bottom'].includes(R.state) && R.depthM > 1.5) {
      const side = W[44].set(-R.drift.z, 0, R.drift.x);
      if (side.lengthSq() > 1e-6) side.normalize();
      else side.set(1, 0, 0);
      if (side.x * SIDE < 0 && R.jigPos.x * SIDE < HULL_HALF + 1.45) side.negate();
      const back = W[45].set(R.drift.x, 0, R.drift.z);
      if (back.lengthSq() > 1e-6) back.normalize();
      else back.set(-side.z, 0, side.x);
      pipCam.position.copy(R.jigPos).addScaledVector(side, 0.9).addScaledVector(back, 0.5);
      pipCam.position.y += R.state === 'drop' ? 0.5 : -0.2;
      keepOffHull(pipCam.position);
      pipCam.lookAt(R.jigPos);
      placeAbyss();
      return { camera: pipCam, label: 'lure', under: true, center: R.pipCenter(), hide: seaPipHide, prepare: seaPipCtrl.prepare, restore: seaPipCtrl.restore };
    }
    if (R.rig === 'topwater' && ['retrieve', 'strike'].includes(R.state)) {
      const back = W[44].subVectors(R.lurePos, popRod.tipPos).setY(0).normalize();
      // from below and behind, deep enough that no swell brings the surface down past the lens:
      // the lure against the bright window of the surface
      pipCam.position.copy(R.lurePos).addScaledVector(back, 1.1).add(W[45].set(0.2, 0, 0));
      pipCam.position.y = Math.min(water.heightAt(pipCam.position.x, pipCam.position.z, game.time), R.lurePos.y) - 1.35;
      pipCam.lookAt(W[46].copy(R.lurePos).add(W[47].set(0, -0.05, 0)));
      placeAbyss();
      return { camera: pipCam, label: 'lure', under: true, center: R.pipCenter(), hide: seaPipHide, prepare: seaPipCtrl.prepare, restore: seaPipCtrl.restore };
    }
    return null;
  };
  R.baitPos = () => (R.rig === 'topwater' ? (['retrieve', 'strike'].includes(R.state) ? R.lurePos : null) : R.rig === 'live' ? R.sinkerPos : R.jigPos);

  /* ---------- the fish in a layer, seen in the inset as the rig goes through it ----------
     The fish the sounder draws are the fish in the water: up to three of the layer's own
     catches (their species, their size) swim round the rig while it is among them, and a bait
     layer is a cloud of silver specks. Both live on the inset's own layer, so the view from
     the deck is untouched. */
  function dropSchool(l) {
    if (!l || !l.schoolModels) return;
    for (const m of l.schoolModels) { scene.remove(m.group); disposeTree(m.group); }
    l.schoolModels = null;
  }
  const SPECK_N = 480;
  const speckPos = new Float32Array(SPECK_N * 3), speckSeed = new Float32Array(SPECK_N * 3);
  for (let i = 0; i < SPECK_N; i++) {
    const r = 0.6 + Math.random() * 3.6, a = Math.random() * 6.28, y = (Math.random() - 0.5) * 2.4;
    speckSeed[i * 3] = r; speckSeed[i * 3 + 1] = a; speckSeed[i * 3 + 2] = y;
  }
  const speckGeo = new THREE.BufferGeometry(); speckGeo.setAttribute('position', new THREE.BufferAttribute(speckPos, 3).setUsage(THREE.DynamicDrawUsage));
  const specks = new THREE.Points(speckGeo, new THREE.PointsMaterial({ color: 0xd8e6ee, size: 0.028, transparent: true, opacity: 0.9, depthWrite: false }));
  specks.layers.set(5); specks.frustumCulled = false; specks.visible = false; specks.userData.noAO = true;
  scene.add(specks);
  function updateSchool(dt) {
    const fighting = R.state === 'fight' || R.state === 'landing' || R.state === 'reveal';
    const P = R.rig === 'live' ? (R.bait && !R.bait.eaten ? R.bait.pos : R.sinkerPos) : R.jigPos;
    const under = R.rig !== 'topwater' && !fighting && R.depthM > 2;
    const l = under ? nearLayer(R.depthM) : null;
    // bait cloud
    specks.visible = !!(l && l.bait > 0.15);
    if (specks.visible) {
      specks.position.copy(P);
      const t = game.time;
      for (let i = 0; i < SPECK_N; i++) {
        const r = speckSeed[i * 3], a = speckSeed[i * 3 + 1] + t * (0.25 + 0.3 / r) * (i % 2 ? 1 : -0.6);
        speckPos[i * 3] = Math.cos(a) * r; speckPos[i * 3 + 1] = speckSeed[i * 3 + 2] + Math.sin(t * 0.7 + i) * 0.08; speckPos[i * 3 + 2] = Math.sin(a) * r;
      }
      speckGeo.attributes.position.needsUpdate = true;
      specks.material.opacity = 0.5 + 0.45 * l.bait;
    }
    for (const L of R.layers) if (L.schoolModels && L !== l) L.schoolModels.forEach((m) => { m.group.visible = false; });
    if (!l || !l.fish.length) return;
    if (!l.schoolModels) l.schoolModels = [];
    const wantSchool = Math.min(3, l.fish.length);
    if (l.schoolModels.length < wantSchool) {
      const i = l.schoolModels.length;
      const f = l.fish[i];
      if (f && SPECIES[f.id]) {
        const m = buildFish(SPECIES[f.id].look, { detail: 0.45 });
        optimizeLiveFishGroup(m.group);
        m.group.scale.setScalar(f.lengthCm / 100);
        m.group.traverse((o) => { o.layers.set(5); o.castShadow = false; });
        scene.add(m.group);
        m.sw = { a: i * 2.1 + Math.random(), r: 1.6 + Math.random() * 1.8, y: (Math.random() - 0.5) * 1.6, sp: 0.35 + Math.random() * 0.3 };
        l.schoolModels.push(m);
      }
    }
    for (const m of l.schoolModels) {
      const w = m.sw;
      w.a += dt * w.sp / w.r * (R.falling || R.state === 'drop' ? 1.8 : 1);
      const x = P.x + Math.cos(w.a) * w.r, z = P.z + Math.sin(w.a) * w.r, y = P.y + w.y + Math.sin(game.time * 0.5 + w.r) * 0.3;
      m.group.visible = true;
      m.group.position.set(x, y, z);
      m.group.lookAt(P.x + Math.cos(w.a + 0.3) * w.r, y, P.z + Math.sin(w.a + 0.3) * w.r);
      m.animate(game.time, { speed: 0.8 + w.sp * 2, struggle: 0 });
    }
  }

  const unsub = [
    bus.on('sea-zone', () => {
      R.curDriftM = 0; R.scopeDeg = 0; R.reefHung = false;
      rollLayers();
    })
  ];
  R.dispose = () => {
    dropBait();
    dropPendingModel();
    dropStrikeModel();
    R.parts.forEach((p) => scene.remove(p));
    leaderLine.dispose();
    if (R.fish) { releaseHookedFish(game, R.fish); R.fish = null; }
    clearPredator(false);
    scene.remove(abyss); abyss.geometry.dispose(); abyssMat.dispose();
    scene.remove(flash); flash.geometry.dispose(); flash.material.dispose(); flashTex.dispose();
    scene.remove(specks); speckGeo.dispose(); specks.material.dispose();
    gulls.forEach((g) => scene.remove(g.g.group));
    foams.forEach((F) => { scene.remove(F.m); F.m.geometry.dispose(); F.m.material.dispose(); });
    if (jumper) { releaseHookedFish(game, jumper.m); jumper = null; }
    R.chums.forEach(disposeChum);
    R.layers.forEach(dropSchool);
    if (exit0 && reel.lineExit) reel.lineExit.copy(exit0);
    seaSfx.whirr(0);
    unsub.forEach((u) => u());
  };
  applyRig();
  R.reset();
  return R;
}
