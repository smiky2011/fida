/* Smart quality advisor: probes the current network + device, recommends a tier,
   and mounts non-invasive controls on the title screen and settings modal. */

import { bus } from './core_slimshi.js';
import { profile, save } from './profile_slimshi.js';

const SOFTWARE_RENDERER_RE = /SwiftShader|llvmpipe|Software|Basic Render|GDI Generic/i;
const WEAK_GPU_RE = /Intel\(R\) HD Graphics|Intel\(R\) UHD Graphics|Iris 5|Mali-G5|Adreno \(TM\) [345]|PowerVR|Mesa/i;
const STRONG_GPU_RE = /Apple M[1-9] (?:Pro|Max|Ultra)|Apple M[1-9]\b|GeForce|RTX|GTX|Radeon|RX \d|Arc|Discrete|Iris Xe|Iris\(R\) Xe|Iris Plus/i;
const APPLE_PRO_RE = /Apple M[1-9] (?:Pro|Max|Ultra)/i;
const RESOURCE_TYPE_OK = new Set(['script', 'link', 'css', 'img', 'image', 'font', 'fetch', 'xmlhttprequest']);
const RESOURCE_EXT_RE = /\.(?:js|mjs|css|woff2?|ttf|otf|png|jpe?g|webp|avif|svg|ktx2?|basis|bin)(?:[?#]|$)/i;

const LEVEL_META = {
  low: {
    icon: '🍃',
    badgeZh: '✨ 按网速与设备推荐',
    badgeEn: '✨ Recommended for your network & device',
    titleZh: '轻盈省电',
    titleEn: 'Eco Light',
    labelZh: '🍃 轻盈省电',
    labelEn: '🍃 Eco Light',
    descZh: '30 帧 · 更凉更省电',
    descEn: '30 fps · cooler, longer battery',
    summaryZh: '轻盈省电 · 30 帧',
    summaryEn: 'Eco Light · 30 fps',
    accent: 'low'
  },
  medium: {
    icon: '⚖️',
    badgeZh: '✨ 按网速与设备推荐',
    badgeEn: '✨ Recommended for your network & device',
    titleZh: '均衡丝滑',
    titleEn: 'Balanced Smooth',
    labelZh: '⚖️ 均衡丝滑',
    labelEn: '⚖️ Balanced Smooth',
    descZh: '最高 60 帧',
    descEn: 'Up to 60 fps',
    summaryZh: '均衡丝滑 · 最高 60 帧',
    summaryEn: 'Balanced Smooth · Up to 60 fps',
    accent: 'medium'
  },
  high: {
    icon: '💎',
    badgeZh: '✨ 按网速与设备推荐',
    badgeEn: '✨ Recommended for your network & device',
    titleZh: '典藏高画质',
    titleEn: 'Gallery Fidelity',
    labelZh: '💎 典藏高画质',
    labelEn: '💎 Gallery Fidelity',
    descZh: '建模美学',
    descEn: 'Model showcase',
    summaryZh: '典藏臻享 · 建模美学',
    summaryEn: 'Gallery Fidelity · Model beauty',
    accent: 'high'
  }
};

const LANG = {
  zh: {
    auto: '🧭 智能自适应',
    autoShort: '智能自适应',
    autoNote: '未手动锁档时，会自动采用当前探针推荐。',
    locked: '已锁定为你的手动偏好',
    adaptive: '当前正按探针智能自适应',
    detail: '查看详情',
    current: '当前应用',
    recommended: '智能推荐',
    network: '网络',
    hardware: '设备',
    measured: '实测',
    connection: '连接',
    gpu: '显卡 / 渲染器',
    memory: '设备内存',
    cpu: '逻辑核心',
    state: '状态',
    unsupported: '浏览器未提供',
    unknown: '未识别',
    mobile: '触屏小屏',
    desktop: '桌面 / 大屏',
    turnAutoOn: '恢复智能自适应',
    detailsTitle: '智能画质与帧率推荐',
    detailsLead: '根据当前真实网速、GPU、设备内存与核心数，为你推荐最顺手的一档。',
    factsTitle: '当前探针',
    actionsTitle: '一键切换',
    noteTitle: '推荐理由',
    noteSuffix: '你也可以随时手动锁定自己更喜欢的一档。',
    promptTitle: '当前设备负载较高，是否切换至【🍃 轻盈省电】以降低功耗？',
    promptApply: '立即切换',
    promptKeep: '保持高画质',
    promptFoot: '本局仅提醒一次，不再打扰。',
    titleAttach: '放在主入口旁边，随时可切换',
    settingsAttach: '设置里也能直接看推荐并切换',
    speedSlow: '当前网络偏慢',
    speedFast: '当前网络很快',
    saveData: '系统开启了省流模式',
    weakGpu: '图形性能偏保守',
    softwareGpu: '当前看起来像软件渲染',
    strongGpu: '显卡余量充足',
    lowMem: '内存偏紧的小屏设备',
    balancedLaptop: '主流笔记本 / M 系轻薄本级别',
    flagshipPhone: '旗舰手机 / 高能平板级别',
    reasonLowSlow: '当前网络偏慢。推荐使用轻盈省电，跳过体积较大的可选贴图，加快进场。',
    reasonLowWeak: '当前设备图形余量偏紧。推荐使用轻盈省电，减少高负载特效，并将帧率限制在 30 帧以降低功耗。',
    reasonLowMixed: '当前网络或设备余量有限。推荐使用轻盈省电，减轻加载和渲染负担。',
    reasonMedium: '当前环境适合均衡丝滑，在保留鱼鳞光影细节的同时支持最高 60 帧。',
    reasonHigh: '检测到强劲显卡与高速网络，推荐开启全套水面实景倒影、微距碳布法线与湿润清漆光影。',
    appliedAuto: '已按智能推荐自动应用',
    appliedManual: '已切换并锁定',
    appliedManualKeep: '保持当前偏好不变'
  },
  en: {
    auto: '🧭 Smart Auto',
    autoShort: 'Smart Auto',
    autoNote: 'When you have not locked a tier manually, the advisor applies the current recommendation.',
    locked: 'Locked to your manual preference',
    adaptive: 'Following the live recommendation',
    detail: 'Details',
    current: 'Current',
    recommended: 'Recommended',
    network: 'Network',
    hardware: 'Hardware',
    measured: 'Measured',
    connection: 'Connection',
    gpu: 'GPU / Renderer',
    memory: 'Device memory',
    cpu: 'Logical cores',
    state: 'State',
    unsupported: 'Not exposed by this browser',
    unknown: 'Unknown',
    mobile: 'Touch small screen',
    desktop: 'Desktop / large screen',
    turnAutoOn: 'Back to Smart Auto',
    detailsTitle: 'Smart Graphics & Frame Advisor',
    detailsLead: 'A recommendation based on real network speed, GPU, memory, and CPU cores on this device.',
    factsTitle: 'Live Probe',
    actionsTitle: 'Switch Instantly',
    noteTitle: 'Why this tier',
    noteSuffix: 'You can still lock any tier manually at any time.',
    promptTitle: 'This device is under a heavier load right now. Switch to [🍃 Eco Light] to reduce power use?',
    promptApply: 'Switch now',
    promptKeep: 'Keep fidelity',
    promptFoot: 'Shown at most once per round.',
    titleAttach: 'Placed beside the main entry for quick switching',
    settingsAttach: 'Visible inside Settings too',
    speedSlow: 'The current network is slow',
    speedFast: 'The current network is fast',
    saveData: 'Data saver is enabled',
    weakGpu: 'Graphics headroom looks limited',
    softwareGpu: 'This looks like software rendering',
    strongGpu: 'Graphics headroom looks strong',
    lowMem: 'Low-memory touch device',
    balancedLaptop: 'Mainstream laptop / M-series Air class',
    flagshipPhone: 'Flagship phone / high-end tablet class',
    reasonLowSlow: 'The network looks slow. Eco Light skips larger optional textures to load the fishing spot faster.',
    reasonLowWeak: 'Graphics headroom looks limited. Eco Light uses lighter effects and caps play at 30 fps to save power.',
    reasonLowMixed: 'The network or device has limited headroom. Eco Light reduces loading and rendering work.',
    reasonMedium: 'Balanced Smooth keeps detail on scales and lighting and supports up to 60 fps.',
    reasonHigh: 'A strong GPU and fast network are both detected, so Gallery Fidelity is recommended for the full reflections, material detail, and polished lighting.',
    appliedAuto: 'Applied from Smart Auto',
    appliedManual: 'Switched and locked',
    appliedManualKeep: 'Kept your current preference'
  }
};

let stylesInjected = false;
let advisorSeq = 0;

function langKey() {
  return profile && profile.settings && profile.settings.lang === 'en' ? 'en' : 'zh';
}

function text(key) {
  return LANG[langKey()][key];
}

function levelText(level, fieldZh, fieldEn) {
  const meta = LEVEL_META[level] || LEVEL_META.medium;
  return langKey() === 'en' ? meta[fieldEn] : meta[fieldZh];
}

function fmtNum(v, digits = 1) {
  return Number.isFinite(v) ? Number(v).toFixed(digits) : '0';
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function average(arr) {
  if (!arr || !arr.length) return 0;
  let sum = 0;
  for (const n of arr) sum += n;
  return sum / arr.length;
}

function median(arr) {
  if (!arr || !arr.length) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) * 0.5;
}

function escapeHtml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function isSmallTouchDevice() {
  const coarse = typeof window !== 'undefined'
    && window.matchMedia
    && window.matchMedia('(pointer: coarse)').matches;
  const side = typeof window !== 'undefined'
    ? Math.min(window.innerWidth || 2048, window.innerHeight || 2048)
    : 2048;
  return !!coarse && side <= 860;
}

function readRendererFingerprint(engine) {
  const out = {
    renderer: '',
    vendor: '',
    maskedRenderer: '',
    raw: ''
  };
  if (engine && engine.gpuProfile) {
    out.renderer = engine.gpuProfile.renderer || '';
    out.vendor = engine.gpuProfile.vendor || '';
    out.maskedRenderer = engine.gpuProfile.maskedRenderer || '';
  }
  if (out.renderer || out.maskedRenderer) {
    out.raw = [out.renderer, out.vendor, out.maskedRenderer].filter(Boolean).join(' ').trim();
    return out;
  }
  const gl = engine && engine.renderer && engine.renderer.getContext ? engine.renderer.getContext() : null;
  if (!gl) return out;
  try {
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (dbg) {
      out.renderer = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
      out.vendor = String(gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) || '');
    }
    out.maskedRenderer = String(gl.getParameter(gl.RENDERER) || '');
  } catch (_) {
    /* ignore missing GL strings */
  }
  out.raw = [out.renderer, out.vendor, out.maskedRenderer].filter(Boolean).join(' ').trim();
  return out;
}

function readHardwareProfile(engine) {
  const fp = readRendererFingerprint(engine);
  const cores = typeof navigator !== 'undefined' && Number.isFinite(navigator.hardwareConcurrency)
    ? navigator.hardwareConcurrency
    : null;
  const memory = typeof navigator !== 'undefined' && Number.isFinite(navigator.deviceMemory)
    ? navigator.deviceMemory
    : null;
  const raw = fp.raw || '';
  const fromEngine = (engine && engine.gpuProfile) || {};
  const isSoftware = !!fromEngine.isSoftware || SOFTWARE_RENDERER_RE.test(raw);
  const isWeakIntegrated = !!fromEngine.isWeakIntegrated || (!isSoftware && WEAK_GPU_RE.test(raw));
  const appleProClass = APPLE_PRO_RE.test(raw);
  const appleBase = /Apple M[1-9]\b/i.test(raw) && !appleProClass;
  const discrete = /GeForce|RTX|GTX|Radeon|RX \d|Arc|Discrete/i.test(raw);
  const strongGpu = !!fromEngine.strongGpu
    || (!isSoftware && STRONG_GPU_RE.test(raw) && (cores == null || cores >= 8));
  return {
    renderer: fp.renderer || fp.maskedRenderer || '',
    vendor: fp.vendor || '',
    maskedRenderer: fp.maskedRenderer || '',
    raw,
    isSoftware,
    isWeakIntegrated,
    isStrongGpu: strongGpu,
    appleProClass,
    appleBase,
    isDiscrete: discrete,
    memoryGb: memory,
    cores,
    smallTouchDevice: isSmallTouchDevice()
  };
}

function resourceSize(entry) {
  return Math.max(
    Number(entry && entry.encodedBodySize) || 0,
    Number(entry && entry.transferSize) || 0,
    Number(entry && entry.decodedBodySize) || 0
  );
}

function pickResourceEntries() {
  if (typeof performance === 'undefined' || !performance.getEntriesByType) return [];
  const entries = performance.getEntriesByType('resource') || [];
  return entries.filter((entry) => {
    if (!entry || !Number.isFinite(entry.duration) || entry.duration < 18) return false;
    const size = resourceSize(entry);
    if (size < 48 * 1024) return false;
    const type = String(entry.initiatorType || '').toLowerCase();
    if (RESOURCE_TYPE_OK.has(type)) return true;
    return RESOURCE_EXT_RE.test(String(entry.name || ''));
  });
}

function readMeasuredNetwork() {
  const entries = pickResourceEntries();
  const perItem = [];
  for (const entry of entries) {
    const bytes = resourceSize(entry);
    const secs = (Number(entry.duration) || 0) / 1000;
    if (!bytes || secs <= 0.018) continue;
    const mbps = bytes / 1048576 / secs;
    if (!Number.isFinite(mbps) || mbps <= 0) continue;
    perItem.push({
      name: entry.name || '',
      mbps,
      bytes,
      durationMs: entry.duration
    });
  }
  const speeds = perItem.map((it) => it.mbps).filter((n) => n > 0);
  let weighted = 0;
  let totalBytes = 0;
  let totalSecs = 0;
  for (const it of perItem) {
    totalBytes += it.bytes;
    totalSecs += it.durationMs / 1000;
  }
  if (totalBytes > 0 && totalSecs > 0) weighted = totalBytes / 1048576 / totalSecs;
  const measuredMBps = speeds.length
    ? clamp((median(speeds) * 0.68) + (weighted * 0.32), 0.08, 999)
    : null;
  return {
    measuredMBps,
    weightedMBps: weighted || null,
    sampleCount: perItem.length,
    samples: perItem
      .sort((a, b) => b.bytes - a.bytes)
      .slice(0, 6)
      .map((it) => ({
        name: it.name,
        mbps: +it.mbps.toFixed(2),
        bytes: it.bytes,
        durationMs: Math.round(it.durationMs)
      }))
  };
}

function readConnectionInfo() {
  const conn = typeof navigator !== 'undefined'
    ? (navigator.connection || navigator.mozConnection || navigator.webkitConnection || null)
    : null;
  return {
    downlinkMbps: conn && Number.isFinite(conn.downlink) ? conn.downlink : null,
    rttMs: conn && Number.isFinite(conn.rtt) ? conn.rtt : null,
    effectiveType: conn && conn.effectiveType ? String(conn.effectiveType) : '',
    saveData: !!(conn && conn.saveData),
    exposed: !!conn
  };
}

function buildProbeFlags(network, hardware) {
  const measured = network.measuredMBps;
  const eff = network.effectiveType || '';
  const slowNetwork = !!network.saveData
    || (Number.isFinite(network.rttMs) && network.rttMs > 220)
    || (Number.isFinite(measured) && measured < 1.8)
    || eff === '2g'
    || eff === '3g'
    || eff === 'slow-2g';
  const fastNetwork = (Number.isFinite(measured) && measured >= 5)
    || (Number.isFinite(network.downlinkMbps) && network.downlinkMbps >= 42 && (!Number.isFinite(measured) || measured >= 3.8));
  const lowMemPhone = !!hardware.smallTouchDevice && ((hardware.memoryGb != null && hardware.memoryGb <= 6) || (hardware.cores != null && hardware.cores <= 6));
  const weakGpu = !!hardware.isSoftware
    || !!hardware.isWeakIntegrated
    || ((hardware.cores != null && hardware.cores <= 4) && !hardware.isStrongGpu)
    || ((hardware.memoryGb != null && hardware.memoryGb <= 4) && hardware.smallTouchDevice);
  const strongGpu = !!hardware.isStrongGpu || !!hardware.appleProClass;
  return {
    slowNetwork,
    fastNetwork,
    lowMemPhone,
    weakGpu,
    strongGpu
  };
}

export function probeDeviceAndNetwork(engine) {
  const hardware = readHardwareProfile(engine);
  const netInfo = readConnectionInfo();
  const measured = readMeasuredNetwork();
  const network = {
    ...netInfo,
    measuredMBps: measured.measuredMBps,
    weightedMBps: measured.weightedMBps,
    sampleCount: measured.sampleCount,
    samples: measured.samples
  };
  const flags = buildProbeFlags(network, hardware);
  return {
    timestamp: Date.now(),
    network,
    hardware,
    flags
  };
}

function collectSignals(probe) {
  const signals = [];
  const { network, hardware, flags } = probe;
  if (flags.slowNetwork) {
    signals.push({
      key: network.saveData ? 'save-data' : 'slow-network',
      weight: network.saveData ? 6 : 5
    });
  }
  if (hardware.isSoftware) signals.push({ key: 'software-renderer', weight: 6 });
  else if (flags.weakGpu) signals.push({ key: 'weak-gpu', weight: 5 });
  if (flags.lowMemPhone) signals.push({ key: 'low-memory-phone', weight: 4 });
  if (flags.fastNetwork) signals.push({ key: 'fast-network', weight: 4 });
  if (hardware.appleProClass) signals.push({ key: 'apple-pro-class', weight: 5 });
  else if (flags.strongGpu) signals.push({ key: 'strong-gpu', weight: 4 });
  if (hardware.appleBase || ((hardware.cores || 0) >= 6 && !flags.strongGpu && !flags.weakGpu)) {
    signals.push({ key: hardware.smallTouchDevice ? 'flagship-phone' : 'balanced-laptop', weight: 3 });
  }
  return signals.sort((a, b) => b.weight - a.weight);
}

function signalLabel(key) {
  const map = {
    'slow-network': text('speedSlow'),
    'fast-network': text('speedFast'),
    'save-data': text('saveData'),
    'weak-gpu': text('weakGpu'),
    'software-renderer': text('softwareGpu'),
    'strong-gpu': text('strongGpu'),
    'apple-pro-class': text('strongGpu'),
    'low-memory-phone': text('lowMem'),
    'balanced-laptop': text('balancedLaptop'),
    'flagship-phone': text('flagshipPhone')
  };
  return map[key] || key;
}

function computeRecommendation(probe) {
  const { hardware, flags } = probe;
  const lowHard = flags.slowNetwork || hardware.isSoftware || flags.weakGpu || flags.lowMemPhone;
  const highHard = flags.fastNetwork
    && flags.strongGpu
    && !flags.lowMemPhone
    && !hardware.isSoftware
    && !flags.weakGpu
    && (hardware.memoryGb == null || hardware.memoryGb >= 8)
    && (hardware.cores == null || hardware.cores >= 8)
    && !hardware.smallTouchDevice;
  let level = 'medium';
  if (lowHard) level = 'low';
  else if (highHard) level = 'high';

  let reason = '';
  if (level === 'low') {
    if (flags.slowNetwork && !flags.weakGpu && !flags.lowMemPhone) reason = text('reasonLowSlow');
    else if (!flags.slowNetwork && (flags.weakGpu || flags.lowMemPhone)) reason = text('reasonLowWeak');
    else reason = text('reasonLowMixed');
  } else if (level === 'high') {
    reason = text('reasonHigh');
  } else {
    reason = text('reasonMedium');
  }

  const signals = collectSignals(probe);
  const topSignals = signals.slice(0, 3).map((it) => it.key);
  const meta = LEVEL_META[level];
  return {
    level,
    icon: meta.icon,
    accent: meta.accent,
    labelZh: meta.labelZh,
    labelEn: meta.labelEn,
    titleZh: meta.titleZh,
    titleEn: meta.titleEn,
    descZh: meta.descZh,
    descEn: meta.descEn,
    summaryZh: meta.summaryZh,
    summaryEn: meta.summaryEn,
    badgeZh: meta.badgeZh,
    badgeEn: meta.badgeEn,
    reasonZh: langKey() === 'zh' ? reason : LANG.zh[level === 'low' ? (flags.slowNetwork && !flags.weakGpu && !flags.lowMemPhone ? 'reasonLowSlow' : (!flags.slowNetwork && (flags.weakGpu || flags.lowMemPhone) ? 'reasonLowWeak' : 'reasonLowMixed')) : level === 'high' ? 'reasonHigh' : 'reasonMedium'],
    reasonEn: langKey() === 'en' ? reason : LANG.en[level === 'low' ? (flags.slowNetwork && !flags.weakGpu && !flags.lowMemPhone ? 'reasonLowSlow' : (!flags.slowNetwork && (flags.weakGpu || flags.lowMemPhone) ? 'reasonLowWeak' : 'reasonLowMixed')) : level === 'high' ? 'reasonHigh' : 'reasonMedium'],
    reason,
    topSignals,
    signalLabels: topSignals.map(signalLabel),
    skipOptionalHDMaps: level === 'low',
    effectiveQuality: level
  };
}

function currentLockedQuality() {
  const q = profile && profile.settings && profile.settings.quality;
  return q === 'low' || q === 'medium' || q === 'high' || q === 'auto' ? q : 'auto';
}

function currentDisplayedLevel(engine, recommendation) {
  const locked = currentLockedQuality();
  if (locked === 'low' || locked === 'medium' || locked === 'high') return locked;
  return (engine && engine.quality && engine.quality.name) || (recommendation && recommendation.level) || 'medium';
}

function shouldSkipOptionalHDMaps(engine, recommendation) {
  return currentDisplayedLevel(engine, recommendation) === 'low' && !!(recommendation && recommendation.skipOptionalHDMaps);
}

function ensureBridge(engine, state, api) {
  if (!engine) return;
  const bridge = engine.qualityAdvisor || {};
  bridge.id = state.id;
  bridge.getProbe = () => state.probe;
  bridge.getRecommendation = () => state.recommendation;
  bridge.getCurrentQuality = () => currentDisplayedLevel(engine, state.recommendation);
  bridge.refresh = api.refresh;
  bridge.open = api.open;
  bridge.apply = api.apply;
  Object.defineProperty(bridge, 'probe', { configurable: true, enumerable: true, get: () => state.probe });
  Object.defineProperty(bridge, 'recommendation', { configurable: true, enumerable: true, get: () => state.recommendation });
  Object.defineProperty(bridge, 'skipOptionalHDMaps', { configurable: true, enumerable: true, get: () => shouldSkipOptionalHDMaps(engine, state.recommendation) });
  engine.qualityAdvisor = bridge;
  if (typeof window !== 'undefined') {
    window.__fida = window.__fida || {};
    window.__fida.qualityAdvisor = bridge;
  }
}

function maybeAutoApply(state, { force = false } = {}) {
  if (!state.engine || !state.recommendation) return false;
  if (currentLockedQuality() !== 'auto') return false;
  const active = state.engine && state.engine.quality && state.engine.quality.name;
  // In 'auto' mode, default to silky 'medium' (downgrading to 'low' only on weak/software GPUs);
  // 'high' remains recommended on strong hardware so the player can opt into it anytime!
  const next = state.recommendation.level === 'low' ? 'low' : 'medium';
  if (!force && active === next) return false;
  if (active === next) return false;
  if (state.game && (state.game.state === 'play' || state.game.state === 'reveal')) return false;
  try {
    state.engine.setQuality(next);
    return true;
  } catch (_) {
    return false;
  }
}

function toneClass(level) {
  return level === 'low' ? 'is-low' : level === 'high' ? 'is-high' : 'is-medium';
}

function qualityButtonHtml(level, activeLevel, recommendedLevel, autoMode) {
  const meta = LEVEL_META[level];
  const isActive = level === activeLevel;
  const isRecommended = level === recommendedLevel;
  const sub = langKey() === 'en' ? meta.descEn : meta.descZh;
  const title = langKey() === 'en' ? meta.labelEn : meta.labelZh;
  return `
    <button
      type="button"
      class="qa-choice ${toneClass(level)}${isActive ? ' is-active' : ''}${isRecommended ? ' is-recommended' : ''}"
      data-qa-choice="${level}"
      data-auto="${autoMode && isActive ? 'true' : 'false'}"
      aria-pressed="${isActive ? 'true' : 'false'}"
      title="${escapeHtml(title)}"
    >
      <span class="qa-choice-main">${escapeHtml(title)}</span>
      <span class="qa-choice-sub">${escapeHtml(sub)}</span>
    </button>
  `;
}

function factChipHtml(label, value, wide = false) {
  return `<div class="qa-fact${wide ? ' is-wide' : ''}"><small>${escapeHtml(label)}</small><b>${escapeHtml(value)}</b></div>`;
}

function buildCardHtml(state, context = 'title') {
  const rec = state.recommendation || computeRecommendation(probeDeviceAndNetwork(state.engine));
  const probe = state.probe || probeDeviceAndNetwork(state.engine);
  const active = currentDisplayedLevel(state.engine, rec);
  const autoMode = currentLockedQuality() === 'auto';
  const note = langKey() === 'en' ? rec.reasonEn : rec.reasonZh;
  const modeNote = autoMode ? text('adaptive') : text('locked');
  const badge = langKey() === 'en' ? rec.badgeEn : rec.badgeZh;
  const measured = probe.network.measuredMBps != null
    ? `${fmtNum(probe.network.measuredMBps, probe.network.measuredMBps >= 10 ? 0 : 1)} MB/s`
    : text('unsupported');
  const exposed = probe.network.exposed
    ? [
      probe.network.downlinkMbps != null ? `${fmtNum(probe.network.downlinkMbps, 0)} Mbps` : null,
      probe.network.rttMs != null ? `${Math.round(probe.network.rttMs)} ms RTT` : null,
      probe.network.effectiveType || null
    ].filter(Boolean).join(' · ')
    : text('unsupported');
  const renderer = probe.hardware.renderer || probe.hardware.maskedRenderer || text('unknown');
  const mem = probe.hardware.memoryGb != null ? `${probe.hardware.memoryGb} GB` : text('unsupported');
  const cores = probe.hardware.cores != null ? `${probe.hardware.cores}` : text('unsupported');
  return `
    <section class="qa-card qa-card--${context} ${toneClass(rec.level)}" data-qa-card="${context}">
      <div class="qa-head">
        <span class="qa-badge">${escapeHtml(badge)}</span>
        <button type="button" class="qa-detail-link" data-qa-open="details">${escapeHtml(text('detail'))}</button>
      </div>
      <div class="qa-seg" role="group" aria-label="${escapeHtml(text('detailsTitle'))}">
        ${qualityButtonHtml('low', active, rec.level, autoMode)}
        ${qualityButtonHtml('medium', active, rec.level, autoMode)}
        ${qualityButtonHtml('high', active, rec.level, autoMode)}
      </div>
      <div class="qa-meta">
        <span class="qa-mode ${autoMode ? 'is-auto' : 'is-locked'}">${escapeHtml(modeNote)}</span>
        <button type="button" class="qa-auto-link${autoMode ? ' is-on' : ''}" data-qa-choice="auto">${escapeHtml(text('auto'))}</button>
      </div>
      <p class="qa-note">${escapeHtml(note)}</p>
      ${context === 'settings' ? `
        <div class="qa-facts">
          ${factChipHtml(text('measured'), measured)}
          ${factChipHtml(text('connection'), exposed, true)}
          ${factChipHtml(text('gpu'), renderer, true)}
          ${factChipHtml(text('memory'), mem)}
          ${factChipHtml(text('cpu'), cores)}
          ${factChipHtml(text('state'), probe.hardware.smallTouchDevice ? text('mobile') : text('desktop'))}
        </div>
      ` : ''}
    </section>
  `;
}

function bindCard(root, state) {
  if (!root) return;
  for (const btn of root.querySelectorAll('[data-qa-choice]')) {
    btn.addEventListener('click', () => {
      const choice = btn.getAttribute('data-qa-choice');
      applyChoice(state, choice, { openModal: false });
    });
  }
  const detail = root.querySelector('[data-qa-open="details"]');
  if (detail) detail.addEventListener('click', () => openQualityAdvisorModal({ state }));
}

function renderInto(root, state, context) {
  if (!root) return;
  // The #ui MutationObserver calls this after every DOM change, including the one this
  // function makes. Rebuilding identical markup would trigger it again, re-creating the
  // buttons every frame: a press and its release then land on different nodes and the
  // tier buttons never register a click. Only touch the DOM when the card actually changes.
  const html = buildCardHtml(state, context);
  if (root.__qaHtml === html && root.firstElementChild) return;
  root.__qaHtml = html;
  root.innerHTML = html;
  bindCard(root, state);
}

function ensureStyles() {
  if (stylesInjected || typeof document === 'undefined') return;
  stylesInjected = true;
  const style = document.createElement('style');
  style.id = 'quality-advisor-slimshi-style';
  style.textContent = `
    .qa-slot-title{margin-top:12px;width:min(100%,520px);}
    .qa-slot-settings{margin:10px 0 0;}
    .qa-card{
      position:relative;
      padding:12px 12px 10px;
      border-radius:22px;
      background:linear-gradient(180deg,rgba(255,255,255,.86),rgba(243,248,255,.76));
      box-shadow:0 12px 32px rgba(37,87,135,.12),0 4px 14px rgba(106,151,204,.10);
      backdrop-filter:blur(16px) saturate(1.06);
      -webkit-backdrop-filter:blur(16px) saturate(1.06);
      color:#1d3a50;
      overflow:hidden;
    }
    .qa-card::after{
      content:"";
      position:absolute;
      inset:auto -14% -48% auto;
      width:150px;
      height:150px;
      border-radius:999px;
      background:radial-gradient(circle at center,rgba(183,217,244,.42),rgba(183,217,244,0));
      pointer-events:none;
    }
    .qa-card.is-low::after{background:radial-gradient(circle at center,rgba(169,225,199,.38),rgba(169,225,199,0));}
    .qa-card.is-medium::after{background:radial-gradient(circle at center,rgba(183,217,244,.44),rgba(183,217,244,0));}
    .qa-card.is-high::after{background:radial-gradient(circle at center,rgba(248,225,168,.44),rgba(248,225,168,0));}
    .qa-head{
      display:flex;
      align-items:center;
      justify-content:space-between;
      gap:10px;
      margin-bottom:10px;
    }
    .qa-badge{
      display:inline-flex;
      align-items:center;
      gap:6px;
      min-height:28px;
      padding:0 12px;
      border-radius:999px;
      background:rgba(233,247,237,.94);
      color:#2f7d57;
      font-size:12px;
      font-weight:700;
      letter-spacing:.01em;
      box-shadow:inset 0 0 0 1px rgba(255,255,255,.24);
    }
    .qa-card.is-high .qa-badge{
      background:rgba(255,244,214,.96);
      color:#9a6b16;
    }
    .qa-detail-link,.qa-auto-link{
      appearance:none;
      border:0;
      border-radius:999px;
      background:var(--sl-wash,#e5effa);
      color:var(--sl-accent,#164d82);
      font:inherit;
      font-size:12px;
      font-weight:700;
      padding:4px 10px;
      cursor:pointer;
      transition:transform .2s cubic-bezier(.34,1.56,.64,1),background-color .18s ease,color .18s ease;
    }
    .qa-detail-link:hover,.qa-auto-link:hover{background:var(--sl-accent-soft,#e3f0fb);}
    .qa-auto-link.is-on{background:var(--mint-soft,#e2f4ed);color:var(--mint-deep,#135847);}
    @media (max-height: 680px) {
      .qa-slot-title{margin-top:8px;}
      .qa-slot-title .qa-card{padding:9px 10px 8px;border-radius:16px;}
      .qa-slot-title .qa-head{margin-bottom:6px;}
      .qa-slot-title .qa-seg{gap:6px;margin-bottom:6px;}
      .qa-slot-title .qa-choice{padding:7px 8px 6px;border-radius:13px;}
      .qa-slot-title .qa-meta{margin-bottom:0;}
      .qa-slot-title .qa-note{display:none;}
    }
    @media (pointer: coarse) {
      .qa-detail-link,.qa-auto-link{
        min-height:40px;
        min-width:44px;
        padding:6px 12px;
        display:inline-flex;
        align-items:center;
        justify-content:center;
      }
      .qa-choice{min-height:44px;}
    }
    .qa-seg{
      display:grid;
      grid-template-columns:repeat(3,minmax(0,1fr));
      gap:8px;
      margin-bottom:10px;
    }
    .qa-choice{
      appearance:none;
      border:0;
      border-radius:18px;
      padding:10px 11px 9px;
      text-align:left;
      cursor:pointer;
      color:#1d3a50;
      background:rgba(255,255,255,.74);
      box-shadow:0 3px 10px rgba(68,111,156,.08),inset 0 0 0 1px rgba(255,255,255,.48);
      transition:transform .18s ease, box-shadow .18s ease, background .18s ease;
    }
    .qa-choice:hover{transform:translateY(-1px);}
    .qa-choice:active{transform:translateY(0) scale(.985);}
    .qa-choice.is-active{
      background:rgba(240,248,255,.98);
      box-shadow:0 8px 18px rgba(53,113,168,.16),inset 0 0 0 1px rgba(255,255,255,.60);
    }
    .qa-choice.is-low.is-active{background:rgba(236,251,242,.98);}
    .qa-choice.is-high.is-active{background:rgba(255,248,231,.98);}
    .qa-choice.is-recommended .qa-choice-main::after{
      content:"  ✨";
      font-size:12px;
    }
    .qa-choice-main{
      display:block;
      font-size:12.5px;
      font-weight:800;
      line-height:1.28;
      margin-bottom:4px;
    }
    .qa-choice-sub{
      display:block;
      font-size:11px;
      color:rgba(29,58,80,.72);
      line-height:1.3;
    }
    .qa-meta{
      display:flex;
      align-items:center;
      justify-content:space-between;
      gap:10px;
      margin-bottom:8px;
    }
    .qa-mode{
      font-size:12px;
      color:rgba(29,58,80,.76);
      line-height:1.35;
    }
    .qa-mode.is-auto{color:#2f7d57;}
    .qa-note{
      margin:0;
      font-size:12px;
      line-height:1.55;
      color:rgba(29,58,80,.88);
    }
    .qa-facts{
      display:grid;
      grid-template-columns:repeat(2,minmax(0,1fr));
      gap:8px;
      margin-top:10px;
    }
    .qa-fact{
      min-width:0;
      padding:9px 10px;
      border-radius:16px;
      background:rgba(255,255,255,.72);
      box-shadow:inset 0 0 0 1px rgba(255,255,255,.42);
    }
    .qa-fact.is-wide{grid-column:1 / -1;}
    .qa-fact small{
      display:block;
      font-size:10px;
      line-height:1.2;
      color:rgba(29,58,80,.60);
      margin-bottom:4px;
    }
    .qa-fact b{
      display:block;
      min-width:0;
      font-size:12px;
      line-height:1.35;
      color:#1d3a50;
      word-break:break-word;
    }
    .qa-modal-sheet{
      padding:8px 0 2px;
    }
    .qa-modal-sheet h3{
      margin:16px 0 8px;
      font-size:14px;
      color:#1d3a50;
    }
    .qa-modal-sheet p{
      margin:0;
      color:rgba(29,58,80,.88);
      line-height:1.65;
      font-size:13px;
    }
    .qa-modal-note{
      margin-top:10px;
      padding:12px 14px;
      border-radius:18px;
      background:rgba(244,249,255,.92);
      box-shadow:inset 0 0 0 1px rgba(255,255,255,.46);
    }
    .qa-modal-actions{
      margin-top:10px;
    }
    .qa-courtesy{
      position:fixed;
      top:max(14px,env(safe-area-inset-top));
      right:max(14px,env(safe-area-inset-right));
      z-index:62;
      width:min(360px,calc(100vw - 24px));
      padding:14px 14px 12px;
      border-radius:22px;
      background:linear-gradient(180deg,rgba(255,255,255,.94),rgba(244,249,255,.88));
      box-shadow:0 18px 34px rgba(31,72,117,.16),0 4px 14px rgba(68,111,156,.10);
      backdrop-filter:blur(18px) saturate(1.08);
      -webkit-backdrop-filter:blur(18px) saturate(1.08);
      color:#1d3a50;
      pointer-events:auto !important;
      touch-action:manipulation;
      user-select:none;
      -webkit-user-select:none;
    }
    .qa-courtesy-close{
      position:absolute;
      top:8px;
      right:8px;
      width:36px;
      height:36px;
      min-width:36px;
      min-height:36px;
      display:inline-flex;
      align-items:center;
      justify-content:center;
      appearance:none;
      border:0;
      border-radius:999px;
      padding:0;
      font:inherit;
      font-size:19px;
      font-weight:700;
      line-height:1;
      cursor:pointer;
      pointer-events:auto;
      touch-action:manipulation;
      color:rgba(29,58,80,.78);
      background:rgba(255,255,255,.84);
      box-shadow:0 2px 8px rgba(68,111,156,.10),inset 0 0 0 1px rgba(255,255,255,.56);
      transition:transform .16s ease, background .16s ease, color .16s ease;
    }
    .qa-courtesy-close:hover{
      background:rgba(255,255,255,.98);
      color:#1d3a50;
      transform:scale(1.04);
    }
    .qa-courtesy-close:active{
      transform:scale(.95);
    }
    .qa-courtesy h4{
      margin:0 36px 8px 0;
      font-size:13.5px;
      line-height:1.5;
      color:#1d3a50;
    }
    .qa-courtesy p{
      margin:0;
      font-size:12px;
      line-height:1.55;
      color:rgba(29,58,80,.76);
    }
    .qa-courtesy-actions{
      display:flex;
      gap:8px;
      margin-top:10px;
    }
    .qa-courtesy-actions button{
      appearance:none;
      border:0;
      border-radius:16px;
      min-height:38px;
      padding:9px 14px;
      display:inline-flex;
      align-items:center;
      justify-content:center;
      font:inherit;
      font-size:12px;
      font-weight:800;
      cursor:pointer;
      pointer-events:auto;
      touch-action:manipulation;
      color:#1d3a50;
      background:rgba(255,255,255,.86);
      box-shadow:0 4px 12px rgba(68,111,156,.10),inset 0 0 0 1px rgba(255,255,255,.52);
      transition:transform .16s ease, box-shadow .16s ease, background .16s ease;
    }
    .qa-courtesy-actions button:hover{transform:translateY(-1px);}
    .qa-courtesy-actions button:active{transform:translateY(0) scale(.98);}
    .qa-courtesy-actions button[data-act="apply"]{
      background:rgba(236,251,242,.98);
      color:#2f7d57;
    }
    @media (max-width:560px){
      .qa-card{padding:10px 10px 9px;border-radius:20px;}
      .qa-head{margin-bottom:8px;}
      .qa-badge{min-height:26px;padding:0 10px;font-size:11.5px;}
      .qa-seg{grid-template-columns:1fr;gap:7px;}
      .qa-choice{padding:9px 10px 8px;border-radius:16px;}
      .qa-meta{flex-wrap:wrap;align-items:flex-start;}
      .qa-facts{grid-template-columns:1fr;}
      .qa-courtesy{top:auto;bottom:max(14px,env(safe-area-inset-bottom));right:12px;left:12px;width:auto;}
    }
  `;
  document.head.append(style);
}

function mountSlot(host, className) {
  if (!host) return null;
  let slot = host.querySelector(`:scope > .${className}`);
  if (!slot) {
    slot = document.createElement('div');
    slot.className = className;
    host.append(slot);
  }
  return slot;
}

export function mountQualityAdvisorPill(opts = {}) {
  ensureStyles();
  const host = opts.host || null;
  if (!host) return null;
  const state = opts.state || {
    id: 'preview',
    engine: opts.engine || null,
    game: opts.game || null,
    ui: opts.ui || null,
    recommendation: opts.recommendation || computeRecommendation(probeDeviceAndNetwork(opts.engine || null)),
    probe: opts.probe || probeDeviceAndNetwork(opts.engine || null)
  };
  const slot = mountSlot(host, opts.className || 'qa-slot-title');
  renderInto(slot, state, opts.context || 'title');
  return {
    element: slot,
    render() { renderInto(slot, state, opts.context || 'title'); },
    destroy() { slot.remove(); }
  };
}

function modalHtml(state) {
  const probe = state.probe || probeDeviceAndNetwork(state.engine);
  const rec = state.recommendation || computeRecommendation(probe);
  const note = langKey() === 'en' ? rec.reasonEn : rec.reasonZh;
  const signalText = rec.signalLabels && rec.signalLabels.length ? rec.signalLabels.join(' · ') : note;
  const networkInfo = [];
  if (probe.network.measuredMBps != null) networkInfo.push(`${text('measured')} ${fmtNum(probe.network.measuredMBps, probe.network.measuredMBps >= 10 ? 0 : 1)} MB/s`);
  if (probe.network.downlinkMbps != null) networkInfo.push(`${fmtNum(probe.network.downlinkMbps, 0)} Mbps`);
  if (probe.network.rttMs != null) networkInfo.push(`${Math.round(probe.network.rttMs)} ms RTT`);
  if (probe.network.effectiveType) networkInfo.push(probe.network.effectiveType);
  if (probe.network.saveData) networkInfo.push(text('saveData'));
  const gpuInfo = probe.hardware.renderer || probe.hardware.maskedRenderer || text('unknown');
  return `
    <div class="qa-modal-sheet">
      <p>${escapeHtml(text('detailsLead'))}</p>
      <h3>${escapeHtml(text('actionsTitle'))}</h3>
      <div class="qa-modal-actions">${buildCardHtml(state, 'settings')}</div>
      <h3>${escapeHtml(text('factsTitle'))}</h3>
      <div class="qa-facts">
        ${factChipHtml(text('recommended'), langKey() === 'en' ? rec.summaryEn : rec.summaryZh, true)}
        ${factChipHtml(text('network'), networkInfo.join(' · ') || text('unsupported'), true)}
        ${factChipHtml(text('gpu'), gpuInfo, true)}
        ${factChipHtml(text('memory'), probe.hardware.memoryGb != null ? `${probe.hardware.memoryGb} GB` : text('unsupported'))}
        ${factChipHtml(text('cpu'), probe.hardware.cores != null ? `${probe.hardware.cores}` : text('unsupported'))}
        ${factChipHtml(text('state'), probe.hardware.smallTouchDevice ? text('mobile') : text('desktop'))}
      </div>
      <h3>${escapeHtml(text('noteTitle'))}</h3>
      <div class="qa-modal-note">
        <p>${escapeHtml(note)}</p>
        <p style="margin-top:8px;">${escapeHtml(signalText)}</p>
        <p style="margin-top:8px;">${escapeHtml(text('noteSuffix'))}</p>
      </div>
    </div>
  `;
}

function bindModalCard(root, state) {
  bindCard(root, state);
}

function fallbackModal(state) {
  ensureStyles();
  const mount = document.body || document.documentElement;
  const overlay = document.createElement('div');
  overlay.style.cssText = 'position:fixed;inset:0;z-index:90;background:rgba(14,32,49,.24);display:flex;align-items:center;justify-content:center;padding:18px;';
  const sheet = document.createElement('div');
  sheet.style.cssText = 'width:min(720px,94vw);max-height:88vh;overflow:auto;background:rgba(255,255,255,.98);border-radius:26px;padding:18px 18px 16px;box-shadow:0 22px 48px rgba(20,46,74,.18);position:relative;';
  sheet.innerHTML = `
    <button type="button" data-qa-close="true" style="position:absolute;top:14px;right:14px;border:0;background:transparent;font:inherit;font-size:20px;cursor:pointer;color:#1d3a50;">×</button>
    <h2 style="margin:0 30px 8px 0;color:#1d3a50;">${escapeHtml(text('detailsTitle'))}</h2>
    ${modalHtml(state)}
  `;
  overlay.append(sheet);
  mount.append(overlay);
  const close = () => overlay.remove();
  overlay.addEventListener('click', (ev) => { if (ev.target === overlay) close(); });
  sheet.querySelector('[data-qa-close="true"]').addEventListener('click', close);
  bindModalCard(sheet, state);
  return close;
}

export function openQualityAdvisorModal(opts = {}) {
  const state = opts.state || {
    id: 'preview',
    engine: opts.engine || null,
    game: opts.game || null,
    ui: opts.ui || null,
    recommendation: opts.recommendation || computeRecommendation(probeDeviceAndNetwork(opts.engine || null)),
    probe: opts.probe || probeDeviceAndNetwork(opts.engine || null)
  };
  const ui = opts.ui || state.ui;
  if (ui && ui.modal) {
    let holder = null;
    ui.modal((paper) => {
      const titleEl = document.createElement('h2');
      titleEl.textContent = text('detailsTitle');
      const body = document.createElement('div');
      body.innerHTML = modalHtml(state);
      paper.append(titleEl, body);
      holder = body;
    }, { wide: true });
    if (holder) bindModalCard(holder, state);
    return true;
  }
  fallbackModal(state);
  return true;
}

function toastApplied(state, choice) {
  const ui = state.ui;
  if (!ui || !ui.toast) return;
  if (choice === 'auto') ui.toast(text('appliedAuto'));
  else ui.toast(`${text('appliedManual')} · ${levelText(choice, 'labelZh', 'labelEn')}`);
}

function syncAllCards(state) {
  if (state.titleSlot) renderInto(state.titleSlot, state, 'title');
  if (state.settingsSlot) renderInto(state.settingsSlot, state, 'settings');
}

function applyChoice(state, choice, { openModal = false } = {}) {
  const next = choice === 'low' || choice === 'medium' || choice === 'high' || choice === 'auto'
    ? choice
    : 'auto';
  profile.settings.quality = next;
  save();
  if (next === 'auto') maybeAutoApply(state, { force: true });
  else if (state.engine && state.engine.setQuality) state.engine.setQuality(next);
  syncAllCards(state);
  ensureBridge(state.engine, state, state.api);
  toastApplied(state, next);
  if (next !== 'auto' && state.promptEl) removePrompt(state);
  bus.emit('quality-advisor:changed', {
    choice: next,
    auto: next === 'auto',
    recommended: state.recommendation && state.recommendation.level
  });
  if (openModal) openQualityAdvisorModal({ state });
  return next;
}

function removePrompt(state) {
  if (!state) return;
  if (state.promptTimer) {
    clearTimeout(state.promptTimer);
    state.promptTimer = 0;
  }
  if (state.promptKeyHandler && typeof window !== 'undefined') {
    window.removeEventListener('keydown', state.promptKeyHandler);
    state.promptKeyHandler = null;
  }
  if (state.promptEl) {
    state.promptEl.remove();
    state.promptEl = null;
  }
}

function dismissPromptForSession(state, { toastKeep = false } = {}) {
  if (!state) return;
  state.sessionDismissed = true;
  state.playSessionKey = playSessionKeyOf(state);
  state.promptedKeys.add(state.playSessionKey);
  if (toastKeep && state.ui && state.ui.toast) state.ui.toast(text('appliedManualKeep'));
  removePrompt(state);
}

function showPrompt(state) {
  if (typeof document === 'undefined' || !state || state.promptEl || state.sessionDismissed) return;
  const root = document.getElementById('ui') || document.body;
  if (!root) return;
  state.playSessionKey = playSessionKeyOf(state);
  state.promptedKeys.add(state.playSessionKey);
  const el = document.createElement('aside');
  el.className = 'qa-courtesy';
  el.setAttribute('role', 'region');
  el.setAttribute('aria-label', text('detailsTitle'));
  el.innerHTML = `
    <button type="button" class="qa-courtesy-close" data-act="dismiss" aria-label="Close">×</button>
    <h4>${escapeHtml(text('promptTitle'))}</h4>
    <p>${escapeHtml(text('promptFoot'))}</p>
    <div class="qa-courtesy-actions">
      <button type="button" data-act="apply">${escapeHtml(text('promptApply'))}</button>
      <button type="button" data-act="keep">${escapeHtml(text('promptKeep'))}</button>
    </div>
  `;
  for (const evtName of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click']) {
    el.addEventListener(evtName, (ev) => {
      ev.stopPropagation();
    });
  }
  root.append(el);
  el.querySelector('[data-act="apply"]').addEventListener('click', (ev) => {
    ev.stopPropagation();
    state.promptedKeys.add(state.playSessionKey);
    applyChoice(state, 'low');
    removePrompt(state);
  });
  el.querySelector('[data-act="keep"]').addEventListener('click', (ev) => {
    ev.stopPropagation();
    dismissPromptForSession(state, { toastKeep: true });
  });
  el.querySelector('[data-act="dismiss"]').addEventListener('click', (ev) => {
    ev.stopPropagation();
    dismissPromptForSession(state, { toastKeep: false });
  });
  if (typeof window !== 'undefined') {
    const onKeyDown = (ev) => {
      if (ev.key !== 'Escape' || ev.defaultPrevented) return;
      if (state.ui && state.ui.modalOpen) return;
      ev.preventDefault();
      ev.stopPropagation();
      dismissPromptForSession(state, { toastKeep: false });
    };
    state.promptKeyHandler = onKeyDown;
    window.addEventListener('keydown', onKeyDown);
  }
  state.promptTimer = setTimeout(() => {
    state.promptTimer = 0;
    state.promptedKeys.add(state.playSessionKey);
    removePrompt(state);
  }, 12000);
  state.promptEl = el;
}

function playSessionKeyOf(state) {
  const game = state.game;
  const spot = game && game.spotDef && game.spotDef.id ? game.spotDef.id : 'none';
  const mode = game && game.modeId ? game.modeId : 'none';
  return `${spot}|${mode}|${state.playEpoch}`;
}

function isCurtainWarmupActive(state) {
  return !!(
    (state.game && state.game.warmingCurtain)
    || (state.ui && state.ui.isCurtainOpen && state.ui.isCurtainOpen())
  );
}

function syncCalmPlayClock(state, now = Date.now()) {
  const isPlaying = !!(state.game && state.game.state === 'play');
  const curtainOpen = isCurtainWarmupActive(state);
  if (!isPlaying || curtainOpen) {
    state.calmPlaySince = 0;
    return false;
  }
  if (!state.calmPlaySince) state.calmPlaySince = now;
  return true;
}

function shouldPromptLow(state) {
  if (!state || state.sessionDismissed) return false;
  const game = state.game;
  const engine = state.engine;
  if (!game || !engine) return false;
  if (currentDisplayedLevel(engine, state.recommendation) === 'low') return false;
  if (game.state !== 'play' || game.warmingCurtain || isCurtainWarmupActive(state)) {
    state.calmPlaySince = 0;
    return false;
  }
  const now = Date.now();
  if (!state.calmPlaySince || (now - state.calmPlaySince) < 8000) return false;
  const recent = (engine.stats && Array.isArray(engine.stats.last) ? engine.stats.last.slice(-120) : []).filter((n) => n > 0);
  const avgRecent = average(recent.slice(-90));
  const slowRatio = recent.length
    ? recent.filter((n) => n > 34).length / recent.length
    : 0;
  const stressed = (game.perfGuardLevel || 0) >= 2 || (recent.length >= 24 && avgRecent > 36 && slowRatio > 0.35);
  if (!stressed) return false;
  state.playSessionKey = playSessionKeyOf(state);
  return !state.promptedKeys.has(state.playSessionKey);
}

function locateTitleHost() {
  const title = document.getElementById('title');
  if (!title) return null;
  return title.querySelector('#title-auth') || title.querySelector('.title-portal') || title.querySelector('.title-stage');
}

function locateSettingsHost() {
  const modals = [...document.querySelectorAll('#ui .modal, .modal')];
  for (const modal of modals) {
    const h2 = modal.querySelector('h2');
    if (!h2) continue;
    const t = (h2.textContent || '').trim().toLowerCase();
    if (!['设置', 'settings'].includes(t)) continue;
    const rows = [...modal.querySelectorAll('.set-row')];
    for (const row of rows) {
      const label = row.querySelector('label');
      const txt = (label && label.textContent || '').trim().toLowerCase();
      if (txt === '画质' || txt === 'graphics') return row;
    }
  }
  return null;
}

function syncTitleMount(state) {
  const host = locateTitleHost();
  if (!host) {
    if (state.titleSlot) { state.titleSlot.remove(); state.titleSlot = null; }
    return;
  }
  state.titleSlot = mountSlot(host, 'qa-slot-title');
  renderInto(state.titleSlot, state, 'title');
}

function syncSettingsMount(state) {
  const row = locateSettingsHost();
  if (!row) {
    if (state.settingsSlot) { state.settingsSlot.remove(); state.settingsSlot = null; }
    return;
  }
  let slot = row.parentElement && row.parentElement.querySelector(':scope > .qa-slot-settings');
  if (!slot) {
    slot = document.createElement('div');
    slot.className = 'qa-slot-settings';
    row.insertAdjacentElement('afterend', slot);
  }
  state.settingsSlot = slot;
  renderInto(state.settingsSlot, state, 'settings');
}

function scheduleSync(state) {
  if (state.syncRaf) return;
  state.syncRaf = requestAnimationFrame(() => {
    state.syncRaf = 0;
    syncTitleMount(state);
    syncSettingsMount(state);
  });
}

function refreshProbe(state, { forceAutoApply = false } = {}) {
  state.probe = probeDeviceAndNetwork(state.engine);
  state.recommendation = computeRecommendation(state.probe);
  state.lastProbeAt = Date.now();
  maybeAutoApply(state, { force: forceAutoApply });
  ensureBridge(state.engine, state, state.api);
  syncAllCards(state);
  bus.emit('quality-advisor', {
    probe: state.probe,
    recommendation: state.recommendation,
    skipOptionalHDMaps: shouldSkipOptionalHDMaps(state.engine, state.recommendation)
  });
  return state.recommendation;
}

function onConnectionChange(state) {
  refreshProbe(state, { forceAutoApply: false });
  scheduleSync(state);
}

function attachConnectionListener(state) {
  const conn = typeof navigator !== 'undefined'
    ? (navigator.connection || navigator.mozConnection || navigator.webkitConnection || null)
    : null;
  if (!conn || !conn.addEventListener) return null;
  const onChange = () => onConnectionChange(state);
  conn.addEventListener('change', onChange);
  return () => conn.removeEventListener('change', onChange);
}

function createObserver(state) {
  if (typeof MutationObserver === 'undefined' || typeof document === 'undefined') return null;
  const root = document.getElementById('ui') || document.body || document.documentElement;
  if (!root) return null;
  const observer = new MutationObserver(() => scheduleSync(state));
  observer.observe(root, { childList: true, subtree: true });
  return observer;
}

function startPolling(state) {
  if (state.timer) clearInterval(state.timer);
  state.timer = setInterval(() => {
    if (typeof document !== 'undefined' && document.hidden) {
      state.calmPlaySince = 0;
      return;
    }
    const now = Date.now();
    if (!state.lastProbeAt || (now - state.lastProbeAt) > 30000) refreshProbe(state);
    const wasPlaying = !!state.wasPlaying;
    const isPlaying = !!(state.game && state.game.state === 'play');
    if (isPlaying && !wasPlaying) {
      state.playEpoch += 1;
      state.calmPlaySince = 0;
      state.playSessionKey = playSessionKeyOf(state);
    }
    state.wasPlaying = isPlaying;
    const calmPlay = syncCalmPlayClock(state, now);
    if (calmPlay && shouldPromptLow(state)) showPrompt(state);
    else if ((!calmPlay || state.sessionDismissed || currentDisplayedLevel(state.engine, state.recommendation) === 'low') && state.promptEl) removePrompt(state);
  }, 1000);
}

export function installQualityAdvisor({ engine, game = null, ui = null } = {}) {
  ensureStyles();
  const state = {
    id: `qa-${++advisorSeq}`,
    engine,
    game,
    ui,
    probe: null,
    recommendation: null,
    titleSlot: null,
    settingsSlot: null,
    promptEl: null,
    promptTimer: 0,
    promptKeyHandler: null,
    sessionDismissed: false,
    calmPlaySince: 0,
    lastProbeAt: 0,
    promptedKeys: new Set(),
    playEpoch: 0,
    playSessionKey: 'none|none|0',
    wasPlaying: false,
    timer: 0,
    syncRaf: 0,
    observer: null,
    cleanups: [],
    api: null
  };
  const api = {
    id: state.id,
    refresh(opts = {}) { return refreshProbe(state, opts); },
    open() { return openQualityAdvisorModal({ state }); },
    apply(choice, opts = {}) { return applyChoice(state, choice, opts); },
    dismissPrompt() { dismissPromptForSession(state, { toastKeep: false }); return true; },
    getState() {
      return {
        probe: state.probe,
        recommendation: state.recommendation,
        currentQuality: currentDisplayedLevel(state.engine, state.recommendation),
        skipOptionalHDMaps: shouldSkipOptionalHDMaps(state.engine, state.recommendation),
        sessionDismissed: !!state.sessionDismissed,
        calmPlaySince: state.calmPlaySince || 0,
        promptOpen: !!state.promptEl
      };
    },
    destroy() {
      removePrompt(state);
      if (state.timer) clearInterval(state.timer);
      if (state.syncRaf) cancelAnimationFrame(state.syncRaf);
      if (state.observer) state.observer.disconnect();
      for (const off of state.cleanups.splice(0)) {
        try { off && off(); } catch (_) { /* ignore */ }
      }
      if (state.titleSlot) state.titleSlot.remove();
      if (state.settingsSlot) state.settingsSlot.remove();
    }
  };
  state.api = api;

  refreshProbe(state, { forceAutoApply: true });
  scheduleSync(state);
  state.observer = createObserver(state);
  startPolling(state);

  if (typeof window !== 'undefined') {
    const onResize = () => { refreshProbe(state); scheduleSync(state); };
    const onVisible = () => {
      state.calmPlaySince = 0;
      if (!document.hidden) { refreshProbe(state); scheduleSync(state); }
    };
    const onOnline = () => refreshProbe(state);
    window.addEventListener('resize', onResize, { passive: true });
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisible);
    state.cleanups.push(() => window.removeEventListener('resize', onResize));
    state.cleanups.push(() => window.removeEventListener('online', onOnline));
    state.cleanups.push(() => document.removeEventListener('visibilitychange', onVisible));
  }

  const offConn = attachConnectionListener(state);
  if (offConn) state.cleanups.push(offConn);
  state.cleanups.push(bus.on('quality', () => syncAllCards(state)));
  state.cleanups.push(bus.on('profile-restored', () => { refreshProbe(state, { forceAutoApply: true }); scheduleSync(state); }));
  state.cleanups.push(bus.on('spot-loaded', () => {
    state.playEpoch += 1;
    state.calmPlaySince = 0;
    state.playSessionKey = playSessionKeyOf(state);
    removePrompt(state);
  }));
  state.cleanups.push(bus.on('play-mode-changed', () => {
    refreshProbe(state, { forceAutoApply: true });
    scheduleSync(state);
  }));

  ensureBridge(engine, state, api);
  return api;
}

export default installQualityAdvisor;
