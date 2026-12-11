import { SPOTS } from './content_slimshi.js';

export const FORECAST_EVENTS = [
  {
    id: 'reservoir_front',
    spots: ['reservoir'],
    zh: '📉 冷锋降压前夕 · 巨青与翘嘴窗口期',
    en: '📉 Pre-Frontal Drop · Black Carp & Culter Window',
    biteBoost: 1.35,
    featured: ['blackcarp', 'culter', 'bass'],
    lureHintZh: '推荐: 沉水米诺 / 螺蛳',
    lureHintEn: 'Hint: Sinking Minnow / Snail'
  },
  {
    id: 'harbor_current',
    spots: ['harbor', 'coast'],
    zh: '🌊 黑潮暖锋过境 · 蓝鳍金枪饵球狂暴',
    en: '🌊 Kuroshio Warm Front · Bluefin Tuna Frenzy',
    biteBoost: 1.40,
    featured: ['bluefin', 'yellowtail', 'marlin'],
    lureHintZh: '推荐: 重型波扒 / 铁板',
    lureHintEn: 'Hint: Heavy Popper / Jig'
  },
  {
    id: 'stream_hatch',
    spots: ['stream'],
    zh: '🌧️ 山涧蜉蝣羽化潮 · 虹鳟褐鳟浮头抢食',
    en: '🌧️ Mayfly Hatch · Trout Surface Feeding',
    biteBoost: 1.38,
    featured: ['rainbow', 'browntrout', 'char'],
    lureHintZh: '推荐: 干式飞蝇 / 亮片',
    lureHintEn: 'Hint: Dry Fly / Spinner'
  },
  {
    id: 'ice_upwelling',
    spots: ['ice'],
    zh: '❄️ 极寒冰下暖流涌升 · 梭鲈江鳕聚底',
    en: '❄️ Sub-Ice Upwelling · Walleye & Burbot Gather',
    biteBoost: 1.35,
    featured: ['walleye', 'burbot', 'pike'],
    lureHintZh: '推荐: 冰钓亮片 / 活饵',
    lureHintEn: 'Hint: Ice Jig / Live Bait'
  },
  {
    id: 'villa_koi',
    spots: ['villa', 'surge'],
    zh: '🏮 锦鲤夜宴开口潮 · 大物活性飙升',
    en: '🏮 Koi Night Banquet · Giant Activity Spike',
    biteBoost: 1.32,
    featured: ['goldenkoi', 'giant', 'mandarin'],
    lureHintZh: '推荐: 搓饵 / 软虫',
    lureHintEn: 'Hint: Dough Bait / Softbait'
  }
];

export function getGlobalForecast() {
  const epoch2h = Math.floor(Date.now() / 7200000);
  const eventIndex = epoch2h % FORECAST_EVENTS.length;
  const event = FORECAST_EVENTS[eventIndex];
  const nextEpochMs = (epoch2h + 1) * 7200000;
  const remainingMs = nextEpochMs - Date.now();
  
  const h = Math.floor(remainingMs / 3600000);
  const m = Math.floor((remainingMs % 3600000) / 60000);
  const s = Math.floor((remainingMs % 60000) / 1000);
  const countdown = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  
  return {
    ...event,
    countdown,
    remainingMs
  };
}

export function renderForecastBanner(zh) {
  const forecast = getGlobalForecast();
  return `
    <div class="fida-forecast-banner" style="margin: 8px 0; padding: 10px 12px; border-radius: 12px; background: linear-gradient(135deg, #1a2a3a, #111a24); border: 1px solid rgba(226, 194, 128, 0.3); box-shadow: 0 4px 12px rgba(0,0,0,0.2);">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
        <div style="font-size: 13px; font-weight: 700; color: #f4dca0;">📡 ${zh ? '全服实时鱼情播报 · 黄金开口窗口' : 'Global Live Bite Forecast'}</div>
        <div style="font-size: 12px; font-family: monospace; color: #8ab4f8; background: rgba(0,0,0,0.4); padding: 2px 6px; border-radius: 4px;">${zh ? '剩余' : 'Ends in'} ${forecast.countdown}</div>
      </div>
      <div style="font-size: 14px; font-weight: 600; color: #fff; margin-bottom: 4px;">${zh ? forecast.zh : forecast.en}</div>
      <div style="font-size: 12px; color: #a0b4c8; display: flex; justify-content: space-between;">
        <span>${zh ? forecast.lureHintZh : forecast.lureHintEn}</span>
        <span style="color: #f2a622; font-weight: 600;">Bite Rate +${Math.round((forecast.biteBoost - 1) * 100)}%</span>
      </div>
    </div>
  `;
}
