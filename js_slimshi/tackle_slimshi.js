/* Tackle: rods that bend, a line that hangs and swings, floats, lures, reels, the net
   and the weighing scale. Everything here is driven by physics state from the modes. */

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { clamp, lerp, damp, V } from './core_slimshi.js';
import { applyCustomMap, applyOptionalCustomStem, customCutoutAlphaTex, customNormalTex, packKSiliconeNetCutoutTex, packKSiliconeNetNormalTex } from './customtex_slimshi.js';
import { profile } from './profile_slimshi.js';

const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), tmpC = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();

/* ---------- materials ---------- */

const MAT = {
  carbon: () => new THREE.MeshPhysicalMaterial({ color: 0x14181b, roughness: 0.32, metalness: 0.4, clearcoat: 1, clearcoatRoughness: 0.08 }),
  carbonRed: () => new THREE.MeshPhysicalMaterial({ color: 0x4a1012, roughness: 0.3, metalness: 0.4, clearcoat: 1, clearcoatRoughness: 0.08 }),
  gold: () => new THREE.MeshStandardMaterial({ color: 0xc9a050, roughness: 0.28, metalness: 1 }),
  chrome: () => new THREE.MeshStandardMaterial({ color: 0xd8dde0, roughness: 0.15, metalness: 1 }),
  hammeredBlade: () => {
    const m = new THREE.MeshPhysicalMaterial({
      color: 0xecd89c, metalness: 0.95, roughness: 0.14,
      clearcoat: 0.68, clearcoatRoughness: 0.06, side: THREE.DoubleSide,
      normalMap: customNormalTex('lure_hammered_spoon_dimple_normal_map', { repeat: [1, 1] }),
      normalScale: new THREE.Vector2(0.30, 0.30)
    });
    applyCustomMap(m, 'map', 'lure_spinnerbait_hammered_blade_slimshi.jpg', {
      repeat: [1, 1], srgb: true,
      onApply: (mat) => { mat.color.setHex(0xfff7e6); }
    });
    applyCustomMap(m, 'bumpMap', 'lure_spinnerbait_hammered_blade_slimshi.jpg', {
      repeat: [1, 1], srgb: false,
      onApply: (mat) => { mat.bumpScale = 0.00085; }
    });
    return m;
  },
  bloodRed: () => new THREE.MeshPhysicalMaterial({ color: 0xc8141a, roughness: 0.18, metalness: 0.82, clearcoat: 0.92, clearcoatRoughness: 0.06, emissive: 0x380406, emissiveIntensity: 0.18 }),
  goldHook: () => forgedGoldHookMat(),
  blackNickelHook: () => blackNickelHookMat(),
  gunmetal: () => new THREE.MeshStandardMaterial({ color: 0x3a3f44, roughness: 0.35, metalness: 0.85 }),
  eva: () => new THREE.MeshStandardMaterial({ color: 0x1b1d1e, roughness: 0.95 }),
  cork: () => new THREE.MeshStandardMaterial({ color: 0xb08a5a, roughness: 0.9 })
};
let forgedGoldHookMatCache = null;
function forgedGoldHookMat() {
  if (forgedGoldHookMatCache) return forgedGoldHookMatCache;
  const m = new THREE.MeshPhysicalMaterial({
    color: 0xf4dca0,
    metalness: 0.98,
    roughness: 0.12,
    clearcoat: 0.72,
    clearcoatRoughness: 0.05,
    reflectivity: 1.0,
    normalMap: customNormalTex('hook_forged_flatbend_microbarb_normal_map', { repeat: [1, 3] }),
    normalScale: new THREE.Vector2(0.38, 0.38)
  });
  m.userData.shared = true;
  applyOptionalCustomStem(m, 'map', 'hook_forged_gold_platinum_wire_uv', {
    repeat: [1, 1], srgb: true, clampS: true,
    onApply: (mt) => { mt.color.setHex(0xffffff); }
  });
  applyOptionalCustomStem(m, 'bumpMap', 'hook_forged_gold_platinum_wire_uv', {
    repeat: [1, 1], srgb: false, clampS: true,
    onApply: (mt) => { mt.bumpScale = 0.00034; }
  });
  forgedGoldHookMatCache = m;
  return m;
}
let blackNickelHookMatCache = null;
function blackNickelHookMat() {
  if (blackNickelHookMatCache) return blackNickelHookMatCache;
  const m = new THREE.MeshPhysicalMaterial({
    color: 0xbcc6d2,
    metalness: 0.97,
    roughness: 0.14,
    clearcoat: 0.62,
    clearcoatRoughness: 0.06,
    reflectivity: 1.0
  });
  m.userData.shared = true;
  applyOptionalCustomStem(m, 'map', 'hook_black_nickel_forged_wire', {
    repeat: [1, 3], srgb: true,
    onApply: (mt) => { mt.color.setHex(0xc8d2de); }
  });
  applyOptionalCustomStem(m, 'bumpMap', 'hook_black_nickel_forged_wire', {
    repeat: [1, 3], srgb: false,
    onApply: (mt) => { mt.bumpScale = 0.00038; }
  });
  blackNickelHookMatCache = m;
  return m;
}
let snellRedMatCache = null, snellGoldMatCache = null;
function snellRedMat() {
  if (snellRedMatCache) return snellRedMatCache;
  const m = new THREE.MeshPhysicalMaterial({
    color: 0xc8181e,
    roughness: 0.13,
    metalness: 0.12,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    normalMap: customNormalTex('tackle_snell_knot_whip_normal_map', { repeat: [1, 1], clampT: true }),
    normalScale: new THREE.Vector2(0.52, 0.52)
  });
  m.userData.shared = true;
  applyOptionalCustomStem(m, 'map', 'tackle_snell_knot_crimson_gold_whip_uv', {
    repeat: [1, 1], srgb: true, clampT: true,
    onApply: (mt) => { mt.color.setHex(0xffffff); }
  });
  snellRedMatCache = m;
  return m;
}
function snellGoldMat() {
  if (snellGoldMatCache) return snellGoldMatCache;
  const m = new THREE.MeshPhysicalMaterial({
    color: 0xe6b84c,
    metalness: 1.0,
    roughness: 0.14,
    clearcoat: 0.72,
    clearcoatRoughness: 0.06
  });
  m.userData.shared = true;
  snellGoldMatCache = m;
  return m;
}
let rolledLeadSheetMatCache = null, spaceBeanMatCache = null, barrelSwivelMatCache = null;
function rolledLeadSheetMat() {
  if (rolledLeadSheetMatCache) return rolledLeadSheetMatCache;
  const m = new THREE.MeshPhysicalMaterial({
    color: 0x9aa0a6,
    metalness: 0.86,
    roughness: 0.32,
    clearcoat: 0.24,
    clearcoatRoughness: 0.24,
    normalMap: customNormalTex('tackle_terminal_rig_swivel_leadsheet_normal_map', { repeat: [1, 1], clampT: true }),
    normalScale: new THREE.Vector2(0.56, 0.56)
  });
  m.userData.shared = true;
  applyOptionalCustomStem(m, 'map', 'tackle_sinker_rolled_copper_leadsheet_uv', {
    repeat: [1, 1], srgb: true, clampT: true,
    onApply: (mt) => { mt.color.setHex(0xedf0f4); }
  });
  rolledLeadSheetMatCache = m;
  return m;
}
function spaceBeanSiliconeMat() {
  if (spaceBeanMatCache) return spaceBeanMatCache;
  const m = new THREE.MeshPhysicalMaterial({
    color: 0xe6f2b8,
    roughness: 0.16,
    metalness: 0.02,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    transparent: true,
    opacity: 0.90,
    transmission: 0.26,
    thickness: 0.003
  });
  m.userData.shared = true;
  applyOptionalCustomStem(m, 'map', 'tackle_spacebean_translucent_silicone_uv', {
    repeat: [1, 1], srgb: true, clampT: true,
    onApply: (mt) => { mt.color.setHex(0xffffff); }
  });
  applyOptionalCustomStem(m, 'bumpMap', 'tackle_spacebean_translucent_silicone_uv', {
    repeat: [1, 1], srgb: false, clampT: true,
    onApply: (mt) => { mt.bumpScale = 0.00018; }
  });
  spaceBeanMatCache = m;
  return m;
}
function barrelSwivelBodyMat() {
  if (barrelSwivelMatCache) return barrelSwivelMatCache;
  const m = new THREE.MeshPhysicalMaterial({
    color: 0xd0c8b8,
    metalness: 0.96,
    roughness: 0.15,
    clearcoat: 0.52,
    clearcoatRoughness: 0.08,
    normalMap: customNormalTex('tackle_terminal_rig_swivel_leadsheet_normal_map', { repeat: [1, 1], clampT: true }),
    normalScale: new THREE.Vector2(0.46, 0.46)
  });
  m.userData.shared = true;
  applyOptionalCustomStem(m, 'map', 'tackle_barrel_swivel_brass_stainless_uv', {
    repeat: [1, 1], srgb: true, clampT: true,
    onApply: (mt) => { mt.color.setHex(0xffffff); }
  });
  barrelSwivelMatCache = m;
  return m;
}
let oxidizedLeadMatCache = null;
function oxidizedLeadMat() {
  if (oxidizedLeadMatCache) return oxidizedLeadMatCache;
  const m = new THREE.MeshPhysicalMaterial({
    color: 0x8e96a0,
    metalness: 0.84,
    roughness: 0.36,
    clearcoat: 0.20,
    clearcoatRoughness: 0.26
  });
  m.userData.shared = true;
  applyOptionalCustomStem(m, 'map', 'sinker_lead_oxidized_dimpled', {
    repeat: [1.4, 1.4], srgb: true,
    onApply: (mt) => { mt.color.setHex(0xa8b0ba); }
  });
  applyOptionalCustomStem(m, 'roughnessMap', 'sinker_lead_oxidized_dimpled', { repeat: [1.4, 1.4], srgb: false });
  applyOptionalCustomStem(m, 'bumpMap', 'sinker_lead_oxidized_dimpled', {
    repeat: [1.4, 1.4], srgb: false,
    onApply: (mt) => { mt.bumpScale = 0.00085; }
  });
  oxidizedLeadMatCache = m;
  return m;
}

const decalTexCache = new Map();
function rodDecalTex(bg, title, sub) {
  const key = `${bg}|${title}|${sub}`;
  if (decalTexCache.has(key)) return decalTexCache.get(key);
  const decalC = document.createElement('canvas'); decalC.width = 512; decalC.height = 64;
  const x = decalC.getContext('2d');
  x.fillStyle = bg; x.fillRect(0, 0, 512, 64);
  x.fillStyle = '#c9a050'; x.fillRect(0, 4, 512, 3); x.fillRect(0, 57, 512, 3);
  x.font = '400 30px "Ma Shan Zheng", "Noto Serif SC", "STKaiti", serif'; x.fillStyle = '#d9b870'; x.textBaseline = 'middle';
  x.fillText(title, 20, 33);
  x.font = '22px "Fida Formal Serif", "Noto Serif SC", Georgia, serif'; x.fillStyle = 'rgba(217,184,112,.8)'; x.fillText(sub, 220, 34);
  const decalT = new THREE.CanvasTexture(decalC); decalT.colorSpace = THREE.SRGBColorSpace; decalT.anisotropy = 8;
  decalT.wrapS = THREE.RepeatWrapping;
  decalT.userData.shared = true;
  decalTexCache.set(key, decalT);
  return decalT;
}

/* A rod is a tapered tube along a curve that keeps its length when it bends.
   pose(): base position and axis. load(): force at the tip (world). The bend follows a
   damped spring, so the rod overshoots and settles like carbon does. */
export function createRod(spec) {
  const {
    length = 5.4, butt = 0.013, tip = 0.0012, segs = 36, radial = 8,
    material = MAT.carbon(), guides = 0, reel = null, handle = 0.45, reelOnTop = undefined, stiffness = 1, tipColor = 0xd23c2c, joints = 5
  } = spec;
  const group = new THREE.Group();
  const ringCount = segs + 1;
  const pos = new Float32Array(ringCount * (radial + 1) * 3);
  const nor = new Float32Array(ringCount * (radial + 1) * 3);
  const uv = new Float32Array(ringCount * (radial + 1) * 2);
  const idx = [];
  for (let i = 0; i < segs; i++) for (let j = 0; j < radial; j++) {
    const a = i * (radial + 1) + j, b = a + radial + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  // vertex colour: the last 25 cm of a pole tip is painted so the angler can see it
  const col = new Float32Array(ringCount * (radial + 1) * 3);
  const tipC = new THREE.Color(tipColor);
  for (let i = 0; i <= segs; i++) {
    const s = i / segs;
    const paint = s > 1 - 0.25 / length && ((Math.floor((1 - s) * length * 20)) % 2 === 0);
    for (let j = 0; j <= radial; j++) {
      const k = (i * (radial + 1) + j) * 3;
      const c = paint ? tipC : new THREE.Color(1, 1, 1);
      col[k] = c.r; col[k + 1] = c.g; col[k + 2] = c.b;
      uv[(i * (radial + 1) + j) * 2] = j / radial; uv[(i * (radial + 1) + j) * 2 + 1] = s * length;
    }
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  material.vertexColors = true;
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  group.add(mesh);

  // handle / grip
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(butt * 1.35, butt * 1.5, handle, 14), spec.cork ? MAT.cork() : MAT.eva());
  grip.castShadow = true;
  group.add(grip);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(butt * 1.55, butt * 1.4, 0.03, 14), MAT.gunmetal());
  group.add(cap);

  // a printed band near the grip
  const decalT = rodDecalTex(spec.decalBg || '#141a1e', spec.decal || 'FIDA', spec.decalSub || '');
  const decal = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 18, 1, true), new THREE.MeshPhysicalMaterial({ map: decalT, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.05 }));
  decal.rotation.order = 'XYZ';
  decal.scale.set(1e-4, 1e-4, 1e-4);
  group.add(decal);
  // reel seat with two locking nuts (reel rods), gold ring at the butt
  let seat = null;
  if (reel) {
    seat = new THREE.Group();
    const sb = new THREE.Mesh(new THREE.CylinderGeometry(butt * 1.25, butt * 1.25, 0.11, 16), MAT.gunmetal());
    const n1 = new THREE.Mesh(new THREE.CylinderGeometry(butt * 1.5, butt * 1.5, 0.018, 18), MAT.gold());
    n1.position.y = -0.06;
    const n2 = n1.clone(); n2.position.y = 0.06;
    seat.add(sb, n1, n2);
    seat.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    group.add(seat);
  }
  const buttRing = new THREE.Mesh(new THREE.TorusGeometry(butt * 1.5, butt * 0.18, 6, 18), MAT.gold());
  group.add(buttRing);

  // joint rings (pole) or guides (reel rods): placed along the curve each frame
  const rings = [];
  const ringGeo = new THREE.TorusGeometry(1, 0.18, 6, 16);
  ringGeo.userData.shared = true;
  const nRings = guides || joints;
  for (let i = 0; i < nRings; i++) {
    const r = new THREE.Mesh(ringGeo, guides ? MAT.chrome() : MAT.gold());
    r.castShadow = true;
    const s = guides ? 0.22 + 0.78 * Math.pow((i + 1) / nRings, 1.25) : (i + 1) / (nRings + 1);
    r.userData.s = s;
    group.add(r);
    rings.push(r);
  }

  const P = Array.from({ length: ringCount }, () => new THREE.Vector3());
  const T = Array.from({ length: ringCount }, () => new THREE.Vector3());
  const rod = {
    group, mesh, length, P, T,
    base: new THREE.Vector3(), axis: new THREE.Vector3(0, 0.3, -1).normalize(),
    bendDir: new THREE.Vector3(0, -1, 0),
    bend: 0, bendVel: 0, target: 0, sideBend: 0,
    tipPos: new THREE.Vector3(), tipVel: new THREE.Vector3(),
    reelMount: new THREE.Vector3(), reel,
    pose(base, axis) { rod.base.copy(base); rod.axis.copy(axis).normalize(); },
    /* force: world vector pulling on the tip (newtons-ish, game units) */
    load(force, extra = 0) {
      // only the part of the pull across the rod bends it
      const along = force.dot(rod.axis);
      tmpA.copy(force).addScaledVector(rod.axis, -along);
      const mag = tmpA.length();
      if (mag > 1e-4) rod.bendDir.lerp(tmpA.multiplyScalar(1 / mag), 0.35).normalize();
      rod.target = clamp((mag * 0.085 + Math.max(0, along) * 0.01) / stiffness + extra, 0, 1.55);
    },
    update(dt) {
      // damped spring toward the static bend; carbon overshoots a little
      const k = 140 * stiffness, c = 2 * Math.sqrt(k) * 0.32;
      rod.bendVel += (k * (rod.target - rod.bend) - c * rod.bendVel) * dt;
      rod.bend += rod.bendVel * dt;
      rod.bend = clamp(rod.bend, -0.6, 1.7);
      rod.t = (rod.t || 0) + dt;
      const quiver = (rod.tremble || 0) > 0.4 ? Math.sin(rod.t * 63) * 0.012 * (rod.tremble - 0.4) + Math.sin(rod.t * 41) * 0.006 * (rod.tremble - 0.4) : 0;
      rod.bendShow = rod.bend + quiver;
      // integrate the curve: curvature grows toward the tip (fast-action blank)
      const n = segs, ds = length / n;
      const dir = tmpB.copy(rod.axis);
      const bd = tmpC.copy(rod.bendDir).addScaledVector(rod.axis, -rod.bendDir.dot(rod.axis)).normalize();
      if (!Number.isFinite(bd.x)) bd.set(0, -1, 0);
      const side = V[0].crossVectors(rod.axis, bd).normalize();
      P[0].copy(rod.base);
      let ang = 0;
      for (let i = 1; i <= n; i++) {
        const s = i / n;
        const dAng = (rod.bendShow != null ? rod.bendShow : rod.bend) * 2.2 * Math.pow(s, 1.6) / n;
        ang += dAng;
        tmpQ.setFromAxisAngle(side, ang);
        const d = V[1].copy(rod.axis).applyQuaternion(tmpQ);
        P[i].copy(P[i - 1]).addScaledVector(d, ds);
        T[i].copy(d);
      }
      T[0].copy(rod.axis);
      // rebuild the tube
      let k3 = 0;
      const up = V[2], nx = V[3], ny = V[4];
      for (let i = 0; i <= n; i++) {
        const s = i / n;
        const r = lerp(butt, tip, Math.pow(s, 0.85));
        up.set(0, 1, 0);
        if (Math.abs(T[i].dot(up)) > 0.95) up.set(1, 0, 0);
        nx.crossVectors(T[i], up).normalize();
        ny.crossVectors(nx, T[i]).normalize();
        for (let j = 0; j <= radial; j++) {
          const a = (j / radial) * Math.PI * 2;
          const cx = Math.cos(a), cy = Math.sin(a);
          const ox = nx.x * cx + ny.x * cy, oy = nx.y * cx + ny.y * cy, oz = nx.z * cx + ny.z * cy;
          pos[k3] = P[i].x + ox * r; pos[k3 + 1] = P[i].y + oy * r; pos[k3 + 2] = P[i].z + oz * r;
          nor[k3] = ox; nor[k3 + 1] = oy; nor[k3 + 2] = oz;
          k3 += 3;
        }
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.normal.needsUpdate = true;
      // handle sits behind the base
      grip.position.copy(rod.base).addScaledVector(rod.axis, -handle / 2 + 0.02);
      grip.quaternion.setFromUnitVectors(V[5].set(0, 1, 0), rod.axis);
      cap.position.copy(rod.base).addScaledVector(rod.axis, -handle + 0.01);
      cap.quaternion.copy(grip.quaternion);
      buttRing.position.copy(rod.base).addScaledVector(rod.axis, -handle + 0.03);
      buttRing.quaternion.setFromUnitVectors(V[5].set(0, 0, 1), rod.axis);
      if (seat) { seat.position.copy(rod.base).addScaledVector(rod.axis, 0.06); seat.quaternion.copy(grip.quaternion); }
      {
        // the decal sleeve sits on the blank a little above the grip
        const sAt = (spec.decalAt || 0.08) * n;
        const i0 = Math.floor(sAt);
        const rr = lerp(butt, tip, Math.pow(sAt / n, 0.85)) * 1.04;
        decal.position.lerpVectors(P[i0], P[Math.min(n, i0 + 1)], sAt - i0);
        decal.quaternion.setFromUnitVectors(V[5].set(0, 1, 0), T[Math.min(n, i0 + 1)]);
        decal.scale.set(rr, spec.decalLen || 0.14, rr);
      }
      for (const r of rings) {
        const f = r.userData.s * n;
        const i0 = Math.floor(f), i1 = Math.min(n, i0 + 1), t = f - i0;
        r.position.lerpVectors(P[i0], P[i1], t);
        const rr = lerp(butt, tip, Math.pow(r.userData.s, 0.85));
        if (guides) {
          // guide rings stand off the blank, under it, facing along the rod
          const tt = V[6].copy(T[i1]);
          r.scale.setScalar(Math.max(0.0035, rr * 2.1));
          r.quaternion.setFromUnitVectors(V[5].set(0, 0, 1), tt);
          V[7].set(0, -1, 0).addScaledVector(tt, -tt.y).normalize();
          r.position.addScaledVector(V[7], rr * 2.6);
        } else {
          r.scale.setScalar(rr * 1.06);
          r.quaternion.setFromUnitVectors(V[5].set(0, 0, 1), T[i1]);
        }
      }
      const prevTip = V[8].copy(rod.tipPos);
      rod.tipPos.copy(P[n]);
      if (dt > 0) rod.tipVel.subVectors(rod.tipPos, prevTip).multiplyScalar(1 / dt);
      rod.reelMount.copy(rod.base).addScaledVector(rod.axis, 0.06);
      if (reel) reel.place(rod.reelMount, rod.axis, reelOnTop);
    }
  };
  if (reel) group.add(reel.group);
  rod.update(0);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  group.updateMatrixWorld(true);
  return rod;
}

/* ---------- reels ---------- */

/* Re-export the full machined left-handle reels (5.6:1 bevel drive, locomotive oscillation,
   one-way carbon drag payout, dynamic PE8 spool fill & 10 m colour sync) from reels_slimshi.js. */
export { spinningReel, conventionalReel } from './reels_slimshi.js';

/* ---------- line (verlet rope) ---------- */

/* The fishing line lives in line_slimshi.js (catenary rope of a known length, water entry,
   lying on the film, contact, eased shape). Re-exported here for the modes that import it. */
import { createLine, enhanceWetMonoLineMaterial } from './line_slimshi.js';
export { createLine };

/* A short straight fluorocarbon leader between two points (float/swivel to hook), with wet waterbead glints. */
export function createLeader(color = 0xdfe8e2, opacity = 0.55) {
  const geo = new THREE.BufferGeometry();
  const arr = new Float32Array(6);
  const arc = new Float32Array([0, 0.45]);
  geo.setAttribute('position', new THREE.BufferAttribute(arr, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aArc', new THREE.BufferAttribute(arc, 1));
  const mat = enhanceWetMonoLineMaterial(new THREE.LineBasicMaterial({ color, transparent: true, opacity }), 'subleader');
  const mesh = new THREE.Line(geo, mat);
  mesh.frustumCulled = false;
  return {
    mesh,
    set(a, b) {
      arr[0] = a.x; arr[1] = a.y; arr[2] = a.z; arr[3] = b.x; arr[4] = b.y; arr[5] = b.z;
      geo.attributes.position.needsUpdate = true;
    }
  };
}

/* ---------- 台钓 float ---------- */

export const FLOAT = { tail: 0.175, segs: 7, body: 0.082, foot: 0.078 };

const SEP_MAT = new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.38, metalness: 0.12 });
SEP_MAT.userData.shared = true;

let floatGoldRingMatCache = null;
function floatGoldRingMat() {
  if (floatGoldRingMatCache) return floatGoldRingMatCache;
  floatGoldRingMatCache = new THREE.MeshPhysicalMaterial({ color: 0xe2b244, metalness: 1.0, roughness: 0.16, clearcoat: 0.7 });
  floatGoldRingMatCache.userData.shared = true;
  return floatGoldRingMatCache;
}
let floatSeatSleeveMatCache = null;
function floatSeatSleeveMat() {
  if (floatSeatSleeveMatCache) return floatSeatSleeveMatCache;
  floatSeatSleeveMatCache = new THREE.MeshStandardMaterial({ color: 0x181a1c, roughness: 0.45 });
  floatSeatSleeveMatCache.userData.shared = true;
  return floatSeatSleeveMatCache;
}

const floatTailMatTmpl = new Map();
function floatTailMatTemplate(color, isTop) {
  const key = `${(color >>> 0).toString(16)}_${isTop ? 't' : 'b'}`;
  if (floatTailMatTmpl.has(key)) return floatTailMatTmpl.get(key);
  const m = new THREE.MeshPhysicalMaterial({
    color,
    roughness: isTop ? 0.16 : 0.20,
    clearcoat: 0.92,
    clearcoatRoughness: 0.04,
    emissive: color,
    emissiveIntensity: isTop ? 0.28 : 0.16
  });
  m.userData.shared = true;
  applyCustomMap(m, 'bumpMap', 'float_tail_fluorescent_segments_slimshi.jpg', {
    repeat: [1, 0.32],
    srgb: false,
    onApply: (mat) => { mat.bumpScale = 0.00016; }
  });
  floatTailMatTmpl.set(key, m);
  return m;
}

const floatSegGeoMemo = new Map();
function floatSegGeo(r0, r1, h, radial = 14) {
  const k = `${r0.toFixed(6)}|${r1.toFixed(6)}|${h.toFixed(5)}|${radial}`;
  if (floatSegGeoMemo.has(k)) return floatSegGeoMemo.get(k);
  const geo = new THREE.CylinderGeometry(r1, r0, h, radial);
  geo.userData.shared = true;
  floatSegGeoMemo.set(k, geo);
  return geo;
}
const floatCapGeoCache = (() => {
  const g = new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  g.userData.shared = true;
  return g;
})();

/* Stripped peacock-quill jujube-pit (孔雀羽枣核漂身) urushi lacquer & 24K gold graduation collar texture */
let floatBodyTexCache = null, floatBodyMatCache = null, floatBodyGeoCache = null;
function paintFloatBodyCanvas(x, W, H, quillImg) {
  if (quillImg && (quillImg.width || quillImg.naturalWidth)) {
    x.drawImage(quillImg, 0, 0, W, H);
    // Urushi dark-ebony lacquer taper at shoulder neck & lower foot over natural golden peacock quill fibers
    const shade = x.createLinearGradient(0, 0, 0, H);
    shade.addColorStop(0.00, 'rgba(14,9,7,0.92)');
    shade.addColorStop(0.11, 'rgba(34,14,9,0.52)');
    shade.addColorStop(0.24, 'rgba(60,22,10,0.08)');
    shade.addColorStop(0.74, 'rgba(60,22,10,0.08)');
    shade.addColorStop(0.89, 'rgba(32,13,9,0.58)');
    shade.addColorStop(1.00, 'rgba(13,9,7,0.94)');
    x.fillStyle = shade;
    x.fillRect(0, 0, W, H);
  } else {
    const gr = x.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0.00, '#100b09');
    gr.addColorStop(0.10, '#2a120d');
    gr.addColorStop(0.26, '#6f2214');
    gr.addColorStop(0.46, '#c85e24');
    gr.addColorStop(0.55, '#e2883c');
    gr.addColorStop(0.68, '#8a2f18');
    gr.addColorStop(0.88, '#28110c');
    gr.addColorStop(1.00, '#0f0a08');
    x.fillStyle = gr; x.fillRect(0, 0, W, H);
    for (let i = 0; i < 1400; i++) {
      x.fillStyle = `rgba(255,232,190,${Math.random() * 0.06})`;
      x.fillRect(Math.random() * W, H * (0.18 + Math.random() * 0.64), 1.5, 1.5);
    }
  }
  // Fine 24K gold trim collars & precision millimetre graduation ticks (金箍刻度)
  const goldBand = (yFrac, hPx) => {
    const y = Math.round(yFrac * H);
    x.fillStyle = '#140d09'; x.fillRect(0, y - 2, W, hPx + 4);
    x.fillStyle = '#e5b84b'; x.fillRect(0, y, W, hPx);
  };
  goldBand(0.08, 5);
  goldBand(0.11, 2);
  goldBand(0.36, 6);
  goldBand(0.39, 2);
  goldBand(0.90, 4);
  x.fillStyle = 'rgba(238,202,110,0.90)';
  for (let k = 0; k <= 10; k++) {
    const y = Math.round((0.43 + k * 0.032) * H);
    const major = k % 5 === 0;
    for (let s = 0; s < 4; s++) {
      const x0 = s * (W / 4) + 8;
      x.fillRect(x0, y, major ? 22 : 11, major ? 2 : 1.2);
    }
  }
  x.font = '600 18px "Fida Formal Serif", "Noto Serif SC", Georgia, serif';
  x.fillStyle = 'rgba(52,24,10,0.72)';
  x.textBaseline = 'middle';
  x.fillText('FIDA · QUILL 03', 39, Math.round(H * 0.56) + 1);
  x.fillText('FIDA · QUILL 03', 39 + W / 2, Math.round(H * 0.56) + 1);
  x.fillStyle = 'rgba(248,220,142,0.95)';
  x.fillText('FIDA · QUILL 03', 38, Math.round(H * 0.56));
  x.fillText('FIDA · QUILL 03', 38 + W / 2, Math.round(H * 0.56));
}
function floatBodyMat() {
  if (floatBodyMatCache) return floatBodyMatCache;
  const W = 256, H = 512;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d');
  paintFloatBodyCanvas(x, W, H, null);
  floatBodyTexCache = new THREE.CanvasTexture(c);
  floatBodyTexCache.colorSpace = THREE.SRGBColorSpace;
  floatBodyTexCache.anisotropy = 8;
  floatBodyTexCache.userData.shared = true;
  const m = new THREE.MeshPhysicalMaterial({
    map: floatBodyTexCache,
    roughness: 0.14,
    metalness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.025
  });
  m.userData.shared = true;
  applyCustomMap(m, 'bumpMap', 'float_peacock_quill_body_slimshi.jpg', {
    repeat: [2, 1], srgb: false,
    onApply: (mat, quillTex) => {
      mat.bumpScale = 0.00032;
      paintFloatBodyCanvas(x, W, H, quillTex.image);
      floatBodyTexCache.needsUpdate = true;
    }
  });
  floatBodyMatCache = m;
  return floatBodyMatCache;
}
function floatBodyGeo() {
  if (floatBodyGeoCache) return floatBodyGeoCache;
  const prof = [];
  const N = 40;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    // Sleek jujube-pit (枣核形) contour: crisp tapered shoulder & long hydrodynamic foot transition
    const swell = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.78)), 1.08);
    const r = swell * 0.0063 + lerp(0.00135, 0.00215, t);
    prof.push(new THREE.Vector2(r, -FLOAT.body + t * FLOAT.body));
  }
  floatBodyGeoCache = new THREE.LatheGeometry(prof, 28);
  floatBodyGeoCache.userData.shared = true;
  return floatBodyGeoCache;
}

/* float skins: the top eye is always the first colour (red on every real tail), then the two
   alternate down the tail, one colour per eye, a black ring between eyes */
export const FLOAT_SKINS = [
  { id: 'ry', zh: '荧橙黄', en: 'Fluoro vermilion / chartreuse', a: 0xff3a12, b: 0xd6f20a },
  { id: 'rg', zh: '红绿', en: 'Red / green', a: 0xff3a12, b: 0x7dff18 },
  { id: 'rw', zh: '红白', en: 'Red / white', a: 0xff3a12, b: 0xf7f4ea },
  { id: 'ro', zh: '红橙', en: 'Red / orange', a: 0xff2e0c, b: 0xff8a14 },
  { id: 'rb', zh: '红黑', en: 'Red / black', a: 0xff3a12, b: 0x141414 }
];

export function createFloat(skinId = 'ry') {
  const g = new THREE.Group();
  // y = 0 is the joint between tail and body; the tail rises above it
  const segH = FLOAT.tail / FLOAT.segs;
  // 一目一色: every segment (目) carries its own colour, alternating; top eye is ALWAYS red (skin.a)
  const skin = FLOAT_SKINS.find((s) => s.id === skinId) || FLOAT_SKINS[0];
  const RED = skin.a, SECOND = skin.b;
  const colours = Array.from({ length: FLOAT.segs }, (_, i) => ((FLOAT.segs - 1 - i) % 2 === 0 ? RED : SECOND));
  const tailMats = [];
  for (let i = 0; i < FLOAT.segs; i++) {
    const isTop = i === FLOAT.segs - 1;
    const c = colours[i % colours.length];
    const m = floatTailMatTemplate(c, isTop).clone();
    tailMats.push(m);
    const rBase0 = 0.00235 - 0.00052 * (i / FLOAT.segs);
    const rBase1 = 0.00235 - 0.00052 * ((i + 1) / FLOAT.segs);
    const r0 = isTop ? rBase0 * 1.14 : rBase0;
    const r1 = isTop ? rBase1 * 1.22 : rBase1;
    const paintH = segH * 0.78;
    const seg = new THREE.Mesh(floatSegGeo(r0, r1, paintH), m);
    seg.position.y = segH * (i + 0.5);
    g.add(seg);
    if (i < FLOAT.segs - 1) {
      const nodeR = r1 + 0.00014;
      const ring = new THREE.Mesh(floatSegGeo(nodeR, nodeR, segH * 0.22), SEP_MAT);
      ring.position.y = segH * (i + 1);
      g.add(ring);
    }
  }
  {
    const cap = new THREE.Mesh(floatCapGeoCache, tailMats[FLOAT.segs - 1] || SEP_MAT);
    cap.scale.setScalar(0.00235);
    cap.position.y = FLOAT.tail - segH * 0.05;
    g.add(cap);
  }

  const goldRingMat = floatGoldRingMat();
  const body = new THREE.Mesh(floatBodyGeo(), floatBodyMat());
  const shoulderGold = new THREE.Mesh(floatSegGeo(0.00245, 0.00285, 0.0026, 20), goldRingMat);
  shoulderGold.position.y = -0.0018;
  const waistGold = new THREE.Mesh(cachedGeo('float_waist_gold', () => new THREE.TorusGeometry(0.0078, 0.00042, 8, 24)), goldRingMat);
  waistGold.rotation.x = Math.PI / 2; waistGold.position.y = -FLOAT.body * 0.36;
  const footGold = new THREE.Mesh(floatSegGeo(0.0020, 0.00155, 0.0028, 18), goldRingMat);
  footGold.position.y = -FLOAT.body + 0.0014;
  const foot = new THREE.Mesh(floatSegGeo(0.00135, 0.00105, FLOAT.foot, 10), MAT.carbon());
  foot.position.y = -FLOAT.body - FLOAT.foot / 2;
  g.add(body, shoulderGold, waistGold, footGold, foot);

  const seatSleeve = new THREE.Mesh(floatSegGeo(0.00155, 0.00175, 0.012, 10), floatSeatSleeveMat());
  seatSleeve.position.y = -FLOAT.body - FLOAT.foot - 0.004;
  const seatSwivel = new THREE.Mesh(cachedGeo('float_seat_swivel', () => new THREE.TorusGeometry(0.0014, 0.00045, 6, 12)), goldRingMat);
  seatSwivel.position.y = -FLOAT.body - FLOAT.foot - 0.0105;
  g.add(seatSleeve, seatSwivel);
  const beadMat = spaceBeanSiliconeMat();
  for (let i = 0; i < 3; i++) {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.00135, 12, 10), beadMat);
    b.scale.set(1, 1.45, 1);
    b.position.y = -FLOAT.body - FLOAT.foot - 0.0145 - i * 0.0044;
    g.add(b);
  }
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return {
    group: g, tailMats, segH,
    setGlow(v) { tailMats.forEach((m, i) => {
      const c = new THREE.Color(colours[i % colours.length]);
      const dark = c.r + c.g + c.b < 0.4;
      const tip = i === tailMats.length - 1 ? 1.35 : 1;
      if (dark) m.emissive.setRGB(0.5, 0.45, 0.35); else m.emissive.copy(c);
      const peak = Math.max(c.r, c.g, c.b, 0.05), lum = 0.3 * c.r + 0.59 * c.g + 0.11 * c.b;
      const k = Math.min(1.25, 0.55 / Math.max(lum, 0.12)) / peak;
      m.emissiveIntensity = 0.08 + v * 0.95 * k * tip * (dark ? 0.5 : 1);
      m.color.copy(c).multiplyScalar(1 - 0.55 * v);
    }); },
    colours,
    tipLocal: new THREE.Vector3(0, FLOAT.tail, 0),
    footLocal: new THREE.Vector3(0, -FLOAT.body - FLOAT.foot, 0)
  };
}

/* ---------- hooks and weights ---------- */

const sharedGeoCache = new Map();
function cachedGeo(key, build) {
  if (sharedGeoCache.has(key)) return sharedGeoCache.get(key);
  const geo = build();
  geo.userData.shared = true;
  sharedGeoCache.set(key, geo);
  return geo;
}

export function hookMesh(size = 1, mat = null, opts = null) {
  const g = new THREE.Group();
  const withSnell = !(opts && opts.snell === false);
  // Unit forged high-carbon hook geometry (shared in VRAM, scaled by `size`)
  const tube = cachedGeo('hook_tube', () => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.0124, 0), new THREE.Vector3(0, 0.0, 0), new THREE.Vector3(0, -0.0080, 0.0012),
      new THREE.Vector3(0.0005, -0.0121, 0.0054), new THREE.Vector3(0.0008, -0.0110, 0.0099), new THREE.Vector3(0.00095, -0.0066, 0.0115),
      new THREE.Vector3(0.00055, -0.0021, 0.0101), new THREE.Vector3(-0.00010, -0.0005, 0.0088)
    ]);
    const segs = 36, rad = 8;
    const tb = new THREE.TubeGeometry(curve, segs, 0.00072, rad, false);
    const pp = tb.attributes.position, ringStride = rad + 1;
    const c = new THREE.Vector3();
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      curve.getPointAt(Math.min(1, u), c);
      // Flattened spade neck below eye (u < 0.11), laterally forged flat bend (0.24..0.72), needle spear point (> 0.76)
      const spade = u < 0.11 ? 1 + (1 - u / 0.11) * 0.42 : 1;
      const forgedBend = (u > 0.22 && u < 0.72) ? Math.sin(Math.PI * (u - 0.22) / 0.50) : 0;
      const k = u > 0.76 ? 1 - (u - 0.76) / 0.24 * 0.93 : (1 + 0.16 * forgedBend);
      const flatX = u < 0.11 ? (1 - (1 - u / 0.11) * 0.34) : (0.86 - 0.22 * forgedBend);
      const claw = u > 0.78 ? 1 - (u - 0.78) / 0.22 * 0.34 : (1 + 0.08 * forgedBend) * spade;
      for (let j = 0; j < ringStride; j++) {
        const idx = i * ringStride + j; if (idx >= pp.count) continue;
        pp.setXYZ(
          idx,
          c.x + (pp.getX(idx) - c.x) * k * flatX,
          c.y + (pp.getY(idx) - c.y) * k * spade,
          c.z + (pp.getZ(idx) - c.z) * k * claw
        );
      }
    }
    tb.computeVertexNormals();
    return tb;
  });
  const barbGeo = cachedGeo('hook_barb', () => new THREE.ConeGeometry(0.00040, 0.0026, 6));
  const eyeGeo = cachedGeo('hook_eye', () => {
    const eg = new THREE.TorusGeometry(0.00155, 0.00050, 8, 18);
    // Slightly forged flattened ringed/spade eye profile
    eg.scale(1.0, 1.08, 0.78);
    return eg;
  });
  const snellWhipGeo = cachedGeo('hook_snell_whip', () => {
    const prof = [];
    for (let i = 0; i <= 8; i++) {
      const u = i / 8;
      const rib = 1 + 0.045 * Math.sin(u * Math.PI * 7);
      const dome = Math.sin(Math.PI * u);
      const r = (0.00082 + 0.00032 * Math.pow(dome, 0.55)) * rib;
      prof.push(new THREE.Vector2(r, (u - 0.5) * 0.0036));
    }
    return new THREE.LatheGeometry(prof, 14);
  });
  const snellTrimGeo = cachedGeo('hook_snell_trim', () => new THREE.TorusGeometry(0.00102, 0.00018, 6, 14));
  const steel = mat || (withSnell ? MAT.goldHook() : MAT.blackNickelHook());
  const unit = new THREE.Group();
  const m = new THREE.Mesh(tube, steel);
  // Crisp backward micro-barb (带微倒刺针尖)
  const barb = new THREE.Mesh(barbGeo, steel);
  barb.position.set(0.00026, -0.0023, 0.0087); barb.rotation.x = Math.PI + 0.84; barb.rotation.z = 0.10;
  const eye = new THREE.Mesh(eyeGeo, steel);
  eye.position.y = 0.0138; eye.rotation.y = Math.PI / 2;
  unit.add(m, barb, eye);
  if (withSnell) {
    // Crimson silk & 24K gold whipped snell-knot collar (绑钩子线红金缠绕结)
    const whip = new THREE.Mesh(snellWhipGeo, snellRedMat());
    whip.position.y = 0.0102;
    const gTop = new THREE.Mesh(snellTrimGeo, snellGoldMat());
    gTop.rotation.x = Math.PI / 2; gTop.position.y = 0.0117;
    const gBot = new THREE.Mesh(snellTrimGeo, snellGoldMat());
    gBot.rotation.x = Math.PI / 2; gBot.position.y = 0.0087;
    unit.add(whip, gTop, gBot);
  }
  unit.scale.setScalar(size);
  g.add(unit);
  g.frustumCulled = false;
  g.traverse((o) => { o.frustumCulled = false; });
  return g;
}

export function trebleHook(size = 1, mat = null) {
  const g = new THREE.Group();
  const steel = mat || MAT.blackNickelHook();
  for (let i = 0; i < 3; i++) {
    const h = hookMesh(size, steel, { snell: false });
    h.rotation.y = (i / 3) * Math.PI * 2;
    h.rotation.z = (i - 1) * 0.035;
    g.add(h);
  }
  // Brazed central treble weld collar around the three shanks
  const collarGeo = cachedGeo('treble_collar', () => new THREE.CylinderGeometry(0.00115, 0.00105, 0.0095, 10));
  const collar = new THREE.Mesh(collarGeo, steel);
  collar.scale.setScalar(size);
  collar.position.y = 0.0055 * size;
  const weld = new THREE.Mesh(cachedGeo('treble_weld_shank', () => new THREE.CylinderGeometry(0.00088, 0.00102, 0.0120, 10)), steel);
  weld.scale.setScalar(size);
  weld.position.y = 0.0090 * size;
  const cap = new THREE.Mesh(cachedGeo('treble_weld_cap', () => new THREE.SphereGeometry(0.0012, 10, 8)), steel);
  cap.scale.setScalar(size);
  cap.position.y = 0.0135 * size;
  g.add(collar, weld, cap);
  g.frustumCulled = false;
  g.traverse((o) => { o.frustumCulled = false; });
  return g;
}

export function splitShot() {
  const g = new THREE.Group();
  // Olive-spindle rolled lead-sheet / split-shot plummet sinker with longitudinal crimp seam & brass core collars
  const leadGeo = cachedGeo('split_shot_olive', () => {
    const prof = [];
    const N = 16;
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const swell = Math.sin(Math.PI * u);
      const r = 0.00135 + 0.00155 * Math.pow(swell, 0.72);
      prof.push(new THREE.Vector2(r, (u - 0.5) * 0.019));
    }
    const lg = new THREE.LatheGeometry(prof, 18);
    const p = lg.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      const a = Math.atan2(z, x);
      // Longitudinal split-shot / rolled lead-sheet seam groove
      const seam = 1 - 0.14 * Math.exp(-Math.pow(a / 0.18, 2));
      p.setX(i, x * seam);
      p.setZ(i, z * seam);
    }
    lg.computeVertexNormals();
    return lg;
  });
  const brassCollarGeo = cachedGeo('split_shot_collar', () => new THREE.CylinderGeometry(0.00145, 0.00145, 0.0022, 14));
  const body = new THREE.Mesh(leadGeo, rolledLeadSheetMat());
  body.castShadow = true;
  const topRing = new THREE.Mesh(brassCollarGeo, snellGoldMat());
  topRing.position.y = 0.0102;
  const botRing = new THREE.Mesh(brassCollarGeo, snellGoldMat());
  botRing.position.y = -0.0102;
  g.add(body, topRing, botRing);
  return g;
}

/* ---------- lures ---------- */

function holo(color) {
  return new THREE.MeshPhysicalMaterial({
    color, roughness: 0.18, metalness: 0.55, clearcoat: 1, clearcoatRoughness: 0.05,
    iridescence: 0.9, iridescenceIOR: 1.6, iridescenceThicknessRange: [200, 600]
  });
}

let gillPlateMatCache = null;
function gillPlateMat() {
  if (gillPlateMatCache) return gillPlateMatCache;
  const m = new THREE.MeshPhysicalMaterial({
    color: 0xf7ece0,
    roughness: 0.18,
    metalness: 0.18,
    clearcoat: 1,
    clearcoatRoughness: 0.05
  });
  applyCustomMap(m, 'map', 'lure_scale_gill_plate_emboss_slimshi.jpg', {
    repeat: [1, 1], srgb: true,
    onApply: (mat) => { mat.color.setHex(0xffefd8); }
  });
  applyCustomMap(m, 'bumpMap', 'lure_scale_gill_plate_emboss_slimshi.jpg', {
    repeat: [1, 1], srgb: false,
    onApply: (mat) => { mat.bumpScale = 0.00115; }
  });
  gillPlateMatCache = m;
  return m;
}
function embossedGillPlate(rx = 0.0058, ry = 0.0074) {
  const plate = new THREE.Mesh(
    cachedGeo('lure_gill_plate', () => new THREE.SphereGeometry(1, 22, 14, 0, Math.PI * 0.84, 0.22, Math.PI * 0.62)),
    gillPlateMat()
  );
  plate.scale.set(rx, ry, rx * 0.40);
  return plate;
}

/* Holographic laser scale lure finish: composites `lure_holofoil_scale_flash_uv_slimshi.jpg` under the
   dorsal/belly airbrush and binds it as micro-scale bumpMap & iridescenceMap under thick urethane clearcoat! */
const lureSkins = new Map();
function lureSkin(key, { back, flank, belly, scales = true, stripe = null, spots = null, gill = true, foil = true, zebraGlow = false, sideNormal = false }) {
  if (lureSkins.has(key)) return lureSkins.get(key);
  const W = 512, H = 256;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');

  const paintLayers = (holoImg) => {
    const gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, belly); gr.addColorStop(0.18, belly); gr.addColorStop(0.35, flank); gr.addColorStop(0.47, back);
    gr.addColorStop(0.53, back); gr.addColorStop(0.65, flank); gr.addColorStop(0.82, belly); gr.addColorStop(1, belly);
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    // Composite `lure_holofoil_scale_flash_uv_slimshi.jpg` holographic laser foil across the flanks under clearcoat
    if (holoImg && (holoImg.width || holoImg.naturalWidth)) {
      g.save();
      g.globalCompositeOperation = 'overlay';
      g.globalAlpha = foil ? 0.78 : 0.48;
      for (let rx = 0; rx < 2; rx++) g.drawImage(holoImg, rx * (W / 2), H * 0.14, W / 2, H * 0.72);
      g.globalCompositeOperation = 'screen';
      g.globalAlpha = foil ? 0.28 : 0.14;
      for (let rx = 0; rx < 2; rx++) g.drawImage(holoImg, rx * (W / 2), H * 0.18, W / 2, H * 0.64);
      g.restore();
      // Re-blend crisp dorsal back & pearl belly edges smoothly over the holographic flank foil
      const topG = g.createLinearGradient(0, H * 0.38, 0, H * 0.62);
      topG.addColorStop(0, 'rgba(0,0,0,0)'); topG.addColorStop(0.38, back); topG.addColorStop(0.62, back); topG.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = topG; g.globalAlpha = 0.86; g.fillRect(0, H * 0.38, W, H * 0.24); g.globalAlpha = 1;
    } else {
      if (foil) for (let i = 0; i < 2500; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.14})`; g.fillRect(Math.random() * W, Math.random() * H, 2, 2); }
      if (scales) {
        const sx = 14, sy = 10;
        g.strokeStyle = 'rgba(0,0,0,0.15)'; g.lineWidth = 1.2;
        for (let y = 0; y < H; y += sy) for (let x = 0; x < W * 0.86; x += sx) {
          g.beginPath(); g.arc(x + ((y / sy) % 2) * sx * 0.5, y, sx * 0.6, -1.2, 1.2); g.stroke();
        }
      }
    }
    if (zebraGlow) {
      g.fillStyle = 'rgba(232,255,212,0.72)';
      for (let k = 0; k < 5; k++) {
        const x0 = W * (0.14 + k * 0.15);
        g.beginPath(); g.moveTo(x0, 0); g.lineTo(x0 + 22, 0); g.lineTo(x0 + 8, H * 0.32); g.lineTo(x0 - 12, H * 0.32); g.closePath(); g.fill();
        g.beginPath(); g.moveTo(x0, H); g.lineTo(x0 + 22, H); g.lineTo(x0 + 8, H * 0.68); g.lineTo(x0 - 12, H * 0.68); g.closePath(); g.fill();
      }
    }
    if (stripe) { for (const f of [0.33, 0.67]) { g.fillStyle = stripe; g.globalAlpha = 0.85; g.fillRect(0, H * f - 4, W * 0.86, 8); } g.globalAlpha = 1; }
    if (spots) for (let i = 0; i < 36; i++) { g.fillStyle = spots; g.beginPath(); g.arc((i * 37 % 100) / 100 * W * 0.8, H * (0.34 + ((i * 53 % 100) / 100) * 0.32), 3 + (i % 5), 0, 7); g.fill(); }
    if (gill) {
      g.strokeStyle = 'rgba(195,28,32,0.82)'; g.lineWidth = 4.5;
      for (const f of [0.28, 0.72]) { g.beginPath(); g.arc(W * 0.94, H * f, H * 0.12, 1.9, 4.4); g.stroke(); }
      g.strokeStyle = 'rgba(255,220,140,0.55)'; g.lineWidth = 1.6;
      for (const f of [0.28, 0.72]) { g.beginPath(); g.arc(W * 0.945, H * f, H * 0.125, 1.95, 4.35); g.stroke(); }
    }
  };

  paintLayers(null);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.userData.shared = true;
  const m = new THREE.MeshPhysicalMaterial({
    map: t,
    roughness: 0.16,
    metalness: foil ? 0.42 : 0.22,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    iridescence: foil ? 0.92 : 0.65,
    iridescenceIOR: 1.68,
    iridescenceThicknessRange: [220, 580]
  });
  if (sideNormal) {
    m.normalMap = customNormalTex('lure_holofoil_microfacet_normal_map', {
      repeat: [2, 1],
      wrapS: THREE.RepeatWrapping,
      wrapT: THREE.ClampToEdgeWrapping
    });
    m.normalScale = new THREE.Vector2(0.38, 0.38);
  }
  if (key === 'jig') {
    applyCustomMap(m, 'map', 'lure_jig_zebra_luminous_foil_slimshi.jpg', {
      repeat: [2, 1],
      srgb: true,
      onApply: (mat, zebraTex) => {
        mat.emissive.setRGB(0.22, 0.30, 0.14);
        mat.emissiveIntensity = 0.46;
        if (zebraTex && zebraTex.image) {
          paintLayers(zebraTex.image);
          t.needsUpdate = true;
        }
      }
    });
    applyCustomMap(m, 'bumpMap', 'lure_jig_zebra_luminous_foil_slimshi.jpg', {
      repeat: [2, 1],
      srgb: false,
      onApply: (mat, zebraTex) => {
        mat.bumpScale = 0.00082;
        if (zebraTex && zebraTex.image) {
          paintLayers(zebraTex.image);
          t.needsUpdate = true;
        }
      }
    });
    applyCustomMap(m, 'emissiveMap', 'lure_jig_zebra_luminous_foil_slimshi.jpg', { repeat: [2, 1], srgb: true });
  } else {
    applyOptionalCustomStem(m, 'lure_holofoil_scale_flash_uv', {
      repeat: [2, 1],
      srgb: true,
      onApply: (_mat, holoTex) => {
        if (holoTex && holoTex.image) {
          paintLayers(holoTex.image);
          t.needsUpdate = true;
        }
      }
    });
    // Bind the new holofoil scale flash under the clearcoat for scale relief, iridescence & foil composite
    applyCustomMap(m, 'bumpMap', 'lure_holofoil_scale_flash_uv_slimshi.jpg', {
      repeat: [2, 1], srgb: false,
      onApply: (mat, holoTex) => {
        mat.bumpScale = 0.00065;
        paintLayers(holoTex.image);
        t.needsUpdate = true;
      }
    });
    applyCustomMap(m, 'iridescenceMap', 'lure_holofoil_scale_flash_uv_slimshi.jpg', { repeat: [2, 1], srgb: false });
  }
  m.userData.isLureSkin = true;
  lureSkins.set(key, m);
  return m;
}
/* a turned body along z: profile [[z, r], ...] from tail to nose, squashed to w x h */
function lureBody(profile, w, h, mat) {
  const spline = new THREE.SplineCurve(profile.map(([z, r]) => new THREE.Vector2(Math.max(0.0002, r), z)));
  const geo = new THREE.LatheGeometry(spline.getPoints(48), 32);
  geo.rotateX(Math.PI / 2);
  const p = geo.attributes.position, uv = geo.attributes.uv;
  const z0 = profile[0][0], z1 = profile[profile.length - 1][0];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    p.setXYZ(i, x * w, y * h, z);
    uv.setXY(i, (z - z0) / (z1 - z0), (Math.atan2(x, -y) / Math.PI + 1) / 2);
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat); m.castShadow = true;
  return m;
}
function sculptLure(mesh, shapeFn) {
  const p = mesh.geometry.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.set(p.getX(i), p.getY(i), p.getZ(i));
    shapeFn(v);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  p.needsUpdate = true;
  mesh.geometry.computeVertexNormals();
  return mesh;
}
/* Shared 3D lure-eye materials — reused so warmup compiles once (NewProg = 0). */
const lureEyeMatCache = {
  socket: null,
  bezel: null,
  gold: null,
  iris: new Map(),
  pupil: null,
  lens: null
};
function lureEyeSocketMat() {
  if (!lureEyeMatCache.socket) {
    lureEyeMatCache.socket = new THREE.MeshStandardMaterial({ color: 0x0c0e12, roughness: 0.55, metalness: 0.35 });
    lureEyeMatCache.socket.userData.shared = true;
  }
  return lureEyeMatCache.socket;
}
function lureEyeBezelMat() {
  if (!lureEyeMatCache.bezel) {
    lureEyeMatCache.bezel = new THREE.MeshStandardMaterial({ color: 0x121416, roughness: 0.32, metalness: 0.78 });
    lureEyeMatCache.bezel.userData.shared = true;
  }
  return lureEyeMatCache.bezel;
}
function lureEyeGoldMat() {
  if (!lureEyeMatCache.gold) {
    lureEyeMatCache.gold = new THREE.MeshPhysicalMaterial({
      color: 0xf0b44a, roughness: 0.10, metalness: 1.0, clearcoat: 1.0, clearcoatRoughness: 0.04
    });
    lureEyeMatCache.gold.userData.shared = true;
  }
  return lureEyeMatCache.gold;
}
function lureEyeIrisMat(color = 0xf2a622) {
  const key = (color >>> 0).toString(16);
  if (!lureEyeMatCache.iris.has(key)) {
    const m = new THREE.MeshPhysicalMaterial({
      color, roughness: 0.10, metalness: 0.92, clearcoat: 1, clearcoatRoughness: 0.03,
      emissive: color, emissiveIntensity: 0.08
    });
    m.userData.shared = true;
    lureEyeMatCache.iris.set(key, m);
  }
  return lureEyeMatCache.iris.get(key);
}
function lureEyePupilMat() {
  if (!lureEyeMatCache.pupil) {
    lureEyeMatCache.pupil = new THREE.MeshPhysicalMaterial({
      color: 0x050507, roughness: 0.03, metalness: 0.18, clearcoat: 1, clearcoatRoughness: 0.02
    });
    lureEyeMatCache.pupil.userData.shared = true;
  }
  return lureEyeMatCache.pupil;
}
function lureEyeLensMat() {
  if (!lureEyeMatCache.lens) {
    lureEyeMatCache.lens = new THREE.MeshPhysicalMaterial({
      color: 0xfffaf0,
      transparent: true,
      opacity: 0.26,
      roughness: 0.01,
      clearcoat: 1,
      clearcoatRoughness: 0.01,
      transmission: 0.52,
      thickness: 0.0012,
      ior: 1.56
    });
    lureEyeMatCache.lens.userData.shared = true;
  }
  return lureEyeMatCache.lens;
}

/* 3D layered biomimetic lure eye: dark socket well + metallic gold/amber iris ring
   + glossy convex jet-black pupil dome + clear cornea. Shared mats/geos, no Z-fight. */
export function lureEye(r, color = 0xf2a622) {
  const g = new THREE.Group();
  const socketGeo = cachedGeo('eye_socket_disk', () => new THREE.CircleGeometry(1.12, 20));
  const bezelGeo = cachedGeo('eye_bezel', () => new THREE.TorusGeometry(1, 0.13, 6, 18));
  const ringGeo = cachedGeo('eye_gold_ring', () => new THREE.TorusGeometry(0.84, 0.10, 6, 18));
  const irisGeo = cachedGeo('eye_iris', () => new THREE.SphereGeometry(1, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2.15));
  const pupilGeo = cachedGeo('eye_pupil', () => new THREE.SphereGeometry(0.54, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2.15));
  const lensGeo = cachedGeo('eye_lens', () => new THREE.SphereGeometry(1.10, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2.05));

  const socket = new THREE.Mesh(socketGeo, lureEyeSocketMat());
  socket.rotation.x = -Math.PI / 2;
  socket.scale.setScalar(r);
  socket.position.y = -r * 0.04;
  socket.renderOrder = 1;
  const bezel = new THREE.Mesh(bezelGeo, lureEyeBezelMat());
  bezel.rotation.x = Math.PI / 2;
  bezel.scale.setScalar(r * 0.96);
  bezel.position.y = r * 0.01;
  bezel.renderOrder = 2;
  const goldRing = new THREE.Mesh(ringGeo, lureEyeGoldMat());
  goldRing.rotation.x = Math.PI / 2;
  goldRing.scale.setScalar(r * 0.98);
  goldRing.position.y = r * 0.04;
  goldRing.renderOrder = 3;
  const iris = new THREE.Mesh(irisGeo, lureEyeIrisMat(color));
  iris.scale.setScalar(r);
  iris.position.y = r * 0.08;
  iris.renderOrder = 4;
  const pupil = new THREE.Mesh(pupilGeo, lureEyePupilMat());
  pupil.scale.set(r * 0.88, r * 1.08, r * 0.88);
  pupil.position.set(0, r * 0.42, 0);
  pupil.renderOrder = 5;
  const lens = new THREE.Mesh(lensGeo, lureEyeLensMat());
  lens.scale.setScalar(r);
  lens.position.y = r * 0.14;
  lens.renderOrder = 6;
  g.add(socket, bezel, goldRing, iris, pupil, lens);
  g.renderOrder = 4;
  return g;
}
/* Stainless double-turn flattened split ring (不锈钢双圈路亚环) */
export function splitRing(r = 0.0028) {
  const geo = cachedGeo('double_split_ring', () => {
    const pts = [];
    const N = 44, turns = 1.92;
    for (let i = 0; i <= N; i++) {
      const u = i / N, a = u * Math.PI * 2 * turns;
      const xOff = (u - 0.5) * 0.24;
      const flat = 0.78 + 0.12 * Math.cos(a * 2);
      pts.push(new THREE.Vector3(xOff, Math.cos(a) * flat, Math.sin(a)));
    }
    const tb = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.135, 6, false);
    tb.scale(0.82, 1, 0.90);
    return tb;
  });
  const m = new THREE.Mesh(geo, MAT.chrome());
  m.scale.setScalar(r);
  return m;
}
/* Machined stainless 8-shape barrel swivel (8字转环 / barrel swivel) */
export function barrelSwivel(len = 0.0060) {
  const g = new THREE.Group();
  const steel = MAT.chrome();
  const barrel = new THREE.Mesh(
    cachedGeo('lure_barrel_swivel_body', () => {
      const prof = [
        new THREE.Vector2(0.00044, -0.0026),
        new THREE.Vector2(0.00122, -0.0021),
        new THREE.Vector2(0.00145, -0.0010),
        new THREE.Vector2(0.00145, 0.0010),
        new THREE.Vector2(0.00122, 0.0021),
        new THREE.Vector2(0.00044, 0.0026)
      ];
      return new THREE.LatheGeometry(prof, 18);
    }),
    barrelSwivelBodyMat()
  );
  const stemGeo = cachedGeo('lure_barrel_swivel_stem', () => new THREE.CylinderGeometry(0.00030, 0.00030, 0.0058, 8));
  for (const sd of [-1, 1]) {
    const stem = new THREE.Mesh(stemGeo, steel);
    stem.position.y = sd * 0.0042;
    g.add(stem);
    const eye = new THREE.Mesh(cachedGeo('lure_barrel_swivel_eye', () => new THREE.TorusGeometry(0.00125, 0.00030, 6, 14)), steel);
    eye.position.y = sd * 0.0073;
    eye.rotation.x = Math.PI / 2;
    g.add(eye);
  }
  g.add(barrel);
  g.scale.setScalar(len / 0.0060);
  return g;
}
/* Stainless spring-wire Cross-Lock Snap (不锈钢路亚加强交叉锁扣别针):
   origin (0, 0, 0) = wider rear lure-clip bend; (0, 0, len) = narrow front line-tie apex (tieLocal). */
export function crossLockSnap(len = 0.0068) {
  const geo = cachedGeo('cross_lock_snap', () => {
    const pts = [
      // Start at mid-waist wrap, sweep forward along -x to narrow front line-tie U-bend at z = 1.0
      new THREE.Vector3(0.09, 0.03, 0.44),
      new THREE.Vector3(-0.08, 0.02, 0.56),
      new THREE.Vector3(-0.11, 0.0, 0.88),
      new THREE.Vector3(0.0, 0.0, 1.00),
      new THREE.Vector3(0.11, 0.0, 0.88),
      // Sweep back along +x, flaring into the wider rounded rear lure-clip loop at z = 0.0
      new THREE.Vector3(0.14, -0.01, 0.52),
      new THREE.Vector3(0.20, 0.0, 0.18),
      new THREE.Vector3(0.0, 0.0, 0.0),
      new THREE.Vector3(-0.20, 0.0, 0.18),
      // Return leg & signature Cross-Lock dual-latch crossover hook across the waist
      new THREE.Vector3(-0.14, 0.01, 0.50),
      new THREE.Vector3(0.16, 0.045, 0.54),
      new THREE.Vector3(0.15, -0.035, 0.50)
    ];
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.052, 6, false);
  });
  const m = new THREE.Mesh(geo, MAT.chrome());
  m.scale.setScalar(len);
  return m;
}

/* a treble on a double split ring, hanging from a belly eyelet */
function hangingTreble(size, hookMat = null) {
  const g = new THREE.Group();
  const eyeLoop = new THREE.Mesh(cachedGeo('lure_eyelet', () => new THREE.TorusGeometry(0.0018, 0.00045, 6, 14)), MAT.chrome());
  eyeLoop.scale.setScalar(size);
  eyeLoop.rotation.y = Math.PI / 2;
  const ring = splitRing(0.0027 * size); ring.position.y = -0.0027 * size;
  const t = trebleHook(size, hookMat); t.position.y = -0.0054 * size - 0.0136 * size;
  g.add(eyeLoop, ring, t);
  return g;
}
function siliconeSkirt(radius = 0.0026, len = 0.028, strands = 22) {
  const g = new THREE.Group();
  const mats = [
    new THREE.MeshPhysicalMaterial({ color: 0xc62a20, roughness: 0.74, clearcoat: 0.38, side: THREE.DoubleSide }),
    new THREE.MeshPhysicalMaterial({ color: 0xf2ece2, roughness: 0.76, clearcoat: 0.35, side: THREE.DoubleSide }),
    new THREE.MeshPhysicalMaterial({ color: 0xe2b84a, roughness: 0.72, clearcoat: 0.42, side: THREE.DoubleSide })
  ];
  for (let layer = 0; layer < 2; layer++) {
    for (let i = 0; i < strands; i++) {
      const a = (i / strands) * Math.PI * 2 + layer * 0.11;
      const l = len * (0.82 + (i % 5) * 0.06 + layer * 0.08);
      const strand = new THREE.Mesh(new THREE.PlaneGeometry(0.0012 + (i % 3) * 0.00018, l, 1, 5), mats[(i + layer) % mats.length]);
      strand.position.set(Math.cos(a) * radius, Math.sin(a) * radius, -l * (0.26 + layer * 0.04));
      strand.rotation.set(Math.PI / 2 + Math.sin(a) * 0.16, Math.cos(a) * 0.18, a);
      g.add(strand);
    }
  }
  return g;
}

let divingLipGeoCache = null;
let divingLipMatCache = null;
function divingLipGeo() {
  if (divingLipGeoCache) return divingLipGeoCache;
  const lipShape = new THREE.Shape();
  lipShape.moveTo(-0.0068, 0);
  lipShape.lineTo(0.0068, 0);
  lipShape.quadraticCurveTo(0.0092, 0.0132, 0.0051, 0.0194);
  lipShape.quadraticCurveTo(0, 0.0220, -0.0051, 0.0194);
  lipShape.quadraticCurveTo(-0.0092, 0.0132, -0.0068, 0);
  divingLipGeoCache = new THREE.ExtrudeGeometry(lipShape, {
    depth: 0.00118,
    bevelEnabled: true,
    bevelThickness: 0.00044,
    bevelSize: 0.00040,
    bevelSegments: 3
  });
  divingLipGeoCache.userData.shared = true;
  return divingLipGeoCache;
}
function divingLipMat() {
  if (divingLipMatCache) return divingLipMatCache;
  divingLipMatCache = new THREE.MeshPhysicalMaterial({
    color: 0xf4f8fa,
    transparent: true,
    opacity: 0.50,
    roughness: 0.02,
    clearcoat: 1,
    clearcoatRoughness: 0.01,
    transmission: 0.86,
    thickness: 0.007,
    ior: 1.58,
    attenuationColor: new THREE.Color(0xd4eef8),
    attenuationDistance: 0.15,
    iridescence: 0.22,
    iridescenceIOR: 1.42
  });
  divingLipMatCache.userData.shared = true;
  return divingLipMatCache;
}

export function createLure(kind) {
  const g = new THREE.Group();
  let actionPart = null, update = null, tieVec = [0, 0, 0.03];
  if (kind === 'minnow') {
    // Holographic Ayu/Sardine jerkbait minnow: `lure_holo_scale_slimshi.jpg` flank under clearcoat, clear diving lip,
    // 3D amber eyes, nose Cross-Lock Snap, crimson blood-red strike-trigger belly treble & mirror-chrome tail treble
    const skin = lureSkin('minnow', { back: '#163548', flank: '#b8d2de', belly: '#f6f4ec', stripe: 'rgba(238,208,118,0.45)', foil: true, sideNormal: true });
    const body = lureBody([[-0.04, 0.001], [-0.036, 0.0045], [-0.024, 0.0075], [-0.004, 0.0098], [0.014, 0.0102], [0.03, 0.0088], [0.038, 0.0065], [0.043, 0.0032], [0.045, 0.0005]], 0.78, 1.18, skin);
    sculptLure(body, (v) => {
      const u = clamp((v.z + 0.040) / 0.085, 0, 1);
      const bodyFull = Math.sin(Math.PI * clamp((u - 0.06) / 0.88, 0, 1));
      const shoulder = Math.exp(-Math.pow((u - 0.70) / 0.16, 2));
      const tail = Math.exp(-Math.pow((u - 0.18) / 0.13, 2));
      const cheek = Math.exp(-Math.pow((u - 0.78) / 0.08, 2));
      v.x *= 0.66 + 0.22 * bodyFull + 0.10 * shoulder;
      if (v.y > 0) v.y *= 1.02 + 0.26 * bodyFull + 0.08 * shoulder;
      else v.y *= 1.08 + 0.34 * bodyFull;
      v.y -= (0.0010 + 0.0018 * bodyFull) * (1 - Math.min(1, Math.abs(v.x) / 0.007));
      v.x *= 1 + cheek * Math.max(0, -v.y) * 9;
      v.x *= 1 - tail * 0.26;
      if (v.z > 0.032) v.y += 0.0012 * (v.z - 0.032) / 0.013;
    });
    const lip = new THREE.Mesh(divingLipGeo(), divingLipMat());
    lip.rotation.x = Math.PI / 2 + 0.62; lip.position.set(0, -0.0062, 0.0388);
    const lipRib = new THREE.Mesh(cachedGeo('lure_lip_rib', () => new THREE.BoxGeometry(0.0010, 0.0152, 0.0010)), divingLipMat());
    lipRib.position.set(0, 0.0088, 0.00055);
    lip.add(lipRib);
    for (const sd of [-1, 1]) {
      const brace = new THREE.Mesh(cachedGeo('lure_lip_brace', () => new THREE.BoxGeometry(0.0007, 0.0118, 0.0007)), divingLipMat());
      brace.position.set(sd * 0.0039, 0.0080, 0.00045);
      brace.rotation.z = sd * 0.18;
      lip.add(brace);
    }
    const lipPivot = new THREE.Mesh(cachedGeo('lure_lip_pivot', () => new THREE.CylinderGeometry(0.00055, 0.00055, 0.0048, 8)), MAT.chrome());
    lipPivot.rotation.z = Math.PI / 2;
    lipPivot.position.set(0, 0.0004, 0.0002);
    lip.add(lipPivot);
    const noseEye = new THREE.Mesh(cachedGeo('lure_eyelet', () => new THREE.TorusGeometry(0.0018, 0.00045, 6, 14)), MAT.chrome());
    noseEye.position.set(0, -0.0042, 0.0475); noseEye.rotation.y = Math.PI / 2;
    const tie = splitRing(0.0020); tie.position.set(0, -0.0044, 0.0496); tie.rotation.y = Math.PI / 2;
    const swivel = barrelSwivel(0.0062); swivel.position.set(0, -0.0044, 0.0556);
    const snap = crossLockSnap(0.0066); snap.position.set(0, -0.0044, 0.0626);
    tieVec = [0, -0.0044, 0.0692];
    for (const sd of [-1, 1]) {
      const e = lureEye(0.0034, 0xf2a622);
      e.position.set(sd * 0.00815, 0.0017, 0.0314);
      e.rotation.set(-0.10, sd * Math.PI / 2, sd * 0.06);
      g.add(e);
    }
    for (const sd of [-1, 1]) {
      const gill = embossedGillPlate(0.0059, 0.0078);
      gill.rotation.set(0, sd > 0 ? Math.PI / 2 : -Math.PI / 2, sd * 0.12);
      gill.position.set(sd * 0.0062, -0.0004, 0.022);
      g.add(gill);
    }
    const t1 = hangingTreble(0.75, MAT.bloodRed()); t1.position.set(0, -0.0108, 0.01);
    const t2 = hangingTreble(0.75); t2.position.set(0, -0.0032, -0.038);
    const dorsal = new THREE.Mesh(new THREE.CylinderGeometry(0.00042, 0.00030, 0.022, 5), MAT.chrome());
    dorsal.rotation.z = Math.PI / 2;
    dorsal.position.set(0, 0.0092, -0.002);
    dorsal.rotation.x = 0.08;
    const bellyKeel = new THREE.Mesh(new THREE.CylinderGeometry(0.00038, 0.00030, 0.026, 5), MAT.chrome());
    bellyKeel.rotation.z = Math.PI / 2;
    bellyKeel.position.set(0, -0.0096, 0.001);
    g.add(body, lip, noseEye, tie, swivel, snap, t1, t2, dorsal, bellyKeel);
    let flow = 0;
    update = (dt, t, wob, hydro = null) => {
      const waterSpd = hydro && hydro.waterSpeed != null ? hydro.waterSpeed : wob;
      const falling = !!(hydro && hydro.falling);
      const onBottom = !!(hydro && hydro.onBottom);
      const drive = onBottom ? 0 : Math.min(1.2, Math.max(0, waterSpd) * (falling ? 0.9 : 1.55));
      flow = damp(flow, drive, falling ? 8 : 11, Math.min(dt || 0.016, 0.1));
      const hang = onBottom ? 1 : (falling ? 0.58 : 1 - Math.min(1, flow));
      // Retrieve: trebles sweep back under pressure from the bill-driven body roll; on pause they
      // pendulum under the body and settle into a suspending hover instead of freezing mid-wobble.
      t1.rotation.x = flow * 0.64 + hang * 0.18 + Math.sin(t * 20.5) * 0.14 * flow + Math.sin(t * 3.1) * 0.028 * hang;
      t1.rotation.z = Math.sin(t * 16.8 + 0.5) * 0.24 * flow;
      t1.rotation.y = Math.sin(t * 13.5) * 0.16 * flow;
      t2.rotation.x = 0.10 + flow * 1.02 + hang * 0.22 + Math.sin(t * 22.0 + 1.2) * 0.18 * flow + Math.sin(t * 2.8 + 1) * 0.03 * hang;
      t2.rotation.z = Math.sin(t * 16.8 + 2.1) * 0.30 * flow;
      t2.rotation.y = Math.cos(t * 14.9) * 0.20 * flow;
    };
  } else if (kind === 'popper') {
    // Topwater holographic shad/frog popper: crimson concave spitting cup, Cross-Lock Snap, feathered + tinsel tail treble
    const skin = lureSkin('popper', { back: '#204628', flank: '#dcc878', belly: '#f6eed2', foil: true, spots: 'rgba(32,38,18,0.68)', sideNormal: true });
    const body = lureBody([[-0.03, 0.0015], [-0.026, 0.0055], [-0.012, 0.0085], [0.008, 0.0105], [0.022, 0.0112], [0.026, 0.0112]], 1, 1, skin);
    sculptLure(body, (v) => {
      const u = clamp((v.z + 0.03) / 0.056, 0, 1);
      const full = Math.sin(Math.PI * u);
      v.x *= 0.72 + 0.22 * full;
      v.y *= (v.y > 0 ? 0.95 + 0.26 * full : 1.05 + 0.18 * full);
      v.y -= 0.0012 * (1 - Math.min(1, Math.abs(v.x) / 0.01));
      if (u < 0.22) v.x *= 0.84;
      if (u > 0.72) v.y += 0.0011 * (u - 0.72) / 0.28;
    });
    const cupMat = new THREE.MeshPhysicalMaterial({ color: 0xc8261c, side: THREE.DoubleSide, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.03 });
    applyCustomMap(cupMat, 'map', 'lure_popper_cup_crimson_gill_slimshi.jpg', {
      repeat: [1, 1], srgb: true,
      onApply: (mat) => { mat.color.setHex(0xffddd0); }
    });
    applyCustomMap(cupMat, 'bumpMap', 'lure_popper_cup_crimson_gill_slimshi.jpg', {
      repeat: [1, 1], srgb: false,
      onApply: (mat) => { mat.bumpScale = 0.0012; }
    });
    const cup = new THREE.Mesh(new THREE.SphereGeometry(0.0104, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2.8), cupMat);
    cup.rotation.x = -Math.PI / 2; cup.position.z = 0.0318; cup.scale.set(1.06, 1, 0.72);
    const cupRim = new THREE.Mesh(new THREE.TorusGeometry(0.0104, 0.0010, 8, 28), MAT.chrome());
    cupRim.rotation.x = Math.PI / 2;
    cupRim.position.z = 0.0312;
    const noseEye = new THREE.Mesh(cachedGeo('lure_eyelet', () => new THREE.TorusGeometry(0.0018, 0.00045, 6, 14)), MAT.chrome());
    noseEye.position.set(0, -0.002, 0.0308); noseEye.rotation.y = Math.PI / 2;
    const tie = splitRing(0.0020); tie.position.set(0, -0.002, 0.0326); tie.rotation.y = Math.PI / 2;
    const swivel = barrelSwivel(0.0058); swivel.position.set(0, -0.002, 0.0382);
    const snap = crossLockSnap(0.0064); snap.position.set(0, -0.002, 0.0442);
    tieVec = [0, -0.002, 0.0506];
    for (const sd of [-1, 1]) { const e = lureEye(0.0035, 0xf4a824); e.position.set(sd * 0.0094, 0.003, 0.018); e.rotation.z = -sd * Math.PI / 2; g.add(e); }
    const t1 = hangingTreble(0.75); t1.position.set(0, -0.0105, 0.005);
    const tail = new THREE.Group(); tail.position.z = -0.032;
    const tailRing = splitRing(0.0021); tailRing.rotation.x = Math.PI / 2; tail.add(tailRing);
    const tr = trebleHook(0.75); tr.rotation.x = Math.PI / 2; tr.position.z = -0.002; tail.add(tr);
    const hackleMap = customCutoutAlphaTex('lure_feathered_tail_hackle_cutout', {
      size: 512,
      low: 10,
      high: 44,
      chromaWeight: 0.58,
      clampEdge: true
    });
    const fm = new THREE.MeshStandardMaterial({
      map: hackleMap,
      alphaMap: hackleMap,
      color: 0xf6f3ea,
      side: THREE.DoubleSide,
      roughness: 0.9,
      transparent: true,
      alphaTest: 0.12,
      depthWrite: false
    });
    const flashM = MAT.gold();
    for (let i = 0; i < 4; i++) {
      const f = new THREE.Mesh(new THREE.PlaneGeometry(0.020, 0.024, 1, 3), fm);
      const a = (i / 4) * Math.PI * 2;
      f.position.set(Math.cos(a) * 0.0016, Math.sin(a) * 0.0016, -0.0135);
      f.rotation.set(Math.PI / 2 + Math.sin(a) * 0.10, Math.cos(a) * 0.12, a * 0.5);
      tail.add(f);
      const fl = new THREE.Mesh(new THREE.CylinderGeometry(0.00014, 0.00014, 0.028, 4), flashM);
      fl.rotation.set(Math.PI / 2 + Math.sin(a) * 0.1, 0, Math.cos(a) * 0.1);
      fl.position.set(Math.cos(a) * 0.0018, Math.sin(a) * 0.0018, -0.015);
      tail.add(fl);
    }
    g.add(body, cup, cupRim, noseEye, tie, swivel, snap, t1, tail);
    let flow = 0;
    update = (dt, t, wob) => {
      const w = clamp(Number(wob) || 0, 0, 1.4);
      flow = damp(flow, Math.min(1.1, w), 10, Math.min(dt || 0.016, 0.1));
      t1.rotation.x = flow * 0.52 + Math.sin(t * 14) * 0.14 * flow;
      t1.rotation.z = Math.sin(t * 11) * 0.20 * flow;
      tail.rotation.x = -(1 - Math.min(1, flow)) * 0.28 + Math.sin(t * 12) * 0.10 * flow;
      tail.rotation.y = Math.sin(t * 9) * 0.25 * (0.25 + flow);
    };
  } else if (kind === 'spinner') {
    const brass = new THREE.MeshStandardMaterial({ color: 0xd8b040, metalness: 0.92, roughness: 0.22 });
    const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.00055, 0.00055, 0.06, 6), MAT.chrome());
    wire.rotation.x = Math.PI / 2; wire.position.z = 0.004;
    const eyeLoop = new THREE.Mesh(cachedGeo('lure_eyelet', () => new THREE.TorusGeometry(0.0018, 0.00045, 6, 14)), MAT.chrome());
    eyeLoop.position.z = 0.0348; eyeLoop.rotation.y = Math.PI / 2;
    const swivel = barrelSwivel(0.0058); swivel.position.z = 0.0420;
    const snap = crossLockSnap(0.0064); snap.position.set(0, 0, 0.0486);
    tieVec = [0, 0, 0.0550];
    const beads = [0.015, 0.011, 0.007].map((z, i) => { const b = new THREE.Mesh(new THREE.SphereGeometry(0.0022 - i * 0.0002, 10, 8), i ? brass : new THREE.MeshStandardMaterial({ color: 0xc02a20, roughness: 0.3 })); b.position.z = z; return b; });
    const bodyB = lureBody([[-0.012, 0.0008], [-0.009, 0.0038], [0.0, 0.0048], [0.004, 0.0038], [0.006, 0.0012]], 1, 1, brass);
    const bladeGeo = new THREE.SphereGeometry(0.014, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.32);
    bladeGeo.scale(0.55, 0.25, 1);
    const blade = new THREE.Mesh(bladeGeo, MAT.hammeredBlade());
    blade.rotation.x = Math.PI / 2; blade.position.set(0, 0.006, 0.0);
    const bladeArm = new THREE.Group(); bladeArm.position.z = 0.02; const piv = new THREE.Group(); piv.position.z = -0.008; piv.add(blade); bladeArm.add(piv);
    const clevis = new THREE.Mesh(new THREE.TorusGeometry(0.0024, 0.00032, 6, 14, Math.PI), MAT.chrome());
    clevis.rotation.set(0, Math.PI / 2, Math.PI / 2);
    clevis.position.set(0, 0.0025, -0.006);
    bladeArm.add(clevis);
    // Articulated tail treble & crimson hackle skirt on a rear wire loop + split ring
    const rearEye = new THREE.Mesh(cachedGeo('lure_eyelet', () => new THREE.TorusGeometry(0.0018, 0.00045, 6, 14)), MAT.chrome());
    rearEye.scale.setScalar(0.85); rearEye.position.z = -0.0265; rearEye.rotation.y = Math.PI / 2;
    const tailRig = new THREE.Group(); tailRig.position.z = -0.0278;
    const tailRing = splitRing(0.0018); tailRing.rotation.x = Math.PI / 2; tailRig.add(tailRing);
    const tr = trebleHook(0.8, MAT.goldHook()); tr.rotation.x = Math.PI / 2; tr.position.z = -0.0022; tailRig.add(tr);
    const dress = new THREE.Mesh(new THREE.ConeGeometry(0.006, 0.02, 10, 3, true), new THREE.MeshStandardMaterial({ color: 0xc8402a, side: THREE.DoubleSide, roughness: 1 }));
    dress.rotation.x = -Math.PI / 2; dress.position.z = -0.003; tailRig.add(dress);
    const skirtMap = customCutoutAlphaTex('lure_silicone_skirt_chartreuse_cutout', {
      size: 512,
      low: 10,
      high: 44,
      chromaWeight: 0.58,
      clampEdge: true
    });
    const skirt = new THREE.Group();
    const skirtMat = new THREE.MeshStandardMaterial({
      map: skirtMap,
      alphaMap: skirtMap,
      color: 0xe8f472,
      side: THREE.DoubleSide,
      roughness: 0.82,
      transparent: true,
      alphaTest: 0.12,
      depthWrite: false
    });
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const card = new THREE.Mesh(new THREE.PlaneGeometry(0.022, 0.020, 1, 3), skirtMat);
      card.position.set(Math.cos(a) * 0.0025, Math.sin(a) * 0.0025, -0.010);
      card.rotation.set(Math.PI / 2 + Math.sin(a) * 0.12, 0, a);
      skirt.add(card);
    }
    skirt.position.z = -0.0054;
    tailRig.add(skirt);
    g.add(wire, eyeLoop, swivel, snap, ...beads, bodyB, bladeArm, rearEye, tailRig);
    actionPart = bladeArm;
    let flow = 0, bladeOmega = 0, bladeSpin = 0;
    update = (dt, t, wob, hydro = null) => {
      const waterSpd = hydro && hydro.waterSpeed != null ? hydro.waterSpeed : wob;
      const bodySpd = hydro && hydro.speed != null ? hydro.speed : waterSpd;
      const falling = !!(hydro && hydro.falling);
      const onBottom = !!(hydro && hydro.onBottom);
      const drive = onBottom ? 0 : clamp(Math.max(0, waterSpd) * (falling ? 0.7 : 1.45), 0, 1.35);
      const flutter = onBottom ? 0 : (falling ? clamp(0.28 + bodySpd * 0.75, 0.22, 0.88) : 0);
      flow = damp(flow, Math.max(drive, flutter * 0.55), falling ? 6 : 12, Math.min(dt || 0.016, 0.1));
      const targetOmega = onBottom ? 0 : (drive > 0.06 ? (68 + 42 * drive) * Math.max(0, waterSpd) : flutter * 18);
      bladeOmega = damp(bladeOmega, targetOmega, onBottom ? 20 : (falling ? 5.5 : 14), Math.min(dt || 0.016, 0.1));
      bladeSpin += bladeOmega * dt;
      // Water flow drives the blade around the swivel axis; it helicopters on the fall and
      // stops cleanly once the wire settles on bottom.
      piv.rotation.z = bladeSpin;
      piv.rotation.x = -0.10 - 0.34 * flow + Math.sin(t * (falling ? 7.5 : 18.5)) * 0.06 * flow;
      tailRig.rotation.x = -0.18 - (1 - Math.min(1, flow)) * 0.32 + Math.sin(t * (falling ? 6.0 : 23.5)) * 0.12 * flow;
      tailRig.rotation.y = Math.sin(t * 19.2) * 0.22 * flow;
      tailRig.rotation.z = Math.cos(t * 21.0) * 0.18 * flow;
    };
  } else if (kind === 'softbait') {
    const plastic = new THREE.MeshPhysicalMaterial({ color: 0x6aa85a, roughness: 0.45, sheen: 0.6, sheenColor: new THREE.Color(0xb0f090), transmission: 0.15, thickness: 0.01, clearcoat: 0.4 });
    applyOptionalCustomStem(plastic, 'lure_softplastic_ribbed_grub', { repeat: [1.6, 4.4], srgb: true });
    const prof = [];
    for (let i = 0; i <= 24; i++) {
      const z = -0.03 + i * 0.0026;
      const env = Math.sin(Math.min(1, (i + 2) / 22) * Math.PI * 0.95) * 0.0068;
      prof.push([z, Math.max(0.0012, env * (i < 6 ? 0.45 + i * 0.09 : 1) * (1 + (i % 2 ? 0.06 : 0)))]);
    }
    const body = lureBody(prof, 0.8, 1, plastic);
    for (let i = 0; i < 9; i++) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(0.0052 - i * 0.00028, 0.00046, 6, 18), plastic);
      rib.rotation.x = Math.PI / 2;
      rib.position.z = 0.026 - i * 0.0062;
      g.add(rib);
    }
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.0062, 16, 12), oxidizedLeadMat());
    head.position.z = 0.036;
    // Stainless 60° jighead line-tie eyelet + Cross-Lock Snap
    const jigEye = new THREE.Mesh(cachedGeo('lure_eyelet', () => new THREE.TorusGeometry(0.0018, 0.00045, 6, 14)), MAT.chrome());
    jigEye.position.set(0, 0.0054, 0.0382); jigEye.rotation.y = Math.PI / 2;
    const snap = crossLockSnap(0.0064);
    snap.position.set(0, 0.0064, 0.0388);
    snap.rotation.x = -0.46;
    tieVec = [0, 0.0064 + Math.sin(0.46) * 0.0064, 0.0388 + Math.cos(0.46) * 0.0064];
    for (const sd of [-1, 1]) { const e = lureEye(0.0025, 0xf2a622); e.position.set(sd * 0.0055, 0.001, 0.037); e.rotation.z = -sd * Math.PI / 2; g.add(e); }
    const tailPivot = new THREE.Group(); tailPivot.position.z = -0.031;
    const grubCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.004, -0.002, -0.010),
      new THREE.Vector3(0.012, 0.004, -0.020),
      new THREE.Vector3(0.006, 0.012, -0.026),
      new THREE.Vector3(-0.004, 0.008, -0.032)
    ]);
    const grubTail = new THREE.Mesh(new THREE.TubeGeometry(grubCurve, 30, 0.0017, 8, false), plastic);
    tailPivot.add(grubTail);
    const tailPaddle = new THREE.Mesh(new THREE.CylinderGeometry(0.0064, 0.0064, 0.0022, 18), plastic);
    tailPaddle.scale.set(1, 1, 0.70); tailPaddle.rotation.z = Math.PI / 2; tailPaddle.position.set(-0.004, 0.008, -0.0325);
    tailPivot.add(tailPaddle);
    const h = new THREE.Group(); const hk = hookMesh(1.5, MAT.blackNickelHook()); hk.rotation.x = -Math.PI / 2; h.add(hk);
    h.rotation.y = Math.PI; h.position.set(0, -0.0005, 0.018);
    g.add(body, head, jigEye, snap, tailPivot, h);
    update = (dt, t, wob) => { tailPivot.rotation.y = Math.sin(t * 22) * 0.55 * Math.min(1, (Number(wob) || 0) * 1.5); };
  } else if (kind === 'jig') {
    // Sea slow-pitch holographic metal jig: `lure_holo_scale_slimshi.jpg` laser sardine finish + zebra glow belly,
    // 3D amber eye, stainless double split ring, and twin Kevlar assist hooks with gold Krystal-flash tinsel (金葱闪丝双助钩)!
    const skin = lureSkin('jig', { back: '#1444a8', flank: '#c8daf2', belly: '#f4f8f6', scales: true, stripe: 'rgba(255,105,165,0.45)', gill: true, foil: true, zebraGlow: true });
    const body = lureBody([[-0.052, 0.0018], [-0.042, 0.0066], [-0.016, 0.0098], [0.014, 0.0102], [0.040, 0.0068], [0.052, 0.0018]], 0.38, 1.05, skin);
    const glow = lureBody([[-0.034, 0.0010], [-0.022, 0.0038], [0.0, 0.0046], [0.014, 0.0032], [0.022, 0.001]], 0.28, 0.55, new THREE.MeshStandardMaterial({ color: 0xe8f8d0, emissive: 0xb8f490, emissiveIntensity: 0.65 }));
    glow.position.y = -0.0052;
    for (const sd of [-1, 1]) { const e = lureEye(0.0034, 0xf6ae28); e.position.set(sd * 0.0032, 0.0022, 0.036); e.rotation.z = -sd * Math.PI / 2; g.add(e); }
    const noseEye = new THREE.Mesh(cachedGeo('jig_nose_eye', () => new THREE.TorusGeometry(0.0024, 0.0006, 6, 16)), MAT.chrome());
    noseEye.position.z = 0.0535; noseEye.rotation.y = Math.PI / 2;
    const solidRing = new THREE.Mesh(cachedGeo('jig_solid_ring', () => new THREE.TorusGeometry(0.0030, 0.00072, 8, 18)), MAT.chrome());
    solidRing.position.set(0, 0, 0.0565);
    const sRing = splitRing(0.0032); sRing.position.set(0, 0, 0.055); sRing.rotation.y = Math.PI / 2;
    tieVec = [0, 0, 0.056];

    const assistGroup = new THREE.Group();
    const cordMat = new THREE.MeshStandardMaterial({ color: 0xd83226, roughness: 0.72 });
    const whipMat = snellRedMat();
    const goldFlashMat = new THREE.MeshPhysicalMaterial({ color: 0xffd24a, metalness: 1.0, roughness: 0.14, iridescence: 0.85, iridescenceIOR: 1.6 });
    const holoFlashMat = new THREE.MeshPhysicalMaterial({ color: 0xa8f0ff, metalness: 0.95, roughness: 0.12, iridescence: 1.0 });
    [
      { len: 0.019, side: -1, zEnd: 0.038, yEnd: -0.012, rotY: 0.25 },
      { len: 0.025, side: 1, zEnd: 0.031, yEnd: -0.015, rotY: -0.25 }
    ].forEach(({ side, zEnd, yEnd, rotY }) => {
      const cCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0.055),
        new THREE.Vector3(side * 0.0026, yEnd * 0.45, (0.055 + zEnd) * 0.52),
        new THREE.Vector3(side * 0.0036, yEnd, zEnd)
      ]);
      const cord = new THREE.Mesh(new THREE.TubeGeometry(cCurve, 12, 0.00058, 6), cordMat);
      const hk = hookMesh(1.18);
      hk.position.set(side * 0.0036, yEnd - 0.013, zEnd);
      hk.rotation.set(Math.PI * 0.92, rotY, side * 0.18);
      const whip = new THREE.Mesh(new THREE.CylinderGeometry(0.00125, 0.00105, 0.0065, 10), whipMat);
      whip.position.set(side * 0.0036, yEnd - 0.0035, zEnd);
      assistGroup.add(cord, hk, whip);
      for (let f = 0; f < 9; f++) {
        const a = (f / 9) * Math.PI * 2;
        const flLen = 0.020 + (f % 3) * 0.0045;
        const strand = new THREE.Mesh(
          new THREE.CylinderGeometry(0.00009, 0.00018, flLen, 4),
          f % 3 === 0 ? holoFlashMat : goldFlashMat
        );
        strand.position.set(
          side * 0.0036 + Math.cos(a) * 0.0012,
          yEnd - 0.004 - flLen * 0.45,
          zEnd + Math.sin(a) * 0.0012 - flLen * 0.22
        );
        strand.rotation.set(0.38 + Math.sin(a) * 0.22, 0, Math.cos(a) * 0.24);
        assistGroup.add(strand);
      }
    });
    g.add(body, glow, noseEye, solidRing, sRing, assistGroup);
    update = (dt, t, wob) => { assistGroup.rotation.x = Math.sin(t * 11) * 0.12 * (0.25 + (Number(wob) || 0)); };
  } else {
    // VIB: lipless rattle crankbait with holographic gold-craw finish, dorsal Cross-Lock Snap,
    // crimson blood-red strike-trigger belly treble & mirror-chrome tail treble + high-freq rattle dynamics
    const skin = lureSkin('vib', { back: '#4e2212', flank: '#e89644', belly: '#faecd8', stripe: 'rgba(90,32,16,0.35)', foil: true, sideNormal: true });
    const body = lureBody([[-0.026, 0.001], [-0.02, 0.008], [-0.006, 0.0165], [0.008, 0.019], [0.018, 0.016], [0.024, 0.009], [0.026, 0.001]], 0.34, 1.06, skin);
    for (const sd of [-1, 1]) { const e = lureEye(0.0032, 0xf4a824); e.position.set(sd * 0.0060, 0.006, 0.017); e.rotation.z = -sd * Math.PI / 2; g.add(e); }
    for (const sd of [-1, 1]) {
      const gp = embossedGillPlate(0.0049, 0.0062);
      gp.rotation.set(0, sd > 0 ? Math.PI / 2 : -Math.PI / 2, sd * 0.22);
      gp.position.set(sd * 0.0055, 0.0018, 0.010);
      g.add(gp);
    }
    const backEye = new THREE.Mesh(cachedGeo('lure_eyelet', () => new THREE.TorusGeometry(0.0018, 0.00045, 6, 14)), MAT.chrome());
    backEye.position.set(0, 0.0185, 0.006); backEye.rotation.y = Math.PI / 2;
    const tie = splitRing(0.0021); tie.position.set(0, 0.0204, 0.006);
    const swivel = barrelSwivel(0.0060);
    swivel.position.set(0, 0.0272, 0.0068);
    const snap = crossLockSnap(0.0066);
    snap.position.set(0, 0.0340, 0.0074);
    snap.rotation.x = -0.78;
    tieVec = [0, 0.0340 + Math.sin(0.78) * 0.0066, 0.0074 + Math.cos(0.78) * 0.0066];
    const t1 = hangingTreble(0.72, MAT.bloodRed()); t1.position.set(0, -0.019, 0.004);
    const t2 = hangingTreble(0.72); t2.position.set(0, -0.008, -0.022);
    g.add(body, backEye, tie, swivel, snap, t1, t2);
    let flow = 0;
    update = (dt, t, wob, hydro = null) => {
      const waterSpd = hydro && hydro.waterSpeed != null ? hydro.waterSpeed : wob;
      const falling = !!(hydro && hydro.falling);
      const onBottom = !!(hydro && hydro.onBottom);
      const drive = onBottom ? 0 : Math.min(1.2, Math.max(0, waterSpd) * (falling ? 0.9 : 1.65));
      flow = damp(flow, drive, falling ? 8 : 12, Math.min(dt || 0.016, 0.1));
      const hang = onBottom ? 1 : (falling ? 0.72 : 1 - Math.min(1, flow));
      // The hooks trail hard under a high-frequency lipless crank and hang more vertically when
      // the lure is yo-yoed or allowed to pendulum down on slack.
      t1.rotation.x = flow * 0.58 + hang * 0.12 + Math.sin(t * 29.0) * 0.13 * flow + Math.sin(t * 3.4) * 0.025 * hang;
      t1.rotation.z = Math.sin(t * 28.0) * 0.28 * flow;
      t1.rotation.y = Math.cos(t * 24.0) * 0.15 * flow;
      t2.rotation.x = 0.10 + flow * 0.96 + hang * 0.18 + Math.sin(t * 31.0 + 1.4) * 0.16 * flow + Math.sin(t * 3.0 + 1) * 0.03 * hang;
      t2.rotation.z = Math.sin(t * 28.0 + 1.9) * 0.32 * flow;
      t2.rotation.y = Math.sin(t * 22.0 + 0.8) * 0.18 * flow;
    };
  }
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  
  const activeSkinId = (profile && profile.activeLureSkin && profile.activeLureSkin[kind]) || 'classic';
  g.traverse((o) => {
    if (o.isMesh && o.material && o.material.userData && o.material.userData.isLureSkin) {
      const m = o.material;
      // Reset to classic first
      m.color.setHex(0xffffff);
      m.emissive.setHex(0x000000);
      m.metalness = m.userData.origMetalness || (m.userData.origMetalness = m.metalness);
      m.roughness = m.userData.origRoughness || (m.userData.origRoughness = m.roughness);
      
      if (activeSkinId === 'noctilucent_jade') {
        m.color.setHex(0xaaffcc);
        m.emissive.setHex(0x00ff88);
        m.emissiveIntensity = 0.4;
      } else if (activeSkinId === 'redhead_pearl') {
        m.color.setHex(0xffdddd);
        m.emissive.setHex(0xff0000);
        m.emissiveIntensity = 0.1;
      } else if (activeSkinId === 'electro_gold') {
        m.color.setHex(0xffd700);
        m.metalness = 1.0;
        m.roughness = 0.1;
      } else if (activeSkinId === 'firetiger') {
        m.color.setHex(0xff8800);
        m.emissive.setHex(0xff4400);
        m.emissiveIntensity = 0.2;
      }
    }
  });

  let t = 0;
  g.frustumCulled = false;
  g.traverse((o) => { o.frustumCulled = false; });
  return { group: g, kind, actionPart, tieLocal: new THREE.Vector3(...tieVec), update: update ? (dt, wob, hydro = null) => { t += dt; update(dt, t, wob, hydro); } : null };
}

/* ---------- 台钓 baits on the hook ---------- */

export function hookBait(kind) {
  const g = new THREE.Group();
  const h = hookMesh(0.9);
  g.add(h);
  let m;
  if (kind === 'worm') {
    // Coaxially threaded earthworm tightly hugging the 0.9x shank, bend & throat right up to the barb
    // so zero air gap shows around the bend, ~1.8mm of sharp hook point glints free, and the tail wriggles below
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.0068, 0.0001),
      new THREE.Vector3(0.0001, -0.0015, 0.0004),
      new THREE.Vector3(0.0002, -0.0072, 0.0012),
      new THREE.Vector3(0.00038, -0.0106, 0.0045),
      new THREE.Vector3(0.00052, -0.0096, 0.0082),
      new THREE.Vector3(0.00046, -0.0046, 0.0095),
      new THREE.Vector3(0.0016, -0.0080, 0.0114),
      new THREE.Vector3(-0.0015, -0.0148, 0.0108),
      new THREE.Vector3(-0.0012, -0.0215, 0.0078),
      new THREE.Vector3(0.0008, -0.0262, 0.0048)
    ]);
    const geo = new THREE.TubeGeometry(curve, 68, 0.00185, 8);
    const pp = geo.attributes.position, rings = 69, rad = 9;
    const col = new Float32Array(pp.count * 3);
    for (let i = 0; i < rings; i++) {
      const u = i / (rings - 1), c = curve.getPointAt(u);
      const taper = Math.min(1, u / 0.07, (1 - u) / 0.24) * 0.76 + 0.24;
      const seg = 1 + 0.08 * Math.cos(u * 230);
      const saddle = u > 0.20 && u < 0.29;
      for (let j = 0; j < rad; j++) {
        const k = i * rad + j; if (k >= pp.count) continue;
        const sc = taper * seg * (saddle ? 1.13 : 1);
        pp.setXYZ(k, c.x + (pp.getX(k) - c.x) * sc, c.y + (pp.getY(k) - c.y) * sc, c.z + (pp.getZ(k) - c.z) * sc);
        const base = saddle ? [0.80, 0.44, 0.38] : [0.64, 0.23, 0.19];
        const shade = 0.86 + 0.14 * Math.cos(u * 230);
        col.set([base[0] * shade, base[1] * shade, base[2] * shade], k * 3);
      }
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    const wormMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.32, clearcoat: 0.92, clearcoatRoughness: 0.12, sheen: 0.4, sheenColor: new THREE.Color(0xffb0a0) });
    applyCustomMap(wormMat, 'bumpMap', 'bait_earthworm_cuticle_slimshi.jpg', {
      repeat: [6, 1], srgb: false, onApply: (mt) => { mt.bumpScale = 0.00038; }
    });
    m = new THREE.Mesh(geo, wormMat);
  } else if (kind === 'corn') {
    // Plump sweet-corn kernel (嫩甜玉米粒): golden crown + creamy-ivory germ tip, tightly encasing
    // the 0.9x bend & throat with zero gap while ~1.5mm of needle point pierces cleanly out the upper front
    const geo = new THREE.SphereGeometry(0.0046, 20, 14);
    const p = geo.attributes.position;
    const col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const u = y / 0.0046; // -1 (germ base) .. +1 (plump crown)
      const wedgeX = (1 - Math.max(0, -u) * 0.34) * 0.78;
      const plumpZ = (1.08 - Math.max(0, -u) * 0.22);
      p.setXYZ(i, x * wedgeX, y * 1.08, z * plumpZ);
      // Creamy white-yellow germ at the cob attachment end, glossy golden yellow on the plump crown
      const germ = clamp((-u - 0.18) / 0.72, 0, 1);
      col.set([
        lerp(0.95, 0.98, germ),
        lerp(0.74, 0.93, germ),
        lerp(0.16, 0.74, germ)
      ], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    const cornMat = new THREE.MeshPhysicalMaterial({
      vertexColors: true, roughness: 0.24, clearcoat: 0.88, clearcoatRoughness: 0.08,
      transmission: 0.12, thickness: 0.004
    });
    applyCustomMap(cornMat, 'bumpMap', 'bait_sweetcorn_gloss_slimshi.jpg', {
      repeat: [1, 1], srgb: false, onApply: (mt) => { mt.bumpScale = 0.00028; }
    });
    m = new THREE.Mesh(geo, cornMat);
    // Seated directly around the bend & throat so the point (-0.00144, 0.00927) emerges ~1.5mm at the top-front
    m.position.set(0.00036, -0.0073, 0.0052);
    m.rotation.set(-0.42, 0, 0.05);
  } else {
    // Pinched pear/teardrop dough bait (梨形搓饵/拉饵) moulded snugly onto the lower shank & entire hook bend
    // with bran/krill flecks, zero gap inside the bend, and ~1.4mm of gleaming hook tip peeking out
    const geo = new THREE.SphereGeometry(0.0052, 26, 20);
    const p = geo.attributes.position;
    const col = new Float32Array(p.count * 3);
    const isRed = kind === 'red';
    for (let i = 0; i < p.count; i++) {
      const vx = p.getX(i), vy = p.getY(i), vz = p.getZ(i);
      const u = vy / 0.0052; // -1 bottom .. +1 pinched shank neck
      // Pear taper upward toward shank & slightly recessed at top-front so the needle tip peeks free
      const neck = u > 0 ? 1 - 0.34 * Math.pow(u, 1.35) : 1 + 0.06 * (-u);
      const tipRelief = (u > 0.35 && vz > 0.0015) ? 0.86 : 1.0;
      const n = Math.sin(vx * 1950) * Math.sin(vy * 1750 + 1.1) * Math.sin(vz * 2150 + 2.2);
      const fleck = Math.sin(vx * 4100 + vz * 3700) * Math.cos(vy * 3900);
      const k = (1 + n * 0.055) * tipRelief;
      p.setXYZ(
        i,
        vx * neck * 0.88 * k,
        vy * 1.16 * (1 + n * 0.04),
        (vz * (0.98 + 0.08 * (1 - Math.abs(u))) - u * 0.0011) * k
      );
      const grain = fleck > 0.62 ? 0.84 : (fleck < -0.68 ? 1.12 : 1.0);
      const base = isRed ? [0.68, 0.21, 0.15] : [0.73, 0.58, 0.38];
      col.set([base[0] * grain, base[1] * grain, base[2] * grain], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    const doughMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93 });
    applyCustomMap(doughMat, 'bumpMap', 'bait_dough_grain_slimshi.jpg', {
      repeat: [2, 2], srgb: false, onApply: (mt) => { mt.bumpScale = 0.00055; }
    });
    m = new THREE.Mesh(geo, doughMat);
    m.position.set(0.00035, -0.0072, 0.0049);
  }
  m.castShadow = true;
  g.add(m);
  g.frustumCulled = false;
  g.traverse((o) => { o.frustumCulled = false; });
  return g;
}

/* ---------- landing net (Silicone Cradle — rod-grade CNC / 3K carbon) ---------- */

const landGeoCache = new Map();
function landGeo(key, make) {
  if (!landGeoCache.has(key)) {
    const g = make();
    g.userData.shared = true;
    landGeoCache.set(key, g);
  }
  return landGeoCache.get(key);
}

let landMatsCache = null;
function landMats() {
  if (landMatsCache) return landMatsCache;
  const carbon = new THREE.MeshPhysicalMaterial({
    color: 0x1a1e22, roughness: 0.28, metalness: 0.38, clearcoat: 1, clearcoatRoughness: 0.08
  });
  carbon.userData.shared = true;
  applyOptionalCustomStem(carbon, 'map', 'carbon_3k_twill', {
    repeat: [1.6, 14], srgb: true, onApply: (mt) => { mt.color.setHex(0xd8dce0); }
  });
  applyOptionalCustomStem(carbon, 'bumpMap', 'carbon_3k_twill', {
    repeat: [1.6, 14], srgb: false, onApply: (mt) => { mt.bumpScale = 0.00055; }
  });
  const yoke = new THREE.MeshPhysicalMaterial({
    color: 0x2a3238, metalness: 0.92, roughness: 0.22, clearcoat: 0.72, clearcoatRoughness: 0.12
  });
  yoke.userData.shared = true;
  applyOptionalCustomStem(yoke, 'map', 'metal_cnc_anodized', {
    repeat: [1.4, 1.4], srgb: true, onApply: (mt) => { mt.color.setHex(0xc8d0d6); }
  });
  const rim = new THREE.MeshPhysicalMaterial({
    color: 0x8aa0b0, metalness: 0.94, roughness: 0.16, clearcoat: 0.55, clearcoatRoughness: 0.10
  });
  rim.userData.shared = true;
  const grip = new THREE.MeshStandardMaterial({ color: 0x1c1e20, roughness: 0.86, metalness: 0.08 });
  grip.userData.shared = true;
  applyCustomMap(grip, 'bumpMap', 'harpoon_shaft_grip_cord_wrap_slimshi.jpg', {
    repeat: [3, 6], srgb: false, onApply: (mt) => { mt.bumpScale = 0.0022; }
  });
  const bagMap = packKSiliconeNetCutoutTex({
    size: 512, low: 8, high: 36, chromaWeight: 0.45, feather: 1, clampEdge: false, repeat: [8, 5]
  });
  bagMap.wrapS = bagMap.wrapT = THREE.RepeatWrapping;
  const bagNorm = packKSiliconeNetNormalTex({ repeat: [8, 5], clampEdge: false });
  const bag = new THREE.MeshPhysicalMaterial({
    map: bagMap, normalMap: bagNorm, normalScale: new THREE.Vector2(0.78, 0.78),
    color: 0xe8f2f4, transparent: true, opacity: 0.78, alphaTest: 0.18,
    depthWrite: false, side: THREE.DoubleSide, roughness: 0.22, metalness: 0.04,
    transmission: 0.22, thickness: 0.004, ior: 1.41
  });
  bag.userData.shared = true;
  const steel = new THREE.MeshPhysicalMaterial({
    color: 0xd8dee4, metalness: 1, roughness: 0.18, clearcoat: 0.4, clearcoatRoughness: 0.12
  });
  steel.userData.shared = true;
  const butt = new THREE.MeshPhysicalMaterial({
    color: 0x3a444c, metalness: 0.9, roughness: 0.24, clearcoat: 0.55
  });
  butt.userData.shared = true;
  landMatsCache = { carbon, yoke, rim, grip, bag, steel, butt };
  return landMatsCache;
}

export function createNet() {
  const g = new THREE.Group();
  g.name = 'siliconeCradleNet_slimshi';
  const M = landMats();
  const HANDLE = 1.62;
  const handle = new THREE.Mesh(landGeo('net-blank', () => {
    const pts = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      pts.push(new THREE.Vector2(lerp(0.0114, 0.0156, Math.pow(t, 0.72)), t * HANDLE));
    }
    const geo = new THREE.LatheGeometry(pts, 22);
    geo.rotateX(Math.PI / 2);
    return geo;
  }), M.carbon);
  g.add(handle);
  const grip = new THREE.Mesh(landGeo('net-grip', () => {
    const geo = new THREE.CylinderGeometry(0.0192, 0.0184, 0.28, 22);
    geo.rotateX(Math.PI / 2);
    return geo;
  }), M.grip);
  grip.position.z = HANDLE - 0.22;
  const grip2 = new THREE.Mesh(landGeo('net-grip2', () => {
    const geo = new THREE.CylinderGeometry(0.0176, 0.0168, 0.16, 20);
    geo.rotateX(Math.PI / 2);
    return geo;
  }), M.grip);
  grip2.position.z = 0.42;
  g.add(grip, grip2);
  const cap = new THREE.Mesh(landGeo('net-butt', () => {
    const geo = new THREE.CylinderGeometry(0.0202, 0.0188, 0.028, 20);
    geo.rotateX(Math.PI / 2);
    return geo;
  }), M.butt);
  cap.position.z = HANDLE - 0.012;
  const dome = new THREE.Mesh(landGeo('net-dome', () => {
    const geo = new THREE.SphereGeometry(0.0196, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2);
    geo.rotateX(Math.PI / 2);
    return geo;
  }), M.butt);
  dome.position.z = HANDLE + 0.002;
  g.add(cap, dome);
  // CNC anodized Y-yoke spreader with hex bolts
  const yoke = new THREE.Mesh(landGeo('net-yoke', () => new THREE.BoxGeometry(0.046, 0.028, 0.055)), M.yoke);
  yoke.position.z = -0.008;
  g.add(yoke);
  const yokeArmGeo = landGeo('net-yoke-arm', () => new THREE.BoxGeometry(0.012, 0.016, 0.042));
  for (const sd of [-1, 1]) {
    const arm = new THREE.Mesh(yokeArmGeo, M.yoke);
    arm.position.set(sd * 0.022, 0, -0.028);
    arm.rotation.y = sd * 0.38;
    g.add(arm);
  }
  const boltGeo = landGeo('net-hex', () => new THREE.CylinderGeometry(0.0036, 0.0036, 0.012, 6));
  for (const sd of [-1, 1]) {
    const bolt = new THREE.Mesh(boltGeo, M.steel);
    bolt.rotation.z = Math.PI / 2;
    bolt.position.set(sd * 0.018, 0.006, 0.004);
    g.add(bolt);
  }
  // Teardrop anodized aluminum hoop
  const hoopPts = [];
  const HN = 48;
  for (let i = 0; i <= HN; i++) {
    const th = (i / HN) * Math.PI * 2;
    const f = Math.pow(Math.abs(Math.sin(th / 2)), 0.42);
    hoopPts.push(new THREE.Vector3(Math.sin(th) * 0.21 * f, 0, -0.22 * (1 - Math.cos(th))));
  }
  const hoop = new THREE.Mesh(landGeo('net-hoop', () => {
    const curve = new THREE.CatmullRomCurve3(hoopPts, true, 'centripetal');
    return new THREE.TubeGeometry(curve, 96, 0.0064, 10, true);
  }), M.rim);
  hoop.position.z = -0.04;
  g.add(hoop);
  const netGeo = landGeo('net-bag', () => {
    const geo = new THREE.SphereGeometry(0.205, 28, 14, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
    geo.scale(1.02, 1.48, 1.12);
    return geo;
  });
  const net = new THREE.Mesh(netGeo, M.bag);
  net.position.set(0, -0.02, -0.26);
  g.add(net);
  g.traverse((o) => { if (o.isMesh && o !== net) o.castShadow = true; });
  net.castShadow = false;
  net.receiveShadow = false;
  return { group: g, hoop, net };
}

export function landingNet() { return createNet(); }

/* ---------- the scale (Opus 标准秤) ---------- */

export function hangingScale() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new RoundedBoxGeometry(0.07, 0.13, 0.03, 4, 0.012), new THREE.MeshPhysicalMaterial({ color: 0x24282c, roughness: 0.35, clearcoat: 0.6 }));
  const c = document.createElement('canvas'); c.width = 256; c.height = 160;
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.052, 0.034), new THREE.MeshBasicMaterial({ map: tx, toneMapped: false }));
  screen.position.set(0, 0.025, 0.0152);
  const label = document.createElement('canvas'); label.width = 256; label.height = 64;
  const lx = label.getContext('2d');
  lx.fillStyle = '#24282c'; lx.fillRect(0, 0, 256, 64);
  lx.fillStyle = '#d9c08a'; lx.font = '600 30px "Fida Formal Serif", "Noto Serif SC", "Songti SC", "STSong", "PingFang SC", "Microsoft YaHei", serif'; lx.textAlign = 'center';
  lx.fillText('Opus 标准秤', 128, 42);
  const lt = new THREE.CanvasTexture(label); lt.colorSpace = THREE.SRGBColorSpace;
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.015), new THREE.MeshBasicMaterial({ map: lt }));
  plate.position.set(0, -0.025, 0.0152);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.014, 0.003, 8, 20), MAT.chrome());
  ring.position.y = 0.08;
  const hookCurve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, -0.065, 0), new THREE.Vector3(0, -0.1, 0), new THREE.Vector3(0.012, -0.118, 0), new THREE.Vector3(0.016, -0.1, 0)]);
  const hook = new THREE.Mesh(new THREE.TubeGeometry(hookCurve, 12, 0.0022, 6), MAT.chrome());
  g.add(body, screen, plate, ring, hook);
  const ctx = c.getContext('2d');
  const scale = {
    group: g, hookTip: new THREE.Vector3(0.016, -0.1, 0),
    show(text, sub = '') {
      ctx.fillStyle = '#9fb6a0'; ctx.fillRect(0, 0, 256, 160);
      ctx.fillStyle = 'rgba(0,0,0,0.08)';
      for (let y = 0; y < 160; y += 4) ctx.fillRect(0, y, 256, 1);
      ctx.fillStyle = '#13201a';
      ctx.font = '700 72px "DS-Digital","Menlo","Consolas",monospace'; ctx.textAlign = 'right';
      ctx.fillText(text, 236, 92);
      ctx.font = '600 26px "Inter", "Noto Serif SC", "Songti SC", "STSong", "PingFang SC", "Microsoft YaHei", serif'; ctx.fillText(sub, 236, 138);
      tx.needsUpdate = true;
    }
  };
  scale.show('0.00', 'kg');
  return scale;
}

export { MAT };
