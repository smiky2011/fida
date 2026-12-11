# Fida GPT 生图 · 明早主清单（Pack G01–G12 · 48 张）

> **给机主明天打开 ChatGPT 对着复制。** 配套：已完成的 64/64 队列 [`ASSET_PROMPTS_MASTER_QUEUE_slimshi.md`](./ASSET_PROMPTS_MASTER_QUEUE_slimshi.md) · 通道注册 [`CHANNEL_REGISTRATION_STEP_BY_STEP_slimshi.md`](./CHANNEL_REGISTRATION_STEP_BY_STEP_slimshi.md)  
> 基线：2026-12-11 夜。代码 ID 已核对 `content_slimshi.js` `SPOTS`（9 钓点）、`cook_slimshi.js` `COOKS` + `dishes_slimshi.js` `DISHES`、`armory_slimshi.js` 4 色拟饵、`wealthhub_slimshi.js` 精品坊 SKU、`arena_slimshi.js` 竞技房、`conditions_slimshi.js` 气压黄金窗。  
> **本文件只生图，不改 `.js` / `.css` / `.html` / `.py` / `sw_slimshi.js`，不 commit、不 push。**

---

## 使用说明（机主 3 步极速操作法）

1. 打开 **ChatGPT**（GPT-4o / GPT Image / **Code Interpreter 必须开着**）→ **一次只粘贴下面某一个** ` ```text ` 代码块（一整包 = 一轮对话）→ 等它生成 **4 张独立图** 并打成 **一个 `.zip`**。
2. 把下载的 `.zip` 直接丢进 `/Users/slimshi/VSCode/Tencent/fishing-game/` 或 `fida/`（文件名必须是提示词里那条 `fida_..._4_slimshi.zip`）。**不要自己解压、不要改文件名、不要把 4 张图拼成四宫格。**
3. 回来说一句 **「生好了」**。工程侧会自动：质检 → PNG 去黑底抽玻璃 Alpha → 按 Steam / CrazyGames / itch / 微信 / 抖音胶囊尺寸裁切缩放 → 挂进 `customtex_slimshi.js` → **用完即删 `.zip`**。

**一次一轮、一轮一包、一包四张。** 12 包做完就是 48 张。先做 **P0（G01–G05）**，过审图齐了再做 P1 / P2。

---

## 血泪铁律（过去 64/64 包验证过，违反必重刷）

| 规则 | 为什么 |
| --- | --- |
| **禁止**在一张图里出 `2x2` 四宫格 / 联系表 | Pack 11 四宫格导致象限切歪、黑边不齐；改成 **4 张独立图打进一个 zip** 后 **100% 过关** |
| **每张图：ZERO text, ZERO letters, ZERO numbers, ZERO watermarks, ZERO UI frames, ZERO 4-grid** | GPT 会发明乱码伪汉字；Steam / CrazyGames / 微信标题由我们的 Python **矢量叠字**，只要纯画面 |
| PNG cutout：背景必须是 **纯 `#000000` 实心黑**，主体居中、四周 **≥8% 黑边**，地面投影不得碰到画框 | 去黑底脚本才能抽出干净玻璃 Alpha，零黑晕 |
| 每个 zip 名、每个内部文件名必须以 `_slimshi.jpg` 或 `_slimshi.png` 结尾 | 仓库命名铁律；缺后缀的文件工程侧会当孤儿丢掉 |
| 商店主视觉 **不要** 让 GPT 写游戏名 | Steam Header `920×430` / Main Capsule `1232×706` / Library Hero `3840×1240` / Library `600×900` 由脚本从无字母版裁切叠 Logo |

---

## 总表 · 12 Pack × 4 = 48 张（勾完即交付）

| Pack | `.zip` 文件名 | 4 个目标文件名 | 精确挂载点 | 优先级 | 机主 |
| --- | --- | --- | --- | --- | --- |
| **G01** | `fida_store_packG01_master_keyart_4_slimshi.zip` | 1. `store_keyart_landscape_jiangnan_dawn_slimshi.jpg`<br>2. `store_keyart_portrait_vertical_cover_slimshi.jpg`<br>3. `store_keyart_ocean_reef_panorama_slimshi.jpg`<br>4. `store_app_icon_jade_float_koi_slimshi.png` | Steam Header `920×430` + Small `462×174` + Main Capsule `1232×706` + CrazyGames/itch 封面（从 1 裁）<br>Steam Library `600×900` + 微信/抖音竖封面（从 2 裁）<br>Steam Library Hero `3840×1240` 中安全区（从 3 裁/超分）<br>Steam/itch/PWA/微信/抖音 App Icon `1024²`（4，去黑底） | **P0** | [ ] |
| **G02** | `fida_store_packG02_feature_banners_4_slimshi.zip` | 1. `banner_mode_pvp_arena_dock_slimshi.jpg`<br>2. `banner_mode_jiangnan_kitchen_hearth_slimshi.jpg`<br>3. `banner_mode_saltwater_reef_aquarium_slimshi.jpg`<br>4. `banner_mode_night_courtyard_raid_slimshi.jpg` | Steam 商店页 Feature 区块 + Omni-Navigator 英雄头图：竞技房 `arena_slimshi.js` / 厨房 `#cook` / 海缸 `aquarium_slimshi.js` salt / 偷鱼 `SPOTS.neighbor` | **P0** | [ ] |
| **G03** | `fida_spots_packG03_postcards_A_4_slimshi.zip` | 1. `spot_ditch_slimshi.jpg`<br>2. `spot_reservoir_slimshi.jpg`<br>3. `spot_villa_slimshi.jpg`<br>4. `spot_surge_slimshi.jpg` | `customtex_slimshi.js` `SPOT_CARD_MAP` → 地图选点明信片 `ui_slimshi.js` `.spot-postcard`<br>IDs：`ditch` 路边臭水沟 · `reservoir` 野水库 · `villa` 聚源山庄 · `surge` Surge 鱼塘 | **P0** | [ ] |
| **G04** | `fida_spots_packG04_postcards_B_4_slimshi.zip` | 1. `spot_harbor_slimshi.jpg`<br>2. `spot_stream_slimshi.jpg`<br>3. `spot_ice_slimshi.jpg`<br>4. `spot_coast_slimshi.jpg` | 同上 `SPOT_CARD_MAP`<br>IDs：`harbor` 远海 · `stream` 山溪 · `ice` 冰湖 · `coast` 礁石海岸 | **P0** | [ ] |
| **G05** | `fida_spots_packG05_postcard_C_and_events_4_slimshi.zip` | 1. `spot_neighbor_slimshi.jpg`<br>2. `event_coldfront_drop_slimshi.jpg`<br>3. `event_spring_king_tide_slimshi.jpg`<br>4. `event_plum_rain_oxygen_slimshi.jpg` | `SPOT_CARD_MAP.neighbor` 别人家的鱼塘<br>`conditions_slimshi.js` `pressure.state==='frontdrop'` 变天狂口窗 ×1.55<br>春汛大潮（`coast`/`harbor` 黄金窗口头图）<br>梅雨溶氧窗（`weather===rain/mist` 浅层富氧头图） | **P0** | [ ] |
| **G06** | `fida_packG06_saltwater_reef_estate_4_slimshi.zip` | 1. `coral_sand_pbr_albedo_slimshi.jpg`<br>2. `actinic_reef_backdrop_panorama_slimshi.jpg`<br>3. `giant_clam_tridacna_cutout_slimshi.png`<br>4. `sea_anemone_tentacles_cutout_slimshi.png` | 海水礁石潮汐池 / 室内海缸：珊瑚沙 PBR albedo、450nm 幕墙、砗磲 + 海葵 decal（升级旧 Pack S1 **四宫格** 为 4 张独立文件） | **P1** | [ ] |
| **G07** | `fida_packG07_raid_slapstick_fx_4_slimshi.zip` | 1. `gorgonian_sea_fan_cutout_slimshi.png`<br>2. `slapstick_egg_yolk_splatter_slimshi.png`<br>3. `slapstick_cabbage_leaf_splat_slimshi.png`<br>4. `slapstick_flipflop_sole_slimshi.png` | 海缸柳珊瑚 + 偷鱼闪避 slapstick VFX（升级旧 Pack S2 **四宫格**）；纯黑底 PNG 去背 | **P1** | [ ] |
| **G08** | `fida_packG08_lure_atelier_colorways_4_slimshi.zip` | 1. `lure_colorway_noctilucent_jade_slimshi.jpg`<br>2. `lure_colorway_redhead_pearl_slimshi.jpg`<br>3. `lure_colorway_electro_gold_slimshi.jpg`<br>4. `lure_colorway_firetiger_slimshi.jpg` | `armory_slimshi.js` 高定涂装 4 色：`noctilucent_jade` / `redhead_pearl` / `electro_gold` / `firetiger`（渔具坊色卡 + 3D 皮肤预览） | **P1** | [ ] |
| **G09** | `fida_packG09_boutique_and_arena_emblems_4_slimshi.zip` | 1. `emblem_starter_bamboo_creel_slimshi.png`<br>2. `emblem_monthly_jade_token_slimshi.png`<br>3. `emblem_season_golden_scroll_slimshi.png`<br>4. `emblem_arena_champion_trophy_slimshi.png` | `wealthhub_slimshi.js` SKU：`starter_pack_v1` / `monthly_pass_30d` / `season_pass_s1`<br>`arena_slimshi.js` 冠军榜 / `tourney_banner_champion` | **P1** | [ ] |
| **G10** | `fida_packG10_jiangnan_dishes_A_4_slimshi.zip` | 1. `dish_card_steamed_whole_fish_premium_slimshi.jpg`<br>2. `dish_card_squirrel_cut_fish_premium_slimshi.jpg`<br>3. `dish_card_red_braised_fish_premium_slimshi.jpg`<br>4. `dish_card_pickled_mustard_fish_premium_slimshi.jpg` | `DISH_CARD_MAP`：`qingzheng` 清蒸鱼 · `songshu` 松鼠鳜鱼 · `hongshao` 红烧鱼 · `suancai` 酸菜鱼<br>`#cook` 点菜器 + 出餐完成卡（厨房 `siji` / `taomilao` / `niuti`） | **P2** | [ ] |
| **G11** | `fida_packG11_jiangnan_dishes_B_4_slimshi.zip` | 1. `dish_card_duojiao_slimshi.jpg`<br>2. `dish_card_kaoyu_slimshi.jpg`<br>3. `dish_card_milky_soup_slimshi.jpg`<br>4. `dish_card_zha_slimshi.jpg` | `DISH_CARD_MAP`：`duojiao` 剁椒鱼头 · `kaoyu` 万州烤鱼 · `yutang` 豆腐鱼汤 · `zha` 椒盐炸鱼<br>厨房 `niuti` / `jiahua` / `siji` | **P2** | [ ] |
| **G12** | `fida_packG12_pet_outfits_and_3d_caustics_4_slimshi.zip` | 1. `pet_outfit_shiba_bamboo_gilt_hat_slimshi.jpg`<br>2. `pet_outfit_calico_lantern_bell_cape_slimshi.jpg`<br>3. `water_dual_caustics_tile_slimshi.jpg`<br>4. `fish_scale_iridescent_nacre_uv_slimshi.jpg` | 精品坊 `starter_pack_v1` 柴犬竹斗笠 + `cosmetic_pet_wardrobe` 节庆斗笠铃铛<br>3D：双层焦散 tile（替换/增强 `water_caustics_tile`）+ 虹彩珍珠母鳞片 UV | **P2** | [ ] |

**P0 = 20 张（明早/后天注册 Steam · CrazyGames · Poki · itch · 微信/抖音必用）** · **P1 = 16 张** · **P2 = 12 张** · **合计 48。**

> `petwardrobe_slimshi.js` 仓库里尚无独立文件；萌宠穿搭以 `profile_slimshi.js` `PET_COMPANIONS`（6 只）+ `wealthhub_slimshi.js` `starter_pack_v1` / `cosmetic_pet_wardrobe` 为准。

---

# 🔥 Priority P0 — 注册通道与商店页过审主视觉

明早先刷这 5 包。Steam Coming Soon 倒计时 14 天，**无字母版越早越好**。

---

## Pack G01 — Master Key Art + App Icon

**zip：** `fida_store_packG01_master_keyart_4_slimshi.zip`  
**用途：** Steam / CrazyGames / Poki / itch / 微信 / 抖音 / PWA 全通道母版。Python 会从无字图裁 Header、Capsule、Hero、竖封面并叠矢量标题。

```text
Please generate 4 SEPARATE standalone images (NOT a 2x2 grid, NOT a contact sheet, NOT a collage, NOT a moodboard) and package them into a single zip named fida_store_packG01_master_keyart_4_slimshi.zip.

GLOBAL RULES FOR ALL 4 FILES:
- ZERO text, ZERO letters, ZERO numbers, ZERO Chinese characters, ZERO Latin characters, ZERO watermarks, ZERO logos, ZERO UI frames, ZERO captions, ZERO 4-grid, ZERO extra variants.
- Cinematic photoreal Jiangnan fishing-life key art, Unreal Engine cinematic still, rich volumetric light, physically plausible water and wet materials.
- Safe crop: keep the hero subjects inside the inner 80% so Steam/CrazyGames/WeChat can crop without cutting faces, the leaping fish, or the rod tip.
- Exact filenames as written. RGB. No CMYK. No transparency on JPGs.

1. store_keyart_landscape_jiangnan_dawn_slimshi.jpg
Exact 1536x1024 landscape JPEG (3:2, also 16:9 crop-safe in the center band).
Misty Jiangnan mountain reservoir at golden dawn: layered ink-wash hills fading into peach-gold fog, lotus pads and reeds in the mid-ground, a wooden fishing dock wet with dew. A bent high-modulus carbon float rod arcs from lower-left toward the water. A plump golden-bronze wild carp (Carassius / Cyprinus) is leaping in the foreground, frozen mid-breach, sunlit water-droplet crown exploding around it, imbricated metallic scales catching rim light. On the dock, a happy sesame-red Shiba Inu sits in a tiny Jiangnan bamboo hat (douli), curled tail, loyal and cute, looking at the leaping fish. No humans, no faces of people, no signage. Mood: hopeful, premium, first-person fishing life sim. Leave modest negative space in the upper third for a later vector title overlay.

2. store_keyart_portrait_vertical_cover_slimshi.jpg
Exact 1024x1536 vertical JPEG (2:3, Steam Library 600x900 crop-safe, WeChat/Douyin mini-game vertical cover).
Same world, recomposed for portrait: the leaping golden-bronze carp dominates the upper-middle, droplets catching dawn light; the Shiba in the tiny bamboo hat sits lower on wet dock planks; the bent carbon rod creates a strong vertical S-curve. Tall misty bamboo and distant pine hills frame the sides. Hero faces and the fish body MUST stay in the inner 70% height so a 600x900 center crop still reads. Zero text. Warm jade-and-gold palette.

3. store_keyart_ocean_reef_panorama_slimshi.jpg
Exact 1536x1024 landscape JPEG. CRITICAL crop-safe for Steam Library Hero 3840x1240: keep the primary horizon, boat wake, and pelagic fish in a CENTER-WEIGHTED HORIZONTAL BAND (the middle ~42% of the image height). Top and bottom may be sky/underwater that will be cropped away.
Rocky azure Jiangnan-adjacent coast looking toward distant pine islands, crystalline layered sea: above-water golden rim light on basalt and spray, below-water a split-level glimpse of a powerful pelagic tuna and a mahi-mahi / dorado sliding under a glass-clear wave. No text, no lighthouse signage letters, no flags with writing. Epic, wide, silent.

4. store_app_icon_jade_float_koi_slimshi.png
Exact 1024x1024 PNG. ONE single iconic emblem, centered, on a deep Jiangnan ink-jade background that fills the square (this one is an ICON, not a black-cutout sprite — background should be rich dark jade-teal with subtle ink clouds, NOT pure black).
An iconic lacquer-red and gold herabuna fishing float (slender peacock-quill body, red-gold tail) intertwined with a stylized leaping golden koi splash, water crescent, tiny lotus-petal hints. Centered subject with >=8% margin so circular app-icon crops still work. ZERO text, ZERO letters on the float, ZERO numbers on the body. Readable at 32 pixels.
```

---

## Pack G02 — Feature Showcase Banners（4 模式英雄图）

**zip：** `fida_store_packG02_feature_banners_4_slimshi.zip`  
**用途：** Steam About 分区氛围图 + 游戏内 Omni-Navigator 头图（竞技 / 厨房 / 海缸 / 夜院偷鱼）。

```text
Please generate 4 SEPARATE standalone 1536x1024 RGB JPEG images (NOT a 2x2 grid, NOT a collage) and package them into a single zip named fida_store_packG02_feature_banners_4_slimshi.zip.

GLOBAL RULES:
- ZERO text, ZERO letters, ZERO numbers, ZERO watermarks, ZERO UI frames, ZERO 4-grid, ZERO extra variants.
- Cinematic widescreen 1536x1024. Hero content in the inner 80%. Leave a soft dark-to-light gradient in the lower fifth so a later caption bar can sit there without covering faces.
- No people close-ups with readable faces if possible; anglers may appear as small silhouettes or from behind.

1. banner_mode_pvp_arena_dock_slimshi.jpg
Multi-angler competitive tournament at a long weathered Jiangnan wooden dock at sunrise. Four or five carbon rods planted in a synchronized fan, festive cloth pennants and silk streamers with ZERO letters (plain vermilion, gold, and jade fabric only — no glyphs). Morning mist, koi-colored reflections, wet planks, a brass contest gong with no inscription. Mood: festive PvP arena, not esports neon.

2. banner_mode_jiangnan_kitchen_hearth_slimshi.jpg
Warm Jiangnan waterside night kitchen. A thick wooden table beside a bamboo-lattice window; a gleaming forged chef knife on a dark steel, a celadon porcelain oval platter waiting, rising steam catching lantern light, copper wok glow, scallion and ginger still-life. No food labels, no menu boards, no recipes written anywhere. Mouth-watering hearth atmosphere for the 3D cook station.

3. banner_mode_saltwater_reef_aquarium_slimshi.jpg
A royal indoor oceanarium and a connected coastal tide-pool estate: 450nm actinic royal-blue glow over living coral (Acropora, hammer coral), orange clownfish in a rose anemone, a regal blue tang, a giant Tridacna clam mantle iridescing. Crystal water, tiny bubbles, no tank brand logos, no thermometer numbers, no feeding-chart text.

4. banner_mode_night_courtyard_raid_slimshi.jpg
Playful moonlit Jiangnan courtyard koi pond for the "someone else's pond" raid. Stone lantern glow, whitewashed walls, black-tile roofs, lotus pads. Comic slapstick silhouettes in mid-air: a flying raw egg and a floppy napa-cabbage leaf arcing over the water (funny, not gory), a red plastic flip-flop hint on the mossy bank. No exploding gore, no readable graffiti. Mischievous, lantern-gold and indigo.
```

---

## Pack G03 — Spot Postcards A（`ditch` `reservoir` `villa` `surge`）

**zip：** `fida_spots_packG03_postcards_A_4_slimshi.zip`  
**挂载：** `customtex_slimshi.js` `SPOT_CARD_MAP`（文件名必须与现网 1:1，QA 通过后直接替换）。  
来源 `content_slimshi.js` `SPOTS`：路边臭水沟 · 野水库 · 聚源山庄 · Surge 鱼塘。

```text
Please generate 4 SEPARATE standalone 1536x1024 RGB JPEG postcard illustrations (NOT a 2x2 grid) and package them into a single zip named fida_spots_packG03_postcards_A_4_slimshi.zip.

GLOBAL RULES:
- ZERO text, ZERO letters, ZERO numbers, ZERO watermarks, ZERO map pins with labels, ZERO UI frames, ZERO 4-grid.
- Each image is ONE location only, cinematic establishing shot, first-person fishing-game postcard, wet materials, no people in the foreground.
- Exact filenames. 1536x1024.

1. spot_ditch_slimshi.jpg
Roadside drainage ditch at dusty dusk under cloudy grey-violet sky (spot id ditch, 路边臭水沟). A narrow concrete canal with mossy waterline, murky olive water, a bent bicycle wheel and a sad wet sock snagged on rebar (comic junk fishing, not disgusting gore), willow twigs, a cheap plastic stool on the bank. Humble, funny, atmospheric, still inviting to cast.

2. spot_reservoir_slimshi.jpg
Wild mountain reservoir at dawn in thick silver mist (spot id reservoir, 野水库). Reeds, lotus pads, a simple wooden fishing platform, glassy water with a faint float silhouette, layered ink-wash hills. Quiet, lyrical Jiangnan, high-end photography.

3. spot_villa_slimshi.jpg
Exclusive Juyuan Villa golden swim at clear golden-hour (spot id villa, 聚源山庄). Elegant whitewashed courtyard walls, grey clay roof tiles, a private jade-green pond with Kohaku koi and a legendary metallic gold koi ghosting under lotus. Stone lantern, bluestone slabs, no house numbers, no couplets with characters (plain red blank couplet papers are OK if completely unwritten).

4. spot_surge_slimshi.jpg
Private Surge pond on a cloudy morning (spot id surge, Surge 鱼塘). Wide still water the color of dark tea, a sense of a 50 kg monster living in the deep — a huge subsurface shadow and a single huge swirl, heavy wooden piers, no luxury yachts. Ominous, expensive, quiet power.
```

---

## Pack G04 — Spot Postcards B（`harbor` `stream` `ice` `coast`）

**zip：** `fida_spots_packG04_postcards_B_4_slimshi.zip`  
来源：远海 · 山溪 · 冰湖 · 礁石海岸。

```text
Please generate 4 SEPARATE standalone 1536x1024 RGB JPEG postcard illustrations (NOT a 2x2 grid) and package them into a single zip named fida_spots_packG04_postcards_B_4_slimshi.zip.

GLOBAL RULES:
- ZERO text, ZERO letters, ZERO numbers, ZERO watermarks, ZERO UI frames, ZERO 4-grid, ZERO vessel names on hulls, ZERO nautical flags with glyphs.
- Exact filenames. 1536x1024. One location per image.

1. spot_harbor_slimshi.jpg
Open-sea sportfishing at bright morning (spot id harbor, 远海). A clean center-console skiff on cobalt water, vertical-jig rod in a holder, distant pine islands, a NOAA-style yellow weather buoy far off (no lettering on the buoy), flying fish spray. Premium offshore, not a cargo port, not a city skyline.

2. spot_stream_slimshi.jpg
Cold mountain stream in clear morning light (spot id stream, 山溪). Fast oxygenated riffles, wet granite boulders, a fly line unrolling in a graceful loop above pocket water, wild rainbow trout ghosting behind a rock. Ferns, moss, no trail signs.

3. spot_ice_slimshi.jpg
Frozen alpine lake, about minus fifteen, cloudy cold morning (spot id ice, 冰湖). A freshly drilled ice hole with a slush ring, a compact ice rod, a tip-up flag standing (plain red cloth, ZERO letters), a flasher-style sonar housing with a dark unreadable face (no digits). Pale blue snow, distant spruce. Crisp, quiet, serious ice fishing.

4. spot_coast_slimshi.jpg
Rocky surf coast at golden hour (spot id coast, 礁石海岸). Angler-empty basalt ledges, whitewater, kelp, a long spinning rod implied on a rock, schools of mackerel flicking silver under the foam, a sea bass shape in the green water. Mind-the-waves drama, no lighthouse lettering, no warning signs.
```

---

## Pack G05 — Neighbor Postcard + 3 Live Golden-Window Event Cards

**zip：** `fida_spots_packG05_postcard_C_and_events_4_slimshi.zip`  
第 9 个钓点 `neighbor` + 三条真实水文窗（`conditions_slimshi.js`：锋面骤降狂口 · 春汛大潮 · 梅雨溶氧）。

```text
Please generate 4 SEPARATE standalone 1536x1024 RGB JPEG images (NOT a 2x2 grid) and package them into a single zip named fida_spots_packG05_postcard_C_and_events_4_slimshi.zip.

GLOBAL RULES:
- ZERO text, ZERO letters, ZERO numbers, ZERO watermarks, ZERO UI frames, ZERO 4-grid, ZERO weather-app widgets, ZERO barometer dials with numerals.
- Exact filenames. 1536x1024.

1. spot_neighbor_slimshi.jpg
Someone else's private courtyard pond at bright noon (spot id neighbor, 别人家的鱼塘). Over-the-wall peek: fat koi in a neighbor's jade pond, a landing net leaning on whitewashed plaster, a mischievous empty gap in the lotus where a fish just vanished, a distant courtyard cat. Playful trespass mood, not violent, no blood, no TNT branding, no warning posters with writing.

2. event_coldfront_drop_slimshi.jpg
Live tidal/weather GOLDEN WINDOW: a sharp pre-front pressure crash over a Jiangnan reservoir. Bruised purple-slate sky, a knife-edge of cold wind flattening reeds, fish crashing the surface in a feeding frenzy, swallows hunting low, the last gold light under a rolling dark shelf cloud. Dramatic, cinematic, still ZERO lightning-bolt logos and ZERO numbers. This is the "frenzy window" mood: fish binge before the weather breaks.

3. event_spring_king_tide_slimshi.jpg
Spring king-tide golden window on the rocky coast / harbor mouth. Extraordinarily high crystalline tide flooding barnacle-black basalt, emerald water climbing the rocks, schools of baitfish packed against the wall, a heavy surge line, wet kelp banners. Spring blossoms on the headland. Powerful, abundant, no tide-table plaques.

4. event_plum_rain_oxygen_slimshi.jpg
East-Asian plum-rain (meiyu) oxygen window: fine warm drizzle over a misty lotus reservoir, concentric rain-rings oxygenating the surface, fish dimpling in the shallows, willow hair dripping, jade umbrellas of lotus. Soft, lyrical, high-bite drizzle — not a thunderstorm, not a typhoon.
```

---

# ⚡ Priority P1 — 海缸 / 偷鱼闪避 / 拟饵高定 / 精品坊+竞技徽

---

## Pack G06 — Saltwater Reef Estate（独立 4 文件，禁四宫格）

**zip：** `fida_packG06_saltwater_reef_estate_4_slimshi.zip`  
升级旧 Pack S1 的 2048² 四宫格为 **4 张独立文件**。挂海缸潮汐池地面 / 幕墙 / decal。

```text
Please generate 4 SEPARATE standalone images (NOT a 2x2 grid, NOT a texture atlas, NOT a contact sheet) and package them into a single zip named fida_packG06_saltwater_reef_estate_4_slimshi.zip.

GLOBAL RULES:
- ZERO text, ZERO letters, ZERO numbers, ZERO watermarks, ZERO UI frames, ZERO 4-grid.
- PNG cutouts: pure #000000 solid black background, RGB(0,0,0) with zero grey, zero checkerboard, zero white studio sweep. Centered subject, >=8% black margin on ALL four sides. Zero ground-shadow touching the image edges. Zero floor plane.

1. coral_sand_pbr_albedo_slimshi.jpg
Exact 1024x1024 seamless tileable PBR albedo JPEG, orthographic top-down, even lighting, NO vignette, NO perspective, opposite edges MUST match for wrapping.
Fine pale coral sand with crushed white-pink shell hash, tiny sun-bleached coral fragments, foraminifera specks, subtle beige-peach variation. Game-ready terrain albedo, not a photo of a beach with horizon.

2. actinic_reef_backdrop_panorama_slimshi.jpg
Exact 1536x1024 JPEG mural (wide). Deep 450nm royal-blue oceanarium backdrop: hazy distant reef silhouettes, volumetric actinic glow, faint gorgonian fans far away, no fish in the extreme foreground, no aquarium brand, no thermometers. Soft depth, suitable as a 3D skybox/back-wall.

3. giant_clam_tridacna_cutout_slimshi.png
Exact 1024x1024 PNG. ONE single Tridacna giant clam, top-down-ish three-quarter view, vivid electric blue/teal/green undulating mantle with gold-green spots, slightly open valves showing inner nacre. Pure #000000 background, centered, >=8% margin, no sand, no rock, no shadow reaching edges.

4. sea_anemone_tentacles_cutout_slimshi.png
Exact 1024x1024 PNG. ONE single sea anemone crown, top-down: glowing bioluminescent tentacles (rose-pink to acid-green tips) radiating from a squat column. Pure #000000 background, centered, >=8% margin, tentacles fully inside frame, no rock base, no sand.
```

---

## Pack G07 — Raid Slapstick FX + Gorgonian（纯黑底 PNG）

**zip：** `fida_packG07_raid_slapstick_fx_4_slimshi.zip`  
升级旧 Pack S2 四宫格。用于海缸柳珊瑚 + 夜院偷鱼闪避命中 VFX。

```text
Please generate 4 SEPARATE standalone 1024x1024 PNG images (NOT a 2x2 grid) and package them into a single zip named fida_packG07_raid_slapstick_fx_4_slimshi.zip.

GLOBAL RULES FOR ALL 4:
- Pure #000000 solid black background, RGB(0,0,0), zero grey, zero checkerboard, zero studio floor.
- ONE single object per file, centered, >=8% black margin on all four sides.
- Zero ground shadow touching edges, zero reflection plane, zero text, zero letters, zero numbers, zero watermarks, zero 4-grid.
- Translucent materials (egg, cabbage water) should be painted AGAINST black so our alpha-unmultiply script can extract clean glass edges with zero dark halo.

1. gorgonian_sea_fan_cutout_slimshi.png
ONE lacy purple-to-crimson Gorgonian sea fan coral, front orthographic view, intricate fractal branches, fully inside frame.

2. slapstick_egg_yolk_splatter_slimshi.png
ONE slapstick impact: a cracked raw egg mid-splatter — translucent golden yolk dome, viscous egg-white strands, a few shell shards. Cartoon-physics but physically pretty. Not gore. Against pure black.

3. slapstick_cabbage_leaf_splat_slimshi.png
ONE wet wilted napa-cabbage leaf stuck as if slapped onto glass, droplets, ribbed pale-green leaf, comic and juicy, not rotting.

4. slapstick_flipflop_sole_slimshi.png
Bottom sole of ONE bright summer flip-flop (hot coral / lemon), molded herringbone tread, a few grains of wet sand in the grooves, orthographic underside view. No brand logos, no size numbers, no wordmarks.
```

---

## Pack G08 — Lure Atelier Colorways（4 高定涂装）

**zip：** `fida_packG08_lure_atelier_colorways_4_slimshi.zip`  
精确对齐 `armory_slimshi.js`：

| id | 中文 | 3D 色 |
| --- | --- | --- |
| `noctilucent_jade` | 夜光翡翠荧光背 | `#aaffcc` + emissive `#00ff88` |
| `redhead_pearl` | 红头珍珠白必杀 | 珍珠白 + 红头 emissive |
| `electro_gold` | 24K 电镀流金鳞 | `#ffd700` metalness 1 |
| `firetiger` | 烈焰荧光虎纹 | `#ff8800` + emissive `#ff4400` |

```text
Please generate 4 SEPARATE standalone 1536x1024 RGB JPEG studio product photographs (NOT a 2x2 grid) and package them into a single zip named fida_packG08_lure_atelier_colorways_4_slimshi.zip.

GLOBAL RULES:
- ZERO text, ZERO letters, ZERO numbers, ZERO watermarks, ZERO hangtags, ZERO 4-grid, ZERO extra lures in the frame.
- Each frame: ONE single 110mm-class floating minnow hardbait (classic Japanese jerkbait proportions) on a seamless dark slate tabletop, three-quarter hero angle, treble hooks hanging naturally, split ring glints, 3D holographic scale foil where specified.
- Macro commercial tackle-catalog lighting (softbox + cool rim). Exact filenames.

1. lure_colorway_noctilucent_jade_slimshi.jpg
Noctilucent Jade colorway: pale mint-jade body (#aaffcc) with a glowing emerald-cyan dorsal stripe (emissive #00ff88 vibe), translucent belly, faint moonlight phosphor specks along the lateral line. Looks like it would glow in a night-time tackle box.

2. lure_colorway_redhead_pearl_slimshi.jpg
Redhead Pearl colorway: snow-pearl white flanks with a dense candy-apple red head (the classic "red head white body" killer), pearl essence belly, tiny 3D scale foil, black bead eye. Tournament legend look.

3. lure_colorway_electro_gold_slimshi.jpg
Electro Gold colorway: full 24K electroplated liquid-gold scales, mirror metalness, champagne-gold gill plate, dark trebles. Luxury jewelry-object, not a cheap gold paint.

4. lure_colorway_firetiger_slimshi.jpg
Firetiger colorway: chartreuse-orange body, bold black tiger bars, hot-orange belly, fire-red throat, fluorescent green-yellow back. Classic muskie/bass firetiger, saturated and predatory.
```

---

## Pack G09 — Boutique + Arena Emblems（1024² 黑底 PNG）

**zip：** `fida_packG09_boutique_and_arena_emblems_4_slimshi.zip`  
`wealthhub_slimshi.js`：`starter_pack_v1` / `monthly_pass_30d` / `season_pass_s1` + `arena_slimshi.js` 冠军徽。

```text
Please generate 4 SEPARATE standalone 1024x1024 PNG emblem cutouts (NOT a 2x2 grid) and package them into a single zip named fida_packG09_boutique_and_arena_emblems_4_slimshi.zip.

GLOBAL RULES FOR ALL 4:
- Pure #000000 solid black background. ONE single emblem centered, >=8% margin, no floor shadow touching edges.
- ZERO text, ZERO letters, ZERO numbers, ZERO Latin, ZERO Chinese, ZERO watermarks, ZERO 4-grid.
- Ornate but readable at 64 pixels. Enamel + lacquer + gold-leaf game-icon quality.

1. emblem_starter_bamboo_creel_slimshi.png
A compact Jiangnan bamboo fishing creel (woven fish basket) with a tiny gold-seal knot and a miniature douli hat charm on the lid. Founder / first-cast memorial object. Warm bamboo, cinnabar cord, no writing on the seal face (blank red wax).

2. emblem_monthly_jade_token_slimshi.png
A round celadon-jade monthly-pass token / bi-disc with a luminous moon-white core and a tiny herabuna float silhouette in relief. Cool jade, silver rim, no calendar numbers.

3. emblem_season_golden_scroll_slimshi.png
A four-seasons angler pass object: a rolled golden silk handscroll with sakura-and-snow lacquer ends, a jade latch, faint koi watermark in the silk (pattern only, not characters). Collector badge.

4. emblem_arena_champion_trophy_slimshi.png
Twin-handled miniature golden angler trophy cup with a leaping carp on the lid, olive-leaf wreath, ruby enamel base. Championship object for the PvP dock arena. No place-numbers, no "1st", no plaques with letters.
```

---

# 🎨 Priority P2 — 江南八大名肴 + 萌宠穿搭 + 3D 水体/鳞片

厨房来源 `cook_slimshi.js` `COOKS`：凤凰四季 `siji` · 嘉华小吃 `jiahua` · 老兵牛蹄 `niuti` · 淘米捞 `taomilao`。  
菜品 ID 来源 `dishes_slimshi.js` `DISHES`，文件名对齐现网 `DISH_CARD_MAP`（QA 后直接替换点菜器缩略图）。

---

## Pack G10 — 江南名肴 A（清蒸 / 松鼠 / 红烧 / 酸菜）

**zip：** `fida_packG10_jiangnan_dishes_A_4_slimshi.zip`

```text
Please generate 4 SEPARATE standalone 1536x1024 RGB JPEG studio culinary photographs (NOT a 2x2 grid) and package them into a single zip named fida_packG10_jiangnan_dishes_A_4_slimshi.zip.

GLOBAL RULES:
- ZERO text, ZERO letters, ZERO numbers, ZERO watermarks, ZERO menu cards, ZERO chopsticks wrappers with logos, ZERO 4-grid.
- Michelin-documentary food photography, Jiangnan porcelain, steam and glaze you can almost smell. One plated finished dish per frame, 45-degree hero, dark walnut table, lantern-warm key light.
- Exact filenames (these replace live #cook picker cards).

1. dish_card_steamed_whole_fish_premium_slimshi.jpg
Dish id qingzheng / 清蒸鱼, kitchen siji (Fenghuang Siji, Cantonese steam). A whole steamed sea perch on celadon oval, three back scores, ginger silk and scallion ribbons, soy pooling, a ladle of smoking hot oil just hitting the onion so it blooms. Pristine, delicate, not soggy.

2. dish_card_squirrel_cut_fish_premium_slimshi.jpg
Dish id songshu / 松鼠鳜鱼, kitchen taomilao. A squirrel-cut mandarin fish (Siniperca) blooming open after deep-fry, head off, crosshatched flesh standing up like a pine cone, bright sweet-and-sour tomato glaze, pine nuts, tail up. Suzhou banquet showpiece.

3. dish_card_red_braised_fish_premium_slimshi.jpg
Dish id hongshao / 红烧鱼, kitchen niuti. Whole carp in a sand-pot, old braising liquor reduced to a lacquer that coats a spoon, scallion knots, rock sugar sheen, deep amber-red. Homestyle luxury.

4. dish_card_pickled_mustard_fish_premium_slimshi.jpg
Dish id suancai / 酸菜鱼, kitchen niuti. A huge white bowl of pickled-mustard fish: snow-white grass-carp slices just turned opaque, sour pickled mustard greens, a crown of dried chilli and Sichuan pepper with a ladle of roaring hot oil pouring on, bubbling red. Steam explosion.
```

---

## Pack G11 — 江南名肴 B（剁椒头 / 万州烤鱼 / 鱼汤 / 椒盐炸）

**zip：** `fida_packG11_jiangnan_dishes_B_4_slimshi.zip`

```text
Please generate 4 SEPARATE standalone 1536x1024 RGB JPEG studio culinary photographs (NOT a 2x2 grid) and package them into a single zip named fida_packG11_jiangnan_dishes_B_4_slimshi.zip.

GLOBAL RULES:
- ZERO text, ZERO letters, ZERO numbers, ZERO watermarks, ZERO 4-grid, ZERO branded soda cans, ZERO chili-oil labels.
- Same Jiangnan food-photography language as Pack G10. Exact filenames.

1. dish_card_duojiao_slimshi.jpg
Dish id duojiao / 剁椒鱼头, kitchens niuti + siji. A split bighead-carp head buried under a thick blanket of chopped red pickled chilli, steam, scallion, a sheen of hot oil. Bold Hunan-Jiangnan banquet energy, appetizing not scary.

2. dish_card_kaoyu_slimshi.jpg
Dish id kaoyu / 万州烤鱼, kitchen jiahua. Butterflied grilled fish in a rectangular iron tray over charcoal glow, bubbling chili oil, dried chilli, Sichuan pepper, bean sprouts and lotus root on the side of the tray. Street-night aliveness.

3. dish_card_milky_soup_slimshi.jpg
Dish id yutang / 豆腐鱼汤, kitchens niuti + siji. A milky-white fish and tofu soup in a rustic ceramic bowl, tiny oil stars, silken tofu cubes, a small crucian or perch fried-then-boiled until the broth is opalescent, scallion. Comfort, winter, quiet luxury.

4. dish_card_zha_slimshi.jpg
Dish id zha / 椒盐炸鱼, kitchen jiahua. Salt-and-pepper fried whole small crucian or hairtail, shatter-crisp amber fins, paper boat, chili flakes and garlic crumbs, oil halo. Eat-it-while-it-spits street energy.
```

---

## Pack G12 — 萌宠岸边新穿搭 + 3D 焦散 / 虹彩鳞片 UV

**zip：** `fida_packG12_pet_outfits_and_3d_caustics_4_slimshi.zip`  
穿搭对齐 `PET_COMPANIONS.shiba` / `calico` + 精品坊 `starter_pack_v1`（柴犬竹斗笠）与 `cosmetic_pet_wardrobe`（斗笠铃铛礼盒）。  
3D：增强 `water_caustics_tile` 的双层焦散 + 新虹彩珍珠母鳞片 UV。

```text
Please generate 4 SEPARATE standalone images (NOT a 2x2 grid) and package them into a single zip named fida_packG12_pet_outfits_and_3d_caustics_4_slimshi.zip.

GLOBAL RULES:
- ZERO text, ZERO letters, ZERO numbers, ZERO watermarks, ZERO 4-grid, ZERO brand logos on hats or bells.
- Pet cards: adorable, anatomically stable faces, no extra limbs, no garbled patterns that look like letters on fabric.

1. pet_outfit_shiba_bamboo_gilt_hat_slimshi.jpg
Exact 1536x1024 JPEG. Studio waterside portrait of the sesame-red Shiba Inu (赤柴·旺柴) wearing a tiny Jiangnan bamboo douli hat with a gilt-thread chin cord and a blank red lacquer charm (NO characters on the charm). Sitting on wet dock planks, curled tail, loyal smile, dawn mist. This is the First Cast Memorial Pack pet hat.

2. pet_outfit_calico_lantern_bell_cape_slimshi.jpg
Exact 1536x1024 JPEG. The plush Jiangnan calico cat (江南三花·团子, mismatched jewel eyes) in festive wardrobe: a miniature bamboo hat, a tiny champagne brass bell on a red cord, and a short lantern-silk cape (plain vermilion/gold weave, ZERO glyphs). Sitting on bluestone beside a koi pond at lantern hour. Cute, premium, not Halloween costume.

3. water_dual_caustics_tile_slimshi.jpg
Exact 1024x1024 seamless tileable JPEG, orthographic, even lighting, NO vignette, opposite edges MUST wrap.
Dual-layer underwater caustics: a sharp high-frequency solar-caustic web over a softer low-frequency rolling caustic, cyan-white on deep teal-black, like two overlapping pool-light projections. Game shader texture, not a photo of a swimming pool with walls.

4. fish_scale_iridescent_nacre_uv_slimshi.jpg
Exact 1024x1024 seamless tileable JPEG, orthographic, even lighting, wrapping edges.
Iridescent nacreous fish-scale UV: overlapping cycloid scales with guanine pearl, faint rainbow thin-film (rose/teal/gold), micro-edge occlusion, suitable as a repeating albedo for 3D fish skin. No eyes, no fins, no whole fish, no text.
```

---

## 机主自检（每包下载后花 10 秒）

下载完一个 zip，快速确认这 4 点再丢进仓库：

1. zip **文件名一字不差**（含 `_slimshi.zip`）。
2. 里面正好 **4 个文件**，文件名与本表一致，**不是**一张四宫格。
3. 画面上 **没有任何字**（含衣服纹样、浮漂格子、碗底印章里的伪汉字）。
4. PNG 背景是 **死黑** 而不是灰棚或透明棋盘。

有一张不合格就 **只重刷那一包**（再贴同一代码块），不要四包混在一轮对话里。

---

## 工程侧回填（机主不用填，agent 用）

生图回仓后由 agent 执行，不在本文件改代码：

- 商店母版 → `release_slimshi/steam_slimshi/make_capsules_slimshi.py` 裁 Header / Capsule / Hero / Library 竖图并叠矢量标题。
- 钓点明信片 → 覆盖 `assets_slimshi/custom_slimshi/spot_*.jpg`（`SPOT_CARD_MAP`）。
- 菜卡 → 覆盖 `DISH_CARD_MAP` 对应 jpg。
- PNG cutout → 去黑底 + 反预乘，挂海缸 / slapstick / emblem。
- 拟饵色卡 → `armory_slimshi.js` 色卡预览 + `customtex_slimshi.js` stem。
- 消耗完毕的 `.zip` 用 Python `unlink` 删除，不进 git。
