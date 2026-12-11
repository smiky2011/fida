/* Universal zero-overhead portal bridge for CrazyGames / Poki / itch / WeChat / Steam / web.
   Standalone web makes zero network calls unless ?portal=... or a host SDK global is already present. */

import { bus } from './core_slimshi.js';
import { profile } from './profile_slimshi.js';
import { setAdAudioMute } from './audio_slimshi.js';

const PORTALS = new Set(['crazygames', 'poki', 'itch', 'wechat', 'steam', 'web']);
const IFRAME_KEYS = new Set(['ArrowUp', 'ArrowDown', ' ', 'Spacebar', 'Space']);
const GAMEPLAY_DEBOUNCE_MS = 420;
const AD_FALLBACK_MS = 3200;

function queryPortal() {
  try {
    const q = new URLSearchParams(location.search).get('portal');
    if (q && PORTALS.has(String(q).toLowerCase())) return String(q).toLowerCase();
  } catch (_) { /* ignore */ }
  return '';
}

function detectKind() {
  const q = queryPortal();
  if (q) return q;
  try {
    if (typeof window !== 'undefined' && window.CrazyGames && window.CrazyGames.SDK) return 'crazygames';
    if (typeof window !== 'undefined' && window.PokiSDK) return 'poki';
    if (typeof window !== 'undefined' && window.__FIDA_STEAM__) return 'steam';
  } catch (_) { /* ignore */ }
  return 'web';
}

function inIframe() {
  try { return typeof window !== 'undefined' && window.self !== window.top; } catch (_) { return true; }
}

function isTypingTarget(el) {
  if (!el) return false;
  const tag = (el.tagName || '').toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
  return !!el.isContentEditable;
}

function installIframeScrollGuard(kind) {
  const need = inIframe() || kind === 'crazygames' || kind === 'poki' || kind === 'itch';
  if (!need || typeof window === 'undefined' || window.__fidaPortalKeyGuardSlimshi) return;
  window.__fidaPortalKeyGuardSlimshi = true;
  window.addEventListener('keydown', (e) => {
    if (!IFRAME_KEYS.has(e.key) && e.code !== 'Space') return;
    if (isTypingTarget(e.target)) return;
    if (e.key === ' ' || e.code === 'Space' || e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
    }
  }, { passive: false, capture: true });
}

function nowPlaying() {
  const F = typeof window !== 'undefined' ? window.__fida : null;
  if (!F || !F.game || !F.ui) return false;
  if (typeof document !== 'undefined' && document.hidden) return false;
  const screen = F.ui.screen && F.ui.screen.id;
  if (screen === 'title' || screen === 'map') return false;
  return F.game.state === 'play' && !F.ui.modalOpen && !F.game.paused && !F.game.uiBlock;
}

function muteAll(on, musicPrevRef) {
  setAdAudioMute(!!on);
  const music = typeof window !== 'undefined' && window.__fida && window.__fida.music;
  if (on) {
    musicPrevRef.current = music ? !!music.on : true;
    if (music && typeof music.setOn === 'function') music.setOn(false);
  } else if (music && typeof music.setOn === 'function') {
    music.setOn(musicPrevRef.current !== false);
  }
}

function sponsorOverlay(reason) {
  return new Promise((resolve) => {
    if (typeof document === 'undefined') {
      resolve(true);
      return;
    }
    const existing = document.getElementById('fida-sponsor-ad-slimshi');
    if (existing) existing.remove();
    const el = document.createElement('div');
    el.id = 'fida-sponsor-ad-slimshi';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Rewarded supply');
    el.style.cssText = 'position:fixed;inset:0;z-index:12000;display:grid;place-items:center;background:rgba(18,24,20,.72);color:#f7f1e4;font:650 16px/1.5 "Songti SC","Noto Serif SC",serif;padding:24px;';
    const card = document.createElement('div');
    card.style.cssText = 'max-width:420px;width:min(92vw,420px);padding:22px 20px;border-radius:18px;background:linear-gradient(180deg,#fffaf0,#f3e4c4);color:#2a2418;text-align:center;box-shadow:0 18px 40px -18px rgba(0,0,0,.45);';
    const title = document.createElement('p');
    title.style.cssText = 'margin:0 0 8px;font-size:13px;letter-spacing:.14em;color:#b08a3c;font-weight:700;';
    title.textContent = 'FIDA · VOLUNTARY SUPPLY';
    const body = document.createElement('p');
    body.style.margin = '0 0 12px';
    body.textContent = reason ? `激励补给 · ${reason}` : '自愿激励补给倒计时';
    const count = document.createElement('b');
    count.className = 'count';
    count.style.cssText = 'display:block;font-size:42px;letter-spacing:.04em;color:#9a3b2f;';
    count.textContent = '3';
    card.append(title, body, count);
    el.append(card);
    document.body.append(el);
    let n = 3;
    const tick = () => {
      count.textContent = String(n);
      if (n <= 0) {
        el.remove();
        resolve(true);
        return;
      }
      n -= 1;
      setTimeout(tick, Math.max(200, Math.floor(AD_FALLBACK_MS / 3)));
    };
    tick();
  });
}

async function crazyAd(kind) {
  const CG = window.CrazyGames && window.CrazyGames.SDK;
  if (!CG || !CG.ad || typeof CG.ad.requestAd !== 'function') return null;
  return new Promise((done) => {
    try {
      CG.ad.requestAd(kind === 'reward' ? 'rewarded' : 'midgame', {
        adStarted() {},
        adFinished() { done(true); },
        adError() { done(false); }
      });
    } catch (_) { done(false); }
  });
}

async function pokiAd(kind) {
  const P = window.PokiSDK;
  if (!P) return null;
  try {
    if (kind === 'reward' && typeof P.rewardedBreak === 'function') {
      const ok = await P.rewardedBreak();
      return ok !== false;
    }
    if (typeof P.commercialBreak === 'function') {
      await P.commercialBreak();
      return true;
    }
  } catch (_) { return false; }
  return null;
}

async function wechatAd() {
  try {
    const wx = window.wx;
    if (!wx || typeof wx.createRewardedVideoAd !== 'function') return null;
    const ad = wx.createRewardedVideoAd({ adUnitId: (window.__FIDA_WX_REWARD_AD_ID__) || '' });
    if (!ad || typeof ad.show !== 'function') return null;
    await ad.show();
    return true;
  } catch (_) { return false; }
}

export function installPortalSdk() {
  const api = {
    kind: detectKind(),
    inited: false,
    playing: false,
    adMuted: false,
    lastHappyAt: 0,
    lastGameplayAt: 0,
    _wantPlay: false,
    _gameplayTimer: 0,
    _poll: 0
  };

  const musicPrev = { current: true };

  function applyGameplay(want) {
    if (want === api.playing) return;
    api.playing = want;
    api.lastGameplayAt = Date.now();
    try {
      if (api.kind === 'crazygames') {
        const g = window.CrazyGames && window.CrazyGames.SDK && window.CrazyGames.SDK.game;
        if (g) { if (want && g.gameplayStart) g.gameplayStart(); else if (!want && g.gameplayStop) g.gameplayStop(); }
      } else if (api.kind === 'poki' && window.PokiSDK) {
        if (want && window.PokiSDK.gameplayStart) window.PokiSDK.gameplayStart();
        else if (!want && window.PokiSDK.gameplayStop) window.PokiSDK.gameplayStop();
      }
    } catch (_) { /* host SDK optional */ }
  }

  function scheduleGameplay(want) {
    api._wantPlay = !!want;
    if (api._gameplayTimer) clearTimeout(api._gameplayTimer);
    api._gameplayTimer = setTimeout(() => {
      api._gameplayTimer = 0;
      applyGameplay(!!api._wantPlay);
    }, GAMEPLAY_DEBOUNCE_MS);
  }

  api.gameplayStart = () => scheduleGameplay(true);
  api.gameplayStop = () => scheduleGameplay(false);

  api.happyTime = () => {
    const t = Date.now();
    if (t - api.lastHappyAt < 800) return;
    api.lastHappyAt = t;
    try {
      if (api.kind === 'crazygames') {
        const g = window.CrazyGames && window.CrazyGames.SDK && window.CrazyGames.SDK.game;
        if (g && g.happytime) g.happytime();
        else if (g && g.happyTime) g.happyTime();
      } else if (api.kind === 'poki' && window.PokiSDK && window.PokiSDK.happyTime) {
        window.PokiSDK.happyTime(0.5);
      }
    } catch (_) { /* optional */ }
  };

  api.requestRewardedAd = async ({ reason } = {}) => {
    api.adMuted = true;
    muteAll(true, musicPrev);
    let ok = false;
    try {
      if (api.kind === 'crazygames') {
        const r = await crazyAd('reward');
        ok = r == null ? await sponsorOverlay(reason) : !!r;
      } else if (api.kind === 'poki') {
        const r = await pokiAd('reward');
        ok = r == null ? await sponsorOverlay(reason) : !!r;
      } else if (api.kind === 'wechat') {
        const r = await wechatAd();
        ok = r == null ? await sponsorOverlay(reason) : !!r;
      } else {
        ok = await sponsorOverlay(reason);
      }
      return !!ok;
    } catch (_) {
      return false;
    } finally {
      muteAll(false, musicPrev);
      api.adMuted = false;
    }
  };

  api.init = async () => {
    if (api.inited) return api;
    api.kind = detectKind();
    installIframeScrollGuard(api.kind);
    try {
      if (api.kind === 'crazygames' && window.CrazyGames && window.CrazyGames.SDK && window.CrazyGames.SDK.init) {
        await window.CrazyGames.SDK.init();
      } else if (api.kind === 'poki' && window.PokiSDK && window.PokiSDK.init) {
        await window.PokiSDK.init();
        if (window.PokiSDK.gameLoadingFinished) window.PokiSDK.gameLoadingFinished();
      }
    } catch (_) { /* fail-open: stay playable */ }
    api.inited = true;
    if (api._poll) clearInterval(api._poll);
    api._poll = setInterval(() => {
      const want = nowPlaying();
      if (want !== api._wantPlay) scheduleGameplay(want);
    }, 480);
    scheduleGameplay(nowPlaying());
    return api;
  };

  bus.on('landed', (c) => {
    if (!c || c.kind !== 'fish') return;
    const d = profile.dex && profile.dex[c.id];
    const kg = Number(c.weightKg) || 0;
    const pb = !!(d && kg > 0 && kg + 1e-9 >= (Number(d.best) || 0));
    const trophy = (Number(c.q) || 0) >= 85 || (Number(c.rarity) || 0) >= 3 || kg >= 5 || pb;
    if (trophy || pb) api.happyTime();
  });

  if (typeof window !== 'undefined') {
    window.__fida = window.__fida || {};
    window.__fida.portal = api;
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { void api.init(); }, { once: true });
    else void api.init();
  }
  return api;
}
