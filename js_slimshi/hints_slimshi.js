import { controlTokenLabelSlimshi, normalizeControlSchemeSlimshi } from './inputmode_slimshi.js';

/* The hint line, as steps a player can scan: each step is a key (or a touch gesture) and a few
   crisp words grounded in real angling technique. The fuller explanation sentences in TEXT.hints
   appear underneath the first few times a state is seen (and whenever re-enabled in Settings);
   here every chip tells the hand what to do right now and why.
   A step is [keys, words]; keys is a string of tokens split by spaces:
   LMB RMB Wheel Mouse Space F Q E C B V T R H P, or 'hold:LMB' for "hold the left button". */

export const URGENT = new Set(['lureBite', 'land', 'iceLand', 'strikeNow', 'iceFlag', 'lureSnag', 'lureNested', 'liveTake', 'topStrike', 'seaDive', 'seaBottom', 'swung']);

/* SW v27 single-line calm action strip — one glance, no stacked instruction card. */
export const CALM_LINES = {
  zh: {
    taiReady: '按住左键蓄力 · 松手抛投',
    taiWait: '紧盯漂相顿口 · 左键提竿刺鱼',
    taiFight: '按住左键立竿弓鱼 · 红区松手送竿',
    lureReady: '瞄准草边礁石 · 按住左键蓄力抛投',
    lureRetrieve: '按住左键收线 · 右键抽停诱鱼',
    lureLetOut: '线杯已开 · 左键摇轮合线',
    lureBite: '顿口吃重 · 空格刺鱼',
    lureSnag: '轻绷别死拉 · 右键弹抖脱钩',
    lureNested: '拆炸线 · 每答对一卡解开一股',
    fight: '按住左键收线 · 右键扬竿牵鱼',
    seaReady: '左键放铁板下水 · 看左下声呐',
    seaDrop: '看声呐金框鱼层 · 到层点左键',
    seaBottom: '到底了 · 点左键起抽',
    seaJig: '按住左键收线 · 右键抽铁板诱鱼',
    liveReady: '左键放活饵下水',
    liveDrop: '看声呐金框 · 到层点左键',
    liveSoak: '活饵诱鱼中 · 等大鱼吞饵',
    liveNervous: '大鱼逼近 · 稳住别动',
    liveTake: '声呐绿条满格 · 空格刺鱼',
    topReady: '蓄力抛向海鸟水花',
    topRetrieve: '按住左键收线 · 右键抽撞水花',
    topStrike: '炸水吃重 · 空格刺鱼',
    seaDive: '反方向带竿 · 防磨船底',
    raid: '移绿圈罩住鱼 · 左键下抄网',
    land: '鱼已翻白 · 空格抄网起鱼',
    swung: '线竿余量充足 · 直接飞鱼上岸',
    strikeNow: '干脆口 · 左键提竿',
    flyReady: '按住左键后挥 · 拉直瞬间前送',
    flyDrift: '顺流无拖曳 · 吸蝇即扬竿',
    flyPick: '漂完鱼区 · 挑起重新抛投',
    iceDrill: '按住左键摇钻破冰',
    iceReady: '左键开轮放饵入洞 · 看左下冰显',
    iceDrop: '橙线为饵 · 黄红为鱼 · 到层停住',
    iceJig: '轻挑飘落再停顿 · 回波重合即刺',
    iceLand: '空格顺冰洞拎鱼上冰',
    iceFlag: '活饵冰旗弹起 · T 跑过去',
    iceRun: '踏雪跑向竖旗洞口',
    iceHand: '按住左键捯线 · 猛冲立刻松手'
  },
  en: {
    taiReady: 'Hold LMB to load · release to cast',
    taiWait: 'Watch the dip · LMB to strike',
    taiFight: 'Hold LMB to bow · ease off in red',
    lureReady: 'Aim at cover · hold LMB to load',
    lureRetrieve: 'Hold LMB to reel · RMB twitch-pause',
    lureLetOut: 'Bail open · LMB to close',
    lureBite: 'Heavy knock · Space to set',
    lureSnag: 'Steady pull · RMB to pop free',
    lureNested: 'Unpick backlash · each right call clears a strand',
    fight: 'Hold LMB to reel · RMB to pump',
    seaReady: 'LMB drop the jig · watch sonar',
    seaDrop: 'Watch the gold layer · LMB to engage',
    seaBottom: 'Bottom slack · LMB to lift',
    seaJig: 'Hold LMB to reel · RMB to pitch',
    liveReady: 'LMB send live bait down',
    liveDrop: 'Watch sonar layer · LMB to engage',
    liveSoak: 'Live bait soaking · wait for the take',
    liveNervous: 'Predator close · hold still',
    liveTake: 'Green bar full · Space to set',
    topReady: 'Load and cast into bird boils',
    topRetrieve: 'Hold LMB to reel · RMB to chug',
    topStrike: 'Blow-up · Space to set',
    seaDive: 'Lean opposite · stop hull chafe',
    raid: 'Cover the fish · LMB to scoop',
    land: 'On its side · Space to land',
    swung: 'Enough tackle · swing it ashore',
    strikeNow: 'Clean take · LMB to strike',
    flyReady: 'Hold LMB backcast · release as it straightens',
    flyDrift: 'Drag-free drift · lift on the sip',
    flyPick: 'Drift done · pick up and recast',
    iceDrill: 'Hold LMB to crank the auger',
    iceReady: 'LMB drop the jig · watch the flasher',
    iceDrop: 'Orange = jig · red = fish · stop at the mark',
    iceJig: 'Lift, flutter, pause · strike when marks merge',
    iceLand: 'Space · lift through the hole',
    iceFlag: 'Tip-up flag · T to run',
    iceRun: 'Running to the sprung flag',
    iceHand: 'Hold LMB hand-over-hand · ease on the surge'
  }
};

export const HINTS = {
  zh: {
    taiReady: [['hold:LMB', '抬竿蓄势'], ['LMB', '松手荡入窝点'], ['Mouse', '左右瞄准']],
    taiWait: [['', '碎点是蹭线闹窝别提'], ['LMB', '顿口 · 黑漂 · 顶漂再提竿']],
    taiFight: [['hold:LMB', '立竿弓鱼'], ['', '红区松手送竿'], ['Wheel', '力度'], ['A D', '八字溜鱼']],
    lureReady: [['Mouse', '瞄准草边礁石伏击位'], ['hold:LMB', '压竿蓄力'], ['LMB', '松开远投']],
    lureRetrieve: [['hold:LMB', '收线'], ['RMB', '抽停诱鱼'], ['hold:F', '自由飘落跳底'], ['Wheel', '收速控层'], ['C', '水下镜']],
    lureLetOut: [['', '线杯已开 · 饵自由飘落易截口'], ['LMB', '摇轮合线']],
    lureBite: [['Space', '顿口吃重 · 刺鱼！']],
    lureSnag: [['hold:LMB', '轻绷'], ['RMB', '弹抖竿尖'], ['hold:F', '松线冲脱'], ['', '死拉必断线']],
    lureNested: [['LMB', '拆炸线：每答对一卡解开一股']],
    fight: [['hold:LMB', '摇轮收线'], ['RMB', '扬竿牵鱼'], ['A D', '左右控竿'], ['Q E', '泄力']],
    seaReady: [['LMB', '放铁板下水'], ['B', '切铁板/活饵/波爬']],
    seaDrop: [['', '看右侧声呐金框'], ['LMB', '到鱼层点左键']],
    seaBottom: [['LMB', '到底了 · 点左键起抽']],
    seaJig: [['hold:LMB', '收线'], ['RMB', '抽铁板诱鱼'], ['hold:F', '补沉']],
    liveReady: [['LMB', '放活饵下水'], ['B', '换钓组']],
    liveDrop: [['', '看右侧声呐金框'], ['LMB', '到鱼层点左键']],
    liveSoak: [['', '活饵诱鱼中 · 等大鱼吞饵'], ['hold:LMB', '收浅'], ['hold:F', '放深']],
    liveNervous: [['', '大鱼逼近 · 稳住别动！']],
    liveTake: [['', '看声呐绿条满格'], ['Space', '按空格刺鱼！']],
    topReady: [['hold:LMB', '蓄力抛向海鸟水花'], ['B', '换钓组']],
    topRetrieve: [['hold:LMB', '收线'], ['RMB', '抽撞水花']],
    topStrike: [['Space', '炸水吃重 · 按空格刺鱼！']],
    seaDive: [['Mouse', '反方向带竿防磨船底']],
    raid: [['Mouse', '移绿圈罩住无护罩的鱼'], ['LMB', '下长柄抄网']],
    land: [['Space', '鱼已翻白 · 抄网起鱼']],
    swung: [['', '线竿余量充足 · 直接飞鱼上岸']],
    strikeNow: [['LMB', '干脆口 · 提竿！']],
    flyReady: [['hold:LMB', '后挥展线'], ['LMB', '身后拉直瞬间前送'], ['', '空挥放长 · 停手轻落']],
    flyDrift: [['', '顺流无拖曳自然漂'], ['RMB', '往上游翻线防拖漂'], ['LMB', '起水吸蝇即扬竿']],
    flyPick: [['hold:LMB', '漂完鱼区 · 挑起重新抛投']],
    iceDrill: [['hold:LMB', '摇钻破冰'], ['R', '换浅滩/陡坡/深坑']],
    iceReady: [['LMB', '开轮放饵入洞'], ['', '看左侧圆盘闪光探鱼器']],
    iceDrop: [['', '橙线为饵 · 黄红为鱼'], ['LMB', '到鱼层停住或直落水底']],
    iceJig: [['LMB', '轻挑飘落再停顿'], ['RMB', '微颤诱口'], ['hold:F', '放深'], ['', '回波重合 · 弹簧点头即刺']],
    iceLand: [['Space', '顺冰洞拎鱼上冰']],
    iceFlag: [['T', '活饵冰旗弹起！跑过去']],
    iceRun: [['', '踏雪跑向竖旗洞口……']],
    iceHand: [['hold:LMB', '一把把捯线'], ['', '大鱼猛冲立刻松手放线']]
  },
  en: {
    taiReady: [['hold:LMB', 'raise pole'], ['LMB', 'release into swim'], ['Mouse', 'aim']],
    taiWait: [['', 'Ignore tiny nibbles & rubs'], ['LMB', 'strike on crisp drop, sink or lift']],
    taiFight: [['hold:LMB', 'lift to bow'], ['', 'release in red'], ['Wheel', 'force'], ['A D', 'steer opposite']],
    lureReady: [['Mouse', 'aim at cover'], ['hold:LMB', 'load rod'], ['LMB', 'release to cast']],
    lureRetrieve: [['hold:LMB', 'reel'], ['RMB', 'twitch-pause'], ['hold:F', 'free-fall hop'], ['Wheel', 'speed/depth'], ['C', 'lure cam']],
    lureLetOut: [['', 'Bail open · fluttering down draws strikes'], ['LMB', 'close bail']],
    lureBite: [['Space', 'Heavy knock · set the hook!']],
    lureSnag: [['hold:LMB', 'steady pull'], ['RMB', 'pop rod tip'], ['hold:F', 'slack free'], ['', 'yanking snaps line']],
    lureNested: [['LMB', 'unpick backlash: each right call clears a strand']],
    fight: [['hold:LMB', 'reel'], ['RMB', 'pump'], ['A D', 'steer'], ['Q E', 'drag']],
    seaReady: [['LMB', 'open clutch & drop jig'], ['', 'engage at sonar arches'], ['B', 'jig / live / topwater']],
    seaDrop: [['', 'Jig falling free · watch sonar layer'], ['LMB', 'engage']],
    seaBottom: [['LMB', 'Bottom slack! Engage & lift clear of reef']],
    seaJig: [['hold:LMB', 'reel'], ['RMB', 'pitch & flutter'], ['hold:F', 'drop deeper'], ['Wheel', 'speed']],
    liveReady: [['LMB', 'send live bait down'], ['B', 'rig'], ['V', 'next bait']],
    liveDrop: [['', 'Sinker taking live bait down'], ['LMB', 'engage at layer']],
    liveSoak: [['hold:LMB', 'reel up'], ['hold:F', 'let out'], ['', 'watch sonar: big mark rising to bait']],
    liveNervous: [['', 'Bait panicking & tip knocking · predator close, wait!']],
    liveTake: [['', 'Line running! Count two for circle hook'], ['Space', 'engage & set']],
    topReady: [['Mouse', 'aim at diving birds & baitball'], ['hold:LMB', 'load'], ['LMB', 'cast'], ['V', 'popper/pencil'], ['B', 'rig']],
    topRetrieve: [['hold:LMB', 'reel'], ['RMB', 'chug / walk-the-dog'], ['', 'work through white boil']],
    topStrike: [['', 'Surface blow-up! Wait for weight on rod'], ['Space', 'set hard']],
    seaDive: [['Mouse', 'Diving under hull! Lean opposite to stop chafe']],
    raid: [['LMB', 'click a fish to scoop'], ['', 'two steals brings the owner']],
    land: [['Space', 'spent on its side · land it']],
    swung: [['', 'Tackle out-muscles it: swung straight ashore']],
    strikeNow: [['LMB', 'clean take · strike!']],
    flyReady: [['hold:LMB', 'backcast'], ['LMB', 'release as loop straightens'], ['', 'false-cast, stop to land']],
    flyDrift: [['', 'Drag-free natural drift'], ['RMB', 'mend upstream'], ['LMB', 'lift on the sip']],
    flyPick: [['hold:LMB', 'drift finished · pick up & recast']],
    iceDrill: [['hold:LMB', 'crank auger'], ['R', 'flat / drop-off / basin']],
    iceReady: [['LMB', 'drop jig down hole'], ['', 'watch circular flasher']],
    iceDrop: [['', 'Orange = jig · Red = fish'], ['LMB', 'stop at mark or hit bottom']],
    iceJig: [['LMB', 'lift, flutter & pause'], ['RMB', 'shimmy'], ['hold:F', 'deeper'], ['', 'marks merge & spring nods: strike']],
    iceLand: [['Space', 'lift up through the ice']],
    iceFlag: [['T', 'Tip-up flag sprung! Run over']],
    iceRun: [['', 'Running across the ice...']],
    iceHand: [['hold:LMB', 'pull hand over hand'], ['', 'release when it surges']]
  }
};

const wideCap = (txt) => String(txt || '').length > 4 || /[ /.+-]/.test(String(txt || ''));

/* A row of key caps for one step, normalized per active control scheme. */
export function keyCaps(h, keys, lang, scheme = 'kbmouse') {
  if (!keys) return null;
  const resolved = normalizeControlSchemeSlimshi(typeof scheme === 'boolean' ? (scheme ? 'touch' : 'kbmouse') : scheme);
  const out = [];
  const seen = new Set();
  for (const raw of keys.split(' ').filter(Boolean)) {
    const txt = controlTokenLabelSlimshi(raw, lang, resolved);
    if (!txt || seen.has(txt)) continue;
    seen.add(txt);
    out.push(h('kbd', { class: `cap${(resolved === 'touch' || resolved === 'gamepad') ? ' touch' : ''}${wideCap(txt) ? ' wide' : ''}` }, txt));
  }
  return out;
}

/* Steps for a hint key: the structured line if there is one, else the long sentence. */
export function hintSteps(key, lang, fallback, scheme = 'kbmouse') {
  void scheme;
  const s = (HINTS[lang] || HINTS.en)[key];
  if (s) return s;
  return fallback ? [['', fallback]] : null;
}
