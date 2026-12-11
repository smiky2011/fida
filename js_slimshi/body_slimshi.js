/* The first-person angler's upper body: a torso under the camera, shoulders, two-bone analytical
   arms with progressive forearm pronation/supination twist, zero-roll physiological radiocarpal
   wrist joints, technical outdoor ripstop sleeves with Velcro cinch cuffs, and sculpted human
   hands fitted to each rod and reel.

   Biomechanical coupling (Kapandji / Half-Life: Alyx architecture):
     1. Elbow IK uses a natural rib-side pole vector (hanging down, outward and slightly back;
        lifting gently with the rod without ever flipping into a chicken wing) and scores the
        entire elbow swivel circle against physiological forearm twist & wrist circumduction.
     2. Swing-Twist decomposition separates forearm pronation/supination (clamped to [-80°, +85°]
        and distributed smoothly from elbow to cuff along the sleeve) from the radiocarpal wrist
        joint, which has ZERO axial roll and strictly obeys the elliptical circumduction cone
        (Flexion 45° / Extension 55°, Ulnar 30° / Radial 15°).
     3. Rod handles cross the palm obliquely (~24°–28° across the palm width axis) with ~15°–18°
        natural wrist ulnar deviation; left hand pinches the crank knob with supple tangential
        circular wrist compliance driving organic forearm & elbow follow-through. */

import * as THREE from 'three';
import { clamp, lerp } from './core_slimshi.js';
import { profile } from './profile_slimshi.js';
import { nearFade, clothMaterial, clothTube, makeVelcroCuff } from './cloth_slimshi.js';
import { makeHand } from './arms_slimshi.js';
import { POSE as LOWER } from './lowerbody_slimshi.js';

const UP = new THREE.Vector3(0, 1, 0);
const tmp = Array.from({ length: 24 }, () => new THREE.Vector3());
const tq = new THREE.Quaternion(), tm = new THREE.Matrix4();

/* ---------- materials ----------
   Technical outdoor DWR micro-ripstop angling shell (muted olive-slate #3b4844, supporting
   customtex_slimshi.js `outdoor_sleeve_fabric_slimshi.jpg`). */
const jacketMaterial = (color = 0x3b4844) => clothMaterial({
  color, sheenColor: 0x8ea09a, roughness: 0.74, sheen: 0.38,
  kind: 'jacket', thread: 0x7c867e, patch: 0x26302d, patchRough: 0.64
});

/* ---------- a sleeve + Velcro cinch cuff ----------
   Continuous articulated sleeve from inside the shoulder around the elbow right down to the
   distal radioulnar joint above the carpal wrist bones, Distributing forearm pronation/supination
   twist progressively along the forearm shaft and terminating in a molded Velcro cuff. */
function sleeve(mat, side) {
  const tube = clothTube(mat, {
    r0: 0.057, r1: 0.049, r2: 0.0352, corner: 0.095,
    joint: 0.0084, jointLen: 0.033, jointSpan: 0.084,
    stack: 0.0035, stackLen: 0.019, stackSpan: 0.095, bag: 0.0085, twist: 0.0024,
    hem: [1.04, 0.99], lip: 0.029, endBack: 0.002, endLeg: 0.036, flat: 0.17, seamJ: 7,
    patch: { at: 0.0, len: 0.068, wide: 0.048, round: 0.024 }
  });
  const cuff = makeVelcroCuff(side, mat);
  const HX = new THREE.Vector3(), FU = new THREE.Vector3();
  return {
    mesh: tube.mesh, cuff, tube,
    set(s, e, w, up, foreDir, handX, forearmUp, foreTwist = 0) {
      tube.handX = handX ? HX.copy(handX) : null;
      tube.forearmUp = forearmUp ? FU.copy(forearmUp) : null;
      tube.foreTwist = foreTwist;
      tube.set(s, e, w, up, foreDir);
      cuff.position.copy(w);
    }
  };
}

/* ---------- torso ---------- */
function torso(mat) {
  const prof = [[0.108, -0.70], [0.126, -0.63], [0.143, -0.55], [0.156, -0.46], [0.164, -0.37],
    [0.169, -0.28], [0.171, -0.20], [0.169, -0.13], [0.163, -0.07], [0.152, -0.02], [0.136, 0.025],
    [0.116, 0.062], [0.097, 0.092], [0.083, 0.115], [0.074, 0.132]];
  const g = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 36);
  g.scale(1, 1, 0.64);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), z = p.getZ(i), x = p.getX(i);
    if (z < 0) {
      p.setZ(i, z * (1 + 0.18 * Math.max(0, 1 - Math.abs(y + 0.18) * 2.0)) - 0.004);
      if (y > 0.02 && y < 0.09 && Math.abs(x) < 0.05) p.setZ(i, p.getZ(i) + 0.006);
    }
  }
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const yoke = Math.exp(-Math.pow((y + 0.03) / 0.085, 2));
    p.setX(i, p.getX(i) * (1 + 0.24 * yoke));
  }
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true;
  const grp = new THREE.Group(); grp.add(m);
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.060, 0.079, 0.068, 28, 3, true, Math.PI + 0.42, Math.PI * 2 - 0.84), mat);
  const cu3 = collar.geometry.attributes.uv;
  for (let i = 0; i < cu3.count; i++) cu3.setX(i, cu3.getX(i) * 2);
  collar.scale.set(1, 1, 0.90); collar.position.set(0, 0.126, -0.006); grp.add(collar);
  const croll = new THREE.Mesh(new THREE.TorusGeometry(0.0615, 0.0055, 8, 28, Math.PI * 2 - 0.9), mat);
  croll.rotation.x = -Math.PI / 2; croll.rotation.z = Math.PI + 0.45;
  croll.position.set(0, 0.159, -0.006); croll.scale.set(1, 0.9, 1); grp.add(croll);
  {
    const hood = new THREE.Mesh(new THREE.SphereGeometry(0.105, 24, 16, 0, Math.PI * 1.6, Math.PI * 0.18, Math.PI * 0.46), mat);
    hood.scale.set(1.18, 0.92, 0.95); hood.rotation.y = Math.PI; hood.position.set(0, 0.055, 0.052);
    hood.castShadow = true; grp.add(hood);
    const hoodRoll = new THREE.Mesh(new THREE.TorusGeometry(0.078, 0.014, 8, 24, Math.PI * 1.15), mat);
    hoodRoll.rotation.x = Math.PI / 2; hoodRoll.rotation.z = Math.PI * 0.42;
    hoodRoll.position.set(0, 0.10, 0.048); hoodRoll.scale.set(1.15, 1, 0.9); grp.add(hoodRoll);
  }
  const hole = new THREE.Mesh(new THREE.CircleGeometry(0.062, 20), nearFade(new THREE.MeshStandardMaterial({ color: 0x181c1b, roughness: 0.9, side: THREE.DoubleSide }), null, 0.26, 0.4));
  hole.rotation.x = -Math.PI / 2; hole.position.set(0, 0.121, -0.008); hole.scale.set(1, 0.85, 1); grp.add(hole);
  const zip = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.62, 0.006), nearFade(new THREE.MeshStandardMaterial({ color: 0x1a1f1e, roughness: 0.55, metalness: 0.3 }), null, 0.26, 0.4));
  zip.position.set(0, -0.20, -0.104); grp.add(zip);
  const flap = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.5, 0.008), mat);
  flap.position.set(0, -0.16, -0.104); grp.add(flap);
  for (const sd of [-1, 1]) {
    const pk = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.088, 0.009), mat);
    pk.position.set(sd * 0.088, -0.20, -0.098); pk.rotation.y = sd * 0.42; grp.add(pk);
    const pf = new THREE.Mesh(new THREE.BoxGeometry(0.086, 0.026, 0.013), mat);
    pf.position.set(sd * 0.086, -0.152, -0.101); pf.rotation.y = sd * 0.42; grp.add(pf);
  }
  grp.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return grp;
}

/* ---------- Biomechanical Wrist + Forearm Swing-Twist Decomposition ----------
   Decomposes desired hand quaternion `qWant` relative to neutral forearm `(S -> E -> W)`:
     - Pronation / Supination `psi` around forearm shaft Z, clamped to physiological [-80°, +85°]
     - Radiocarpal Wrist Swing `(tx, ty)` with ZERO axial roll (`sz === 0`), clamped to the
       human elliptical circumduction cone:
         Palmar Flexion <= 45° (0.785 rad), Dorsal Extension <= 55° (0.960 rad),
         Ulnar Deviation <= 30° (0.524 rad), Radial Deviation <= 15° (0.262 rad). */
const BW_V = Array.from({ length: 6 }, () => new THREE.Vector3());
const BW_M = new THREE.Matrix4();
const BW_Q0 = new THREE.Quaternion(), BW_QR = new THREE.Quaternion(), BW_QZ = new THREE.Quaternion();
const BW_QF = new THREE.Quaternion(), BW_QS = new THREE.Quaternion();
const PRON_MAX = THREE.MathUtils.degToRad(85);
const SUP_MAX = THREE.MathUtils.degToRad(80);
const FLEX_MAX = THREE.MathUtils.degToRad(48);
const EXT_MAX = THREE.MathUtils.degToRad(56);
const ULNAR_MAX = THREE.MathUtils.degToRad(38);
const RADIAL_MAX = THREE.MathUtils.degToRad(18);

function decomposeWristForearm(S, E, W, qWant, side, bodyRight, out = null) {
  const u1 = BW_V[0].subVectors(E, S);
  if (u1.lengthSq() < 1e-8) u1.set(0, -1, 0); else u1.normalize();
  const u2 = BW_V[1].subVectors(W, E);
  if (u2.lengthSq() < 1e-8) u2.set(0, 0, -1); else u2.normalize();

  // Elbow hinge axis blended with bodyRight projection so near-straight arms never singularize
  const rProj = BW_V[2].copy(bodyRight).addScaledVector(u2, -bodyRight.dot(u2));
  const hHinge = BW_V[3].crossVectors(u1, u2).addScaledVector(rProj, 0.24);
  if (hHinge.lengthSq() < 1e-8) hHinge.copy(bodyRight);
  hHinge.normalize();

  // Neutral (0° pronation/supination) distal forearm basis: Z = u2, Y = dorsal outward, X = Y x Z
  const y0 = BW_V[4].copy(hHinge).multiplyScalar(side);
  const x0 = BW_V[5].crossVectors(y0, u2).normalize();
  y0.crossVectors(u2, x0).normalize();
  BW_Q0.setFromRotationMatrix(BW_M.makeBasis(x0, y0, u2));

  // Relative rotation from neutral forearm to desired hand
  BW_QR.copy(BW_Q0).invert().multiply(qWant);
  if (BW_QR.w < 0) { BW_QR.x = -BW_QR.x; BW_QR.y = -BW_QR.y; BW_QR.z = -BW_QR.z; BW_QR.w = -BW_QR.w; }

  // Exact Twist around Z (forearm pronation/supination) first, Swing at wrist second
  const tau = 2 * Math.atan2(BW_QR.z, BW_QR.w);
  const psi = -side * tau; // + pronation, - supination
  const psiC = clamp(psi, -SUP_MAX, PRON_MAX);
  const psiOver = Math.abs(psi - psiC);
  const tauC = -side * psiC;

  BW_QZ.setFromAxisAngle(BW_V[2].set(0, 0, 1), tauC);
  BW_QF.copy(BW_Q0).multiply(BW_QZ);

  // Remaining rotation at radiocarpal joint
  BW_QS.copy(BW_QF).invert().multiply(qWant);
  if (BW_QS.w < 0) { BW_QS.x = -BW_QS.x; BW_QS.y = -BW_QS.y; BW_QS.z = -BW_QS.z; BW_QS.w = -BW_QS.w; }
  const resTwist = 2 * Math.abs(Math.atan2(BW_QS.z, BW_QS.w));

  // Hard zero-roll lock on radiocarpal joint (sz === 0)
  BW_QS.z = 0;
  BW_QS.normalize();
  const sMag = Math.hypot(BW_QS.x, BW_QS.y);
  const sAng = 2 * Math.atan2(sMag, BW_QS.w);
  let tx = sMag > 1e-6 ? (BW_QS.x / sMag) * sAng : 0;   // + flexion, - extension
  let ty = sMag > 1e-6 ? (BW_QS.y / sMag) * sAng : 0;
  const dev = -side * ty;                               // + ulnar, - radial
  const aLim = tx >= 0 ? FLEX_MAX : EXT_MAX;
  const bLim = dev >= 0 ? ULNAR_MAX : RADIAL_MAX;
  const rho = Math.hypot(tx / aLim, dev / bLim);

  // Biomechanical discomfort energy for IK elbow selection
  let cost = 7.0 * (tx + 0.20) * (tx + 0.20) + 9.0 * (dev - 0.26) * (dev - 0.26) + 2.2 * (psi - 0.32) * (psi - 0.32);
  if (rho > 0.85) cost += 680 * (rho - 0.85) * (rho - 0.85);
  if (psiOver > 0) cost += 950 * psiOver * psiOver;
  if (resTwist > 0.02) cost += 850 * resTwist * resTwist;

  if (out) {
    let clamped = psiOver > 1e-4 || resTwist > 1e-4;
    if (rho > 1) { tx /= rho; ty /= rho; clamped = true; }
    const cAng = Math.hypot(tx, ty);
    if (cAng > 1e-6) BW_QS.setFromAxisAngle(BW_V[2].set(tx / cAng, ty / cAng, 0), cAng);
    else BW_QS.identity();
    out.qFore.copy(BW_QF);
    out.qHand.copy(BW_QF).multiply(BW_QS);
    out.foreUp.set(0, 1, 0).applyQuaternion(BW_QF);
    out.foreDir.copy(u2);
    out.tau = tauC;
    out.psi = psiC;
    out.rho = rho;
    out.clamped = clamped;
  }
  return cost;
}

/* ---------- two-bone IK ---------- */
const IK = Array.from({ length: 16 }, () => new THREE.Vector3());
const VS = new THREE.Vector3(), FOREV = new THREE.Vector3();
function segPoint(a, b, p) {
  const u = IK[10].subVectors(b, a), w = IK[12].subVectors(p, a);
  const t = clamp(w.dot(u) / Math.max(1e-9, u.dot(u)), 0, 1);
  return IK[13].copy(a).addScaledVector(u, t).distanceTo(p);
}
const segSeg = (p0, p1, q0, q1) => {
  const ux = p1.x - p0.x, uy = p1.y - p0.y, uz = p1.z - p0.z;
  const vx = q1.x - q0.x, vy = q1.y - q0.y, vz = q1.z - q0.z;
  const wx = p0.x - q0.x, wy = p0.y - q0.y, wz = p0.z - q0.z;
  const a = ux * ux + uy * uy + uz * uz, b = ux * vx + uy * vy + uz * vz, c = vx * vx + vy * vy + vz * vz;
  const d = ux * wx + uy * wy + uz * wz, e = vx * wx + vy * wy + vz * wz;
  const D = a * c - b * b;
  let sN = D > 1e-12 ? (b * e - c * d) / D : 0; sN = sN < 0 ? 0 : sN > 1 ? 1 : sN;
  let tN = c > 1e-12 ? (b * sN + e) / c : 0;
  if (tN < 0) { tN = 0; sN = a > 1e-12 ? Math.min(1, Math.max(0, -d / a)) : 0; }
  else if (tN > 1) { tN = 1; sN = a > 1e-12 ? Math.min(1, Math.max(0, (b - d) / a)) : 0; }
  return Math.hypot(wx + ux * sN - vx * tN, wy + uy * sN - vy * tN, wz + uz * sN - vz * tN);
};

/* Two-bone analytical IK (Shoulder S -> Elbow E -> Wrist Wt) coupled with physiological
   wrist/forearm evaluation so the elbow automatically swivels to prevent wrist kinking. */
function reachElbow(S, Wt, a, b, body, side, avoid, out, fore = null, qWant = null) {
  const d = IK[0].subVectors(Wt, S);
  let L = d.length();
  if (!isFinite(L) || !isFinite(S.x + Wt.x)) { Wt.copy(S); d.set(0, -1, 0); L = 0; }
  if (L < 1e-4) { Wt.copy(S).add(IK[1].set(0, -1, 0)); d.subVectors(Wt, S); L = 1e-4; }
  const maxL = (a + b) * 0.994, minL = Math.abs(a - b) + 0.035;
  if (L > maxL) { Wt.copy(S).addScaledVector(d.normalize(), maxL); d.subVectors(Wt, S); L = maxL; }
  if (L < minL) { Wt.copy(S).addScaledVector(d.normalize(), minL); d.subVectors(Wt, S); L = minL; }
  const u = IK[1].copy(d).multiplyScalar(1 / L);
  const cosA = clamp((a * a + L * L - b * b) / (2 * a * L), -1, 1);
  const C0 = IK[2].copy(S).addScaledVector(u, a * cosA);
  const rho = a * Math.sqrt(Math.max(0, 1 - cosA * cosA));

  // Natural rib-side pole vector: hangs down, outward to side, slightly back; gentle lift with rod
  const liftShare = clamp(boxNow, 0, 1);
  const pref = IK[3].set(0, -0.84 + 0.14 * liftShare, 0)
    .addScaledVector(body.right, side * 0.45)
    .addScaledVector(body.fwd, -0.28 + 0.06 * liftShare)
    .normalize();
  const e1 = IK[4].copy(pref).addScaledVector(u, -pref.dot(u));
  if (e1.lengthSq() < 1e-8) e1.copy(body.right).multiplyScalar(side).addScaledVector(u, -body.right.dot(u) * side);
  e1.normalize();
  const e2 = IK[5].crossVectors(u, e1).normalize();
  const mid = body.neck || S;
  const br = body.right, fw = body.fwd;

  const cam = body.cam;
  let cR = null, cU = null, cF = null, tH = 0, tV = 0;
  if (cam) {
    cR = IK[8].set(1, 0, 0).applyQuaternion(cam.quaternion);
    cU = IK[9].set(0, 1, 0).applyQuaternion(cam.quaternion);
    cF = IK[15].set(0, 0, -1).applyQuaternion(cam.quaternion);
    tV = Math.tan(THREE.MathUtils.degToRad(cam.fov) * 0.5); tH = tV * cam.aspect;
  }
  const viewK = cam ? clamp((cF.y + 0.62) / 0.3, 0.15, 1) : 1;
  const view = (A, B, rA, rB) => {
    let c = 0;
    for (let k = 1; k <= 6; k++) {
      const t = k / 6;
      VS.lerpVectors(A, B, t).sub(cam.position);
      const r = rA + (rB - rA) * t;
      const z = VS.dot(cF), dist = VS.length();
      if (dist < 0.16) { c += (0.16 - dist) * 40; continue; }
      if (z < 0.03) continue;
      const x = VS.dot(cR) / z / tH, y = VS.dot(cU) / z / tV;
      const ax = Math.abs(x), ay = Math.abs(y);
      if (ax > 1.05 || ay > 1.05) continue;
      const centre = 1 - Math.max(ax, ay);
      c += (r / z) * (1 + 2.5 * centre * centre) * viewK;
      const rx = r / (z * tH), ry = r / (z * tV);
      if (boxNow > 0 && ax - rx < 0.5 && y - ry < 0 && y + ry > -0.9) c += (r / z) * 12 * boxNow * (1 + 4 * Math.max(0, 0.5 - ax + rx));
    }
    return c;
  };

  const other = side < 0 && body.fore ? body.fore[0] : null;
  let best = 1e9, bx = 0, by = 0, bz = 0;
  for (let k = 0; k < 36; k++) {
    const th = (k / 36) * Math.PI * 2;
    const E = IK[6].copy(C0).addScaledVector(e1, Math.cos(th) * rho).addScaledVector(e2, Math.sin(th) * rho);
    // Signed lateral corridor on the arm's own side (prevents cross-chest fold & chicken-wing flare)
    const lat = ((E.x - mid.x) * br.x + (E.z - mid.z) * br.z) * side;
    let s = Math.max(0, (0.205 + 0.11 * boxNow) - lat) * 850;
    s += Math.max(0, lat - (0.37 + 0.08 * boxNow)) * 280;
    // Strict anti-chicken-wing & natural rib-side hang: elbow stays well below shoulder
    s += Math.max(0, E.y - (S.y - 0.12)) * 1200;
    s += Math.max(0, E.y - (S.y - 0.04)) * 2400;
    s += Math.max(0, (E.x - Wt.x) * fw.x + (E.z - Wt.z) * fw.z) * 32;

    if (avoid) {
      let g1 = 1e9, g2 = 1e9;
      for (let q = 0; q <= 6; q++) {
        VS.copy(avoid.p).addScaledVector(avoid.d, avoid.from + (avoid.to - avoid.from) * q / 6);
        g1 = Math.min(g1, segPoint(S, E, VS)); g2 = Math.min(g2, segPoint(E, Wt, VS));
      }
      g1 -= avoid.r; g2 -= avoid.r;
      s += Math.max(0, 0.068 - g1) * 300 + Math.max(0, 0.048 - g2) * 700;
      for (const sp of avoid.spheres) {
        const c1 = segPoint(S, E, sp.c) - sp.r, c2 = segPoint(E, Wt, sp.c) - sp.r;
        s += Math.max(0, 0.076 - c1) * 220 + Math.max(0, 0.054 - c2) * 200;
      }
      if (avoid.caps) {
        for (let ci = 0; ci < avoid.caps.length; ci++) {
          const cp = avoid.caps[ci];
          const d1 = segSeg(S, E, cp.a, cp.b), d2 = segSeg(E, Wt, cp.a, cp.b);
          s += Math.max(0, cp.r + 0.060 - d1) * (cp.w || 120) + Math.max(0, cp.r + 0.044 - d2) * (cp.w2 || (cp.w || 120) * 0.9);
          if (cp.soft) s -= Math.min(cp.soft, Math.max(0, d2 - cp.r - 0.05)) * 8;
        }
      }
      if (avoid.chest) {
        const ch = avoid.chest;
        s += Math.max(0, ch.r + 0.05 - segPoint(E, Wt, ch.c)) * 300 + Math.max(0, ch.r + 0.03 - segPoint(S, E, ch.c)) * 120;
      }
    }
    if (cam) s += (view(S, E, 0.057, 0.050) + view(E, Wt, 0.050, 0.038)) * 9;
    if (other) {
      let m = 1e9;
      for (let q = 0; q <= 4; q++) m = Math.min(m, segPoint(E, Wt, VS.lerpVectors(other[0], other[1], q / 4)));
      s += Math.max(0, 0.11 - m) * 400;
      if (body.foreOther) for (const [a2, b2] of body.foreOther) {
        const d2 = segSeg(E, Wt, a2, b2);
        s += Math.max(0, 0.085 - d2) * 500;
      }
    }
    const dir = IK[7].subVectors(E, S).normalize();
    s += (1 - dir.dot(pref)) * 4.5;
    if (fore) s += 48 * FOREV.copy(Wt).addScaledVector(fore, -b).distanceToSquared(E);
    // Coupled wrist circumduction + forearm twist feasibility score
    if (qWant) s += decomposeWristForearm(S, E, Wt, qWant, side, br, null);
    if (s < best) { best = s; bx = E.x; by = E.y; bz = E.z; }
  }
  out.set(bx, by, bz);
  if (body.fore) { const f = body.fore[side > 0 ? 0 : 1]; f[0].copy(out); f[1].copy(Wt); }
  return out;
}

/* ---------- one arm ---------- */
function makeArm(side, mats) {
  const hand = makeHand(side);
  hand.group.scale.setScalar(1.0);
  const sl = sleeve(mats.jacket, side);
  const group = new THREE.Group();
  const cap = new THREE.Mesh(new THREE.SphereGeometry(1, 22, 16), mats.capMat);
  cap.scale.set(0.068, 0.078, 0.074);
  cap.castShadow = true;
  group.add(hand.group, sl.mesh, sl.cuff, cap);

  const shoulder = new THREE.Vector3(), elbow = new THREE.Vector3(), wrist = new THREE.Vector3();
  const eased = { on: false, id: '', t: null, p: new THREE.Vector3(), q: new THREE.Quaternion(), w: new THREE.Vector3(), wq: new THREE.Quaternion() };
  // Cached pinch grip offset on crank knob & axial stem-centering offset
  const crankCache = { id: null, r: 0, n: 0, localOff: new THREE.Vector3() };
  const stemOff = new Map();
  const EV = new THREE.Vector3(), EV2 = new THREE.Vector3(), EB1 = new THREE.Vector3(), EB2 = new THREE.Vector3(), EB3 = new THREE.Vector3();
  const EM = new THREE.Matrix4(), EQ = new THREE.Quaternion(), EQI = new THREE.Quaternion(), EQ2 = new THREE.Quaternion(), EA = new THREE.Vector3();
  const basis = new THREE.Matrix4(), qPreClamp = new THREE.Quaternion();
  const S = Array.from({ length: 10 }, () => new THREE.Vector3());
  const bioOut = { qFore: new THREE.Quaternion(), qHand: new THREE.Quaternion(), foreUp: new THREE.Vector3(), foreDir: new THREE.Vector3(), tau: 0, psi: 0, rho: 0, clamped: false };

  return {
    side, hand, group, shoulder, elbow, wrist,
    resetEase() { eased.on = false; crankCache.id = null; stemOff.clear(); },
    reach(hold, body, avoid) {
      const H = hand;
      const tA = hold.thumb || hold.xAx || hold.rod, pA = hold.palm || hold.yAx || hold.back;
      if (!hold.at || !tA || !pA || !isFinite(hold.at.x + hold.at.y + hold.at.z + tA.x + pA.x)) {
        if (typeof window !== 'undefined' && window.__armNaN) window.__armNaN.push({ arm: side, at: hold.at && hold.at.toArray(), pose: hold.pose });
        return;
      }
      let x, y, z;
      if (hold.rod && H.loaded) {
        /* Oblique 3D power grip across the palm: the rod enters at the hypothenar heel and exits
           through the thumb-index web (虎口), angled obliquely across the palm (~25° to the
           knuckle line) and ~19° inward (-Y palmar) so the forearm approaches naturally from
           the angler's rib-side elbow without twisting or kinking the wrist! */
        const th = hold.theta != null ? hold.theta : 0.92;
        const tiltIn = hold.tiltIn != null ? hold.tiltIn : 0.32;
        const dh = S[0].set(H.sigma * Math.cos(th) * Math.cos(tiltIn), Math.sin(tiltIn), Math.sin(th) * Math.cos(tiltIn)).normalize();
        const yl = S[1].set(0, 1, 0).addScaledVector(dh, -dh.y).normalize();
        const el = S[2].crossVectors(dh, yl).normalize();
        const a = S[3].copy(hold.rod).normalize();
        const b = S[4].copy(hold.back).addScaledVector(a, -hold.back.dot(a)).normalize();
        const e = S[5].crossVectors(a, b).normalize();
        basis.makeBasis(a, b, e).multiply(tm.makeBasis(dh, yl, el).transpose());
        H.group.quaternion.setFromRotationMatrix(basis);

        const poseName = hold.pose || 'wrap';
        const fitId = hold.id || (side > 0 ? 'R' : 'L') + ':rod';
        const c = H.contact(poseName, hold.r || 0.014);
        H.group.position.copy(hold.at).sub(S[6].copy(c).applyQuaternion(H.group.quaternion));
        if (hold.stem && hold.between) {
          const gp = H.gap(hold.between[0], hold.between[1]).sub(c);
          const along = gp.dot(dh);
          const stemS = S[7].subVectors(hold.stem, hold.at).dot(a);
          H.group.position.addScaledVector(a, stemS - along + (stemOff.get(fitId) || 0));
        }
        H.group.updateMatrixWorld(true);
        const fitOpts = {
          thumb: hold.thumbT || null,
          roles: hold.roles || null,
          clear: hold.clear || null,
          search: hold.search || 'perp',
          axis: a,
          id: fitId,
          palmWant: hold.palmWant,
          mayCurl: hold.mayCurl,
          range: hold.range,
          spreads: hold.spreads || null,
          fw: hold.fw || null
        };
        let sh = H.fit(poseName, hold.shapes, fitOpts);
        H.group.position.add(S[6].copy(sh).applyQuaternion(H.group.quaternion));
        H.group.updateMatrixWorld(true);

        if (hold.stem && hold.between && H.loaded) {
          const sAt = (fi) => {
            const f = ['index', 'middle', 'ring', 'pinky'][fi] + '-finger-';
            const js = ['phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip'].map((n) => H.jointLocal(f + n).applyMatrix4(H.group.matrixWorld));
            let best = 1e9, bs = 0;
            for (let k = 0; k < 3; k++) for (let q = 0; q <= 4; q++) {
              const p = S[5].lerpVectors(js[k], js[k + 1], q / 4);
              const d = p.distanceTo(hold.stem);
              if (d < best) { best = d; bs = S[7].subVectors(p, hold.stem).dot(a); }
            }
            return bs;
          };
          const mid = (sAt(hold.between[0]) + sAt(hold.between[1])) / 2;
          if (Math.abs(mid) > 0.0008) {
            const prevOff = stemOff.get(fitId) || 0;
            const step = clamp(-mid * 0.7, -0.008, 0.008);
            stemOff.set(fitId, clamp(prevOff + step, -0.016, 0.016));
          }
        }
      } else if (hold.crank && crankCache.id === hold.id && Math.abs((crankCache.r || 0) - (hold.r || 0)) < 0.001 && H.loaded && hold.xAx && hold.yAx) {
        /* Supple tangential crank pinch: the finger pinch pose solved on the knob is kept steady
           across continuous 360° revolutions (zero periodic refit pop), while the hand's wrist
           orientation follows the tangential orbital compliance built into hold.xAx / hold.yAx! */
        crankCache.n++;
        y = S[1].copy(hold.yAx).normalize();
        x = S[0].copy(hold.xAx).addScaledVector(y, -hold.xAx.dot(y)).normalize();
        z = S[2].crossVectors(x, y).normalize();
        basis.makeBasis(x, y, z);
        H.group.quaternion.setFromRotationMatrix(basis);
        H.group.position.copy(hold.at).sub(S[3].copy(crankCache.localOff).applyQuaternion(H.group.quaternion));
        H.group.updateMatrixWorld(true);
        H.reapply();
      } else {
        const gr = hold.r != null ? hold.r : ((hold.pose || 'grip') === 'grip' ? 0.016 : 0);
        H.pose(hold.pose || 'grip', body.t || 0, gr);
        if (hold.xAx) {
          y = S[1].copy(hold.yAx).normalize();
          x = S[0].copy(hold.xAx);
          if (hold.knobKind === 'barrel' && side > 0 && !hold.crank) x.multiplyScalar(-1);
          x.addScaledVector(y, -x.dot(y));
          if (x.lengthSq() < 1e-8) x.crossVectors(y, UP);
        } else {
          x = S[0].copy(hold.thumb).normalize();
          if (side > 0) x.negate();
          y = S[1].copy(hold.palm).negate();
          y.addScaledVector(x, -y.dot(x));
        }
        if (y.lengthSq() < 1e-6) y.copy(UP).addScaledVector(x, -x.y);
        y.normalize();
        x.normalize();
        z = S[2].crossVectors(x, y).normalize();
        basis.makeBasis(x, y, z);
        H.group.quaternion.setFromRotationMatrix(basis);

        const pinching = (hold.pose === 'pinch') || (hold.roles && hold.roles[0] === 'pad');
        const c = pinching ? H.contact('pinch') : H.contact(hold.pose || 'grip', gr);
        H.group.position.copy(hold.at).sub(S[3].copy(c).multiplyScalar(H.group.scale.x).applyQuaternion(H.group.quaternion));
        if (hold.between && H.loaded) {
          const gx = H.gap(hold.between[0], hold.between[1]).x;
          H.group.position.addScaledVector(x, c.x - gx);
        }
        H.group.updateMatrixWorld(true);
        if (hold.shapes && H.loaded) {
          const sh = H.fit(hold.pose || 'grip', hold.shapes, {
            thumb: hold.thumbT || null, roles: hold.roles || null, clear: hold.clear || null,
            palmWant: hold.palmWant, mayCurl: hold.mayCurl, search: hold.search || null, axis: hold.fitAxis || null, range: hold.range,
            spreads: hold.spreads || null, fw: hold.fw || null,
            id: hold.id || (side > 0 ? 'R' : 'L') + ':free'
          });
          H.group.position.add(S[6].copy(sh).applyQuaternion(H.group.quaternion));
          H.group.updateMatrixWorld(true);
        }
        if (hold.crank && hold.id && H.loaded) {
          crankCache.id = hold.id;
          crankCache.r = hold.r || 0;
          crankCache.n = 0;
          qPreClamp.copy(H.group.quaternion).invert();
          crankCache.localOff.subVectors(hold.at, H.group.position).applyQuaternion(qPreClamp);
        } else crankCache.id = null;
      }

      /* Smooth hold transitions in the hold's own frame */
      {
        const now = body.t || 0;
        const dt = Math.min(0.12, Math.max(1 / 240, now - (eased.t != null ? eased.t : now - 1 / 60)));
        eased.t = now;
        EA.copy(hold.base || hold.at);
        if (hold.rod) {
          EB1.copy(hold.rod).normalize();
          EB2.set(0, 1, 0).addScaledVector(EB1, -EB1.y);
          if (EB2.lengthSq() < 1e-6) EB2.set(0, 0, 1);
          EB2.normalize();
          EB3.crossVectors(EB1, EB2);
          EM.makeBasis(EB1, EB2, EB3);
        } else EM.identity();
        EQ.setFromRotationMatrix(EM);
        EQI.copy(EQ).invert();
        EV.subVectors(H.group.position, EA).applyQuaternion(EQI);
        EQ2.copy(EQI).multiply(H.group.quaternion);
        const hid = hold.id || hold.pose || '';
        if (eased.on && hid !== eased.id) {
          eased.p.copy(eased.w).sub(EA).applyQuaternion(EQI);
          eased.q.copy(EQI).multiply(eased.wq);
        }
        eased.id = hid;
        if (eased.on && eased.a && EA.distanceTo(eased.a) > 0.5) eased.on = false;
        (eased.a || (eased.a = new THREE.Vector3())).copy(EA);
        if (eased.on && dt < 0.12) {
          const k = 1 - Math.exp(-dt / 0.05);
          EV2.subVectors(EV, eased.p).multiplyScalar(k);
          const lim = 0.9 * dt;
          if (EV2.length() > lim) EV2.setLength(lim);
          eased.p.add(EV2);
          const ang = eased.q.angleTo(EQ2);
          eased.q.slerp(EQ2, Math.min(1, ang > 1e-6 ? Math.min(k, 12 * dt / ang) : 1));
        } else { eased.p.copy(EV); eased.q.copy(EQ2); }
        eased.on = true;
        H.group.position.copy(eased.p).applyQuaternion(EQ).add(EA);
        H.group.quaternion.copy(EQ).multiply(eased.q);
        eased.w.copy(H.group.position); eased.wq.copy(H.group.quaternion);
        H.group.updateMatrixWorld(true);
      }

      wrist.copy(H.wristLocal).applyMatrix4(H.group.matrixWorld);
      shoulder.copy(body.shoulder[side > 0 ? 0 : 1]);
      const w2 = S[4].copy(wrist);

      /* Anatomical forearm guide vector from the hand: +16° ulnar deviation (+H.sigma * hx)
         and +12° functional wrist extension (-hy), fixing the old radial-deviation sign bug! */
      const hz = S[5].set(0, 0, 1).applyQuaternion(H.group.quaternion);
      const hx = S[6].set(1, 0, 0).applyQuaternion(H.group.quaternion);
      const hy = S[8].set(0, 1, 0).applyQuaternion(H.group.quaternion);
      const fore = S[7].copy(hz).multiplyScalar(0.94)
        .addScaledVector(hx, H.sigma * Math.sin(WRIST_ULNAR))
        .addScaledVector(hy, -Math.sin(WRIST_EXT))
        .normalize();

      reachElbow(shoulder, w2, 0.30, 0.27, body, side, avoid, elbow, hold.foreFree ? null : fore, H.group.quaternion);
      if (w2.distanceToSquared(wrist) > 1e-6) {
        const lean = S[5].subVectors(wrist, w2);
        const ll = lean.length();
        if (ll > 0.10) lean.multiplyScalar(0.10 / ll);
        shoulder.add(lean); elbow.add(lean);
      }

      /* Enforce zero-roll radiocarpal joint & physiological pronation/supination [-80°, +85°]:
         if an extreme pose hit the cone boundary, pivot cleanly around `hold.at` so fingers
         stay on the grip/knob while the wrist & elbow settle into a natural human arc. */
      decomposeWristForearm(shoulder, elbow, wrist, H.group.quaternion, side, body.right, bioOut);
      if (bioOut.clamped && H.group.quaternion.angleTo(bioOut.qHand) > 1e-4) {
        // Rod grips: keep ONLY the roll of the correction about the rod axis (swing-twist, twist part).
        // hold.at lies on that axis, so the blank stays exactly where the grip solver closed the fist;
        // a full 3D pivot swung the rod ~20° through the knuckles/palm with no shift left to escape.
        const rodHold = !!(hold.rod && hold.shapes && hold.shapes.length);
        if (rodHold) {
          qPreClamp.copy(H.group.quaternion).invert();
          EQ.copy(bioOut.qHand).multiply(qPreClamp);           // world-space correction
          const ax = S[8].copy(hold.rod).normalize();
          const p = EQ.x * ax.x + EQ.y * ax.y + EQ.z * ax.z;
          EQ.set(ax.x * p, ax.y * p, ax.z * p, EQ.w);
          if (EQ.lengthSq() < 1e-10) EQ.identity(); else EQ.normalize();
          bioOut.qHand.copy(EQ).multiply(H.group.quaternion);
        }
        qPreClamp.copy(H.group.quaternion).invert();
        S[9].subVectors(hold.at, H.group.position).applyQuaternion(qPreClamp);
        H.group.quaternion.copy(bioOut.qHand);
        H.group.position.copy(hold.at).sub(S[9].applyQuaternion(bioOut.qHand));
        H.group.updateMatrixWorld(true);
        // a pure roll about a bare blank changes nothing the fingers touch: keep the solved pose
        if (hold.shapes && hold.shapes.length && H.loaded && !(rodHold && !(hold.clear && hold.clear.length))) {
          const clampPose = hold.pose || (hold.rod ? 'wrap' : 'grip');
          H.fit(clampPose, hold.shapes, {
            thumb: hold.thumbT || null, roles: hold.roles || null, clear: hold.clear || null,
            palmWant: hold.palmWant, mayCurl: hold.mayCurl,
            search: null, force: true, spreads: hold.spreads || null, fw: hold.fw || null,
            id: (hold.id || (side > 0 ? 'R' : 'L')) + ':clamp'
          });
        }
        eased.w.copy(H.group.position); eased.wq.copy(H.group.quaternion);
        wrist.copy(H.wristLocal).applyMatrix4(H.group.matrixWorld);
        w2.copy(wrist);
        reachElbow(shoulder, w2, 0.30, 0.27, body, side, avoid, elbow, null, H.group.quaternion);
        if (w2.distanceToSquared(wrist) > 1e-6) {
          const lean2 = S[5].subVectors(wrist, w2);
          const ll2 = lean2.length();
          if (ll2 > 0.10) lean2.multiplyScalar(0.10 / ll2);
          shoulder.add(lean2); elbow.add(lean2);
        }
        decomposeWristForearm(shoulder, elbow, wrist, H.group.quaternion, side, body.right, bioOut);
      }

      // Sleeve starts inside the shoulder deltoid and twists progressively down to the Velcro cuff
      const s0 = S[6].copy(shoulder).addScaledVector(S[7].subVectors(body.neck || shoulder, shoulder), 0.20);
      const handX = S[0].set(1, 0, 0).applyQuaternion(H.group.quaternion);
      sl.set(s0, elbow, wrist, body.up, bioOut.foreDir, handX, bioOut.foreUp, bioOut.tau);
      sl.cuff.quaternion.copy(bioOut.qFore);
      cap.position.copy(shoulder);
    },
    hang(body) {
      eased.on = false;
      crankCache.id = null;
      shoulder.copy(body.shoulder[side > 0 ? 0 : 1]);
      elbow.copy(shoulder).addScaledVector(body.right, side * 0.04).add(S[0].set(0, -0.29, 0));
      wrist.copy(elbow).addScaledVector(body.fwd, 0.06).add(S[0].set(0, -0.26, 0));
      hand.group.position.copy(wrist).add(S[0].set(0, -0.08, 0));
      hand.group.quaternion.setFromUnitVectors(S[1].set(0, 0, 1), S[2].set(0, -1, 0));
    }
  };
}

/* ---------- the rig ---------- */
export function createBody(scene, { jacket = 0x3b4844 } = {}) {
  const mats = { jacket: jacketMaterial(jacket) };
  mats.capMat = clothMaterial({ color: jacket, sheenColor: 0x8ea09a, roughness: 0.74, sheen: 0.38, marks: false, side: THREE.FrontSide, near: 0.24, far: 0.36 });
  const right = makeArm(1, mats), left = makeArm(-1, mats);
  const chestMat = clothMaterial({ color: jacket, sheenColor: 0x8ea09a, roughness: 0.74, sheen: 0.38, marks: false, side: THREE.FrontSide, near: 0.26, far: 0.4 });
  const chest = torso(chestMat);
  scene.add(right.group, left.group, chest);
  for (const o of [right.group, left.group, chest]) o.traverse((x) => { if (x.isMesh) x.layers.set(1); });
  const body = { shoulder: [new THREE.Vector3(), new THREE.Vector3()], fore: [[new THREE.Vector3(), new THREE.Vector3()], [new THREE.Vector3(), new THREE.Vector3()]], neck: new THREE.Vector3(), right: new THREE.Vector3(), fwd: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0), t: 0, yaw: 0 };
  let yawS = null, crouchS = null;
  const B = {
    right, left, chest, visible: true, body,
    setHandStyle(style) {
      const v = style === 'bare' ? 0.0 : style === 'glove' ? 1.0 : null;
      right.hand.setGlove(v);
      left.hand.setGlove(v);
    },
    /* Clean runtime visibility switch for settings panel ("第一人称拟真手部：关闭 / 开启") */
    setVisible(on) {
      const next = Boolean(on);
      if (next && !B.visible) {
        right.resetEase();
        left.resetEase();
      }
      B.visible = next;
      chest.visible = next;
      if (!next) {
        right.group.visible = false;
        left.group.visible = false;
      } else if (B.lastHolds) {
        right.group.visible = !!B.lastHolds.right;
        left.group.visible = !!B.lastHolds.left;
      } else {
        right.group.visible = true;
        left.group.visible = true;
      }
    },
    frame(cam, yaw, t, { lean = 0, crouch = 0 } = {}) {
      yawS = yawS == null ? yaw : yawS + (((yaw - yawS + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI) * 0.25;
      body.yaw = yawS; body.t = t;
      body.fwd.set(-Math.sin(yawS), 0, -Math.cos(yawS));
      body.right.set(Math.cos(yawS), 0, -Math.sin(yawS));
      const neck = body.neck.copy(cam.position).add(tmp[23].set(0, -0.2 - crouch, 0)).addScaledVector(body.fwd, -0.075 + lean);
      body.shoulder[0].copy(neck).addScaledVector(body.right, 0.19).add(tmp[23].set(0, -0.05, 0)).addScaledVector(body.fwd, 0.045);
      body.shoulder[1].copy(neck).addScaledVector(body.right, -0.19).add(tmp[23].set(0, -0.05, 0)).addScaledVector(body.fwd, 0.045);
      body.cam = cam;
      if (body.armBones) body.foreOther = body.armBones;
      chest.position.copy(neck).add(tmp[23].set(0, -0.04, 0));
      chest.rotation.set(0, yawS, 0);
      chest.scale.set(1, 1, 1);
      if (LOWER.has) {
        const dn = tmp[22].subVectors(LOWER.hip, chest.position);
        const len = dn.length();
        if (len > 0.2) {
          dn.multiplyScalar(1 / len);
          tq.setFromUnitVectors(tmp[21].set(0, -1, 0), dn);
          chest.quaternion.premultiply(tq);
          chest.scale.y = clamp((len - 0.02) / 0.6, 0.72, 1.05);
        }
      }
      return body;
    },
    solve(cam, yaw, holds, t = 0, opts = {}) {
      B.lastHolds = holds;
      const handStyle = (opts && opts.handStyle) || (profile && profile.settings && profile.settings.handStyle) || 'glove';
      const uGloveVal = handStyle === 'bare' ? 0.0 : 1.0;
      right.hand.setGlove(uGloveVal);
      left.hand.setGlove(uGloveVal);
      if (!B.visible) {
        right.group.visible = false;
        left.group.visible = false;
        chest.visible = false;
        return;
      }
      chest.visible = true;
      if (holds.avoid && holds.avoid.d) {
        const d = holds.avoid.d, h = Math.hypot(d.x, d.z);
        if (h > 0.2) {
          const ry = Math.atan2(-d.x, -d.z);
          const diff = ((ry - yaw + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
          yaw += clamp(diff * 0.7, -0.55, 0.55);
        }
      }
      B.frame(cam, yaw, t, opts);
      const avoid = holds.avoid || null;
      body.armBones = [];
      for (const [arm, h] of [[right, holds.right], [left, holds.left]]) {
        arm.group.visible = B.visible && !!h;
        if (h) arm.reach(h, body, avoid);
        if (arm.group.visible) body.armBones.push([arm.shoulder.clone(), arm.elbow.clone()], [arm.elbow.clone(), arm.wrist.clone()]);
        else arm.hang(body, cam);
      }
      if (leadNow > 0.25 && holds.free && holds[holds.free] && holds[holds.free].free) {
        const arm = holds.free === 'right' ? right : left;
        if (arm.group.visible && B.inBox(cam, arm)) arm.group.visible = false;
      }
      if (avoid) B.check(cam, avoid);
    },
    inBox(cam, arm, why = false) {
      const pts = [], rad = [];
      for (let k = 0; k <= 10; k++) {
        pts.push(VS.lerpVectors(arm.shoulder, arm.elbow, k / 10).clone(), VS.lerpVectors(arm.elbow, arm.wrist, k / 10).clone());
        rad.push(0.057 - 0.008 * k / 10, 0.049 - 0.013 * k / 10);
      }
      pts.push(arm.hand.group.getWorldPosition(new THREE.Vector3())); rad.push(0.045);
      const cf = VS.set(0, 0, -1).applyQuaternion(cam.quaternion).clone();
      const tV = Math.tan(THREE.MathUtils.degToRad(cam.fov) * 0.5);
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const z = p.clone().sub(cam.position).dot(cf);
        if (z < 0.02 || p.distanceTo(cam.position) < 0.17) continue;
        const m = rad[i] / (z * tV);
        p.project(cam);
        if (Math.abs(p.x) < 0.5 + m / cam.aspect && p.y < m && p.y > -0.9 - m) return why ? { k: i, x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +z.toFixed(3), m: +m.toFixed(2) } : true;
      }
      return false;
    },
    check(cam, avoid) {
      const r = B.lastCheck || (B.lastCheck = { frames: 0, hand: 0, sleeve: 0, capsule: 0, worst: '', minGap: 1 });
      r.frames++;
      const spheres = [];
      if (avoid.chest) spheres.push({ c: avoid.chest.c, r: avoid.chest.r, n: 'chest' });
      for (const arm of [right, left]) {
        const palm = arm.hand.group.position;
        for (const sp of spheres) {
          const d = palm.distanceTo(sp.c) - sp.r - 0.028;
          if (d < 0) { r.hand++; if (d < r.minGap) { r.minGap = d; r.worst = 'hand/' + sp.n; } }
        }
        let d = 1e9;
        for (let q = 0; q <= 8; q++) d = Math.min(d, segPoint(arm.wrist, arm.elbow, VS.copy(avoid.p).addScaledVector(avoid.d, avoid.from + (avoid.to - avoid.from) * q / 8)));
        d -= avoid.r;
        if (d < 0.045) { r.sleeve++; if (d < r.minGap) { r.minGap = d; r.worst = 'sleeve/grip'; } }
      }
      if (avoid && avoid.caps) {
        for (const arm of [right, left]) {
          if (!arm.group.visible) continue;
          for (const cp of avoid.caps) {
            const sx = arm.shoulder.x + (arm.elbow.x - arm.shoulder.x) * 0.3, sy = arm.shoulder.y + (arm.elbow.y - arm.shoulder.y) * 0.3, sz = arm.shoulder.z + (arm.elbow.z - arm.shoulder.z) * 0.3;
            const d1 = segSeg({ x: sx, y: sy, z: sz }, arm.elbow, cp.a, cp.b) - cp.r - 0.056;
            const d2 = segSeg(arm.elbow, arm.wrist, cp.a, cp.b) - cp.r - 0.040;
            const d = Math.min(d1, d2);
            const dd = cp.hand ? d1 : d;
            if (dd < r.minGap) { r.minGap = dd; r.worst = (arm.side > 0 ? 'R' : 'L') + (cp.hand ? '/grip' : '/capsule'); }
            if (dd < 0) r.capsule = (r.capsule || 0) + 1;
          }
        }
      }
      if (avoid.chest && avoid.butt) {
        const d = avoid.butt.distanceTo(avoid.chest.c) - avoid.chest.r;
        if (d < 0) { r.butt = (r.butt || 0) + 1; if (d < r.minGap) { r.minGap = d; r.worst = 'butt/chest'; } }
      }
    },
    free(cam, holds = {}) {
      const conv = (h) => h && { at: h.at, thumb: h.axis, palm: h.palm, pose: h.pose === 'rest' && h.palm.y < -0.8 ? 'cup' : (h.pose || 'grip'), r: h.r || 0.019 };
      let low = 0;
      for (const h of [holds.right, holds.left]) if (h) low = Math.max(low, (cam.position.y - h.at.y) - 0.5);
      const k = clamp(low / 0.35, 0, 1);
      crouchS = crouchS == null ? k : crouchS + (k - crouchS) * 0.2;
      B.solve(cam, B.lastYaw || 0, { right: conv(holds.right), left: conv(holds.left) }, body.t, { crouch: 0.16 * crouchS, lean: 0.05 * crouchS });
    },
    dispose() { scene.remove(right.group, left.group, chest); }
  };
  const solve0 = B.solve;
  B.solve = (cam, yaw, holds, t, opts) => { B.lastYaw = yaw; solve0(cam, yaw, holds, t, opts); };
  return B;
}

/* ---------- holds for each tackle ---------- */
export function holdsFor(rod, kind, body, opts = {}) {
  const out = holdsFor0(rod, kind, body, opts);
  if (out.free && out[out.free]) out[out.free].free = true;
  return out;
}

const GV = Array.from({ length: 12 }, () => new THREE.Vector3());
const RODM = new THREE.Matrix4(), RODQ0 = new THREE.Quaternion();
const ROLLS = new Map();
// Functional wrist ulnar deviation (~20°) and slight dorsal extension (~14°) in oblique power grips
const WRIST_ULNAR = 0.35;
const WRIST_EXT = 0.24;
const ROLL_STEP = 2.2 / 60;

/* Select the grip roll around the rod axis that places the forearm & elbow on a natural
   rib-side path with low forearm pronation/supination strain and hysteresis stability. */
function chooseBack(id, a, pref, at, theta, hs, body, tiltIn = 0.32) {
  const S0 = body && body.cam && body.shoulder ? body.shoulder[hs > 0 ? 0 : 1] : null;
  if (!S0 || !isFinite(S0.x)) return pref;
  const u = GV[8].copy(UP).addScaledVector(a, -a.y);
  if (u.lengthSq() < 1e-6) u.set(0, 0, 1);
  u.normalize();
  const r = GV[9].crossVectors(a, u).normalize();
  const dhL = new THREE.Vector3(hs * Math.cos(theta) * Math.cos(tiltIn), Math.sin(tiltIn), Math.sin(theta) * Math.cos(tiltIn)).normalize();
  const ylL = new THREE.Vector3(0, 1, 0).addScaledVector(dhL, -dhL.y).normalize();
  const elL = new THREE.Vector3().crossVectors(dhL, ylL).normalize();
  const mLocT = new THREE.Matrix4().makeBasis(dhL, ylL, elL).transpose();
  const mW = new THREE.Matrix4();
  const b = new THREE.Vector3(), e0 = new THREE.Vector3(), z = new THREE.Vector3(), x = new THREE.Vector3(), yH = new THREE.Vector3(), f = new THREE.Vector3(), w = new THREE.Vector3(), e = new THREE.Vector3();
  const prev = ROLLS.get(id);
  const pa = Math.atan2(pref.dot(r), pref.dot(u));

  const scoreRoll = (ph) => {
    b.copy(u).multiplyScalar(Math.cos(ph)).addScaledVector(r, Math.sin(ph));
    e0.crossVectors(a, b).normalize();
    mW.makeBasis(a, b, e0).multiply(mLocT);
    x.setFromMatrixColumn(mW, 0);
    yH.setFromMatrixColumn(mW, 1);
    z.setFromMatrixColumn(mW, 2);
    f.copy(z).multiplyScalar(0.94).addScaledVector(x, hs * Math.sin(WRIST_ULNAR)).addScaledVector(yH, -Math.sin(WRIST_EXT)).normalize();
    w.copy(at).addScaledVector(f, -0.064).addScaledVector(yH, 0.012);
    e.copy(w).addScaledVector(f, -0.27);
    const dS = e.distanceTo(S0);
    let cost = 320 * Math.max(0, Math.abs(dS - 0.295) - 0.015) ** 2;
    cost += 60 * Math.max(0, e.y - (S0.y - 0.12)) ** 2;
    const lat = (e.x - S0.x) * body.right.x + (e.z - S0.z) * body.right.z;
    cost += 32 * Math.max(0, 0.02 - lat * hs) ** 2 + 12 * Math.max(0, lat * hs - 0.22) ** 2;
    // Keep back of hand facing naturally outward on its own side (handshake / side-cradle sector)
    cost += 14.0 * Math.max(0, 0.55 - yH.dot(r) * hs) ** 2;
    cost += 4.0 * Math.max(0, -0.55 - yH.dot(u)) ** 2;
    const dp = Math.atan2(Math.sin(ph - pa), Math.cos(ph - pa));
    cost += 0.45 * dp * dp;
    if (prev != null) {
      const dq = Math.atan2(Math.sin(ph - prev), Math.cos(ph - prev));
      cost += 0.35 * dq * dq;
    }
    return cost;
  };

  let best = 1e9, bp = pa;
  for (let k = 0; k < 48; k++) {
    const ph = pa + (k / 48 - 0.5) * Math.PI * 1.4;
    const cost = scoreRoll(ph);
    if (cost < best) { best = cost; bp = ph; }
  }
  for (let st = Math.PI / 48; st > 0.002; st *= 0.5) {
    for (const sg of [-1, 1]) {
      const ph = bp + sg * st;
      const cost = scoreRoll(ph);
      if (cost < best) { best = cost; bp = ph; }
    }
  }
  if (prev != null) {
    const d = Math.atan2(Math.sin(bp - prev), Math.cos(bp - prev));
    bp = Math.abs(d) < 0.025 ? prev : prev + Math.max(-ROLL_STEP, Math.min(ROLL_STEP, d));
  }
  ROLLS.set(id, bp);
  return b.copy(u).multiplyScalar(Math.cos(bp)).addScaledVector(r, Math.sin(bp)).clone();
}

let CUR_BODY = null;
const STATION = new Map();

/* Oblique power grip around a rod handle at station `sAt`:
   `theta` (~0.55–0.58 rad, i.e. ~24°–26° oblique to the transverse palm knuckle line) places
   the index finger closer to the rod tip and the pinky closer to the butt with natural wrist ulnar deviation. */
function wrapHold(rod, shapes, sAt, back, { theta = 0.90, tiltIn = 0.28, top = null, stem = null, between = null, thumbPoint = null, pose = 'wrap', roles = null, hand = 0, id = null, fixed = false, palmWant = null, mayCurl = false, range = null, search = null, spreads = null, fw = null } = {}) {
  const axis = rod.axis;
  if (id) {
    const prev = STATION.get(id);
    if (prev != null) sAt = prev + clamp(sAt - prev, -0.7 / 60, 0.7 / 60);
    STATION.set(id, sAt);
  }
  const at = new THREE.Vector3().copy(rod.base).addScaledVector(axis, sAt);
  if (hand && !fixed) back = chooseBack(id || (hand > 0 ? 'R' : 'L'), axis, back.clone().normalize(), at, theta, hand, CUR_BODY, tiltIn);
  if (!top) top = new THREE.Vector3().crossVectors(axis, back).multiplyScalar(-(hand || 1)).normalize();
  const R = rod.surfaceR ? rod.surfaceR(sAt) : 0.014;
  const HOLDS = ['rod', 'trigger'];
  const hold = shapes.filter((q) => HOLDS.includes(q.n));
  const h = { at, base: rod.base.clone(), rod: axis.clone(), back: back.clone().normalize(), theta, tiltIn, r: R, pose, shapes: hold, clear: shapes.filter((q) => !HOLDS.includes(q.n)), roles, id };
  if (stem) { h.stem = stem.clone(); h.between = between || [1, 2]; }
  if (thumbPoint) h.thumbT = { point: thumbPoint.clone(), press: true };
  else if (top) {
    const u = top.clone().addScaledVector(axis, -top.dot(axis)).normalize();
    const rT = 0.0096;
    const s0 = pose === 'sabre' ? 0.020 : 0.014;
    const s1 = pose === 'sabre' ? 0.064 : 0.056;
    const p = at.clone().addScaledVector(axis, s0), q = at.clone().addScaledVector(axis, s1);
    p.addScaledVector(u, (rod.surfaceR ? rod.surfaceR(sAt + s0) : R) + rT);
    q.addScaledVector(u, (rod.surfaceR ? rod.surfaceR(sAt + s1) : R) + rT);
    h.thumbT = { line: [p, q], press: true };
  }
  if (palmWant != null) h.palmWant = palmWant;
  if (range != null) h.range = range;
  if (search) h.search = search;
  if (spreads && spreads.length === 4) h.spreads = spreads.slice();
  if (fw && fw.length === 4) h.fw = fw.slice();
  if (mayCurl) h.mayCurl = true;
  h.thumb = axis.clone(); h.palm = h.back.clone().negate();
  return h;
}

function partAt(shapes, name) {
  const s = shapes.find((q) => q.n === name);
  if (!s) return null;
  return (s.c || s.a).clone();
}

function holdsFor0(rod, kind, body, opts = {}) {
  const { lift = 0, lineHand = null } = opts;
  CUR_BODY = body;
  const axis = rod.axis;
  const rup = GV[3].copy(UP).addScaledVector(axis, -axis.y);
  if (rup.lengthSq() < 1e-6) rup.set(0, 0, 1);
  rup.normalize();
  const rright = GV[4].crossVectors(axis, rup).normalize();

  const fwdA = body && body.fwd ? axis.x * body.fwd.x + axis.z * body.fwd.z : 1;
  const cocked = clamp((axis.y - 0.45) / 0.35, 0, 1) * clamp(0.25 - fwdA * 1.6, 0, 1);
  const raw = Math.max(leadNow, clamp((lift - 0.05) / 0.3, 0, 1), cocked);
  boxHeld += clamp(raw - boxHeld, -1 / 70, 1 / 12);
  boxNow = boxHeld;
  const out = { right: null, left: null };

  const handleLen = kind === 'pole' ? 0.45 : kind === 'fly' ? 0.05 : kind === 'conv' ? 0.38 : 0.27;
  const avoid = { p: new THREE.Vector3().copy(rod.base), d: new THREE.Vector3().copy(axis), r: kind === 'pole' ? 0.014 : 0.019, from: -handleLen, to: 0.55, spheres: [] };
  const shapes = rod.shapes ? rod.shapes([]) : [];
  avoid.shapes = shapes;

  /* ---------- Left Hand Pinch on Crank Knob ----------
     Thumb pad + index/middle side-pads lightly pinch the left flat crank knob (or compactly pinch-wrap
     an offshore barrel knob), with supple circular tangential wrist compliance driving gentle,
     breathing-like forearm & elbow follow-through around the crank revolution. */
  const knob = () => {
    const reel = rod.reel;
    reel.handle.updateWorldMatrix(true, true);
    const hub = reel.handle.getWorldPosition(new THREE.Vector3());
    const at = new THREE.Vector3().copy(reel.knobLocal).applyMatrix4(reel.handle.matrixWorld);
    const ks = shapes.filter((q) => q.n === 'knob');
    const kn = ks[0];
    const kr = kn ? (kn.t === 'box' ? Math.min(kn.h[0], kn.h[2]) : kn.r) : 0.006;
    const kC = kn && kn.t === 'cyl' ? kn.a.clone().lerp(kn.b, 0.5) : kn && kn.c ? kn.c.clone() : at.clone();

    // Crank orbital phase φ in the rod's (rup, axis) plane for tangential wrist compliance
    const rOrb = GV[8].subVectors(kC, hub);
    const phi = Math.atan2(rOrb.dot(axis), rOrb.dot(rup));

    // Approach vector from the angler's left elbow to the knob (never flips 180° on any reel!)
    const br = body && body.right ? body.right : rright;
    const bf = body && body.fwd ? body.fwd : axis;
    const shL = body && body.shoulder ? body.shoulder[1] : GV[9].copy(rod.base).addScaledVector(br, -0.28).add(new THREE.Vector3(0, 0.08, 0)).addScaledVector(bf, -0.38);
    const elbNomL = GV[9].copy(shL).addScaledVector(br, -0.06).add(new THREE.Vector3(0, -0.24, 0)).addScaledVector(bf, -0.06);
    const zHand = new THREE.Vector3().subVectors(kC, elbNomL);
    if (zHand.lengthSq() < 1e-6) zHand.copy(axis);
    zHand.normalize();
    // Supple tangential wrist compliance around the crank circle (~±5.5° flex/ext, ±3.8° ulnar/radial)
    zHand.addScaledVector(rup, 0.085 * Math.cos(phi)).addScaledVector(axis, 0.060 * Math.sin(phi)).normalize();

    // Back of left hand (+Y) faces outward-left and slightly up; palm (-Y) faces inward toward knob
    const yHand = new THREE.Vector3().copy(br).multiplyScalar(-0.80)
      .addScaledVector(rup, 0.56 + 0.07 * Math.sin(phi));
    yHand.addScaledVector(zHand, -yHand.dot(zHand));
    if (yHand.lengthSq() < 1e-6) yHand.copy(rup);
    yHand.normalize();
    // Left hand +X = Y × Z (pinky side on left hand; -X is thumb/index pinch side!)
    const xHand = new THREE.Vector3().crossVectors(yHand, zHand).normalize();

    const isPowerBarrel = kr >= 0.010;
    const h = {
      at: kC,
      pose: isPowerBarrel ? 'crank' : 'pinch',
      shapes: ks,
      clear: shapes.filter((q) => q.n !== 'knob' && q.n !== 'paddle'),
      crank: true,
      search: 'free',
      range: 0.028,
      mayCurl: true,
      id: 'L:knob:' + (reel.kind || kind),
      r: kr,
      xAx: xHand,
      yAx: yHand,
      knobKind: reel.knobKind === 'T' ? 'T' : 'barrel'
    };

    if (isPowerBarrel) {
      // Offshore sea barrel knob: compact pinch-wrap with index/middle/ring, pinky curled clear
      h.roles = ['pad', 'wrap', 'wrap', 'curl'];
      h.palmWant = 0.42;
      h.range = 0.024;
      h.spreads = [0.26, 0.08, -0.10, -0.28];
      h.fw = [1.55, 1.18, 0.94, 0.62];
      const thumbTop = kC.clone().addScaledVector(xHand, -(kr + 0.0096)).addScaledVector(yHand, 0.003);
      h.thumbT = { oppose: thumbTop, press: true };
    } else {
      // Flat EVA paddle / T-knob / fly & inline knob: crisp thumb + index/middle lateral-pad pinch
      h.roles = ['pad', 'pad', 'curl', 'curl'];
      h.palmWant = 0.12;
      h.range = 0.022;
      h.spreads = [0.30, 0.10, -0.12, -0.30];
      h.fw = [1.75, 1.30, 0.70, 0.56];
      const thumbFace = kC.clone().addScaledVector(xHand, -(kr + 0.0092)).addScaledVector(yHand, -0.001);
      h.thumbT = { oppose: thumbFace, press: true };
    }
    h.thumb = xHand.clone().negate();
    h.palm = yHand.clone().negate();
    return h;
  };

  /* Flipping the spinning bail wire with index & middle finger pads */
  out.bailHold = () => {
    const reel = rod.reel;
    if (!reel || !reel.bailPoint) return null;
    const bp = reel.bailPoint(new THREE.Vector3());
    const br = body && body.right ? body.right : rright;
    const bf = body && body.fwd ? body.fwd : axis;
    const zHand = new THREE.Vector3().copy(bf).multiplyScalar(0.88).addScaledVector(br, 0.25).addScaledVector(rup, 0.22).normalize();
    const yHand = new THREE.Vector3().copy(br).multiplyScalar(-0.76).addScaledVector(rup, 0.62);
    yHand.addScaledVector(zHand, -yHand.dot(zHand)).normalize();
    const xHand = new THREE.Vector3().crossVectors(yHand, zHand).normalize();
    const h = {
      at: bp, pose: 'pinch',
      shapes: shapes.filter((q) => q.n === 'bail'),
      clear: shapes.filter((q) => q.n === 'body' || q.n === 'rod' || q.n === 'stem'),
      roles: ['pad', 'pad', 'curl', 'curl'], palmWant: 0, id: 'L:bail',
      thumbT: { point: bp.clone().addScaledVector(rup, 0.026).addScaledVector(br, -0.012), press: false },
      spreads: [0.30, 0.10, -0.12, -0.30], fw: [1.70, 1.28, 0.70, 0.56],
      xAx: xHand, yAx: yHand
    };
    h.thumb = h.xAx.clone().negate();
    h.palm = h.yAx.clone().negate();
    return h;
  };

  if (rod.reel && rod.reel.knobLocal) {
    rod.reel.handle.updateWorldMatrix(true, true);
    const k = new THREE.Vector3().copy(rod.reel.knobLocal).applyMatrix4(rod.reel.handle.matrixWorld);
    avoid.spheres.push({ c: new THREE.Vector3().copy(rod.reelMount), r: 0.052 });
    avoid.spheres.push({ c: k, r: 0.03 });
  }
  if (body && body.neck) {
    avoid.chest = { c: new THREE.Vector3().copy(body.neck).add(new THREE.Vector3(0, -0.22, 0)), r: 0.15 };
    avoid.seat = new THREE.Vector3().copy(rod.reelMount).addScaledVector(axis, -0.03);
    avoid.butt = new THREE.Vector3().copy(rod.base).addScaledVector(axis, -handleLen);
  }
  out.avoid = avoid;
  if (body && body.neck) {
    const hip = LOWER.has ? LOWER.hip : GV[10].copy(body.neck).add(new THREE.Vector3(0, -0.62, 0));
    const chest2 = GV[10].copy(body.neck).addScaledVector(body.fwd, 0.02).add(new THREE.Vector3(0, -0.30, 0));
    avoid.caps = [
      { a: body.neck.clone().add(new THREE.Vector3(0, -0.03, 0)), b: chest2.clone(), r: 0.135, w: 420, w2: 320 },
      { a: chest2.clone(), b: hip.clone(), r: 0.115, w: 380, w2: 280 }
    ];
    if (rod.reelMount) {
      const rm = GV[10].copy(rod.reelMount);
      const side1 = new THREE.Vector3(1, 0, 0).applyQuaternion(body.rodQ || RODQ0).multiplyScalar(0.05);
      avoid.caps.push({ a: rm.clone().add(side1), b: rm.clone().sub(side1), r: 0.045, w: 260, w2: 200, hand: true });
    }
    const hb = GV[10].copy(rod.base).addScaledVector(axis, -handleLen), hf = GV[11].copy(rod.base).addScaledVector(axis, 0.18);
    avoid.caps.push({ a: hb.clone(), b: hf.clone(), r: 0.016, w: 160, w2: 90, hand: true });
  }
  if (body) { RODM.makeBasis(rright, rup, GV[10].crossVectors(rright, rup)); body.rodQ = (body.rodQ || new THREE.Quaternion()).setFromRotationMatrix(RODM); }
  out.free = 'left';

  const along = (p) => GV[5].copy(p).sub(rod.base).dot(axis);
  const seatS = rod.reelMount ? along(rod.reelMount) : 0;
  const side = (r, u) => GV[6].copy(rright).multiplyScalar(r).addScaledVector(rup, u).clone();

  if (kind === 'pole') {
    /* 台钓单手/双手持竿 (Thumb-up Sabre Oblique Grip):
       Thumb slightly extended forward along the upper ridge as fulcrum, four fingers in an
       oblique spiral cascade (~25°–28° oblique to palm crease, ~18° ulnar deviation). */
    const sR = -0.13 - 0.025 * lift;
    out.right = wrapHold(rod, shapes, sR, side(0.92, 0.22), {
      hand: 1, id: 'R:pole', theta: 0.92, pose: 'sabre', top: side(0.06, 0.998),
      palmWant: 0.62, mayCurl: true, spreads: [0.20, 0.06, -0.10, -0.24], fw: [1.30, 1.12, 0.96, 0.88]
    });
    const kL = clamp((lift - 0.04) / 0.35, 0, 1);
    if (kL > 0.001 && !opts.cast) {
      const sL = sR + 0.16 + 0.03 * kL;
      const h = wrapHold(rod, shapes, sL, side(-0.92, 0.22), {
        hand: -1, id: 'L:pole', theta: 0.90, pose: 'sabre', top: side(-0.06, 0.998),
        palmWant: 0.60, mayCurl: true, spreads: [0.20, 0.06, -0.10, -0.24], fw: [1.24, 1.08, 0.96, 0.88]
      });
      h.lift = kL;
      out.left = h;
    }
    return out;
  }

  if (kind === 'spin' || kind === 'inline') {
    const stem = partAt(shapes, 'stem') || rod.reelMount;
    const sh = along(stem);
    if (kind === 'inline') {
      /* Ice rod: oblique cork grip behind inline reel, index extended along blank to feel bites */
      out.right = wrapHold(rod, shapes, sh - 0.082, side(0.92, 0.22), {
        hand: 1, id: 'R:ice', theta: 0.88, top: side(0.08, 0.995), roles: ['point', 'wrap', 'wrap', 'wrap'],
        palmWant: 0.68, mayCurl: true, spreads: [0.22, 0.06, -0.10, -0.26], fw: [1.56, 1.16, 0.98, 0.88]
      });
    } else {
      /* Spinning rod: reel stem straddled naturally between middle and ring fingers (between: [1, 2]),
         four fingers wrapped obliquely around cork/EVA grip, thumb pressing along upper crown. */
      out.right = wrapHold(rod, shapes, sh - 0.032, side(0.92, 0.22), {
        hand: 1, id: 'R:spin', stem, between: [1, 2], theta: 0.92, top: side(0.06, 0.998),
        roles: ['point', 'wrap', 'wrap', 'wrap'], palmWant: 0.74, mayCurl: true, range: 0.03,
        spreads: [0.22, 0.06, -0.10, -0.28], fw: [1.60, 1.22, 1.00, 0.88]
      });
    }
    if (kind !== 'inline' && knobOff(boxNow, rod)) {
      out.left = wrapHold(rod, shapes, sh - lerp(0.13, 0.19, boxNow), side(-0.92, 0.22), {
        hand: -1, id: 'L:butt', theta: 0.90, palmWant: 0.70, mayCurl: true,
        spreads: [0.18, 0.06, -0.10, -0.26], fw: [1.18, 1.06, 0.96, 0.88]
      });
    } else {
      out.left = knob();
    }
    return out;
  }

  if (kind === 'bait') {
    /* Baitcaster (Palming the Reel + Thumb Feathering Spool):
       Right palm cups the right side-plate/seat in natural handshake-pronation, index hooks the
       casting trigger underneath, and the thumb pad hovers/presses directly over the spool line. */
    const reel = rod.reel;
    const trig = shapes.find((q) => q.n === 'trigger');
    const tAt = trig ? trig.a.clone() : rod.reelMount.clone();
    const tS = along(tAt);
    let thumbP = null;
    if (reel && reel.spool) {
      reel.group.updateWorldMatrix(true, true);
      const sp = reel.spool.getWorldPosition(new THREE.Vector3());
      const rl = reel.lineOnSpool ? reel.lineOnSpool() : 0.0128;
      const press = (opts.thumbPress || 0) * 0.0055;
      thumbP = sp.addScaledVector(rup, rl * 0.86 + 0.0058 - press)
        .addScaledVector(rright, 0.0045)
        .addScaledVector(axis, -0.008);
    }
    const h = wrapHold(rod, shapes, tS - 0.006, side(0.94, 0.34), {
      theta: 0.94, tiltIn: 0.30, hand: 1, id: 'R:palm',
      stem: GV[7].copy(rod.base).addScaledVector(axis, tS).clone(), between: [0, 1],
      top: side(0.05, 0.998), thumbPoint: thumbP,
      roles: ['hook', 'wrap', 'wrap', 'wrap'], palmWant: 0.90, mayCurl: true,
      spreads: [0.26, 0.08, -0.12, -0.30], fw: [1.72, 1.18, 0.96, 0.84]
    });
    h.castSide = true;
    out.right = h;
    out.left = knobOff(boxNow, rod)
      ? wrapHold(rod, shapes, seatS - 0.17, side(-0.92, 0.22), {
        hand: -1, id: 'L:butt', theta: 0.90, palmWant: 0.70, mayCurl: true,
        spreads: [0.18, 0.06, -0.10, -0.26], fw: [1.18, 1.06, 0.96, 0.88]
      })
      : knob();
    return out;
  }

  if (kind === 'conv') {
    /* Offshore Sea Conventional Drum Reel (Palming Seat + Thumb Feathering Spool):
       Right hand wraps obliquely behind/under the reel clamp while the thumb pad perches softly
       above the rear-upper braided spool surface to feather free-spool drops. */
    const reel = rod.reel;
    const rl = reel && reel.lineOnSpool ? reel.lineOnSpool() : 0.027;
    const press = (opts.thumbPress || 0) * 0.004;
    const thumbSpool = new THREE.Vector3().copy(rod.base)
      .addScaledVector(axis, seatS - rl * 0.90)
      .addScaledVector(rup, 0.049 + rl * 0.36 - press)
      .addScaledVector(rright, 0.005);
    out.right = wrapHold(rod, shapes, -0.008, side(0.92, 0.28), {
      hand: 1, id: 'R:fore', theta: 0.92, top: side(0.06, 0.998),
      thumbPoint: thumbSpool, roles: ['wrap', 'wrap', 'wrap', 'wrap'],
      palmWant: 0.84, mayCurl: true, spreads: [0.24, 0.07, -0.11, -0.28], fw: [1.36, 1.16, 0.98, 0.90]
    });
    out.left = knobOff(boxNow, rod)
      ? wrapHold(rod, shapes, seatS - 0.17, side(-0.92, 0.22), {
        hand: -1, id: 'L:butt', theta: 0.90, palmWant: 0.70, mayCurl: true,
        spreads: [0.18, 0.06, -0.10, -0.26], fw: [1.18, 1.06, 0.96, 0.88]
      })
      : knob();
    return out;
  }

  if (kind === 'fly') {
    /* Fly Rod (Thumb-up Sabre Grip on Full-Wells Cork):
       Thumb forward on top crown of cork grip providing cast stop fulcrum, four fingers in oblique spiral. */
    out.right = wrapHold(rod, shapes, seatS + 0.115, side(0.92, 0.22), {
      hand: 1, id: 'R:fly', theta: 0.92, pose: 'sabre', top: side(0.06, 0.998),
      palmWant: 0.60, mayCurl: true, spreads: [0.20, 0.05, -0.10, -0.24], fw: [1.28, 1.10, 0.96, 0.88]
    });
    if (opts.crankFly) { out.left = knob(); return out; }
    const br = body && body.right ? body.right : rright, bf = body && body.fwd ? body.fwd : axis;
    const fallback = new THREE.Vector3().copy(rod.base).addScaledVector(br, -0.14).addScaledVector(bf, 0.07).add(new THREE.Vector3(0, -0.035, 0));
    const lp = lineHand && isFinite(lineHand.x) && lineHand.distanceTo(fallback) < 0.6 ? lineHand : fallback;
    const palm = GV[6].copy(br).multiplyScalar(0.62).addScaledVector(UP, 0.72).normalize();
    const z = GV[7].copy(bf).multiplyScalar(0.90).addScaledVector(UP, 0.28);
    z.addScaledVector(palm, -z.dot(palm)).normalize();
    const y = GV[8].copy(palm).negate();
    const hx = new THREE.Vector3().crossVectors(y, z).normalize();
    out.left = {
      at: lp.clone(), yAx: y.clone(), xAx: hx, thumb: hx.clone().negate(), palm: y.clone().negate(),
      pose: opts.lineOpen ? 'open' : 'flyline', r: 0.005, id: 'L:line'
    };
    return out;
  }
  return out;
}

/* ==========================================================================
   Rod Screen Placement (`HOLD` & `holdBase`) — KEPT 100% COMPATIBLE
   Determines rod base position on screen whether hands are enabled or hidden.
   ========================================================================== */
export const HOLD = {
  pole: [0.11, -0.22, 0.5], spin: [0.1, -0.25, 0.5], inline: [0.09, -0.27, 0.44], fly: [0.1, -0.24, 0.47],
  bait: [0.1, -0.26, 0.5], conv: [0.11, -0.27, 0.46]
};
const hbT = new THREE.Vector3(), hbQ = new THREE.Quaternion(), V3 = new THREE.Vector3();
let leadNow = 0;
let boxNow = 0, boxHeld = 0;
let offKnob = false, offRod = null;
function knobOff(x, rod) {
  if (rod !== offRod) { offRod = rod; offKnob = x > 0.45; }
  if (offKnob ? x < 0.3 : x > 0.6) offKnob = !offKnob;
  return offKnob;
}
export function holdBase(cam, yaw, kind, out, { axis = null, grip = 0, lead = 0 } = {}) {
  const h = HOLD[kind] || HOLD.spin;
  leadNow = clamp(+lead || 0, 0, 1);
  hbT.set(h[0], h[1], -h[2]);
  let back = 0;
  if (axis && !grip) {
    const fwdA = -Math.sin(yaw) * axis.x - Math.cos(yaw) * axis.z;
    back = clamp((axis.y - 0.55) / 0.4, 0, 1) * clamp(1 - fwdA * 2, 0, 1);
    if (back > 0) { hbT.x += 0.12 * back; hbT.y -= 0.14 * back; hbT.z += 0.08 * back; }
  }
  hbQ.copy(cam.quaternion).invert();
  if (axis && grip) hbT.addScaledVector(V3.copy(axis).applyQuaternion(hbQ), grip);
  const d = Math.max(0.12, -hbT.z);
  const halfV = THREE.MathUtils.degToRad(cam.fov) * 0.5, halfH = Math.atan(Math.tan(halfV) * cam.aspect);
  const limV = Math.tan(halfV * 0.9) * d, limH = Math.tan(halfH * 0.92) * d;
  const hang = { spin: 0.0, inline: 0.0, bait: -0.05, fly: 0.07 }[kind] || 0;
  const under = { spin: 0.085, inline: 0.075, fly: 0.06 }[kind] || 0;
  const yLo = Math.min(-limV + hang + under, limV * 0.3), xLim = limH * (1 + back);
  hbT.y = clamp(hbT.y, yLo, limV);
  hbT.x = clamp(hbT.x, -xLim, xLim);
  if (leadNow > 0) {
    const l2 = clamp(leadNow / 0.5, 0, 1), L = l2 * l2 * (3 - 2 * l2);
    hbT.x += (Math.max(hbT.x, limH * 0.42) - hbT.x) * L;
    hbT.y += (Math.max(hbT.y, -limV * 0.62) - hbT.y) * L;
  }
  if (boxNow > 0.15 && leadNow <= 0) {
    const l2 = clamp(boxNow, 0, 1), L = l2 * l2 * (3 - 2 * l2);
    hbT.x += (limH * 0.95 - hbT.x) * L * 0.95;
    hbT.y += (Math.min(limV * 0.1, hbT.y + limV) - hbT.y) * L * 0.5;
    hbT.z -= 0.07 * L;
  }
  hbT.applyQuaternion(cam.quaternion);
  out.copy(cam.position).add(hbT);
  if (axis && grip) out.addScaledVector(axis, -grip);
  return out;
}

export { createLowerBody, BOOT_YAW } from './lowerbody_slimshi.js';
