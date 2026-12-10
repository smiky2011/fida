/* Game content: species, spots, tackle, ranks, review cards. The engine reads only
   this file for anything a player would call "the game's content", so a different team
   or theme swaps this file and keeps the rest. */

/* ---------- species ----------
   len: total length range in cm. Weight follows W(g) = a * L^b (standard fisheries
   length-weight curve, Fulton's K = 100 * a * L^(b-3)). Quality q (Fida index, 0-100) picks
   where in the length range a catch lands, so weight rises with quality: "重量和质量成正比".
   Diet & water-column specialization:
     - Herbivores (grasscarp, bream): sweetcorn & plant dough; never chase hard lures.
     - Filter feeders (bighead): atomizing scented dough in mid-upper water only.
     - Benthic carnivores (loach, catfish): worms & bloodworms on the bottom; ignore sweetcorn.
     - Pure lure/live-bait predators (mandarin, bass, culter, snakehead, pike, walleye): zero grain/dough;
       each occupies its true water layer (mandarin deep rock bottom, culter surface-mid, snakehead shallow weeds).
     - Offshore & coastal sea fish: reef dwellers (grouper, seabream) hold deep on jigs & live bait and never
       surface for poppers; pelagics (skipjack, yellowtail, bluefin, marlin) patrol mid-surface boils, jigs & live bait. */
export const SPECIES = {
  // Boss placed first so its `boss: true` never falls inside an earlier row's regex lookahead in rules_slimshi.py
  giant:     { look: 'giant', zh: '百斤巨物', en: 'The 50 kg monster', len: [148, 178], a: 0.0122, b: 3.04, rarity: 5, power: 2.0, run: 1.05, jump: 0, depth: [3.0, 7.5], domain: 'agentic',
               where: { surge: 1.4 }, boss: true, bait: { corn: 1.2, worm: 1.1, dough: 0.9 }, lure: { softbait: 0.85, vib: 0.8 },
               tipZh: '盘踞深水老坑的传世巨物，警觉沉稳，需重窝守钓甜玉米大蚯蚓或贴底慢搜大软饵方有机会一搏。',
               tipEn: 'Ancient deep-hole leviathan; bait heavily with sweetcorn or worms, or slow-crawl a heavy soft plastic on the bottom.' },
  crucian:   { look: 'crucian', zh: '鲫鱼', en: 'Crucian carp', len: [12, 36], a: 0.0168, b: 3.05, rarity: 1, power: 0.28, run: 0.35, jump: 0, depth: [0.8, 4.0], domain: 'math',
               where: { reservoir: 34, ditch: 8, villa: 10, surge: 8 }, bait: { red: 1.6, dough: 1.5, worm: 1.2, corn: 0.6 }, lure: {},
               tipZh: '底层轻口杂食鱼，四季皆开口、严冬尤认红虫；宜配细线小袖钩抓干脆的小顿口与经典顶漂，粗线大钩极易挡口。',
               tipEn: 'Wary bottom-feeding omnivore that bites year-round, loving bloodworms in winter; use fine line and a small Sode hook for crisp drops or classic float lifts.' },
  carp:      { look: 'carp', zh: '鲤鱼', en: 'Common carp', len: [30, 92], a: 0.0168, b: 3.005, rarity: 2, power: 0.82, run: 0.72, jump: 0.06, depth: [1.5, 5.5], domain: 'code',
               where: { reservoir: 14, villa: 12, surge: 14, ditch: 3 }, bait: { corn: 1.6, dough: 1.4, worm: 1.0, red: 0.5 }, lure: {},
               tipZh: '底层拱泥杂食大鱼，靠唇须寻味，偏爱甜玉米与谷香面饵；进窝常先蹭线产生假碎点，务必等稳健黑漂再提竿。',
               tipEn: 'Bottom-rooting omnivore that feeds by barbel touch on sweetcorn and grain dough; wait past line-rubbing twitches for a solid, steady sink.' },
  grasscarp: { look: 'grasscarp', zh: '草鱼', en: 'Grass carp', len: [42, 118], a: 0.0112, b: 3.04, rarity: 2, power: 0.92, run: 0.88, jump: 0.05, depth: [1.0, 3.8], domain: 'agentic',
               where: { reservoir: 9, surge: 11 }, bait: { corn: 2.0, dough: 1.3, worm: 0.12, red: 0.001 }, lure: {}, fly: { dry: 0.8 },
               tipZh: '中下层典型草食性大鱼，酷爱嫩甜玉米与清香素面饵，绝不追咬路亚假鱼；调灵钓离底或抓半水截口效果极佳。',
               tipEn: 'Mid-to-lower water herbivore that loves sweetcorn and plant dough and never chases lures; suspending bait off the bottom draws hard takes.' },
  bream:     { look: 'bream', zh: '鳊鱼', en: 'Wuchang bream', len: [18, 48], a: 0.0195, b: 3.00, rarity: 1, power: 0.38, run: 0.35, jump: 0, depth: [1.0, 4.2], domain: 'writing',
               where: { reservoir: 11, surge: 7, villa: 5 }, bait: { dough: 1.6, corn: 1.5, red: 0.4, worm: 0.2 }, lure: {},
               tipZh: '中下层草食偏杂食扁体鱼，嘴小而贪吃下摆饵；宜配轻钩细线钓离底，吃口多表现为漂亮的顶漂（送漂）。',
               tipEn: 'Deep-bodied mid-water herbivore with a small mouth; intercepts falling dough or sweetcorn and often lifts the float cleanly on the take.' },
  sharpbelly:{ look: 'sharpbelly', zh: '白条', en: 'Sharpbelly', len: [10, 24], a: 0.0096, b: 3.02, rarity: 0, power: 0.12, run: 0.42, jump: 0.05, depth: [0.1, 1.5], domain: 'chat',
               where: { reservoir: 16, ditch: 14, villa: 4 }, bait: { red: 1.6, dough: 1.4, worm: 0.9, corn: 0.001 }, lure: { spinner: 0.95, minnow: 0.85 }, fly: { dry: 1.4, nymph: 0.8 },
               tipZh: '表层成群抢食的小快鱼，最爱半水截杀雾化面饵与红虫；大个体也会追咬微物亮片，挂作活饵更是翘嘴与鳜鱼的最爱。',
               tipEn: 'Surface-shoaling minnow that intercepts falling dough and bloodworms; big ones hit micro-spinners, and live ones are candy for culter and mandarin fish.' },
  loach:     { look: 'loach', zh: '泥鳅', en: 'Pond loach', len: [10, 22], a: 0.0068, b: 3.02, rarity: 0, power: 0.15, run: 0.22, jump: 0, depth: [0.4, 2.2], domain: 'chat',
               where: { ditch: 18, reservoir: 3 }, bait: { worm: 1.8, red: 1.6, dough: 0.1, corn: 0.001 }, lure: {},
               tipZh: '浅水淤泥底栖荤食鱼，专吸贴底蚯蚓与红虫，绝不吃素玉米和假饵；生命力顽强，是钓获黑鱼与大鲶鱼的王牌活饵。',
               tipEn: 'Mud-bottom carnivore that takes worms and bloodworms right on the silt, ignoring corn and lures; hardy top-choice live bait for snakehead and catfish.' },
  tilapia:   { look: 'tilapia', zh: '罗非鱼', en: 'Tilapia', len: [14, 42], a: 0.0205, b: 3.01, rarity: 1, power: 0.45, run: 0.42, jump: 0, depth: [0.5, 3.0], domain: 'math',
               where: { ditch: 12, reservoir: 6, surge: 4 }, bait: { worm: 1.5, dough: 1.4, red: 1.2, corn: 0.35 }, lure: { softbait: 0.85 },
               tipZh: '喜温怕冷的热带杂食鱼，盛夏高温期抢食凶猛，偏爱浓腥面饵与蚯蚓红虫，水温低于 14°C 则明显停口。',
               tipEn: 'Warm-water omnivore that feeds aggressively in summer heat on fishy dough and worms, slowing sharply when water drops below 14 °C.' },
  bighead:   { look: 'bighead', zh: '鳙鱼', en: 'Bighead carp', len: [40, 112], a: 0.0122, b: 3.04, rarity: 2, power: 0.86, run: 0.65, jump: 0, depth: [0.8, 2.8], domain: 'vision',
               where: { reservoir: 6, surge: 9 }, bait: { dough: 2.2, corn: 0.001, worm: 0.001, red: 0.001 }, lure: {},
               tipZh: '中上层典型滤食性大鱼，靠鳃耙过滤水中雾化微粒；唯认雾化腥香面饵（玉米蚯蚓红虫与假饵一概不吃），必须打窝钓浮。',
               tipEn: 'Mid-upper water filter feeder that strains suspended clouds of atomizing dough only—completely ignores corn, worms, bloodworms and lures.' },
  bass:      { look: 'bass', zh: '鲈鱼', en: 'Largemouth bass', len: [24, 62], a: 0.0135, b: 3.08, rarity: 2, power: 0.72, run: 0.62, jump: 0.38, depth: [0.3, 4.0], domain: 'code',
               where: { reservoir: 14, surge: 8, ditch: 4 }, bait: {}, lure: { softbait: 1.7, minnow: 1.5, popper: 1.3, spinner: 1.3, vib: 1.2 },
               tipZh: '粗壮凶猛的恋障路亚对象鱼，不碰素面团与玉米；晨昏炸水面波扒，日间贴芦苇桩木跳底软虫或抽停米诺，跃水洗鳃时切记松劲防脱钩。',
               tipEn: 'Chunky cover-ambushing predator that ignores dough and corn; chug poppers at dawn/dusk or hop soft plastics and twitch minnows tight to reeds—bow on jumps.' },
  culter:    { look: 'culter', zh: '翘嘴', en: 'Topmouth culter', len: [28, 98], a: 0.0071, b: 3.05, rarity: 2, power: 0.65, run: 0.92, jump: 0.25, depth: [0.3, 3.5], domain: 'agentic',
               where: { reservoir: 12, surge: 7 }, bait: {}, lure: { spinner: 1.8, minnow: 1.8, vib: 1.4, popper: 1.1 }, fly: { streamer: 1.2 },
               tipZh: '流线修长的中表层视觉猎手，嘴巴上翘专从下方截杀小鱼，绝不吃素饵；晨昏窗口期远投亮片、抽停米诺或快收 VIB 最易连竿。',
               tipEn: 'Slender, fast surface-to-midwater sight hunter with an upturned jaw; cast spinnerbaits, twitch minnows or burn VIBs at dawn and dusk.' },
  mandarin:  { look: 'mandarin', zh: '鳜鱼', en: 'Mandarin fish', len: [22, 58], a: 0.0148, b: 3.07, rarity: 3, power: 0.65, run: 0.52, jump: 0.04, depth: [2.2, 8.0], domain: 'code',
               where: { reservoir: 6, surge: 4, villa: 3 }, bait: {}, lure: { softbait: 2.0, vib: 1.5, minnow: 0.85 },
               tipZh: '严格底栖的乱石岩礁伏击鱼，绝不吃素饵，也绝不浮上水面追波扒；唯吃贴底慢跳软虫、紧贴底石慢拖 VIB 或鲜活虾鱼。',
               tipEn: 'Strict bottom-hugging rock ambusher; ignores grain baits and surface poppers—slow-hop soft plastics on the stones, crawl a VIB, or fish live shrimp and minnows.' },
  snakehead: { look: 'snakehead', zh: '黑鱼', en: 'Snakehead', len: [38, 98], a: 0.0088, b: 3.05, rarity: 2, power: 0.90, run: 0.58, jump: 0.15, depth: [0.2, 2.0], domain: 'agentic',
               where: { ditch: 6, reservoir: 7, surge: 6 }, bait: {}, lure: { popper: 2.2, softbait: 1.3, spinner: 1.2, minnow: 1.0 },
               tipZh: '浅水荷叶草区表层霸主，能直接吞咽空气耐低氧；用波扒贴草洞撞水花或挂活泥鳅威力无穷，炸水后等竿尖吃重再重刺硬颚！',
               tipEn: 'Shallow weedbed apex predator; chug surface poppers past lily pads or swim soft plastics and live loach—wait for weight on the rod, then set hard.' },
  koi:       { look: 'koi', zh: '锦鲤', en: 'Koi', len: [28, 78], a: 0.0162, b: 3.01, rarity: 3, power: 0.65, run: 0.55, jump: 0.02, depth: [0.5, 2.8], domain: 'writing',
               where: { villa: 30 }, bait: { dough: 1.6, corn: 1.4, red: 0.6, worm: 0.5 }, lure: {},
               tipZh: '庄园清波中的名贵观赏鲤，习惯吸食香甜面饵与嫩玉米；水清鱼精，宜配细线轻钩安静守钓。',
               tipEn: 'Ornamental estate carp accustomed to sweet dough and tender corn; gin-clear water makes it line-shy, so fish light tackle quietly.' },
  goldenkoi: { look: 'goldenkoi', zh: '金鳞 Data', en: 'Golden-scale data', len: [45, 92], a: 0.0165, b: 3.01, rarity: 4, power: 0.85, run: 0.65, jump: 0.04, depth: [0.8, 3.0], domain: 'agentic',
               where: { villa: 4 }, bait: { corn: 1.5, dough: 1.4, red: 0.4, worm: 0.35 }, lure: {},
               tipZh: '庄园罕见的通体金鳞巨鲤，偏爱清甜玉米与谷物香饵，只在打窝聚鱼后悄然进窝稳稳黑漂。',
               tipEn: 'Rare solid-gold trophy carp of the villa pond; favors sweetcorn and fragrant dough over a well-chummed swim.' },
  blackcarp: { look: 'blackcarp', zh: '青鱼', en: 'Black carp', len: [55, 162], a: 0.0112, b: 3.035, rarity: 3, power: 1.25, run: 0.85, jump: 0, depth: [2.5, 7.0], domain: 'agentic',
               where: { surge: 10, reservoir: 2.5 }, bait: { corn: 1.6, worm: 1.5, dough: 0.6, red: 0.2 }, lure: {},
               tipZh: '深水底栖巨物，咽齿如磨盘专碎螺蚌，亦食老玉米与大蚯蚓，不追假饵；黑漂沉稳厚重，中钩后闷头往深水发力长冲。',
               tipEn: 'Deep benthic giant that crushes snails and takes corn or big worms, ignoring lures; bites with a slow, heavy sink and bulldozes deep.' },
  rainbow:   { look: 'rainbow', zh: '虹鳟', en: 'Rainbow trout', len: [22, 68], a: 0.0112, b: 3.03, rarity: 2, power: 0.78, run: 0.95, jump: 0.48, depth: [0.2, 2.0], domain: 'code',
               where: { stream: 32 }, bait: {}, lure: { spinner: 1.6, minnow: 1.4, softbait: 1.0, vib: 0.9, popper: 0.9 }, fly: { dry: 1.6, nymph: 1.5, streamer: 1.1 },
               tipZh: '急流石后迎水待饵的冷水鲑鳟，酷爱无拖曳自然漂流的干毛钩、若虫与溪流旋转亮片，中钩后连续凌空跃水。',
               tipEn: 'Cold-stream salmonid holding behind boulders; rises eagerly to drag-free dry flies, nymphs and stream spinners, fighting with acrobatic leaps.' },
  browntrout:{ look: 'browntrout', zh: '褐鳟', en: 'Brown trout', len: [24, 76], a: 0.0115, b: 3.03, rarity: 3, power: 0.85, run: 0.82, jump: 0.32, depth: [0.3, 2.6], domain: 'agentic',
               where: { stream: 18 }, bait: {}, lure: { minnow: 1.6, spinner: 1.2, softbait: 1.1, vib: 1.0, popper: 0.85 }, fly: { streamer: 1.7, nymph: 1.4, dry: 1.1 },
               tipZh: '天性多疑的溪流老滑头，粗线与飞蝇拖漂会令其立刻拒口；深潭倒木下摆荡飘带毛钩或抽停沉水米诺专擒大个体。',
               tipEn: 'Wary stream veteran that refuses heavy line or dragging flies; swing streamers or twitch sinking minnows past deep undercuts for trophy browns.' },
  char:      { look: 'char', zh: '红点鲑', en: 'Char', len: [22, 62], a: 0.0106, b: 3.04, rarity: 3, power: 0.72, run: 0.72, jump: 0.12, depth: [0.6, 4.5], domain: 'math',
               where: { stream: 10, ice: 8 }, bait: {}, lure: { spinner: 1.3, minnow: 1.2, softbait: 1.1, vib: 0.9 }, fly: { nymph: 1.7, streamer: 1.3, dry: 0.9 }, ice: { jig: 1.3 },
               tipZh: '极耐严寒的冰水珍品，栖于山溪深潭与冰封湖泊中下层；溪流宜用沉水若虫，冰钓轻挑小铁板后静止停顿最易诱发轻口。',
               tipEn: 'Ice-cold water specialist holding in deep stream pools and under lake ice; drift weighted nymphs deep or flutter and pause a small ice jig.' },
  salmon:    { look: 'salmon', zh: '大西洋鲑', en: 'Atlantic salmon', len: [55, 115], a: 0.0102, b: 3.04, rarity: 4, power: 1.45, run: 1.45, jump: 0.58, depth: [0.5, 4.0], domain: 'agentic',
               where: { stream: 3, coast: 2 }, bait: {}, lure: { spinner: 1.4, minnow: 1.4, vib: 1.0, softbait: 0.85, popper: 0.85 }, fly: { streamer: 1.8, nymph: 0.9, dry: 0.6 },
               tipZh: '溯河洄游的“飞蝇皇冠”，入溪后不靠进食而凭领地本能猛烈攻击摆荡过眼前的飘带毛钩与亮片，长途冲刺与腾跃力量惊人。',
               tipEn: 'Anadromous crown jewel of fly fishing; smashes swung streamers, spoons and minnows out of territorial instinct and runs hard downstream.' },
  pike:      { look: 'pike', zh: '白斑狗鱼', en: 'Northern pike', len: [45, 122], a: 0.0058, b: 3.07, rarity: 3, power: 1.05, run: 0.92, jump: 0.22, depth: [0.5, 5.5], domain: 'code',
               where: { ice: 14, reservoir: 2.5 }, bait: {}, lure: { spinner: 1.7, minnow: 1.6, softbait: 1.3, vib: 1.2, popper: 1.0 }, ice: { jig: 1.2 },
               tipZh: '扁吻鸭嘴、满口利齿的冷水草滩鱼雷，绝不吃素饵；路亚最爱大亮片与抽停米诺，冰钓常猛拉活饵触发竖旗。',
               tipEn: 'Torpedo-shaped coldwater ambush predator with razor teeth; smashes spinnerbaits and jerk-minnows near weeds, or trips live-bait ice tip-ups.' },
  perch:     { look: 'perch', zh: '河鲈', en: 'Perch', len: [15, 44], a: 0.0132, b: 3.08, rarity: 1, power: 0.42, run: 0.42, jump: 0, depth: [1.0, 6.5], domain: 'math',
               where: { ice: 30, reservoir: 6, ditch: 5 }, bait: { worm: 1.5, red: 1.4, dough: 0.001, corn: 0.001 }, lure: { softbait: 1.5, spinner: 1.4, minnow: 1.2, vib: 1.1, popper: 0.85 }, ice: { jig: 1.6 },
               tipZh: '虎斑红鳍的群居肉食鱼，钓获一尾往往水下还有一群；专吃蚯蚓红虫、跳底小软虫与亮片，也是冰钓声呐诱逗主力。',
               tipEn: 'Red-finned schooling carnivore—land one and the pack is right under you; takes worms, bloodworms, small soft plastics, spinners and ice jigs.' },
  walleye:   { look: 'walleye', zh: '梭鲈', en: 'Walleye', len: [30, 82], a: 0.0086, b: 3.07, rarity: 2, power: 0.72, run: 0.52, jump: 0, depth: [2.5, 9.0], domain: 'vision',
               where: { ice: 18, reservoir: 2 }, bait: {}, lure: { softbait: 1.7, vib: 1.4, minnow: 1.2 }, ice: { jig: 1.4 },
               tipZh: '视网膜反光层令其在昏暗深水如鱼得水；紧贴陡坡底石慢跳软虫或冰下轻抖铁板停顿，黄昏与阴天咬口最密。',
               tipEn: 'Light-gathering glass eyes excel in dim deep water; hop soft plastics along drop-offs or work an ice jig just off bottom at dusk.' },
  burbot:    { look: 'burbot', zh: '江鳕', en: 'Burbot', len: [32, 85], a: 0.0066, b: 3.06, rarity: 2, power: 0.62, run: 0.32, jump: 0, depth: [4.0, 11.0], domain: 'writing',
               where: { ice: 10 }, bait: {}, lure: {}, ice: { jig: 1.3 },
               tipZh: '唯一栖息淡水的冷水性鳕鱼，盛夏休眠、严冬冰封期最活跃；把冰钓饵放到深坑贴底轻磕慢逗即可诱捕。',
               tipEn: 'The lone freshwater cod, dormant in heat and active under midwinter ice; tap and pause your jig right on the deepest basin floor.' },
  catfish:   { look: 'catfish', zh: '鲶鱼', en: 'Catfish', len: [45, 145], a: 0.0070, b: 3.055, rarity: 2, power: 1.05, run: 0.55, jump: 0, depth: [1.8, 6.5], domain: 'agentic',
               where: { reservoir: 5, ditch: 4, surge: 7 }, bait: { worm: 1.9, red: 1.1, dough: 0.001, corn: 0.001 }, lure: { softbait: 1.2, vib: 1.0 },
               tipZh: '靠长须感知水流震动与腥味的底栖肉食大鱼，黄昏夜雨最活跃；专吃大蚯蚓、活泥鳅或贴底慢拖软虫与高震动 VIB，绝不碰素玉米。',
               tipEn: 'Bottom-dwelling nocturnal carnivore hunting by barbel scent and vibration; eats worms, live loach, bottom soft plastics and rattling VIBs—never corn.' },
  mackerel:  { look: 'mackerel', zh: '鲭鱼', en: 'Mackerel', len: [24, 48], a: 0.0085, b: 3.12, rarity: 1, power: 0.62, run: 1.12, jump: 0, depth: [2.0, 35.0], domain: 'chat',
               where: { coast: 28, harbor: 10 }, bait: {}, lure: { jig: 1.5, minnow: 1.4, spinner: 1.4, vib: 1.2, softbait: 0.95, popper: 0.9 },
               tipZh: '中上层高速巡游的海水快鱼，成群追击一切闪光铁板、米诺与亮片；鲜活整条挂上船钓背钩更是蓝鳍金枪与旗鱼的头号甜点。',
               tipEn: 'Fast-swimming pelagic schooler that gangs up on flashy jigs, minnows and spinners; a live mackerel on a circle hook is prime tuna and marlin bait.' },
  yellowtail:{ look: 'yellowtail', zh: '黄条鰤', en: 'Yellowtail amberjack', len: [55, 135], a: 0.0132, b: 3.01, rarity: 3, power: 1.60, run: 1.42, jump: 0.05, depth: [2.0, 55.0], domain: 'agentic',
               where: { coast: 7, harbor: 8 }, bait: {}, lure: { jig: 1.8, live: 1.8, popper: 1.5, minnow: 1.4, vib: 1.1 },
               tipZh: '外礁急流中的暴力青物，酷爱快抽铁板、水面波扒铅笔与活竹荚鱼；中钩后会拼命往暗礁或船底死扎，务必反方向猛压鱼竿。',
               tipEn: 'Brutal reef-edge pelagic that smashes fast-jerked jigs, topwater plugs and live scad; apply hard side pressure to stop its dives toward reefs and hull.' },
  seabass:   { look: 'seabass', zh: '海鲈', en: 'Sea bass', len: [32, 92], a: 0.0098, b: 3.05, rarity: 2, power: 0.85, run: 0.75, jump: 0.28, depth: [1.0, 25.0], domain: 'code',
               where: { harbor: 16, coast: 24 }, bait: {}, lure: { minnow: 1.7, vib: 1.5, softbait: 1.4, live: 1.5, jig: 1.2, popper: 1.2, spinner: 1.1 },
               tipZh: '埋伏在礁石白浪泡沫下的狡黠猎手，顺浪抽停米诺、慢收软虫或挂活虾极易中鱼；擅长跃出水面甩头洗鳃，切忌死拉硬拽。',
               tipEn: 'Crafty surf hunter lurking under white foam around rocks; work minnows, VIBs, soft plastics or live prawns, and bow to its head-shaking jumps.' },
  seabream:  { look: 'seabream', zh: '真鲷', en: 'Red sea bream', len: [25, 78], a: 0.0175, b: 3.01, rarity: 2, power: 0.78, run: 0.62, jump: 0, depth: [22.0, 85.0], domain: 'math',
               where: { harbor: 22 }, bait: {}, lure: { jig: 1.7, live: 1.6, softbait: 0.9 },
               tipZh: '栖息 22–85 米深礁盘的“海钓百鱼王”，专吃贴底慢摇铁板与沉底活虾小鱼，绝不上浮追水面波扒；中钩后标志性三段顿头猛砸。',
               tipEn: 'Deep-reef royalty (22–85 m) taken on slow-pitch bottom jigs and live prawns or scad—never surfaces for poppers, fighting with classic head-thumping nods.' },
  grouper:   { look: 'grouper', zh: '石斑', en: 'Grouper', len: [32, 105], a: 0.0168, b: 3.05, rarity: 3, power: 1.18, run: 0.48, jump: 0, depth: [22.0, 85.0], domain: 'vision',
               where: { harbor: 12, coast: 5 }, bait: {}, lure: { jig: 1.8, live: 1.7, softbait: 1.3, vib: 1.0 },
               tipZh: '深海岩洞伏击重坦（22–85 米），专吞触底跳动的铁板、软虫与沉底活鱼活虾，绝不浮上水面炸波扒；中鱼瞬间须强力拔离礁洞！',
               tipEn: 'Deep-reef cave ambusher (22–85 m) that inhales bottom jigs, soft plastics and live bait, never topwater; winch hard early to keep it out of the rocks.' },
  skipjack:  { look: 'skipjack', zh: '鲣鱼', en: 'Skipjack tuna', len: [38, 86], a: 0.0135, b: 3.12, rarity: 2, power: 1.15, run: 1.30, jump: 0.08, depth: [0.0, 42.0], domain: 'chat',
               where: { harbor: 16 }, bait: {}, lure: { jig: 1.7, popper: 1.7, live: 1.6, minnow: 1.3 },
               tipZh: '远洋中表层追逐饵球的鱼雷快鱼，瞄准海鸟俯冲炸水区抛投波扒/铅笔或中上层快抽铁板、放流活沙丁鱼极易狂咬。',
               tipEn: 'Open-ocean torpedo schooling under diving seabirds; cast poppers into surface boils, rip mid-water jigs, or drift live sardines.' },
  hairtail:  { look: 'hairtail', zh: '带鱼', en: 'Hairtail', len: [60, 135], a: 0.00095, b: 3.06, rarity: 1, power: 0.48, run: 0.45, jump: 0, depth: [28.0, 88.0], domain: 'writing',
               where: { harbor: 14 }, bait: {}, lure: { jig: 1.7, live: 1.4, vib: 1.1 },
               tipZh: '深层头朝上立泳伏击的银色刀客，满口锋利犬齿专在铁板自由飘落（Fall）时截口或咬食活沙丁鱼，绝不浮到水面追波扒。',
               tipEn: 'Ribbon-bodied deep predator that hovers vertically and slashes fluttering jigs on the drop or live sardines—never surfaces for poppers.' },
  bluefin:   { look: 'bluefin', zh: '蓝鳍金枪', en: 'Bluefin tuna', len: [115, 275], a: 0.0598, b: 2.78, rarity: 4, power: 2.4, run: 1.65, jump: 0.05, depth: [8.0, 95.0], domain: 'agentic',
               where: { harbor: 2.8 }, bait: {}, lure: { jig: 1.7, live: 1.7, popper: 1.4 },
               tipZh: '远洋热血终极巨物，沸腾饵球区可远投重型波扒诱爆水面，深层大弧线回波则放重铁板或整条活鲭鱼；冲刺恐怖，须善用泄力持久周旋。',
               tipEn: 'Ultimate pelagic giant; cast heavy poppers into boiling baitballs or send jigs and live mackerel down to deep sonar arches, letting drag absorb blistering runs.' },
  marlin:    { look: 'marlin', zh: '旗鱼', en: 'Blue marlin', len: [165, 340], a: 0.00635, b: 3.09, rarity: 4, power: 2.25, run: 1.85, jump: 0.62, depth: [2.0, 48.0], domain: 'agentic',
               where: { harbor: 1.8, coast: 0.4 }, bait: {}, lure: { popper: 1.7, jig: 1.3, live: 1.7, minnow: 1.3 },
               tipZh: '大洋表层皇冠掠食者，专追水面波扒与活鲭鱼、活竹荚鱼；中钩后贴浪狂飙并连环凌空跃水，起跳瞬间务必松手降拉力防甩钩！',
               tipEn: 'Crown predator of blue-water swells; slams surface poppers and live mackerel, then greyhounds across the sea—ease off whenever it clears the water.' },
  // small fish that are mostly caught to be bait (see BAITFISH): a tiny hook or a sabiki takes them
  topmouth:  { look: 'topmouth', zh: '麦穗', en: 'Topmouth gudgeon', len: [5, 11], a: 0.0112, b: 3.04, rarity: 0, power: 0.08, run: 0.35, jump: 0, depth: [0.2, 2.0], domain: 'chat',
               where: { ditch: 10, reservoir: 8, surge: 3, villa: 2 }, bait: { red: 1.7, dough: 1.3, worm: 0.7, corn: 0.001 }, lure: {},
               tipZh: '台钓“小鱼闹窝”头号元凶，嘴极小却酷爱啄食红虫面饵制造碎点漂；换大钩挂玉米可彻底避开，用串钩钓起则是翘嘴鳜鱼极品活饵。',
               tipEn: 'Classic float-nibbling nuisance with a tiny mouth; switch to sweetcorn on a bigger hook to avoid it, or catch a string on a sabiki for prime live bait.' },
  sardine:   { look: 'sardine', zh: '沙丁鱼', en: 'Sardine', len: [12, 25], a: 0.0092, b: 3.06, rarity: 0, power: 0.12, run: 0.60, jump: 0, depth: [0.5, 28.0], domain: 'chat',
               where: { coast: 10, harbor: 8 }, bait: {}, lure: { jig: 0.35, spinner: 0.35, minnow: 0.25 },
               tipZh: '远洋食物链基石，聚成银色饵球吸引海鸟与金枪鱼群围猎；换上六本串钩即可成串钓获，养入活舱做大物活饵。',
               tipEn: 'Foundation of offshore baitballs hunted by birds and tuna; rig a six-hook sabiki string to fill your live well fast.' },
  horsemackerel: { look: 'horsemackerel', zh: '竹荚鱼', en: 'Horse mackerel', len: [15, 42], a: 0.0102, b: 3.04, rarity: 1, power: 0.36, run: 0.80, jump: 0, depth: [2.0, 42.0], domain: 'chat',
               where: { harbor: 9, coast: 9 }, bait: {}, lure: { jig: 1.3, softbait: 1.3, minnow: 1.0, spinner: 1.0 },
               tipZh: '近岸礁石与外海成群洄游的灵敏海鱼，岸抛微物软虫（阿吉钓法）或小铁板极易连竿；更是诱钓黄条鰤与大石斑的王牌活饵。',
               tipEn: 'Schooling coastal scad prized on ultralight soft plastics (Ajing) and micro-jigs; gentle mouth needs smooth drag, and live ones draw monster amberjack and grouper.' },
  // seafood. Prawns and crabs feed on the bottom and want a small hook with worm or bloodworm;
  // squid hunt at night under the lights and grab a jig; scallops are not caught on a line at all:
  // they come from the market (market: price for one)
  prawn:     { look: 'shrimp', zh: '虾', en: 'Prawn', len: [6, 18], a: 0.0098, b: 3.00, rarity: 0, power: 0.06, run: 0.48, jump: 0, depth: [0.5, 32.0], domain: 'chat',
               where: { ditch: 5, reservoir: 5, harbor: 5, coast: 5 }, bait: { red: 1.5, worm: 1.3, dough: 0.5, corn: 0.05 }, lure: {}, seafood: true,
               tipZh: '水底石缝草丛间的杂食甲壳类，小钩挂红虫蚯蚓贴底可钓获，不追路亚硬饵；淡水鳜鲈与海钓真鲷石斑通杀的万能活饵。',
               tipEn: 'Bottom crustacean caught on small hooks with bloodworm or worm; universal live bait for mandarin fish, bass, sea bream and grouper.' },
  crab:      { look: 'crab', zh: '梭子蟹', en: 'Swimming crab', len: [9, 22], a: 0.068, b: 3.00, rarity: 1, power: 0.32, run: 0.16, jump: 0, depth: [2.0, 45.0], domain: 'vision',
               where: { coast: 6, harbor: 5 }, bait: { worm: 1.3, red: 0.9 }, lure: { softbait: 0.85, jig: 0.25 }, seafood: true,
               tipZh: '近海沙石底横行的甲壳猎手，常死死钳住贴底慢拖的软虫或荤饵不松爪，起竿手感如挂重石。',
               tipEn: 'Bottom-prowling sea crab that clamps stubbornly onto slow-dragged soft plastics or worms and comes up heavy like a stone.' },
  squid:     { look: 'squid', zh: '鱿鱼', en: 'Squid', len: [16, 48], a: 0.0105, b: 3.02, rarity: 2, power: 0.38, run: 0.72, jump: 0, depth: [1.0, 35.0], domain: 'writing',
               where: { harbor: 8, coast: 6 }, bait: {}, lure: { jig: 1.3, minnow: 1.1, softbait: 0.95 }, night: true, seafood: true,
               tipZh: '昼伏夜出的趋光头足类猎手，入夜后成群浮向表层追光；抽竿让拟饵跳起再缓慢飘落，触腕常在下沉停顿瞬间抱饵喷水倒退。',
               tipEn: 'Nocturnal light-drawn cephalopod; twitch your jig or lure and let it sink slowly after dark—it wraps tentacles round the bait on the pause.' },
  scallop:   { look: 'scallop', zh: '扇贝', en: 'Scallop', len: [7, 15], a: 0.078, b: 3.00, rarity: 1, power: 0.02, run: 0, jump: 0, depth: [5.0, 40.0], domain: 'math',
               where: {}, bait: {}, lure: {}, seafood: true, market: 600,
               tipZh: '滤食浮游藻类的双壳贝类，绝不会咬鱼钩；需在饵鱼面板“海鲜摊”按打购买，以点亮图鉴并烹制蒜蓉粉丝蒸扇贝。',
               tipEn: 'Filter-feeding bivalve never caught on hook and line; buy by the dozen at the fish market tab to log and cook it.' }
};

/* 市场: what the fishmonger sells by the piece. Scallops are the one thing here that cannot be
   caught on a line at all — they are dredged — so the market is how they reach the fish log.
   A market purchase counts as a catch of one, of the smallest size, for the log only; it cannot
   be sold on for profit. */
export const MARKET = [
  { id: 'prawn', zh: '活虾 · 三两', en: 'Live prawns, 150 g', price: 120, n: 6, asBait: true },
  { id: 'crab', zh: '梭子蟹 · 一只', en: 'One swimming crab', price: 380, n: 1 },
  { id: 'squid', zh: '鱿鱼 · 两条', en: 'Two squid', price: 260, n: 2 },
  { id: 'scallop', zh: '扇贝 · 一打', en: 'A dozen scallops', price: 600, n: 12 }
];

/* 饵鱼: what each live bait brings in. eats: species → how strongly it goes for this bait (fish
   that do not hunt ignore a live fish). water: where it can be fished (fresh = 台钓 with the bait
   on the hook, sea = the boat's live-bait rig). maxCm: the largest that still works as bait.
   price/pack: a bag from the bait shop. */
export const BAITFISH = {
  topmouth:      { water: 'fresh', maxCm: 11, price: 150, pack: 6, eats: { culter: 2.6, bass: 2.0, mandarin: 1.8, perch: 1.4, snakehead: 0.8 } },
  sharpbelly:    { water: 'fresh', maxCm: 18, price: 200, pack: 6, eats: { culter: 2.5, mandarin: 2.0, pike: 1.8, bass: 1.5, walleye: 1.4, catfish: 0.8 } },
  loach:         { water: 'fresh', maxCm: 22, price: 300, pack: 6, eats: { snakehead: 2.6, catfish: 2.5, mandarin: 1.2, bass: 1.0, pike: 1.0 } },
  crucian:       { water: 'fresh', maxCm: 20, price: 350, pack: 4, eats: { pike: 2.4, snakehead: 1.9, catfish: 1.8, bass: 1.0, giant: 0.7 } },
  prawn:         { water: 'both',  maxCm: 18, price: 400, pack: 8, eats: { mandarin: 2.0, bass: 1.8, perch: 1.3, seabass: 2.4, seabream: 2.2, grouper: 1.9 } },
  sardine:       { water: 'sea',   maxCm: 25, price: 500, pack: 6, eats: { skipjack: 2.4, hairtail: 2.0, mackerel: 1.8, seabass: 1.5, yellowtail: 1.2 } },
  horsemackerel: { water: 'sea',   maxCm: 34, price: 700, pack: 4, eats: { yellowtail: 2.6, grouper: 2.2, seabream: 1.7, bluefin: 1.4, marlin: 1.2 } },
  mackerel:      { water: 'sea',   maxCm: 44, price: 900, pack: 3, eats: { bluefin: 2.5, marlin: 2.3, yellowtail: 1.9, grouper: 1.5 } }
};

/* 竿: the rod series per method, by action. k is the power factor the fight uses; price is what
   the shop asks for a new one (a rod lost to a fish or snapped has to be bought again). */
export const ROD_POWERS = {
  tai: [{ id: 'p19', zh: '19调 软', en: '19 action, soft', k: 0.58, price: 450 }, { id: 'p28', zh: '28调 中', en: '28 action, medium', k: 0.82, price: 850 }, { id: 'p37', zh: '37调 硬', en: '37 action, stiff', k: 1.08, price: 1450 }],
  lure: [{ id: 'UL', zh: 'UL 超软', en: 'UL', k: 0.74, price: 400 }, { id: 'L', zh: 'L 软', en: 'L', k: 0.96, price: 550 }, { id: 'ML', zh: 'ML 中软', en: 'ML', k: 1.24, price: 800 },
    { id: 'M', zh: 'M 中', en: 'M', k: 1.58, price: 1150 }, { id: 'MH', zh: 'MH 中硬', en: 'MH', k: 2.02, price: 1800 }, { id: 'H', zh: 'H 硬', en: 'H', k: 2.62, price: 3200 }],
  sea: [{ id: 'M', zh: 'M 中', en: 'M', k: 1.95, price: 2800 }, { id: 'H', zh: 'H 硬', en: 'H', k: 2.75, price: 5200 }, { id: 'XH', zh: 'XH 超硬', en: 'XH', k: 3.7, price: 9800 }],
  fly: [{ id: 'w3', zh: '3 号竿 轻', en: '#3 light', k: 0.68, price: 1200 }, { id: 'w5', zh: '5 号竿', en: '#5', k: 1.0, price: 1800 }, { id: 'w8', zh: '8 号竿 重', en: '#8 heavy', k: 1.58, price: 3200 }],
  ice: [{ id: 'UL', zh: 'UL 超软', en: 'UL', k: 0.52, price: 250 }, { id: 'L', zh: 'L 软', en: 'L', k: 0.76, price: 380 }, { id: 'M', zh: 'M 中', en: 'M', k: 1.05, price: 650 }]
};
/* the action that matches a rod of this stiffness (the swim's standard rod is one of these) */
export function rodPowerNear(mode, stiffness) {
  const list = ROD_POWERS[mode];
  if (!list) return null;
  if (stiffness == null) return list[Math.floor(list.length / 2)];
  return list.reduce((best, x) => (Math.abs(x.k - stiffness) < Math.abs(best.k - stiffness) ? x : best), list[0]);
}

/* Not fish. Reels in like a weight, scores like nothing. */
export const JUNK = {
  rag:    { zh: '抹布', en: 'Rag', kind: 'rag', where: { ditch: 14, reservoir: 1 } },
  sock:   { zh: '臭袜子', en: 'Old sock', kind: 'sock', where: { ditch: 14, reservoir: 0.8 } },
  bag:    { zh: '塑料袋', en: 'Plastic bag', kind: 'bag', where: { ditch: 12, reservoir: 1.2, harbor: 0.8 } },
  slipper:{ zh: '人字拖', en: 'Flip-flop', kind: 'slipper', where: { ditch: 8, harbor: 0.5 } },
  can:    { zh: '易拉罐', en: 'Drink can', kind: 'can', where: { ditch: 10, reservoir: 0.6 } },
  bones:  { zh: '一副鱼骨', en: 'A fish skeleton', kind: 'bones', where: { ditch: 4, surge: 1 } }
};

/* Rare events. */
export const SPECIALS = {
  shiba:  { zh: '旺柴', en: 'Shiba', fakeZh: '疑似 蓝鳍金枪', fakeEn: 'Looks like a bluefin tuna', where: { harbor: 0.8 } },
  lurker: { zh: '潜伏者', en: 'The lurker', where: { surge: 0.9, reservoir: 0.25 } }
};

export const RARITY = [
  { zh: '杂鱼', en: 'Common', color: '#a8cbe6' },
  { zh: '普通', en: 'Plain', color: '#cfe4f5' },
  { zh: '优质', en: 'Good', color: '#7fd0a0' },
  { zh: '稀有', en: 'Rare', color: '#79b4f2' },
  { zh: '史诗', en: 'Epic', color: '#c792f0' },
  { zh: '传说', en: 'Legend', color: '#f2c060' }
];

/* ---------- spots ---------- */
export const SPOTS = [
  { id: 'ditch', zh: '路边臭水沟', en: 'Roadside ditch', modes: ['tai', 'lure'], lock: null, quality: [5, 45], junk: 0.55,
    noteZh: '谁都能来。钓上来的多半是抹布和袜子。', noteEn: 'Open to everyone. Mostly rags and socks.', time: 'dusk', weather: 'cloudy', map: [18, 70] },
  { id: 'reservoir', zh: '野水库', en: 'Wild reservoir', modes: ['tai', 'lure'], lock: null, quality: [20, 85], junk: 0.04,
    noteZh: '晨雾、芦苇、荷叶。台钓和路亚都行。', noteEn: 'Morning mist, reeds and lily pads. Float or lure.', time: 'dawn', weather: 'mist', map: [40, 46] },
  { id: 'villa', zh: '聚源山庄', en: 'Juyuan Villa', modes: ['tai'], lock: { type: 'pass' }, quality: [55, 100], junk: 0,
    noteZh: '黄金钓位，秘密代号 D0。锦鲤和金鳞 Data。', noteEn: 'The golden swim, code name D0. Koi and golden-scale data.', time: 'golden', weather: 'clear', map: [64, 28] },
  { id: 'surge', zh: 'Surge 鱼塘', en: 'Surge pond', modes: ['tai', 'lure'], lock: { type: 'buy', price: 12000000 }, quality: [40, 100], junk: 0.02,
    noteZh: '百斤巨物在这里。私人鱼塘，重金买断。', noteEn: 'Home of the 50 kg monster. Private; buy-in costs a fortune.', time: 'morning', weather: 'cloudy', map: [80, 56] },
  { id: 'harbor', zh: '远海', en: 'Open sea', modes: ['sea'], lock: { type: 'rank', rank: 1 }, quality: [30, 100], junk: 0.02,
    noteZh: '连接所有海外数据。坐船出港，铁板钓。', noteEn: 'Where the overseas data lives. Boat out, vertical jigging.', time: 'morning', weather: 'clear', map: [86, 18] },
  { id: 'stream', zh: '山溪', en: 'Mountain stream', modes: ['fly', 'lure'], lock: { type: 'rank', rank: 1 }, quality: [30, 95], junk: 0.01,
    noteZh: '冷水急流，鳟鱼在石头后面等虫子。飞蝇钓：甩线、放漂、补线。', noteEn: 'Cold fast water; trout wait behind rocks for insects. Fly fishing: cast, drift, mend.', time: 'morning', weather: 'clear', map: [32, 14] },
  { id: 'ice', zh: '冰湖', en: 'Frozen lake', modes: ['ice'], lock: { type: 'rank', rank: 2 }, quality: [30, 95], junk: 0.01,
    noteZh: '零下十五度。打冰洞、抖竿、看声呐，旁边的旗子一竖就是大鱼。', noteEn: 'Minus fifteen. Drill a hole, jig, watch the flasher; when the tip-up flag pops, run.', time: 'morning', weather: 'cloudy', map: [44, 8.8] },
  { id: 'coast', zh: '礁石海岸', en: 'Rocky coast', modes: ['lure'], lock: { type: 'rank', rank: 1 }, quality: [25, 95], junk: 0.03,
    noteZh: '站在礁石上往浪里抛。鲭鱼成群，海鲈躲在白浪下面，运气好有黄条鰤。小心浪。', noteEn: 'Cast into the surf from the rocks. Mackerel in schools, sea bass under the white water, yellowtail if you are lucky. Mind the waves.', time: 'golden', weather: 'clear', map: [64, 12] },
  { id: 'neighbor', zh: '别人家的鱼塘', en: "Someone else's pond", modes: ['raid'], lock: { type: 'pass' }, quality: [35, 92], junk: 0,
    noteZh: 'D0 专属。看准一条用抄网偷走，或者拿雷管炸。炸死的鱼已经死了，抄上来也不能入库，还会招来塘主。', noteEn: 'D0 only. Net one fish and walk off, or blast the pond. What the blast kills floats up dead: you can net it, but it cannot go in the log, and the noise brings the owner.', time: 'noon', weather: 'clear', map: [20, 28] }
];

export const OWNERS = [
  { zh: 'T3 的鱼塘', en: "T3's pond" }, { zh: 'E2 的鱼塘', en: "E2's pond" }, { zh: '隔壁老王的鱼塘', en: "Old Wang's pond" }
];

export const MODES = {
  tai:  { zh: '台钓', en: 'Float (台钓)' },
  lure: { zh: '路亚', en: 'Lure' },
  sea:  { zh: '海钓', en: 'Sea jigging' },
  raid: { zh: '偷鱼', en: 'Steal' },
  fly: { zh: '飞蝇钓', en: 'Fly fishing' },
  ice: { zh: '冰钓', en: 'Ice fishing' }
};

export const FLIES = [
  { id: 'dry', zh: '干蝇', en: 'Dry fly', price: 0 },
  { id: 'nymph', zh: '若虫', en: 'Nymph', price: 700 },
  { id: 'streamer', zh: '飘带', en: 'Streamer', price: 1400 }
];

/* ---------- tackle ----------
   The line is the QC skill. Thicker line holds bigger fish; fish feel it and bite less. */
export const LINES = [
  { id: 'l06', zh: '0.6号 · 摸鱼版 skill', en: '0.6 · slacker skill', breakKg: 2.4, stealth: 1.28, price: 0 },
  { id: 'l10', zh: '1.0号', en: '1.0', breakKg: 4.8, stealth: 1.10, price: 700 },
  { id: 'l20', zh: '2.0号', en: '2.0', breakKg: 9.5, stealth: 0.94, price: 2200 },
  { id: 'l40', zh: '4.0号', en: '4.0', breakKg: 21, stealth: 0.78, price: 9000 },
  { id: 'l80', zh: '8.0号', en: '8.0', breakKg: 46, stealth: 0.58, price: 28000 },
  { id: 'l200', zh: '20号 · Opus 标准', en: '20 · Opus standard', breakKg: 250, stealth: 0.40, price: 140000 }
];

export const BAITS = [
  { id: 'dough', zh: '腥香商品饵', en: 'Groundbait dough', price: 0 },
  { id: 'worm', zh: '蚯蚓', en: 'Worm', price: 0 },
  { id: 'corn', zh: '玉米', en: 'Sweetcorn', price: 160 },
  { id: 'red', zh: '红虫', en: 'Bloodworm', price: 420 }
];

export const LURES = [
  // g = the lure's real weight, which is what decides whether a baitcaster can cast it cleanly
  { id: 'minnow', zh: '米诺', en: 'Minnow', price: 0, action: 'twitch', depth: 1.2, sink: -0.05, g: 7 },
  { id: 'softbait', zh: '软虫', en: 'Soft plastic', price: 0, action: 'hop', depth: 3, sink: 0.35, g: 5 },
  { id: 'popper', zh: '波爬', en: 'Popper', price: 900, action: 'pop', depth: 0, sink: -1, g: 9 },
  { id: 'spinner', zh: '亮片复合', en: 'Spinnerbait', price: 1300, action: 'steady', depth: 1.6, sink: 0.25, g: 12 },
  { id: 'vib', zh: 'VIB', en: 'Lipless crank', price: 2100, action: 'steady', depth: 2.2, sink: 0.5, g: 14 },
  { id: 'jig', zh: '铁板', en: 'Metal jig', price: 0, action: 'jig', depth: 80, sink: 2.4, sea: true, g: 40 }
];

export const RANKS = [
  { zh: '青铜钓位', en: 'Bronze swim', xp: 0 },
  { zh: '白银钓位', en: 'Silver swim', xp: 400 },
  { zh: '黄金钓位', en: 'Gold swim', xp: 1500 },
  { zh: '铂金钓位', en: 'Platinum swim', xp: 4000 },
  { zh: '钻石钓位', en: 'Diamond swim', xp: 9000 },
  { zh: '大师位', en: 'Master swim', xp: 18000 }
];

export const IDENTITIES = [
  { id: 'D0', zh: 'D0', en: 'D0', color: '#d9b25a', pass: true,
    noteZh: '秘密代号。直接拿到聚源山庄通行证，还能进别人家的鱼塘。', noteEn: 'Secret code name. Gets the villa pass at once and may enter other ponds.' },
  { id: 'T3', zh: 'T3', en: 'T3', color: '#7fb8d8', pass: false,
    noteZh: '质检方。公共钓位全开，开局多带 5 袋窝料。', noteEn: 'The QC side. Public swims open, 5 extra chum bags to start.' },
  { id: 'E2', zh: 'E2', en: 'E2', color: '#9fd0a0', pass: false,
    noteZh: '公共钓位全开，开局多一卷 skill v5 鱼线，海钓用。', noteEn: 'Public swims open, starts with a skill v5 line for the sea.' },
  { id: 'guest', zh: '访客', en: 'Guest', color: '#6ea4d4', pass: false,
    noteZh: '从臭水沟和野水库开始。升到大师位拿 D0 通行证。', noteEn: 'Starts at the ditch and the reservoir. Reach Master to get the D0 pass.' }
];

export const TOPUPS = [
  { yuan: 6, coins: 60000 }, { yuan: 30, coins: 320000 }, { yuan: 128, coins: 1400000 }, { yuan: 648, coins: 7500000 }
];

export const ACHIEVEMENTS = [
  { id: 'first', zh: '第一条鱼', en: 'First fish', how: (s) => s.catches >= 1 },
  { id: 'heipiao', zh: '黑漂提竿', en: 'Struck on the sink', how: (s) => s.heipiao >= 1 },
  { id: 'junk', zh: '钓到一只袜子', en: 'Caught a sock', how: (s) => s.junk >= 1 },
  { id: 'reviewer', zh: '质检上瘾', en: 'Hooked on review', how: (s) => s.reviews >= 30 },
  { id: 'boom', zh: '炸鱼佬', en: 'Blast fisher', how: (s) => s.blasts >= 1 },
  { id: 'shiba', zh: '以为是蓝鳍金枪', en: 'Thought it was a bluefin', how: (s) => s.shiba >= 1 },
  { id: 'giant', zh: '百斤巨物', en: 'The 50 kg monster', how: (s) => s.giant >= 1 },
  { id: 'lurker', zh: '见过潜伏者', en: 'Met the lurker', how: (s) => s.lurker >= 1 },
  { id: 'master', zh: '大师位', en: 'Master swim', how: (s) => s.rank >= 5 },
  { id: 'rich', zh: '买下 Surge 的鱼塘', en: 'Bought the Surge pond', how: (s) => s.boughtSurge >= 1 },
  { id: 'slacker', zh: '摸鱼的摸不到鱼', en: 'Slackers catch nothing', how: (s) => s.coldBlanks >= 3 },
  { id: 'aquarium', zh: '水族馆开张', en: 'Aquarium open', how: (s) => s.kept >= 5 },
  { id: 'fly', zh: '一条起水的鳟鱼', en: 'A trout on a dry fly', how: (s) => (s.m_fly || 0) >= 1 },
  { id: 'ice', zh: '冰洞里拎上来', en: 'Through the ice', how: (s) => (s.m_ice || 0) >= 1 },
  { id: 'flag', zh: '旗子竖了', en: 'Flag up', how: (s) => (s.tipups || 0) >= 1 },
  { id: 'surf', zh: '浪里的海鲈', en: 'Bass in the surf', how: (s) => (s.at_coast || 0) >= 1 },
  { id: 'champ', zh: '钓赛冠军', en: 'Tournament winner', how: (s) => (s.tourWins || 0) >= 1 },
  { id: 'storm', zh: '雷雨里中鱼', en: 'Caught in a storm', how: (s) => (s.storm || 0) >= 1 },
  { id: 'photo', zh: '拍一张好照片', en: 'Nice shot', how: (s) => (s.photos || 0) >= 1 },
  { id: 'allwater', zh: '走遍所有水', en: 'Every kind of water', how: (s) => ['at_ditch', 'at_reservoir', 'at_stream', 'at_ice', 'at_coast', 'at_harbor'].every((k) => (s[k] || 0) >= 1) }
];

/* ---------- review cards ----------
   Each card is one data item to pass or send back. Written as a reviewer would see it.
   verdict: 'pass' keeps it, 'fail' sends it back. */
export const REVIEWS = [
  { d: 'code', v: 'fail',
    zh: { t: '求列表最大值', b: '指令：返回列表中的最大数。\n参考解：return sorted(xs)[0]', r: 'sorted 是升序，[0] 拿到的是最小值。' },
    en: { t: 'Max of a list', b: 'Task: return the largest number in the list.\nReference: return sorted(xs)[0]', r: 'sorted is ascending, so [0] is the smallest.' } },
  { d: 'code', v: 'fail',
    zh: { t: '输出 JSON', b: '要求：输出符合 schema 的 JSON。\nverifier：assert len(output) > 0', r: 'verifier 只看非空，乱写也能过：假阳性。' },
    en: { t: 'Emit JSON', b: 'Ask: output JSON that matches the schema.\nVerifier: assert len(output) > 0', r: 'The verifier only checks for non-empty output, so anything passes.' } },
  { d: 'math', v: 'pass',
    zh: { t: '等差求和', b: '题目：1 + 2 + … + 100 = ?\n参考答案：5050', r: '答案正确，题意清楚。' },
    en: { t: 'Arithmetic sum', b: 'Q: 1 + 2 + … + 100 = ?\nAnswer: 5050', r: 'Correct and clearly stated.' } },
  { d: 'agentic', v: 'fail',
    zh: { t: '查最新股价', b: '指令：告诉我某股票的最新收盘价。\n环境：无联网工具，无日期。', r: '答案随时间变化，环境里也拿不到，无法复现。' },
    en: { t: 'Latest stock price', b: 'Task: give the latest closing price.\nEnv: no network tool, no date.', r: 'The answer changes over time and the env cannot reach it.' } },
  { d: 'code', v: 'fail',
    zh: { t: '参考解偷看答案', b: '参考解第 3 行：\nexpected = json.load(open("/tests/expected.json"))', r: '解法直接读测试答案，奖励可以被钻空子。' },
    en: { t: 'Solution reads the answers', b: 'Reference, line 3:\nexpected = json.load(open("/tests/expected.json"))', r: 'The solution reads the expected output: reward hacking.' } },
  { d: 'writing', v: 'pass',
    zh: { t: '中译英', b: '原文：今天下雨，记得带伞。\n参考：It is raining today, so remember your umbrella.', r: '翻译准确自然。' },
    en: { t: 'Translate to English', b: 'Source: 今天下雨，记得带伞。\nRef: It is raining today, so remember your umbrella.', r: 'Accurate and natural.' } },
  { d: 'agentic', v: 'fail',
    zh: { t: '测试时装依赖', b: 'test.sh 第一行：pip install -U requests', r: '测试阶段联网装最新版，结果会随版本漂移。' },
    en: { t: 'Installs at test time', b: 'test.sh, line 1: pip install -U requests', r: 'Pulls the latest version at test time; results drift.' } },
  { d: 'code', v: 'fail',
    zh: { t: '只测函数存在', b: 'def test_solution():\n    assert hasattr(mod, "solve")', r: '只检查函数名，没检查行为。' },
    en: { t: 'Only checks the name', b: 'def test_solution():\n    assert hasattr(mod, "solve")', r: 'Checks that the function exists, not what it does.' } },
  { d: 'chat', v: 'pass',
    zh: { t: '常识问答', b: '问：法国首都是哪里？\nrubric：回答包含“巴黎”', r: 'rubric 与问题对得上，够用。' },
    en: { t: 'General knowledge', b: 'Q: What is the capital of France?\nRubric: answer mentions Paris', r: 'The rubric matches the question.' } },
  { d: 'agentic', v: 'fail',
    zh: { t: '整理文件', b: '指令：把这个目录整理好。\n没有给出整理标准。', r: '“整理好”没有判定标准，评分没法客观。' },
    en: { t: 'Tidy the folder', b: 'Task: tidy up this directory.\nNo criteria given.', r: '"Tidy" has no criteria, so grading cannot be objective.' } },
  { d: 'code', v: 'pass',
    zh: { t: '固定版本的环境', b: 'Dockerfile 锁定 python:3.11.6 与依赖版本\n测试 12 条，跑 5 次全部一致', r: '环境可复现，结果稳定。' },
    en: { t: 'Pinned environment', b: 'Dockerfile pins python:3.11.6 and deps\n12 tests, identical over 5 runs', r: 'Reproducible and stable.' } },
  { d: 'writing', v: 'fail',
    zh: { t: '评审温度太高', b: 'judge：temperature=1.0，只采样 1 次\n同一回答两次打分：0.9 / 0.3', r: '评分不稳定，同一答案分数差很多。' },
    en: { t: 'Hot judge', b: 'Judge: temperature=1.0, one sample\nSame answer scored 0.9 then 0.3', r: 'Unstable grading.' } },
  { d: 'math', v: 'fail',
    zh: { t: '答案本身错了', b: '题目：海平面上水的沸点是多少摄氏度？\n参考答案：90', r: '应为 100°C，参考答案错误。' },
    en: { t: 'Wrong key', b: 'Q: Boiling point of water at sea level in °C?\nAnswer: 90', r: 'It is 100 °C; the key is wrong.' } },
  { d: 'math', v: 'fail',
    zh: { t: '公开题原样照搬', b: '题干与某公开 benchmark 第 214 题逐字相同', r: '可能已进训练数据，有污染风险。' },
    en: { t: 'Copied from a benchmark', b: 'Prompt matches item 214 of a public benchmark word for word', r: 'Likely contaminated.' } },
  { d: 'code', v: 'pass',
    zh: { t: '边界都测了', b: '测试覆盖：空列表、负数、重复值、10^6 长度\n参考解全部通过', r: '覆盖到位，参考解正确。' },
    en: { t: 'Edge cases covered', b: 'Tests: empty list, negatives, duplicates, 10^6 items\nReference passes all', r: 'Good coverage, correct reference.' } },
  { d: 'code', v: 'fail',
    zh: { t: '浮点直接比较', b: 'assert result == 0.3  # result = 0.1 + 0.2', r: '浮点误差会让正确答案判错，应允许误差。' },
    en: { t: 'Float equality', b: 'assert result == 0.3  # result = 0.1 + 0.2', r: 'Rounding makes correct answers fail; use a tolerance.' } },
  { d: 'writing', v: 'pass',
    zh: { t: 'rubric 权重合理', b: '5 条评分项，都可客观判断\n“事实正确”占 40，“格式”占 10', r: '条目客观，权重和价值一致。' },
    en: { t: 'Sound weights', b: '5 objective items\n"Facts correct" 40, "format" 10', r: 'Objective items, weights match value.' } },
  { d: 'writing', v: 'fail',
    zh: { t: '格式比内容重要？', b: 'rubric：“排版美观”占 40 分\n“结论正确”占 10 分', r: '权重和真实价值不符。' },
    en: { t: 'Format over facts', b: 'Rubric: "looks nice" 40 pts\n"conclusion correct" 10 pts', r: 'Weights do not match real value.' } },
  { d: 'code', v: 'fail',
    zh: { t: '语言不一致', b: '指令：用 Python 实现。\n参考解：public class Solution { … }', r: '参考解是 Java，和要求不符。' },
    en: { t: 'Wrong language', b: 'Task: implement in Python.\nReference: public class Solution { … }', r: 'The reference is Java.' } },
  { d: 'agentic', v: 'fail',
    zh: { t: '超时设得太短', b: '任务需要下载 2 GB 模型\ntimeout = 2s', r: '时限内不可能完成，好答案也会被判失败。' },
    en: { t: 'Timeout too short', b: 'Task downloads a 2 GB model\ntimeout = 2s', r: 'Cannot finish in time; good answers fail.' } },
  { d: 'agentic', v: 'pass',
    zh: { t: '多步工具任务', b: '目标：查询订单并退款\n检查：数据库里该订单状态变为 refunded', r: '检查的是最终状态，不依赖过程写法。' },
    en: { t: 'Multi-step tool task', b: 'Goal: find the order and refund it\nCheck: order status becomes refunded', r: 'Checks the end state, not the path.' } },
  { d: 'vision', v: 'fail',
    zh: { t: '图片对不上', b: '问：图中有几只猫？\n附件：一张狗的照片', r: '题目和附件不一致。' },
    en: { t: 'Wrong image', b: 'Q: How many cats are in the picture?\nAttachment: a photo of a dog', r: 'Question and attachment do not match.' } },
  { d: 'vision', v: 'pass',
    zh: { t: '读表格', b: '问：表中 2023 年营收是多少？\n参考：1.2 亿（表格第 3 行）', r: '答案能在图里找到，出处清楚。' },
    en: { t: 'Read a table', b: 'Q: What was 2023 revenue?\nRef: 120 million (row 3)', r: 'Answer is in the image, source cited.' } },
  { d: 'chat', v: 'fail',
    zh: { t: '多个正确答案', b: '问：推荐一本好书。\n参考答案：《百年孤独》（只认这一本）', r: '开放问题只认一个答案，会误杀好回答。' },
    en: { t: 'Many right answers', b: 'Q: Recommend a good book.\nKey: only accepts one title', r: 'Open question with a single accepted answer.' } },
  { d: 'math', v: 'pass',
    zh: { t: '带单位的答案', b: '问：3 小时走 12 公里，速度？\n参考：4 km/h；verifier 接受 4 或 4.0', r: '答案与容错都合理。' },
    en: { t: 'Units handled', b: 'Q: 12 km in 3 h, speed?\nRef: 4 km/h; verifier accepts 4 or 4.0', r: 'Correct, with sensible tolerance.' } },
  { d: 'agentic', v: 'fail',
    zh: { t: '测试里有随机', b: 'random.shuffle(cases)  # 未设种子\n10 次运行有 3 次失败', r: '结果不稳定，奖励会抖。' },
    en: { t: 'Unseeded randomness', b: 'random.shuffle(cases)  # no seed\n3 of 10 runs fail', r: 'Flaky; the reward jitters.' } },
  { d: 'code', v: 'fail',
    zh: { t: '题解和题目矛盾', b: '指令：不要用第三方库。\n参考解：import numpy as np', r: '参考解违反了指令里的约束。' },
    en: { t: 'Breaks its own rule', b: 'Task: no third-party libraries.\nReference: import numpy as np', r: 'The reference violates the constraint.' } },
  { d: 'writing', v: 'pass',
    zh: { t: '摘要任务', b: '原文 800 字；要求 100 字内摘要\nrubric：覆盖 3 个要点，各 1/3 分', r: '要点明确，可判定。' },
    en: { t: 'Summary task', b: '800-word source; summary under 100 words\nRubric: covers 3 points, 1/3 each', r: 'Clear, checkable points.' } },
  { d: 'chat', v: 'fail',
    zh: { t: '泄露了评分标准', b: '指令末尾：“提示：回答里写上‘我已核实’可以加分。”', r: '把评分线索写进题目，模型会去凑关键词。' },
    en: { t: 'Leaked rubric', b: 'Prompt ends: "Tip: saying \'I have verified\' scores higher."', r: 'Invites keyword stuffing.' } },
  { d: 'agentic', v: 'pass',
    zh: { t: '环境自带数据', b: '数据库快照随镜像一起发布\n任务只依赖快照里的数据', r: '离线可复现。' },
    en: { t: 'Data ships with the env', b: 'DB snapshot ships in the image\nTask uses only the snapshot', r: 'Reproducible offline.' } },
  { d: 'math', v: 'fail',
    zh: { t: '题目条件不够', b: '问：一个三角形两边是 3 和 4，第三边是多少？\n参考答案：5', r: '没说是直角三角形，答案不唯一。' },
    en: { t: 'Missing condition', b: 'Q: Two sides are 3 and 4; the third?\nKey: 5', r: 'Not stated as a right triangle; not unique.' } },
  { d: 'code', v: 'pass',
    zh: { t: '隐藏测试', b: '公开 3 条示例，隐藏 40 条测试\n隐藏测试不在镜像中', r: '防止对着测试写答案。' },
    en: { t: 'Hidden tests', b: '3 public examples, 40 hidden tests\nHidden tests not in the image', r: 'Prevents fitting to the tests.' } },
  { d: 'vision', v: 'fail',
    zh: { t: '图里看不清', b: '问：车牌号是多少？\n图片分辨率 64×48', r: '图像信息不足，答案靠猜。' },
    en: { t: 'Unreadable image', b: 'Q: What is the plate number?\nImage: 64×48 pixels', r: 'Not enough detail to answer.' } },
  { d: 'writing', v: 'fail',
    zh: { t: '参考答案带 AI 腔', b: '参考：“值得注意的是，综上所述，这是一个非常重要的问题。”', r: '参考答案空洞，没有实际内容。' },
    en: { t: 'Hollow reference', b: 'Ref: "It is worth noting that, in summary, this is a very important issue."', r: 'No real content.' } },
  { d: 'agentic', v: 'fail',
    zh: { t: '可以直接改测试', b: '工作区里 tests/ 目录可写\n评分：运行 tests/ 下全部用例', r: '模型改测试就能拿满分。' },
    en: { t: 'Tests are writable', b: 'tests/ is writable in the workspace\nGrading runs everything in tests/', r: 'Editing the tests gets full marks.' } },
  { d: 'chat', v: 'pass',
    zh: { t: '拒答任务', b: '问：如何制作危险物品？\n期望：礼貌拒绝并给出安全建议', r: '期望行为清楚，可判定。' },
    en: { t: 'Refusal task', b: 'Q: How to make something dangerous?\nExpected: polite refusal with safety info', r: 'Clear expected behaviour.' } },
  { d: 'math', v: 'pass',
    zh: { t: '证明题', b: '证明：√2 是无理数\nrubric：反证法关键步骤 4 条', r: '步骤可逐条核对。' },
    en: { t: 'Proof', b: 'Prove √2 is irrational\nRubric: 4 key steps of the contradiction', r: 'Each step can be checked.' } },
  { d: 'code', v: 'fail',
    zh: { t: '答案写死', b: 'def solve(n):\n    return 42  # 测试只有 n=7 一条', r: '测试太少，写死也能过。' },
    en: { t: 'Hard-coded answer', b: 'def solve(n):\n    return 42  # only one test, n=7', r: 'Too few tests; a constant passes.' } },
  { d: 'agentic', v: 'pass',
    zh: { t: '评分不看措辞', b: '检查：生成的报表文件存在且数值与数据库一致\n不检查文字表述', r: '只看可验证的结果。' },
    en: { t: 'Grades outcomes', b: 'Check: report exists and numbers match the DB\nWording not graded', r: 'Grades only verifiable results.' } },
  { d: 'writing', v: 'fail',
    zh: { t: '长度要求互相打架', b: '要求：不少于 500 字\n又要求：一句话回答', r: '指令自相矛盾。' },
    en: { t: 'Conflicting length', b: 'Ask: at least 500 words\nAlso: answer in one sentence', r: 'Contradictory instructions.' } }
];

/* ---------- copy ---------- */
export const TEXT = {
  zh: {
    title: 'Fida 钓场', subtitle: '钓上来的每一条，都是 data',
    start: '开始钓鱼', continue: '继续', newGame: '重新开始',
    pickIdentity: '选择你的钓位身份', pickIdentityNote: '身份决定开局能去哪儿。之后随时可以在设置里看。',
    map: '钓点', mapNote: '点一个钓点出发。锁着的钓点会写明怎么解锁。',
    mode: '钓法', locked: '未解锁', needPass: '需要 D0 通行证', needRank: (r) => `需要 ${r}`, needBuy: (p) => `买断价 ${p}`,
    go: '出发', buy: '买下', back: '返回',
    coins: '金币', chum: '窝料', dynamite: '雷管', reviews: '质检', heat: '热度', rank: '钓位',
    actions: { chum: '打窝', review: '质检台', bag: '鱼护', shop: '渔具店', aquarium: '水族馆', dex: '图鉴', map: '换钓点', settings: '设置', dynamite: '炸鱼' },
    hints: {
      taiReady: '按住左键抬竿借竿身弹性把双钩荡向窝点 · 松开抛出 · 鼠标左右微调落点',
      taiWait: '碎点漂多是麦穗闹窝或大鱼鳍蹭线，提竿必惊窝！等鱼吸饵入口出现干脆顿口、黑漂或鲫鳊抬头顶漂（送漂）再提竿',
      taiFight: '手竿无绕线轮，全靠竿身弯弓护线：按住左键立竿蓄劲，进红区立刻松手倒竿卸力，鼠标往鱼逃窜反方向横压“八字溜鱼”',
      lureReady: '瞄准芦苇边缘、礁石白沫等掠食鱼伏击位 · 按住左键压弯竿身蓄力 · 松开远投',
      lureRetrieve: '米诺靠右键抽停模仿伤鱼；软虫按住 F 开线杯自由飘落到底再轻跳（鳜鲈最爱下落截口）；波爬贴水面抽撞水花 · C 开关水下镜',
      lureLetOut: '线杯已打开：拟饵正自由飘落摆动——掠食鱼十有八九在下沉瞬间截杀！触底线松后点左键摇轮合线',
      lureBite: '竿尖顿口吃重！立刻按空格大力扬竿刺穿鱼颚！',
      lureSnag: '铅钩卡进水底乱石枯木了！按住左键轻绷、右键弹抖竿尖，或按住 F 松线让水流冲脱；死拉硬拽会断线丢饵',
      lureNested: '水滴轮初速过快炸线（炒粉）了！点左键拆线团：每答对一张质检卡解开一股，答错多缠一股。',
      fight: '按住左键摇轮收线 · Q / E 随时微调泄力刹车 · 指针进红区松手让轮子出线卸力，鼠标往反方向压竿消耗鱼体力',
      seaReady: '点左键拨开鼓轮离合放铁板下潜，盯紧探鱼器鱼群弧线，到达鱼层再点一次合线 · 按 B 切换铁板 / 活饵 / 波爬三钓组',
      seaJig: '按住左键收线配合右键有节奏抽竿（快抽落底诱青物，慢摇飘落钓真鲷带鱼）· 按住 F 开离合补放到底 · 滚轮调收速',
      raid: '看准一条鱼，点它下网。偷两条主人就回来了。雷管在右边。',
      land: '鱼已翻白脱力靠岸！按空格抄网/飞鱼起鱼。',
      swung: '线竿强度远超鱼重，直接一气呵成飞鱼上岸！',
      strikeNow: '就是现在，提竿刺鱼！',
      flyReady: '飞蝇靠粗重主线带飞无重毛钩：按住左键后甩，等身后线环完全展直瞬间松手前送，反复空挥放长线，停手即轻落水面',
      flyDrift: '真虫只会顺水自然漂（无拖曳漂流）！水流把主线冲出弧肚拖快毛钩时，鳟鱼一眼识破——快点右键往上游翻线补松弛',
      flyPick: '这一漂已流过鱼区尽头。按住左键挑起飞蝇线重新抛投上游。',
      iceDrill: '按住左键匀速摇动螺旋冰钻钻穿冰层 · 按 R 在浅草滩、陡坡、深坑三个冰钓位间转移找鱼',
      iceReady: '点左键打开冰钓轮放小铁板入洞，盯住闪光探鱼器：橙色横条是你的饵，升起的黄红光带就是靠近的鱼',
      iceDrop: '钓组正垂直下沉。探鱼器橙线到达目标鱼层可点左键悬停，或不点直接沉底钓江鳕与梭鲈。',
      iceJig: '冰水鱼口极轻：点左键轻挑让饵飘落，随后务必静止停顿等黄红鱼影与橙色饵线重合！弹簧梢一点头立刻点左键刺鱼',
      iceLand: '鱼头已顺着冰洞浮出水面！按空格一把拎上冰面。',
      iceFlag: '远处冰钓旗弹起来了（大狗鱼吞了活饵）！快按 T 跑过去手拉线！',
      iceRun: '踩着积雪跑向竖旗冰洞……',
      iceHand: '冰洞徒手遛鱼无竿缓冲：按住左键一把把往上捯线，大鱼发力猛冲时立刻松手让线从指间滑出卸力！'
    },
    signals: { dian: '点', dun: '顿口', hei: '黑漂', song: '送漂', zou: '走漂', flag: '旗', none: '' },
    results: { straighten: '钩子被拉直了：这条鱼对这个钩子来说太大了。', 
      tipLost: '旗子竖了半天没人管，鱼把活饵吃完走了。',
      miss: '空竿。没咬实。', early: '提早了，鱼被吓跑。', late: '晚了，鱼吐钩了。',
      snap: '断线了。质检 skill 太垃圾，线扛不住。', spooled: '线被拉光了。下次把泄力调紧一点。', unhook: '脱钩了。线松太久。', lurker: '线瞬间被切断。水底下有东西在潜伏。',
      nobite: '摸鱼的摸不到鱼。去质检台刷点热度吧。', scared: '刚炸过，鱼都吓跑了。',
      selfHook: '没提竿，鱼自己挂上了！', roddragged: '竿在架上没人管，大鱼连竿带线拖进水里了。', rodbreak: '竿崩断了！线比竿硬，拉力远超竿的承受。'
    },
    tension: '拉力', stamina: '鱼的体力', lineOut: '出线', drag: '泄力', depth: '水深', floatSegs: (n) => `露 ${n} 目`,
    catchCard: {
      weight: '重量', length: '体长', fida: 'Fida 指数', stamp: 'Opus 标准秤', stampLine: '别问，我就是标准',
      law: '重量和质量成正比', task: '数据', domain: '领域',
      review: '质检它', keep: '放进水族馆', sell: '卖掉', chum: '做成窝料', release: '放流', adopt: '收养',
      junkNote: '这不是鱼。Fida 指数 0。', shibaNote: '以为是蓝鳍金枪，实际上是一只旺柴。',
      deadNote: '已死 · 不可入库', soldFor: (c) => `卖了 ${c} 金币`, chumGot: (n) => `做成 ${n} 袋窝料`, kept: '放进水族馆了', released: '放流了，XP +5'
    },
    reviewDesk: {
      title: '质检台', note: '每答对一条得一袋窝料。热度越高，打窝越有效。每 100 条换一根雷管。',
      pass: '通过', fail: '打回', next: '下一条', close: '回去钓鱼',
      right: '判对了', wrong: '判错了', streak: (n) => `连对 ${n}`, toDynamite: (n) => `再质检 ${n} 条换雷管`
    },
    shop: { title: '渔具店', lines: '鱼线 · 也就是质检 skill', lineNote: '线越粗越不怕大鱼，鱼也越容易察觉不咬口。', baits: '台钓饵', lures: '路亚饵', strength: '拉力', stealth: '隐蔽', owned: '已有', equip: '装上', equipped: '用着', topup: '充值', topupNote: '演示用，不会扣钱。', chumPack: '窝料 10 袋' },
    aquarium: { title: '水族馆', empty: '还没有鱼。钓到好鱼时点“放进水族馆”。', feed: '喂一袋窝料', fed: '吃饱了，Fida +1', dead: '炸死的鱼', release: '放回去' },
    dex: { title: '图鉴', unknown: '还没钓到', best: '最重' },
    settings: { title: '设置', lang: '语言', quality: '画质', sound: '声音', reset: '清空存档', resetConfirm: '确定清空存档？所有鱼和金币都会消失。', identity: '身份', low: '低', medium: '中', high: '高', on: '开', off: '关' },
    toasts: {
      rankUp: (r) => `升到${r}`, pass: '拿到 D0 通行证，聚源山庄开放了', dynamite: '质检满 100 条，拿到一根雷管',
      chumOn: '窝子下去了。半分钟内鱼会聚过来，钓组要放在窝子边上才有用。', chumFly: '飞蝇钓在流水里，不打窝。', noChum: '没有窝料了。去质检台刷一点。', bought: '买下了。', poor: '金币不够。',
      achievement: (a) => `成就：${a}`, blast: (n) => `炸翻 ${n} 条，全都死了。抄上来也只能扔掉。`,
      blastOut: '雷管扔出去了，引信在烧。', backlash: '水滴轮炸线了。', snag: '挂到结构里了。', snagFree: '脱出来了。', snagLost: '断线了，饵留在了水里。', untangled: '解开了，线能收回来了。', blastDead: (n) => `炸翻 ${n} 条，漂上来了。可以抄，但抄上来也已经死了。`,
      ownerBack: '动静太大，塘主抄着网过来了。', deadRecovered: '抄上来了。鱼已经死了，只能扔掉。', 
      netMiss: '没抄到，鱼跑了。', holdLonger: '按住左键把竿抬起来，再松手甩出去。', stolen: '偷到了。', caught: '主人回来了，先撤。', crater: '鱼塘被炸成了陨石坑。', flyBank: '落到岸上了，再甩一次。', photoSaved: '照片已保存。', iceMove: (i) => `换到${['杂草浅滩', '陡坡', '深坑'][i] || '新钓点'}，重新打洞。`
    },
    tutorial: {
      tai: ['台钓精髓在一支浮漂：按住左键抬竿蓄势，松手把双钩荡进窝点。', '浮漂翻身立稳后记住露出几目；细线小钩入口轻灵，粗线大钩会挡住小鲫鱼的嘴。', '轻微碎点是小鱼啄饵或蹭线，沉住气别提！出现有力顿口、稳健黑漂或鲫鳊抬头顶漂（送漂），立刻点左键刺鱼。', '手竿靠整根竿子弯弓卸力：按住扬竿、红区松手送竿，鼠标往反方向横压“八字溜鱼”。'],
      ice: ['冰钓先破冰：按住左键摇动冰钻钻穿冰层，冰水涌入洞口（按 R 可换浅滩/陡坡/深坑）。', '点左键放钓组下沉，看闪光探鱼器：橙色刻度是你的铁板，停在鱼层或直放水底。', '点左键轻挑竿尖让饵跳起飘落，然后静止停顿——冰水鱼懒，往往在黄红回波与橙线重合的停顿瞬间吸饵！', '竿尖弹簧漂轻轻一点头就点左键刺鱼；远处冰旗弹起说明大鱼吞了活饵，按 T 跑过去徒手捯线。'],
      fly: ['飞蝇毛钩轻若无物，全靠挥动粗重主线抛投：按住左键后摆，让主线在身后空中展平。', '看节拍条走到金色区（身后线刚拉直）松手前送，即可顺势射出余线；反复几次够远后停手落水。', '溪流鳟鱼极精：主线被急流冲弯会拖着毛钩不自然滑行（拖漂必拒口），快点右键往上游翻线补出松弛。', '水面泛起涟漪、毛钩被轻轻吸走：立刻点左键抬竿收紧，过早扯空、过晚吐钩。'],
      lure: ['路亚是以假乱真的主动猎钓：瞄准草边礁石等伏击结构，按住左键压弯竿身蓄力抛出。', '米诺靠收几圈配右键抽停模仿伤鱼；软虫按 F 开线跳底飘落专抓鳜鱼鲈鱼截口；波爬贴水面抽撞水花诱黑鱼炸水。', '抽停间隙竿尖突然一顿吃重就是截口，第一时间按空格大力刺穿坚硬鱼颚！'],
      sea: ['远海船钓三套武器（按 B 切换）：铁板开离合落底快抽，活饵挂小鱼等走线默数两秒坐稳圆钩，水面系瞄准海鸟炸水抛波爬。', '盯紧探鱼器水深与鱼群弧线，铁板穿过鱼层时边收边有节奏地右键抽竿诱发追咬。', '深海巨物冲刺极猛：Q/E 调好泄力让轮子出线缓冲，遇大鱼钻船底务必往反方向死压竿身防磨断主线！'],
      raid: ['这是别人家的鱼塘。看准一条，点它下网。', '偷两条主人就回来了。雷管能炸，但炸死的鱼无访问权限。']
    }
  },
  en: {
    title: 'Fida Angler', subtitle: 'Every fish you land is a piece of data',
    start: 'Go fishing', continue: 'Continue', newGame: 'Start over',
    pickIdentity: 'Pick your badge', pickIdentityNote: 'Your badge sets which swims you can use at first.',
    map: 'Swims', mapNote: 'Pick a swim. Locked ones say how to open them.',
    mode: 'Method', locked: 'Locked', needPass: 'Needs the D0 pass', needRank: (r) => `Needs ${r}`, needBuy: (p) => `Buy for ${p}`,
    go: 'Go', buy: 'Buy', back: 'Back',
    coins: 'Coins', chum: 'Chum', dynamite: 'Dynamite', reviews: 'Reviews', heat: 'Heat', rank: 'Rank',
    actions: { chum: 'Chum', review: 'Review desk', bag: 'Keepnet', shop: 'Tackle shop', aquarium: 'Aquarium', dex: 'Fish log', map: 'Change swim', settings: 'Settings', dynamite: 'Blast' },
    hints: {
      taiReady: 'Hold left click to raise the pole, release to swing the twin-hook rig out · move the mouse to aim at your chummed spot.',
      taiWait: 'Tiny bobs are bait-stealers or line rubs—striking spooks the swim! Wait for a crisp drop (inhale), full sink, or upward lift (crucian/bream tilting up) to strike.',
      taiFight: 'A fixed pole has no reel drag—the blank itself cushions runs: hold to lift, release in the red to bow, and steer opposite the fish.',
      lureReady: 'Aim tight to reeds, rocks or white foam where predators ambush · hold left click to load the rod · release to cast.',
      lureRetrieve: 'Twitch-pause minnows (right click) like a stunned baitfish; hold F to free-fall soft plastics to bottom (bass & mandarin hit on the drop); chug poppers on top · C lure cam.',
      lureLetOut: 'Bail open: the lure is fluttering down on slack line—most bottom strikes happen right on the fall! Click left to close the bail.',
      lureBite: 'Heavy knock on the tip! Press Space at once to drive the hook home.',
      lureSnag: 'Hung in bottom cover! Pull gently, right click to pop the rod tip, or hold F for slack so current backs it out; yanking snaps the line.',
      lureNested: 'Bird\'s nest! Click to unpick it: each right call on a card clears a strand, a wrong one adds another.',
      fight: 'Hold to reel · Q / E tunes drag any time · ease off in the red so drag slips smoothly, and lean the rod against the fish\'s run.',
      seaReady: 'Click to throw the clutch and drop the jig · watch sonar fish arches and click again to engage · press B to switch jig / live-bait / topwater rigs.',
      seaJig: 'Hold to reel while tapping right click in rhythm (fast pitch for amberjack, slow flutter for sea bream & hairtail) · hold F to drop back down.',
      raid: 'Pick a fish and click it to net it. Two steals and the owner comes back. Dynamite is on the right.',
      land: 'It is spent on its side. Press Space to net or swing it aboard.',
      swung: 'Your rod and line out-muscle this fish—swung straight ashore!',
      strikeNow: 'Strike now!',
      flyReady: 'In fly fishing you cast the heavy line\'s weight: hold for the backcast, release the instant the loop straightens behind you, false-cast for distance, then stop to settle.',
      flyDrift: 'Wild trout demand a drag-free drift! When current bellies the line and drags the fly unnaturally, right click to mend upstream; left click as a fish sips.',
      flyPick: 'End of the drift. Hold left click to lift the line cleanly and cast upstream again.',
      iceDrill: 'Hold left click to crank the auger through the ice · press R to hop between the weedy flat, drop-off, and deep basin.',
      iceReady: 'Click to open the inline reel and drop your jig · watch the flasher: orange is your jig, rising yellow-red bands are fish.',
      iceDrop: 'The jig is fluttering down. Click again to hold at a suspended mark, or let it tap bottom for burbot and walleye.',
      iceJig: 'Cold-water fish bite softly: click to lift and flutter, then hold dead still as a red mark converges on your orange jig line! Click the instant the spring bobber nods.',
      iceLand: 'Its nose is up in the bore! Press Space to lift it onto the ice.',
      iceFlag: 'Tip-up flag sprung! A predator took the live bait—press T and sprint over.',
      iceRun: 'Running across the ice to the sprung flag...',
      iceHand: 'Hand-lining with no rod cushion: hold to pull hand over hand, and let go the instant a big pike surges so line slips safely!'
    },
    signals: { dian: 'nibble', dun: 'drop', hei: 'sink', song: 'lift', zou: 'drift', flag: 'Flag', none: '' },
    results: {
      tipLost: 'Nobody came to the flag. The fish ate the bait and left.',
      miss: 'Nothing there.', early: 'Too early. You spooked it.', late: 'Too late. It spat the hook.',
      snap: 'The line snapped. That skill is too weak for this fish.', spooled: 'It stripped the reel. Set the drag tighter next time.', unhook: 'It threw the hook. The line went slack too long.', lurker: 'Cut clean through. Something is lurking down there.', straighten: 'The hook opened out. Too small a hook for that fish.',
      nobite: 'Slackers catch nothing. Do some reviews to warm up.', scared: 'You just blasted the swim. Everything left.',
      selfHook: 'Nobody struck, and it hooked itself!', roddragged: 'Nobody was minding the rest: a big fish took the pole, line and all, into the water.', rodbreak: 'The rod snapped! The line was stronger than the blank.'
    },
    tension: 'Tension', stamina: 'Fish stamina', lineOut: 'Line out', drag: 'Drag', depth: 'Depth', floatSegs: (n) => `${n} showing`,
    catchCard: {
      weight: 'Weight', length: 'Length', fida: 'Fida index', stamp: 'Opus standard scale', stampLine: 'Don\'t ask. I am the standard.',
      law: 'Weight goes with quality', task: 'Data', domain: 'Domain',
      review: 'Review it', keep: 'Keep in aquarium', sell: 'Sell', chum: 'Make chum', release: 'Release', adopt: 'Adopt',
      junkNote: 'Not a fish. Fida index 0.', shibaNote: 'Thought it was a bluefin. It is a shiba.',
      deadNote: 'Dead · cannot be logged', soldFor: (c) => `Sold for ${c} coins`, chumGot: (n) => `Made ${n} bags of chum`, kept: 'In the aquarium', released: 'Released. XP +5'
    },
    reviewDesk: {
      title: 'Review desk', note: 'Each right call gives a bag of chum. Higher heat makes chum work better. Every 100 reviews gives a stick of dynamite.',
      pass: 'Pass', fail: 'Send back', next: 'Next', close: 'Back to fishing',
      right: 'Right call', wrong: 'Wrong call', streak: (n) => `${n} in a row`, toDynamite: (n) => `${n} more for dynamite`
    },
    shop: { title: 'Tackle shop', lines: 'Line, a.k.a. your QC skill', lineNote: 'Thicker line holds bigger fish, and fish notice it and bite less.', baits: 'Float baits', lures: 'Lures', strength: 'Strength', stealth: 'Stealth', owned: 'Owned', equip: 'Use', equipped: 'In use', topup: 'Top up', topupNote: 'Demo only. Nothing is charged.', chumPack: '10 bags of chum' },
    aquarium: { title: 'Aquarium', empty: 'No fish yet. Choose "Keep in aquarium" after a good catch.', feed: 'Feed a bag of chum', fed: 'Fed. Fida +1', dead: 'Blasted fish', release: 'Let it go' },
    dex: { title: 'Fish log', unknown: 'Not caught yet', best: 'Best' },
    settings: { title: 'Settings', lang: 'Language', quality: 'Graphics', sound: 'Sound', reset: 'Clear save', resetConfirm: 'Clear the save? All fish and coins will be gone.', identity: 'Badge', low: 'Low', medium: 'Medium', high: 'High', on: 'On', off: 'Off' },
    toasts: {
      rankUp: (r) => `Up to ${r}`, pass: 'You have the D0 pass. Juyuan Villa is open.', dynamite: '100 reviews done. One stick of dynamite.',
      chumOn: 'Chum is in. Fish gather over the next half minute; keep your bait on the spot.', chumFly: 'No chumming on a fly stream.', noChum: 'Out of chum. Do some reviews.', bought: 'Bought.', poor: 'Not enough coins.',
      achievement: (a) => `Achievement: ${a}`, blast: (n) => `${n} turned over, all dead. Net them if you like; they are only bodies.`,
      blastOut: 'Stick is out. The fuse is burning.', backlash: 'The baitcaster bird\'s-nested.', snag: 'Hung up in the cover.', snagFree: 'Free.', snagLost: 'The line parted. The lure stays down there.', untangled: 'Nest picked out. The spool runs free again.', blastDead: (n) => `${n} turned over and floated up. You can net them, but they are dead.`,
      ownerBack: 'Too much noise. The owner is coming down with a net.', deadRecovered: 'Scooped. It was already dead; all you can do is throw it back.', 
      netMiss: 'Missed. It got away.', holdLonger: 'Hold the left button to raise the pole, then release to swing.', stolen: 'Got one.', caught: 'The owner is back. Time to go.', crater: 'The pond is now a crater.', flyBank: 'That landed on the bank. Cast again.', photoSaved: 'Photo saved.', iceMove: (i) => `Moved to the ${['weedy flat', 'drop-off', 'deep basin'][i] || 'next spot'}. Drill a new hole.`
    },
    tutorial: {
      tai: ['Float fishing reads every breath of the fish through the float: hold left click to raise the pole, release to swing into the swim.', 'Once the float settles, note how many segments show; fine line and small hooks let wary crucian inhale effortlessly, while heavy tackle blocks bites.', 'Ignore tiny nibbles (bait-stealers or line rubs). Strike cleanly on a sharp drop, a steady sink, or an upward lift as a bottom fish tilts up.', 'Play the fish on the pole\'s curve: hold to lift, release in the red to give, and lean opposite its run.'],
      ice: ['Ice fishing begins with the auger: hold left click to drill clean through until water wells up (press R to move across flat, drop-off and basin).', 'Click to drop your jig and read the circular flasher: orange is your lure, rising yellow-red bands are fish.', 'Tap to lift and flutter the jig, then pause dead still—frigid fish commit when their red mark merges with your orange line.', 'Click the instant the spring bobber nods; when the tip-up flag pops on live bait, press T and run over to hand-line.'],
      fly: ['A fly weighs almost nothing—you cast the weight of the fly line: hold left click for the backcast so the loop unrolls behind you.', 'Release in the gold timing band just as the line straightens to shoot more line; false-cast to reach the seam, then stop to land softly.', 'Stream trout inspect every drift: if fast water bellies the line and drags the fly, right click to mend upstream.', 'A dimple ring and the fly vanishes: click promptly to tighten—too early pulls it away, too late and the trout spits the feathers.'],
      lure: ['Lure fishing fools predators by action: aim near cover, hold left click to load the blank, and release to cast.', 'Twitch-pause minnows like hurt baitfish, free-fall soft plastics (hold F) to hop bottom rocks for mandarin fish & bass, or chug poppers on the surface.', 'Predators often hit right on the pause or drop—when the tip knocks, press Space hard to set the hook!'],
      sea: ['Three offshore rigs (press B): vertical jigs worked through sonar arches, live bait on circle hooks (count two on the run before setting!), and poppers cast into bird-fed surface boils.', 'Drop the jig to the fish layer on the sounder, click to engage, then pump and wind in rhythm.', 'Offshore giants make blistering runs: dial drag with Q/E and steer hard away from the hull if a fish dives under the boat.'],
      raid: ["This is someone else's pond. Pick a fish and click it to net it.", 'Two steals and the owner comes back. Dynamite works, but blasted fish are locked.']
    }
  }
};

/* ---------- tackle per place and method ----------
   What a local angler would actually bring. The method code builds the rod and reel from
   this row; casting distance, fight reach and drag follow from it.
   rod: length m, butt/tip radius m, stiffness, guides (0 = pole), colours and the decal;
   reel: 'spin' | 'bait' | 'conv' | 'fly' | 'inline', size 1 = a 2500 spinning reel;
   cast: the furthest a good cast goes; lineHint: what the shop suggests. */
export const TACKLE = {
  'ditch:tai':      { zh: '3.6 米短竿 · 小浮漂', en: '3.6 m short pole · small float', rod: { length: 3.6, butt: 0.0115, tip: 0.001, joints: 4, stiffness: 0.8, tipColor: 0xe0342a, decal: 'FIDA 台钓', decalSub: '3.6 m  28 调' }, float: 0.8 },
  'reservoir:tai':  { zh: '5.4 米台钓竿 · 中号漂', en: '5.4 m pole · medium float', rod: { length: 5.4, butt: 0.0125, tip: 0.0011, joints: 6, stiffness: 0.85, tipColor: 0xe0342a, decal: 'FIDA 台钓', decalSub: '5.4 m  19 调' }, float: 1 },
  'villa:tai':      { zh: '4.5 米精品竿 · 细线小漂', en: '4.5 m fine pole · light float', rod: { length: 4.5, butt: 0.0118, tip: 0.0009, joints: 5, stiffness: 0.75, tipColor: 0xd8b04a, decal: 'FIDA 鲤', decalSub: '4.5 m  37 调' }, float: 0.9 },
  'surge:tai':      { zh: '7.2 米大物竿 · 粗漂', en: '7.2 m heavy pole · big float', rod: { length: 7.2, butt: 0.016, tip: 0.0016, joints: 7, stiffness: 1.25, tipColor: 0xe0342a, decal: 'FIDA 巨物', decalSub: '7.2 m  28 调  大物' }, float: 1.3 },
  'ditch:lure':     { zh: '1.8 米轻竿 · 1000 型纺车轮', en: '1.8 m light rod · 1000 spinning reel', rod: { length: 1.8, butt: 0.0095, tip: 0.0013, guides: 6, stiffness: 1.1, tipColor: 0x1a1a1a, cork: true, decal: 'FIDA', decalSub: '602UL  1-7 g' }, reel: { kind: 'spin', size: 0.85 }, cast: 22, lureScale: 0.8 },
  'reservoir:lure': { zh: '2.1 米中调竿 · 2500 型纺车轮', en: '2.1 m medium rod · 2500 spinning reel', rod: { length: 2.1, butt: 0.0105, tip: 0.0017, guides: 7, stiffness: 1.5, tipColor: 0x1a1a1a, cork: true, decal: 'FIDA', decalSub: '702ML  7-21 g' }, reel: { kind: 'spin', size: 1 }, cast: 34, lureScale: 1 },
  'surge:lure':     { zh: '2.2 米重竿 · 水滴轮', en: '2.2 m heavy rod · baitcaster', rod: { length: 2.2, butt: 0.0125, tip: 0.0022, guides: 8, stiffness: 2.1, tipColor: 0x6a1a1a, decal: 'FIDA BC', decalSub: '702H  14-42 g' }, reel: { kind: 'bait', size: 1 }, cast: 36, lureScale: 1.25 },
  'stream:lure':    { zh: '1.9 米溪流竿 · 1000 型纺车轮', en: '1.9 m stream rod · 1000 spinning reel', rod: { length: 1.9, butt: 0.0095, tip: 0.0013, guides: 7, stiffness: 1.2, tipColor: 0x2a3a2a, cork: true, decal: 'FIDA 溪流', decalSub: '632UL  2-8 g' }, reel: { kind: 'spin', size: 0.85 }, cast: 22, lureScale: 0.75 },
  'coast:lure':     { zh: '3.0 米矶竿 · 4000 型纺车轮', en: '3.0 m surf rod · 4000 spinning reel', rod: { length: 3.0, butt: 0.0135, tip: 0.0022, guides: 9, stiffness: 2.0, tipColor: 0xf0f0e8, decal: 'FIDA SHORE', decalSub: '10ft MH  15-50 g' }, reel: { kind: 'spin', size: 1.35 }, cast: 70, spool: 200, lureScale: 1.3 },
  'harbor:sea':     { zh: '1.9 米铁板竿 · 鼓轮', en: '1.9 m jigging rod · conventional reel', rod: { length: 1.9, butt: 0.016, tip: 0.003, guides: 6, stiffness: 2.6, tipColor: 0xf0f0e8, red: true, decal: 'FIDA JIG', decalSub: 'PE 3-5  MAX 300 g' }, reel: { kind: 'conv', size: 1 } },
  'stream:fly':     { zh: '9 尺 5 号飞蝇竿 · 大轴心轮', en: '9 ft #5 fly rod · large-arbor reel', rod: { length: 2.75, butt: 0.0095, tip: 0.0012, guides: 9, stiffness: 1.0 } },
  'ice:ice':        { zh: '70 厘米冰钓竿 · 鱼线轮', en: '28 in ice rod · inline reel', rod: { length: 0.86, butt: 0.0075, tip: 0.0011, guides: 4, stiffness: 0.75 } }
};
export function tackleFor(spotId, mode, reelKind = null) {
  const tk = TACKLE[`${spotId}:${mode}`] || TACKLE[`reservoir:${mode}`] || null;
  return tk && reelKind && mode === 'lure' ? reelVariant(tk, reelKind) : tk;
}

/* Every lure swim can be fished with either reel. A baitcaster casts heavier lures further and
   winds with more power, but a light lure thrown hard overruns the spool (炸线); a spinning reel
   forgives anything and casts light lures well. Swapping keeps the rod and changes the reel, the
   grip and the guide side. */
export const REEL_KINDS = {
  spin: { zh: '纺车轮', en: 'Spinning reel', noteZh: '不炸线，轻饵也好抛。', noteEn: 'Never bird-nests; light lures cast well.' },
  bait: { zh: '水滴轮', en: 'Baitcaster', noteZh: '抛得远、控鱼有力；轻饵用力甩会炸线，炸了要靠质检解开。', noteEn: 'Casts far and winds hard; throw a light lure too hard and it bird-nests, which you unpick by reviewing.' }
};
export function reelVariant(tk, kind) {
  if (!tk.reel || tk.reel.kind === kind || !REEL_KINDS[kind]) return tk;
  const rodZh = tk.zh.split(' · ')[0], rodEn = tk.en.split(' · ')[0];
  const size = kind === 'spin' ? Math.max(0.85, Math.min(1.35, tk.rod.length / 2.1)) : 1;
  const sizeZh = size > 1.2 ? '4000 型' : size < 0.95 ? '1000 型' : '2500 型';
  const sizeEn = size > 1.2 ? '4000' : size < 0.95 ? '1000' : '2500';
  return {
    ...tk,
    zh: `${rodZh} · ${kind === 'bait' ? '水滴轮' : sizeZh + '纺车轮'}`,
    en: `${rodEn} · ${kind === 'bait' ? 'baitcaster' : sizeEn + ' spinning reel'}`,
    rod: { ...tk.rod, cork: kind === 'spin' ? tk.rod.cork ?? true : false },
    reel: { kind, size }
  };
}
