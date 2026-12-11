import { SPOTS, MODES } from './content_slimshi.js';
import { profile, save, isDev } from './profile_slimshi.js';
import { GEAR, setGear } from './gear_slimshi.js';
import { sfx } from './audio_slimshi.js';

const ARENA_STYLE_ID = 'fida-arena-style-slimshi';
const ROOM_POLL_MS = 2000;
const LOBBY_POLL_MS = 6000;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const tr = (zhNow, a, b) => (zhNow() ? a : b);
const fmtKg = (kg) => {
  const n = Number(kg) || 0;
  return n >= 10 ? n.toFixed(1) : n.toFixed(2);
};
const fmtTime = (sec) => {
  const s = Math.max(0, Math.ceil(Number(sec) || 0));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
};
const roomCodeDisplay = (code) => {
  const raw = String(code || '').trim().toUpperCase();
  return raw.length === 6 ? `${raw.slice(0, 2)}-${raw.slice(2)}` : raw;
};

function injectArenaStyles() {
  if (typeof document === 'undefined' || document.getElementById(ARENA_STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = ARENA_STYLE_ID;
  st.textContent = `
    #arena-modal-slimshi.arena-paper,#arena-room-slimshi.arena-paper{display:flex;flex-direction:column;gap:12px;max-width:min(980px,100%);}
    .arena-kicker{font-size:12px;font-weight:700;color:#7a5418;letter-spacing:.06em;text-transform:uppercase}
    .arena-head{display:flex;flex-wrap:wrap;align-items:flex-start;justify-content:space-between;gap:10px;padding:12px 14px;border-radius:18px;background:linear-gradient(135deg,#fff9f0 0%,#edf6ff 58%,#eef9f2 100%);border:1px solid rgba(183,139,71,.24)}
    .arena-head h2{margin:0;font:700 20px/1.1 var(--serif);color:#16334d}
    .arena-head p{margin:6px 0 0;font-size:13px;line-height:1.55;color:#47657f}
    .arena-badges,.arena-row,.arena-acts,.arena-live-grid,.arena-shop-grid,.arena-room-grid,.arena-seg,.arena-create-grid{display:flex;flex-wrap:wrap;gap:8px}
    .arena-badge,.arena-pill,.arena-slot small,.arena-mini{display:inline-flex;align-items:center;gap:5px;padding:4px 10px;border-radius:999px;border:1px solid rgba(68,101,132,.18);background:#fff;font-size:12px;color:#35546d}
    .arena-pill.on{background:#1d6f59;color:#fff;border-color:#1d6f59;font-weight:700}
    .arena-seg{gap:6px}
    .arena-seg button,.arena-slot button,.arena-shop-card button,.arena-acts .btn,.arena-room-card .btn{min-height:38px}
    .arena-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px}
    .arena-card,.arena-room-card,.arena-shop-card,.arena-rank-card{padding:12px 13px;border-radius:16px;background:rgba(255,255,255,.92);border:1px solid rgba(66,102,136,.16);box-shadow:0 6px 18px -14px rgba(18,44,66,.22)}
    .arena-card h3,.arena-shop-card h4,.arena-room-card h4,.arena-rank-card h4{margin:0 0 6px;color:#183852}
    .arena-card p,.arena-room-card p,.arena-shop-card p,.arena-rank-card p{margin:0;font-size:12.5px;line-height:1.55;color:#496986}
    .arena-create-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px}
    .arena-field{display:flex;flex-direction:column;gap:6px}
    .arena-field label{font-size:12px;font-weight:700;color:#37536c}
    .arena-field input,.arena-field select{min-height:40px;padding:8px 11px;border-radius:12px;border:1px solid rgba(70,102,132,.2);background:#fff;color:#17344c;font-size:13px}
    .arena-slots{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px}
    .arena-slot{display:flex;flex-direction:column;gap:6px;padding:10px 11px;border-radius:14px;background:#f7fbff;border:1px solid rgba(94,138,178,.18)}
    .arena-slot.ready{background:linear-gradient(135deg,#effbf4 0%,#f7fffb 100%);border-color:rgba(34,145,92,.28)}
    .arena-slot.host{box-shadow:inset 3px 0 0 #f1be53}
    .arena-rank-list{display:flex;flex-direction:column;gap:8px}
    .arena-rank-card{display:flex;align-items:center;justify-content:space-between;gap:10px}
    .arena-rank-card.top1{background:linear-gradient(135deg,#fff6da 0%,#fffdf2 100%);border-color:#e8c66d}
    .arena-rank-card.top2{background:linear-gradient(135deg,#eef5fd 0%,#fcfdff 100%);border-color:#bfd6ec}
    .arena-rank-card.top3{background:linear-gradient(135deg,#fff0e4 0%,#fffaf5 100%);border-color:#e8bf9c}
    .arena-rank-meta{display:flex;flex-direction:column;gap:3px;min-width:0}
    .arena-rank-name{font-weight:700;color:#17324b}
    .arena-rank-sub{font-size:12px;color:#597790}
    .arena-room-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:10px}
    .arena-room-card{display:flex;flex-direction:column;gap:8px}
    .arena-room-card .arena-top{display:flex;justify-content:space-between;gap:8px;align-items:flex-start}
    .arena-note{font-size:12px;line-height:1.6;color:#55718a}
    .arena-empty{padding:12px 14px;border-radius:14px;background:#f7fbff;border:1px dashed rgba(102,136,170,.26);color:#4d6c86;font-size:13px}
    .arena-status-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
    .arena-status-dot{width:9px;height:9px;border-radius:999px;background:#9aa8b6}
    .arena-status-dot.on{background:#2cc57d;box-shadow:0 0 0 4px rgba(44,197,125,.14)}
    #arena-hud-slimshi{position:fixed;top:88px;left:14px;z-index:140;display:flex;flex-direction:column;gap:8px;pointer-events:none}
    #arena-hud-slimshi .arena-hud-card{min-width:min(360px,calc(100vw - 28px));max-width:min(420px,calc(100vw - 28px));pointer-events:auto;padding:10px 12px;border-radius:18px;background:rgba(255,250,242,.96);border:1px solid rgba(178,132,64,.28);box-shadow:0 12px 32px rgba(16,28,40,.18);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px)}
    .arena-hud-top{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px}
    .arena-hud-title{font:700 13px/1.25 var(--serif);color:#16344e}
    .arena-hud-code{font-size:12px;color:#7d571e}
    .arena-hud-ranks{display:flex;flex-direction:column;gap:6px;margin-top:8px}
    .arena-hud-row{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 8px;border-radius:12px;background:rgba(255,255,255,.72);font-size:12.5px}
    .arena-hud-row.me{border:1px solid rgba(87,67,182,.24);background:rgba(244,239,255,.88)}
    .arena-hud-row b{color:#14324a}
    .arena-hud-actions{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
    .arena-hud-actions button{pointer-events:auto}
    .arena-hud-drawer{display:flex;flex-direction:column;gap:8px;margin-top:8px;padding-top:8px;border-top:1px dashed rgba(93,126,155,.22)}
    @media (max-width:640px){
      #arena-hud-slimshi{top:72px;left:10px;right:10px}
      #arena-hud-slimshi .arena-hud-card{min-width:0;max-width:none}
      .arena-create-grid,.arena-room-grid,.arena-grid{grid-template-columns:1fr}
    }
    .arena-body{min-width:0;display:flex;flex-direction:column;gap:inherit}
    @media (max-height:500px){
      .arena-head{padding:6px 10px;gap:6px}
      .arena-head h2{font-size:18px}
      .arena-head p{margin:2px 0 0;font-size:12px}
      #arena-modal-slimshi.arena-paper{gap:6px}
      .arena-body,.arena-grid,.arena-room-grid,.arena-create-grid{min-height:55dvh}
    }
    @media (max-height:640px){
      .arena-head h2{font-size:19px}
      .arena-body,.arena-grid,.arena-room-grid,.arena-create-grid{min-height:55dvh}
    }
  `;
  document.head.appendChild(st);
}

function shallowClone(obj, dflt) {
  try {
    return JSON.parse(JSON.stringify(obj != null ? obj : dflt));
  } catch (_) {
    return JSON.parse(JSON.stringify(dflt));
  }
}

export function createArenaSystem({ game, ui, social, apiCall, refreshMe }) {
  injectArenaStyles();
  const h = ui.h;
  const zh = () => profile.settings.lang !== 'en';
  const state = {
    modal: null,
    room: null,
    lobby: [],
    roomPoll: 0,
    lobbyPoll: 0,
    overlay: null,
    drawerOpen: false,
    podiumShownFor: '',
    gearSnapshot: null,
    activeRoomId: '',
    loadoutKey: '',
    appliedChumUntil: 0,
    knownCatchIds: new Set(),
  };

  const scoreLabel = (room, player) => {
    if (!room || !player) return '';
    if (room.winRule === 'biggest_single') {
      return tr(zh, `单尾 ${fmtKg(player.bestKg)} kg`, `Best ${fmtKg(player.bestKg)} kg`);
    }
    if (room.winRule === 'total_count') {
      return tr(zh, `总尾数 ${player.fishCount || 0}`, `${player.fishCount || 0} fish`);
    }
    return tr(zh, `总重量 ${fmtKg(player.totalKg)} kg`, `${fmtKg(player.totalKg)} kg`);
  };

  const roomRuleName = (rule) => ({
    total_weight: tr(zh, '总重量', 'Total Weight'),
    biggest_single: tr(zh, '单尾鱼王', 'Biggest Single'),
    total_count: tr(zh, '总尾数', 'Total Count'),
  }[rule] || rule);

  const modeName = (mode) => (MODES[mode] ? (zh() ? MODES[mode].zh : MODES[mode].en) : mode || '');
  const spotName = (spot) => {
    const def = SPOTS.find((x) => x.id === spot);
    return def ? (zh() ? def.zh : def.en) : (spot || '');
  };

  const availableSpots = () => SPOTS.filter((spot) => Array.isArray(spot.modes) && spot.modes.some((mode) => mode !== 'raid'));
  const spotModes = (spotId) => {
    const def = availableSpots().find((spot) => spot.id === spotId);
    return def ? def.modes.filter((mode) => mode !== 'raid') : ['tai'];
  };

  function getMe(room) {
    if (!room || !social.user) return null;
    return Array.isArray(room.players) ? room.players.find((p) => p.user === social.user.id) || null : null;
  }

  function ensureProfileBuckets() {
    profile.rods = profile.rods || {};
    profile.baits = profile.baits || {};
    profile.lures = profile.lures || {};
    profile.flies = profile.flies || {};
    profile.line = profile.line || {};
    profile.drag = profile.drag || {};
    profile.gear = profile.gear || {};
  }

  function snapshotLoadout(roomId) {
    ensureProfileBuckets();
    state.gearSnapshot = {
      roomId,
      gear: shallowClone(profile.gear, {}),
      line: shallowClone(profile.line, {}),
      bait: profile.bait || 'dough',
      lure: profile.lure || 'minnow',
      fly: profile.fly || 'dry',
      rods: shallowClone(profile.rods, {}),
      baits: shallowClone(profile.baits, {}),
      lures: shallowClone(profile.lures, {}),
      flies: shallowClone(profile.flies, {}),
      drag: shallowClone(profile.drag, {}),
      chum: Number(profile.chum) || 0,
    };
  }

  function restoreLoadout(reason = '') {
    if (!state.gearSnapshot) return;
    const snap = state.gearSnapshot;
    profile.gear = shallowClone(snap.gear, {});
    profile.line = shallowClone(snap.line, {});
    profile.bait = snap.bait;
    profile.lure = snap.lure;
    profile.fly = snap.fly;
    profile.rods = shallowClone(snap.rods, {});
    profile.baits = shallowClone(snap.baits, {});
    profile.lures = shallowClone(snap.lures, {});
    profile.flies = shallowClone(snap.flies, {});
    profile.drag = shallowClone(snap.drag, {});
    save();
    state.gearSnapshot = null;
    state.activeRoomId = '';
    state.loadoutKey = '';
    state.appliedChumUntil = 0;
    state.knownCatchIds.clear();
    if (reason) ui.toast(reason);
  }

  function powerFor(mode, tier) {
    const defs = {
      tai: ['p28', 'p37', 'p37'],
      lure: ['ML', 'M', 'MH'],
      sea: ['M', 'H', 'XH'],
      fly: ['w5', 'w5', 'w8'],
      ice: ['L', 'M', 'M'],
    };
    const ids = defs[mode] || [];
    const picked = ids[clamp((tier || 1) - 1, 0, ids.length - 1)];
    return picked || ((GEAR[mode] && GEAR[mode].powers && GEAR[mode].powers[Math.floor((GEAR[mode].powers.length - 1) * 0.5)]) || {}).id;
  }

  function lineForMode(mode, tier) {
    const defs = {
      tai: ['l10', 'l20', 'l40'],
      lure: ['l10', 'l20', 'l40'],
      sea: ['l20', 'l40', 'l80'],
      fly: ['l10', 'l20', 'l40'],
      ice: ['l06', 'l10', 'l20'],
    };
    return (defs[mode] || ['l10'])[clamp((tier || 1) - 1, 0, 2)];
  }

  function lureForMode(mode, tier) {
    const defs = {
      tai: ['worm', 'corn', 'red'],
      lure: ['softbait', 'spinner', 'vib'],
      sea: ['jig', 'jig', 'jig'],
      fly: ['dry', 'nymph', 'streamer'],
      ice: ['worm', 'red', 'red'],
    };
    return (defs[mode] || ['dough'])[clamp((tier || 1) - 1, 0, 2)];
  }

  function dragForTier(mode, tier) {
    const base = { tai: 0.45, lure: 0.45, sea: 0.4, fly: 0.45, ice: 0.45 }[mode] || 0.45;
    return clamp(base + (Math.max(1, tier || 1) - 1) * 0.12, 0.35, 0.92);
  }

  function applyChumPulse(player) {
    if (!player || !game || !game.doChum) return;
    if (!(Number(player.chumUntil) > 0) || Number(player.chumUntil) <= state.appliedChumUntil) return;
    state.appliedChumUntil = Number(player.chumUntil) || 0;
    const oldChum = Number(profile.chum) || 0;
    profile.chum = oldChum + 1;
    try {
      game.doChum();
    } catch (_) {
      profile.chum = oldChum;
      save();
    }
  }

  function applyCompetitiveLoadout(room) {
    const me = getMe(room);
    if (!me || room.state !== 'active') return;
    if (!state.gearSnapshot || state.gearSnapshot.roomId !== room.roomId) snapshotLoadout(room.roomId);
    ensureProfileBuckets();
    const mode = room.mode || 'tai';
    const rodTier = clamp(me.rodTier || 1, 1, 3);
    const baitTier = clamp(me.baitTier || 1, 1, 3);
    const speedTier = clamp(me.speedTier || 1, 1, 3);
    const loadoutKey = [room.roomId, mode, rodTier, baitTier, speedTier].join(':');
    if (state.loadoutKey === loadoutKey) {
      applyChumPulse(me);
      return;
    }
    state.loadoutKey = loadoutKey;
    const lineId = lineForMode(mode, rodTier);
    const powerId = powerFor(mode, rodTier);
    const lureId = lureForMode(mode, baitTier);
    if (powerId) {
      profile.rods[`${mode}:${powerId}`] = true;
      setGear(mode, { power: powerId });
    }
    profile.line[mode] = lineId;
    if (mode === 'fly') {
      profile.flies[lureId] = true;
      profile.fly = lureId;
    } else if (mode === 'lure' || mode === 'sea') {
      profile.lures[lureId] = true;
      profile.lure = lureId;
    } else {
      profile.baits[lureId] = true;
      profile.bait = lureId;
    }
    profile.drag[mode] = dragForTier(mode, speedTier);
    save();
    applyChumPulse(me);
  }

  function closeArenaModal() {
    if (!state.modal || !state.modal.close) return;
    const close = state.modal.close;
    state.modal = null;
    close();
  }

  function clearLobbyPoll() {
    if (state.lobbyPoll) clearInterval(state.lobbyPoll);
    state.lobbyPoll = 0;
  }

  function clearRoomPoll() {
    if (state.roomPoll) clearInterval(state.roomPoll);
    state.roomPoll = 0;
  }

  function destroyOverlay() {
    if (state.overlay && state.overlay.parentNode) state.overlay.parentNode.removeChild(state.overlay);
    state.overlay = null;
  }

  function ensureOverlay() {
    if (typeof document === 'undefined') return null;
    if (state.overlay && state.overlay.isConnected) return state.overlay;
    const host = document.createElement('div');
    host.id = 'arena-hud-slimshi';
    document.body.appendChild(host);
    state.overlay = host;
    return host;
  }

  async function apiWrap(name, body = {}, opts = {}) {
    const res = await apiCall(name, body, opts);
    if (!res.ok && res.msg) ui.toast(res.msg);
    return res;
  }

  async function leaveRoomAndReset(roomId) {
    if (roomId && social.user && social.online) {
      await apiCall('arena_leave', { roomId }, { timeout: 9000 }).catch(() => null);
    }
    state.room = null;
    destroyOverlay();
    restoreLoadout(tr(zh, '竞技房对决已收官，已恢复你的个人装备。', 'Arena session ended and your personal loadout was restored.'));
    renderModalBody();
  }

  function renderOverlay() {
    if (!state.room || state.room.state !== 'active') {
      destroyOverlay();
      return;
    }
    const host = ensureOverlay();
    if (!host) return;
    const me = getMe(state.room);
    const remain = Math.max(0, (Number(state.room.endsAt) || 0) - (Number(state.room.serverTime) || Date.now() / 1000));
    host.innerHTML = '';
    const card = document.createElement('div');
    card.className = 'arena-hud-card';
    const title = document.createElement('div');
    title.className = 'arena-hud-top';
    title.innerHTML = `
      <div>
        <div class="arena-hud-title">${tr(zh, `⏱️ ${fmtTime(remain)} · ${spotName(state.room.spot)} · ${modeName(state.room.mode)}`, `⏱️ ${fmtTime(remain)} · ${spotName(state.room.spot)} · ${modeName(state.room.mode)}`)}</div>
        <div class="arena-hud-code">${tr(zh, `房号 ${roomCodeDisplay(state.room.code)} · ${roomRuleName(state.room.winRule)}`, `Room ${roomCodeDisplay(state.room.code)} · ${roomRuleName(state.room.winRule)}`)}</div>
      </div>
      <div class="arena-badge">${tr(zh, `奖池 ${state.room.prizePoolCoins || 0} 金币`, `${state.room.prizePoolCoins || 0} coins`)}</div>
    `;
    card.appendChild(title);
    const ranks = document.createElement('div');
    ranks.className = 'arena-hud-ranks';
    for (const player of (state.room.players || []).slice(0, 8)) {
      const row = document.createElement('div');
      row.className = `arena-hud-row${me && player.user === me.user ? ' me' : ''}`;
      row.innerHTML = `<b>${player.rank}. ${player.name}</b><span>${scoreLabel(state.room, player)}</span>`;
      ranks.appendChild(row);
    }
    card.appendChild(ranks);
    const actions = document.createElement('div');
    actions.className = 'arena-hud-actions';
    const toggler = h('button', { class: 'btn sm', onclick: () => { state.drawerOpen = !state.drawerOpen; renderOverlay(); } },
      state.drawerOpen ? tr(zh, '收起赛事补给', 'Hide Upgrades') : tr(zh, '⚡ 换装/打窝', '⚡ Upgrades'));
    const openBtn = h('button', { class: 'btn sm', onclick: () => open() }, tr(zh, '🏁 房况', '🏁 Room'));
    const wealthBtn = h('button', { class: 'btn sm', onclick: () => ui.openWealthHub && ui.openWealthHub('topup') }, tr(zh, '💎 赛事补给坊', '💎 Wealth Hub'));
    actions.append(toggler, openBtn, wealthBtn);
    card.appendChild(actions);
    if (state.drawerOpen && me) {
      const drawer = document.createElement('div');
      drawer.className = 'arena-hud-drawer';
      drawer.appendChild(buildUpgradeGrid(state.room, me));
      card.appendChild(drawer);
    }
    host.appendChild(card);
  }

  function roomSummaryCard(room) {
    return h('div', { class: 'arena-card' },
      h('h3', {}, tr(zh, `房号 ${roomCodeDisplay(room.code)}`, `Room ${roomCodeDisplay(room.code)}`)),
      h('div', { class: 'arena-badges' },
        h('span', { class: 'arena-badge' }, tr(zh, `${spotName(room.spot)} · ${modeName(room.mode)}`, `${spotName(room.spot)} · ${modeName(room.mode)}`)),
        h('span', { class: 'arena-badge' }, roomRuleName(room.winRule)),
        h('span', { class: 'arena-badge' }, tr(zh, `${room.durationS / 60} 分钟`, `${room.durationS / 60} min`))),
      h('p', {}, room.title || tr(zh, '真人同台竞技房', 'Real Player Arena')));
  }

  function buildUpgradeGrid(room, me) {
    const wrap = h('div', { class: 'arena-shop-grid' });
    const defs = [
      ['rod', tr(zh, '强化竿线组', 'Rod Upgrade'), tr(zh, '用本局鱼重换更稳的主战竿线。', 'Trade arena fish weight for stronger tackle.'), tr(zh, '4.0 kg / 1800 金币', '4.0 kg / 1800 coins'), me.rodTier >= 3],
      ['bait', tr(zh, '特攻巨物饵', 'Bait Upgrade'), tr(zh, '切换到更狠的目标饵，搏更大单尾。', 'Push to a more aggressive target bait.'), tr(zh, '2.0 kg / 900 金币', '2.0 kg / 900 coins'), me.baitTier >= 3],
      ['speed', tr(zh, '高速齿轮调校', 'Speed Upgrade'), tr(zh, '提高遛鱼与收线节奏。', 'Boost fight tempo and retrieve rhythm.'), tr(zh, '3.0 kg / 1200 金币', '3.0 kg / 1200 coins'), me.speedTier >= 3],
      ['chum', tr(zh, '强效聚鱼重窝 60s', 'Heavy Chum 60s'), tr(zh, '用一条本局鱼或金币瞬间重窝。', 'Spend one arena fish or coins for a 60s chum pulse.'), tr(zh, '1 条 / 600 金币', '1 fish / 600 coins'), false],
    ];
    defs.forEach(([key, title, desc, cost, disabled]) => {
      wrap.appendChild(h('div', { class: 'arena-shop-card' },
        h('h4', {}, title),
        h('p', {}, desc),
        h('p', { class: 'arena-note', style: { marginTop: '6px' } }, cost),
        h('div', { class: 'arena-acts', style: { marginTop: '8px' } },
          h('button', {
            class: 'btn sm',
            disabled: disabled ? true : null,
            onclick: () => doUpgrade(key, 'fish'),
          }, tr(zh, '🐟 用本局鱼换', '🐟 Pay with Fish')),
          h('button', {
            class: 'btn sm',
            disabled: disabled ? true : null,
            onclick: () => doUpgrade(key, 'coins'),
          }, tr(zh, '🪙 用金币换', '🪙 Pay with Coins')))));
    });
    return wrap;
  }

  async function doUpgrade(upgrade, payWith) {
    if (!state.room) return;
    const r = await apiWrap('arena_upgrade', { roomId: state.room.roomId, upgrade, payWith }, { timeout: 9000 });
    if (!r.ok) return;
    if (Number.isFinite(Number(r.data.coinsAfter))) profile.coins = Math.max(0, Number(r.data.coinsAfter) || 0);
    if (r.data.room) {
      state.room = r.data.room;
      applyCompetitiveLoadout(state.room);
      renderOverlay();
      renderModalBody();
    }
    save();
  }

  function paintWaitingRoom(body, room) {
    const me = getMe(room);
    body.append(roomSummaryCard(room));
    body.append(h('div', { class: 'arena-card' },
      h('div', { class: 'arena-status-row' },
        h('span', { class: 'arena-status-dot on' }),
        h('b', {}, tr(zh, '等待房间集结', 'Waiting Room')),
        h('span', { class: 'arena-badge' }, tr(zh, `${room.readyCount}/${room.playerCount} 已准备`, `${room.readyCount}/${room.playerCount} ready`))),
      h('p', {}, tr(zh, '至少 2 位真实钓友全部准备后，房主即可点火开赛。', 'Once 2+ real anglers are all ready, the host can start the match.'))));
    const slots = h('div', { class: 'arena-slots' });
    (room.players || []).forEach((player) => {
      slots.append(h('div', { class: `arena-slot${player.ready ? ' ready' : ''}${player.user === room.hostId ? ' host' : ''}`.trim() },
        h('b', {}, `${player.name}${player.user === room.hostId ? tr(zh, ' · 房主', ' · Host') : ''}`),
        h('small', {}, tr(zh, player.ready ? '已准备' : '未准备', player.ready ? 'Ready' : 'Not Ready')),
        h('small', {}, player.online ? tr(zh, '🟢 在线', '🟢 Online') : tr(zh, '离线', 'Offline'))));
    });
    for (let i = (room.players || []).length; i < (room.maxPlayers || 2); i++) {
      slots.append(h('div', { class: 'arena-slot' },
        h('b', {}, tr(zh, `空位 ${i + 1}`, `Slot ${i + 1}`)),
        h('small', {}, tr(zh, '等待真人钓友加入', 'Waiting for a real angler'))));
    }
    body.append(slots);
    body.append(h('div', { class: 'arena-acts' },
      me && h('button', {
        class: `btn ${me.ready ? '' : 'jade'}`.trim(),
        onclick: async () => {
          const r = await apiWrap('arena_ready', { roomId: room.roomId, ready: !me.ready }, { timeout: 9000 });
          if (r.ok && r.data.room) {
            state.room = r.data.room;
            renderModalBody();
          }
        }
      }, me.ready ? tr(zh, '取消准备', 'Unready') : tr(zh, '✅ 我已准备', '✅ Ready Up')),
      social.user && social.user.id === room.hostId && h('button', {
        class: 'btn seal',
        onclick: async () => {
          const bodyReq = { roomId: room.roomId };
          if (isDev && room.playerCount < 2) bodyReq.allowSoloTest = true;
          const r = await apiWrap('arena_start', bodyReq, { timeout: 9000 });
          if (r.ok && r.data.room) {
            state.room = r.data.room;
            onRoomUpdate(state.room, { announce: true });
          }
        }
      }, tr(zh, '🔥 开始对决', '🔥 Start Match')),
      h('button', {
        class: 'btn',
        onclick: async () => {
          const r = await apiWrap('arena_leave', { roomId: room.roomId }, { timeout: 9000 });
          if (!r.ok) return;
          state.room = null;
          destroyOverlay();
          renderModalBody();
        }
      }, tr(zh, '退出房间', 'Leave Room'))));
  }

  function paintActiveRoom(body, room) {
    const me = getMe(room);
    body.append(roomSummaryCard(room));
    body.append(h('div', { class: 'arena-card' },
      h('div', { class: 'arena-status-row' },
        h('span', { class: 'arena-status-dot on' }),
        h('b', {}, tr(zh, '对决进行中', 'Match Live')),
        h('span', { class: 'arena-badge' }, tr(zh, `剩余 ${fmtTime((room.endsAt || 0) - (room.serverTime || 0))}`, `${fmtTime((room.endsAt || 0) - (room.serverTime || 0))} left`))),
      h('p', {}, tr(zh, '紧凑 HUD 已挂到屏幕左上角。中途可回这里看完整榜单、升级状态和奖池。', 'A compact live HUD is now pinned on the top-left. Return here anytime for full standings and upgrades.'))));
    const ranks = h('div', { class: 'arena-rank-list' });
    (room.players || []).forEach((player) => {
      ranks.append(h('div', { class: `arena-rank-card ${player.rank === 1 ? 'top1' : player.rank === 2 ? 'top2' : player.rank === 3 ? 'top3' : ''}`.trim() },
        h('div', { class: 'arena-rank-meta' },
          h('div', { class: 'arena-rank-name' }, `${player.rank}. ${player.name}${me && player.user === me.user ? tr(zh, ' · 我', ' · Me') : ''}`),
          h('div', { class: 'arena-rank-sub' }, scoreLabel(room, player))),
        h('div', { class: 'arena-badges' },
          h('span', { class: 'arena-badge' }, tr(zh, `竿 ${player.rodTier}`, `Rod ${player.rodTier}`)),
          h('span', { class: 'arena-badge' }, tr(zh, `饵 ${player.baitTier}`, `Bait ${player.baitTier}`)),
          h('span', { class: 'arena-badge' }, tr(zh, `速 ${player.speedTier}`, `Speed ${player.speedTier}`)))));
    });
    body.append(ranks);
    if (me) body.append(buildUpgradeGrid(room, me));
  }

  function paintFinishedRoom(body, room) {
    body.append(roomSummaryCard(room));
    body.append(h('div', { class: 'arena-card' },
      h('h3', {}, tr(zh, '颁奖已完成', 'Podium Settled')),
      h('p', {}, tr(zh, '赛事奖池已经结算并写回个人云档。可随时离房再开新局。', 'Prize coins were settled into each angler cloud save. Leave the room when you are ready for a new duel.'))));
    const list = h('div', { class: 'arena-rank-list' });
    (room.podium || []).forEach((row) => {
      list.append(h('div', { class: `arena-rank-card top${row.rank}` },
        h('div', { class: 'arena-rank-meta' },
          h('div', { class: 'arena-rank-name' }, `${row.rank}. ${row.name}`),
          h('div', { class: 'arena-rank-sub' }, tr(zh, `奖励 ${row.prizeCoins} 金币`, `${row.prizeCoins} coins`))),
        h('b', {}, `${row.score}`)));
    });
    body.append(list);
    body.append(h('div', { class: 'arena-acts' },
      h('button', { class: 'btn seal', onclick: () => showPodium(room, true) }, tr(zh, '再次查看领奖台', 'View Podium')),
      h('button', {
        class: 'btn',
        onclick: async () => {
          await leaveRoomAndReset(room.roomId);
        }
      }, tr(zh, '离开房间', 'Leave Room'))));
  }

  function paintLobby(body) {
    const draft = state.draft || (state.draft = {
      title: '',
      spot: (availableSpots()[0] && availableSpots()[0].id) || 'reservoir',
      mode: 'tai',
      maxPlayers: 4,
      durationS: 300,
      winRule: 'total_weight',
      joinCode: '',
    });
    if (!spotModes(draft.spot).includes(draft.mode)) draft.mode = spotModes(draft.spot)[0] || 'tai';
    body.append(h('div', { class: 'arena-head' },
      h('div', {},
        h('div', { class: 'arena-kicker' }, tr(zh, '真人同台竞技擂台', 'Real Player Angling Arena')),
        h('h2', {}, tr(zh, '2~8 人同步对决竞技房', '2-8 Player Synchronized Rooms')),
        h('p', {}, tr(zh, '房主自由设置人数上限、水域钓法、时长与胜负规则。开赛后全员同步到同一水域，靠真鱼真成绩争夺奖池。', 'Hosts choose player cap, water, method, duration, and win rule. Once live, every angler fishes the same room and wins with real catches only.'))),
      h('div', { class: 'arena-badges' },
        h('span', { class: 'arena-badge' }, tr(zh, '无机器人', 'Zero Bots')),
        h('span', { class: 'arena-badge' }, tr(zh, '实时榜单', 'Live Rankings')),
        h('span', { class: 'arena-badge' }, tr(zh, '局内升级', 'Mid-Match Upgrades')))));
    const createWrap = h('div', { class: 'arena-card' });
    createWrap.append(h('h3', {}, tr(zh, '创建竞技房', 'Create Room')));
    const spotSel = h('select', {
      onchange: () => {
        draft.spot = spotSel.value;
        if (!spotModes(draft.spot).includes(draft.mode)) draft.mode = spotModes(draft.spot)[0] || 'tai';
        renderModalBody();
      }
    }, availableSpots().map((spot) => h('option', { value: spot.id, selected: spot.id === draft.spot }, zh() ? spot.zh : spot.en)));
    const titleIn = h('input', {
      type: 'text',
      maxlength: 36,
      placeholder: tr(zh, '房间标题（可留空）', 'Room title (optional)'),
      value: draft.title,
      oninput: () => { draft.title = titleIn.value; },
    });
    const joinIn = h('input', {
      type: 'text',
      maxlength: 6,
      value: draft.joinCode,
      placeholder: tr(zh, '输入 6 位房号', 'Enter 6-char code'),
      oninput: () => {
        draft.joinCode = joinIn.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
        joinIn.value = draft.joinCode;
      },
    });
    createWrap.append(h('div', { class: 'arena-create-grid' },
      h('div', { class: 'arena-field' }, h('label', {}, tr(zh, '房间标题', 'Room Title')), titleIn),
      h('div', { class: 'arena-field' }, h('label', {}, tr(zh, '水域', 'Water')), spotSel),
      h('div', { class: 'arena-field' },
        h('label', {}, tr(zh, '钓法', 'Method')),
        h('div', { class: 'arena-seg' }, spotModes(draft.spot).map((mode) => h('button', {
          class: `btn sm ${draft.mode === mode ? 'seal' : ''}`.trim(),
          onclick: () => { draft.mode = mode; renderModalBody(); }
        }, modeName(mode))))),
      h('div', { class: 'arena-field' },
        h('label', {}, tr(zh, '人数上限', 'Max Players')),
        h('div', { class: 'arena-seg' }, [2, 3, 4, 5, 6, 7, 8].map((n) => h('button', {
          class: `btn sm ${draft.maxPlayers === n ? 'seal' : ''}`.trim(),
          onclick: () => { draft.maxPlayers = n; renderModalBody(); }
        }, `${n}`)))),
      h('div', { class: 'arena-field' },
        h('label', {}, tr(zh, '时长', 'Duration')),
        h('div', { class: 'arena-seg' }, [[180, tr(zh, '3 分钟', '3 min')], [300, tr(zh, '5 分钟', '5 min')], [480, tr(zh, '8 分钟', '8 min')]].map(([v, label]) => h('button', {
          class: `btn sm ${draft.durationS === v ? 'seal' : ''}`.trim(),
          onclick: () => { draft.durationS = v; renderModalBody(); }
        }, label)))),
      h('div', { class: 'arena-field' },
        h('label', {}, tr(zh, '规则', 'Win Rule')),
        h('div', { class: 'arena-seg' }, [['total_weight', tr(zh, '总重量', 'Total Weight')], ['biggest_single', tr(zh, '单尾鱼王', 'Biggest Single')], ['total_count', tr(zh, '总尾数', 'Total Count')]].map(([v, label]) => h('button', {
          class: `btn sm ${draft.winRule === v ? 'seal' : ''}`.trim(),
          onclick: () => { draft.winRule = v; renderModalBody(); }
        }, label)))),
      h('div', { class: 'arena-field' },
        h('label', {}, tr(zh, '加入房号', 'Join by Code')),
        joinIn)));
    createWrap.append(h('div', { class: 'arena-acts', style: { marginTop: '10px' } },
      h('button', {
        class: 'btn seal',
        onclick: async () => {
          const r = await apiWrap('arena_create', {
            title: draft.title,
            spot: draft.spot,
            mode: draft.mode,
            maxPlayers: draft.maxPlayers,
            durationS: draft.durationS,
            winRule: draft.winRule,
          }, { timeout: 9000 });
          if (r.ok && r.data.room) {
            state.room = r.data.room;
            startRoomPolling();
            renderModalBody();
          }
        }
      }, tr(zh, '⚔️ 创建竞技房', '⚔️ Create Room')),
      h('button', {
        class: 'btn',
        disabled: draft.joinCode.length === 6 ? null : true,
        onclick: async () => {
          const r = await apiWrap('arena_join', { code: draft.joinCode }, { timeout: 9000 });
          if (r.ok && r.data.room) {
            state.room = r.data.room;
            startRoomPolling();
            renderModalBody();
          }
        }
      }, tr(zh, '输入房号加入', 'Join by Code'))));
    body.append(createWrap);
    body.append(h('div', { class: 'arena-card' },
      h('div', { class: 'arena-status-row' },
        h('b', {}, tr(zh, '公开房间大厅', 'Public Open Rooms')),
        h('span', { class: 'arena-badge' }, tr(zh, `${state.lobby.length} 间`, `${state.lobby.length} rooms`))),
      state.lobby.length
        ? h('div', { class: 'arena-room-grid', style: { marginTop: '10px' } }, state.lobby.map((room) => h('div', { class: 'arena-room-card' },
          h('div', { class: 'arena-top' },
            h('div', {},
              h('h4', {}, room.title || roomCodeDisplay(room.code)),
              h('p', {}, `${spotName(room.spot)} · ${modeName(room.mode)}`)),
            h('span', { class: 'arena-badge' }, `${room.playerCount}/${room.maxPlayers}`)),
          h('p', { class: 'arena-note' }, `${roomCodeDisplay(room.code)} · ${roomRuleName(room.winRule)} · ${tr(zh, `${room.durationS / 60} 分钟`, `${room.durationS / 60} min`)}`),
          h('div', { class: 'arena-acts' },
            h('button', { class: 'btn sm jade', onclick: async () => {
              const r = await apiWrap('arena_join', { roomId: room.roomId }, { timeout: 9000 });
              if (r.ok && r.data.room) {
                state.room = r.data.room;
                startRoomPolling();
                renderModalBody();
              }
            } }, tr(zh, '加入房间', 'Join Room'))))))
        : h('div', { class: 'arena-empty', style: { marginTop: '10px' } }, tr(zh, '当前还没有公开竞技房，先开一间当今晚擂主吧。', 'No open rooms right now. Create one and become tonight\'s host.'))));
  }

  function renderModalBody() {
    if (!state.modal || !state.modal.body || !state.modal.body.isConnected) return;
    const body = state.modal.body;
    body.innerHTML = '';
    if (!social.online) {
      body.append(h('div', { class: 'arena-empty' },
        h('b', {}, tr(zh, '竞技房需要联网社交服', 'Arena rooms need the online social server')),
        h('p', {}, tr(zh, '先连上钓友云服并登录账号，才能创建或加入真人竞技房。', 'Connect to the social server and sign in before creating or joining a live arena room.'))));
      body.append(h('div', { class: 'arena-acts' },
        h('button', { class: 'btn jade', onclick: () => { closeArenaModal(); social.open && social.open('me'); } }, tr(zh, '去登录社交账号', 'Sign In'))));
      return;
    }
    if (!social.user) {
      body.append(h('div', { class: 'arena-empty' }, tr(zh, '请先登录账号，再进入真人竞技房。', 'Please sign in before entering the real-player arena.')));
      body.append(h('div', { class: 'arena-acts' },
        h('button', { class: 'btn jade', onclick: () => { closeArenaModal(); social.open && social.open('me'); } }, tr(zh, '前往登录', 'Open Sign In'))));
      return;
    }
    if (!state.room) {
      paintLobby(body);
      return;
    }
    if (state.room.state === 'waiting') paintWaitingRoom(body, state.room);
    else if (state.room.state === 'active') paintActiveRoom(body, state.room);
    else paintFinishedRoom(body, state.room);
  }

  function open() {
    if (state.modal && state.modal.close) {
      renderModalBody();
      return;
    }
    state.modal = {};
    state.modal.close = ui.modal((paper, close) => {
      paper.id = 'arena-modal-slimshi';
      paper.classList.add('arena-paper');
      const body = h('div', { class: 'arena-body' });
      state.modal = { paper, close, body };
      paper.append(body);
      renderModalBody();
    }, {
      wide: true,
      onClose: () => {
        state.modal = null;
        clearLobbyPoll();
      }
    });
    loadLobby({ silent: false });
  }

  async function loadLobby({ silent = true } = {}) {
    if (!social.online || !social.user) {
      if (!silent) renderModalBody();
      return;
    }
    const r = await apiCall('arena_list', {}, { timeout: 9000 });
    if (!r.ok) {
      if (!silent) renderModalBody();
      return;
    }
    state.lobby = Array.isArray(r.data.rooms) ? r.data.rooms : [];
    if (r.data.myRoom) state.room = r.data.myRoom;
    if (state.room) startRoomPolling();
    else startLobbyPolling();
    renderModalBody();
  }

  function startLobbyPolling() {
    clearLobbyPoll();
    state.lobbyPoll = setInterval(() => {
      if (!state.modal || state.room || document.hidden) return;
      loadLobby({ silent: true });
    }, LOBBY_POLL_MS);
  }

  async function refreshRoomState() {
    if (!state.room || !social.online || !social.user) return;
    const r = await apiCall('arena_state', { roomId: state.room.roomId }, { timeout: 9000 });
    if (!r.ok) return;
    if (!r.data.room) {
      state.room = null;
      destroyOverlay();
      restoreLoadout();
      renderModalBody();
      return;
    }
    onRoomUpdate(r.data.room, { announce: false });
  }

  function startRoomPolling() {
    clearRoomPoll();
    clearLobbyPoll();
    if (!state.room) {
      startLobbyPolling();
      return;
    }
    state.roomPoll = setInterval(() => {
      if (!state.room || document.hidden) return;
      refreshRoomState();
    }, ROOM_POLL_MS);
  }

  function showPodium(room, force = false) {
    if (!room || (!force && state.podiumShownFor === room.roomId)) return;
    state.podiumShownFor = room.roomId;
    try {
      const portal = typeof window !== 'undefined' && window.__fida && window.__fida.portal;
      if (portal && typeof portal.happyTime === 'function') portal.happyTime();
    } catch (_) { /* optional */ }
    ui.modal((paper) => {
      paper.id = 'arena-podium-slimshi';
      paper.append(
        h('div', { class: 'arena-head' },
          h('div', {},
            h('div', { class: 'arena-kicker' }, tr(zh, '赛后颁奖', 'Podium Ceremony')),
            h('h2', {}, tr(zh, '竞技房结算', 'Arena Results')),
            h('p', {}, tr(zh, '奖池已经发放到个人云档，继续开房或回到个人鱼塘都行。', 'Prize coins are already written into each player cloud save.')))),
        h('div', { class: 'arena-rank-list', style: { marginTop: '12px' } },
          (room.podium || []).map((row) => h('div', { class: `arena-rank-card top${row.rank}` },
            h('div', { class: 'arena-rank-meta' },
              h('div', { class: 'arena-rank-name' }, `${row.rank}. ${row.name}`),
              h('div', { class: 'arena-rank-sub' }, tr(zh, `奖励 ${row.prizeCoins} 金币`, `${row.prizeCoins} coins`))),
            h('b', {}, `${row.score}`)))),
        h('div', { class: 'arena-acts', style: { marginTop: '12px' } },
          h('button', { class: 'btn seal', onclick: () => { open(); } }, tr(zh, '查看房间战报', 'View Room')),
          h('button', { class: 'btn', onclick: async () => { await leaveRoomAndReset(room.roomId); } }, tr(zh, '离开房间', 'Leave Room'))));
    }, { wide: true });
  }

  function onRoomUpdate(room, { announce = false } = {}) {
    const prevState = state.room && state.room.state;
    state.room = room;
    if (room.state === 'active') {
      applyCompetitiveLoadout(room);
      renderOverlay();
      if (announce && (!state.activeRoomId || state.activeRoomId !== room.roomId)) {
        ui.toast(tr(zh, '竞技房开赛，已同步切入对决水域！', 'Arena match started and the room was synchronized.'));
      }
      state.activeRoomId = room.roomId;
      if (state.modal && state.modal.close) closeArenaModal();
      if (!game.spotDef || game.spotDef.id !== room.spot || game.modeId !== room.mode) {
        ui.go(room.spot, room.mode);
      }
    } else if (room.state === 'finished') {
      destroyOverlay();
      if (prevState === 'active' || state.activeRoomId === room.roomId) {
        restoreLoadout(tr(zh, '竞技房对决已结算，个人装备已恢复。', 'Arena match settled and your personal loadout was restored.'));
      }
      renderModalBody();
      showPodium(room);
    } else {
      destroyOverlay();
      renderModalBody();
      startRoomPolling();
    }
  }

  async function onCatchLanded({ catchId } = {}) {
    if (!catchId || !state.room || state.room.state !== 'active') return;
    if (state.knownCatchIds.has(catchId)) return;
    state.knownCatchIds.add(catchId);
    const r = await apiCall('arena_catch', { roomId: state.room.roomId, catchId }, { timeout: 9000 });
    if (!r.ok) return;
    if (r.data && r.data.room) onRoomUpdate(r.data.room, { announce: false });
  }

  startLobbyPolling();

  return {
    open,
    onCatchLanded,
    currentRoom: () => state.room,
    syncRoom(room) { if (room) onRoomUpdate(room, { announce: false }); },
  };
}
