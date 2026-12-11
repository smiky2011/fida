/* Early Song-ink boot stub: renders the unified「左岸弯竿牵灵动小鱼游春水」60fps progress bar
   from millisecond 0 while main_slimshi.js + three.module.js stream in, hands off progress
   seamlessly to #boot, and guards against stale Service Worker / cold-network stalls. */

const uiRoot = document.getElementById('ui');

function detectBootLang() {
  try {
    const q = new URLSearchParams(location.search).get('lang');
    if (q === 'en' || q === 'zh') return q;
    const raw = localStorage.getItem('fida_profile_slimshi_v1') || localStorage.getItem('fida_profile_v1');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.settings && parsed.settings.lang === 'en') return 'en';
    }
  } catch (_) { /* ignore */ }
  return 'zh';
}

const isZh = detectBootLang() !== 'en';
const STUB_STYLE_ID = 'fida-boot-stub-style-slimshi';

function warmCoreGameFonts() {
  if (typeof document === 'undefined' || !document.fonts || typeof document.fonts.load !== 'function') return;
  // One glyph loads the entire atomic unified WOFF2; fail-open so boot never stalls.
  try {
    const regular = document.fonts.load('400 16px "Noto Serif SC"', '一');
    const display = document.fonts.load('700 24px "Noto Serif SC"', '一');
    if (regular && typeof regular.catch === 'function') regular.catch(() => {});
    if (display && typeof display.catch === 'function') display.catch(() => {});
  } catch (_) { /* fail-open: never block boot */ }
}
warmCoreGameFonts();

const PHASE_META = {
  'stub-ready':       { floor: 6,  cap: 44, zh: '正在载入 3D 引擎模块…',   en: 'Loading 3D engine modules…' },
  'stub-import-main': { floor: 12, cap: 56, zh: '正在载入 3D 引擎模块…',   en: 'Loading 3D engine modules…' },
  'module-start':     { floor: 44, cap: 66, zh: '正在初始化渲染管线…',     en: 'Initializing render pipeline…' },
  'quality-picked':   { floor: 52, cap: 72, zh: '正在初始化渲染管线…',     en: 'Initializing render pipeline…' },
  'engine-ready':     { floor: 62, cap: 79, zh: '正在初始化渲染管线…',     en: 'Initializing render pipeline…' },
  'input-ready':      { floor: 68, cap: 82, zh: '正在初始化渲染管线…',     en: 'Initializing render pipeline…' },
  'game-ready':       { floor: 74, cap: 85, zh: '正在展开水墨卷轴…',       en: 'Opening Song-ink title scroll…' },
  'ui-ready':         { floor: 80, cap: 88, zh: '正在展开水墨卷轴…',       en: 'Opening Song-ink title scroll…' },
  'advisor-ready':    { floor: 83, cap: 88, zh: '正在展开水墨卷轴…',       en: 'Opening Song-ink title scroll…' },
  'exports-ready':    { floor: 85, cap: 88, zh: '正在展开水墨卷轴…',       en: 'Opening Song-ink title scroll…' },
  'spot-load-start':  { floor: 82, cap: 88, zh: '正在展开水墨卷轴…',       en: 'Opening Song-ink title scroll…' },
  'spot-load-done':   { floor: 86, cap: 88, zh: '正在展开水墨卷轴…',       en: 'Opening Song-ink title scroll…' }
};

if (typeof window !== 'undefined') {
  window.__fidaBootPhase = 'stub-ready';
  window.__fidaBootProgress = 0.06;
  try {
    const q = (typeof location !== 'undefined' && location.search) || '';
    const fast = !!window.__FIDA_FAST_TEST__ || /[?&](probe|manual)\b/.test(q);
    if (fast && document.documentElement) document.documentElement.classList.add('fida-fast-test-slimshi');
  } catch (_) { /* ignore */ }
}

if (typeof document !== 'undefined' && !document.getElementById(STUB_STYLE_ID)) {
  const style = document.createElement('style');
  style.id = STUB_STYLE_ID;
  style.textContent = `
    [data-boot-stub-slimshi]{
      position:fixed;
      inset:0;
      display:grid;
      place-items:center;
      padding:28px;
      background:radial-gradient(ellipse at 50% 55%, #132528, #060b0c 76%);
      color:#f4efe4;
      font-family:var(--serif, "Noto Serif SC", "Songti SC", "PingFang SC", "Microsoft YaHei", serif);
      font-size:14px;
      font-weight:500;
      line-height:1.6;
      letter-spacing:.02em;
      text-align:center;
      pointer-events:auto;
      z-index:8;
      overflow:hidden;
    }
    [data-boot-stub-slimshi]::after{
      content:"";
      position:absolute;
      inset:0;
      background:radial-gradient(ellipse at 50% 50%, rgba(8,16,18,.28), rgba(5,10,11,.84) 78%);
      pointer-events:none;
    }
    .boot-stub-inner{
      position:relative;
      z-index:1;
      display:flex;
      flex-direction:column;
      align-items:center;
      width:min(380px, 86vw);
    }
    .boot-stub-seal{
      width:42px;
      height:42px;
      border-radius:6px;
      background:#b3352a;
      color:#fbf3e6;
      font-size:24px;
      font-weight:700;
      display:grid;
      place-items:center;
      margin-bottom:12px;
      box-shadow:0 0 0 1px rgba(255,235,220,.28) inset, 0 8px 24px rgba(179,53,42,.42);
      transform:rotate(-3deg);
    }
    .boot-stub-mark{
      font-size:clamp(38px, 7.5vw, 56px);
      font-weight:600;
      color:#f5f0e5;
      letter-spacing:.08em;
      line-height:1.12;
      text-shadow:0 6px 28px rgba(0,0,0,.6);
    }
    .boot-stub-mark .fida{
      font-size:.76em;
      letter-spacing:.04em;
      margin-right:.08em;
    }
    .boot-stub-kicker{
      margin-top:6px;
      font-size:12px;
      letter-spacing:.24em;
      color:rgba(247,250,255,.76);
    }
    .boot-stub-stage{
      position:relative;
      width:min(380px, 84vw);
      height:76px;
      margin:14px auto 0;
      pointer-events:none;
    }
    .boot-stub-stream{
      position:absolute;
      left:6px;
      right:6px;
      bottom:6px;
      height:22px;
      border-radius:999px;
      background:linear-gradient(180deg, rgba(244,251,255,.16), rgba(196,232,246,.08));
      box-shadow:0 0 0 1px rgba(210,236,248,.18) inset, 0 8px 24px rgba(0,0,0,.22);
      overflow:hidden;
    }
    .boot-stub-fill{
      display:block;
      height:100%;
      width:6%;
      border-radius:inherit;
      background:linear-gradient(90deg, rgba(104,196,228,.90) 0%, rgba(116,214,186,.92) 58%, rgba(240,212,154,.90) 100%);
      box-shadow:0 0 18px rgba(143,211,190,.38);
      transition:none;
      will-change:width;
    }
    .boot-stub-waves{
      position:absolute;
      left:0;
      top:0;
      width:200%;
      height:100%;
      opacity:.52;
      background-image:repeating-linear-gradient(90deg, rgba(255,255,255,0) 0px, rgba(255,255,255,.38) 18px, rgba(255,255,255,0) 36px);
      animation:boot-stub-wave-flow 1.65s linear infinite;
    }
    .boot-stub-bubbles{
      position:absolute;
      inset:0;
      overflow:hidden;
      pointer-events:none;
    }
    .boot-stub-bubbles i{
      position:absolute;
      bottom:3px;
      border-radius:999px;
      background:rgba(248,254,255,.82);
      box-shadow:0 0 4px rgba(255,255,255,.55);
      animation:boot-stub-bubble-drift 2.2s linear infinite;
    }
    .boot-stub-bubbles .b1{ left:18%; width:4px; height:4px; animation-delay:-.3s; }
    .boot-stub-bubbles .b2{ left:44%; width:3.5px; height:3.5px; bottom:7px; animation-delay:-1.1s; }
    .boot-stub-bubbles .b3{ left:68%; width:4px; height:4px; animation-delay:-.7s; }
    .boot-stub-bubbles .b4{ left:86%; width:3px; height:3px; bottom:6px; animation-delay:-1.6s; }
    .boot-stub-bubbles .eb{
      position:absolute;
      left:56%;
      bottom:1px;
      font-size:10px;
      line-height:1;
      animation:boot-stub-bubble-drift 2.0s ease-out -.9s infinite;
    }
    .boot-stub-svg{
      position:absolute;
      inset:0;
      width:100%;
      height:100%;
      overflow:visible;
    }
    /* Collapse legacy straight track cleanly while keeping role=progressbar in DOM */
    .boot-stub-track{
      width:min(340px, 78vw);
      height:0;
      margin:0;
      opacity:0;
      overflow:hidden;
      pointer-events:none;
    }
    .boot-stub-meta{
      display:flex;
      justify-content:space-between;
      align-items:center;
      gap:12px;
      width:min(368px, 82vw);
      margin-top:6px;
      font-size:13px;
      color:rgba(247,250,255,.88);
    }
    .boot-stub-copy{
      text-align:left;
      overflow:hidden;
      text-overflow:ellipsis;
      white-space:nowrap;
      font-weight:600;
    }
    .boot-stub-pct{
      padding:5px 10px 4px;
      border-radius:999px;
      background:rgba(255,255,255,.12);
      box-shadow:0 0 0 1px rgba(244,249,252,.18) inset;
      font-size:11.5px;
      font-weight:700;
      color:#f3dc9e;
      font-variant-numeric:tabular-nums;
      flex:none;
    }
    .boot-stub-actions, .fida-boot-watchdog-actions{
      margin-top:16px;
      min-height:36px;
      display:flex;
      justify-content:center;
      align-items:center;
    }
    .fida-boot-skip-btn{
      appearance:none;
      border:1px solid rgba(240,212,154,.42);
      background:rgba(16,33,38,.82);
      color:#f7efe0;
      padding:8px 18px;
      border-radius:999px;
      font-family:var(--serif, "Noto Serif SC", "Songti SC", "PingFang SC", "Microsoft YaHei", serif);
      font-size:13px;
      font-weight:600;
      line-height:1.2;
      letter-spacing:.04em;
      cursor:pointer;
      pointer-events:auto;
      box-shadow:0 10px 26px rgba(0,0,0,.36), 0 1px 0 rgba(255,255,255,.14) inset;
      backdrop-filter:blur(10px);
      -webkit-backdrop-filter:blur(10px);
      transition:transform .22s cubic-bezier(.34,1.56,.64,1), opacity .22s ease;
    }
    .fida-boot-skip-btn:hover{ transform:translateY(-1.5px) scale(1.02); }
    .fida-boot-skip-btn:active{ transform:scale(.97); }
    @keyframes boot-stub-wave-flow{
      0%{ transform:translate3d(-50%,0,0); }
      100%{ transform:translate3d(0%,0,0); }
    }
    @keyframes boot-stub-bubble-drift{
      0%{ transform:translate3d(-8px,4px,0) scale(.65); opacity:0; }
      25%{ opacity:.86; }
      80%{ opacity:.64; }
      100%{ transform:translate3d(16px,-12px,0) scale(1.08); opacity:0; }
    }
  `;
  (document.head || document.documentElement).append(style);
}

let stubEl = null;
let stubStreamFillEl = null;
let stubLegacyFillEl = null;
let stubCopyEl = null;
let stubPctEl = null;
let stubActionsEl = null;
let stubRodEl = null;
let stubTipEl = null;
let stubCrankEl = null;
let stubLineEl = null;
let stubFloatEl = null;
let stubSplashEl = null;
let stubKoiMoverEl = null;
let stubKoiTiltEl = null;
let stubKoiTailEl = null;
let stubKoiBubblesEl = null;

if (uiRoot && !uiRoot.querySelector('[data-boot-stub-slimshi]')) {
  stubEl = document.createElement('div');
  stubEl.setAttribute('data-boot-stub-slimshi', '');
  stubEl.setAttribute('data-phase', 'stub-ready');
  stubEl.innerHTML = `
    <div class="boot-stub-inner">
      <div class="boot-stub-seal" aria-hidden="true">钓</div>
      <div class="boot-stub-mark"><span class="fida">Fida</span>${isZh ? ' 钓场' : ' Waters'}</div>
      <div class="boot-stub-kicker">${isZh ? '第一人称写实垂钓 · 鲜鱼料理 · 鱼塘江湖' : 'FIRST-PERSON REALISTIC ANGLING & CULINARY'}</div>
      <div class="boot-stub-stage" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="6">
        <div class="boot-stub-stream">
          <i class="boot-stub-fill" style="width:6.00%"><span class="boot-stub-waves"></span></i>
          <div class="boot-stub-bubbles" aria-hidden="true"><i class="b1"></i><i class="b2"></i><i class="b3"></i><i class="b4"></i><span class="eb">🫧</span></div>
        </div>
        <svg class="boot-stub-svg" viewBox="0 0 400 84" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <defs>
            <linearGradient id="bstub-koi-body" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="#fffdf9"/><stop offset="56%" stop-color="#fff0e6"/><stop offset="100%" stop-color="#ffd5c2"/>
            </linearGradient>
            <linearGradient id="bstub-rod" x1="0%" y1="100%" x2="100%" y2="0%">
              <stop offset="0%" stop-color="#8b5d33"/><stop offset="40%" stop-color="#c69353"/><stop offset="100%" stop-color="#f2d699"/>
            </linearGradient>
          </defs>
          <path d="M2 73 C12 65, 28 65, 42 73 Z" fill="rgba(76,126,112,.38)"/>
          <path d="M8 70 L25 56" stroke="#6c4526" stroke-width="4.4" stroke-linecap="round"/>
          <path class="bstub-rod-blank" d="M24 56.5 Q52 18 86 20" fill="none" stroke="url(#bstub-rod)" stroke-width="2.35" stroke-linecap="round"/>
          <circle class="bstub-rod-tip" cx="86" cy="20" r="1.75" fill="#f7de9c"/>
          <g transform="translate(24, 61.5)">
            <circle cx="0" cy="1.5" r="5.3" fill="rgba(26,48,64,.86)" stroke="#d9b26a" stroke-width="1.5"/>
            <g class="bstub-reel-crank" transform="translate(0, 1.5) rotate(0)">
              <line x1="0" y1="0" x2="5.8" y2="0" stroke="#eef6fa" stroke-width="1.45" stroke-linecap="round"/>
              <circle cx="6.3" cy="0" r="1.55" fill="#f0c97d"/>
            </g>
          </g>
          <path class="bstub-line" d="M86 20 Q100 44 108 58" fill="none" stroke="rgba(235,250,255,.88)" stroke-width="1.25" stroke-linecap="round"/>
          <g class="bstub-float" transform="translate(98, 44) rotate(8)">
            <line x1="0" y1="-5" x2="0" y2="4" stroke="#fff8ee" stroke-width="1" stroke-linecap="round"/>
            <ellipse cx="0" cy="0.5" rx="1.5" ry="2.7" fill="#f6efe2" stroke="#c84b31" stroke-width=".7"/>
          </g>
          <ellipse class="bstub-splash-ring" cx="104" cy="64" rx="11" ry="3.2" fill="none" stroke="rgba(220,248,255,.72)" stroke-width="1.2" opacity="0"/>
          <g class="bstub-koi-mover" transform="translate(104, 60)">
            <g class="bstub-koi-tilt">
              <g class="bstub-koi-tail" transform="translate(-14, 0.5)">
                <path d="M0 0 C-6 -4.5, -11 -8.5, -15 -7 C-13 -2.5, -13 2.5, -15 7 C-11 8.5, -6 4.5, 0 0 Z" fill="#ff9b76"/>
              </g>
              <path d="M-7 -7.8 C-2 -13.2, 6 -12.6, 9 -7.2 C4 -6.4, -2 -6.2, -7 -7.8 Z" fill="#f38b67"/>
              <path d="M-15 0 C-15 -7.8, -5 -11.5, 6 -10.8 C14.5 -10.2, 20.5 -5.2, 21.5 0 C20.5 5.6, 14.2 10.2, 5.5 10.6 C-5.5 11.0, -15 7.4, -15 0 Z" fill="url(#bstub-koi-body)"/>
              <path d="M-3 -9.8 C3 -10.6, 10 -8.8, 12.5 -4.4 C8.5 -1.8, 2.5 -2.2, -2.5 -5.2 Z" fill="#ec6842" opacity=".92"/>
              <circle cx="13.2" cy="2.6" r="2.2" fill="#ff9685" opacity=".58"/>
              <circle cx="14.2" cy="-2.0" r="2.2" fill="#1e3340"/>
              <circle cx="14.9" cy="-2.7" r=".8" fill="#ffffff"/>
              <path d="M17.1 2.0 Q19.1 3.1 20.8 1.4" fill="none" stroke="#cf7058" stroke-width="1.2" stroke-linecap="round"/>
            </g>
            <g class="bstub-koi-bubbles" opacity="0">
              <circle cx="24" cy="-6" r="2.0" fill="rgba(225,250,255,.72)" stroke="rgba(138,214,236,.85)" stroke-width=".7"/>
              <path d="M21 -13.5 C21 -15.1, 18.7 -15.6, 18.7 -13.9 C18.7 -12.5, 21 -11.3, 21 -10.6 C21 -11.3, 23.3 -12.5, 23.3 -13.9 C23.3 -15.6, 21 -15.1, 21 -13.5 Z" fill="#ff8da1" opacity=".86"/>
            </g>
          </g>
        </svg>
      </div>
      <div class="boot-stub-track" aria-hidden="true"><i style="width:6.00%"></i></div>
      <div class="boot-stub-meta">
        <span class="boot-stub-copy">${isZh ? '正在载入 3D 引擎模块…' : 'Loading 3D engine modules…'}</span>
        <b class="boot-stub-pct">6%</b>
      </div>
      <div class="boot-stub-actions"></div>
    </div>
  `;
  stubStreamFillEl = stubEl.querySelector('.boot-stub-fill');
  stubLegacyFillEl = stubEl.querySelector('.boot-stub-track i');
  stubCopyEl = stubEl.querySelector('.boot-stub-copy');
  stubPctEl = stubEl.querySelector('.boot-stub-pct');
  stubActionsEl = stubEl.querySelector('.boot-stub-actions');
  stubRodEl = stubEl.querySelector('.bstub-rod-blank');
  stubTipEl = stubEl.querySelector('.bstub-rod-tip');
  stubCrankEl = stubEl.querySelector('.bstub-reel-crank');
  stubLineEl = stubEl.querySelector('.bstub-line');
  stubFloatEl = stubEl.querySelector('.bstub-float');
  stubSplashEl = stubEl.querySelector('.bstub-splash-ring');
  stubKoiMoverEl = stubEl.querySelector('.bstub-koi-mover');
  stubKoiTiltEl = stubEl.querySelector('.bstub-koi-tilt');
  stubKoiTailEl = stubEl.querySelector('.bstub-koi-tail');
  stubKoiBubblesEl = stubEl.querySelector('.bstub-koi-bubbles');
  uiRoot.append(stubEl);
}

const stubStartAt = (typeof performance !== 'undefined' ? performance.now() : Date.now());
let shownPct = 6;
let lastRafAt = stubStartAt;
let currentPhase = 'stub-ready';

function applyStubVisuals(pct, meta, nowTs) {
  const clamped = Math.max(6, Math.min(88, pct));
  if (typeof window !== 'undefined') {
    window.__fidaBootProgress = Math.max(Number(window.__fidaBootProgress) || 0, clamped / 100);
  }
  if (!stubEl || !stubEl.isConnected) return;
  const wStr = `${clamped.toFixed(2)}%`;
  if (stubStreamFillEl) stubStreamFillEl.style.width = wStr;
  if (stubLegacyFillEl) stubLegacyFillEl.style.width = wStr;
  const rounded = String(Math.round(clamped));
  const stageEl = stubEl.querySelector('.boot-stub-stage');
  if (stageEl && stageEl.getAttribute('aria-valuenow') !== rounded) {
    stageEl.setAttribute('aria-valuenow', rounded);
  }
  if (stubPctEl) {
    const pctText = `${rounded}%`;
    if (stubPctEl.textContent !== pctText) stubPctEl.textContent = pctText;
  }
  if (meta && stubCopyEl) {
    const nextCopy = isZh ? meta.zh : meta.en;
    if (stubCopyEl.textContent !== nextCopy) stubCopyEl.textContent = nextCopy;
  }

  /* Animate left-bank rod bend + nod, spinning reel, curved fishing line, splash & popping bubbles */
  const t = ((nowTs || lastRafAt) - stubStartAt) * 0.001;
  const p = clamped / 100;
  const cycle = (t * 0.76) % 1;
  const hopArc = cycle < 0.45 ? Math.sin((cycle / 0.45) * Math.PI) : 0;
  const koiX = 88 + p * 282;
  const koiY = 63.5 - hopArc * 17 + Math.sin(t * 5.2) * 2.0 * (1 - hopArc * 0.5);
  const tiltDeg = hopArc > 0.02
    ? ((cycle < 0.225 ? -18 : 15) * Math.sin((cycle / 0.45) * Math.PI))
    : Math.cos(t * 5.2) * 4.2;
  const tailDeg = Math.sin(t * 14.0) * (14 + hopArc * 8.5);
  const nodHarmonic = hopArc > 0.01 ? Math.sin(cycle * Math.PI * 3.0) * hopArc * 2.5 : 0;
  const tug = hopArc * 0.68 + 0.35 * (0.5 + 0.5 * Math.sin(t * 3.8)) + p * 0.28;
  const tipX = 82 + p * 26 + tug * 5.5;
  const tipY = 17 + tug * 9.5 + nodHarmonic;
  if (stubKoiMoverEl) stubKoiMoverEl.setAttribute('transform', `translate(${koiX.toFixed(1)},${koiY.toFixed(1)})`);
  if (stubKoiTiltEl) stubKoiTiltEl.setAttribute('transform', `rotate(${tiltDeg.toFixed(1)})`);
  if (stubKoiTailEl) stubKoiTailEl.setAttribute('transform', `translate(-14,0.5) rotate(${tailDeg.toFixed(1)})`);
  if (stubSplashEl) {
    const splashPhase = (cycle >= 0.38 && cycle <= 0.68) ? (cycle - 0.38) / 0.30 : -1;
    if (splashPhase >= 0) {
      stubSplashEl.setAttribute('cx', koiX.toFixed(1));
      stubSplashEl.setAttribute('rx', (8.5 + splashPhase * 14).toFixed(1));
      stubSplashEl.setAttribute('opacity', ((1 - splashPhase) * 0.78).toFixed(2));
    } else {
      stubSplashEl.setAttribute('opacity', '0');
    }
  }
  if (stubKoiBubblesEl) {
    const bubCycle = (t * 0.95 + p * 1.5) % 1;
    stubKoiBubblesEl.setAttribute('opacity', (Math.sin(bubCycle * Math.PI) * 0.9).toFixed(2));
    stubKoiBubblesEl.setAttribute('transform', `translate(${(Math.sin(t * 6.2) * 2).toFixed(1)},${(-bubCycle * 14).toFixed(1)})`);
  }
  if (stubRodEl) stubRodEl.setAttribute('d', `M24 56.5 Q${(48 + p * 8).toFixed(1)} ${(16 - tug * 2.2 + nodHarmonic * 0.4).toFixed(1)} ${tipX.toFixed(1)} ${tipY.toFixed(1)}`);
  if (stubTipEl) {
    stubTipEl.setAttribute('cx', tipX.toFixed(1));
    stubTipEl.setAttribute('cy', tipY.toFixed(1));
  }
  if (stubCrankEl) stubCrankEl.setAttribute('transform', `translate(0,1.5) rotate(${((t * 250 + p * 360) % 360).toFixed(1)})`);
  const rad = tiltDeg * Math.PI / 180;
  const mouthX = koiX + Math.cos(rad) * 20.5;
  const mouthY = koiY + Math.sin(rad) * 20.5;
  const lineCtrlX = tipX + (mouthX - tipX) * 0.44;
  const lineCtrlY = Math.max(tipY, mouthY) * 0.62 + (tipY + mouthY) * 0.19 + (1 - hopArc * 0.72) * 10;
  if (stubLineEl) stubLineEl.setAttribute('d', `M${tipX.toFixed(1)} ${tipY.toFixed(1)} Q${lineCtrlX.toFixed(1)} ${lineCtrlY.toFixed(1)} ${mouthX.toFixed(1)} ${mouthY.toFixed(1)}`);
  if (stubFloatEl) {
    const fx = 0.1936 * tipX + 0.4928 * lineCtrlX + 0.3136 * mouthX;
    const fy = 0.1936 * tipY + 0.4928 * lineCtrlY + 0.3136 * mouthY;
    stubFloatEl.setAttribute('transform', `translate(${fx.toFixed(1)},${fy.toFixed(1)}) rotate(8)`);
  }
}

if (typeof window !== 'undefined') {
  window.__fidaNotifyBootPhase = (phase) => {
    currentPhase = phase || currentPhase;
    if (stubEl && stubEl.isConnected) stubEl.setAttribute('data-phase', currentPhase);
    const meta = PHASE_META[currentPhase];
    if (meta && meta.floor > shownPct) {
      applyStubVisuals(shownPct, meta, lastRafAt);
    }
  };
}

function tickStubProgress(now) {
  if (typeof window !== 'undefined' && window.__fidaBootPhase === 'boot-done') return;
  if (!stubEl || !stubEl.isConnected) return;
  const ts = typeof now === 'number' ? now : (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const dt = Math.max(0.001, Math.min(0.08, (ts - lastRafAt) / 1000));
  lastRafAt = ts;

  const phase = (typeof window !== 'undefined' && window.__fidaBootPhase) || currentPhase;
  const meta = PHASE_META[phase] || PHASE_META['stub-import-main'];
  if (meta.floor > shownPct) {
    shownPct += (meta.floor - shownPct) * Math.min(1, dt * 9.5);
  }
  const cap = Math.min(88, Math.max(meta.floor + 8, meta.cap));
  if (shownPct < cap) {
    const asym = (cap - shownPct) * Math.min(1, dt * 0.92);
    const minVel = Math.min(cap - shownPct, dt * 2.4);
    shownPct = Math.min(88, shownPct + Math.max(asym, minVel));
  }
  applyStubVisuals(shownPct, meta, ts);
  requestAnimationFrame(tickStubProgress);
}

if (typeof requestAnimationFrame === 'function') {
  requestAnimationFrame(tickStubProgress);
}

function healStaleServiceWorkerOnce() {
  try {
    if (sessionStorage.getItem('fida_sw_healed_v3')) return;
    sessionStorage.setItem('fida_sw_healed_v3', 'healing');
  } catch (_) {
    return;
  }
  const tasks = [];
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && navigator.serviceWorker.getRegistrations) {
    tasks.push(
      navigator.serviceWorker.getRegistrations()
        .then((regs) => Promise.all(regs.map((r) => r.unregister().catch(() => false))))
        .catch(() => null)
    );
  }
  if (typeof caches !== 'undefined' && caches.keys) {
    tasks.push(
      caches.keys()
        .then((keys) => Promise.all(
          keys
            .filter((k) => k.startsWith('fida-slimshi-'))
            .map((k) => caches.delete(k).catch(() => false))
        ))
        .catch(() => null)
    );
  }
  Promise.all(tasks).finally(() => {
    try { sessionStorage.setItem('fida_sw_healed_v3', '1'); } catch (_) {}
  });
}

function forceEnterTitleNow() {
  if (typeof window !== 'undefined') window.__fidaBootPhase = 'boot-done';
  document.querySelectorAll('[data-boot-stub-slimshi]').forEach((el) => el.remove());
  const fida = typeof window !== 'undefined' ? window.__fida : null;
  if (fida && fida.ui) {
    try { if (fida.ui.hideBoot) fida.ui.hideBoot(); } catch (_) {}
    document.querySelectorAll('#boot').forEach((el) => el.remove());
    try { if (fida.ui.title) fida.ui.title(); } catch (_) {}
    return;
  }
  document.querySelectorAll('#boot').forEach((el) => el.remove());
  import('./main_slimshi.js').then(() => {
    const readyFida = typeof window !== 'undefined' ? window.__fida : null;
    document.querySelectorAll('[data-boot-stub-slimshi], #boot').forEach((el) => el.remove());
    if (readyFida && readyFida.ui && readyFida.ui.title) readyFida.ui.title();
  }).catch(() => {
    location.reload();
  });
}

function mountBootFallbackButton() {
  if (typeof document === 'undefined') return;
  if (document.querySelector('[data-boot-skip-slimshi]')) return;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'fida-boot-skip-btn';
  btn.setAttribute('data-boot-skip-slimshi', '');
  btn.textContent = isZh ? '极速直达标题页 ›' : 'Skip to Title ›';
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    forceEnterTitleNow();
  });

  const liveBootIn = document.querySelector('#boot:not(.gone) .in');
  if (liveBootIn) {
    let wrap = liveBootIn.querySelector('.fida-boot-watchdog-actions');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.className = 'fida-boot-watchdog-actions';
      liveBootIn.append(wrap);
    }
    wrap.append(btn);
    return;
  }
  if (stubActionsEl && stubEl && stubEl.isConnected) {
    stubActionsEl.append(btn);
  }
}

setTimeout(() => {
  if (typeof window !== 'undefined' && window.__fidaBootPhase === 'boot-done') return;
  healStaleServiceWorkerOnce();
  mountBootFallbackButton();
}, 4500);

const kick = () => {
  if (typeof window !== 'undefined') {
    window.__fidaBootPhase = 'stub-import-main';
    if (window.__fidaNotifyBootPhase) window.__fidaNotifyBootPhase('stub-import-main');
  }
  import('./main_slimshi.js').catch((err) => {
    console.error(err);
    healStaleServiceWorkerOnce();
    if (stubCopyEl) {
      stubCopyEl.textContent = isZh ? '网络模块响应较慢，可直达或重试' : 'Module load delayed — skip or retry';
    }
    mountBootFallbackButton();
  });
};

setTimeout(kick, 0);
