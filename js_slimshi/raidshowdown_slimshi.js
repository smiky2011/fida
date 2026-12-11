import * as THREE from 'three';
import { bus, damp, clamp } from './core_slimshi.js';
import { sfx } from './audio_slimshi.js';

export function runRaidShowdown(game, onComplete) {
  if (window.__FIDA_FAST_TEST__ || new URLSearchParams(window.location.search).get('probe') === '1' || new URLSearchParams(window.location.search).has('manual')) {
    onComplete({ dodged: 3, hits: 0 });
    return;
  }

  let dodged = 0, hits = 0;
  let active = true;
  let dodgeOffset = 0, targetOffset = 0;
  const t0 = performance.now();
  let throws = [];
  const END_T = 4.8;
  const scene = game.scene, camera = game.camera;

  // DOM UI
  const ui = document.createElement('div');
  ui.style.position = 'absolute';
  ui.style.top = '0'; ui.style.left = '0'; ui.style.width = '100%'; ui.style.height = '100%';
  ui.style.pointerEvents = 'none';
  ui.style.zIndex = '99999';
  ui.style.overflow = 'hidden';
  document.body.appendChild(ui);

  const skipBtn = document.createElement('div');
  skipBtn.textContent = '⏭️ 拔腿溜走';
  skipBtn.style.cssText = 'position:absolute; top:20px; right:20px; padding:12px 24px; background:rgba(0,0,0,0.6); color:#fff; border-radius:24px; font-weight:bold; cursor:pointer; pointer-events:auto; font-size:16px; border:2px solid rgba(255,255,255,0.2); user-select:none; transition:transform 0.1s;';
  skipBtn.onmousedown = () => skipBtn.style.transform = 'scale(0.95)';
  skipBtn.onmouseup = () => skipBtn.style.transform = 'scale(1)';
  skipBtn.onclick = () => finish();
  ui.appendChild(skipBtn);

  const ctrlBar = document.createElement('div');
  ctrlBar.style.cssText = 'position:absolute; bottom:60px; left:50%; transform:translateX(-50%); display:flex; gap:80px; pointer-events:none;';
  ui.appendChild(ctrlBar);

  const btnL = document.createElement('div');
  btnL.textContent = '⬅️ 左闪 (A)';
  btnL.style.cssText = 'padding:20px 40px; background:linear-gradient(135deg, #e74c3c, #c0392b); color:white; border-radius:16px; font-size:24px; font-weight:bold; pointer-events:auto; cursor:pointer; box-shadow:0 8px 0 #922b21, 0 15px 20px rgba(0,0,0,0.4); user-select:none; transition:transform 0.05s, box-shadow 0.05s;';
  
  const btnR = document.createElement('div');
  btnR.textContent = '(D) 右闪 ➡️';
  btnR.style.cssText = 'padding:20px 40px; background:linear-gradient(135deg, #3498db, #2980b9); color:white; border-radius:16px; font-size:24px; font-weight:bold; pointer-events:auto; cursor:pointer; box-shadow:0 8px 0 #1f618d, 0 15px 20px rgba(0,0,0,0.4); user-select:none; transition:transform 0.05s, box-shadow 0.05s;';

  const pressBtn = (b, dir) => {
    b.style.transform = 'translateY(8px)';
    b.style.boxShadow = '0 0px 0 #000, 0 5px 10px rgba(0,0,0,0.4)';
    targetOffset = dir * 0.65;
  };
  const releaseBtn = (b) => {
    b.style.transform = 'translateY(0)';
    b.style.boxShadow = b === btnL ? '0 8px 0 #922b21, 0 15px 20px rgba(0,0,0,0.4)' : '0 8px 0 #1f618d, 0 15px 20px rgba(0,0,0,0.4)';
    targetOffset = 0;
  };

  btnL.onmousedown = btnL.ontouchstart = (e) => { e.preventDefault(); pressBtn(btnL, -1); };
  btnL.onmouseup = btnL.ontouchend = btnL.onmouseleave = (e) => { e.preventDefault(); releaseBtn(btnL); };
  btnR.onmousedown = btnR.ontouchstart = (e) => { e.preventDefault(); pressBtn(btnR, 1); };
  btnR.onmouseup = btnR.ontouchend = btnR.onmouseleave = (e) => { e.preventDefault(); releaseBtn(btnR); };
  ctrlBar.appendChild(btnL); ctrlBar.appendChild(btnR);

  const keys = {};
  const onKey = (e) => {
    if (e.repeat) return;
    keys[e.code] = e.type === 'keydown';
    if (keys['KeyA'] || keys['ArrowLeft']) { pressBtn(btnL, -1); }
    else if (keys['KeyD'] || keys['ArrowRight']) { pressBtn(btnR, 1); }
    else { releaseBtn(btnL); releaseBtn(btnR); }
  };
  window.addEventListener('keydown', onKey);
  window.addEventListener('keyup', onKey);

  // 3D Scene additions
  const group = new THREE.Group();
  scene.add(group);

  const origin = new THREE.Vector3(camera.position.x, 0, camera.position.z);
  const camDir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).setY(0).normalize();
  const camRight = new THREE.Vector3().crossVectors(camDir, new THREE.Vector3(0,1,0));
  
  // Far veranda owner silhouette
  const verandaPos = origin.clone().addScaledVector(camDir, 16).setY(1.8);
  const ownerBubble = document.createElement('div');
  ownerBubble.textContent = '“好哇！偷完两条还想跑？看打！！”';
  ownerBubble.style.cssText = 'position:absolute; padding:12px 20px; background:white; color:black; border-radius:24px; font-weight:bold; font-size:18px; pointer-events:none; border:3px solid #f39c12; box-shadow:0 4px 15px rgba(0,0,0,0.3); transform:translate(-50%, -100%); transition:opacity 0.2s; white-space:nowrap;';
  ownerBubble.style.left = '50%'; ownerBubble.style.top = '30%';
  ui.appendChild(ownerBubble);

  const ownerGeo = new THREE.CylinderGeometry(0.3, 0.3, 1.8);
  const ownerMat = new THREE.MeshBasicMaterial({ color: 0x111111 });
  const ownerMesh = new THREE.Mesh(ownerGeo, ownerMat);
  ownerMesh.position.copy(verandaPos);
  group.add(ownerMesh);

  const projKinds = ['egg', 'cabbage', 'flipflop'];
  const throwTimes = [0.8, 1.9, 3.0];
  const spawned = [false, false, false];

  const mats = {
    egg: new THREE.MeshStandardMaterial({ color: 0xf5deb3, roughness: 0.2 }),
    cabbage: new THREE.MeshStandardMaterial({ color: 0x2ecc71, roughness: 0.8, side: THREE.DoubleSide }),
    flipflop: new THREE.MeshStandardMaterial({ color: 0x3498db, roughness: 0.7 })
  };
  const geos = {
    egg: new THREE.SphereGeometry(0.08, 16, 16),
    cabbage: new THREE.PlaneGeometry(0.3, 0.3),
    flipflop: new THREE.BoxGeometry(0.1, 0.03, 0.25)
  };
  geos.egg.scale(1, 1.25, 1);
  geos.cabbage.rotateX(-Math.PI/2);
  const makeSplashFx = (pos) => {
    if (game.fx && game.fx.splash) game.fx.splash(pos.x, pos.z, 0.4);
    if (game.water && game.water.addRipple) game.water.addRipple(pos.x, pos.z, 0.5);
    if (sfx.splash) sfx.splash(0.4);
  };

  const showSplat = (kind) => {
    const splat = document.createElement('div');
    splat.style.cssText = 'position:absolute; width:100%; height:100%; top:0; left:0; pointer-events:none; z-index:10; background-size:cover; background-position:center; opacity:0; transition:opacity 0.2s;';
    if (kind === 'egg') {
      splat.style.background = 'radial-gradient(circle at 50% 50%, rgba(241, 196, 15, 0.85) 0%, rgba(241, 196, 15, 0.6) 20%, rgba(255, 255, 255, 0.7) 30%, transparent 60%)';
      splat.style.filter = 'drop-shadow(0 10px 10px rgba(0,0,0,0.3))';
    } else if (kind === 'cabbage') {
      splat.style.background = 'radial-gradient(circle at 50% 50%, rgba(46, 204, 113, 0.75) 0%, rgba(39, 174, 96, 0.5) 40%, transparent 60%)';
    } else {
      splat.style.background = 'radial-gradient(circle at 50% 50%, rgba(52, 152, 219, 0.6) 0%, transparent 50%)';
    }
    ui.appendChild(splat);
    requestAnimationFrame(() => splat.style.opacity = '1');
    setTimeout(() => { splat.style.opacity = '0'; setTimeout(() => splat.remove(), 200); }, 1200);
    hits++;
    if (game.camera) {
      game.camera.position.y += 0.1;
      game.camera.rotation.z += (Math.random()-0.5)*0.1;
    }
  };

  const showDodge = () => {
    const toast = document.createElement('div');
    toast.textContent = '💨 漂亮闪避！';
    toast.style.cssText = 'position:absolute; left:50%; top:50%; transform:translate(-50%, -50%); padding:10px 20px; background:rgba(46, 204, 113, 0.9); color:white; border-radius:12px; font-size:24px; font-weight:bold; box-shadow:0 4px 10px rgba(0,0,0,0.3); pointer-events:none; animation:popDodge 1s ease-out forwards;';
    ui.appendChild(toast);
    dodged++;
  };

  if (!document.getElementById('raid-style')) {
    const s = document.createElement('style');
    s.id = 'raid-style';
    s.textContent = '@keyframes popDodge { 0% { opacity:0; transform:translate(-50%, 0) scale(0.8); } 20% { opacity:1; transform:translate(-50%, -50%) scale(1.1); } 100% { opacity:0; transform:translate(-50%, -100%) scale(1); } }';
    document.head.appendChild(s);
  }

  let raf;
  const initCamPos = camera.position.clone();
  
  const loop = () => {
    if (!active) return;
    const now = performance.now();
    const t = (now - t0) / 1000;
    
    dodgeOffset = damp(dodgeOffset, targetOffset, 12, 0.016);
    camera.position.x = initCamPos.x + camRight.x * dodgeOffset;
    camera.position.z = initCamPos.z + camRight.z * dodgeOffset;
    camera.position.y = damp(camera.position.y, initCamPos.y, 8, 0.016);
    camera.rotation.z = damp(camera.rotation.z, 0, 8, 0.016);

    // Sync bubble pos
    const hw = window.innerWidth / 2, hh = window.innerHeight / 2;
    const p = verandaPos.clone().project(camera);
    if (p.z < 1) {
      ownerBubble.style.left = (p.x * hw + hw) + 'px';
      ownerBubble.style.top = (-p.y * hh + hh - 80) + 'px';
    } else {
      ownerBubble.style.opacity = '0';
    }

    for (let i=0; i<3; i++) {
      if (t >= throwTimes[i] && !spawned[i]) {
        spawned[i] = true;
        const kind = projKinds[i];
        const m = new THREE.Mesh(geos[kind], mats[kind]);
        m.position.copy(verandaPos);
        m.userData = { t0: t, kind, startPos: verandaPos.clone(), hit: false, done: false,
          targetLane: (Math.random() > 0.5 ? 0.65 : -0.65) * (Math.random() > 0.3 ? 1 : 0) // aim at center, left, or right
        };
        throws.push(m);
        group.add(m);
        if (sfx.whoosh) sfx.whoosh(0.6);
      }
    }

    throws.forEach(m => {
      if (m.userData.done) return;
      const pt = (t - m.userData.t0) / 1.1; // 1.1s flight
      if (pt >= 1.0) {
        m.userData.done = true;
        m.visible = false;
        if (!m.userData.hit) {
          const missPos = m.position.clone();
          missPos.y = 0;
          makeSplashFx(missPos);
        }
        return;
      }
      const p = m.userData.startPos.clone().lerp(initCamPos, pt);
      p.addScaledVector(camRight, m.userData.targetLane);
      // parabolic arc
      p.y += Math.sin(pt * Math.PI) * 2.5;
      m.position.copy(p);
      m.rotation.x += 10 * 0.016;
      m.rotation.y += 15 * 0.016;

      if (pt > 0.85 && !m.userData.hit) {
        const d = Math.abs(m.userData.targetLane - dodgeOffset);
        if (d < 0.35) {
          m.userData.hit = true;
          m.visible = false;
          showSplat(m.userData.kind);
          if (sfx.hit) sfx.hit(0.8);
        } else if (pt > 0.95) {
          m.userData.hit = true; // passed ear
          showDodge();
        }
      }
    });

    if (t >= END_T) {
      finish();
      return;
    }
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);

  const finish = () => {
    if (!active) return;
    active = false;
    cancelAnimationFrame(raf);
    window.removeEventListener('keydown', onKey);
    window.removeEventListener('keyup', onKey);
    ui.remove();
    scene.remove(group);
    camera.position.copy(initCamPos);
    camera.rotation.z = 0;
    throws.forEach(m => m.geometry.dispose());
    mats.egg.dispose(); mats.cabbage.dispose(); mats.flipflop.dispose();
    geos.egg.dispose(); geos.cabbage.dispose(); geos.flipflop.dispose();
    onComplete({ dodged, hits });
  };
}
