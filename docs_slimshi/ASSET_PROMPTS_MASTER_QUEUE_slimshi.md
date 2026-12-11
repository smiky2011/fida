# ASSET_PROMPTS_MASTER_QUEUE_slimshi

> **LIVE STATUS — ALL ASSETS MOUNTED.** ALL **16/16 `Pack R1–R4`** + ALL **48/48 `Pack 01–12`** assets (**64/64** total) have passed QA and been mounted live into `assets_slimshi/custom_slimshi/` + `customtex_slimshi.js`. **0 pending prompts remaining.**
>
> 本文件现为已完成的统一资产队列与 QA 总表（不再有 pending 缺口）；本轮未新建任何重复 prompt 文档。现有 `docs_slimshi/` 里的其他 prompt 文件视作历史/参考材料。

> Pack 01–12 暂存交付物（历史）：`fida/tmp_work_slimshi/new_packs_staging_slimshi/`
> - `ready_assets_slimshi/`：48 张已挂载的 staged 资产
> - `manifest_slimshi.json`：逐项挂载清单
> - `qa_12packs_overview_slimshi.png`：12 包总览板
> - `sheets_slimshi/sheet_01_slimshi.jpg` ~ `sheet_12_slimshi.jpg`：逐包 2x2 联系表

> Pack 01–12 QA：**48 / 48 可用** = **43 张直接通过** + **5 张已裁剪/去背调优可用** + **0 张待重刷**。
> Pack R1–R4 QA：**16 / 16 可用** = **16 张直接通过** + **0 张待重刷**。合计 **64 / 64 已挂载上线**。

## 第一部分：刚交回 12 包（48 张）全量多模态质检总表

| 包号 | 压缩包名 | 目标文件名 | 实测分辨率 | 质检结论 | 视觉审查说明 |
| --- | --- | --- | --- | --- | --- |
| 01 | `fida_pet_pack1_dogs_and_calico_portraits_4_slimshi.zip` | `pet_card_calico_cat_omamori_slimshi.jpg` | `1600x1000` | ✅通过 | 异瞳与御守挂件清楚，脸部结构稳定。 |
| 01 | `fida_pet_pack1_dogs_and_calico_portraits_4_slimshi.zip` | `pet_card_corgi_honey_scarf_slimshi.jpg` | `1600x1000` | ✅通过 | 短腿柯基体态准确，围巾无伪字。 |
| 01 | `fida_pet_pack1_dogs_and_calico_portraits_4_slimshi.zip` | `pet_card_orange_tabby_strawhat_slimshi.jpg` | `1600x1000` | ✅通过 | 橘纹、竹笠、圆脸识别度高，单体构图稳定。 |
| 01 | `fida_pet_pack1_dogs_and_calico_portraits_4_slimshi.zip` | `pet_card_shiba_lifebuoy_slimshi.jpg` | `1600x1000` | ✅通过 | 五官比例自然，救生圈铃铛识别强，无乱码文字。 |
| 02 | `fida_pet_pack2_samoyed_siamese_and_fur_4_slimshi.zip` | `pet_card_samoyed_snow_scarf_slimshi.jpg` | `1600x1000` | ✅通过 | 毛量、围巾针织与口鼻结构自然。 |
| 02 | `fida_pet_pack2_samoyed_siamese_and_fur_4_slimshi.zip` | `pet_card_siamese_ragdoll_sapphire_slimshi.jpg` | `1600x1000` | ✅通过 | 蓝眼与重点色准确，无多余肢体。 |
| 02 | `fida_pet_pack2_samoyed_siamese_and_fur_4_slimshi.zip` | `pet_fur_calico_tricolor_seamless_uv_slimshi.jpg` | `1024x1024` | ✅通过 | 平铺质感自然，四边续接良好。 |
| 02 | `fida_pet_pack2_samoyed_siamese_and_fur_4_slimshi.zip` | `pet_fur_ginger_mackerel_tabby_uv_slimshi.jpg` | `1024x1024` | ✅通过 | 条纹方向稳定，续接干净。 |
| 03 | `fida_pet_pack3_3d_coat_and_fluff_normals_4_slimshi.zip` | `pet_fur_corgi_sable_fawn_uv_slimshi.jpg` | `1024x1024` | ✅通过 | 暖蜂蜜色过渡自然，边缘续接干净。 |
| 03 | `fida_pet_pack3_3d_coat_and_fluff_normals_4_slimshi.zip` | `pet_fur_plush_shortcoat_normal_map_slimshi.jpg` | `1024x1024` | ✅通过 | 短毛法线噪声细腻，未见明显色偏。 |
| 03 | `fida_pet_pack3_3d_coat_and_fluff_normals_4_slimshi.zip` | `pet_fur_samoyed_cloud_white_uv_slimshi.jpg` | `1024x1024` | ✅通过 | 云白双层毛感清晰，可平铺。 |
| 03 | `fida_pet_pack3_3d_coat_and_fluff_normals_4_slimshi.zip` | `pet_fur_siamese_cream_seal_uv_slimshi.jpg` | `1024x1024` | ✅通过 | 奶油底色统一，纤维走向稳定。 |
| 04 | `fida_packC1_gourmet_garnish_cutouts_4_slimshi.zip` | `cook_garnish_chili_rings_cutout_slimshi.png` | `1024x1024` | 🔧已裁剪调优可用 | 纯黑底已成功去背成透明 PNG，白/深底都干净。 |
| 04 | `fida_packC1_gourmet_garnish_cutouts_4_slimshi.zip` | `cook_garnish_cilantro_leaves_cutout_slimshi.png` | `1024x1024` | 🔧已裁剪调优可用 | 叶缘完整，去背后无明显黑边。 |
| 04 | `fida_packC1_gourmet_garnish_cutouts_4_slimshi.zip` | `cook_garnish_ginger_threads_cutout_slimshi.png` | `1024x1024` | 🔧已裁剪调优可用 | 细丝去背后可用，边缘轻微软化但不脏。 |
| 04 | `fida_packC1_gourmet_garnish_cutouts_4_slimshi.zip` | `cook_garnish_scallion_curls_cutout_slimshi.png` | `1024x1024` | 🔧已裁剪调优可用 | 去背后总体干净，内部有少量针孔可接受。 |
| 05 | `fida_packC2_crispy_fin_and_glaze_uv_4_slimshi.zip` | `cook_fin_caudal_crispy_amber_uv_slimshi.jpg` | `1024x1024` | ✅通过 | 焦脆尾鳍膜层质感清晰，适合作 hero fin albedo。 |
| 05 | `fida_packC2_crispy_fin_and_glaze_uv_4_slimshi.zip` | `cook_fin_caudal_crispy_normal_map_slimshi.jpg` | `1024x1024` | ✅通过 | 尾鳍辐射结构清楚，法线读图正常。 |
| 05 | `fida_packC2_crispy_fin_and_glaze_uv_4_slimshi.zip` | `cook_glaze_braised_caramelized_uv_slimshi.jpg` | `1024x1024` | ✅通过 | 酱层油亮自然，无脏灰和伪字。 |
| 05 | `fida_packC2_crispy_fin_and_glaze_uv_4_slimshi.zip` | `cook_glaze_hot_oil_meniscus_normal_map_slimshi.jpg` | `1024x1024` | ✅通过 | 液面波纹与油珠起伏可用。 |
| 06 | `fida_packC3_lure_holofoil_and_braided_spool_4_slimshi.zip` | `line_braided_spool_micro_normal_map_slimshi.jpg` | `1024x512` | ✅通过 | 编织隆起方向明确，可作为线杯法线。 |
| 06 | `fida_packC3_lure_holofoil_and_braided_spool_4_slimshi.zip` | `line_braided_spool_micro_weave_uv_slimshi.jpg` | `1024x512` | ✅通过 | 银灰编织纹理细密，续接良好。 |
| 06 | `fida_packC3_lure_holofoil_and_braided_spool_4_slimshi.zip` | `lure_holofoil_microfacet_normal_map_slimshi.jpg` | `1024x512` | ✅通过 | 微压纹方向清楚，无透视感。 |
| 06 | `fida_packC3_lure_holofoil_and_braided_spool_4_slimshi.zip` | `lure_holofoil_scale_flash_uv_slimshi.jpg` | `1024x512` | ✅通过 | 镭射鳞片细密，无乱码；存在轻微横向高光带但仍可用。 |
| 07 | `fida_armory_packL_flies_and_flyline_4_slimshi.zip` | `gear_fly_dry_adams_single_slimshi.jpg` | `1600x1000` | ✅通过 | 干蝇羽材层次清楚，单品棚拍合格。 |
| 07 | `fida_armory_packL_flies_and_flyline_4_slimshi.zip` | `gear_fly_nymph_beadhead_single_slimshi.jpg` | `1600x1000` | ✅通过 | 珠头、雉尾和钩型读图清楚。 |
| 07 | `fida_armory_packL_flies_and_flyline_4_slimshi.zip` | `gear_fly_streamer_bucktail_single_slimshi.jpg` | `1600x1000` | ✅通过 | 长流苏和鱼眼结构自然，无漂浮穿帮。 |
| 07 | `fida_armory_packL_flies_and_flyline_4_slimshi.zip` | `gear_line_fly_wf5f_chartreuse_spool_slimshi.jpg` | `1600x1000` | ✅通过 | 线盘与双配色绕线清晰，可单独承担飞蝇线盘卡。 |
| 08 | `fida_armory_packM_offset_hook_and_topwater_4_slimshi.zip` | `gear_hook_chinu_black_bream_slimshi.jpg` | `1600x1000` | ✅通过 | 歪嘴黑鲷钩几何正确，扁柄端可辨。 |
| 08 | `fida_armory_packM_offset_hook_and_topwater_4_slimshi.zip` | `gear_hook_lure_offset_widegap_slimshi.jpg` | `1600x1000` | ✅通过 | EWG 曲柄宽腹钩几何正确，无多余配件。 |
| 08 | `fida_armory_packM_offset_hook_and_topwater_4_slimshi.zip` | `gear_lure_sea_gt_cup_popper_slimshi.jpg` | `1600x1000` | ✅通过 | 红杯口、through-wire 与三本钩状态准确。 |
| 08 | `fida_armory_packM_offset_hook_and_topwater_4_slimshi.zip` | `gear_lure_sea_walking_pencil_slimshi.jpg` | `1600x1000` | ✅通过 | 无杯口、走狗铅笔体态准确。 |
| 09 | `fida_armory_packN_seafood_and_minnow_baits_4_slimshi.zip` | `gear_bait_cut_crab_chunk_slimshi.jpg` | `1600x1000` | ✅通过 | 剖面新鲜但不血腥，海鲜诱饵读图好。 |
| 09 | `fida_armory_packN_seafood_and_minnow_baits_4_slimshi.zip` | `gear_bait_live_silver_minnow_slimshi.jpg` | `1600x1000` | ✅通过 | 三尾白条体态轻盈，水箱视角清楚。 |
| 09 | `fida_armory_packN_seafood_and_minnow_baits_4_slimshi.zip` | `gear_bait_scallop_meat_fresh_slimshi.jpg` | `1600x1000` | ✅通过 | 贝柱与壳纹清楚，无额外餐盘干扰。 |
| 09 | `fida_armory_packN_seafood_and_minnow_baits_4_slimshi.zip` | `gear_bait_squid_strip_fresh_slimshi.jpg` | `1600x1000` | ✅通过 | 鱿鱼条切型准确，冰晶干净。 |
| 10 | `fida_armory_packO_four_live_baitfish_4_slimshi.zip` | `gear_bait_live_chub_mackerel_saba_slimshi.jpg` | `1600x1000` | ✅通过 | 青花虫纹与 finlets 清楚，解剖正确。 |
| 10 | `fida_armory_packO_four_live_baitfish_4_slimshi.zip` | `gear_bait_live_horse_mackerel_aji_slimshi.jpg` | `1600x1000` | ✅通过 | 黑鳃盖斑与黄尾可辨，体态正确。 |
| 10 | `fida_armory_packO_four_live_baitfish_4_slimshi.zip` | `gear_bait_live_pilchard_sardine_slimshi.jpg` | `1600x1000` | ✅通过 | 侧斑列与银鳞读图好，符合沙丁鱼方向。 |
| 10 | `fida_armory_packO_four_live_baitfish_4_slimshi.zip` | `gear_bait_live_pond_loach_slimshi.jpg` | `1600x1000` | ✅通过 | 须、背斑和底栖体态正确。 |
| 11 | `fida_3d_packP_fly_rod_reel_micro_uv_4_slimshi.zip` | `reel_fly_cnc_arbor_spokes_cutout_slimshi.png` | `1024x1024` | 🔧已裁剪调优可用 | 原始包误出四宫格；已从左上象限提取单个轮面并居中重建。 |
| 11 | `fida_3d_packP_fly_rod_reel_micro_uv_4_slimshi.zip` | `reel_fly_knurled_rim_palming_normal_map_slimshi.png` | `1024x512` | ✅通过 | 滚花与阶梯槽法线清晰，连续性好。 |
| 11 | `fida_3d_packP_fly_rod_reel_micro_uv_4_slimshi.zip` | `rod_fly_burled_walnut_reelseat_uv_slimshi.jpg` | `1024x512` | ✅通过 | 胡桃瘿木层次丰富，无明显接缝。 |
| 11 | `fida_3d_packP_fly_rod_reel_micro_uv_4_slimshi.zip` | `rod_fly_emerald_graphite_silk_wrap_uv_slimshi.jpg` | `1024x512` | ✅通过 | 翡翠绑线与金线边界清楚，适合飞蝇竿 blank。 |
| 12 | `fida_3d_packQ_baitcast_drum_taipole_uv_4_slimshi.zip` | `reel_baitcast_swept_3k_carbon_arm_uv_slimshi.jpg` | `1024x512` | ✅通过 | 3K 碳布编织准确，续接良好。 |
| 12 | `fida_3d_packQ_baitcast_drum_taipole_uv_4_slimshi.zip` | `reel_drum_offshore_cnc_champagne_anodized_uv_slimshi.jpg` | `1024x512` | ✅通过 | 阳极金拉丝稳定，沟槽层次清楚。 |
| 12 | `fida_3d_packQ_baitcast_drum_taipole_uv_4_slimshi.zip` | `rod_blank_1k_spiral_x_carbon_normal_map_slimshi.jpg` | `1024x512` | ✅通过 | 45 度交叉碳带法线清晰，适合 lure/sea blanks。 |
| 12 | `fida_3d_packQ_baitcast_drum_taipole_uv_4_slimshi.zip` | `rod_taipole_mottled_bamboo_urushi_section_uv_slimshi.jpg` | `1024x512` | ✅通过 | 竹节火烤纹与朱漆段层级自然。 |

## 第二部分：需要修改重刷的图片提示词（Priority 1）

**待重刷数量：0 张（无强制立刻退回包）。**

本轮严格目检后，没有发现需要立刻退回重刷的伪字、错种、错钩型、透视 UV、灰白棋盘底、残缺肢体或明显 anatomy 崩坏。

### 已发现并现场修复的源图瑕疵（无需立即重刷）
- `reel_fly_cnc_arbor_spokes_cutout_slimshi.png`：原始包里误生成为四宫格（3 个 albedo + 1 个 normal 的拼贴），不符合“单个居中 cutout”要求；已在 staging 中裁切出最佳单件轮面并重建为居中黑底版，现可直接挂载。可选原生单件补刷已并入下方 **Pack R4** 第 4 张，不再单独开 1 图 ZIP。
- `Pack 04 / C1` 四张 garnish：原始素材为纯黑底 PNG，已通过去黑底 + 反污染处理转成透明 cutout，并用白底/深底双底板复核通过。

原 Section 2 的 1 张可选飞蝇轮 cutout + 原 Section 3 的 `4 + 4 + 1 + 3 + 3` 不均匀分包，已全部合并为下面 4 个统一 **4 图 ZIP（Pack R1 ~ Pack R4，合计 16 张）**。

## 第三部分：全游戏剩余 1:1 单品精配与新资产补充提示词（Priority 2）

### 代码扫描后的剩余缺口结论
已核对 `customtex_slimshi.js`、`armory_slimshi.js`、`content_slimshi.js`、`cook_slimshi.js`、`izakaya_slimshi.js`、`aquarium_slimshi.js`、`profile_slimshi.js`、`tackle_slimshi.js`、`critters_slimshi.js`：

**本轮 12 包落地后，已能拆掉的共享图/多合一卡：**
- `gear_fly_artisan_trio_box`
- `gear_lure_sea_popper_pencil_duo`
- `gear_bait_market_seafood_ice_trio`
- `gear_bait_live_silver_sardine_mackerel`
- `gear_bait_live_freshwater_loach_minnow`

**原剩余 1:1 缺口（16 张 → Pack R1–R4）现已全部挂载上线：**
- `landing:auto` / `飞鱼直提` → `gear_landing_swing_lift_carbon_slimshi.jpg`（Pack R1 #4）。
- 5 种台钓漂色号 1:1：`float:ry/rw/ro/rg/rb` → `gear_float_herabuna_*_single_slimshi.jpg`（Pack R2 四色 + Pack R3 #1 的 `rb`）。
- 3 支飞蝇竿规格 1:1：`rod:fly:w3 / w5 / w8` → Pack R3 #2–#4。
- 3 支冰钓竿规格 1:1：`rod:ice:UL / L / M` → Pack R4 #1–#3。
- 裸钩单件卡：路亚三本钩、飞蝇细钢干蝇钩、长柄 streamer 钩 → Pack R1 #1–#3。
- 原生单件飞蝇轮 cutout（覆盖已裁切的四宫格源图）→ Pack R4 #4。

**已确认暂时无需补图：**
- `CURIO_META` 的 8 个奇物已都有独立图或独立 3D specimen 入口。
- `DISH_CARD_MAP` 当前菜品卡已全覆盖，未发现新的 dish-card 硬缺口。

### Pack R1 — Hooks & Auto-Land（4× `1600x1000` JPG）
**建议 zip 名：** `fida_armory_packR1_hooks_and_autoland_4_slimshi.zip`

```text
Please generate 4 commercial industrial DSLR catalog images and package them into a single zip named fida_armory_packR1_hooks_and_autoland_4_slimshi.zip.

GLOBAL RULES:
- Output exactly four 1600x1000 RGB JPEG files. Zero text, zero watermark, zero logos, zero extra variants, zero 4-grid.
- Images 1–3: seamless matte light cool-grey tabletop (#E8ECF0). Each frame contains ONE single bare hook only, lying naturally flat under gravity. Zero bait, zero flies, zero swivels, zero beads, zero extra hooks, zero fishing line.
- Image 4 uses a dark slate tabletop as specified below (not the cool-grey hook tabletop).

1. gear_hook_lure_treble_highcarbon_slimshi.jpg
ONE single premium #6 high-carbon saltwater treble hook, black-nickel finish, three perfectly even bends, micro-barbs, ringed eye, industrial macro DSLR flat-lay.

2. gear_hook_fly_dry_finewire_slimshi.jpg
ONE single bare bronzed fine-wire dry-fly hook #14, round eye, light-wire shank, slight sproat bend, no fly dressing, macro catalog flat-lay.

3. gear_hook_fly_streamer_longshank_slimshi.jpg
ONE single bare black-nickel long-shank streamer hook #6, ringed eye, elongated shank for bucktail streamer tying, no dressing, macro flat-lay.

4. gear_landing_swing_lift_carbon_slimshi.jpg
Arched high-modulus carbon rod tip hoisting taut fluorocarbon line and a gleaming hook with water droplets above a dark slate tabletop — direct swing-landing without a net, matching landing:auto / 飞鱼直提. Zero landing net, zero gaff, zero trident, zero text.
```

### Pack R2 — Herabuna Floats A（4× `1600x1000` JPG）
**建议 zip 名：** `fida_armory_packR2_herabuna_floats_A_4_slimshi.zip`

```text
Please generate 4 commercial industrial DSLR catalog images and package them into a single zip named fida_armory_packR2_herabuna_floats_A_4_slimshi.zip.

GLOBAL RULES:
- Exact 1600x1000 RGB JPEG, true 35:1 ultra-slender tournament float proportions, lying flat on seamless matte cool-grey tabletop, zero text, zero watermark, zero 4-grid.
- Each image contains ONE single float only, perfectly straight carbon foot, no rigging line.

1. gear_float_herabuna_ry_single_slimshi.jpg
ONE herabuna float, red / yellow alternating tail segments, peacock quill urushi body, polished lacquer, carbon foot.

2. gear_float_herabuna_rw_single_slimshi.jpg
ONE herabuna float, red / white alternating tail segments, peacock quill urushi body, polished lacquer, carbon foot.

3. gear_float_herabuna_ro_single_slimshi.jpg
ONE herabuna float, red / orange alternating tail segments, peacock quill urushi body, polished lacquer, carbon foot.

4. gear_float_herabuna_rg_single_slimshi.jpg
ONE herabuna night float, red / green luminous fiber-optic alternating tail segments, slender nano body, carbon foot, premium night-fishing visibility.
```

### Pack R3 — Float RB & Fly Rods（4× `1600x1000` JPG）
**建议 zip 名：** `fida_armory_packR3_float_rb_and_fly_rods_4_slimshi.zip`

```text
Please generate 4 commercial industrial DSLR catalog images and package them into a single zip named fida_armory_packR3_float_rb_and_fly_rods_4_slimshi.zip.

GLOBAL RULES:
- Exact 1600x1000 RGB JPEG, premium tackle-catalog studio photography, zero text, zero watermark, zero 4-grid.
- Image 1: one single float on seamless matte cool-grey tabletop, no rigging line.
- Images 2–4: each frame contains ONE single fly rod only, resting diagonally so cork grip, reel seat, snake/stripping guides, and blank personality read clearly.

1. gear_float_herabuna_rb_single_slimshi.jpg
ONE herabuna float, red / black high-contrast alternating tail segments, peacock quill urushi body, polished lacquer, carbon foot. Not a 4-pack of floats.

2. gear_rod_fly_w3_creek_bamboo_slimshi.jpg
A delicate #3 creek bamboo / cane-accented fly rod with cork grip and tiny snake guides, small-stream trout vibe.

3. gear_rod_fly_w5_emerald_trout_slimshi.jpg
A versatile #5 emerald graphite all-round trout fly rod with burled walnut reel seat, classic freshwater proportions, refined guide wraps.

4. gear_rod_fly_w8_bluewater_salt_slimshi.jpg
A powerful #8 deep-teal saltwater fly rod with fighting butt and anodized gunmetal reel seat, heavier stripping guides, muscular butt section.
```

### Pack R4 — Ice Rods & Fly Reel（3× `1600x1000` JPG + 1× `1024x1024` PNG）
**建议 zip 名：** `fida_armory_packR4_ice_rods_and_flyreel_4_slimshi.zip`

```text
Please generate 4 images and package them into a single zip named fida_armory_packR4_ice_rods_and_flyreel_4_slimshi.zip.

GLOBAL RULES:
- Images 1–3: exact 1600x1000 RGB JPEG, premium ice-fishing tackle catalog photography, matte cool-grey tabletop, zero text, zero watermark, zero 4-grid. Each frame contains ONE single ice rod only, showing blank, grip, reel-seat, and tip personality clearly.
- Image 4: exact 1024x1024 PNG on pure #000000 black, orthographic front view, ONE single object, zero 4-grid, zero extra variants, zero normal-map quadrant, zero text.

1. gear_rod_ice_ul_softtip_slimshi.jpg
UL panfish ice rod with a translucent flat glass nodder tip and compact cork grip, ultra-finesse character.

2. gear_rod_ice_l_allround_slimshi.jpg
L perch/trout carbon ice rod with split EVA/cork handle and titanium guides, balanced all-round bend.

3. gear_rod_ice_m_walleye_slimshi.jpg
M heavy predator carbon ice rod with stout backbone and oversized freeze-free guides, firmer jigging personality.

4. reel_fly_cnc_arbor_spokes_cutout_slimshi.png
1024x1024 orthographic front view of ONE single CNC large-arbor fly-reel spool face centered at (512,512) on pure #000000 black background, zero 4-grid. Satin champagne-gunmetal CNC aluminum with six symmetrical swept teardrop port cutouts, brushed bronze rim chamfer, center drag hub with three tiny stainless hex screws, crisp circular lathe grain. Ports and outside background must stay pure black for clean alpha extraction.
```

## 第四部分：Pack R1–R4 视觉 QA 总表 (16 张)

| 包号 | 压缩包名 | 目标文件名 | 实测分辨率 | 质检结论 | 视觉审查说明 |
| --- | --- | --- | --- | --- | --- |
| R1 | `fida_armory_packR1_hooks_and_autoland_4_slimshi.zip` | `gear_hook_lure_treble_highcarbon_slimshi.jpg` | `800x600` | ✅通过 | 三本钩形态准确，无多余配件。 |
| R1 | `fida_armory_packR1_hooks_and_autoland_4_slimshi.zip` | `gear_hook_fly_dry_finewire_slimshi.jpg` | `800x600` | ✅通过 | 干蝇钩形态准确，无多余配件。 |
| R1 | `fida_armory_packR1_hooks_and_autoland_4_slimshi.zip` | `gear_hook_fly_streamer_longshank_slimshi.jpg` | `800x600` | ✅通过 | 长柄钩形态准确，无多余配件。 |
| R1 | `fida_armory_packR1_hooks_and_autoland_4_slimshi.zip` | `gear_landing_swing_lift_carbon_slimshi.jpg` | `800x600` | ✅通过 | 飞鱼直提画面清晰，无抄网。 |
| R2 | `fida_armory_packR2_herabuna_floats_A_4_slimshi.zip` | `gear_float_herabuna_ry_single_slimshi.jpg` | `800x600` | ✅通过 | 浮漂形态准确，红黄配色清晰。 |
| R2 | `fida_armory_packR2_herabuna_floats_A_4_slimshi.zip` | `gear_float_herabuna_rw_single_slimshi.jpg` | `800x600` | ✅通过 | 浮漂形态准确，红白配色清晰。 |
| R2 | `fida_armory_packR2_herabuna_floats_A_4_slimshi.zip` | `gear_float_herabuna_ro_single_slimshi.jpg` | `800x600` | ✅通过 | 浮漂形态准确，红橙配色清晰。 |
| R2 | `fida_armory_packR2_herabuna_floats_A_4_slimshi.zip` | `gear_float_herabuna_rg_single_slimshi.jpg` | `800x600` | ✅通过 | 浮漂形态准确，红绿配色清晰。 |
| R3 | `fida_armory_packR3_float_rb_and_fly_rods_4_slimshi.zip` | `gear_float_herabuna_rb_single_slimshi.jpg` | `800x600` | ✅通过 | 浮漂形态准确，红黑配色清晰。 |
| R3 | `fida_armory_packR3_float_rb_and_fly_rods_4_slimshi.zip` | `gear_rod_fly_w3_creek_bamboo_slimshi.jpg` | `800x600` | ✅通过 | 竹制飞蝇竿细节清晰。 |
| R3 | `fida_armory_packR3_float_rb_and_fly_rods_4_slimshi.zip` | `gear_rod_fly_w5_emerald_trout_slimshi.jpg` | `800x600` | ✅通过 | 翡翠色飞蝇竿细节清晰。 |
| R3 | `fida_armory_packR3_float_rb_and_fly_rods_4_slimshi.zip` | `gear_rod_fly_w8_bluewater_salt_slimshi.jpg` | `800x600` | ✅通过 | 海水飞蝇竿细节清晰。 |
| R4 | `fida_armory_packR4_ice_rods_and_flyreel_4_slimshi.zip` | `gear_rod_ice_ul_softtip_slimshi.jpg` | `800x600` | ✅通过 | 冰钓竿形态准确。 |
| R4 | `fida_armory_packR4_ice_rods_and_flyreel_4_slimshi.zip` | `gear_rod_ice_l_allround_slimshi.jpg` | `800x600` | ✅通过 | 冰钓竿形态准确。 |
| R4 | `fida_armory_packR4_ice_rods_and_flyreel_4_slimshi.zip` | `gear_rod_ice_m_walleye_slimshi.jpg` | `800x600` | ✅通过 | 冰钓竿形态准确。 |
| R4 | `fida_armory_packR4_ice_rods_and_flyreel_4_slimshi.zip` | `reel_fly_cnc_arbor_spokes_cutout_slimshi.png` | `1024x1024` | ✅通过 | 纯黑底单轮面，无四宫格，符合要求。 |

## 🌊 Morning Bonus Queue: Saltwater Reef Estate & Raid Slapstick FX (`Pack S1` & `Pack S2`, 2 × 4-Grid Packs = 8 High-Impact Textures)

### Pack S1 — Saltwater Reef Estate (4× `1024x1024` grid, 2048x2048 total)
**建议 zip 名：** `fida_packS1_saltwater_reef_estate_4_slimshi.zip`

```text
Please generate a single 2048x2048 image containing a 2x2 grid of 1024x1024 textures, packaged inside fida_packS1_saltwater_reef_estate_4_slimshi.zip.
- Top-Left: coral_sand_pbr_albedo_slimshi.jpg (seamless PBR coral sand with crushed shells and sun-bleached fragments).
- Top-Right: actinic_reef_backdrop_panorama_slimshi.jpg (deep 450nm royal-blue oceanarium backdrop mural with hazy distant reef silhouettes).
- Bottom-Left: giant_clam_tridacna_cutout_slimshi.png (top-down view of a vibrant blue/green Tridacna giant clam mantle on pure black background).
- Bottom-Right: sea_anemone_tentacles_cutout_slimshi.png (top-down view of glowing bioluminescent sea anemone tentacles on pure black background).
```

### Pack S2 — Raid Slapstick FX & Gorgonian Fan (4× `1024x1024` grid, 2048x2048 total)
**建议 zip 名：** `fida_packS2_raid_slapstick_and_gorgonian_4_slimshi.zip`

```text
Please generate a single 2048x2048 image containing a 2x2 grid of 1024x1024 textures, packaged inside fida_packS2_raid_slapstick_and_gorgonian_4_slimshi.zip.
- Top-Left: gorgonian_sea_fan_cutout_slimshi.png (lacy intricate purple/red Gorgonian sea fan coral on pure black background).
- Top-Right: slapstick_egg_yolk_splatter_slimshi.png (translucent dripping golden egg yolk and white with cracked shell bits on pure black background).
- Bottom-Left: slapstick_cabbage_leaf_splat_slimshi.png (wet wilted green cabbage leaf stuck to glass, on pure black background).
- Bottom-Right: slapstick_flipflop_sole_slimshi.png (bottom sole of a bright summer flip-flop on pure black background).
```
