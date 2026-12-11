/* Where the HUD's movable pieces sit this frame.

   The play comes first: the picture-in-picture circle, the target (the float, the lure or the
   fish) and, more softly, the line between the rod tip and the target. Each movable piece has
   a short list of places it may sit, best first, and takes the first one that is on screen,
   clear of the fixed furniture (the swim name, the ledger, the docks), clear of the pieces
   placed before it (including #sonar and #flasher) and clear of the play. A piece stays where
   it is while that place is still clear, moves away quickly when the fish or inset comes near,
   and only goes back to a better place once that has been clear for a while, so nothing hops.

   piece: { el, places: [(ctx, w, h, taken) -> {x, y} | null], when: () -> bool,
            fit: optional (ctx, el, taken) -> sets the piece's size before it is measured }
   ctx:   { W, H, pad, crit: [rect], soft: [rect], taken: [rect] }   rect = {x, y, r, b} */

export const rect = (x, y, w, h) => ({ x, y, r: x + w, b: y + h });
export const pageCssZoomOf = () => {
  try {
    const raw = parseFloat(document.documentElement.style.zoom || '') || 0;
    return Number.isFinite(raw) && raw > 0.2 ? raw : 1;
  } catch (_) {
    return 1;
  }
};
export const hudZoomOf = (el) => {
  let z = 1;
  try {
    const hud = (el && el.closest && el.closest('#hud')) || (typeof document !== 'undefined' && document.getElementById('hud'));
    const raw = hud ? parseFloat(hud.style.getPropertyValue('--fida-hud-scale') || '') : NaN;
    if (Number.isFinite(raw) && raw > 0.05) z = raw;
  } catch (_) {}
  return z * pageCssZoomOf();
};
export const applyHudPos = (el, x, y, w, z) => {
  const zoom = z > 0.05 ? z : hudZoomOf(el);
  if (x != null) el.style.left = `${Math.round(x / zoom)}px`;
  if (y != null) el.style.top = `${Math.round(y / zoom)}px`;
  if (w != null && w >= 0) el.style.width = `${Math.round(w / zoom)}px`;
  return zoom;
};
export const rectOf = (el) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, r: r.right, b: r.bottom, id: el && el.id }; };
const hit = (a, b, m = 0) => a.x < b.r + m && a.r > b.x - m && a.y < b.b + m && a.b > b.y - m;
const hitsAny = (a, list, m = 0) => list.some((b) => hit(a, b, m));

/* Free stretches of a horizontal band [y0, y1] once the obstacles crossing it are cut out. */
export function gaps(ctx, y0, y1, obstacles) {
  const cuts = obstacles.filter((o) => o.y < y1 && o.b > y0).map((o) => [o.x - 8, o.r + 8]).sort((a, b) => a[0] - b[0]);
  const out = [];
  let x = ctx.pad;
  for (const [a, b] of cuts) { if (a > x) out.push([x, a]); x = Math.max(x, b); }
  if (ctx.W - ctx.pad > x) out.push([x, ctx.W - ctx.pad]);
  return out;
}

/* The spot nearest the middle of the screen, in a band, where a piece w wide fits. */
export function centred(ctx, y, w, h, obstacles) {
  let best = null, bd = 1e9;
  for (const [a, b] of gaps(ctx, y, y + h, obstacles)) {
    if (b - a < w) continue;
    const x = Math.min(Math.max(ctx.W / 2 - w / 2, a), b - w);
    const d = Math.abs(x + w / 2 - ctx.W / 2);
    if (d < bd) { bd = d; best = { x, y }; }
  }
  return best;
}

/* Scan horizontal bands for the cleanest edge-anchored slot (used by #sonar and #flasher so
   neither ever overlaps the PiP close-up circle, docks, or action buttons on narrow screens). */
export function scanEdgeSlot(ctx, w, h, obstacles, { preferRight = true, yMin = null, yMax = null, step = 14 } = {}) {
  const top = Math.max(ctx.pad, yMin != null ? yMin : ctx.pad);
  const bot = Math.min(ctx.H - ctx.pad - h, yMax != null ? yMax - h : ctx.H - ctx.pad - h);
  for (let y = top; y <= bot; y += step) {
    const stretches = gaps(ctx, y, y + h, obstacles).filter(([a, b]) => b - a >= w);
    if (!stretches.length) continue;
    if (preferRight) {
      const [a, b] = stretches[stretches.length - 1];
      return { x: Math.max(a, b - w), y };
    }
    const [a] = stretches[0];
    return { x: a, y };
  }
  return null;
}

export function createLayout() {
  const pieces = [];
  const L = { pieces };
  L.add = (p) => { pieces.push({ cur: -1, badT: 0, betterT: 0, ...p }); return p; };

  /* Deterministic, rock-solid top-center coordinate for the unified 3A #fishbar cockpit.
     Pure JS math on pre-cached ctx.taken rects (ZERO getBoundingClientRect / getComputedStyle /
     offsetHeight reflows on the hook frame!), NEVER touching ctx.crit or ctx.soft, and staying
     100% locked for the entire fight unless viewport dimensions change. */
  const resolvePinnedFishbar = (p, el, ctx) => {
    const hudEl = el.parentElement;
    const mobCompact = !!(hudEl && hudEl.classList.contains('mobile-compact'));
    const portrait = ctx.W < ctx.H;
    const pinKey = `${ctx.W}|${ctx.H}|${ctx.pad}|${mobCompact ? 1 : 0}|${portrait ? 1 : 0}|${el.classList.contains('cruise-folded') ? 1 : 0}|${el.classList.contains('controls-only') ? 1 : 0}|${hudZoomOf(el).toFixed(3)}|${ctx.taken.map((o) => `${Math.round(o.x)}:${Math.round(o.b)}`).join(',')}`;
    let x, y, w;
    if (p._pinKey === pinKey && p._pinW > 0) {
      x = p._pinX; y = p._pinY; w = p._pinW;
    } else {

    const topY = (!portrait && ctx.W >= 900) ? Math.max(ctx.pad, 14) : ctx.pad;
    const desiredW = ctx.W >= 1800
      ? 648
      : ctx.W >= 1280
        ? 584
        : ctx.W >= 900
          ? 496
          : portrait
            ? Math.min(ctx.W >= 600 ? 480 : 372, ctx.W - 2 * ctx.pad)
            : Math.min(416, ctx.W - 2 * ctx.pad);

    let leftLim = ctx.pad;
    let rightLim = ctx.W - ctx.pad;
    let staticBottom = topY;
    for (let i = 0; i < ctx.taken.length; i++) {
      const o = ctx.taken[i];
      if (!o || o.id === 'rail' || o.id === 'mobleft' || o.id === 'br') continue;
      const ow = o.r - o.x, oh = o.b - o.y;
      if (ow <= 2 || oh <= 2) continue;
      if (o.y > topY + 200) continue;
      if (ow > ctx.W * 0.72 && o.y < 84) {
        staticBottom = Math.max(staticBottom, Math.ceil(o.b + 6));
        leftLim = ctx.W; // full-width top row (#ledger.row) occupies top band
      } else {
        const cx = (o.x + o.r) * 0.5;
        if (cx < ctx.W * 0.44 && o.y < topY + 84) {
          leftLim = Math.max(leftLim, Math.ceil(o.r + 10));
          staticBottom = Math.max(staticBottom, Math.ceil(o.b + (portrait ? 6 : 8)));
        } else if (cx > ctx.W * 0.56) {
          rightLim = Math.min(rightLim, Math.floor(o.x - 10));
          if (o.y < topY + 84) staticBottom = Math.max(staticBottom, Math.ceil(o.b + (portrait ? 6 : 8)));
        }
      }
    }

    const symHalf = Math.min(ctx.W * 0.5 - leftLim, rightLim - ctx.W * 0.5);
    const symMaxW = Math.floor(symHalf * 2);
    const gapSpan = rightLim - leftLim;

    w = Math.min(desiredW, ctx.W - 2 * ctx.pad);
    x = Math.round((ctx.W - w) * 0.5);
    y = topY;

    if (!portrait && ctx.W >= 900) {
      const minTopW = ctx.W >= 1280 ? 476 : 408;
      if (symMaxW >= minTopW) {
        w = Math.min(desiredW, symMaxW);
        x = Math.round((ctx.W - w) * 0.5);
        y = topY;
      } else if (gapSpan >= minTopW) {
        w = Math.min(desiredW, gapSpan);
        x = Math.min(Math.max(Math.round((ctx.W - w) * 0.5), leftLim), rightLim - w);
        y = topY;
      } else {
        y = Math.min(staticBottom, Math.max(topY, Math.round(ctx.H * 0.24)));
      }
    } else {
      const minNarrowTopW = Math.min(desiredW, 308);
      if (symMaxW >= minNarrowTopW) {
        w = Math.min(desiredW, symMaxW);
        x = Math.round((ctx.W - w) * 0.5);
        y = topY;
      } else if (gapSpan >= minNarrowTopW) {
        w = Math.min(desiredW, gapSpan);
        x = Math.min(Math.max(Math.round((ctx.W - w) * 0.5), leftLim), rightLim - w);
        y = topY;
      } else {
        y = Math.min(staticBottom, Math.max(topY, Math.round(ctx.H * 0.22)));
      }
    }

    x = Math.min(Math.max(x, ctx.pad), Math.max(ctx.pad, ctx.W - ctx.pad - w));
    }
    const pinZ = hudZoomOf(el);
    const pinH = (el.offsetHeight || (el.classList.contains('cruise-folded') ? 36 : (el.classList.contains('controls-only') ? 92 : 72))) * pinZ;
    for (let i = 0; i < ctx.taken.length; i++) {
      const o = ctx.taken[i];
      if (!o || o.id === 'rail' || o.id === 'mobleft' || o.id === 'br') continue;
      const ox = Math.min(x + w, o.r) - Math.max(x, o.x);
      const oy = Math.min(y + pinH, o.b) - Math.max(y, o.y);
      if (ox > 2 && oy > 2) y = Math.max(y, Math.ceil(o.b + 10));
    }
    p._pinKey = pinKey;
    p._pinW = w;
    p._pinX = x;
    p._pinY = y;
    p._expH = 0;
    return { x, y, w, mobCompact };
  };

  L.solve = (dt, ctx) => {
    const taken = ctx.taken.slice();
    const frameZ = hudZoomOf((pieces[0] && pieces[0].el) || (typeof document !== 'undefined' && document.getElementById('hud')));
    // the order pieces claim their places in: #fishbar always claims its top-center pin first
    const rankOf = (p) => (p.el && p.el.id === 'fishbar') ? -10 : (p.rank ? p.rank() : 0);
    const order = [...pieces].sort((a, b) => rankOf(a) - rankOf(b));
    const inside = (r) => r.x >= ctx.pad - 0.5 && r.y >= ctx.pad - 0.5 && r.r <= ctx.W - ctx.pad + 0.5 && r.b <= ctx.H - ctx.pad + 0.5;
    const mobileCrowded = ctx.W <= 760 || ctx.H <= 500 || taken.some((r) => r.id === 'mobleft' || r.id === 'br');
    const bottomCritical = new Set(['bc', 'br']);
    const gapFor = (id, kind) => {
      if (!mobileCrowded) return kind === 'crit' ? 6 : kind === 'soft' ? 0 : 5;
      if (bottomCritical.has(id)) return kind === 'soft' ? 1 : 8;
      return kind === 'crit' ? 7 : kind === 'soft' ? 0 : 6;
    };
    for (const p of order) {
      const el = p.el;
      if (el.id === 'fight') { p.cur = -1; p.rect = null; continue; }
      if (el.id === 'fishbar') {
        const hudEl = el.parentElement;
        const suppressed = !el.isConnected || el.classList.contains('hidden')
          || !!(hudEl && (hudEl.classList.contains('revealing') || hudEl.classList.contains('modal-open')));
        const active = !p.when || p.when();
        if (suppressed || !active) {
          p.cur = -1;
          p.rect = null;
          continue;
        }
        const pin = resolvePinnedFishbar(p, el, ctx);
        if (el._w !== pin.w || p.x !== pin.x || p.y !== pin.y) {
          applyHudPos(el, pin.x, pin.y, pin.w, frameZ);
          el._w = pin.w;
          p.x = pin.x;
          p.y = pin.y;
        }
        const pinZ = frameZ;
        el.classList.remove('ghost');
        const expanded = el.classList.contains('fh-expanded');
        const controlsOnly = el.classList.contains('controls-only');
        const visH = (el.offsetHeight || 0) * pinZ;
        const h = visH > 2 ? visH : ((expanded || controlsOnly) ? (p._expH || 220) : (pin.mobCompact ? 68 : 85));
        if (expanded || controlsOnly) p._expH = h;
        else p._expH = 0;
        const r = rect(pin.x, pin.y, pin.w, h);
        r.id = 'fishbar';
        p.cur = 0;
        p.badT = p.betterT = 0;
        p.rect = r;
        taken.push(r);
        continue;
      }
      if ((p.when && !p.when()) || el.classList.contains('hidden') || !el.isConnected) {
        p.cur = -1;
        p.rect = null;
        continue;
      }
      if (p.fit) p.fit(ctx, el, taken);
      const z = frameZ;
      const w = el.offsetWidth * z, h = el.offsetHeight * z;
      if (w < 2 || h < 2) { p.rect = null; continue; }
      const manualPos = p.manual ? p.manual(ctx, el, taken) : null;
      const manualRect = manualPos ? (() => {
        const x = Math.min(Math.max(manualPos.x, ctx.pad), Math.max(ctx.pad, ctx.W - ctx.pad - w));
        const y = Math.min(Math.max(manualPos.y, ctx.pad), Math.max(ctx.pad, ctx.H - ctx.pad - h));
        const r = rect(x, y, w, h);
        r.id = el.id;
        return r;
      })() : null;
      const cand = p.places.map((f) => {
        const q = f(ctx, w, h, taken);
        if (!q) return null;
        const r = rect(q.x, q.y, w, h);
        r.id = el.id;
        return r;
      });
      const hard = (r) => r && inside(r) && !hitsAny(r, taken, gapFor(r.id, 'taken')) && !hitsAny(r, ctx.crit, gapFor(r.id, 'crit'));
      const clean = (r) => hard(r) && !hitsAny(r, ctx.soft, gapFor(r.id, 'soft'));
      if (manualRect && hard(manualRect)) {
        p.cur = -1;
        p.badT = p.betterT = 0;
        p.cands = cand.map((r) => (r ? [Math.round(r.x), Math.round(r.y), Math.round(r.r - r.x), Math.round(r.b - r.y)] : null));
        p.rect = manualRect;
        el.classList.toggle('ghost', hitsAny(manualRect, ctx.crit, 0) || hitsAny(manualRect, ctx.soft, 0));
        manualRect.id = p.el.id;
        if (Math.abs((p.x ?? -1e4) - manualRect.x) > 0.5 || Math.abs((p.y ?? -1e4) - manualRect.y) > 0.5) {
          applyHudPos(el, manualRect.x, manualRect.y, null, frameZ);
          p.x = manualRect.x; p.y = manualRect.y;
        }
        taken.push(manualRect);
        continue;
      }
      // nothing clear anywhere: strongly penalize covering PiP/target (crit) or fixed docks (taken)
      const cost = (r) => {
        if (!r) return Infinity;
        const out = Math.max(0, ctx.pad - r.x) + Math.max(0, ctx.pad - r.y) + Math.max(0, r.r - (ctx.W - ctx.pad)) + Math.max(0, r.b - (ctx.H - ctx.pad));
        const area = (b, k) => { const o = Math.max(0, Math.min(r.r, b.r) - Math.max(r.x, b.x)) * Math.max(0, Math.min(r.b, b.b) - Math.max(r.y, b.y)); return o * k; };
        const kCrit = mobileCrowded && bottomCritical.has(r.id) ? 14 : 10;
        const kTaken = 28;
        const kSoft = mobileCrowded && bottomCritical.has(r.id) ? 2 : 1;
        return out * 5000 + ctx.crit.reduce((a, b) => a + area(b, kCrit), 0) + taken.reduce((a, b) => a + area(b, kTaken), 0) + ctx.soft.reduce((a, b) => a + area(b, kSoft), 0);
      };
      let best = cand.findIndex(clean);
      if (best < 0) best = cand.findIndex(hard);
      if (best < 0) { let bc = Infinity; cand.forEach((r, k) => { const v = cost(r); if (v < bc) { bc = v; best = k; } }); }
      p.why = { clean: cand.map((r) => (r ? clean(r) : null)), hard: cand.map((r) => (r ? hard(r) : null)), costs: cand.map((r) => (r ? Math.round(cost(r)) : null)) };
      if (p.cur < 0 || !cand[p.cur]) { p.cur = best; p.badT = p.betterT = 0; }
      else if (best >= 0 && best !== p.cur) {
        if (!hard(cand[p.cur])) {               // the fish or PiP is under it: get out of the way at once
          p.betterT = 0; p.badT = 0; p.cur = best;
        } else if (best < p.cur) {              // a better place is free: go back once it stays free
          p.badT = 0; p.betterT += dt;
          if (p.betterT > 0.6) { p.cur = best; p.betterT = 0; }
        } else { p.badT = p.betterT = 0; }
      } else { p.badT = p.betterT = 0; }
      if (p.cur < 0) p.cur = 0;
      p.cands = cand.map((r) => (r ? [Math.round(r.x), Math.round(r.y), Math.round(r.r - r.x), Math.round(r.b - r.y), Math.round(cost(r))] : null));
      let r = cand[p.cur] || cand.find(Boolean) || rect(Math.max(ctx.pad, (ctx.W - w) / 2), ctx.H - ctx.pad - h, w, h);
      if (!inside(r)) {
        const x = Math.min(Math.max(r.x, ctx.pad), Math.max(ctx.pad, ctx.W - ctx.pad - w));
        const y = Math.min(Math.max(r.y, ctx.pad), Math.max(ctx.pad, ctx.H - ctx.pad - h));
        r = rect(x, y, w, h);
      }
      p.rect = r;
      el.classList.toggle('ghost', hitsAny(r, ctx.crit, 0));
      r.id = p.el.id;
      if (Math.abs((p.x ?? -1e4) - r.x) > 0.5 || Math.abs((p.y ?? -1e4) - r.y) > 0.5) {
        applyHudPos(el, r.x, r.y, null, frameZ);
        p.x = r.x; p.y = r.y;
      }
      taken.push(r);
    }
    return taken;
  };
  return L;
}
