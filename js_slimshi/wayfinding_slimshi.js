/* SW v25 Player Wayfinding — atomic cross-screen router, omni-navigator, contextual jumps.
   One click from any screen to any of the 10 destinations, with zero zombie modals. */

import { bus } from './core_slimshi.js';
import { SPECIES, SPOTS } from './content_slimshi.js';
import {
  profile, save, getActivePetId, PET_COMPANIONS, isShorePetOn
} from './profile_slimshi.js';
import { sfx } from './audio_slimshi.js';

const SALT_SPOTS = new Set(['coast', 'harbor']);
function isSaltwaterFish(id) {
  const sp = SPECIES[id];
  if (!sp || !sp.where) return false;
  let saltW = 0, freshW = 0;
  for (const [spot, w] of Object.entries(sp.where)) {
    const val = Number(w) || 0;
    if (val <= 0) continue;
    if (SALT_SPOTS.has(spot)) saltW += val;
    else freshW += val;
  }
  return saltW > 0 && saltW >= freshW;
}

export const WF_VERSION_SLIMSHI = 25;
export const WF_DESTS_SLIMSHI = ['hud', 'spots', 'armory', 'pets', 'aquarium', 'dex', 'cook', 'wealth', 'arena', 'social'];

const OMNI_ID = 'fida-omni-nav-slimshi';
const HOSTS = [
  { sel: '#armory', dest: 'armory' },
  { sel: '#dex', dest: 'dex' },
  { sel: '#aquarium .aq-panel, #aquarium .paper', dest: 'aquarium' },
  { sel: '#map .map-side', dest: 'spots' },
  { sel: '#cookui', dest: 'cook' },
  { sel: '#wealth-hub-slimshi', dest: 'wealth' },
  { sel: '#arena-modal-slimshi, #arena-room-slimshi', dest: 'arena' },
  { sel: '#social', dest: 'social' },
  { sel: '#fida-pet-wardrobe-slimshi, .fida-pet-ward-paper', dest: 'pets' }
];

const CTX = {
  armory: [
    ['spots', '📍', '换钓场·钓法', 'Change swim'],
    ['dex', '📖', '图鉴查目标鱼饵', 'Dex for bait'],
    ['pets', '🐾', '岸边陪钓萌宠', 'Shore pet'],
    ['wealth', '💰', '赚金币/精品坊', 'Coins & boutique']
  ],
  dex: [
    ['spots', '📍', '选钓场', 'Pick a swim'],
    ['armory', '🧰', '配渔具拟饵', 'Rig the tackle'],
    ['aquarium', '🏡', '看鱼池活体', 'Live pond'],
    ['pets', '🐾', '陪钓萌宠', 'Shore pet']
  ],
  aquarium: [
    ['pets', '🐾', '萌宠陪钓与换装', 'Pet wardrobe'],
    ['cook', '🍳', '选鱼去厨房', 'To kitchen'],
    ['social', '🏆', '榜单·串门偷鱼', 'Boards & raids'],
    ['hud', '🎣', '回岸挥竿', 'Back to shore']
  ],
  spots: [
    ['armory', '🧰', '先配渔具', 'Rig first'],
    ['pets', '🐾', '携带陪钓萌宠', 'Bring a pet'],
    ['arena', '⚔️', '开启多人竞技房', 'Open arena'],
    ['dex', '📖', '生态图鉴', 'Field guide']
  ],
  cook: [
    ['aquarium', '🏡', '回鱼池', 'Back to pond'],
    ['wealth', '💰', '去集市/精品馆', 'Market'],
    ['hud', '🎣', '回岸垂钓', 'Back to shore']
  ],
  wealth: [
    ['armory', '🧰', '渔具中心', 'Tackle hub'],
    ['aquarium', '🏡', '回鱼池', 'Pond'],
    ['social', '🏆', '全服榜', 'Boards'],
    ['hud', '🎣', '回岸垂钓', 'Back to shore']
  ],
  arena: [
    ['spots', '📍', '选钓场', 'Pick swim'],
    ['armory', '🧰', '渔具中心', 'Tackle hub'],
    ['social', '🏆', '全服榜', 'Boards'],
    ['hud', '🎣', '回岸垂钓', 'Back to shore']
  ],
  social: [
    ['aquarium', '🏡', '回鱼池', 'Pond'],
    ['arena', '⚔️', '真人竞技房', 'Arena'],
    ['wealth', '💰', '去集市/精品馆', 'Market'],
    ['hud', '🎣', '回岸垂钓', 'Back to shore']
  ],
  pets: [
    ['hud', '🎣', '立即回岸垂钓', 'Back to shore'],
    ['aquarium', '🏡', '回鱼池', 'Pond'],
    ['armory', '🧰', '渔具中心', 'Tackle hub']
  ]
};

const zhNow = () => !(profile.settings && profile.settings.lang === 'en');
const L = (o) => (!o ? '' : (zhNow() ? (o.zh || '') : (o.en || '')));
const typingFocus = (el) => {
  if (!el) return false;
  const tag = (el.tagName || '').toLowerCase();
  if (tag === 'input') return !['range', 'button', 'checkbox', 'radio', 'file'].includes((el.type || '').toLowerCase());
  if (tag === 'textarea' || tag === 'select') return true;
  return !!el.isContentEditable;
};

function el(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') node.className = v;
    else if (k === 'html') node.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
    else if (v !== false && v != null) node.setAttribute(k, v === true ? '' : String(v));
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    node.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return node;
}

function hudEl() { return document.getElementById('hud'); }

function clickCloseX(root) {
  const x = root && root.querySelector(':scope > .paper > .x, :scope > .x');
  if (x) { x.click(); return true; }
  return false;
}

function primaryHabitat(speciesId) {
  const sp = SPECIES[speciesId];
  if (!sp || !sp.where) return null;
  const ranked = Object.entries(sp.where)
    .filter(([, w]) => (Number(w) || 0) > 0)
    .sort((a, b) => (Number(b[1]) || 0) - (Number(a[1]) || 0));
  if (!ranked.length) return null;
  const spotId = ranked[0][0];
  const spot = SPOTS.find((s) => s.id === spotId) || null;
  const mode = (spot && Array.isArray(spot.modes) && spot.modes[0]) || 'tai';
  return { spotId, spot, mode, sp };
}

function pickKitchenFish() {
  const list = (profile.aquarium || []).filter((c) => c && c.kind === 'fish' && c.id);
  if (!list.length) return null;
  list.sort((a, b) => (Number(b.weightKg) || 0) - (Number(a.weightKg) || 0)
    || (Number(b.ts) || Number(b.at) || 0) - (Number(a.ts) || Number(a.at) || 0));
  return list[0];
}

function liveStatus(dest) {
  const zh = zhNow();
  const spot = (SPOTS.find((s) => s.id === ((profile.lastSpot) || '')) || SPOTS[1] || {});
  const pet = PET_COMPANIONS[getActivePetId()] || PET_COMPANIONS.shiba;
  const dexN = Object.keys(profile.dex || {}).length;
  const pondN = (profile.aquarium || []).filter((c) => c && c.kind === 'fish').length;
  const coins = Math.round(Number(profile.coins) || 0).toLocaleString(zh ? 'zh-CN' : 'en-US');
  if (dest === 'hud' || dest === 'spots') return zh ? `当前：${spot.zh || '岸边'}` : `Now: ${spot.en || 'shore'}`;
  if (dest === 'pets') {
    const on = isShorePetOn();
    return zh ? `${pet.zh}${on ? ' · 陪钓中' : ' · 岸边关闭'}` : `${pet.en}${on ? ' · on duty' : ' · hidden'}`;
  }
  if (dest === 'dex') return zh ? `已解锁 ${dexN}/41` : `Unlocked ${dexN}/41`;
  if (dest === 'aquarium' || dest === 'cook') return zh ? `塘中 ${pondN} 尾` : `${pondN} in pond`;
  if (dest === 'wealth') return zh ? `金币 ${coins}` : `Coins ${coins}`;
  if (dest === 'arena') return zh ? '2–8 人竞技房' : '2–8p PvP lobby';
  if (dest === 'social') return zh ? '全服榜 · 串门' : 'Boards · visits';
  if (dest === 'armory') return zh ? '渔具中心' : 'Tackle hub';
  return '';
}

function destMeta(id) {
  const zh = zhNow();
  const table = {
    hud: { icon: '🎣', title: zh ? '岸边垂钓' : 'Waterside HUD', sub: zh ? '回到手边竿轮，开钓' : 'Return to the rod' },
    spots: { icon: '📍', title: zh ? '钓场与钓法' : 'Swims & Methods', sub: zh ? '换水域、换台钓路亚海钓' : 'Pick a swim and method' },
    armory: { icon: '🧰', title: zh ? '渔具中心' : 'Tackle Hub', sub: zh ? '竿轮线钩饵一站配齐' : 'Rods, reels, bait, rigs' },
    pets: { icon: '🐾', title: zh ? '萌宠陪钓' : 'Shore Pets', sub: zh ? '岸边猫狗换装与出战' : 'Companions on the bank' },
    aquarium: { icon: '🏡', title: zh ? '鱼池与海缸' : 'Pond & Tank', sub: zh ? '活鱼观赏、投喂、下厨' : 'Live fish, feed, cook' },
    dex: { icon: '📖', title: zh ? '生态图鉴' : 'Field Guide', sub: zh ? '41 鱼种习性与饵料' : '41 species, baits, spots' },
    cook: { icon: '🍳', title: zh ? '私房厨房' : 'Kitchen', sub: zh ? '把塘鱼做成食补名菜' : 'Cook a kept fish' },
    wealth: { icon: '💰', title: zh ? '赚钱与精品坊' : 'Wealth Hub', sub: zh ? '任务、集市、充值补给' : 'Quests, market, boutique' },
    arena: { icon: '⚔️', title: zh ? '多人竞技房' : 'PvP Arena', sub: zh ? '2–8 人同场竞钓' : '2–8 player lobby' },
    social: { icon: '🏆', title: zh ? '榜单与串门' : 'Boards & Raids', sub: zh ? '全服鱼王榜、邻塘偷鱼' : 'Leaderboards & neighbor raids' }
  };
  return table[id] || { icon: '•', title: id, sub: '' };
}

export function detectWfScreenSlimshi() {
  if (document.getElementById(OMNI_ID)) {
    /* omni is an overlay; still report the screen beneath */
  }
  const cook = document.getElementById('cookui');
  if (cook && !cook.classList.contains('hidden') && cook.getClientRects().length) return 'cook';
  if (document.getElementById('fida-pet-wardrobe-slimshi') || document.querySelector('.fida-pet-ward')) return 'pets';
  if (document.getElementById('armory')) return 'armory';
  if (document.getElementById('dex')) return 'dex';
  if (document.getElementById('wealth-hub-slimshi')) return 'wealth';
  if (document.getElementById('arena-modal-slimshi') || document.getElementById('arena-room-slimshi')) return 'arena';
  if (document.getElementById('social')) return 'social';
  if (document.getElementById('aquarium')) return 'aquarium';
  if (document.getElementById('map')) return 'spots';
  const title = document.getElementById('title');
  if (title && title.getClientRects().length) return 'title';
  return 'hud';
}

function countZombieModals() {
  return [...document.querySelectorAll('#ui .modal, body > .modal')].filter((m) => m.isConnected).length;
}

export function installWayfindingSlimshi(ui, game) {
  if (!ui || ui.jumpTo) return ui;
  let omniOpen = false;
  let jumpLock = false;
  let decorateQueued = false;

  const closeOmni = () => {
    const node = document.getElementById(OMNI_ID);
    if (node) node.remove();
    omniOpen = false;
    ui.omniNavOpen = false;
  };

  const closeAllOverlays = () => {
    closeOmni();
    try {
      if (typeof window !== 'undefined' && window.__fidaPhotoStudio && window.__fidaPhotoStudio.close) {
        window.__fidaPhotoStudio.close();
      }
    } catch (_) { /* ignore */ }
    const cookUi = document.getElementById('cookui');
    const cooking = !!(game && game.state === 'cook');
    if (cookUi && !cookUi.classList.contains('hidden')) {
      cookUi.className = 'hidden';
      const hud = hudEl();
      if (hud) hud.classList.remove('cooking');
    }
    if (cooking) {
      try { if (game && typeof game.closeCook === 'function') game.closeCook(); } catch (_) { /* ignore */ }
    }
    if (typeof ui.closeModals === 'function') ui.closeModals();
    for (const m of [...document.querySelectorAll('#ui .modal, .modal')]) {
      if (!clickCloseX(m)) m.remove();
    }
    if (typeof ui.closeAquariumScreen === 'function') {
      try { ui.closeAquariumScreen(); } catch (_) { /* ignore */ }
    }
    try { if (game && game.social && typeof game.social.closeTank === 'function') game.social.closeTank(); } catch (_) { /* ignore */ }
    const screen = ui.screen;
    if (screen && screen.parentNode) {
      const sid = screen.id || '';
      if (sid === 'map' || sid === 'title' || sid === 'aquarium') {
        screen.remove();
        ui.screen = null;
      }
    }
    ui.modalOpen = false;
    if (game) {
      game.uiBlock = false;
      game.paused = false;
      game.warmingCurtain = false;
    }
    const hud = hudEl();
    if (hud) {
      hud.classList.remove('modal-open', 'dim', 'cooking');
    }
    const curtain = document.getElementById('curtain');
    if (curtain) {
      curtain.classList.remove('on');
      curtain.style.pointerEvents = 'none';
    }
  };

  const applyAqScene = (scene) => {
    if (!scene) return;
    const s = String(scene);
    if (s.startsWith('tank')) profile.settings.aqMode = 'tank';
    else if (s.startsWith('pond')) profile.settings.aqMode = 'pond';
    if (s.includes('salt')) profile.settings.aqWater = 'salt';
    else if (s.includes('fresh')) profile.settings.aqWater = 'fresh';
    save();
  };

  const wealthTab = (tab) => {
    const raw = String(tab || 'all').toLowerCase();
    if (raw === 'quests' || raw === 'market' || raw === 'earn') return 'earn';
    if (raw === 'boutique' || raw === 'topup' || raw === 'shop') return 'topup';
    return raw === 'all' ? 'all' : raw;
  };

  const openDest = (dest, opts = {}) => {
    const d = String(dest || 'hud');
    if (d === 'hud') {
      const needGo = !game || game.state !== 'play' || !game.spotDef || (ui.screen && ui.screen.id === 'title');
      if (needGo && typeof ui.go === 'function') {
        ui.go(opts.spotId || profile.lastSpot || 'reservoir', opts.mode || profile.lastMode || 'tai');
      }
      return;
    }
    if (d === 'spots') {
      if (opts.spotId) {
        profile.lastSpot = opts.spotId;
        save();
      }
      if (typeof ui.map === 'function') ui.map();
      return;
    }
    if (d === 'armory') {
      if (typeof ui.armory === 'function') ui.armory(opts.tab || 'mine', opts.cat || 'all');
      return;
    }
    if (d === 'pets') {
      if (typeof ui.openPetWardrobe === 'function') ui.openPetWardrobe();
      return;
    }
    if (d === 'aquarium') {
      applyAqScene(opts.scene);
      if (typeof ui.aquarium === 'function') ui.aquarium();
      return;
    }
    if (d === 'dex') {
      const arg = opts.speciesId ? { speciesId: opts.speciesId, ...(opts.spotId ? { spot: opts.spotId } : {}) } : opts;
      if (typeof ui.dex === 'function') ui.dex(arg);
      return;
    }
    if (d === 'cook') {
      const fish = opts.fish || pickKitchenFish();
      if (!fish) {
        if (typeof ui.toast === 'function') {
          ui.toast(zhNow() ? '🐟 鱼护还是空的，先去鱼池看看或回岸挥竿。' : 'No kept fish yet — visit the pond or go fish.');
        }
        if (typeof ui.aquarium === 'function') ui.aquarium();
        return;
      }
      if (typeof game.startCook === 'function') game.startCook(fish, { fromAquarium: false, fromPond: true });
      return;
    }
    if (d === 'wealth') {
      const tab = wealthTab(opts.tab);
      if (typeof ui.openWealthHub === 'function') ui.openWealthHub(tab);
      return;
    }
    if (d === 'arena') {
      const tryOpen = () => {
        if (typeof ui.openArena === 'function') { ui.openArena(); return true; }
        if (ui.social && typeof ui.social.openArena === 'function') { ui.social.openArena(); return true; }
        if (game && game.social && typeof game.social.openArena === 'function') { game.social.openArena(); return true; }
        return false;
      };
      if (!tryOpen()) {
        const t0 = (typeof performance !== 'undefined' ? performance.now() : Date.now());
        const tick = () => {
          if (tryOpen()) return;
          const now = (typeof performance !== 'undefined' ? performance.now() : Date.now());
          if (now - t0 < 4500) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }
      return;
    }
    if (d === 'social') {
      const which = opts.tab || opts.which || null;
      const tryOpen = () => {
        if (ui.social && typeof ui.social.open === 'function') { ui.social.open(which); return true; }
        if (game && game.social && typeof game.social.open === 'function') { game.social.open(which); return true; }
        return false;
      };
      if (!tryOpen()) {
        const t0 = (typeof performance !== 'undefined' ? performance.now() : Date.now());
        const tick = () => {
          if (tryOpen()) return;
          const now = (typeof performance !== 'undefined' ? performance.now() : Date.now());
          if (now - t0 < 4500) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }
      return;
    }
  };

  ui.jumpTo = (dest, opts = {}) => {
    if (jumpLock) return;
    jumpLock = true;
    try { sfx.click && sfx.click(); } catch (_) { /* ignore */ }
    try {
      closeAllOverlays();
    } catch (_) { /* still open dest */ }
    const go = () => {
      try { openDest(dest, opts); }
      finally {
        jumpLock = false;
        queueDecorate();
      }
    };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(go);
    else go();
  };

  ui.jumpToHabitat = (speciesId) => {
    const hit = primaryHabitat(speciesId);
    if (!hit) {
      ui.jumpTo('spots');
      return;
    }
    closeAllOverlays();
    if (typeof ui.go === 'function') ui.go(hit.spotId, hit.mode);
    else ui.jumpTo('spots', { spotId: hit.spotId });
  };

  ui.closeAllOverlays = closeAllOverlays;
  ui.detectWfScreen = detectWfScreenSlimshi;
  ui.omniNavOpen = false;

  function paintOmni() {
    const existing = document.getElementById(OMNI_ID);
    if (existing) existing.remove();
    const zh = zhNow();
    const cur = detectWfScreenSlimshi();
    const backdrop = el('div', {
      id: OMNI_ID,
      class: 'fida-wf-omni',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': zh ? '导航' : 'Navigator',
      onclick: (e) => { if (e.target === backdrop) closeOmni(); }
    });
    const card = el('div', { class: 'fida-wf-omni-card paper', onclick: (e) => e.stopPropagation() });
    const head = el('div', { class: 'fida-wf-omni-head' },
      el('h2', {}, zh ? '🧭 切换去' : '🧭 Go somewhere'),
      el('p', {}, zh ? '任意界面一键直达 · 不必先关掉当前窗口' : 'Jump from any screen — no need to close first'),
      el('button', {
        type: 'button',
        class: 'x fida-wf-omni-x',
        'aria-label': zh ? '关闭' : 'Close',
        onclick: () => closeOmni()
      }, '×')
    );
    const grid = el('div', { class: 'fida-wf-omni-grid', role: 'list' });
    for (const id of WF_DESTS_SLIMSHI) {
      const meta = destMeta(id);
      const on = cur === id;
      const btn = el('button', {
        type: 'button',
        class: `fida-wf-omni-dest${on ? ' is-current' : ''}`,
        'data-wf-dest': id,
        role: 'listitem',
        onclick: () => {
          try { sfx.navTick && sfx.navTick(); } catch (_) { /* ignore */ }
          closeOmni();
          ui.jumpTo(id);
        }
      },
        el('span', { class: 'fida-wf-omni-ico', 'aria-hidden': 'true' }, meta.icon),
        el('span', { class: 'fida-wf-omni-copy' },
          el('b', {}, meta.title),
          el('small', {}, meta.sub),
          el('em', { class: 'fida-wf-omni-badge' }, on ? (zh ? '当前界面' : 'You are here') : liveStatus(id))
        )
      );
      grid.append(btn);
    }
    card.append(head, grid, el('div', { id: 'coop-omni-presence-slimshi', class: 'coop-omni-presence-slimshi' }));
    backdrop.append(card);
    const root = document.getElementById('ui') || document.body;
    root.append(backdrop);
    omniOpen = true;
    ui.omniNavOpen = true;
  }

  ui.toggleOmniNav = (force) => {
    const actuallyOpen = !!document.getElementById(OMNI_ID);
    omniOpen = actuallyOpen;
    ui.omniNavOpen = actuallyOpen;
    const want = force == null ? !actuallyOpen : !!force;
    if (!want) { closeOmni(); return; }
    try { sfx.navTick && sfx.navTick(); } catch (_) { /* ignore */ }
    paintOmni();
  };

  function buildChrome(hostDest) {
    const zh = zhNow();
    const wrap = el('div', { class: 'fida-wf-chrome', 'data-wf-host': hostDest });
    wrap.append(el('button', {
      type: 'button',
      class: 'fida-wf-omni-trigger',
      'data-wf-omni': '1',
      title: zh ? '切换去其他界面' : 'Jump to another screen',
      onclick: (e) => {
        e.preventDefault();
        e.stopPropagation();
        ui.toggleOmniNav(true);
      }
    }, zh ? '🧭 切换去 ▾' : '🧭 Go ▾'));
    const links = CTX[hostDest] || [];
    if (links.length) {
      const bar = el('div', { class: 'fida-wf-ctxbar', role: 'navigation', 'aria-label': zh ? '相关界面' : 'Related screens' });
      for (const [dest, ico, zhL, enL] of links) {
        bar.append(el('button', {
          type: 'button',
          class: 'fida-wf-ctx',
          'data-wf-jump': dest,
          title: zh ? zhL : enL,
          onclick: (e) => {
            e.preventDefault();
            e.stopPropagation();
            ui.jumpTo(dest);
          }
        }, `${ico} ${zh ? zhL : enL}`));
      }
      wrap.append(bar);
    }
    return wrap;
  }

  function decorateDexSpecies(detail) {
    if (!detail || detail.querySelector('.fida-wf-dex-acts')) return;
    const id = detail.getAttribute('data-species-id') || '';
    const sp = SPECIES[id];
    if (!sp) return;
    const zh = zhNow();
    const hit = primaryHabitat(id);
    const salt = isSaltwaterFish(id);
    const row = el('div', { class: 'fida-wf-dex-acts fida-wf-ctxbar' });
    row.append(el('button', {
      type: 'button',
      class: 'fida-wf-ctx fida-wf-ctx-strong',
      'data-wf-jump': 'spots',
      'data-wf-habitat': id,
      onclick: (e) => {
        e.stopPropagation();
        if (hit && typeof ui.go === 'function') {
          closeAllOverlays();
          ui.go(hit.spotId, hit.mode);
        } else ui.jumpTo('spots', hit ? { spotId: hit.spotId } : {});
      }
    }, zh ? '📍 前往高发钓场' : '📍 Go to prime swim'));
    row.append(el('button', {
      type: 'button',
      class: 'fida-wf-ctx',
      'data-wf-jump': 'armory',
      onclick: (e) => { e.stopPropagation(); ui.jumpTo('armory'); }
    }, zh ? '🧰 配对口钓具' : '🧰 Match tackle'));
    row.append(el('button', {
      type: 'button',
      class: 'fida-wf-ctx',
      'data-wf-jump': 'aquarium',
      onclick: (e) => {
        e.stopPropagation();
        ui.jumpTo('aquarium', { scene: salt ? 'tank_salt' : 'pond' });
      }
    }, zh ? '🏡 去鱼池/海缸观赏' : '🏡 View in pond/tank'));
    const hero = detail.querySelector('.dg-hero, .dg-sec');
    if (hero) detail.insertBefore(row, hero.nextSibling);
    else detail.prepend(row);
  }

  function decorateHost(host, dest) {
    if (!host || !host.isConnected) return;
    if (host.id === OMNI_ID || host.closest(`#${OMNI_ID}`)) return;
    if (dest === 'cook' && host.classList.contains('hidden')) return;
    const hasTrigger = !!host.querySelector('.fida-wf-omni-trigger');
    const hasCtx = !!host.querySelector('.fida-wf-ctxbar, [data-wf-jump]');
    if (!hasTrigger) {
      const chrome = buildChrome(dest);
      if (hasCtx) {
        const bar = chrome.querySelector('.fida-wf-ctxbar');
        if (bar) bar.remove();
      }
      const x = host.querySelector(':scope > .x');
      const h2 = host.querySelector(':scope > h2, :scope > .arm-head, :scope > .dg-banner, :scope > .aq-head-row, :scope > .ttl, :scope > .wh-title-row, :scope > .arena-head');
      if (x && x.nextSibling) host.insertBefore(chrome, x.nextSibling);
      else if (h2) host.insertBefore(chrome, h2);
      else host.prepend(chrome);
    }
    if (dest === 'dex') {
      const detail = host.querySelector('.dg-detail');
      if (detail) decorateDexSpecies(detail);
    }
    if (dest === 'spots' && host.id === 'map') {
      host.setAttribute('data-wf-screen', 'spots');
    }
  }

  function decorateAll() {
    for (const spec of HOSTS) {
      const node = document.querySelector(spec.sel);
      if (node) decorateHost(node, spec.dest);
    }
  }

  function queueDecorate() {
    if (decorateQueued) return;
    decorateQueued = true;
    const run = () => { decorateQueued = false; decorateAll(); };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
    else run();
  }

  const root = document.getElementById('ui') || document.body;
  const mo = new MutationObserver(() => queueDecorate());
  mo.observe(root, { childList: true, subtree: true });
  queueDecorate();

  const onKey = (e) => {
    if (!e || e.repeat) return;
    if (typingFocus(e.target) || typingFocus(document.activeElement)) return;
    if (e.code === 'Escape' && omniOpen) {
      e.preventDefault();
      e.stopPropagation();
      closeOmni();
      return;
    }
    const pal = ((e.code === 'KeyK' || e.key === 'k' || e.key === 'K') && (e.ctrlKey || e.metaKey) && !e.altKey);
    const gee = ((e.code === 'KeyG' || e.key === 'g' || e.key === 'G') && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey);
    if (!pal && !gee) return;
    e.preventDefault();
    e.stopPropagation();
    ui.toggleOmniNav();
  };
  window.addEventListener('keydown', onKey, true);

  bus.on('pet-changed', () => {
    if (typeof ui.renderWhere === 'function') ui.renderWhere();
    else if (typeof ui.refresh === 'function') ui.refresh();
    const omni = document.getElementById(OMNI_ID);
    if (omni) paintOmni();
  });
  bus.on('pet-shore-toggled', () => {
    if (typeof ui.refresh === 'function') ui.refresh();
  });

  ui._wfObserver = mo;
  ui.wfVersion = WF_VERSION_SLIMSHI;
  return ui;
}
