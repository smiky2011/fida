/* SW v30 Real-player same-spot presence + trophy broadcasts.
   Fail-open: unreachable /api/* is a silent no-op with 0 boot work and 0 console errors.
   Auto-interval is skipped under ?probe=1 / ?manual / __FIDA_FAST_TEST__ unless pulse({force:true}). */

import { bus } from './core_slimshi.js';
import { SPECIES, SPOTS } from './content_slimshi.js';
import { profile, isDev } from './profile_slimshi.js';

const PULSE_MS = 25000;
const FETCH_MS = 2200;
const STYLE_ID = 'coop-presence-style-slimshi';
const TOAST_ID = 'coop-trophy-toast-slimshi';
const BOT_NAME_RE = /bot|npc|dummy|fake|robot|电脑钓手|机器人/i;

const zhNow = () => !(profile.settings && profile.settings.lang === 'en');
const tr = (a, b) => (zhNow() ? a : b);
const spName = (id) => {
  const sp = SPECIES[id];
  return sp ? (zhNow() ? sp.zh : sp.en) : String(id || '');
};
const spotName = (id) => {
  const sp = SPOTS.find((s) => s.id === id);
  return sp ? (zhNow() ? sp.zh : sp.en) : String(id || '');
};
const fmtKg = (kg) => {
  const n = Number(kg);
  if (!Number.isFinite(n)) return '—';
  return n.toFixed(1);
};

function isFastTest() {
  try {
    if (typeof window !== 'undefined' && window.__FIDA_FAST_TEST__) return true;
    const q = (typeof location !== 'undefined' && location.search) || '';
    return /[?&](probe|manual)\b/.test(q);
  } catch (_) {
    return false;
  }
}

function ensureStyle() {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
  const el = document.createElement('style');
  el.id = STYLE_ID;
  el.textContent = `
#coop-trophy-toast-slimshi{position:absolute;top:64px;right:14px;z-index:8;display:flex;flex-direction:column;gap:6px;align-items:flex-end;pointer-events:none;max-width:min(340px,46vw);}
#hud.hud-zen ~ #coop-trophy-toast-slimshi,#hud.hud-zen #coop-trophy-toast-slimshi,#hud.hud-focus-cast #coop-trophy-toast-slimshi{display:none!important;}
.coop-toast-card-slimshi{pointer-events:auto;font-family:var(--serif);font-size:13px;line-height:1.4;padding:8px 12px;border-radius:14px;color:var(--ink);background:var(--hud-paper-strong);box-shadow:var(--hud-shadow);backdrop-filter:blur(16px) saturate(150%);-webkit-backdrop-filter:blur(16px) saturate(150%);max-width:100%;}
.coop-toast-card-slimshi button{min-height:28px;margin-top:4px;padding:4px 10px;border-radius:999px;border:0;font:inherit;font-size:12px;cursor:pointer;background:rgba(32,96,72,.14);color:var(--ink);}
.coop-spot-badge-slimshi,.coop-spot-roll-row-slimshi,.coop-omni-row-slimshi,.coop-tl-peer-slimshi{font-size:12px;line-height:1.35;color:var(--ink);}
.coop-spot-badge-slimshi{display:inline-flex;align-items:center;gap:4px;margin:4px 0 8px;padding:4px 8px;border-radius:999px;background:rgba(46,168,122,.12);}
.coop-spot-roll-slimshi{display:flex;flex-direction:column;gap:3px;margin:8px 0 4px;}
.coop-tl-peers-slimshi{display:flex;flex-direction:column;gap:4px;margin-top:4px;max-width:100%;}
.coop-tl-peers-slimshi[hidden]{display:none!important;}
.coop-tl-peers-slimshi button{min-height:28px;min-width:44px;padding:4px 8px;border-radius:10px;border:0;font:inherit;font-size:12px;cursor:pointer;background:rgba(255,255,255,.55);}
.coop-omni-presence-slimshi{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;}
.coop-omni-row-slimshi{font-size:12px;padding:3px 8px;border-radius:999px;background:rgba(46,168,122,.12);}
#hud.narrow .coop-toast-card-slimshi,#hud.short-landscape .coop-toast-card-slimshi{font-size:12px;padding:6px 10px;}
`;
  document.head.append(el);
}

function el(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') node.className = v;
    else if (k === 'html') node.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
    else if (v === false || v == null) continue;
    else if (k === 'hidden') { if (v) node.hidden = true; }
    else node.setAttribute(k, v === true ? '' : String(v));
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    node.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return node;
}

async function fetchPulse(body, timeoutMs = FETCH_MS) {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let timer = 0;
  try {
    if (ctrl) timer = setTimeout(() => { try { ctrl.abort(); } catch (_) {} }, timeoutMs);
    const res = await fetch('./api/presence_pulse', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {}),
      signal: ctrl ? ctrl.signal : undefined
    });
    if (!res || !res.ok) return null;
    const data = await res.json();
    return data && data.ok ? data : null;
  } catch (_) {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function currentSpotMode(game) {
  const spot = game && game.spotDef && game.spotDef.id && game.modeId !== 'raid' ? game.spotDef.id : null;
  const mode = game && game.modeId && game.modeId !== 'raid' ? game.modeId : null;
  return { spot, mode };
}

function realName(name) {
  const s = String(name || '').trim();
  if (!s || BOT_NAME_RE.test(s)) return '';
  return s;
}

export function createCoopPresence(game, ui) {
  const state = {
    spots: {},
    sameSpotPeers: [],
    recentTrophies: [],
    lastAt: 0,
    seededTrophies: false,
    seenTrophyIds: new Set(),
    pulsing: false
  };

  const getState = () => ({
    spots: { ...state.spots },
    sameSpotPeers: state.sameSpotPeers.slice(),
    recentTrophies: state.recentTrophies.slice(),
    lastAt: state.lastAt
  });

  function paintSpotMap() {
    const map = document.getElementById('map');
    if (!map) return;
    const side = map.querySelector('.map-side, .side');
    if (!side) return;
    const title = side.querySelector('h3');
    const selected = SPOTS.find((s) => title && (title.textContent || '').trim() === (zhNow() ? s.zh : s.en))
      || SPOTS.find((s) => s.id === (profile.lastSpot || ''));
    const n = selected ? Number(state.spots[selected.id] || 0) : 0;
    let badge = side.querySelector('.coop-spot-badge-slimshi');
    if (!badge) {
      badge = el('div', { class: 'coop-spot-badge-slimshi', 'data-coop-spot-badge': '1' });
      if (title && title.parentNode) title.insertAdjacentElement('afterend', badge);
      else side.prepend(badge);
    }
    if (selected) badge.setAttribute('data-coop-spot', selected.id);
    badge.textContent = n > 0
      ? tr(`🟢 ${n} 人在钓`, `🟢 ${n} fishing`)
      : tr('🟢 0 人在钓', '🟢 0 fishing');
    let roll = side.querySelector('#coop-spot-roll-slimshi');
    if (!roll) {
      roll = el('div', { id: 'coop-spot-roll-slimshi', class: 'coop-spot-roll-slimshi' });
      const acts = side.querySelector('.acts');
      if (acts) acts.insertAdjacentElement('beforebegin', roll);
      else side.append(roll);
    }
    roll.replaceChildren();
    const rows = Object.entries(state.spots).filter(([, c]) => Number(c) > 0);
    for (const [id, c] of rows) {
      roll.append(el('div', {
        class: 'coop-spot-roll-row-slimshi',
        'data-coop-spot': id
      }, tr(`🟢 ${c} 人在钓 · ${spotName(id)}`, `🟢 ${c} fishing · ${spotName(id)}`)));
    }
  }

  function paintWayfinding() {
    const total = Object.values(state.spots).reduce((a, b) => a + Number(b || 0), 0);
    const dest = document.querySelector('#fida-omni-nav-slimshi [data-wf-dest="spots"] .fida-wf-omni-badge');
    if (dest && total > 0) {
      dest.textContent = tr(`🟢 ${total} 人在钓`, `🟢 ${total} fishing`);
    }
    const slot = document.getElementById('coop-omni-presence-slimshi');
    if (!slot) return;
    slot.replaceChildren();
    const rows = Object.entries(state.spots).filter(([, c]) => Number(c) > 0);
    for (const [id, c] of rows) {
      slot.append(el('span', {
        class: 'coop-omni-row-slimshi',
        'data-coop-spot': id
      }, tr(`🟢 ${c} 人在钓 · ${spotName(id)}`, `🟢 ${c} fishing · ${spotName(id)}`)));
    }
  }

  function paintTlDrawer() {
    const tl = document.getElementById('tl');
    const box = document.getElementById('coop-tl-peers-slimshi');
    if (!box) return;
    const folded = !!(tl && tl.classList.contains('tl-folded'));
    const peers = state.sameSpotPeers.filter((p) => realName(p.name));
    if (folded || !peers.length) {
      box.hidden = true;
      box.replaceChildren();
      return;
    }
    box.hidden = false;
    box.replaceChildren(
      el('div', { class: 'coop-tl-peer-slimshi' },
        tr(`同场 ${peers.length} 位钓友`, `${peers.length} co-anglers here`)),
      ...peers.slice(0, 6).map((p) => el('div', { class: 'coop-tl-peer-slimshi', 'data-coop-peer': String(p.id) },
        `${realName(p.name)}${p.mode ? ` · ${p.mode}` : ''}`)),
      el('button', {
        type: 'button',
        class: 'tiny-ok',
        onclick: () => { try { if (ui && ui.jumpTo) ui.jumpTo('arena'); } catch (_) {} }
      }, tr('邀同场钓友竞技', 'Invite to arena')),
      el('button', {
        type: 'button',
        class: 'tiny-ok',
        onclick: () => { try { if (ui && ui.jumpTo) ui.jumpTo('social'); } catch (_) {} }
      }, tr('看同场钓友鱼塘', 'Visit co-angler ponds'))
    );
  }

  function ensureToastHost() {
    let host = document.getElementById(TOAST_ID);
    if (host) return host;
    host = el('div', { id: TOAST_ID });
    const root = document.getElementById('ui') || document.body;
    root.append(host);
    return host;
  }

  function showTrophyToast(item) {
    const hud = document.getElementById('hud');
    if (hud && hud.classList.contains('hud-zen')) return;
    const name = realName(item.userName);
    if (!name) return;
    const host = ensureToastHost();
    const msg = tr(
      `🎉 钓友 ${name} 在${spotName(item.spot)}擒获 ${fmtKg(item.weightKg)}kg ${spName(item.species)}！`,
      `🎉 Angler ${name} landed ${fmtKg(item.weightKg)}kg ${spName(item.species)} at ${spotName(item.spot)}!`
    );
    const card = el('div', { class: 'coop-toast-card-slimshi', 'data-coop-catch': String(item.catchId) },
      el('div', {}, msg),
      el('button', {
        type: 'button',
        class: 'tiny-ok',
        onclick: () => { try { if (ui && ui.jumpTo) ui.jumpTo('social'); } catch (_) {} }
      }, tr('去看鱼塘', 'Open social'))
    );
    host.append(card);
    while (host.children.length > 2) host.firstChild.remove();
    setTimeout(() => {
      try { card.remove(); } catch (_) {}
    }, 6400);
  }

  function applyPayload(data) {
    if (!data || typeof data !== 'object') return;
    const spots = (data.spots && typeof data.spots === 'object') ? data.spots : {};
    const cleanSpots = {};
    for (const [k, v] of Object.entries(spots)) {
      const n = Number(v);
      if (n > 0 && SPOTS.some((s) => s.id === k && s.id !== 'neighbor')) cleanSpots[k] = n;
    }
    state.spots = cleanSpots;
    state.sameSpotPeers = Array.isArray(data.sameSpotPeers)
      ? data.sameSpotPeers.filter((p) => p && realName(p.name)).map((p) => ({
        id: p.id, name: realName(p.name), mode: p.mode || null
      }))
      : [];
    const trophies = Array.isArray(data.recentTrophies) ? data.recentTrophies : [];
    state.recentTrophies = trophies.filter((t) => t && realName(t.userName) && t.catchId != null);
    if (!state.seededTrophies) {
      for (const t of state.recentTrophies) state.seenTrophyIds.add(t.catchId);
      state.seededTrophies = true;
    } else {
      for (const t of state.recentTrophies) {
        if (state.seenTrophyIds.has(t.catchId)) continue;
        state.seenTrophyIds.add(t.catchId);
        showTrophyToast(t);
      }
    }
    state.lastAt = Date.now();
    paintSpotMap();
    paintWayfinding();
    paintTlDrawer();
  }

  async function pulse(opts = {}) {
    const force = !!(opts && opts.force);
    if (!force && isFastTest()) return getState();
    if (state.pulsing) return getState();
    state.pulsing = true;
    try {
      const { spot, mode } = currentSpotMode(game);
      const data = await fetchPulse({
        spot,
        mode,
        devMode: !!isDev,
        presence: { spot, mode, devMode: !!isDev }
      });
      if (data) applyPayload(data);
    } catch (_) {
      /* fail-open */
    } finally {
      state.pulsing = false;
    }
    return getState();
  }

  function paintAll() {
    paintSpotMap();
    paintWayfinding();
    paintTlDrawer();
  }

  ensureStyle();
  let paintQueued = false;
  const queuePaint = () => {
    if (paintQueued) return;
    paintQueued = true;
    const kick = () => { paintQueued = false; paintAll(); };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(kick);
    else setTimeout(kick, 0);
  };
  try {
    const origMap = ui && ui.map;
    if (typeof origMap === 'function' && !ui._coopMapWrappedSlimshi) {
      ui._coopMapWrappedSlimshi = true;
      ui.map = (...args) => {
        const r = origMap.apply(ui, args);
        queuePaint();
        return r;
      };
    }
    const origOmni = ui && ui.toggleOmniNav;
    if (typeof origOmni === 'function' && !ui._coopOmniWrappedSlimshi) {
      ui._coopOmniWrappedSlimshi = true;
      ui.toggleOmniNav = (...args) => {
        const r = origOmni.apply(ui, args);
        queuePaint();
        return r;
      };
    }
    const origWhere = ui && ui.renderWhere;
    if (typeof origWhere === 'function' && !ui._coopWhereWrappedSlimshi) {
      ui._coopWhereWrappedSlimshi = true;
      ui.renderWhere = (...args) => {
        const r = origWhere.apply(ui, args);
        queuePaint();
        return r;
      };
    }
  } catch (_) { /* ignore */ }
  try {
    bus.on('spot-loaded', () => { queuePaint(); if (!isFastTest()) void pulse(); });
  } catch (_) { /* ignore */ }

  let timer = 0;
  if (!isFastTest() && typeof window !== 'undefined') {
    const start = () => {
      void pulse();
      if (timer) clearInterval(timer);
      timer = setInterval(() => { void pulse(); }, PULSE_MS);
    };
    const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 1800));
    idle(() => start(), { timeout: 4000 });
  }

  return { pulse, getState, paint: paintAll, state };
}

function tryAttach() {
  const F = typeof window !== 'undefined' ? window.__fida : null;
  if (!F || !F.game || !F.ui || F.coopPresence) return Boolean(F && F.coopPresence);
  const api = createCoopPresence(F.game, F.ui);
  F.coopPresence = api;
  F.game.coopPresence = api;
  return true;
}

if (!tryAttach()) {
  const boot = setInterval(() => {
    if (tryAttach()) clearInterval(boot);
  }, 80);
  setTimeout(() => { try { clearInterval(boot); } catch (_) {} }, 20000);
}

export const COOP_PRESENCE_VERSION_SLIMSHI = 30;
