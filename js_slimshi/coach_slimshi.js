/* First-time interactive fishing encyclopedia & coach, one per method.
   Each step teaches both WHAT the hand does and WHY real-world anglers fish that way
   (reading float drops vs line-rubbing nibbles, lure twitch-pause & free-fall strikes,
   offshore jigging / circle-hook live bait / bird-boil popping, drag-free fly mending,
   and ice-flasher mark convergence), advancing as soon as the player performs it.
   Every tutorial can be skipped, and replayed any time from Settings.

   A step: { zh, en, whyZh, whyEn, keys, target, done(ctx) -> bool, auto (seconds),
             enter(ctx) (once, when the step starts), lost (states that send it back to step 0) }
   target: a CSS selector of a HUD element, or 'pip' for the picture-in-picture circle. */

import { keyCaps } from './hints_slimshi.js';

const inFight = (c) => c.st === 'fight';
const spent = (c) => !!(c.m.fight && (c.m.fight.canLand || c.m.fight.stamina < 0.4));
const landed = (c) => ['landing', 'reveal', 'netting', 'tipland'].includes(c.st) || c.g.state === 'reveal';
// a first-timer gets a fish soon: the wait for a bite is capped while the step asks for one
const soon = (sec) => (c) => { if (c.m && c.m.nextBiteIn > sec) c.m.nextBiteIn = sec; if (c.m && c.m.nextFollow > sec) c.m.nextFollow = sec; };

const FIGHT_POLE = {
  zh: '中鱼了！手竿没有绕线轮，全靠整根竿子弯成满弓护线：按住左键立竿，顶部拉力条进红区就立刻松手送竿，鼠标往鱼逃跑的反方向横压！',
  en: 'Fish on! A fixed pole has no reel drag—its bend protects the line: hold to lift, release in the red zone to bow, and steer opposite its run.',
  whyZh: '老钓手秘诀：细线入口好但怕拔河；“八字横压”能迫使鱼掉头，消耗体力最快。',
  whyEn: 'Angler secret: fine line gets more bites—side pressure turns the fish\'s head and tires it twice as fast.'
};
const FIGHT_REEL = {
  zh: '中鱼了！按住左键收线，Q / E 随时微调泄力刹车：顶部拉力条进红区就松手让轮子出线缓冲，鼠标往鱼冲刺的反方向压竿！',
  en: 'Fish on! Hold to reel and tap Q / E to tune drag: ease off in the red so the spool slips smoothly, and lean opposite the fish\'s run.',
  whyZh: '老钓手秘诀：鱼跃出水面洗鳃时务必松手降拉力，死绷硬拉最容易甩脱鱼钩。',
  whyEn: 'Angler secret: whenever a fish jumps and shakes its head, ease off—tight line on a leap throws the hook.'
};
const LAND = {
  zh: '鱼已经翻白没劲、溜到脚边了：按空格起鱼！小鱼直接飞鱼上岸，超过线竿飞鱼上限的大物会自动下抄网。',
  en: 'It is spent on its side at your feet: press Space to land it! Small fish swing straight ashore; heavy ones go into the landing net.',
  whyZh: '老钓手秘诀：没遛翻就强行飞鱼最伤竿线，翻白贴水才是抄鱼黄金时机。',
  whyEn: 'Angler secret: wait until a heavy fish rolls onto its side at the surface before netting.'
};

export const COACH = {
  tai: [
    {
      zh: '台钓第一步抛竿：按住左键抬起手竿，借竿梢弹性松手把双钩荡进前方窝点。',
      en: 'Float fishing begins with the swing cast: hold left click to raise the pole, release to swing the twin-hook rig out.',
      whyZh: '原理：打窝聚鱼后，每一竿抛在同一窝点，雾化饵才能在底部堆成鱼窝。',
      whyEn: 'Why: landing repeatedly on your chummed spot builds a scent bed on the bottom.',
      keys: 'hold:LMB LMB',
      done: (c) => ['settling', 'waiting'].includes(c.st)
    },
    {
      zh: '右侧放大圆窗是浮漂特写。铅坠到底立稳后，记住水面上露出的“钓目”。',
      en: 'The circle on the right magnifies your float. Once the rig settles, note how many painted segments show.',
      whyZh: '原理：鲫鱼嘴轻喜细线小袖钩（粗线大钩会挡口），鲤鱼草鱼劲大则换甜玉米配大钩。',
      whyEn: 'Why: wary crucian inhale effortlessly on fine line and small Sode hooks, while big carp want corn on stout hooks.',
      target: 'pip', auto: 6.5, done: (c) => c.t > 6.5
    },
    {
      zh: '轻微上下碎晃是“点漂”（小鱼啄饵或蹭线），千万别提！等有力一沉（顿口）、整支没入（黑漂）或向上托起（顶漂）立刻点左键刺鱼！',
      en: 'Tiny bobs are nibbles or line rubs—wait! On a crisp drop, a full sink, or an upward lift, click at once to strike!',
      whyZh: '原理：顿口是鱼张嘴吸饵瞬间，顶漂是鲫鱼鳊鱼吸饵后抬头托起了铅坠——抓这三口十拿九稳！',
      whyEn: 'Why: a sharp drop is suction intake; a lift means a crucian or bream tilted up with your bait.',
      keys: 'LMB', target: 'pip', enter: soon(6), done: inFight
    },
    { ...FIGHT_POLE, keys: 'hold:LMB Mouse', target: '#fight', done: spent, lost: ['ready'] },
    { ...LAND, keys: 'Space', target: '#fishbar', done: landed, lost: ['ready'] }
  ],
  lure: [
    {
      zh: '路亚（拟饵猎钓）：鼠标瞄准芦苇边或乱石伏击区，按住左键压弯竿身蓄力，松开抛出假饵。',
      en: 'Lure fishing: aim near reeds or rocky ambush cover, hold left click to load the rod, and release to cast.',
      whyZh: '原理：黑鲈、翘嘴、鳜鱼、黑鱼是纯掠食鱼，不吃素面团，专在障碍边缘伏击活物。',
      whyEn: 'Why: bass, culter, mandarin fish and snakehead ignore grain baits and ambush prey tight to structure.',
      keys: 'Mouse hold:LMB',
      done: (c) => ['retrieve', 'snag', 'nested'].includes(c.st)
    },
    {
      zh: '按住左键收线、松手停顿，点右键抽竿！米诺靠“抽—停”模仿伤鱼，软虫按住 F 自由落底慢跳，波爬贴水面抽撞水花。',
      en: 'Hold to reel, release to pause, and right click to twitch! Twitch-pause minnows, hold F to hop soft plastics on bottom, or chug poppers on top.',
      whyZh: '原理：掠食鱼往往在米诺停顿悬停、或软虫自由飘落（Fall）的瞬间发起致命截杀！',
      whyEn: 'Why: predators commit right on the pause of a minnow or the slack-line free-fall of a soft plastic.',
      keys: 'hold:LMB RMB', target: '#reelbox',
      done: (c) => c.reel > 1.2 && (c.twitch || c.t > 7)
    },
    {
      zh: '调收线速比档位（顶部总舱）：慢速让软虫贴底搜鳜鱼，快速让米诺/亮片走上层诱翘嘴。',
      en: 'Set retrieve speed on the top-center dock: slow crawls bottom rocks for mandarin fish, fast burns upper water for culter.',
      whyZh: '原理：不同猎手住不同水层——鳜鱼贴死石底绝不上浮，翘嘴和黑鱼则盯紧中表层。',
      whyEn: 'Why: match the species\' water column—mandarin hug deep stones while culter hunt near the surface.',
      keys: 'Wheel', target: '#reelbox', auto: 7, done: (c) => c.gearChanged || c.t > 7
    },
    {
      zh: '竿尖突然一顿、鱼线一跳就是截口：第一时间按空格大力扬竿刺穿坚硬鱼颚！',
      en: 'A sharp knock on the tip or jump in the line is a strike: press Space hard to drive the hook home!',
      whyZh: '原理：掠食鱼口腔骨板坚硬，觉察假饵异物感一秒就会吐钩，刺鱼必须果断有力。',
      whyEn: 'Why: predators have bony jaws and spit hard plastic fast—strike promptly with authority.',
      keys: 'Space', target: '#strike', enter: soon(5), done: inFight
    },
    { ...FIGHT_REEL, keys: 'hold:LMB Q E', target: '#fight', done: spent, lost: ['ready'] },
    { ...LAND, keys: 'Space', target: '#fishbar', done: landed, lost: ['ready'] }
  ],
  sea: [
    {
      zh: '远海船钓：点左键拨开鼓轮离合，让重铁板垂直自由下潜。右上探鱼器里每一道弯弧就是真实大鱼！',
      en: 'Offshore sea fishing: click to throw the clutch so the heavy jig drops free. Top right is the sonar—every arch is a real fish!',
      whyZh: '原理：按 B 可随时切换三大海钓法——深层铁板、背钩活饵（走线默数两秒坐稳圆钩）、海鸟饵球水面波爬！',
      whyEn: 'Why: press B any time for 3 sea rigs—vertical jig, circle-hook live bait (count two on the run!), and bird-boil popping.',
      keys: 'LMB', target: '#sonar',
      done: (c) => c.st !== 'ready'
    },
    {
      zh: '盯住探鱼器深度：铁板下潜到鱼群弧线水层（或触底钓石斑真鲷）时，再点左键合上离合！',
      en: 'Watch the sonar depth: when your jig reaches the fish arches (or taps bottom for grouper and sea bream), click to engage!',
      whyZh: '原理：石斑和真鲷贴守 22–85 米深礁，鲣鱼、黄条鰤、金枪鱼则在中上层追逐沙丁鱼饵球。',
      whyEn: 'Why: grouper and sea bream hold on deep reefs (22–85 m), while tuna and amberjack patrol mid-surface baitballs.',
      keys: 'LMB', target: '#sonar',
      done: (c) => ['jig', 'soak', 'retrieve', 'bite', 'fight'].includes(c.st)
    },
    {
      zh: '按住左键收线，配合右键有节奏地抽竿：铁板一窜一飘落闪烁如伤鱼，最能激起深海掠食本能！',
      en: 'Hold to reel while tapping right click in rhythm: a jig darting up and fluttering back flashes like a wounded baitfish.',
      whyZh: '原理：快抽猛落专诱黄条鰤与金枪，慢摇飘落（按 F 补沉）则是带鱼与真鲷最爱的截口瞬间。',
      whyEn: 'Why: fast jerks fire up amberjack and tuna, while fluttering falls trigger hairtail and sea bream.',
      keys: 'hold:LMB RMB', target: '#reelbox', enter: soon(6),
      done: (c) => c.t > 6 || ['bite', 'fight'].includes(c.st)
    },
    {
      zh: '竿头猛然下顿吃重就是深海截口：立刻按空格刺鱼！（若用活饵走线或水面炸水，等竿尖吃重再刺）',
      en: 'The rod tip loads hard—strike with Space! (On live-bait runs or surface blow-ups, wait to feel solid weight first.)',
      whyZh: '原理：深海巨物若往船底死扎，搏鱼时务必把鼠标往反方向压竿，防止主线磨断在船底龙骨上！',
      whyEn: 'Why: if an offshore giant dives under the boat, lean opposite at once so the line never chafes on the hull.',
      keys: 'Space', target: '#strike', enter: soon(4), done: inFight
    },
    { ...FIGHT_REEL, keys: 'hold:LMB Q E', target: '#fight', done: spent, lost: ['ready'] },
    { ...LAND, keys: 'Space', target: '#fishbar', done: landed, lost: ['ready'] }
  ],
  fly: [
    {
      zh: '飞蝇钓抛的是“粗重飞蝇线”而非轻如鸿毛的毛钩：按住左键向后挥竿，让主线在身后空中展开。',
      en: 'In fly fishing you cast the weight of the fly line, not the weightless feather fly: hold left click to swing into your backcast.',
      whyZh: '原理：十点钟后停、两点钟前送——必须给身后线环留出约半秒完全展平的停顿节拍！',
      whyEn: 'Why: crisp 10-to-2 rhythm—pause on the backcast so the loop unrolls straight behind you before driving forward.',
      keys: 'hold:LMB', target: '#flymeter',
      done: (c) => c.st !== 'ready'
    },
    {
      zh: '下方节拍条滑入金黄色区间（身后主线刚好拉直）时松手前送，顺势射出余线；不再按即轻落水面。',
      en: 'Release inside the gold band on the timing bar (just as the line straightens behind you) to shoot more line; stop to let the fly land.',
      whyZh: '原理：松太早会抽响鞭花打结，松太晚线头下坠碰岸；卡准金色节拍才能抛出漂亮窄线环。',
      whyEn: 'Why: releasing in the gold window forms a tight aerodynamic loop that lands the fly softly without spooking trout.',
      keys: 'LMB', target: '#flymeter',
      done: (c) => c.st === 'drift'
    },
    {
      zh: '盯住圆窗里的毛钩顺水漂流。一旦急流冲弯主线提示“快拖了”，立刻点右键往上游翻线（补线）！',
      en: 'Watch your fly ride the current in the inset. When mid-stream flow bellies the line toward drag, right click to mend upstream!',
      whyZh: '原理：真昆虫只会随波逐流；主线一旦拖着毛钩划水加速（拖漂），机警的野生褐鳟虹鳟会瞬间回头拒食！',
      whyEn: 'Why: real insects drift at current speed—if a line belly drags the fly unnaturally, wild trout refuse it on sight.',
      keys: 'RMB', target: 'pip', auto: 9,
      done: (c) => c.mend || c.t > 9
    },
    {
      zh: '水面荡开一圈涟漪、毛钩被鳟鱼探头吸走：立刻点左键抬竿收紧刺鱼！',
      en: 'A dimple ring spreads and your fly vanishes into a rising snout: click promptly to lift and set!',
      whyZh: '原理：鳟鱼发觉羽毛无真虫触感会在半秒内吐钩；溪流细子线娇贵，抬腕轻刺即可，切忌猛抽断线。',
      whyEn: 'Why: trout spit artificial feathers in half a second—a smooth, prompt wrist lift sets the small hook cleanly.',
      keys: 'LMB', target: 'pip', enter: soon(5), done: inFight
    },
    { ...FIGHT_REEL, keys: 'hold:LMB Mouse', target: '#fight', done: spent, lost: ['ready'] },
    { ...LAND, keys: 'Space', target: '#fishbar', done: landed, lost: ['ready'] }
  ],
  ice: [
    {
      zh: '冰钓先破冰开洞：按住左键匀速摇动螺旋冰钻，钻穿厚冰层直到湖水涌出（按 R 可换浅滩/陡坡/深坑）。',
      en: 'Ice fishing begins by cutting a hole: hold left click to crank the hand auger through the ice until water wells up (R moves spots).',
      whyZh: '原理：草滩藏狗鱼河鲈，陡坡聚梭鲈，最深处泥底则是冷水鳕鱼“江鳕”的老巢。',
      whyEn: 'Why: pike prowl weedy flats, walleye patrol drop-offs, and burbot hug the deepest basin floor.',
      keys: 'hold:LMB',
      done: (c) => !['drill', 'augerOut'].includes(c.st)
    },
    {
      zh: '点左键打开冰钓轮放小铁板下沉。看左下圆盘闪光探鱼器：橙色刻度是你的饵，到目标水层再点左键停住（或不点直落水底）。',
      en: 'Click to drop your small jig. On the circular flasher at bottom left, the orange mark is your jig—click again at depth or let it hit bottom.',
      whyZh: '原理：严冬冰下最暖的 4°C 重水沉在湖底，九成冰下鱼群都贴近水底一米内慢游。',
      whyEn: 'Why: dense 4 °C water sits at the bottom under winter ice, so most fish hold within a metre of the bed.',
      keys: 'LMB', target: '#flasher',
      done: (c) => c.st === 'jig'
    },
    {
      zh: '点一下左键轻挑竿尖让饵跳起飘落，然后静止停顿！看探鱼器上黄红色鱼影正慢慢升上来贴近橙色饵线。',
      en: 'Tap left click to lift and flutter the jig, then pause dead still! Watch yellow-red fish marks rise on the flasher to meet your orange line.',
      whyZh: '原理：2.8°C 冰水里鱼新陈代谢极慢——狂抖会把鱼吓退，“挑一下、停三秒”才会在回波重合时诱出轻口！',
      whyEn: 'Why: frigid fish hate frantic jigging—a gentle flutter followed by a steady pause when marks converge seals the bite.',
      keys: 'LMB', target: '#flasher', enter: soon(6),
      done: (c) => c.t > 6 || ['bite', 'fight'].includes(c.st)
    },
    {
      zh: '紧盯竿尖橙色弹簧漂——轻轻一点头（或微微上抬）立刻点左键刺鱼！（远处冰旗弹起可按 T 跑去拉大鱼）',
      en: 'Watch the orange spring bobber on your rod tip—the instant it nods, click to set the hook! (Press T if the tip-up flag pops.)',
      whyZh: '原理：冰下吸饵轻如羽毛，手腕几乎感觉不到，全靠软弹簧梢放大那几毫米的轻点信号。',
      whyEn: 'Why: winter bites are feather-light; the soft spring bobber magnifies tiny inhale dips you would never feel by hand.',
      keys: 'LMB', target: '#flasher', enter: soon(4), done: inFight
    },
    { ...FIGHT_REEL, keys: 'hold:LMB', target: '#fight', done: spent, lost: ['ready', 'jig'] },
    {
      zh: '鱼头已经顺着冰洞浮进亮水里了：按空格一把将它拎上冰面！',
      en: 'Its nose is right up in the ice bore: press Space to lift it onto the ice!',
      keys: 'Space', target: '#fishbar', done: landed, lost: ['ready', 'jig']
    }
  ],
  raid: [
    { zh: '这是别人家的鱼塘。看准一条鱼，点它下网。', en: "Someone else's pond. Pick a fish and click it to net it.", keys: 'LMB', auto: 8, done: (c) => c.t > 8 },
    { zh: '偷两条主人就回来了。雷管能炸，但炸死的鱼没法卖。', en: 'Two steals and the owner is back. Dynamite works, but blasted fish cannot be sold.', auto: 8, done: (c) => c.t > 8 }
  ]
};
const TITLE = {
  tai: ['台钓百科入门', 'Float fishing guide'],
  lure: ['路亚百科入门', 'Lure fishing guide'],
  sea: ['海钓百科入门', 'Offshore sea guide'],
  fly: ['飞蝇百科入门', 'Fly fishing guide'],
  ice: ['冰钓百科入门', 'Ice fishing guide'],
  raid: ['偷鱼', 'The raid']
};

const ACADEMY_IMG = {
  tai: './assets_slimshi/custom_slimshi/academy_tai_float_tuning_slimshi.jpg',
  lure: './assets_slimshi/custom_slimshi/academy_lure_water_columns_slimshi.jpg',
  sea: './assets_slimshi/custom_slimshi/academy_sea_sonar_layers_slimshi.jpg',
  fly: './assets_slimshi/custom_slimshi/academy_fly_loop_cast_slimshi.jpg',
  ice: './assets_slimshi/custom_slimshi/academy_ice_hole_underwater_slimshi.jpg',
  fight: './assets_slimshi/custom_slimshi/academy_pump_and_wind_slimshi.jpg'
};
const ACADEMY_CAPTION = {
  tai: ['调漂与双钩水下状态图解', 'Float tuning & twin-hook rig'],
  lure: ['全水层掠食鱼种分布图解', 'Predator water-column zones'],
  sea: ['深海声呐鱼弧与钓层图解', 'Offshore sonar arches & depths'],
  fly: ['飞蝇空挥窄线环发力节拍', 'Fly-cast loop & release timing'],
  ice: ['冰洞水下温跃层与闪光器回波', 'Under-ice hole & flasher marks'],
  fight: ['扬竿泵鱼与收线搏鱼技法', 'Pump-and-wind fighting technique']
};
const failedImgs = new Set();

function stepDiagramKey(mode, step) {
  if (!step) return null;
  if (step.target === '#fight' || step.target === '#fishbar') return 'fight';
  return ACADEMY_IMG[mode] ? mode : null;
}

/* Rewrite mouse-centric tutorial prose for the live control scheme.
   kbmouse / auto keep the original copy; keyboard / mouse / touch swap the hand verbs. */
const ZH_ADAPT = {
  keyboard: [
    ['按住左键', '按住 J/空格'],
    ['点一下左键', '按一下 J'],
    ['点左键', '按 J'],
    ['点右键', '按 K'],
    ['配合右键', '配合 K'],
    ['把鼠标往', '用 A / D 方向键往'],
    ['鼠标往', 'A / D 方向键往'],
    ['鼠标瞄准', '用 WASD / 方向键瞄准']
  ],
  mouse: [
    ['按空格', '点右下起竿钮或右键']
  ],
  touch: [
    ['按住左键', '按住右侧大键'],
    ['点一下左键', '点一下右侧大键'],
    ['点左键', '点右侧大键'],
    ['点右键', '点副键'],
    ['配合右键', '配合副键'],
    ['把鼠标往', '用左摇杆往'],
    ['鼠标往', '左摇杆往'],
    ['鼠标瞄准', '用左摇杆瞄准'],
    ['按空格', '点金色大键']
  ],
  gamepad: [
    ['按住左键', '按住 RT'],
    ['点一下左键', '按一下 RT'],
    ['点左键', '按 RT'],
    ['点右键', '按 LT'],
    ['配合右键', '配合 LT'],
    ['把鼠标往', '用左摇杆往'],
    ['鼠标往', '左摇杆往'],
    ['鼠标瞄准', '用左摇杆瞄准'],
    ['按空格', '按 A 键'],
    ['按住 F', '按住 B'],
    ['Q / E', 'LB / RB'],
    ['按 T', '按 Y 键']
  ]
};
const EN_ADAPT = {
  keyboard: [
    ['hold left click', 'hold J / Space'],
    ['Hold left click', 'Hold J / Space'],
    ['Tap left click', 'Tap J'],
    ['tapping right click', 'tapping K'],
    ['right click to', 'press K to'],
    ['Right click', 'K'],
    ['right click', 'K'],
    ['left click', 'J'],
    ['click at once', 'press J at once'],
    ['click promptly', 'press J promptly'],
    ['click to throw', 'press J to throw'],
    ['click to engage', 'press J to engage'],
    ['click to drop', 'press J to drop'],
    ['click again', 'press J again'],
    ['click to set', 'press J to set'],
    ['Click to', 'Press J to'],
    ['click to', 'press J to'],
    ['click it', 'press J']
  ],
  mouse: [
    ['strike with Space', 'strike with the land button or right-click'],
    ['press Space', 'tap the bottom-right land button or right-click'],
    ['Press Space', 'Tap the bottom-right land button or right-click']
  ],
  touch: [
    ['hold left click', 'hold the big right button'],
    ['Hold left click', 'Hold the big right button'],
    ['Tap left click', 'Tap the big right button'],
    ['tapping right click', 'tapping the aux button'],
    ['right click to', 'tap the aux button to'],
    ['Right click', 'The aux button'],
    ['right click', 'the aux button'],
    ['left click', 'the big right button'],
    ['strike with Space', 'strike with the gold key'],
    ['press Space', 'tap the gold key'],
    ['Press Space', 'Tap the gold key'],
    ['click at once', 'tap the big right button at once'],
    ['click promptly', 'tap the big right button promptly'],
    ['click to throw', 'tap the big right button to throw'],
    ['click to engage', 'tap the big right button to engage'],
    ['click to drop', 'tap the big right button to drop'],
    ['click again', 'tap the big right button again'],
    ['click to set', 'tap the big right button to set'],
    ['Click to', 'Tap the big right button to'],
    ['click to', 'tap the big right button to'],
    ['click it', 'tap it']
  ],
  gamepad: [
    ['hold left click', 'hold RT'],
    ['Hold left click', 'Hold RT'],
    ['Tap left click', 'Tap RT'],
    ['tapping right click', 'tapping LT'],
    ['right click to', 'press LT to'],
    ['Right click', 'LT'],
    ['right click', 'LT'],
    ['left click', 'RT'],
    ['strike with Space', 'strike with A'],
    ['press Space', 'press A'],
    ['Press Space', 'Press A'],
    ['click at once', 'press RT at once'],
    ['click promptly', 'press RT promptly'],
    ['click to throw', 'press RT to throw'],
    ['click to engage', 'press RT to engage'],
    ['click to drop', 'press RT to drop'],
    ['click again', 'press RT again'],
    ['click to set', 'press RT to set'],
    ['Click to', 'Press RT to'],
    ['click to', 'press RT to'],
    ['click it', 'press A'],
    ['hold F', 'hold B'],
    ['Hold F', 'Hold B'],
    ['Press T', 'Press Y'],
    ['press T', 'press Y']
  ]
};

function adaptStepCopy(text, scheme, isZh) {
  if (!text || (scheme !== 'keyboard' && scheme !== 'mouse' && scheme !== 'touch' && scheme !== 'gamepad')) return text;
  const pairs = (isZh ? ZH_ADAPT : EN_ADAPT)[scheme];
  if (!pairs) return text;
  let out = String(text);
  for (let i = 0; i < pairs.length; i++) {
    const from = pairs[i][0], to = pairs[i][1];
    if (from && out.indexOf(from) !== -1) out = out.split(from).join(to);
  }
  return out;
}

export function createCoach(h, { game, profile, persist, lang, touch, bus, onChange }) {
  const card = h('div', { id: 'tutor', class: 'paper hidden', role: 'dialog' });
  const ring = h('div', { id: 'coachring', class: 'hidden' });
  const zh = () => lang() !== 'en';
  let mode = null, i = 0, t = 0, okT = 0, entered = false, preloaded = false;
  const ctx = { reel: 0, twitch: false, gearChanged: false, mend: false };
  bus.on('gear', () => { ctx.gearChanged = true; });
  bus.on('cast-grade', (k) => { if (k === 'mend') ctx.mend = true; });

  function resolveCoachScheme() {
    const cm = game && game.controlMode;
    let s = (cm && typeof cm.effectiveScheme === 'function') ? cm.effectiveScheme() : null;
    if (!s && game) s = game.effectiveControlSchemeSlimshi;
    if (!s && profile && profile.settings) {
      const sel = profile.settings.controlScheme;
      if (sel && sel !== 'auto') s = sel;
    }
    if (s === 'keyboard' || s === 'mouse' || s === 'touch' || s === 'kbmouse' || s === 'gamepad') return s;
    return touch() ? 'touch' : 'kbmouse';
  }

  function warmImages() {
    if (preloaded || typeof Image === 'undefined') return;
    preloaded = true;
    for (const url of Object.values(ACADEMY_IMG)) {
      const im = new Image();
      im.decoding = 'async';
      im.onerror = () => failedImgs.add(url);
      im.src = url;
    }
  }

  const C = { card, ring, active: false };
  const steps = () => COACH[mode] || [];
  function end(done) {
    if (mode && done) { profile.tutorial[mode] = true; persist(); }
    C.active = false; mode = null;
    card.classList.add('hidden'); ring.classList.add('hidden');
    onChange && onChange(false);
  }
  function paint() {
    const s = steps()[i];
    if (!s) return end(true);
    const Z = zh();
    const scheme = resolveCoachScheme();
    const why = adaptStepCopy(Z ? s.whyZh : s.whyEn, scheme, Z);
    const winW = typeof window === 'undefined' ? 1280 : window.innerWidth;
    const winH = typeof window === 'undefined' ? 800 : window.innerHeight;
    const showWhy = !!(why && winW >= 460 && winH >= 600);
    const diagKey = stepDiagramKey(mode, s);
    const diagUrl = diagKey ? ACADEMY_IMG[diagKey] : null;
    const showDiag = !!(diagUrl && !failedImgs.has(diagUrl) && winW >= 360 && winH >= 500);
    let figEl = null;
    if (showDiag) {
      const cap = ACADEMY_CAPTION[diagKey];
      const compactH = winH < 680;
      const imgEl = h('img', {
        src: diagUrl,
        alt: cap ? cap[Z ? 0 : 1] : '',
        decoding: 'async',
        style: {
          display: 'block',
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          borderRadius: '5px'
        }
      });
      figEl = h('div', {
        class: 'coach-academy-fig',
        style: {
          position: 'relative',
          width: '100%',
          maxWidth: compactH ? '236px' : '296px',
          aspectRatio: '16 / 9',
          margin: '2px auto 8px',
          borderRadius: '6px',
          overflow: 'hidden',
          background: 'rgba(18, 28, 26, 0.08)',
          border: '1px solid rgba(45, 72, 64, 0.22)',
          boxShadow: '0 2px 8px rgba(12, 20, 18, 0.10)'
        }
      },
      imgEl,
      cap ? h('span', {
        style: {
          position: 'absolute',
          right: '6px',
          bottom: '5px',
          padding: '1px 6px',
          borderRadius: '4px',
          fontSize: '10.5px',
          lineHeight: '1.35',
          letterSpacing: '0.02em',
          color: 'rgba(248, 245, 236, 0.95)',
          background: 'rgba(14, 24, 22, 0.62)',
          backdropFilter: 'blur(3px)',
          pointerEvents: 'none'
        }
      }, cap[Z ? 0 : 1]) : null);
      imgEl.onerror = () => {
        failedImgs.add(diagUrl);
        if (figEl) figEl.style.display = 'none';
      };
    }
    card.innerHTML = '';
    card.append(
      h('div', { class: 'top' },
        h('b', {}, TITLE[mode][Z ? 0 : 1]),
        h('span', { class: 'dots' }, ...steps().map((_, k) => h('i', { class: k < i ? 'done' : k === i ? 'on' : '' })))),
      figEl,
      h('p', {}, adaptStepCopy(Z ? s.zh : s.en, scheme, Z)),
      showWhy ? h('p', { style: { fontSize: '12.5px', lineHeight: '1.48', color: 'var(--ink-3)', margin: '-4px 0 10px', paddingLeft: '8px', borderLeft: '2px solid rgba(45,107,92,.45)' } }, why) : null,
      s.keys ? h('div', { class: 'keys' }, keyCaps(h, s.keys, Z ? 'zh' : 'en', scheme)) : null,
      h('div', { class: 'row' },
        h('button', { class: 'btn ghost-ink small', onclick: () => end(true) }, Z ? '跳过教程' : 'Skip tutorial'),
        s.auto ? h('button', { class: 'btn small', onclick: () => next() }, Z ? '下一步' : 'Next') : h('span', { class: 'wait' }, Z ? '做到这一步就继续' : 'Do it to continue')));
  }
  function next() {
    i++; t = 0; okT = 0; entered = false;
    ctx.reel = 0; ctx.twitch = false; ctx.gearChanged = false; ctx.mend = false;
    card.classList.remove('ok');
    if (i >= steps().length) return end(true);
    paint();
  }
  /* start the tutorial for the method in hand, if it has not been seen (or if forced) */
  C.start = (m, force = false) => {
    if (!COACH[m] || (profile.tutorial[m] && !force)) { if (C.active) end(false); return; }
    warmImages();
    mode = m; i = 0; t = 0; okT = 0; entered = false; C.active = true;
    card.classList.remove('hidden', 'ok');
    paint();
    onChange && onChange(true);
  };
  C.stop = () => { if (C.active) end(false); };
  // what the step is waiting for, for the probe and the dev panel
  C.state = () => ({ mode, i, t, ...ctx, st: game.mode && game.mode.state });
  C.repaint = () => { if (C.active) paint(); };
  bus.on('control-scheme-slimshi', () => C.repaint());
  bus.on('touch-mode', () => C.repaint());

  C.update = (dt, W, H, boxOf) => {
    if (!C.active) return;
    const m = game.mode;
    if (!m || game.modeId !== mode) return end(false);
    const s = steps()[i];
    if (!s) return end(true);
    t += dt;
    const inp = game.input;
    const ks = inp && inp.keys;
    const reeling = !!(inp && inp.down)
      || !!game.mobileDown
      || !!(ks && (ks.has('KeyJ') || ks.has('Enter') || ks.has('NumpadEnter')));
    if (reeling && ['retrieve', 'jig', 'soak'].includes(m.state)) ctx.reel += dt;
    if ((inp && (inp.rightPressed || (ks && ks.has('KeyK')))) || game.injectTwitch) ctx.twitch = true;
    const c = { m, g: game, st: m.state, t, ...ctx };
    if (!entered) { entered = true; s.enter && s.enter(c); }
    if (s.lost && s.lost.includes(m.state) && i > 0) { i = 0; t = 0; entered = false; paint(); return; }
    // a short tick mark before moving on, so the player sees the step was taken
    if (okT > 0) { okT -= dt; if (okT <= 0) next(); }
    else if (s.done(c)) { okT = 0.7; card.classList.add('ok'); }
    // the ring round the thing the step is about (#fight was superseded by top-center #fishbar)
    const ringSel = s.target === '#fight' ? '#fishbar' : s.target;
    const r = ringSel ? boxOf(ringSel) : null;
    if (r && r.w > 4) {
      const pad = s.target === 'pip' ? 6 : 8;
      ring.classList.remove('hidden');
      ring.classList.toggle('round', s.target === 'pip' || s.target === '#flasher');
      Object.assign(ring.style, { left: `${r.x - pad}px`, top: `${r.y - pad}px`, width: `${r.w + pad * 2}px`, height: `${r.h + pad * 2}px` });
    } else ring.classList.add('hidden');
  };
  return C;
}
