import { clamp } from './core_slimshi.js';

const HUD_SCALE_MIN = 0.8;
const HUD_SCALE_MAX = 1.2;
const FOLD_KEYS = ['tl', 'rail', 'cruise', 'sonar', 'flasher'];

function numScale(value) {
  if (value === 'auto' || value == null) return 'auto';
  const n = Number(value);
  return Number.isFinite(n) ? clamp(n, HUD_SCALE_MIN, HUD_SCALE_MAX) : 'auto';
}

export function createHudPods({ profile, save }) {
  profile.settings = profile.settings || {};
  const settings = profile.settings;
  settings.hudScale = numScale(settings.hudScale);
  settings.hudFold = { ...(settings.hudFold || {}) };
  for (const key of FOLD_KEYS) {
    if (settings.hudFold[key] != null) settings.hudFold[key] = !!settings.hudFold[key];
  }

  const transient = {
    zen: false,
    railOverrideOpen: false
  };

  const persist = () => {
    try { save(); } catch (_) {}
  };

  const setFold = (key, folded, { persistState = true } = {}) => {
    settings.hudFold[key] = !!folded;
    if (persistState) persist();
    return settings.hudFold[key];
  };

  const pageZoomOf = () => {
    if (typeof document === 'undefined') return 1;
    const raw = parseFloat(document.documentElement.style.zoom || '') || parseFloat((typeof getComputedStyle === 'function' && getComputedStyle(document.documentElement).zoom) || '') || 0;
    if (Number.isFinite(raw) && raw > 0.2 && Math.abs(raw - 1) > 0.02) return raw;
    const vv = typeof window !== 'undefined' && window.visualViewport ? window.visualViewport : null;
    if (vv && Number.isFinite(vv.scale) && vv.scale > 0.2 && Math.abs(vv.scale - 1) > 0.02) return vv.scale;
    return 1;
  };

  const autoScaleFor = ({ W = window.innerWidth || 1366, H = window.innerHeight || 820, touch = false } = {}) => {
    const vv = typeof window !== 'undefined' && window.visualViewport ? window.visualViewport : null;
    const pageZ = pageZoomOf();
    const vW = ((vv && vv.width ? Math.min(W, Math.round(vv.width)) : W) / pageZ);
    const vH = ((vv && vv.height ? Math.min(H, Math.round(vv.height)) : H) / pageZ);
    let base;
    if (touch) {
      base = clamp(Math.min(vW / 390, vH / 844), 0.72, 1.02);
    } else if (vW >= vH) {
      base = clamp(Math.min(vW / 1320, vH / 800), 0.72, 1.08);
    } else {
      base = clamp(Math.min(vW / 980, vH / 860), 0.64, 1.04);
    }
    return clamp(base / Math.max(pageZ, 0.5), 0.64, 1.08);
  };

  const railAutoFold = (ctx = {}) => !!(ctx.playing && (ctx.fighting || ctx.W <= 560 || ctx.H <= 520));

  const defaultFold = (key, ctx = {}) => {
    const portrait = ctx.W < ctx.H;
    if (key === 'tl') return !!(portrait || ctx.H < 700 || ctx.W < 900);
    if (key === 'cruise') return !!(ctx.H < 820 || ctx.W < 1280);
    if (key === 'rail') return !!(ctx.H < 780 || ctx.W < 1200);
    if (key === 'sonar' || key === 'flasher') return !!(ctx.H < 680 || ctx.W < 1000);
    return false;
  };

  const isFolded = (key, ctx = {}) => {
    if (transient.zen && (key === 'tl' || key === 'rail' || key === 'cruise' || key === 'sonar' || key === 'flasher')) {
      return true;
    }
    if (key === 'rail') {
      if (railAutoFold(ctx)) return !transient.railOverrideOpen;
    }
    const stored = settings.hudFold[key];
    return stored == null ? defaultFold(key, ctx) : !!stored;
  };

  const toggleFold = (key, ctx = {}) => {
    if (key === 'rail' && railAutoFold(ctx) && !transient.zen) {
      transient.railOverrideOpen = isFolded(key, ctx);
      return !isFolded(key, ctx);
    }
    return setFold(key, !isFolded(key, ctx), { persistState: true });
  };

  const setScale = (value) => {
    settings.hudScale = numScale(value);
    persist();
    return settings.hudScale;
  };

  const applyScale = ({ hud, W, H, touch = false } = {}) => {
    const autoScale = autoScaleFor({ W, H, touch });
    const applied = settings.hudScale === 'auto' ? autoScale : clamp(Number(settings.hudScale) || 1, HUD_SCALE_MIN, HUD_SCALE_MAX);
    if (hud) {
      hud.style.setProperty('--fida-hud-scale', applied.toFixed(3));
      hud.style.setProperty('--fida-hud-scale-auto', autoScale.toFixed(3));
    }
    try {
      document.documentElement.style.setProperty('--fida-hud-scale', (applied).toFixed(3));
    } catch (_) {}
    return { autoScale, applied };
  };

  const setZen = (on) => {
    transient.zen = !!on;
    if (transient.zen) transient.railOverrideOpen = false;
    return transient.zen;
  };

  const tick = (ctx = {}) => {
    if (!railAutoFold(ctx) && transient.railOverrideOpen) transient.railOverrideOpen = false;
  };

  return {
    applyScale,
    autoScaleFor,
    isFolded,
    isZen: () => transient.zen,
    scaleSetting: () => settings.hudScale,
    setFold,
    setScale,
    setZen,
    tick,
    toggleFold
  };
}
