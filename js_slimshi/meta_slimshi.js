/* The reasons to come back: three daily tasks with a weekly reward track, a quiet
   achievement loop, and live bait / lost-rod survival hooks. */

import { bus, seeded, clamp, pick } from './core_slimshi.js';
import { profile, save, spotOpen, addXp, checkAchievements } from './profile_slimshi.js';
import { SPECIES, SPOTS, MODES } from './content_slimshi.js';
import { sfx } from './audio_slimshi.js';
import { installBait, updateBait } from './bait_slimshi.js';

const zh = () => profile.settings.lang === 'zh';
const name = (o) => (zh() ? o.zh : o.en);

/* ---------- daily tasks ---------- */

const TEMPLATES = {
  catchN:   { goal: (r) => 4 + Math.floor(r() * 4), zh: (g) => `钓上 ${g} 条鱼`, en: (g) => `Land ${g} fish`, coins: 1500 },
  species:  { goal: () => 1, zh: (g, p) => `在${p.spotZh}钓到一条${p.fishZh}`, en: (g, p) => `Catch a ${p.fishEn} at ${p.spotEn}`, coins: 3000 },
  quality:  { goal: () => 1, zh: () => '钓到一条 Fida 指数 80 以上的鱼', en: () => 'Land a fish with a Fida index of 80+', coins: 2500 },
  heavy:    { goal: () => 1, zh: (g, p) => `钓到一条 ${p.kg} kg 以上的鱼`, en: (g, p) => `Land a fish over ${p.kg} kg`, coins: 2500 },
  mode:     { goal: () => 3, zh: (g, p) => `用${p.modeZh}钓上 ${g} 条`, en: (g, p) => `Land ${g} with ${p.modeEn}`, coins: 2000 },
  reviews:  { goal: () => 10, zh: (g) => `质检 ${g} 条数据`, en: (g) => `Review ${g} data items`, coins: 1200 },
  chum:     { goal: () => 2, zh: (g) => `打 ${g} 次窝`, en: (g) => `Chum the swim ${g} times`, coins: 800 },
  photo:    { goal: () => 1, zh: () => '拍一张照片（P 键）', en: () => 'Take a photo (P)', coins: 800 },
  loops:    { goal: () => 5, zh: (g) => `飞蝇钓甩出 ${g} 个漂亮的线圈`, en: (g) => `Throw ${g} beautiful fly loops`, coins: 1500 },
  tipup:    { goal: () => 1, zh: () => '冰钓：从旗子那边拉上一条鱼', en: () => 'Ice: land a fish from the tip-up', coins: 2500 }
};
const TRACK = [
  { stars: 2, zh: '金币 3000', en: '3,000 coins', give: () => { profile.coins += 3000; } },
  { stars: 4, zh: '窝料 8 袋', en: '8 bags of chum', give: () => { profile.chum += 8; } },
  { stars: 6, zh: '雷管 1 根', en: '1 stick of dynamite', give: () => { profile.dynamite += 1; } },
  { stars: 9, zh: '金币 12000', en: '12,000 coins', give: () => { profile.coins += 12000; } },
  { stars: 12, zh: '飘带飞蝇 + 波爬', en: 'Streamer fly + popper', give: () => { profile.flies = { ...profile.flies, streamer: true }; profile.lures = { ...profile.lures, popper: true }; } }
];

function dayKey(d = new Date()) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
function weekKey(d = new Date()) { const t = new Date(d); t.setDate(t.getDate() - ((t.getDay() + 6) % 7)); return dayKey(t); }

function rollTasks() {
  const day = dayKey();
  const r = seeded(Number(day.replace(/-/g, '')) + (profile.identity || '').length * 7);
  const open = SPOTS.filter((s) => spotOpen(s) && s.id !== 'neighbor');
  const kinds = Object.keys(TEMPLATES).filter((k) => {
    if (k === 'loops') return open.some((s) => s.modes.includes('fly'));
    if (k === 'tipup') return open.some((s) => s.modes.includes('ice'));
    return true;
  });
  const chosen = [];
  while (chosen.length < 3) { const k = kinds[Math.floor(r() * kinds.length)]; if (!chosen.includes(k)) chosen.push(k); }
  return chosen.map((kind) => {
    const t = TEMPLATES[kind];
    const params = {};
    if (kind === 'species') {
      const s = open[Math.floor(r() * open.length)];
      const fish = Object.entries(SPECIES).filter(([, f]) => (f.where[s.id] || 0) >= 4);
      const [id, f] = fish.length ? fish[Math.floor(r() * fish.length)] : ['crucian', SPECIES.crucian];
      Object.assign(params, { spot: s.id, spotZh: s.zh, spotEn: s.en, fish: id, fishZh: f.zh, fishEn: f.en });
    }
    if (kind === 'heavy') params.kg = pick([1, 1.5, 2, 3]);
    if (kind === 'mode') { const m = pick(open.flatMap((s) => s.modes).filter((x) => x !== 'raid')); Object.assign(params, { mode: m, modeZh: MODES[m].zh, modeEn: MODES[m].en }); }
    return { kind, params, goal: t.goal(r), progress: 0, done: false, claimed: false };
  });
}

export function createMeta(game, ui) {
  const M = {};
  // live bait, the bait bucket and rods you can lose: their listeners and the lost-rod animation
  installBait(game, ui);
  M.openGyotaku = () => null;
  M.tour = null;

  function state() {
    if (!profile.tasks || profile.tasks.day !== dayKey() || profile.tasks.list.some((t) => !TEMPLATES[t.kind])) {
      const keep = profile.tasks && profile.tasks.week === weekKey() ? { stars: profile.tasks.stars, track: profile.tasks.track } : { stars: 0, track: [] };
      profile.tasks = { day: dayKey(), week: weekKey(), list: rollTasks(), ...keep };
      save();
    }
    return profile.tasks;
  }
  M.claimable = () => { const s = state(); return s.list.filter((t) => t.done && !t.claimed).length + TRACK.filter((tr, i) => s.stars >= tr.stars && !s.track[i]).length; };
  function bump(kind, test = () => true, by = 1) {
    const s = state();
    for (const t of s.list) {
      if (t.kind !== kind || t.done || !test(t)) continue;
      t.progress = Math.min(t.goal, t.progress + by);
      if (t.progress >= t.goal) {
        t.done = true;
        sfx.chime && sfx.chime();
        bus.emit('toast', (zh() ? '任务完成 · ' : 'Task done · ') + M.taskText(t));
      }
    }
    save();
    bus.emit('tasks-changed');
  }
  M.taskText = (t) => (zh() ? TEMPLATES[t.kind].zh(t.goal, t.params) : TEMPLATES[t.kind].en(t.goal, t.params));

  bus.on('landed', (c) => {
    if (!c || c.kind !== 'fish') return;
    const spot = game.spotDef && game.spotDef.id, mode = game.modeId;
    const st = profile.stats;
    st[`m_${mode}`] = (st[`m_${mode}`] || 0) + 1;
    st[`at_${spot}`] = (st[`at_${spot}`] || 0) + 1;
    if (game.weatherName === 'storm') st.storm = (st.storm || 0) + 1;
    checkAchievements();
    bump('catchN');
    bump('species', (t) => t.params.spot === spot && t.params.fish === c.id);
    bump('quality', () => (c.q || 0) >= 80);
    bump('heavy', (t) => c.weightKg >= t.params.kg);
    bump('mode', (t) => t.params.mode === mode);
  });
  bus.on('review-done', () => bump('reviews'));
  bus.on('chum', () => bump('chum'));
  bus.on('photo', () => { profile.stats.photos = (profile.stats.photos || 0) + 1; checkAchievements(); bump('photo'); });
  bus.on('cast-grade', (g) => { if (g === 'great') bump('loops'); });
  bus.on('tipup-catch', () => { profile.stats.tipups = (profile.stats.tipups || 0) + 1; checkAchievements(); bump('tipup'); });

  /* the task sheet */
  M.open = () => {
    const h = ui.h;
    ui.modal((p, close) => {
      const paint = () => {
        const s = state();
        p.querySelectorAll('.tk-body').forEach((n) => n.remove());
        const body = h('div', { class: 'tk-body' });
        body.append(h('h2', { class: 'brush' }, zh() ? '今日任务' : 'Today'), h('p', { class: 'note' }, zh() ? '每天刷新三条。完成一条得一颗星，星星攒到下面的奖励轨道上，每周一清零。' : 'Three new tasks a day. Each one earns a star; stars fill the reward track below, which resets on Mondays.'));
        for (const t of s.list) {
          const pct = Math.round((t.progress / t.goal) * 100);
          const claim = h('button', { class: `btn ${t.done && !t.claimed ? 'seal' : ''}`, disabled: !t.done || t.claimed ? true : null, onclick: () => {
            t.claimed = true; s.stars += 1; profile.coins += TEMPLATES[t.kind].coins; addXp(40); save(); sfx.coin(); paint(); bus.emit('tasks-changed');
          } }, t.claimed ? (zh() ? '已领' : 'Claimed') : (zh() ? '领取' : 'Claim'));
          body.append(h('div', { class: `tk-card ${t.done ? 'done' : ''}` },
            h('div', { class: 'tk-txt' }, h('b', {}, M.taskText(t)), h('span', {}, `+${TEMPLATES[t.kind].coins.toLocaleString()} ${zh() ? '金币' : 'coins'} · ★1`)),
            h('div', { class: 'tk-bar' }, h('i', { style: { width: `${pct}%` } }), h('em', {}, `${t.progress} / ${t.goal}`)),
            claim,
            t.claimed ? h('div', { class: 'seal-stamp tk-stamp' }, zh() ? '完成' : 'Done') : null));
        }
        // the weekly track
        const max = TRACK[TRACK.length - 1].stars;
        const track = h('div', { class: 'tk-track' }, h('div', { class: 'tk-line' }, h('i', { style: { width: `${clamp(s.stars / max, 0, 1) * 100}%` } })));
        TRACK.forEach((tr, i) => {
          const ready = s.stars >= tr.stars && !s.track[i];
          const node = h('button', { class: `tk-node ${s.track[i] ? 'got' : ready ? 'ready' : ''}`, style: { left: `${(tr.stars / max) * 100}%` }, onclick: () => {
            if (!ready) return; s.track[i] = true; tr.give(); save(); sfx.coin(); sfx.chime && sfx.chime(); paint(); bus.emit('tasks-changed');
          } }, h('b', {}, `★${tr.stars}`), h('span', {}, name(tr)));
          track.append(node);
        });
        body.append(h('div', { class: 'tk-week' }, h('span', {}, zh() ? `本周星星 ★${s.stars}` : `Stars this week ★${s.stars}`)), track);
        p.append(body);
      };
      paint();
    }, { wide: true });
  };

  M.tourList = () => false;
  M.startTour = () => false;
  M.finish = () => false;
  M.quitTour = () => { M.tour = null; return false; };

  M.update = (dt) => {
    updateBait(dt);
  };
  return M;
}
