/* Mobile & Tablet Native-Grade Ergonomic Control Rig, Multi-Touch Gesture Engine,
   iOS WebAudio Zero-Mute Unlocker, Graded Haptics, and Safe-Area / 100dvh Layout Sheet.
   100% dormant & invisible when input.touch === false (zero desktop UI impact). */

import { bus, clamp, damp } from './core_slimshi.js';
import { profile, save, lineFor } from './profile_slimshi.js';
import { initAudio, audioCtx, sfx } from './audio_slimshi.js';
import { depthBoundsForMode, getModeTargetDepth, setModeTargetDepth } from './modes_slimshi.js';

const MOB_STYLE_ID = 'fida-mobile-slimshi-css';

function injectMobileStyles() {
  if (typeof document === 'undefined' || document.getElementById(MOB_STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = MOB_STYLE_ID;
  st.textContent = `
:root {
  --sat: env(safe-area-inset-top, 0px);
  --sab: env(safe-area-inset-bottom, 0px);
  --sal: env(safe-area-inset-left, 0px);
  --sar: env(safe-area-inset-right, 0px);
}

html, body {
  width: 100%;
  height: 100%;
  height: 100dvh;
  overscroll-behavior: none;
  -webkit-text-size-adjust: 100%;
}

#gl {
  touch-action: none !important;
  -webkit-touch-callout: none !important;
  -webkit-user-select: none !important;
  user-select: none !important;
  -webkit-tap-highlight-color: transparent;
}

#ui, #hud {
  height: 100%;
  height: 100dvh;
  -webkit-touch-callout: none;
  -webkit-user-select: none;
  user-select: none;
  -webkit-tap-highlight-color: transparent;
}

/* Eliminate iOS Safari 300ms double-tap zoom delay on all interactive controls */
button,
[role="button"],
.act,
a[href],
label,
summary,
.tpill,
.spot,
.card-btn {
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
}

/* Coarse-pointer WCAG / Apple HIG >= 44px hit targets + invisible hit-slop cushions */
@media (pointer: coarse) {
  #rail .act,
  #metabar .act {
    min-height: 42px;
    min-width: 44px;
  }
  #rail .act::before,
  #metabar .act::before {
    content: '';
    position: absolute;
    inset: -4px;
    border-radius: inherit;
  }
  #ui .modal .x,
  #ui button.x,
  button.x,
  .modal .x,
  .sl-close,
  .izk-tut-close,
  .so-raid-alert-close {
    min-width: 44px !important;
    min-height: 44px !important;
  }
  button.x:not(.modal .x),
  .sl-close {
    position: relative;
  }
  button.x::after,
  .modal .x::after,
  .sl-close::after,
  .izk-tut-close::after,
  .so-raid-alert-close::after {
    content: '';
    position: absolute;
    inset: -6px;
    border-radius: 999px;
  }
}
#hud.coarse #rail .act,
#hud.coarse #metabar .act {
  min-height: 42px;
  min-width: 44px;
}
#hud.coarse #rail .act::before,
#hud.coarse #metabar .act::before {
  content: '';
  position: absolute;
  inset: -4px;
  border-radius: inherit;
}

/* Safe-area & native momentum scrolling inside modals / drawers */
.modal {
  padding: calc(8px + var(--sat)) calc(10px + var(--sar)) calc(8px + var(--sab)) calc(10px + var(--sal));
}
.modal > .paper,
.center > .slip {
  min-height: 0;
  min-width: 0;
  max-height: calc(100dvh - var(--sat) - var(--sab) - 16px);
  -webkit-overflow-scrolling: touch;
  touch-action: pan-y;
  overscroll-behavior: contain;
  padding-bottom: max(16px, var(--sab));
}
#title,
#card,
.so-tankp,
.izk-scroll,
#map .side .scroll,
.aq-panel .aq-list,
.dockmore,
#cookui.pick .cards {
  -webkit-overflow-scrolling: touch;
  touch-action: pan-y;
  overscroll-behavior: contain;
}

/* Prevent iOS Safari forced page zoom on input focus (>= 16px) */
@media (pointer: coarse), (max-width: 680px) {
  input:not([type="range"]):not([type="checkbox"]):not([type="radio"]),
  textarea,
  select {
    font-size: max(16px, 1em) !important;
    -webkit-user-select: text !important;
    user-select: text !important;
    touch-action: manipulation;
  }
}

/* Safe-area offsets on coarse touch HUD */
#hud.coarse #ledger.row {
  top: calc(8px + var(--sat));
  left: calc(10px + var(--sal));
  right: calc(10px + var(--sar));
}
#hud.coarse #ledger:not(.row) {
  top: calc(14px + var(--sat));
  right: calc(16px + var(--sar));
}
#hud.coarse #tl {
  left: calc(12px + var(--sal));
}
#hud.coarse #rail {
  right: calc(10px + var(--sar));
}
#hud.coarse #metabar {
  right: calc(12px + var(--sar));
}

/* Phone-first progressive disclosure: keep the water readable and only unfold detail on demand */
#hud.mobile-compact {
  --mob-top-gap: 10px;
  --mob-side-gap: 10px;
  --mob-disclosure-w: min(84vw, 328px);
}
#hud.mobile-compact #tl {
  top: calc(var(--mob-top-gap) + var(--sat)) !important;
  left: calc(var(--mob-side-gap) + var(--sal)) !important;
  gap: 4px;
  max-width: min(58vw, 252px) !important;
}
#hud.mobile-compact #where .name {
  font-size: clamp(20px, 5.9vw, 24px);
  line-height: 1.02;
}
#hud.mobile-compact #where .chips,
#hud.mobile-compact #chumchip,
#hud.mobile-compact #tourney,
#hud.mobile-compact #so-chip,
#hud.mobile-compact #cond {
  display: none !important;
}
#hud.mobile-compact #tl.mob-open {
  max-width: var(--mob-disclosure-w) !important;
}
#hud.mobile-compact #tl.mob-open #where .chips {
  display: flex !important;
  flex-wrap: wrap;
  gap: 6px;
}
#hud.mobile-compact #tl.mob-open #chumchip {
  display: flex !important;
}
#hud.mobile-compact #tl.mob-open #tourney,
#hud.mobile-compact #tl.mob-open #so-chip {
  display: block !important;
}
#hud.mobile-compact #cond.mob-open {
  display: flex !important;
  width: min(100%, var(--mob-disclosure-w));
  margin-left: 0;
  padding: 10px 12px;
  gap: 6px 10px;
  border-radius: 16px;
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.18), var(--hud-shadow);
  animation: mobDisclosureIn .15s cubic-bezier(.22, 1, .36, 1);
}
#hud.mobile-compact #cond.mob-open .row {
  grid-template-columns: 4.8em 1fr;
  gap: 7px;
}
#hud.mobile-compact #cond.mob-open .more {
  margin-top: 6px;
  padding-top: 7px;
}
#hud.mobile-compact #ledger {
  display: none !important;
}
#hud.mobile-compact #ledger.mob-open {
  position: absolute;
  top: calc(var(--sat) + 52px);
  right: calc(var(--mob-side-gap) + var(--sar));
  left: auto;
  display: flex !important;
  width: min(82vw, 292px);
  max-width: calc(100vw - var(--sal) - var(--sar) - 20px);
  padding: 10px 12px;
  gap: 8px 10px;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: flex-start;
  white-space: normal;
  border-radius: 18px;
  background: rgba(249, 251, 253, 0.92);
  box-shadow: 0 18px 44px rgba(9, 16, 28, 0.22);
  animation: mobDisclosureIn .15s cubic-bezier(.22, 1, .36, 1);
}
#hud.mobile-compact #ledger.mob-open .it {
  min-width: 0;
}
#hud.mobile-compact #ledger.mob-open .coins {
  flex: 1 1 100%;
}
#hud.mobile-compact #ledger.mob-open .heat {
  flex: 1 1 132px;
}
#hud.mobile-compact #ledger.mob-open .heat .hb {
  width: min(100px, 28vw);
}
#hud.mobile-compact #ledger.mob-open .rank {
  margin-left: auto;
}
#mob-cond-toggle,
#mob-ledger-toggle {
  position: absolute;
  display: none;
  align-items: center;
  justify-content: center;
  min-height: 42px;
  min-width: 44px;
  padding: 0 13px;
  border: 0;
  border-radius: 999px;
  background: var(--hud-paper);
  color: var(--ink);
  box-shadow: var(--hud-shadow);
  backdrop-filter: blur(16px) saturate(145%);
  -webkit-backdrop-filter: blur(16px) saturate(145%);
  font-family: var(--serif);
  font-size: 12.5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  line-height: 1;
  white-space: nowrap;
  touch-action: manipulation;
  z-index: 4;
  transition: transform .18s cubic-bezier(.34, 1.56, .64, 1), opacity .18s ease, background .18s ease, box-shadow .18s ease;
}
#mob-cond-toggle::after,
#mob-ledger-toggle::after {
  content: '';
  position: absolute;
  inset: -6px;
  border-radius: 999px;
}
#hud.mobile-compact #mob-cond-toggle,
#hud.mobile-compact #mob-ledger-toggle {
  display: inline-flex;
}
#mob-cond-toggle.hidden,
#mob-ledger-toggle.hidden {
  display: none !important;
}
#mob-cond-toggle:active,
#mob-ledger-toggle:active {
  transform: scale(.96);
}
#hud.mobile-compact #railToggle {
  display: none !important;
}
#hud.mobile-compact #rail {
  right: calc(var(--mob-side-gap) + var(--sar));
  top: auto !important;
  bottom: calc(var(--sab) + 116px);
  z-index: 4;
  transform-origin: right bottom;
  transition: transform .22s cubic-bezier(.22, 1.2, .36, 1), opacity .18s ease, filter .18s ease;
}
#hud.mobile-compact #rail.mob-managed {
  max-height: none !important;
}
#hud.mobile-compact #rail.mob-collapsed {
  display: block !important;
  width: auto;
  min-width: 44px;
  min-height: 42px;
  padding: 0;
  border-radius: 999px;
  overflow: visible;
  background: var(--hud-paper);
  border: 0;
  box-shadow: var(--hud-shadow);
  backdrop-filter: blur(16px) saturate(145%);
  -webkit-backdrop-filter: blur(16px) saturate(145%);
  touch-action: manipulation;
  cursor: pointer;
}
#hud.mobile-compact #rail.mob-collapsed .grp {
  display: none !important;
}
#hud.mobile-compact #rail.mob-collapsed::before {
  content: attr(data-fab-label);
  display: flex;
  align-items: center;
  min-height: 42px;
  padding: 0 15px;
  font-family: var(--serif);
  font-size: 13px;
  font-weight: 700;
  color: var(--ink);
  line-height: 1;
  letter-spacing: .01em;
}
#hud.mobile-compact #rail.mob-collapsed.has-gold::after,
#hud.mobile-compact #rail.mob-collapsed.has-alert::after {
  content: '';
  position: absolute;
  top: 8px;
  right: 10px;
  border-radius: 999px;
  pointer-events: none;
}
#hud.mobile-compact #rail.mob-collapsed.has-gold::after {
  width: 8px;
  height: 8px;
  background: #f5ca64;
  box-shadow: 0 0 0 2px rgba(9, 18, 30, 0.64), 0 0 10px rgba(245, 202, 100, 0.82);
}
#hud.mobile-compact #rail.mob-collapsed.has-alert::after {
  width: 8px;
  height: 8px;
  background: #e0503a;
  box-shadow: 0 0 0 2px rgba(9, 18, 30, 0.64), 0 0 12px rgba(224, 80, 58, 0.92);
}
#hud.mobile-compact #rail.mob-collapsed.has-gold.has-alert::after {
  width: 18px;
  height: 8px;
  background:
    radial-gradient(circle at 3px 4px, #f5ca64 0 3px, transparent 3.2px),
    radial-gradient(circle at 15px 4px, #e0503a 0 3px, transparent 3.2px);
  box-shadow: 0 0 0 2px rgba(9, 18, 30, 0.64);
}
#hud.mobile-compact #rail.mob-drawer-open {
  display: grid !important;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  width: min(272px, calc(100vw - var(--sal) - var(--sar) - 20px));
  padding: 10px;
  border-radius: 20px;
  background: rgba(247, 250, 253, 0.94);
  border: 1px solid rgba(219, 228, 236, 0.84);
  box-shadow: 0 20px 46px rgba(9, 16, 28, 0.22);
  animation: mobDisclosureIn .15s cubic-bezier(.22, 1, .36, 1);
}
#hud.mobile-compact #rail.mob-drawer-open .grp {
  min-width: 0;
  padding: 4px;
  border-radius: 15px;
}
#hud.mobile-compact #rail.mob-drawer-open .act {
  min-height: 44px;
  padding: 6px 8px;
  gap: 7px;
  font-size: 12.5px;
  white-space: normal;
}
#hud.mobile-compact #rail.mob-drawer-open .act .lbl {
  min-width: 0;
  white-space: normal;
}
#hud.mobile-compact #rail.fight-shy {
  opacity: 0;
  transform: translateY(8px) scale(.96);
  pointer-events: none !important;
  filter: saturate(.82);
}
#hud.mobile-compact #metabar {
  display: none !important;
}
#hud.mobile-compact #metabar.mob-rail-panel {
  position: absolute;
  top: auto !important;
  right: calc(var(--mob-side-gap) + var(--sar));
  bottom: calc(var(--sab) + 176px);
  display: none !important;
  max-width: min(272px, calc(100vw - var(--sal) - var(--sar) - 20px));
  justify-content: flex-end;
  gap: 6px;
}
#hud.mobile-compact #metabar.mob-rail-panel.mob-open {
  display: flex !important;
  opacity: 1;
  transform: none;
  pointer-events: auto;
  animation: mobDisclosureIn .15s cubic-bezier(.22, 1, .36, 1);
}
#hud.mobile-compact #metabar.mob-rail-panel .grp {
  padding: 4px;
  border-radius: 15px;
}
#hud.mobile-compact #metabar.mob-rail-panel .act {
  min-width: 56px;
  min-height: 52px;
  padding: 5px 6px;
  font-size: 11px;
}
#hud.mobile-compact #metabar.mob-rail-panel .act .ic {
  width: 24px;
  height: 24px;
}
#hud.mobile-compact #metabar.mob-rail-panel .act .ic svg {
  width: 22px;
  height: 22px;
}
#hud.mobile-compact #mob-left {
  width: clamp(88px, 24vw, 98px);
  height: clamp(88px, 24vw, 98px);
  left: calc(10px + var(--sal));
  bottom: calc(10px + var(--sab));
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.26), inset 0 1px 0 rgba(255, 255, 255, 0.14);
}
#hud.mobile-compact #mob-left.fight-mode {
  width: clamp(92px, 25vw, 102px);
  height: 68px;
}
#hud.mobile-compact #mob-left .ml-cue {
  top: -18px;
  font-size: 10.5px;
  padding: 2px 8px;
}
#hud.mobile-compact #mob-left .ml-arrows {
  padding: 0 9px;
  font-size: 11px;
}
#hud.mobile-compact #mob-left .ml-puck {
  width: 34px;
  height: 34px;
  font-size: 13px;
}
#hud.mobile-compact #mob-right {
  right: calc(10px + var(--sar));
  bottom: calc(10px + var(--sab));
  gap: 7px;
}
#hud.mobile-compact #mob-pills {
  max-width: min(54vw, 224px);
  gap: 6px;
}
#hud.mobile-compact .mpill {
  min-height: 40px;
  min-width: 42px;
  padding: 5px 10px;
  font-size: 11.5px;
}
#hud.mobile-compact .mdrag-btn {
  min-width: 42px;
  min-height: 40px;
}
#hud.mobile-compact .mdrag-val {
  font-size: 10.5px;
}
#hud.mobile-compact #mob-btns {
  gap: 10px;
}
#hud.mobile-compact .mbtn.main {
  width: 62px;
  height: 62px;
}
#hud.mobile-compact .mbtn.sec {
  width: 46px;
  height: 46px;
}
#hud.mobile-compact .mbtn.land-gold {
  width: 64px;
  height: 64px;
}
#hud.mobile-compact .mbtn .mi {
  font-size: 16px;
}
#hud.mobile-compact .mbtn.sec .mi {
  font-size: 13px;
}
#hud.mobile-compact .mbtn .mw {
  font-size: 14px;
}
#hud.mobile-compact .mbtn.sec .mw {
  font-size: 11px;
}
#hud.mobile-compact .mbtn .ms {
  font-size: 8px;
}
#hud.mobile-compact #fight {
  padding: 6px 10px 6px 8px;
  border-radius: 14px;
}
#hud.mobile-compact #fight .dialbox,
#hud.mobile-compact #fight .dial {
  width: 108px;
}
#hud.mobile-compact #fight .dial {
  height: 58px;
}
#hud.mobile-compact #fight .num {
  font-size: 17px;
}
#hud.mobile-compact #fight .cap,
#hud.mobile-compact #fight .row .k,
#hud.mobile-compact #fight .row .drag {
  font-size: 11px;
}
#hud.mobile-compact #fight .rows {
  gap: 4px;
  min-width: 0;
  font-size: 12px;
}
#hud.mobile-compact #fight .row b {
  font-size: 13px;
}
#hud.mobile-compact #fishbar {
  width: min(88vw, 320px);
}
#hud.mobile-compact #fishbar .nm {
  font-size: 17px;
  gap: 8px;
}
#hud.mobile-compact #fishbar .bar {
  height: 8px;
}
#hud.mobile-compact #fishbar .tag {
  margin-top: 5px;
  padding: 4px 10px;
  font-size: 12px;
}
#hud.mobile-compact #bc {
  gap: 6px;
}
#hud.mobile-compact #hint {
  padding: 6px 12px 7px;
  border-radius: 12px;
}
#hud.mobile-compact #hint .steps {
  gap: 5px 10px;
}
#hud.mobile-compact #hint .step {
  font-size: 13px;
}
#hud.mobile-compact #hint .long {
  font-size: 11.5px;
  line-height: 1.45;
}
#hud.mobile-compact #pipLabel {
  font-size: 11px;
  padding: 2px 7px;
}
#hud.mobile-compact #pipLabel b {
  font-size: 15px;
}
#hud.mobile-compact #sonar {
  width: 142px;
  height: 208px;
}
#hud.mobile-compact #flasher {
  width: 124px;
  height: 124px;
}
#hud.mobile-compact.short-landscape #rail {
  bottom: calc(var(--sab) + 100px);
}
#hud.mobile-compact.short-landscape #mob-left {
  width: 84px;
  height: 84px;
}
#hud.mobile-compact.short-landscape #mob-left.fight-mode {
  width: 92px;
  height: 62px;
}
#hud.mobile-compact.short-landscape #mob-left .ml-cue {
  display: none;
}
#hud.mobile-compact.short-landscape #mob-pills {
  max-width: min(58vw, 268px);
  flex-wrap: wrap;
}
#hud.mobile-compact.short-landscape #fight .dialbox,
#hud.mobile-compact.short-landscape #fight .dial {
  width: 94px;
}
#hud.mobile-compact.short-landscape #fight .dial {
  height: 52px;
}
#hud.mobile-compact.short-landscape #fight .rows {
  gap: 3px;
}
#hud.mobile-compact.short-landscape #fishbar {
  width: min(58vw, 250px);
}
#hud.mobile-compact.short-landscape #sonar {
  width: 122px;
  height: 180px;
}
#hud.mobile-compact.short-landscape #flasher {
  width: 112px;
  height: 112px;
}
@keyframes mobDisclosureIn {
  0% { opacity: 0.86; transform: translateY(4px) scale(.98); }
  100% { opacity: 1; transform: none; }
}

/* Responsive single-column drawer & sheet layouts on narrow portrait phones (< 680px) */
@media (max-width: 680px) and (max-aspect-ratio: 1/1) {
  #title {
    height: 100dvh;
    max-height: 100dvh;
    padding: calc(52px + var(--sat)) calc(14px + var(--sar)) max(18px, calc(12px + var(--sab))) calc(14px + var(--sal));
    touch-action: pan-y;
    -webkit-overflow-scrolling: touch;
    pointer-events: auto;
  }
  #title .title-topbar {
    top: calc(10px + var(--sat));
    right: calc(12px + var(--sar));
  }
  #title .title-stage {
    grid-template-columns: minmax(0, 1fr) !important;
    gap: 12px;
    max-width: 480px;
  }
  #map {
    height: 100dvh;
    max-height: 100dvh;
    overflow: hidden;
    grid-template-columns: minmax(0, 1fr) !important;
    grid-template-rows: minmax(0, 48dvh) minmax(0, 52dvh) !important;
  }
  #map .map-side {
    min-height: 0;
    padding-bottom: max(12px, var(--sab));
    max-height: none;
    overflow: hidden;
  }
  #map .map-side .scroll {
    touch-action: pan-y;
    -webkit-overflow-scrolling: touch;
  }
  .aq-panel {
    left: calc(8px + var(--sal));
    right: calc(8px + var(--sar));
    bottom: calc(8px + var(--sab));
    max-height: min(56dvh, calc(100dvh - var(--sat) - var(--sab) - 16px));
  }
  #hud.revealing #card {
    max-height: min(56dvh, calc(100dvh - var(--sat) - var(--sab) - 88px));
    overflow-y: auto;
    touch-action: pan-y;
    -webkit-overflow-scrolling: touch;
  }
}

@media (max-width: 680px) {
  .tune-body,
  .so-login,
  [class*="dex-split"],
  [class*="dex-dual"],
  [class*="dex-layout"],
  [class*="dex-cols"],
  [class*="armory-split"],
  [class*="armory-layout"],
  [class*="armory-cols"],
  [class*="armory-body"] {
    grid-template-columns: minmax(0, 1fr) !important;
    gap: 14px !important;
  }
  .dex .grid,
  .modal .grid {
    grid-template-columns: repeat(auto-fill, minmax(148px, 1fr));
    gap: 8px;
  }
  .ids {
    grid-template-columns: minmax(0, 1fr) !important;
    gap: 10px;
  }
  .tk .tkseg {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 6px;
  }
  .tk .tkseg button {
    width: 100%;
    min-height: 42px;
  }
  .tune-step {
    grid-template-columns: minmax(76px, 1fr) 38px 42px 38px;
    gap: 4px;
  }
  #cookui {
    padding: 0 calc(12px + var(--sar)) calc(18px + var(--sab)) calc(12px + var(--sal));
  }
}

/* ---------- Strictly hidden on desktop mouse mode ---------- */
#mob-probe {
  position: fixed;
  top: var(--sat);
  right: var(--sar);
  bottom: var(--sab);
  left: var(--sal);
  pointer-events: none;
  visibility: hidden;
  z-index: -1;
}

#mob-left,
#mob-right,
#mob-reticle {
  display: none;
}

#hud:not(.coarse) #mob-left,
#hud:not(.coarse) #mob-right,
#hud:not(.coarse) #mob-reticle,
#hud.revealing #mob-left,
#hud.revealing #mob-right,
#hud.revealing #mob-reticle,
#hud.modal-open #mob-left,
#hud.modal-open #mob-right,
#hud.modal-open #mob-reticle,
#hud.cooking #mob-left,
#hud.cooking #mob-right,
#hud.cooking #mob-reticle {
  display: none !important;
  pointer-events: none !important;
}

#hud.coarse #mob-left.on {
  display: flex;
}
#hud.coarse #mob-right.on {
  display: flex;
}
#hud.coarse #mob-reticle.on {
  display: block;
}

.hud-drag-target {
  position: absolute;
}
.hud-drag-target.dragging {
  z-index: 8 !important;
}
.hud-drag-target.dragging::after {
  content: '';
  position: absolute;
  inset: -4px;
  border-radius: inherit;
  box-shadow: 0 0 0 1px rgba(134, 212, 255, 0.58), 0 0 22px rgba(98, 182, 255, 0.28);
  pointer-events: none;
}
.hud-drag-handle {
  position: absolute;
  top: 6px;
  right: 6px;
  min-width: 40px;
  height: 40px;
  padding: 0 10px;
  border: 0;
  border-radius: 999px;
  background: rgba(14, 28, 38, 0.72);
  color: rgba(248, 250, 252, 0.96);
  font-family: var(--serif);
  font-size: 12.5px;
  font-weight: 700;
  line-height: 1;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.24);
  backdrop-filter: blur(7px);
  -webkit-backdrop-filter: blur(7px);
  opacity: 0.78;
  cursor: grab;
  touch-action: none;
  z-index: 2;
}
.hud-drag-target:hover .hud-drag-handle,
.hud-drag-target.dragging .hud-drag-handle,
#hud.coarse .hud-drag-handle {
  opacity: 1;
}
.hud-drag-handle:active {
  cursor: grabbing;
  transform: scale(0.94);
}
#fight.hud-drag-target,
#sonar.hud-drag-target,
#flasher.hud-drag-target {
  pointer-events: auto;
}
#fight.hud-drag-target .hud-drag-handle {
  top: 6px;
  right: 8px;
}
#flasher.hud-drag-target .hud-drag-handle {
  top: 6px;
  right: 50%;
  transform: translateX(50%);
}
#mob-left .hud-drag-handle {
  top: -44px;
  bottom: auto;
  right: 50%;
  transform: translateX(50%);
  min-width: 40px;
  height: 40px;
  padding: 0 8px;
  font-size: 12px;
}
.hud-drag-handle::after {
  content: '';
  position: absolute;
  inset: -5px;
  border-radius: 999px;
}
#mob-right .hud-drag-handle {
  position: relative;
  top: auto;
  right: auto;
  transform: none;
  min-width: 40px;
  height: 40px;
  padding: 0 10px;
}
#mob-left.dragging,
#mob-right.dragging {
  filter: drop-shadow(0 0 14px rgba(92, 182, 255, 0.42));
}

/* Subtle gaze water-aim reticle when aiming via virtual thumbpad */
#mob-reticle {
  position: absolute;
  left: 50%;
  top: 52%;
  width: 28px;
  height: 28px;
  transform: translate(-50%, -50%);
  border-radius: 50%;
  border: 1.5px solid rgba(232, 246, 238, 0.55);
  box-shadow: 0 0 12px rgba(94, 224, 178, 0.25), inset 0 0 6px rgba(255, 255, 255, 0.2);
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.25s ease, transform 0.2s ease;
  z-index: 1;
}
#mob-reticle::after {
  content: '';
  position: absolute;
  left: 50%;
  top: 50%;
  width: 4px;
  height: 4px;
  transform: translate(-50%, -50%);
  border-radius: 50%;
  background: rgba(245, 240, 218, 0.9);
}
#mob-reticle.vis {
  opacity: 0.78;
}
#mob-reticle.charging {
  opacity: 0.95;
  border-color: #f4d38a;
  transform: translate(-50%, -50%) scale(1.16);
}

/* ---------- Left Thumbpad: Virtual Look & Fight Counter-Pull ---------- */
#mob-left {
  position: absolute;
  left: calc(12px + var(--sal));
  bottom: calc(14px + var(--sab));
  width: 106px;
  height: 106px;
  border-radius: 50%;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  background: radial-gradient(circle at 50% 45%, rgba(22, 40, 42, 0.34), rgba(8, 16, 18, 0.52));
  border: 1.5px solid rgba(232, 242, 236, 0.24);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.14);
  backdrop-filter: blur(7px);
  -webkit-backdrop-filter: blur(7px);
  pointer-events: auto;
  touch-action: none;
  z-index: 3;
  transition: border-color 0.2s ease, background 0.2s ease, transform 0.18s ease, height 0.2s ease, border-radius 0.2s ease;
}
#mob-left.active {
  border-color: rgba(143, 218, 192, 0.68);
  background: radial-gradient(circle at 50% 45%, rgba(30, 58, 56, 0.48), rgba(10, 20, 22, 0.64));
}
#mob-left.fight-mode {
  width: 112px;
  height: 78px;
  border-radius: 39px;
  border-color: rgba(240, 206, 132, 0.45);
  background: linear-gradient(180deg, rgba(16, 30, 32, 0.56), rgba(8, 16, 18, 0.72));
}
#mob-left.fight-mode.active {
  border-color: rgba(248, 214, 136, 0.85);
}

#mob-left .ml-ring {
  position: absolute;
  inset: 7px;
  border-radius: inherit;
  border: 1px dashed rgba(245, 242, 234, 0.15);
  pointer-events: none;
}
#mob-left .ml-cue {
  position: absolute;
  top: -22px;
  left: 50%;
  transform: translateX(-50%);
  white-space: nowrap;
  font-family: var(--serif);
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.03em;
  color: rgba(245, 242, 234, 0.86);
  background: rgba(10, 20, 22, 0.66);
  border: 1px solid rgba(245, 242, 234, 0.18);
  padding: 2px 9px;
  border-radius: 999px;
  pointer-events: none;
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.65);
}
#mob-left .ml-cue.urgent {
  color: #ffe6a6;
  background: rgba(142, 48, 34, 0.82);
  border-color: rgba(255, 214, 128, 0.72);
  animation: mobCuePulse 0.65s ease-in-out infinite alternate;
}
#mob-left .ml-arrows {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 10px;
  font-size: 12px;
  color: rgba(245, 242, 234, 0.34);
  pointer-events: none;
}
#mob-left.fight-mode .ml-arrows {
  color: rgba(244, 212, 146, 0.62);
  font-size: 13px;
}
#mob-left .ml-arrows i {
  font-style: normal;
  transition: color 0.15s ease, transform 0.15s ease;
}
#mob-left .ml-arrows i.hot {
  color: #ffe08c;
  transform: scale(1.32);
  text-shadow: 0 0 8px rgba(255, 212, 110, 0.8);
}

#mob-left .ml-puck {
  width: 42px;
  height: 42px;
  border-radius: 50%;
  background: radial-gradient(circle at 38% 34%, rgba(248, 246, 238, 0.92), rgba(196, 216, 208, 0.72));
  border: 1.5px solid rgba(255, 255, 255, 0.85);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.36);
  display: grid;
  place-items: center;
  color: #132626;
  font-size: 15px;
  font-weight: 700;
  pointer-events: none;
  will-change: transform;
}
#mob-left.fight-mode .ml-puck {
  background: radial-gradient(circle at 38% 34%, #fff6df, #e2be78);
  color: #2a1c08;
}

/* ---------- Right Thumb Zone: Context-Adaptive Q-Bounce Control Cluster ---------- */
#mob-right {
  position: absolute;
  right: calc(12px + var(--sar));
  bottom: calc(14px + var(--sab));
  flex-direction: column;
  align-items: flex-end;
  gap: 9px;
  pointer-events: none;
  z-index: 3;
}

#mob-pills {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  align-items: center;
  gap: 7px;
  pointer-events: auto;
}
#mob-pills.hidden {
  display: none;
}

.mpill {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-height: 42px;
  min-width: 44px;
  padding: 5px 11px;
  border-radius: 999px;
  border: 1px solid rgba(245, 242, 234, 0.26);
  background: rgba(12, 24, 26, 0.64);
  color: #f4f1e8;
  font-family: var(--serif);
  font-size: 12.5px;
  line-height: 1;
  white-space: nowrap;
  backdrop-filter: blur(7px);
  -webkit-backdrop-filter: blur(7px);
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.26);
  touch-action: none;
  cursor: pointer;
  transition: transform 0.14s cubic-bezier(0.22, 1.4, 0.36, 1), background 0.16s ease, border-color 0.16s ease;
}
.mpill::after {
  content: '';
  position: absolute;
  inset: -6px -3px;
  border-radius: 999px;
}
.mpill:active, .mpill.held {
  transform: scale(0.92);
}
.mpill.on {
  background: linear-gradient(135deg, rgba(38, 108, 90, 0.88), rgba(24, 76, 66, 0.92));
  border-color: rgba(146, 236, 200, 0.82);
  color: #ecfff7;
  box-shadow: 0 0 14px rgba(92, 218, 174, 0.32), 0 4px 12px rgba(0, 0, 0, 0.28);
}
.mpill.auto-on {
  background: linear-gradient(135deg, rgba(188, 128, 38, 0.92), rgba(142, 82, 22, 0.94));
  border-color: #ffe39a;
  color: #fff9ea;
  box-shadow: 0 0 16px rgba(244, 192, 88, 0.45), 0 4px 12px rgba(0, 0, 0, 0.3);
}
.mpill.muted {
  opacity: 0.46;
}
.mpill.reset-ui {
  background: rgba(26, 54, 72, 0.68);
  border-color: rgba(136, 204, 244, 0.34);
}
.mpill.reset-ui:active,
.mpill.reset-ui.held {
  transform: scale(0.92);
}

.mdrag-grp {
  display: inline-flex;
  align-items: center;
  border-radius: 999px;
  background: rgba(12, 24, 26, 0.68);
  border: 1px solid rgba(245, 242, 234, 0.26);
  backdrop-filter: blur(7px);
  -webkit-backdrop-filter: blur(7px);
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.26);
  overflow: visible;
  touch-action: none;
}
.mdrag-grp.hidden {
  display: none;
}
.mdrag-btn {
  position: relative;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: #f5f2ea;
  font-family: var(--sans);
  font-size: 15px;
  font-weight: 700;
  min-width: 42px;
  min-height: 40px;
  padding: 0 9px;
  cursor: pointer;
  touch-action: none;
  transition: background 0.12s ease, transform 0.1s ease;
}
.mdrag-btn::after {
  content: '';
  position: absolute;
  inset: -6px;
  border-radius: 999px;
}
.mdrag-btn:active {
  background: rgba(245, 242, 234, 0.2);
  transform: scale(0.9);
}
.mdrag-val {
  font-family: var(--serif);
  font-size: 11.5px;
  color: #f2d594;
  padding: 0 4px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  pointer-events: none;
}
.mdrag-slider {
  -webkit-appearance: none;
  appearance: none;
  width: 44px;
  min-width: 42px;
  min-height: 40px;
  height: 40px;
  margin: 0 1px;
  background: transparent;
  cursor: pointer;
  touch-action: none;
}
.mdrag-slider::-webkit-slider-runnable-track {
  height: 5px;
  border-radius: 999px;
  background: rgba(245, 242, 234, 0.24);
}
.mdrag-slider::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 15px;
  height: 15px;
  margin-top: -5px;
  border-radius: 50%;
  background: #f2d594;
  border: 1.5px solid #162628;
  box-shadow: 0 1px 5px rgba(0, 0, 0, 0.45);
}
.mdrag-slider::-moz-range-track {
  height: 5px;
  border-radius: 999px;
  background: rgba(245, 242, 234, 0.24);
}
.mdrag-slider::-moz-range-thumb {
  width: 15px;
  height: 15px;
  border-radius: 50%;
  background: #f2d594;
  border: 1.5px solid #162628;
  box-shadow: 0 1px 5px rgba(0, 0, 0, 0.45);
}

#mob-btns {
  display: flex;
  align-items: flex-end;
  gap: 10px;
  pointer-events: auto;
}

.mbtn {
  position: relative;
  border-radius: 50%;
  border: 2px solid rgba(245, 242, 234, 0.38);
  background: radial-gradient(circle at 36% 30%, rgba(28, 52, 52, 0.84), rgba(11, 22, 24, 0.9));
  color: #f7f4ec;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  padding: 4px;
  box-shadow: 0 10px 26px rgba(0, 0, 0, 0.38), inset 0 1px 0 rgba(255, 255, 255, 0.22);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  touch-action: none;
  cursor: pointer;
  transition: transform 0.16s cubic-bezier(0.22, 1.45, 0.36, 1), border-color 0.18s ease, background 0.18s ease, box-shadow 0.18s ease;
}
.mbtn::after {
  content: '';
  position: absolute;
  inset: -6px;
  border-radius: 50%;
}
.mbtn.hidden {
  display: none;
}
.mbtn:active,
.mbtn.held {
  transform: scale(0.91);
}

.mbtn.sec {
  width: 70px;
  height: 70px;
}
.mbtn.main {
  width: 88px;
  height: 88px;
}

.mbtn .mi {
  font-size: 20px;
  line-height: 1;
  pointer-events: none;
}
.mbtn.sec .mi {
  font-size: 17px;
}
.mbtn .mw {
  font-family: var(--brush);
  font-size: 20px;
  line-height: 1.05;
  letter-spacing: 0.03em;
  text-align: center;
  pointer-events: none;
}
.mbtn.sec .mw {
  font-size: 16.5px;
}
.mbtn .ms {
  font-family: var(--serif);
  font-size: 10.5px;
  line-height: 1;
  color: rgba(245, 242, 234, 0.76);
  white-space: nowrap;
  pointer-events: none;
}

/* Active hold / pump / strike / golden landing states */
.mbtn.reel-on {
  border-color: #8ee6c0;
  background: radial-gradient(circle at 36% 30%, rgba(36, 96, 82, 0.92), rgba(14, 42, 38, 0.95));
  box-shadow: 0 0 20px rgba(108, 226, 180, 0.36), 0 8px 22px rgba(0, 0, 0, 0.38);
}
.mbtn.pump-btn {
  border-color: rgba(242, 206, 136, 0.52);
  background: radial-gradient(circle at 36% 30%, rgba(56, 48, 30, 0.86), rgba(22, 18, 12, 0.92));
}
.mbtn.pump-btn.held {
  border-color: #ffe298;
  background: radial-gradient(circle at 36% 30%, rgba(164, 108, 32, 0.92), rgba(88, 52, 14, 0.95));
  box-shadow: 0 0 20px rgba(248, 198, 90, 0.44), 0 8px 22px rgba(0, 0, 0, 0.38);
}
.mbtn.strike-hot {
  border-color: #ffdca0;
  background: radial-gradient(circle at 36% 30%, rgba(196, 62, 46, 0.94), rgba(122, 28, 20, 0.96));
  animation: mobStrikePulse 0.48s ease-in-out infinite alternate;
}
.mbtn.nibble-warn {
  border-color: rgba(244, 198, 104, 0.82);
  box-shadow: 0 0 0 5px rgba(244, 198, 104, 0.15), 0 10px 24px rgba(0, 0, 0, 0.38);
}
.mbtn.land-gold {
  width: 92px;
  height: 92px;
  border-color: #fff0b8;
  color: #241604;
  background: radial-gradient(circle at 35% 28%, #fff3c4 0%, #f0c258 58%, #c98c24 100%);
  box-shadow: 0 0 0 6px rgba(248, 204, 92, 0.24), 0 0 28px rgba(248, 200, 84, 0.65), 0 10px 26px rgba(0, 0, 0, 0.42);
  animation: mobGoldBreath 0.95s ease-in-out infinite alternate;
}
.mbtn.land-gold .ms {
  color: rgba(42, 26, 4, 0.82);
  font-weight: 600;
}

/* SVG radial charge arc around main cast button */
.mbtn .mring {
  position: absolute;
  inset: -4px;
  width: calc(100% + 8px);
  height: calc(100% + 8px);
  pointer-events: none;
  transform: rotate(-90deg);
}
.mbtn .mring circle {
  fill: none;
  stroke: #f6d588;
  stroke-width: 3.2;
  stroke-linecap: round;
  stroke-dasharray: 0 999;
  filter: drop-shadow(0 0 5px rgba(246, 213, 136, 0.7));
}

@keyframes mobGoldBreath {
  0% { transform: scale(0.98); box-shadow: 0 0 0 4px rgba(248, 204, 92, 0.2), 0 0 20px rgba(248, 200, 84, 0.52), 0 10px 24px rgba(0, 0, 0, 0.4); }
  100% { transform: scale(1.05); box-shadow: 0 0 0 9px rgba(248, 204, 92, 0.34), 0 0 34px rgba(255, 214, 102, 0.85), 0 12px 28px rgba(0, 0, 0, 0.45); }
}
@keyframes mobStrikePulse {
  0% { transform: scale(0.97); box-shadow: 0 0 0 3px rgba(255, 196, 118, 0.2), 0 8px 22px rgba(0, 0, 0, 0.4); }
  100% { transform: scale(1.04); box-shadow: 0 0 0 8px rgba(255, 196, 118, 0.32), 0 0 26px rgba(228, 76, 56, 0.72); }
}
@keyframes mobCuePulse {
  0% { transform: translateX(-50%) scale(0.97); }
  100% { transform: translateX(-50%) scale(1.04); }
}

/* Compact phone tweaks for very narrow viewports (< 390px) or short landscape (< 430px) */
@media (max-width: 385px), (max-height: 430px) {
  #mob-left { width: 94px; height: 94px; left: calc(8px + var(--sal)); bottom: calc(10px + var(--sab)); }
  #mob-left.fight-mode { width: 100px; height: 70px; }
  #mob-left .ml-puck { width: 38px; height: 38px; }
  #mob-right { right: calc(8px + var(--sar)); bottom: calc(10px + var(--sab)); gap: 7px; }
  .mbtn.main { width: 80px; height: 80px; }
  .mbtn.land-gold { width: 84px; height: 84px; }
  .mbtn.sec { width: 64px; height: 64px; }
  .mbtn .mw { font-size: 18px; }
  .mbtn.sec .mw { font-size: 15px; }
  .mpill { min-height: 40px; min-width: 40px; padding: 5px 9px; font-size: 12px; }
  .mdrag-btn { min-width: 40px; min-height: 40px; }
}
`;
  document.head.appendChild(st);
}

function el(tag, cls = '', html = '') {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (html) n.innerHTML = html;
  return n;
}

export function createMobileRig(game, ui, engine) {
  injectMobileStyles();

  const zhNow = () => profile.settings.lang !== 'en';

  /* ---------- 1. Graded Tactile Haptic Engine ---------- */
  let lastVibAt = 0;
  function vibrate(pattern, minGapMs = 45) {
    if (!game.input || !game.input.touch) return;
    if (profile.settings && profile.settings.haptics === false) return;
    const now = performance.now();
    if (now - lastVibAt < minGapMs) return;
    lastVibAt = now;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(pattern);
      }
    } catch (_) { /* iOS / restricted webviews silently ignore */ }
  }

  bus.on('signal', (type) => {
    if (!type || type === 'none') return;
    if (type === 'dian') vibrate(8, 90);
    else vibrate([18, 26, 28], 120);
  });
  bus.on('hooked', (payload) => {
    const kg = payload && payload.c && payload.c.weightKg ? payload.c.weightKg : 1;
    if (kg >= 8) vibrate([46, 26, 62, 28, 42], 80);
    else if (kg >= 1.8) vibrate([30, 22, 38], 80);
    else vibrate([20, 18, 16], 80);
  });
  bus.on('fish-jump', () => vibrate([20, 28, 20], 140));
  bus.on('fish-run', () => vibrate([16, 24, 24], 180));
  bus.on('result', (key) => {
    if (['snap', 'spooled', 'unhook', 'lurker'].includes(key)) vibrate([45, 35, 30], 120);
  });

  /* ---------- 2. iOS Safari / WeChat WebAudio Zero-Mute Unlocker ---------- */
  let audioUnlocked = false;
  function unlockMobileAudio() {
    if (profile.settings && profile.settings.sound === false) return;
    try {
      initAudio();
      const a = audioCtx();
      if (a && a.ctx) {
        if (a.ctx.state === 'suspended' || a.ctx.state === 'interrupted') {
          const p = a.ctx.resume();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        }
        if (!audioUnlocked) {
          // 1-sample silent buffer pulse unlocks hardware output on strict iOS WKWebView / WeChat
          const buf = a.ctx.createBuffer(1, 1, 22050);
          const src = a.ctx.createBufferSource();
          src.buffer = buf;
          src.connect(a.ctx.destination);
          src.start(0);
          if (a.ctx.state === 'running') audioUnlocked = true;
        }
      }
    } catch (_) { /* ignore */ }
  }
  window.addEventListener('touchstart', unlockMobileAudio, { capture: true, passive: true });
  window.addEventListener('touchend', unlockMobileAudio, { capture: true, passive: true });
  window.addEventListener('pointerdown', unlockMobileAudio, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      const a = audioCtx();
      if (a && a.ctx && a.ctx.state !== 'running') audioUnlocked = false;
    }
  });

  /* ---------- 3. Multi-Touch Pinch-to-Zoom, Two-Finger Pan & Fast-Tap Rescue ---------- */
  let gesture = null;
  let gestureReleaseTimer = null;

  function isCanvasTarget(t) {
    return !!(t && t.id === 'gl');
  }

  function getCanvasTouches(touchList) {
    const out = [];
    if (!touchList) return out;
    for (let i = 0; i < touchList.length; i++) {
      const t = touchList[i];
      if (t && isCanvasTarget(t.target)) out.push(t);
    }
    return out;
  }

  function onTouchStart(e) {
    if (!e.touches) return;
    const canvasTouches = getCanvasTouches(e.touches);
    if (canvasTouches.length < 2) return;
    if (ui.screen && ui.screen !== 'aquarium') return;
    if (document.querySelector('.modal')) return;
    if (e.cancelable && isCanvasTarget(e.target)) e.preventDefault();

    clearTimeout(gestureReleaseTimer);
    game.input.gestureLock = true;
    game.input.down = false;
    game.input.pressed = false;
    game.input.released = false;

    const t0 = canvasTouches[0], t1 = canvasTouches[1];
    gesture = {
      cx: (t0.clientX + t1.clientX) * 0.5,
      cy: (t0.clientY + t1.clientY) * 0.5,
      dist: Math.max(8, Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY))
    };
  }

  function onTouchMove(e) {
    if (!e.touches) return;
    const canvasTouches = getCanvasTouches(e.touches);
    if (canvasTouches.length < 2) {
      // ONLY prevent rubber-banding when dragging directly on the 3D WebGL canvas (#gl),
      // NEVER when touching any UI button, HUD pill, rail dock, or modal!
      if (canvasTouches.length === 1 && isCanvasTarget(e.target) && !ui.screen && !document.querySelector('.modal')) {
        if (e.cancelable) e.preventDefault();
      }
      gesture = null;
      return;
    }
    if ((ui.screen && ui.screen !== 'aquarium') || document.querySelector('.modal')) return;
    if (e.cancelable && isCanvasTarget(e.target)) e.preventDefault();

    const t0 = canvasTouches[0], t1 = canvasTouches[1];
    const cx = (t0.clientX + t1.clientX) * 0.5;
    const cy = (t0.clientY + t1.clientY) * 0.5;
    const dist = Math.max(8, Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY));

    if (!gesture) {
      gesture = { cx, cy, dist };
      return;
    }

    const dDist = dist - gesture.dist;
    const dCx = cx - gesture.cx;
    const dCy = cy - gesture.cy;
    gesture.cx = cx;
    gesture.cy = cy;
    gesture.dist = dist;

    // Pinch-to-Zoom -> smooth fractional input.wheel
    // Spread fingers (dDist > 0) -> negative wheel (zooms IN on 360° Catch Reveal, Photo Mode, Aquarium; tightens drag in Fight!)
    if (Math.abs(dDist) > 0.45) {
      game.input.wheel += -dDist / 42;
    }

    // Two-Finger Parallel Drag -> 3D panoramic look without casting or pumping
    if (Math.hypot(dCx, dCy) > 0.35) {
      if (game.photo) {
        game.input.dx += dCx;
        game.input.dy += dCy;
      } else if (game.state === 'play' && !game.uiBlock) {
        game.touchThumbLook = false;
        game.touchPanDx = (game.touchPanDx || 0) + dCx * 1.15;
        game.touchPanDy = (game.touchPanDy || 0) + dCy * 1.15;
      }
    }
  }

  function onTouchEnd(e) {
    const canvasTouches = getCanvasTouches(e && e.touches);
    if (canvasTouches.length < 2) {
      gesture = null;
      if (canvasTouches.length === 0 && game.input.gestureLock) {
        clearTimeout(gestureReleaseTimer);
        gestureReleaseTimer = setTimeout(() => {
          game.input.gestureLock = false;
        }, 120);
      }
    }
  }

  window.addEventListener('touchstart', onTouchStart, { passive: false });
  window.addEventListener('touchmove', onTouchMove, { passive: false });
  window.addEventListener('touchend', onTouchEnd, { passive: true });
  window.addEventListener('touchcancel', onTouchEnd, { passive: true });

  /* ---------- 3b. Drift-Tolerant & Re-Render-Proof Mobile Fast-Tap Synthesizer ---------- */
  const FAST_TAP_DIRECT_SEL = '[data-mob-direct="1"], [data-hud-slider="1"], #mob-left, .hud-drag-handle, #strike, #touchbar .tbtn, [data-cook-action="stage-press"]';
  const FAST_TAP_SKIP_INPUT_SEL = 'input:not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="checkbox"]):not([type="radio"]), textarea, select, [contenteditable="true"]';
  const FAST_TAP_TARGET_SEL = 'button, [role="button"], a[href], label, summary, .act, .tpill, .spot, .card-btn, .aq-row';
  const fastTapMap = new Map();
  let dispatchingSyntheticTap = false;
  let rescuedClickGuard = null;

  function isBtnDisabled(btn) {
    if (!btn) return true;
    if (btn.disabled) return true;
    if (btn.getAttribute && btn.getAttribute('aria-disabled') === 'true') return true;
    return false;
  }

  function buttonIdentity(btn) {
    if (!btn || !(btn instanceof Element)) return '';
    if (btn.id) return `#${btn.id}`;
    const d = btn.dataset || {};
    const key = d.act || d.id || d.tab || d.cat || d.mode || d.spot || d.acc || d.cookAction || btn.getAttribute('aria-label') || '';
    const txt = (btn.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 28);
    return `${btn.tagName}|${key}|${txt}`;
  }

  function resolveFastTapTarget(rawTarget) {
    const elem = rawTarget instanceof Element ? rawTarget : (rawTarget && rawTarget.parentElement ? rawTarget.parentElement : null);
    if (!elem || isCanvasTarget(elem)) return null;
    if (elem.closest(FAST_TAP_DIRECT_SEL)) return null;
    if (elem.closest(FAST_TAP_SKIP_INPUT_SEL)) return null;
    const btn = elem.closest(FAST_TAP_TARGET_SEL);
    if (!btn || btn.closest(FAST_TAP_DIRECT_SEL)) return null;
    return btn;
  }

  function withinExpandedRect(btn, x, y, halo = 14) {
    if (!btn || typeof btn.getBoundingClientRect !== 'function') return false;
    const r = btn.getBoundingClientRect();
    if (r.width <= 0 && r.height <= 0) return false;
    return x >= r.left - halo && x <= r.right + halo && y >= r.top - halo && y <= r.bottom + halo;
  }

  function resolveLiveTapBtn(rec, upX, upY) {
    if (rec.btn && rec.btn.isConnected) return rec.btn;
    // Live HUD / modal innerHTML refresh detached rec.btn mid-tap: recover equivalent live button under finger!
    if (typeof document.elementFromPoint !== 'function') return null;
    const hit = document.elementFromPoint(upX, upY);
    const live = resolveFastTapTarget(hit);
    if (live && live.isConnected && buttonIdentity(live) === rec.sig) return live;
    return null;
  }

  function dispatchFastTapClick(btn, x, y) {
    dispatchingSyntheticTap = true;
    try {
      if (typeof btn.click === 'function') {
        btn.click();
      } else {
        btn.dispatchEvent(new MouseEvent('click', {
          bubbles: true,
          cancelable: true,
          composed: true,
          view: window,
          clientX: x,
          clientY: y
        }));
      }
    } finally {
      dispatchingSyntheticTap = false;
    }
  }

  function runFastTapRescue(rec) {
    fastTapMap.delete(rec.pointerId);
    if (rec.nativeClicked || (game.input && game.input.gestureLock)) return;
    const targetBtn = resolveLiveTapBtn(rec, rec.upX, rec.upY);
    if (!targetBtn || isBtnDisabled(targetBtn)) return;
    const cs = getComputedStyle(targetBtn);
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.pointerEvents === 'none') return;
    const modals = document.querySelectorAll('#ui .modal');
    const topModal = modals.length ? modals[modals.length - 1] : null;
    if (topModal && !topModal.contains(targetBtn) && !targetBtn.closest('#photo, #cookui')) return;
    if (!withinExpandedRect(targetBtn, rec.upX, rec.upY, 14)) return;

    rescuedClickGuard = { at: performance.now(), x: rec.upX, y: rec.upY, btn: targetBtn };
    dispatchFastTapClick(targetBtn, rec.upX, rec.upY);
  }

  if (!window._fidaFastTapBound) {
    window._fidaFastTapBound = true;
    window.addEventListener('pointerdown', (e) => {
      rescuedClickGuard = null;
      if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
      if (game.input && game.input.gestureLock) return;
      const btn = resolveFastTapTarget(e.target);
      if (!btn || isBtnDisabled(btn)) return;
      const prev = fastTapMap.get(e.pointerId);
      if (prev && prev.timer) clearTimeout(prev.timer);
      fastTapMap.set(e.pointerId, {
        btn,
        sig: buttonIdentity(btn),
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        maxDist: 0,
        downAt: performance.now(),
        nativeClicked: false,
        lifted: false,
        upX: e.clientX,
        upY: e.clientY,
        timer: null
      });
    }, { capture: true, passive: true });

    window.addEventListener('pointermove', (e) => {
      const rec = fastTapMap.get(e.pointerId);
      if (!rec || rec.lifted) return;
      rec.lastX = e.clientX;
      rec.lastY = e.clientY;
      const d = Math.hypot(e.clientX - rec.startX, e.clientY - rec.startY);
      if (d > rec.maxDist) rec.maxDist = d;
    }, { capture: true, passive: true });

    window.addEventListener('pointerup', (e) => {
      const rec = fastTapMap.get(e.pointerId);
      if (!rec) return;
      const finalDist = Math.max(rec.maxDist, Math.hypot(e.clientX - rec.startX, e.clientY - rec.startY));
      const dt = performance.now() - rec.downAt;
      if (rec.nativeClicked || dt >= 550 || finalDist > 22 || (game.input && game.input.gestureLock)) {
        if (rec.timer) clearTimeout(rec.timer);
        fastTapMap.delete(e.pointerId);
        return;
      }
      rec.lifted = true;
      rec.maxDist = finalDist;
      rec.upX = e.clientX;
      rec.upY = e.clientY;
      if (rec.timer) clearTimeout(rec.timer);
      rec.timer = setTimeout(() => {
        queueMicrotask(() => runFastTapRescue(rec));
      }, 0);
    }, { capture: true, passive: true });

    window.addEventListener('touchend', () => {
      // Defer any just-lifted pointer rescue past touchend so native browser click always gets first chance
      for (const rec of fastTapMap.values()) {
        if (rec.lifted && !rec.nativeClicked) {
          if (rec.timer) clearTimeout(rec.timer);
          rec.timer = setTimeout(() => {
            queueMicrotask(() => runFastTapRescue(rec));
          }, 0);
        }
      }
    }, { capture: true, passive: true });

    const cancelFastTap = (e) => {
      const rec = fastTapMap.get(e.pointerId);
      if (rec) {
        if (rec.timer) clearTimeout(rec.timer);
        fastTapMap.delete(e.pointerId);
      }
    };
    window.addEventListener('pointercancel', cancelFastTap, { capture: true, passive: true });

    window.addEventListener('click', (e) => {
      if (dispatchingSyntheticTap) return;
      if (e.isTrusted && rescuedClickGuard) {
        const age = performance.now() - rescuedClickGuard.at;
        const gBtn = rescuedClickGuard.btn;
        const hitsGuardedBtn = !gBtn || gBtn === e.target || (gBtn.contains && gBtn.contains(e.target));
        if (age >= 0 && age < 320 && hitsGuardedBtn && Math.hypot(e.clientX - rescuedClickGuard.x, e.clientY - rescuedClickGuard.y) <= 28) {
          rescuedClickGuard = null;
          e.preventDefault();
          e.stopImmediatePropagation();
          return;
        }
      }
      for (const [pid, rec] of fastTapMap.entries()) {
        const cx = rec.lifted ? rec.upX : rec.lastX;
        const cy = rec.lifted ? rec.upY : rec.lastY;
        const liveBtn = resolveLiveTapBtn(rec, cx, cy);
        const hitOriginal = !!(rec.btn && rec.btn.isConnected && (rec.btn === e.target || rec.btn.contains(e.target)));
        const hitLive = !!(liveBtn && (liveBtn === e.target || liveBtn.contains(e.target)));
        if (hitOriginal || hitLive) {
          rec.nativeClicked = true;
          if (rec.timer) clearTimeout(rec.timer);
          if (rec.lifted) fastTapMap.delete(pid);
        } else if (
          e.isTrusted &&
          liveBtn &&
          e.target instanceof Element &&
          e.target.classList.contains('modal') &&
          e.target.contains(liveBtn) &&
          rec.maxDist <= 22 &&
          withinExpandedRect(liveBtn, cx, cy, 14)
        ) {
          // Prevent a CommonInclusiveAncestor edge-slip click on .modal backdrop from closing the modal!
          e.stopPropagation();
        }
      }
    }, { capture: true });
  }

  /* ---------- 4. DOM Elements: Safe-Area Probe, Gaze Reticle, Left Pad, Right Cluster ---------- */
  const probe = el('div', '', '');
  probe.id = 'mob-probe';
  document.body.appendChild(probe);

  const reticle = el('div', '');
  reticle.id = 'mob-reticle';

  // Left Virtual Thumbpad
  const mobLeft = el('div', '');
  mobLeft.id = 'mob-left';
  mobLeft.dataset.mobDirect = '1';
  const mlRing = el('div', 'ml-ring');
  const mlCue = el('div', 'ml-cue');
  const mlArrows = el('div', 'ml-arrows', '<i class="al">◀</i><i class="ar">▶</i>');
  const mlPuck = el('div', 'ml-puck', '✥');
  mobLeft.append(mlRing, mlCue, mlArrows, mlPuck);

  // Right Adaptive Cluster
  const mobRight = el('div', '');
  mobRight.id = 'mob-right';
  const mobPills = el('div', '');
  mobPills.id = 'mob-pills';

  // Reusable pills
  const pillPol = el('button', 'mpill');
  const pillChum = el('button', 'mpill');
  const pillLetOut = el('button', 'mpill');
  const pillGear = el('button', 'mpill');
  const pillAuto = el('button', 'mpill');
  const pillResetUi = el('button', 'mpill reset-ui');

  const dragGrp = el('div', 'mdrag-grp hidden');
  const dragMinus = el('button', 'mdrag-btn', '−');
  const dragSlider = el('input', 'mdrag-slider');
  dragSlider.type = 'range';
  dragSlider.min = '15';
  dragSlider.max = '90';
  dragSlider.step = '1';
  dragSlider.value = '45';
  dragSlider.setAttribute('aria-label', 'Drag');
  dragSlider.dataset.hudSlider = '1';
  const dragVal = el('span', 'mdrag-val', '');
  const dragPlus = el('button', 'mdrag-btn', '+');
  dragGrp.append(dragMinus, dragSlider, dragVal, dragPlus);

  const depthGrp = el('div', 'mdrag-grp hidden');
  const depthMinus = el('button', 'mdrag-btn', '−');
  const depthSlider = el('input', 'mdrag-slider');
  depthSlider.type = 'range';
  depthSlider.min = '0.4';
  depthSlider.max = '4.5';
  depthSlider.step = '0.1';
  depthSlider.value = '1.6';
  depthSlider.setAttribute('aria-label', 'Depth');
  depthSlider.dataset.hudSlider = '1';
  const depthVal = el('span', 'mdrag-val', '');
  const depthPlus = el('button', 'mdrag-btn', '+');
  depthGrp.append(depthMinus, depthSlider, depthVal, depthPlus);

  const leftHandle = el('button', 'hud-drag-handle', '⌖');
  leftHandle.type = 'button';
  leftHandle.setAttribute('aria-label', 'Move left control');
  const rightHandle = el('button', 'hud-drag-handle', '⌖');
  rightHandle.type = 'button';
  rightHandle.setAttribute('aria-label', 'Move right control');
  mobLeft.classList.add('hud-drag-target');
  mobRight.classList.add('hud-drag-target');
  mobLeft.append(leftHandle);
  mobPills.append(dragGrp, depthGrp, pillAuto, pillLetOut, pillGear, pillPol, pillChum, pillResetUi, rightHandle);

  // Main & Secondary Q-Bounce Round Buttons
  const mobBtns = el('div', '');
  mobBtns.id = 'mob-btns';

  const secBtn = el('button', 'mbtn sec hidden');
  const secIcon = el('span', 'mi');
  const secWord = el('span', 'mw');
  const secSub = el('span', 'ms');
  secBtn.append(secIcon, secWord, secSub);

  const mainBtn = el('button', 'mbtn main');
  mainBtn.id = 'mob-main-btn';
  const mainSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  mainSvg.setAttribute('class', 'mring');
  mainSvg.setAttribute('viewBox', '0 0 100 100');
  const mainArc = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  mainArc.setAttribute('cx', '50');
  mainArc.setAttribute('cy', '50');
  mainArc.setAttribute('r', '46');
  mainSvg.appendChild(mainArc);
  const mainIcon = el('span', 'mi');
  const mainWord = el('span', 'mw');
  const mainSub = el('span', 'ms');
  mainBtn.append(mainSvg, mainIcon, mainWord, mainSub);

  mobBtns.append(secBtn, mainBtn);
  mobRight.append(mobPills, mobBtns);
  const mobCondToggle = el('button', 'mob-disclosure-toggle');
  mobCondToggle.id = 'mob-cond-toggle';
  mobCondToggle.type = 'button';
  const mobLedgerToggle = el('button', 'mob-disclosure-toggle');
  mobLedgerToggle.id = 'mob-ledger-toggle';
  mobLedgerToggle.type = 'button';

  for (const directEl of [
    mainBtn, secBtn, pillPol, pillChum, pillGear, pillAuto, pillResetUi, pillLetOut,
    dragMinus, dragSlider, dragPlus, depthMinus, depthSlider, depthPlus,
    mobCondToggle, mobLedgerToggle, leftHandle, rightHandle
  ]) {
    directEl.dataset.mobDirect = '1';
  }

  /* ---------- 5. Interactive Pointer State for Both Thumbs ---------- */
  let leftPtr = null;
  let leftStartX = 0, leftStartY = 0, leftLastX = 0, leftLastY = 0;
  let puckX = 0, puckY = 0;

  let mainPtr = null;
  let mainHeld = false;
  let mainStartX = 0;
  let mainActionKind = 'cast'; // 'cast' | 'tap' | 'strike' | 'reel' | 'land'
  let mainHoldOrigin = 'cast';

  let secPtr = null;
  let secHeld = false;
  let secActionKind = 'none';  // 'twitch' | 'pump' | 'reel'

  /* Re-evaluates mainActionKind & secActionKind directly from live game.mode on the exact
     millisecond of pointerdown, so reflex taps on sudden bites or canLand transitions never
     read last frame's stale state. */
  function syncActionKinds() {
    const m = game.mode;
    if (!m) return;
    const modeId = game.modeId;
    const st = m.state;
    const tai = modeId === 'tai';
    const fighting = st === 'fight' || st === 'hand';
    const f = fighting ? (m.fight || m.handFight) : null;
    const canLand = !!(f && f.canLand);
    const hasReel = ['lure', 'sea', 'fly', 'ice'].includes(modeId) && st !== 'hand';
    const canPump = fighting && hasReel && st === 'fight';

    if (fighting) {
      if (canLand) {
        mainActionKind = 'land';
        secActionKind = 'reel';
      } else {
        mainActionKind = 'reel';
        secActionKind = (tai || st === 'hand') ? 'none' : (canPump ? 'pump' : 'none');
      }
      return;
    }

    const seaPending = modeId === 'sea' && (st === 'bite' || st === 'take' || st === 'strike' || !!m.pendingBite);
    const flySip = modeId === 'fly' && !!(m.rise && m.rise.phase === 'sip');
    const iceBite = modeId === 'ice' && (st === 'bite' || !!(m.flasher && m.flasher.bite));
    const lureBite = st === 'bite';
    const urgentBite = seaPending || flySip || iceBite || lureBite;

    if (modeId === 'raid') {
      mainActionKind = 'tap';
      secActionKind = 'none';
    } else if (urgentBite) {
      mainActionKind = 'strike';
      secActionKind = 'none';
    } else if (tai && (st === 'waiting' || st === 'settling' || st === 'striking')) {
      const sg = m.signal;
      const inWin = !!(sg && sg.type !== 'dian' && sg.window && (m.t - sg.t0) >= sg.window[0] && (m.t - sg.t0) <= sg.window[1]);
      mainActionKind = (inWin || st === 'striking') ? 'strike' : 'tap';
      secActionKind = 'none';
    } else if (modeId === 'ice' && (st === 'drill' || st === 'augerOut')) {
      mainActionKind = 'cast';
      secActionKind = 'none';
    } else if (st === 'ready' || (modeId === 'fly' && ['back', 'fwd', 'shoot'].includes(st))) {
      secActionKind = 'none';
      mainActionKind = ((modeId === 'sea' && m.rig !== 'topwater') || modeId === 'ice') ? 'tap' : 'cast';
    } else if ((modeId === 'sea' || modeId === 'ice') && (st === 'drop' || st === 'bottom')) {
      mainActionKind = 'tap';
      secActionKind = 'none';
    } else {
      mainActionKind = 'reel';
      secActionKind = 'twitch';
    }
  }

  let letOutPtr = null;
  let dragRepeatTimer = null;
  let dragRepeatInterval = null;

  let autoDual = false;
  let wasCanLand = false;
  let reticleFadeT = 0;
  const LAYOUT_KEY = 'fida.mobileLayout.v2';
  const THUMB_KEY = 'fida.mobileThumb.v1';
  const DEFAULT_THUMBS = { lift: 0, inset: 0 };
  let savedLayout = loadJson(LAYOUT_KEY, {});
  let thumbPrefs = { ...DEFAULT_THUMBS, ...loadJson(THUMB_KEY, DEFAULT_THUMBS) };
  let dragState = null;
  let dragHandlesBound = false;
  const dragTargets = new Map();
  let compactMode = false;
  let disclosure = { cond: false, ledger: false, rail: false };
  let lastFighting = false;

  const getHudRefs = () => {
    const hudEl = mobRight.parentElement;
    return {
      hudEl,
      tl: hudEl ? hudEl.querySelector('#tl') : null,
      where: hudEl ? hudEl.querySelector('#where') : null,
      cond: hudEl ? hudEl.querySelector('#cond') : null,
      ledger: hudEl ? hudEl.querySelector('#ledger') : null,
      rail: hudEl ? hudEl.querySelector('#rail') : null,
      metabar: hudEl ? hudEl.querySelector('#metabar') : null
    };
  };

  function pruneCondBody(cond) {
    if (!cond) return;
    cond.classList.remove('open');
    const more = cond.querySelector('.more');
    if (more) more.remove();
  }

  function hasDisclosureOpen() {
    return !!(disclosure.cond || disclosure.ledger || disclosure.rail);
  }

  function closeDisclosures({ leavingCompact = false } = {}) {
    if (!hasDisclosureOpen() && !leavingCompact) return;
    disclosure = { cond: false, ledger: false, rail: false };
    const { tl, cond, ledger, rail, metabar, hudEl } = getHudRefs();
    if (tl) tl.classList.remove('mob-open');
    if (cond) {
      cond.classList.remove('mob-open');
      if (leavingCompact) pruneCondBody(cond);
    }
    if (ledger) ledger.classList.remove('mob-open');
    if (rail) {
      rail.classList.remove('mob-managed', 'mob-collapsed', 'mob-drawer-open', 'has-alert', 'has-gold', 'fight-shy');
      rail.style.bottom = '';
      rail.style.maxHeight = '';
      rail.style.overflowY = '';
      rail._mobBot = null;
    }
    if (metabar) {
      metabar.classList.remove('mob-rail-panel', 'mob-open');
      metabar.style.bottom = '';
      metabar._mobBot = null;
    }
    mobCondToggle.classList.add('hidden');
    mobLedgerToggle.classList.add('hidden');
    if (hudEl) hudEl.classList.remove('mobile-compact');
  }

  function setDisclosure(kind, open) {
    if (!compactMode && open) return;
    if (kind !== 'cond') {
      vibrate(6, 40);
      sfx.click();
    }
    disclosure = {
      cond: kind === 'cond' ? !!open : false,
      ledger: kind === 'ledger' ? !!open : false,
      rail: kind === 'rail' ? !!open : false
    };
  }

  function toggleDisclosure(kind) {
    if (!compactMode) return;
    if (kind === 'rail' && lastFighting) return;
    setDisclosure(kind, !disclosure[kind]);
  }

  function trimRankLabel(text, zh) {
    const raw = String(text || '').replace(/\s+/g, ' ').trim();
    if (!raw) return zh ? '段位' : 'Rank';
    return raw.length > 8 ? `${raw.slice(0, 8)}…` : raw;
  }

  function updateCompactHud(W, H, zh, fighting) {
    const { hudEl, tl, where, cond, ledger, rail, metabar } = getHudRefs();
    if (!hudEl || !tl || !where || !cond || !ledger || !rail || !metabar) return;
    if (fighting) disclosure = { cond: false, ledger: false, rail: false };

    hudEl.classList.add('mobile-compact');
    tl.classList.toggle('mob-open', disclosure.cond);
    cond.classList.toggle('mob-open', disclosure.cond && !cond.classList.contains('hidden'));
    if (disclosure.cond && !cond.classList.contains('hidden') && !cond.classList.contains('open') && typeof cond.onclick === 'function') cond.onclick();
    if (!disclosure.cond) pruneCondBody(cond);
    ledger.classList.toggle('mob-open', disclosure.ledger);

    const railHasAlert = !!rail.querySelector('.gdot.alert');
    const railHasGold = !!rail.querySelector('.gdot:not(.alert)');
    rail.classList.add('mob-managed');
    rail.classList.toggle('mob-collapsed', !disclosure.rail);
    rail.classList.toggle('mob-drawer-open', disclosure.rail && !fighting);
    rail.classList.toggle('fight-shy', fighting);
    rail.classList.toggle('has-alert', railHasAlert);
    rail.classList.toggle('has-gold', railHasGold);
    rail.dataset.fabLabel = zh
      ? `${disclosure.rail ? '✕' : '☷'} 工具箱 ${disclosure.rail ? '▴' : '▾'}`
      : `${disclosure.rail ? '✕' : '☷'} Tools ${disclosure.rail ? '▴' : '▾'}`;
    rail.setAttribute('aria-label', rail.dataset.fabLabel);

    metabar.classList.add('mob-rail-panel');
    metabar.classList.toggle('mob-open', disclosure.rail && !fighting);

    const ins = insets();
    const safeTop = ins.top + 10;
    const safeLeft = ins.left + 10;
    const safeRight = ins.right + 10;
    const safeW = W - ins.left - ins.right;

    const condLabel = zh ? `🌤️ 钓况 ${disclosure.cond ? '▴' : '▾'}` : `🌤️ Conditions ${disclosure.cond ? '▴' : '▾'}`;
    if (mobCondToggle._t !== condLabel) { mobCondToggle.textContent = condLabel; mobCondToggle._t = condLabel; }
    const coinTxt = ledger.querySelector('.coins span:last-child')?.textContent?.trim() || '0';
    const rankTxt = trimRankLabel(ledger.querySelector('.rank')?.textContent, zh);
    const ledgerLabel = `🪙 ${coinTxt} · ${rankTxt} ${disclosure.ledger ? '▴' : '▾'}`;
    if (mobLedgerToggle._t !== ledgerLabel) { mobLedgerToggle.textContent = ledgerLabel; mobLedgerToggle._t = ledgerLabel; }

    mobCondToggle.classList.toggle('hidden', fighting || cond.classList.contains('hidden'));
    mobLedgerToggle.classList.toggle('hidden', fighting);
    mobLedgerToggle.style.top = `${safeTop}px`;
    mobLedgerToggle.style.right = `${safeRight}px`;
    mobLedgerToggle.style.left = 'auto';

    const wr = where.getBoundingClientRect();
    const condW = Math.max(90, mobCondToggle.offsetWidth || 90);
    const ledgerW = Math.max(110, mobLedgerToggle.offsetWidth || 110);
    const condMaxX = W - safeRight - ledgerW - 8;
    let condLeft = Math.round(wr.right + 8);
    let condTop = Math.round(Math.max(safeTop, wr.top + 2));
    if (condLeft + condW > condMaxX || condLeft < safeLeft) {
      condLeft = Math.round(Math.max(safeLeft, Math.min(wr.left, safeLeft + Math.max(0, safeW - condW))));
      condTop = Math.round(wr.bottom + 6);
    }
    mobCondToggle.style.left = `${condLeft}px`;
    mobCondToggle.style.top = `${condTop}px`;
    mobCondToggle.style.right = 'auto';
  }

  function loadJson(key, fallback) {
    try {
      if (typeof localStorage === 'undefined') return fallback;
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const val = JSON.parse(raw);
      return (val && typeof val === 'object') ? val : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function saveJson(key, value) {
    try {
      if (typeof localStorage === 'undefined') return;
      localStorage.setItem(key, JSON.stringify(value));
    } catch (_) { /* ignore storage failures */ }
  }

  function saveLayoutState() {
    saveJson(LAYOUT_KEY, savedLayout);
  }

  function saveThumbPrefs() {
    saveJson(THUMB_KEY, thumbPrefs);
  }

  function getHudEl() {
    return mobRight.parentElement || document.getElementById('hud') || document.body;
  }

  function keepInside(id, x, y, w, h, vw = window.innerWidth || 390, vh = window.innerHeight || 844) {
    const ins = insets();
    const margin = 8;
    let minX = ins.left + margin;
    let maxX = vw - ins.right - margin - w;
    let minY = ins.top + margin;
    let maxY = vh - ins.bottom - margin - h;
    if (id === 'mobleft' || id === 'mobright') {
      minY = Math.max(minY, vh * 0.34);
      maxY = Math.max(minY, vh - ins.bottom - margin - h);
    }
    return {
      minX,
      maxX: Math.max(minX, maxX),
      minY,
      maxY: Math.max(minY, maxY)
    };
  }

  function normalizePos(id, x, y, w, h, vw = window.innerWidth || 390, vh = window.innerHeight || 844) {
    const b = keepInside(id, x, y, w, h, vw, vh);
    return {
      x: clamp(x, b.minX, b.maxX),
      y: clamp(y, b.minY, b.maxY),
      bounds: b
    };
  }

  function storePos(id, x, y, w, h, vw = window.innerWidth || 390, vh = window.innerHeight || 844) {
    const { x: nx, y: ny, bounds } = normalizePos(id, x, y, w, h, vw, vh);
    const spanX = Math.max(1, bounds.maxX - bounds.minX);
    const spanY = Math.max(1, bounds.maxY - bounds.minY);
    savedLayout[id] = {
      nx: Number(((nx - bounds.minX) / spanX).toFixed(4)),
      ny: Number(((ny - bounds.minY) / spanY).toFixed(4))
    };
    saveLayoutState();
    return { x: nx, y: ny };
  }

  function resolvedPos(id, w, h, vw = window.innerWidth || 390, vh = window.innerHeight || 844) {
    const rec = savedLayout[id];
    if (!rec) return null;
    const b = keepInside(id, 0, 0, w, h, vw, vh);
    const spanX = Math.max(1, b.maxX - b.minX);
    const spanY = Math.max(1, b.maxY - b.minY);
    return {
      x: clamp(b.minX + spanX * clamp(rec.nx, 0, 1), b.minX, b.maxX),
      y: clamp(b.minY + spanY * clamp(rec.ny, 0, 1), b.minY, b.maxY)
    };
  }

  function snapToEdge(id, x, y, w, h, vw = window.innerWidth || 390, vh = window.innerHeight || 844) {
    const { x: cx, y: cy, bounds } = normalizePos(id, x, y, w, h, vw, vh);
    const leftDist = Math.abs(cx - bounds.minX);
    const rightDist = Math.abs(bounds.maxX - cx);
    return {
      x: leftDist <= rightDist ? bounds.minX : bounds.maxX,
      y: cy
    };
  }

  function thumbBase(side) {
    const ins = insets();
    const vw = window.innerWidth || 390;
    const vh = window.innerHeight || 844;
    const edge = 12 + thumbPrefs.inset;
    const lift = 14 + thumbPrefs.lift;
    const rightReserve = side === 'right' && !compactMode && vw >= 1000 && vh <= 640 ? 104 : 0;
    const node = side === 'left' ? mobLeft : mobRight;
    const w = node.offsetWidth || (side === 'left' ? 106 : 144);
    const h = node.offsetHeight || 106;
    const x = side === 'left'
      ? ins.left + edge
      : vw - ins.right - edge - w - rightReserve;
    const y = vh - ins.bottom - lift - h;
    return normalizePos(side === 'left' ? 'mobleft' : 'mobright', x, y, w, h, vw, vh);
  }

  function placeThumb(node, side) {
    const key = side === 'left' ? 'mobleft' : 'mobright';
    const isDraggingThis = !!(dragState && dragState.id === key);
    if (!isDraggingThis && !savedLayout[key]) {
      // Bottom/edge CSS anchoring keeps mainBtn 100% stationary when pills wrap/unwrap across states!
      const ins = insets();
      const edge = Math.max(8, Math.round((compactMode ? 10 : 12) + thumbPrefs.inset));
      const lift = Math.max(8, Math.round((compactMode ? 10 : 14) + thumbPrefs.lift));
      const rightReserve = side === 'right' && !compactMode && (window.innerWidth || 390) >= 1000 && (window.innerHeight || 844) <= 640 ? 104 : 0;
      node.style.top = 'auto';
      node.style.bottom = `${ins.bottom + lift}px`;
      if (side === 'left') {
        node.style.left = `${ins.left + edge}px`;
        node.style.right = 'auto';
      } else {
        node.style.right = `${ins.right + edge + rightReserve}px`;
        node.style.left = 'auto';
      }
      return;
    }
    const w = node.offsetWidth || (side === 'left' ? 106 : 144);
    const h = node.offsetHeight || 106;
    const pos = isDraggingThis
      ? normalizePos(key, dragState.liveX != null ? dragState.liveX : node.getBoundingClientRect().left, dragState.liveY != null ? dragState.liveY : node.getBoundingClientRect().top, w, h)
      : (resolvedPos(key, w, h) || thumbBase(side));
    node.style.left = `${Math.round(pos.x)}px`;
    node.style.top = `${Math.round(pos.y)}px`;
    node.style.right = 'auto';
    node.style.bottom = 'auto';
  }

  function applyThumbAnchors() {
    placeThumb(mobLeft, 'left');
    placeThumb(mobRight, 'right');
  }

  function resetLayoutPositions() {
    savedLayout = {};
    thumbPrefs = { ...DEFAULT_THUMBS };
    saveLayoutState();
    saveThumbPrefs();
    applyThumbAnchors();
    if (ui && ui.toast) ui.toast(zhNow() ? '已恢复 HUD 与双拇指控台默认位置' : 'HUD layout reset to defaults');
  }

  function setThumbPrefs(next = {}) {
    thumbPrefs = {
      lift: clamp(Number(next.lift != null ? next.lift : thumbPrefs.lift) || 0, -18, 54),
      inset: clamp(Number(next.inset != null ? next.inset : thumbPrefs.inset) || 0, -4, 34)
    };
    delete savedLayout.mobleft;
    delete savedLayout.mobright;
    saveThumbPrefs();
    saveLayoutState();
    applyThumbAnchors();
  }

  function bindHandle(id, node, handle) {
    if (!node || !handle || handle._dragBound) return;
    handle._dragBound = true;
    handle.dataset.mobDirect = '1';
    dragTargets.set(id, node);
    handle.addEventListener('pointerdown', (e) => {
      if ((e.pointerType === 'mouse' && e.button !== 0) || ui.modalOpen) return;
      const r = node.getBoundingClientRect();
      dragState = {
        id,
        node,
        w: r.width,
        h: r.height,
        liveX: r.left,
        liveY: r.top,
        dx: e.clientX - r.left,
        dy: e.clientY - r.top
      };
      node.classList.add('dragging');
      try { handle.setPointerCapture(e.pointerId); } catch (_) {}
      e.preventDefault();
      e.stopPropagation();
    });
    handle.addEventListener('lostpointercapture', () => {
      if (dragState && dragState.id === id) finishDrag();
    });
  }

  window.addEventListener('pointermove', (e) => {
    if (!dragState) return;
    const pos = snaplessDrag(dragState.id, dragState.w, dragState.h, e.clientX - dragState.dx, e.clientY - dragState.dy);
    dragState.node.style.left = `${Math.round(pos.x)}px`;
    dragState.node.style.top = `${Math.round(pos.y)}px`;
    dragState.node.style.right = 'auto';
    dragState.node.style.bottom = 'auto';
    dragState.liveX = pos.x;
    dragState.liveY = pos.y;
    e.preventDefault();
  }, { passive: false });

  window.addEventListener('pointerup', () => finishDrag());
  window.addEventListener('pointercancel', () => finishDrag());

  function snaplessDrag(id, w, h, x, y) {
    return normalizePos(id, x, y, w, h);
  }

  function finishDrag() {
    if (!dragState) return;
    const { id, node, w, h } = dragState;
    const liveX = dragState.liveX != null ? dragState.liveX : node.getBoundingClientRect().left;
    const liveY = dragState.liveY != null ? dragState.liveY : node.getBoundingClientRect().top;
    const snap = snapToEdge(id, liveX, liveY, w, h);
    const stored = storePos(id, snap.x, snap.y, w, h);
    node.style.left = `${Math.round(stored.x)}px`;
    node.style.top = `${Math.round(stored.y)}px`;
    node.style.right = 'auto';
    node.style.bottom = 'auto';
    node.classList.remove('dragging');
    dragState = null;
  }

  function stopDragRepeat() {
    clearTimeout(dragRepeatTimer);
    clearInterval(dragRepeatInterval);
    dragRepeatTimer = null;
    dragRepeatInterval = null;
  }

  function releaseAllVirtual() {
    leftPtr = null;
    puckX = 0; puckY = 0;
    mlPuck.style.transform = 'translate3d(0px, 0px, 0)';
    mobLeft.classList.remove('active');
    game.touchStickX = 0;
    game.touchStickY = 0;
    game.touchThumbLook = false;

    mainPtr = null;
    mainHeld = false;
    mainBtn.classList.remove('held', 'reel-on');

    secPtr = null;
    secHeld = false;
    secBtn.classList.remove('held', 'reel-on');

    letOutPtr = null;
    pillLetOut.classList.remove('held');

    stopDragRepeat();

    game.mobileDown = false;
    game.holdPump = false;
    game.holdLetOut = false;
    if (game._mobRightHeld) {
      game.input.right = false;
      game._mobRightHeld = false;
    }
  }

  bus.on('touch-mode', (isTouch) => {
    if (!isTouch) {
      autoDual = false;
      releaseAllVirtual();
    }
  });
  window.addEventListener('blur', releaseAllVirtual);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) releaseAllVirtual();
  });

  /* --- Left Thumbpad Handlers --- */
  mobLeft.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    e.preventDefault();
    unlockMobileAudio();
    disclosure = { cond: false, ledger: false, rail: false };
    if (leftPtr !== null) return;
    leftPtr = e.pointerId;
    try { mobLeft.setPointerCapture(e.pointerId); } catch (_) {}
    const r = mobLeft.getBoundingClientRect();
    leftStartX = r.left + r.width * 0.5;
    leftStartY = r.top + r.height * 0.5;
    leftLastX = e.clientX;
    leftLastY = e.clientY;
    mobLeft.classList.add('active');
    game.mobileAimActive = true;
    game.mobileAimNx = 0;
    game.mobileAimNy = -0.04;
    reticleFadeT = 2.6;
    updateLeftPad(e.clientX, e.clientY);
  });

  function updateLeftPad(cx, cy) {
    const m = game.mode;
    const fighting = !!(m && (m.state === 'fight' || m.state === 'hand'));
    const maxR = fighting ? 34 : 32;
    const dx = cx - leftStartX;
    const dy = fighting ? 0 : (cy - leftStartY);
    const dist = Math.hypot(dx, dy);
    const k = dist > maxR ? maxR / dist : 1;
    puckX = dx * k;
    puckY = dy * k;
    mlPuck.style.transform = `translate3d(${puckX.toFixed(1)}px, ${puckY.toFixed(1)}px, 0)`;

    if (fighting) {
      game.touchStickX = 0;
      game.touchStickY = 0;
      game.mobileFightNx = clamp(dx / maxR, -1, 1);
    } else {
      const stepDx = cx - leftLastX;
      const stepDy = cy - leftLastY;
      leftLastX = cx;
      leftLastY = cy;
      // Immediate crisp swipe response + smooth proportional rim orbit
      game.touchThumbLook = true;
      game.touchPanDx = (game.touchPanDx || 0) + stepDx * 1.35;
      game.touchPanDy = (game.touchPanDy || 0) + stepDy * 1.25;
      const nx = clamp(dx / maxR, -1, 1);
      const ny = clamp(dy / maxR, -1, 1);
      const mag = Math.hypot(nx, ny);
      if (mag > 0.22) {
        const s = (mag - 0.22) / 0.78;
        game.touchStickX = (nx / mag) * s * s;
        game.touchStickY = (ny / mag) * s * s;
      } else {
        game.touchStickX = 0;
        game.touchStickY = 0;
      }
      reticleFadeT = 2.6;
    }
  }

  mobLeft.addEventListener('pointermove', (e) => {
    if (e.pointerId !== leftPtr) return;
    e.stopPropagation();
    e.preventDefault();
    updateLeftPad(e.clientX, e.clientY);
  });

  const endLeftPad = (e) => {
    if (e.pointerId !== leftPtr) return;
    e.stopPropagation();
    leftPtr = null;
    puckX = 0; puckY = 0;
    mlPuck.style.transform = 'translate3d(0px, 0px, 0)';
    mobLeft.classList.remove('active');
    game.touchStickX = 0;
    game.touchStickY = 0;
    game.touchThumbLook = false;
  };
  mobLeft.addEventListener('pointerup', endLeftPad);
  mobLeft.addEventListener('pointercancel', endLeftPad);
  mobLeft.addEventListener('lostpointercapture', endLeftPad);

  /* --- Quick Pills Handlers --- */
  pillPol.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    e.preventDefault();
    unlockMobileAudio();
    disclosure = { cond: false, ledger: false, rail: false };
    vibrate(6, 40);
    sfx.click();
    if (game.setPolarized) game.setPolarized(!game.polarized);
    if (ui.refresh) ui.refresh();
  });

  pillChum.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    e.preventDefault();
    unlockMobileAudio();
    disclosure = { cond: false, ledger: false, rail: false };
    vibrate(10, 60);
    sfx.click();
    if (game.doChum) game.doChum();
    if (ui.refresh) ui.refresh();
  });

  pillGear.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    e.preventDefault();
    unlockMobileAudio();
    disclosure = { cond: false, ledger: false, rail: false };
    vibrate(6, 40);
    const next = (game.reelGear % 5) + 1;
    game.reelGear = next;
    bus.emit('gear', next);
  });

  pillAuto.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    e.preventDefault();
    unlockMobileAudio();
    disclosure = { cond: false, ledger: false, rail: false };
    autoDual = !autoDual;
    vibrate(autoDual ? [10, 20, 14] : 8, 40);
    sfx.click();
  });

  pillResetUi.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    e.preventDefault();
    unlockMobileAudio();
    disclosure = { cond: false, ledger: false, rail: false };
    vibrate([10, 28, 12], 70);
    sfx.click();
    resetLayoutPositions();
  });

  pillLetOut.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    e.preventDefault();
    unlockMobileAudio();
    disclosure = { cond: false, ledger: false, rail: false };
    letOutPtr = e.pointerId;
    try { pillLetOut.setPointerCapture(e.pointerId); } catch (_) {}
    pillLetOut.classList.add('held');
    game.holdLetOut = true;
    vibrate(6, 40);
  });
  const endLetOut = (e) => {
    if (letOutPtr !== null && e.pointerId !== letOutPtr) return;
    letOutPtr = null;
    pillLetOut.classList.remove('held');
    game.holdLetOut = false;
  };
  pillLetOut.addEventListener('pointerup', endLetOut);
  pillLetOut.addEventListener('pointercancel', endLetOut);
  pillLetOut.addEventListener('lostpointercapture', endLetOut);

  function bindDragStep(btn, dir) {
    btn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      e.preventDefault();
      unlockMobileAudio();
      stopDragRepeat();
      try { btn.setPointerCapture(e.pointerId); } catch (_) {}
      const step = () => {
        game.mobileDragDelta = (game.mobileDragDelta || 0) + dir;
        vibrate(5, 35);
      };
      step();
      dragRepeatTimer = setTimeout(() => {
        dragRepeatInterval = setInterval(step, 135);
      }, 280);
    });
    btn.addEventListener('pointerup', stopDragRepeat);
    btn.addEventListener('pointercancel', stopDragRepeat);
    btn.addEventListener('pointerleave', stopDragRepeat);
    btn.addEventListener('lostpointercapture', stopDragRepeat);
  }
  bindDragStep(dragMinus, -1);
  bindDragStep(dragPlus, +1);

  const stopMobSliderOrbit = (slEl, onChangeVal) => {
    for (const ev of ['pointerdown', 'pointermove', 'touchstart', 'touchmove', 'mousedown']) {
      slEl.addEventListener(ev, (e) => { e.stopPropagation(); }, { passive: true });
    }
    slEl.addEventListener('pointerdown', () => { slEl._dragging = true; unlockMobileAudio(); });
    const endSl = () => { slEl._dragging = false; slEl.blur(); };
    slEl.addEventListener('pointerup', endSl);
    slEl.addEventListener('pointercancel', endSl);
    slEl.addEventListener('lostpointercapture', endSl);
    slEl.addEventListener('change', endSl);
    slEl.addEventListener('input', (e) => {
      e.stopPropagation();
      vibrate(4, 55);
      onChangeVal(+slEl.value);
    });
  };
  stopMobSliderOrbit(dragSlider, (pct) => {
    if (!game.modeId) return;
    const d1 = clamp(pct / 100, 0.15, 0.90);
    profile.drag = { ...(profile.drag || {}), [game.modeId]: d1 };
    if (game.mode) {
      const lk = (game.mode.fight && game.mode.fight.lineKg) || (lineFor(game.modeId) && lineFor(game.modeId).breakKg) || 9;
      const dKg = clamp(lk * d1, lk * 0.15, lk * 0.90);
      if (typeof game.mode.drag === 'number') game.mode.drag = dKg;
      if (game.mode.fight && game.mode.fight.dragKg != null) game.mode.fight.dragKg = dKg;
    }
    save();
    bus.emit('drag-change');
  });
  stopMobSliderOrbit(depthSlider, (mVal) => {
    setModeTargetDepth(game, mVal, 0);
  });
  const bindDepthStep = (btn, dir) => {
    btn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      e.preventDefault();
      unlockMobileAudio();
      setModeTargetDepth(game, null, dir * 0.2);
      vibrate(5, 40);
      sfx.tick();
    });
  };
  bindDepthStep(depthMinus, -1);
  bindDepthStep(depthPlus, +1);

  /* --- Secondary Round Button (Twitch / Mend / Fight Pump / Backup Reel) --- */
  secBtn.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    e.preventDefault();
    unlockMobileAudio();
    disclosure = { cond: false, ledger: false, rail: false };
    syncActionKinds();
    secPtr = e.pointerId;
    try { secBtn.setPointerCapture(e.pointerId); } catch (_) {}
    secHeld = true;
    secBtn.classList.add('held');
    if (secActionKind === 'twitch') {
      game.injectTwitch = true;
      vibrate(8, 40);
    } else if (secActionKind === 'pump') {
      vibrate(10, 45);
    } else if (secActionKind === 'reel') {
      vibrate(6, 40);
    }
  });
  const endSecBtn = (e) => {
    if (secPtr !== null && e.pointerId !== secPtr) return;
    e.stopPropagation();
    secPtr = null;
    secHeld = false;
    secBtn.classList.remove('held', 'reel-on');
  };
  secBtn.addEventListener('pointerup', endSecBtn);
  secBtn.addEventListener('pointercancel', endSecBtn);
  secBtn.addEventListener('lostpointercapture', endSecBtn);

  /* --- Main Hero Q-Bounce Button (Cast / Strike / Reel / Golden Land) --- */
  mainBtn.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    e.preventDefault();
    unlockMobileAudio();
    disclosure = { cond: false, ledger: false, rail: false };
    syncActionKinds();
    mainPtr = e.pointerId;
    try { mainBtn.setPointerCapture(e.pointerId); } catch (_) {}
    mainHeld = true;
    mainHoldOrigin = mainActionKind;
    mainStartX = e.clientX;
    mainBtn.classList.add('held');

    if (mainActionKind === 'land') {
      game.injectSpace = true;
      game.input.keyPressed.add('Space');
      vibrate([22, 26, 36], 60);
      sfx.click();
    } else if (mainActionKind === 'strike') {
      game.injectSpace = true;
      game.mobilePressed = true;
      vibrate([18, 20, 26], 50);
      sfx.click();
    } else if (mainActionKind === 'tap') {
      game.mobileAimActive = (performance.now() * 0.001 - (game.input.canvasTouchAt || -99)) > 2.2;
      if (game.mobileAimActive) {
        game.mobileAimNx = 0;
        game.mobileAimNy = -0.06;
      }
      game.mobilePressed = true;
      vibrate(10, 45);
      sfx.click();
    } else if (mainActionKind === 'cast') {
      // If user didn't just poke a specific lily-pad spot on canvas, aim straight along gaze center!
      const recentCanvasTap = (performance.now() * 0.001 - (game.input.canvasTouchAt || -99)) < 1.8;
      game.mobileAimActive = !recentCanvasTap;
      if (game.mobileAimActive) {
        game.mobileAimNx = 0;
        game.mobileAimNy = -0.04;
        reticleFadeT = 2.0;
      }
      game.mobilePressed = true;
      game.mobileDown = true;
      vibrate(8, 45);
    } else if (mainActionKind === 'reel') {
      game.mobilePressed = true;
      game.mobileDown = true;
      vibrate(6, 45);
    }
  });

  mainBtn.addEventListener('pointermove', (e) => {
    if (e.pointerId !== mainPtr || !mainHeld) return;
    if (mainHoldOrigin === 'cast' && mainActionKind === 'cast' && game.mobileAimActive) {
      // Subtle horizontal thumb slide while charging fine-steers cast left/right!
      const dx = e.clientX - mainStartX;
      game.mobileAimNx = clamp(dx / 110, -0.38, 0.38);
      reticleFadeT = 1.8;
    }
  });

  const endMainBtn = (e) => {
    if (mainPtr !== null && e.pointerId !== mainPtr) return;
    e.stopPropagation();
    const wasHeld = mainHeld;
    const origin = mainHoldOrigin;
    mainPtr = null;
    mainHeld = false;
    mainBtn.classList.remove('held', 'reel-on');
    if (wasHeld) {
      if (!(secHeld && secActionKind === 'reel') && !autoDual) {
        game.mobileDown = false;
      }
      if (origin === 'cast') {
        game.mobileReleased = true;
        vibrate(12, 40);
      }
    }
  };
  mainBtn.addEventListener('pointerup', endMainBtn);
  mainBtn.addEventListener('pointercancel', endMainBtn);
  mainBtn.addEventListener('lostpointercapture', endMainBtn);

  /* ---------- 6. Mount helper & Frame-by-Frame Context Synchronizer ---------- */
  function ensureHudDragTargets() {
    if (dragHandlesBound) return;
    dragHandlesBound = true;
    for (const [id, label] of [['sonar', '拖动'], ['flasher', '拖动']]) {
      const node = document.getElementById(id);
      if (!node) continue;
      node.classList.add('hud-drag-target');
      let handle = node.querySelector(':scope > .hud-drag-handle');
      if (!handle) {
        handle = el('button', 'hud-drag-handle', label);
        handle.type = 'button';
        handle.setAttribute('aria-label', label);
        node.append(handle);
      }
      bindHandle(id, node, handle);
    }
    bindHandle('mobleft', mobLeft, leftHandle);
    bindHandle('mobright', mobRight, rightHandle);
  }

  function mount(hudEl) {
    hudEl.append(mobCondToggle, mobLedgerToggle, reticle, mobLeft, mobRight);
    ensureHudDragTargets();
    applyThumbAnchors();
    mobCondToggle.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      e.preventDefault();
      unlockMobileAudio();
      toggleDisclosure('cond');
    });
    mobLedgerToggle.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      e.preventDefault();
      unlockMobileAudio();
      toggleDisclosure('ledger');
    });
    const rail = document.getElementById('rail');
    if (rail && !rail._mobDisclosureBound) {
      rail._mobDisclosureBound = true;
      let railFabDown = null;
      let railLastFabToggleAt = -999;
      const findVisibleAct = (t) => {
        if (!t || !(t instanceof Element)) return null;
        const act = t.closest('.act');
        if (!act || !act.getClientRects().length) return null;
        const cs = getComputedStyle(act);
        if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.05) return null;
        return act;
      };
      rail.addEventListener('pointerdown', (e) => {
        if (!compactMode) return;
        if (rail.classList.contains('mob-collapsed')) {
          const visAct = findVisibleAct(e.target);
          if (visAct) {
            // User tapped directly on an already-visible .act icon: expand/pulse AND let the .act button execute immediately!
            unlockMobileAudio();
            setDisclosure('rail', true);
            rail.classList.remove('mob-collapsed');
            rail.classList.add('mob-drawer-open');
            return;
          }
          e.stopPropagation();
          unlockMobileAudio();
          railFabDown = { id: e.pointerId, x: e.clientX, y: e.clientY, at: performance.now() };
        }
      });
      const finishRailFabTap = (e) => {
        if (!railFabDown || e.pointerId !== railFabDown.id) return;
        const down = railFabDown;
        railFabDown = null;
        if (!compactMode || !rail.classList.contains('mob-collapsed')) return;
        if (performance.now() - down.at < 650 && Math.hypot(e.clientX - down.x, e.clientY - down.y) <= 26) {
          e.stopPropagation();
          railLastFabToggleAt = performance.now();
          setDisclosure('rail', true);
        }
      };
      rail.addEventListener('pointerup', finishRailFabTap);
      rail.addEventListener('pointercancel', () => { railFabDown = null; });
      rail.addEventListener('click', (e) => {
        if (!compactMode) return;
        const act = e.target && e.target.closest ? e.target.closest('.act') : null;
        if (rail.classList.contains('mob-collapsed') && !act) {
          if (performance.now() - railLastFabToggleAt > 300) {
            railLastFabToggleAt = performance.now();
            setDisclosure('rail', true);
          }
          return;
        }
        if (act && performance.now() - railLastFabToggleAt > 180) {
          setTimeout(() => { disclosure.rail = false; }, 0);
        }
      });
    }
    const metabar = document.getElementById('metabar');
    if (metabar && !metabar._mobDisclosureBound) {
      metabar._mobDisclosureBound = true;
      metabar.addEventListener('click', (e) => {
        if (!compactMode) return;
        if (e.target && e.target.closest && e.target.closest('.act')) {
          setTimeout(() => { disclosure.rail = false; }, 0);
        }
      });
    }
    if (!window._fidaMobDisclosureBound) {
      window._fidaMobDisclosureBound = true;
      window.addEventListener('pointerdown', (e) => {
        if (!compactMode || !hasDisclosureOpen()) return;
        const t = e.target;
        if (!(t instanceof Element)) return;
        if (t.closest('#mob-cond-toggle, #mob-ledger-toggle, #cond, #ledger, #rail, #metabar, #mob-left, #mob-right, .modal, .paper, .slip')) return;
        if (t.closest('#gl')) disclosure = { cond: false, ledger: false, rail: false };
      }, { capture: true });
    }
  }

  function setBtnCopy(iconEl, wordEl, subEl, icon, word, sub) {
    if (iconEl._t !== icon) { iconEl.textContent = icon; iconEl._t = icon; }
    if (wordEl._t !== word) { wordEl.textContent = word; wordEl._t = word; }
    if (subEl._t !== sub) {
      subEl.textContent = sub || '';
      subEl.style.display = sub ? '' : 'none';
      subEl._t = sub;
    }
  }

  let safeCache = { top: 0, right: 0, bottom: 0, left: 0, t: -99 };
  function insets() {
    const now = performance.now() * 0.001;
    if (now - safeCache.t > 0.5 && probe.isConnected) {
      const r = probe.getBoundingClientRect();
      const vw = window.innerWidth || 1, vh = window.innerHeight || 1;
      safeCache = {
        top: Math.max(0, Math.round(r.top)),
        left: Math.max(0, Math.round(r.left)),
        right: Math.max(0, Math.round(vw - r.right)),
        bottom: Math.max(0, Math.round(vh - r.bottom)),
        t: now
      };
    }
    return safeCache;
  }

  let activeNow = false;

  function update(dt, info = {}) {
    const zh = zhNow();
    const m = game.mode;
    const hudEl = mobRight.parentElement;
    const modalOpen = !!(hudEl && (hudEl.classList.contains('modal-open') || hudEl.classList.contains('revealing') || hudEl.classList.contains('cooking')));
    const show = !!(game.input.touch && info.playing && m && !game.paused && !game.uiBlock && !game.photo && game.view !== 'aquarium' && !modalOpen);

    if (!show) {
      if (activeNow) {
        activeNow = false;
        compactMode = false;
        lastFighting = false;
        mobLeft.classList.remove('on');
        mobRight.classList.remove('on');
        reticle.classList.remove('on', 'vis', 'charging');
        closeDisclosures({ leavingCompact: true });
        releaseAllVirtual();
      }
      return;
    }

    activeNow = true;
    mobLeft.classList.add('on');
    mobRight.classList.add('on');
    applyThumbAnchors();

    const modeId = game.modeId;
    const st = m.state;
    const fighting = st === 'fight' || st === 'hand';
    const f = fighting ? (m.fight || m.handFight) : null;
    const canLand = !!(f && f.canLand);
    const W = info.W || window.innerWidth || 390;
    const H = info.H || window.innerHeight || 844;
    compactMode = !!(game.input.touch && (W <= 760 || H <= 500));
    const foldable = !!(game.controlMode && game.controlMode.state && game.controlMode.state.foldable);
    const wideTouchLandscape = !compactMode && W >= 1000 && H <= 640;
    const shortEdge = Math.min(W, H);
    const leftBase = Math.round(clamp(shortEdge * (foldable ? 0.19 : compactMode ? 0.22 : 0.17), compactMode ? 84 : 92, foldable ? 128 : 108));
    const leftFightW = Math.round(clamp(leftBase + (foldable ? 12 : 8), 92, foldable ? 138 : 112));
    const leftFightH = Math.round(clamp(leftBase * (foldable ? 0.76 : 0.72), 64, foldable ? 86 : 74));
    const mainBase = Math.round(clamp(shortEdge * (foldable ? 0.17 : compactMode ? 0.16 : 0.14), compactMode ? 62 : 80, foldable ? 116 : 92));
    const secBase = Math.round(clamp(mainBase * 0.8, compactMode ? 46 : 64, foldable ? 88 : 72));
    mobLeft.style.width = `${fighting ? leftFightW : leftBase}px`;
    mobLeft.style.height = `${fighting ? leftFightH : leftBase}px`;
    mainBtn.style.width = `${mainBase}px`;
    mainBtn.style.height = `${mainBase}px`;
    secBtn.style.width = `${secBase}px`;
    secBtn.style.height = `${secBase}px`;
    mobPills.style.maxWidth = `${Math.round(clamp(wideTouchLandscape ? 208 : (W * (foldable ? 0.34 : compactMode ? 0.54 : 0.28)), 168, foldable ? 360 : 272))}px`;
    if (!compactMode) closeDisclosures({ leavingCompact: true });
    else {
      if (fighting && !lastFighting) disclosure = { cond: false, ledger: false, rail: false };
      updateCompactHud(W, H, zh, fighting);
    }
    lastFighting = fighting;

    // Reset fight auto-lock as soon as a fight ends
    if (!fighting && autoDual) autoDual = false;

    // Golden landing haptic chime on rising edge of canLand
    if (canLand && !wasCanLand) vibrate([16, 32, 26], 60);
    wasCanLand = canLand;

    /* ---- Left Thumbpad Update (Look vs Counter-Pull) ---- */
    mobLeft.classList.toggle('fight-mode', fighting);
    const puckGlyph = fighting ? '⇄' : '✥';
    if (mlPuck._g !== puckGlyph) { mlPuck.textContent = puckGlyph; mlPuck._g = puckGlyph; }

    const al = mlArrows.querySelector('.al'), ar = mlArrows.querySelector('.ar');
    if (fighting) {
      if (leftPtr === null) {
        game.mobileFightNx = damp(game.mobileFightNx || 0, 0, 9, dt);
      }
      // Show intuitive directional pull cue when fish pulls toward snags / lateral run
      let cueDir = 0;
      let urgentCover = false;
      if (f && (f.coverTarget || f.inCover) && f.coverSide) {
        cueDir = f.coverSide;
        urgentCover = true;
      } else if (f && Math.abs(f.lateral || 0) > 0.28) {
        cueDir = f.lateral > 0 ? -1 : 1;
      }
      al.classList.toggle('hot', cueDir < 0);
      ar.classList.toggle('hot', cueDir > 0);
      const cueTxt = urgentCover
        ? (cueDir < 0 ? (zh ? '◀ 往左拉防挂桩！' : '◀ Pull Left!') : (zh ? '往右拉防挂桩！ ▶' : 'Pull Right! ▶'))
        : cueDir !== 0
          ? (cueDir < 0 ? (zh ? '◀ 往左控头' : '◀ Steer L') : (zh ? '往右控头 ▶' : 'Steer R ▶'))
          : (zh ? '⇄ 左右拉竿控头' : '⇄ Steer Rod');
      if (mlCue._t !== cueTxt) { mlCue.textContent = cueTxt; mlCue._t = cueTxt; }
      mlCue.classList.toggle('urgent', urgentCover);
    } else {
      al.classList.remove('hot');
      ar.classList.remove('hot');
      const lookTxt = zh ? '360° 环视寻鱼' : '360° Look';
      if (mlCue._t !== lookTxt) { mlCue.textContent = lookTxt; mlCue._t = lookTxt; }
      mlCue.classList.remove('urgent');
    }

    /* ---- Gaze Water-Aim Reticle ---- */
    const showReticle = !fighting && (st === 'ready' || modeId === 'raid') && (reticleFadeT > 0 || (mainHeld && mainActionKind === 'cast'));
    if (reticleFadeT > 0 && leftPtr === null && !mainHeld) reticleFadeT = Math.max(0, reticleFadeT - dt);
    reticle.classList.toggle('on', showReticle);
    reticle.classList.toggle('vis', showReticle);
    reticle.classList.toggle('charging', !!(mainHeld && mainActionKind === 'cast'));
    if (showReticle) {
      const rx = 50 + (game.mobileAimNx || 0) * 26;
      reticle.style.left = `${rx.toFixed(1)}%`;
    }

    /* ---- Right Cluster Context Switching ---- */
    const tai = modeId === 'tai';
    const hasReel = ['lure', 'sea', 'fly', 'ice'].includes(modeId) && st !== 'hand';
    const canPump = fighting && hasReel && st === 'fight';
    const canChum = ['tai', 'lure', 'sea'].includes(modeId) && !fighting;
    const canPol = ['tai', 'lure', 'sea', 'fly', 'raid'].includes(modeId) && !fighting;
    const showLetOut = !fighting && (
      (modeId === 'lure' && st === 'retrieve') ||
      (modeId === 'sea' && (st === 'jig' || st === 'soak')) ||
      (modeId === 'ice' && st === 'jig')
    );
    const showGear = !fighting && ['lure', 'sea'].includes(modeId) && ['retrieve', 'jig', 'soak', 'drop'].includes(st);
    const showDrag = fighting && hasReel && modeId !== 'fly';
    const showAuto = fighting && st === 'fight';

    // Update Pills
    pillPol.style.display = canPol ? '' : 'none';
    if (canPol) {
      pillPol.classList.toggle('on', !!game.polarized);
      const pt = zh ? (game.polarized ? '🕶️ 偏振:开' : '🕶️ 偏振镜') : (game.polarized ? '🕶️ Polar:On' : '🕶️ Polar');
      if (pillPol._t !== pt) { pillPol.textContent = pt; pillPol._t = pt; }
    }

    pillChum.style.display = canChum ? '' : 'none';
    if (canChum) {
      const cnt = profile.chum || 0;
      pillChum.classList.toggle('muted', cnt <= 0);
      const ct = zh ? `🌾 打窝 · ${cnt}` : `🌾 Chum · ${cnt}`;
      if (pillChum._t !== ct) { pillChum.textContent = ct; pillChum._t = ct; }
    }

    pillLetOut.style.display = showLetOut ? '' : 'none';
    if (showLetOut) {
      const lt = zh ? '🔓 按住放线' : '🔓 Let Out';
      if (pillLetOut._t !== lt) { pillLetOut.textContent = lt; pillLetOut._t = lt; }
    } else if (game.holdLetOut && letOutPtr !== null) {
      game.holdLetOut = false;
    }

    pillGear.style.display = showGear ? '' : 'none';
    if (showGear) {
      const gt = zh ? `⚙️ 速比 G${game.reelGear}` : `⚙️ Gear ${game.reelGear}`;
      if (pillGear._t !== gt) { pillGear.textContent = gt; pillGear._t = gt; }
    }

    dragGrp.classList.toggle('hidden', !showDrag);
    if (showDrag) {
      const ln = lineFor(modeId);
      const frac = game.dragFrac ? game.dragFrac() : 0.45;
      const pct = Math.round(clamp(frac * 100, 15, 90));
      if (!dragSlider._dragging && Math.abs(+dragSlider.value - pct) >= 1) dragSlider.value = String(pct);
      const kg = (m.drag != null ? m.drag : (ln ? ln.breakKg * frac : 2.0));
      const dtTxt = W < 420 ? `${kg.toFixed(1)}kg` : (zh ? `泄力 ${kg.toFixed(1)}kg` : `Drag ${kg.toFixed(1)}kg`);
      if (dragVal._t !== dtTxt) { dragVal.textContent = dtTxt; dragVal._t = dtTxt; }
    }

    const showMobDepth = !fighting && !compactMode && modeId !== 'raid' && !(modeId === 'sea' && m.rig === 'topwater') && !['drill', 'augerOut', 'casting', 'cast', 'striking'].includes(st);
    depthGrp.classList.toggle('hidden', !showMobDepth);
    if (showMobDepth) {
      const bnd = depthBoundsForMode(game);
      const bSig = `${bnd.min}|${bnd.max}|${bnd.step}`;
      if (depthSlider._bSig !== bSig) {
        depthSlider._bSig = bSig;
        depthSlider.min = String(bnd.min);
        depthSlider.max = String(bnd.max);
        depthSlider.step = String(bnd.step);
      }
      const depM = getModeTargetDepth(game);
      if (!depthSlider._dragging && Math.abs(+depthSlider.value - depM) >= 0.05) depthSlider.value = depM.toFixed(1);
      const dpTxt = zh ? `钓深 ${depM.toFixed(1)}m` : `Depth ${depM.toFixed(1)}m`;
      if (depthVal._t !== dpTxt) { depthVal.textContent = dpTxt; depthVal._t = dpTxt; }
    }

    pillAuto.style.display = showAuto ? '' : 'none';
    if (showAuto) {
      pillAuto.classList.toggle('auto-on', autoDual);
      const at = canPump
        ? (zh ? (autoDual ? '⚡ 自动抽收:锁' : '⚡ 自动双键抽收') : (autoDual ? '⚡ Auto Pump:On' : '⚡ Auto Pump'))
        : (zh ? (autoDual ? '⚡ 自动溜鱼:锁' : '⚡ 自动立竿溜鱼') : (autoDual ? '⚡ Auto Lift:On' : '⚡ Auto Lift'));
      if (pillAuto._t !== at) { pillAuto.textContent = at; pillAuto._t = at; }
    }
    const resetTxt = zh ? '🔄 复位' : '🔄 Reset';
    if (pillResetUi._t !== resetTxt) { pillResetUi.textContent = resetTxt; pillResetUi._t = resetTxt; }

    const anyPill = !!compactMode;
    mobPills.classList.toggle('hidden', !anyPill);

    /* ---- Configure Main & Secondary Round Buttons by Context ---- */
    let chargeFrac = 0;
    mainBtn.classList.remove('strike-hot', 'nibble-warn', 'land-gold', 'reel-on');
    secBtn.classList.remove('pump-btn', 'reel-on');

    if (fighting) {
      // Ease off auto-hold briefly when a fish leaps out of water so it doesn't snap taut line mid-air
      const jumping = !!(f && f.behaviour === 'jump');
      const autoHoldActive = autoDual && !jumping;

      if (canLand) {
        // Golden Breathing Landing Button + Compact Backup Reel Button
        const lt = game.landingToolFor ? game.landingToolFor(f.c) : (game.canSwing && game.canSwing(f.c) ? 'swing' : 'net');
        mainActionKind = 'land';
        mainBtn.classList.add('land-gold');
        if (lt === 'harpoon') setBtnCopy(mainIcon, mainWord, mainSub, '🔱', zh ? '刺鱼叉' : 'Harpoon', zh ? '巨物翻白!' : 'Strike!');
        else if (lt === 'gaff') setBtnCopy(mainIcon, mainWord, mainSub, '🪝', zh ? '下搭钩' : 'Gaff!', zh ? '贴船起鱼!' : 'Hoist!');
        else if (lt === 'swing') setBtnCopy(mainIcon, mainWord, mainSub, '🎣', zh ? '飞鱼上岸' : 'Swing!', zh ? '直接飞磕!' : 'Lift!');
        else setBtnCopy(mainIcon, mainWord, mainSub, '🥅', zh ? '下抄网' : 'Net!', zh ? '点击抄起!' : 'Scoop!');

        secActionKind = 'reel';
        secBtn.classList.remove('hidden');
        setBtnCopy(secIcon, secWord, secSub, '🔄', zh ? '收线' : 'Reel', '');
        // Keep reeling smoothly if player was already holding mainBtn from reel before canLand turned true!
        const wantReel = (secHeld && secActionKind === 'reel') || (mainHeld && mainHoldOrigin === 'reel') || autoHoldActive;
        game.mobileDown = wantReel;
        game.holdPump = false;
        if (game._mobRightHeld) { game.input.right = false; game._mobRightHeld = false; }
        secBtn.classList.toggle('reel-on', wantReel);
      } else {
        // Active Fight: Side-by-side [▲ 扬竿拔鱼] + [🔄 收线]
        mainActionKind = 'reel';
        if (tai || st === 'hand') {
          setBtnCopy(mainIcon, mainWord, mainSub, '🎣', zh ? '立竿溜鱼' : 'Lift Rod', zh ? '按住控鱼' : 'Hold');
          secActionKind = 'none';
          secBtn.classList.add('hidden');
        } else {
          setBtnCopy(mainIcon, mainWord, mainSub, '🔄', zh ? '收线' : 'Reel', zh ? '按住摇轮' : 'Hold LMB');
          if (canPump) {
            secActionKind = 'pump';
            secBtn.classList.remove('hidden');
            secBtn.classList.add('pump-btn');
            setBtnCopy(secIcon, secWord, secSub, '▲', zh ? '扬竿拔鱼' : 'Pump', zh ? '按住顶鱼' : 'Hold RMB');
          } else {
            secActionKind = 'none';
            secBtn.classList.add('hidden');
          }
        }
        const wantReel = (mainHeld && mainActionKind === 'reel') || autoHoldActive;
        const wantPump = canPump && ((secHeld && secActionKind === 'pump') || autoHoldActive);
        game.mobileDown = wantReel;
        game.holdPump = wantPump;
        if (wantPump) {
          game.input.right = true;
          game._mobRightHeld = true;
        } else if (game._mobRightHeld) {
          game.input.right = false;
          game._mobRightHeld = false;
        }
        mainBtn.classList.toggle('reel-on', wantReel);
        secBtn.classList.toggle('held', wantPump);
      }
    } else {
      // Non-fight states: ensure virtual pump/right is off
      game.holdPump = false;
      if (game._mobRightHeld) {
        game.input.right = false;
        game._mobRightHeld = false;
      }

      // Detect urgent bite across all methods (including sea live-bait 'take' & topwater 'strike')
      const seaLiveTake = modeId === 'sea' && st === 'take';
      const seaTakeEarly = seaLiveTake && (m.takeT || 0) < 0.55;
      const seaPending = modeId === 'sea' && (st === 'bite' || st === 'take' || st === 'strike' || !!m.pendingBite);
      const flySip = modeId === 'fly' && !!(m.rise && m.rise.phase === 'sip');
      const iceBite = modeId === 'ice' && (st === 'bite' || !!(m.flasher && m.flasher.bite));
      const lureBite = st === 'bite';
      const urgentBite = seaPending || flySip || iceBite || lureBite;

      if (modeId === 'raid') {
        mainActionKind = 'tap';
        secActionKind = 'none';
        secBtn.classList.add('hidden');
        const locked = !!(m.raidStatus && m.raidStatus.kind === 'lock');
        if (locked) mainBtn.classList.add('land-gold');
        setBtnCopy(mainIcon, mainWord, mainSub, '🥅', zh ? '下竿抄鱼' : 'Scoop', locked ? (zh ? '已套准!' : 'Locked!') : (zh ? '点击出手' : 'Tap'));
      } else if (urgentBite) {
        mainActionKind = 'strike';
        secActionKind = 'none';
        secBtn.classList.add('hidden');
        if (seaTakeEarly) {
          mainBtn.classList.add('nibble-warn');
          setBtnCopy(mainIcon, mainWord, mainSub, '⏳', zh ? '让口再提' : 'Let Run...', zh ? '数半秒扬竿' : 'Wait 0.5s');
        } else {
          mainBtn.classList.add('strike-hot');
          setBtnCopy(mainIcon, mainWord, mainSub, '⚡', zh ? '刺鱼！' : 'Strike!', zh ? '立刻扬竿!' : 'Now!');
        }
      } else if (tai && (st === 'waiting' || st === 'settling' || st === 'striking')) {
        const sg = m.signal;
        const inWin = !!(sg && sg.type !== 'dian' && sg.window && (m.t - sg.t0) >= sg.window[0] && (m.t - sg.t0) <= sg.window[1]);
        const isNib = !!(sg && sg.type === 'dian');
        mainActionKind = (inWin || st === 'striking') ? 'strike' : 'tap';
        secActionKind = 'none';
        secBtn.classList.add('hidden');
        if (inWin || st === 'striking') mainBtn.classList.add('strike-hot');
        else if (isNib) mainBtn.classList.add('nibble-warn');
        setBtnCopy(mainIcon, mainWord, mainSub, '⚡', zh ? '提竿刺鱼' : 'Strike', inWin ? (zh ? '顿口！快提!' : 'Drop! Lift!') : isNib ? (zh ? '小点别动' : 'Wait...') : (zh ? '看漂抓口' : 'Watch float'));
      } else if (modeId === 'ice' && (st === 'drill' || st === 'augerOut')) {
        mainActionKind = 'cast';
        secActionKind = 'none';
        secBtn.classList.add('hidden');
        setBtnCopy(mainIcon, mainWord, mainSub, '🌀', zh ? '按住钻冰' : 'Drill Ice', zh ? '打穿冰层' : 'Hold');
      } else if (st === 'ready' || (modeId === 'fly' && ['back', 'fwd', 'shoot'].includes(st))) {
        secActionKind = 'none';
        secBtn.classList.add('hidden');
        if (modeId === 'sea' && m.rig !== 'topwater') {
          mainActionKind = 'tap';
          setBtnCopy(mainIcon, mainWord, mainSub, '⚓', zh ? '放线落底' : 'Drop Rig', zh ? '点击开钓' : 'Tap');
        } else if (modeId === 'ice') {
          mainActionKind = 'tap';
          setBtnCopy(mainIcon, mainWord, mainSub, '🪝', zh ? '放入冰洞' : 'Drop Jig', zh ? '点击下饵' : 'Tap');
        } else if (modeId === 'fly') {
          mainActionKind = 'cast';
          setBtnCopy(mainIcon, mainWord, mainSub, '🎣', st === 'ready' ? (zh ? '按住甩线' : 'Fly Cast') : (zh ? '松/按控圈' : 'Loop'), zh ? '看进度松手' : 'Hold & Release');
        } else {
          mainActionKind = 'cast';
          chargeFrac = clamp(m.charge || m.liftT || 0, 0, 1);
          const pct = chargeFrac > 0.04 ? `${Math.round(chargeFrac * 100)}%` : (zh ? '按住蓄力' : 'Hold to Cast');
          setBtnCopy(mainIcon, mainWord, mainSub, '🎣', zh ? '蓄力抛竿' : 'Cast', pct);
        }
      } else if ((modeId === 'sea' || modeId === 'ice') && (st === 'drop' || st === 'bottom')) {
        mainActionKind = 'tap';
        secActionKind = 'none';
        secBtn.classList.add('hidden');
        setBtnCopy(mainIcon, mainWord, mainSub, '🔒', zh ? '合杯开钓' : 'Engage', zh ? '停在此水深' : 'Lock Depth');
      } else {
        // Retrieve / Drift / Jig / Soak / Snag
        mainActionKind = 'reel';
        mainBtn.classList.toggle('reel-on', !!(mainHeld && mainActionKind === 'reel'));
        setBtnCopy(mainIcon, mainWord, mainSub, '🔄', zh ? '按住收线' : 'Reel In', modeId === 'fly' ? (zh ? '手拉收线' : 'Strip') : (zh ? '松手缓沉' : 'Hold'));

        secActionKind = 'twitch';
        secBtn.classList.remove('hidden');
        if (modeId === 'fly') {
          setBtnCopy(secIcon, secWord, secSub, '〰️', zh ? '翻线补漂' : 'Mend', zh ? '消水阻' : 'Tap');
        } else if (modeId === 'sea') {
          setBtnCopy(secIcon, secWord, secSub, '⚡', zh ? '抽铁板' : 'Jig!', zh ? '挑逗掠食' : 'Tap');
        } else if (modeId === 'ice') {
          setBtnCopy(secIcon, secWord, secSub, '⚡', zh ? '轻颤诱鱼' : 'Shimmy', zh ? '点动饵钩' : 'Tap');
        } else {
          setBtnCopy(secIcon, secWord, secSub, '⚡', zh ? '抽停挑逗' : 'Twitch', st === 'snag' ? (zh ? '抖竿解挂' : 'Unsnag') : (zh ? '小跳诱鱼' : 'Tap'));
        }
      }
    }

    // Update SVG radial charge ring
    const CIRC = 289;
    const dash = chargeFrac > 0.02 ? `${(chargeFrac * CIRC).toFixed(1)} 999` : '0 999';
    if (mainArc._d !== dash) {
      mainArc.style.strokeDasharray = dash;
      mainArc._d = dash;
    }

    // Re-anchor after pill/button visibility updates so custom-dragged clusters clamp to true live height
    applyThumbAnchors();

    // Keep HUD docks above the right thumb cluster in touch layouts, especially short-wide tablets.
    if (compactMode) {
      const { rail, metabar } = getHudRefs();
      if (rail) {
        const ins = insets();
        const mr = mobRight.getBoundingClientRect();
        const mrTop = (mr.height > 2) ? mr.top : (H - ins.bottom - 110);
        const railBottom = Math.max(ins.bottom + 104, Math.round(H - mrTop + 10));
        if (rail._mobBot !== railBottom) {
          rail.style.bottom = `${railBottom}px`;
          rail._mobBot = railBottom;
        }
        if (disclosure.rail) {
          const maxRailH = Math.max(64, Math.round(H - railBottom - (ins.top + 56)));
          rail.style.maxHeight = `${maxRailH}px`;
          rail.style.overflowY = 'auto';
        } else if (rail.style.maxHeight) {
          rail.style.maxHeight = '';
          rail.style.overflowY = '';
        }
        if (metabar && metabar.classList.contains('mob-rail-panel')) {
          const rh = rail.offsetHeight || 42;
          const mbBot = railBottom + rh + 8;
          if (metabar._mobBot !== mbBot) {
            metabar.style.bottom = `${mbBot}px`;
            metabar._mobBot = mbBot;
          }
        }
      }
    } else {
      const { rail, metabar } = getHudRefs();
      if (rail) {
        const ins = insets();
        const mr = mobRight.getBoundingClientRect();
        const mrTop = (mr.height > 2) ? mr.top : (H - ins.bottom - 110);
        const rr = rail.getBoundingClientRect();
        const needLift = !!(game.input.touch && !compactMode && (wideTouchLandscape || rr.bottom > (mrTop - 8)));
        if (needLift) {
          const railBottom = Math.max(ins.bottom + 112, Math.round(H - mrTop + 14));
          rail.style.top = 'auto';
          rail.style.bottom = `${railBottom}px`;
          const maxRailH = Math.max(132, Math.round(H - railBottom - (ins.top + 56)));
          rail.style.maxHeight = `${maxRailH}px`;
          rail.style.overflowY = 'auto';
          if (metabar) {
            metabar.style.top = 'auto';
            const rh = rail.offsetHeight || 42;
            metabar.style.bottom = `${railBottom + rh + 10}px`;
          }
        } else {
          rail.style.maxHeight = '';
          rail.style.overflowY = '';
          rail.style.bottom = '';
          if (metabar) metabar.style.bottom = '';
        }
      }
    }
  }

  function obstacles(rectFn) {
    if (!activeNow) return [];
    const out = [];
    for (const [id, node] of [['mobleft', mobLeft], ['br', mobRight]]) {
      const b = node.getBoundingClientRect();
      if (b.width > 2 && b.height > 2) {
        const r = rectFn(b.left, b.top, b.width, b.height);
        r.id = id;
        out.push(r);
      }
    }
    for (const [id, node] of [['mob-cond-toggle', mobCondToggle], ['mob-ledger-toggle', mobLedgerToggle]]) {
      const cs = getComputedStyle(node);
      if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.08) continue;
      const b = node.getBoundingClientRect();
      if (b.width > 2 && b.height > 2) {
        const r = rectFn(b.left, b.top, b.width, b.height);
        r.id = id;
        out.push(r);
      }
    }
    if (compactMode && hasDisclosureOpen()) {
      const { cond, ledger, rail, metabar } = getHudRefs();
      for (const [id, node] of [['cond-open', cond], ['ledger-open', ledger], ['rail-open', rail], ['meta-open', metabar]]) {
        if (!node) continue;
        const cs = getComputedStyle(node);
        if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.08) continue;
        const b = node.getBoundingClientRect();
        if (b.width > 2 && b.height > 2) {
          const r = rectFn(b.left, b.top, b.width, b.height);
          r.id = id;
          out.push(r);
        }
      }
    }
    return out;
  }

  function manualRect(id, ctx, node) {
    if (dragState && dragState.id === id) {
      return {
        x: dragState.liveX != null ? dragState.liveX : node.getBoundingClientRect().left,
        y: dragState.liveY != null ? dragState.liveY : node.getBoundingClientRect().top
      };
    }
    if (!savedLayout[id]) return null;
    const w = node.offsetWidth || 1;
    const h = node.offsetHeight || 1;
    const pos = resolvedPos(id, w, h, ctx.W, ctx.H);
    return pos ? { x: pos.x, y: pos.y } : null;
  }

  return {
    mount,
    update,
    insets,
    obstacles,
    isActive: () => activeNow,
    mainButton: () => mainBtn,
    manualRect,
    resetLayout: resetLayoutPositions,
    getThumbPrefs: () => ({ ...thumbPrefs }),
    setThumbPrefs
  };
}
