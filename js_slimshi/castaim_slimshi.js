/* 指哪抛哪: the point-and-cast landing reticle shared by the lure, sea topwater, tai and fly
   methods. A small dot where the cast is aimed, a dashed outer ring for how far it may scatter
   (it closes in as the cast is loaded), and a faint dashed arc from the rod tip down to it.

   Built ONCE per game (module singleton) and reused by every method: no geometry, material or
   vector is ever created after the first build, and every per-frame update only writes into
   preallocated buffers, scales/moves objects and sets colour/opacity on existing materials.
   The materials use exactly the flags already compiled in the scene (raid / snag ring
   MeshBasicMaterial: transparent, depthWrite off, DoubleSide; rod guide LineBasicMaterial:
   transparent), and each method lists `group` in its R.parts so the curtain warmup compiles
   it — no new shader program at runtime.

   Imports only three: it must never import a mode module (cycle). */

import * as THREE from 'three';

export const AIM_COL = {
  ok: 0xffe066,     // warm sun-gold: high contrast against blue/green/grey water
  tight: 0x52ff9a,  // vivid emerald: fully loaded, tightest scatter
  sweet: 0x3dcf8a,  // calm emerald-jade: chummed 窝点 / structure-edge lock
  max: 0xff9c33,    // amber-orange: cursor is past reach, locked at boundary
  risk: 0xff5a2b,   // vivid red-orange: loaded into baitcaster backlash zone
  bad: 0xff2e44     // bright crimson: would land on the bank
};

function detectSweetSpot(game, to) {
  if (!game || !to) return false;
  try {
    if (typeof game.chumAt === 'function' && game.chumAt(to) >= 0.16) return true;
  } catch (_) { /* ignore */ }
  const ST = game.mode && game.mode.structures;
  if (ST && typeof ST.near === 'function') {
    try {
      const ns = ST.near(to);
      if (ns && Number.isFinite(ns.edge)) {
        const t = ns.type || (ns.item && ns.item.type) || '';
        const weeds = t === 'weeds' || !!(ns.item && ns.item.weeds);
        if (weeds) return ns.edge < 1.65;
        if (ns.edge >= 0.04 && ns.edge < 1.65) return true;
      }
    } catch (_) { /* ignore */ }
  }
  return false;
}

const ARC_DASHES = 12;           // dashes in the preview arc (2 vertices each)
const SPREAD_SEGS = 16;          // dashes in the scatter ring
const RING_ORDER = 7.1;

let shared = null;

function buildDashedRing(rIn, rOut, segs, fill = 0.62, steps = 4) {
  // one geometry, `segs` short arcs on the XZ plane facing +Y: a dashed ring in a single draw
  const nV = segs * (steps + 1) * 2;
  const pos = new Float32Array(nV * 3);
  const idx = [];
  let v = 0;
  for (let s = 0; s < segs; s++) {
    const a0 = (s / segs) * Math.PI * 2;
    const span = (Math.PI * 2 / segs) * fill;
    const base = v;
    for (let k = 0; k <= steps; k++) {
      const a = a0 + span * (k / steps);
      const c = Math.cos(a), sn = Math.sin(a);
      pos[v * 3] = c * rIn; pos[v * 3 + 1] = 0; pos[v * 3 + 2] = sn * rIn; v++;
      pos[v * 3] = c * rOut; pos[v * 3 + 1] = 0; pos[v * 3 + 2] = sn * rOut; v++;
    }
    for (let k = 0; k < steps; k++) {
      const i0 = base + k * 2;
      idx.push(i0, i0 + 1, i0 + 2, i0 + 1, i0 + 3, i0 + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

function build(game) {
  const group = new THREE.Group();
  group.name = 'castAim';
  group.visible = false;
  group.userData.keepHidden = true;
  group.userData.keepAlive = true;
  group.userData.noAO = true;
  group.renderOrder = 7.2;          // same group sort order as the raid aim ring / snag ring

  const reticle = new THREE.Group();
  reticle.renderOrder = 7.2;
  group.add(reticle);

  // same class/flags as the raid aim ring & snag ring (already compiled program)
  const dotMat = new THREE.MeshBasicMaterial({ color: AIM_COL.ok, transparent: true, opacity: 0.96, depthWrite: false, side: THREE.DoubleSide });
  const spreadMat = new THREE.MeshBasicMaterial({ color: AIM_COL.ok, transparent: true, opacity: 0.86, depthWrite: false, side: THREE.DoubleSide });

  const dotGeo = new THREE.CircleGeometry(0.095, 18).rotateX(-Math.PI / 2);
  const pipGeo = new THREE.RingGeometry(0.17, 0.22, 28).rotateX(-Math.PI / 2);
  const spreadGeo = buildDashedRing(0.89, 1.0, SPREAD_SEGS);
  const sweetGeo = new THREE.RingGeometry(0.36, 0.46, 32).rotateX(-Math.PI / 2);
  const sweetMat = new THREE.MeshBasicMaterial({
    color: AIM_COL.sweet, transparent: true, opacity: 0,
    depthWrite: false, side: THREE.DoubleSide
  });

  const dot = new THREE.Mesh(dotGeo, dotMat);
  const pip = new THREE.Mesh(pipGeo, dotMat);
  const spread = new THREE.Mesh(spreadGeo, spreadMat);
  const sweetRing = new THREE.Mesh(sweetGeo, sweetMat);
  sweetRing.visible = false;
  for (const m of [dot, pip, spread, sweetRing]) {
    m.renderOrder = RING_ORDER;
    m.userData.noAO = true;
    m.layers.set(1);               // like the rod line: drawn by the main camera, not the water mirror
    reticle.add(m);
  }

  // faint dashed arc: LineSegments on a plain transparent LineBasicMaterial (rod guide-line program)
  const arcPos = new Float32Array(ARC_DASHES * 2 * 3);
  const arcGeo = new THREE.BufferGeometry();
  const arcAttr = new THREE.BufferAttribute(arcPos, 3).setUsage(THREE.DynamicDrawUsage);
  arcGeo.setAttribute('position', arcAttr);
  const arcMat = new THREE.LineBasicMaterial({ color: AIM_COL.ok, transparent: true, opacity: 0.72, depthWrite: false });
  const arc = new THREE.LineSegments(arcGeo, arcMat);
  arc.frustumCulled = false;       // positions are rewritten in place: the bounding sphere is stale
  arc.renderOrder = RING_ORDER - 0.05;
  arc.userData.noAO = true;
  arc.layers.set(1);
  arc.visible = false;
  group.add(arc);

  // zero-GC water raycast (same y = 0 plane as game.waterHit, without its per-call Vector3)
  const ray = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const ndc = new THREE.Vector2();
  const hitOut = new THREE.Vector3();

  const A = {
    game, group, reticle, dot, pip, spread, sweetRing, arc,
    stamp: -1, kind: '', arcOn: false,
    inSweetSpot: false,
    holdVisible: false,
    lastState: { visible: false, sweetSpot: false, backlashRisk: false },
    /* the horizontal direction of the last cursor ray (valid even above the horizon) */
    rayDirX: 0, rayDirZ: -1,
    /* Cursor → water point on the y = 0 plane, written into `out` (default: an internal
       scratch vector — copy it if it must survive the next call). Returns null when the ray
       does not reach the water; `rayDirX/Z` still holds where it pointed. */
    waterHit(nx, ny, out = hitOut) {
      const cam = game.camera;
      if (!cam) return null;
      ray.setFromCamera(ndc.set(nx || 0, ny || 0), cam);
      const d = ray.ray.direction;
      const h = Math.hypot(d.x, d.z);
      if (h > 1e-5) { A.rayDirX = d.x / h; A.rayDirZ = d.z / h; }
      return ray.ray.intersectPlane(plane, out);
    },
    /* Place the reticle at `to` (on the water) with a scatter ring of radius `spreadR`. When
       `from` is given, a dashed parabola of apex `arcH` above the straight line is drawn from it
       (the same sin(πu) arc the lure/sea casts fly). `kind` picks the colour (AIM_COL key). */
    probeSweet(to) { return detectSweetSpot(game, to); },
    show(to, spreadR, kind = 'ok', from = null, arcH = 2) {
      if (!to) { A.hide(); return; }
      if (game.photo || game.uiBlock || game.state !== 'play') { A.hide(); return; }
      const scene = game.scene;
      if (scene && group.parent !== scene) scene.add(group);
      if (!group.visible) group.visible = true;
      group.userData.keepHidden = false;
      A.stamp = game.time;
      reticle.position.set(to.x, (to.y || 0) + 0.03, to.z);
      const s = spreadR > 0.2 ? spreadR : 0.2;
      spread.scale.set(s, 1, s);
      spread.rotation.y = (game.time || 0) * 0.18;
      const sweet = detectSweetSpot(game, to);
      A.inSweetSpot = sweet;
      A.lastState = { visible: true, sweetSpot: sweet, backlashRisk: kind === 'risk' };
      let paintKind = kind;
      if (sweet && kind !== 'risk' && kind !== 'bad') paintKind = 'sweet';
      if (paintKind !== A.kind) {
        A.kind = paintKind;
        const col = AIM_COL[paintKind] || AIM_COL.ok;
        dotMat.color.setHex(col); spreadMat.color.setHex(col); arcMat.color.setHex(col);
        sweetMat.color.setHex(AIM_COL.sweet);
      }
      // Calm lock: no rapid flash. Sweet-spot holds a steady jade; otherwise a slow breath.
      if (sweet) {
        spreadMat.opacity = 0.90;
        sweetRing.visible = true;
        sweetMat.opacity = 0.78;
        sweetRing.scale.set(s, 1, s);
      } else {
        spreadMat.opacity = 0.80 + 0.06 * Math.sin((game.time || 0) * 1.6);
        sweetRing.visible = false;
        sweetMat.opacity = 0;
      }
      if (from) {
        const fx = from.x, fy = from.y, fz = from.z;
        const tx = to.x, ty = to.y || 0, tz = to.z;
        // dashes march from the tip toward the target; the first sixth stays clear of the rod
        const march = ((game.time || 0) * 0.55) % 1;
        const u0 = 0.16, du = (1 - u0) / ARC_DASHES;
        let j = 0;
        for (let i = 0; i < ARC_DASHES; i++) {
          let ua = u0 + (i + march) * du;
          if (ua > 1) ua -= 1 - u0;
          const ub = Math.min(1, ua + du * 0.5);
          for (let e = 0; e < 2; e++) {
            const u = e === 0 ? ua : ub;
            arcPos[j++] = fx + (tx - fx) * u;
            arcPos[j++] = fy + (ty - fy) * u + Math.sin(Math.PI * u) * arcH;
            arcPos[j++] = fz + (tz - fz) * u;
          }
        }
        arcAttr.needsUpdate = true;
        if (!A.arcOn) { arc.visible = true; A.arcOn = true; }
      } else if (A.arcOn) { arc.visible = false; A.arcOn = false; }
    },
    hide() {
      if (A.holdVisible) return;
      if (group.visible) group.visible = false;
      group.userData.keepHidden = true;
      A.inSweetSpot = false;
      A.lastState = { visible: false, sweetSpot: false, backlashRisk: false };
      if (sweetRing) { sweetRing.visible = false; sweetMat.opacity = 0; }
    }
  };
  game.castAim = A;

  /* Safety net: a method that stops calling show() (rig switch, state jump, photo, menus)
     never leaves the reticle behind — at most one stale frame. No allocation. */
  dot.frustumCulled = false;
  dot.onBeforeRender = () => {
    if (A.holdVisible) return;
    if (A.stamp !== game.time || game.photo || game.uiBlock || game.state !== 'play') A.hide();
  };
  return A;
}

/* The shared reticle for this game (built on first use, at mode construction). */
export function castAim(game) {
  if (!shared || shared.game !== game) shared = build(game);
  return shared;
}

/* Scatter radius (m) of a cast `dist` metres long at load `charge` (0..1): a flick sprays
   wide, a fully loaded cast drops tight. `k` scales it per method. */
export function aimSpread(dist, charge, k = 1) {
  const c = charge < 0 ? 0 : charge > 1 ? 1 : charge;
  return (0.25 + dist * (0.018 + 0.085 * (1 - c) * (1 - c))) * k;
}

/* Writes a random landing offset inside `spreadR` (biased to the centre) into out.x/out.z. */
export function scatterInto(out, spreadR) {
  const r = spreadR * Math.random() * 0.92;
  const a = Math.random() * Math.PI * 2;
  out.x += Math.cos(a) * r;
  out.z += Math.sin(a) * r;
  return out;
}
