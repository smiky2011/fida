# Fida 钓场 · 发行通道注册与提交实操手册（Day-1 / Day-2 / Week-1）

> **给机主明天打开电脑对着浏览器填表用。**  
> 配套总案：[`COMMERCIALIZATION_AND_GROWTH_MASTERPLAN_slimshi.md`](./COMMERCIALIZATION_AND_GROWTH_MASTERPLAN_slimshi.md)  
> 工程入口：`fida/` · 打包：`tools_slimshi/pack_slimshi.py` · 计费开关：`server_slimshi/billing_slimshi.py`  
> 基线日期：2026-12-11。平台政策以各官方页为准；本文不替代律师 / 会计师意见。  
> **本文件只讲「去哪注册、填什么、卡在哪、回填什么」——不改代码、不 commit、不 push。**

---

## 0. 怎么用这份文件

1. 左边开本文件，右边开浏览器，**按第 1 节的顺序一个通道一个通道勾。**
2. 所有英文表单字段，直接复制本文 **「英文原样填写」** 代码块，不要自己翻译。
3. 任何通道要你填「隐私 / 用户协议 / 退款」三个公网 URL，先做完 **第 0 步**，否则 Paddle / Stripe / Steam 必打回。
4. 收款账号、身份证号、护照号、SWIFT 只填在官方后台，**绝不写进仓库、`.env` 提交记录或聊天截图。**
5. 注册完成后，把密钥填进文末 **「环境变量回填表」**，再由工程切 `FIDA_BILLING_MODE_SLIMSHI`。在密钥齐全之前，线上必须保持 **`sandbox`（演示沙盒，不收真钱）**。

---

## 1. 一页速查：明天打开电脑先注册哪一个？

按 **耗时 → 门槛 → 放款速度 → 审核依赖** 排。**不要并行乱开 8 个号**，否则税务主体、品牌名、客服邮箱会对不上。

```text
第 0 步 ──┐ 域名 + 域名邮箱 + 三页合规协议 URL（所有通道的前置通行证）
          │
第 1 步 ──┤ itch.io（0 成本，当天可传 HTML5） + CrazyGames / Poki 开发者入驻
          │
第 2 步 ──┤ Paddle MoR（官网直充全球代缴税）  ※ 避开 Lemon Squeezy 新开户
          │
第 3 步 ──┤ Steamworks（$100 押金 + W-8BEN 锁 10% + Coming Soon ≥14 天倒计时）
          │
第 4 步 ──┤ 后天：微信小游戏 IAA + 抖音小游戏 IAA（国内免版号广告变现）
          │
第 5 步 ──┘ 选配：Apple $99 / Google Play $25 / 国内 ICP 备案轻量服
```

| 优先级 | 通道 | 明天耗时 | 现金成本 | 审核时长（典型） | 何时能收到第一笔钱 | 依赖 |
| --- | --- | ---: | ---: | --- | --- | --- |
| **0** | 独立域名 + Cloudflare Email Routing + 三页协议 | 30 min | 域名年费（`.com` 原价，CF Registrar 无溢价） | DNS 即时；邮箱转发即时 | 不收钱，但是后面全卡这里 | 护照/身份证用于注册商 WHOIS |
| **1a** | **itch.io** 创作者 + 税务访谈 | 25 min | $0 | 账号即时；税务访谈当日～3 日 | 卖出后 **7 天** 可申请 payout（最低 $5） | 第 0 步邮箱；建议护照 KYC |
| **1b** | **CrazyGames** 开发者门户 | 20 min | $0 | QA 数日～数周；先 Basic Launch | Full Launch + SDK 后按月分成（常见门槛约 €100） | 第 0 步；HTML5 zip |
| **1c** | **Poki** 开发者 | 15 min | $0 | **精选制**，可能数周无回音 | 上线后月结电汇/PayPal | 第 0 步；更吃留存与英语 |
| **2** | **Paddle** MoR | 45 min | $0 开户；成交抽成高于 Stripe | 域名核验即时～数日；身份 1～5 工作日 | 按 Paddle payout 周期（常见月结） | **三页协议 URL 必须先公网可访问** |
| **2+** | **Stripe HK**（有香港公司才开） | 45 min | $0 开户 | KYC 1～7 日 | 滚动放款；可接 **支付宝 + 微信支付** | 香港主体 + 香港银行户 |
| **3** | **Steamworks** | 45 min 填表 + 等审核 | **$100 / AppID**（达 $1000 调整后收入可退） | 银行/税表第三方核验 **15～30 日**；另有 **付费后 21 日** 才能发售 | 月结电汇 USD | 护照优先；美元一类卡；**W-8BEN** |
| **4a** | **微信小游戏 IAA** | 当天开号；备案另计 | 个人认证约 ¥30 | 资质 1～3 日；小游戏备案平台 1～2 工作日 + 主管部门 **10～20 工作日** | 流量主广告月结 | 软著（个人几乎必交）；12+ 适龄；**不开虚拟支付** |
| **4b** | **抖音小游戏 IAA** | 当天开号；备案另计 | $0 | 软著审核 + 小游戏备案约 **10～15 工作日** + ICP 核准约 **20 工作日** | 流量主广告月结 | **软著一证一游、名称必须对上** |
| **5** | Apple / Google Play / 国内 ICP 服 | 选配 | $99/年 · $25 一次 · 云主机月费 | Apple 1～2 日；Play 即时～数日；ICP **数周** | 应用商店 30～45 日 | 第 0 步；国内 ICP 还要主体 |

### 明天时间盒（照着做，不要加戏）

| 时段 | 做什么 | 完成标志 |
| --- | --- | --- |
| 08:30–09:00 | **第 0 步**：买域名、开 `support@` / `biz@` 转发、挂上三页协议 | 三个 URL 用无痕窗口能打开，底部有邮箱 |
| 09:00–10:00 | **第 1 步**：itch.io 注册 + Tax Interview；CrazyGames 注册；Poki 提交意向 | itch 后台能进 Dashboard；两家门户账号在手 |
| 10:00–10:20 | 打包 itch / 门户 zip（命令见各通道） | `qingxi_web_*.zip` 或 `fida_web_*.zip` 生成，且 `pack_report` 里 CrazyGames 限额为 true |
| 14:00–14:45 | **第 2 步**：Paddle 开户、提交域名、产品草稿 | 域名进入 Website approval 队列 |
| 15:00–15:20 | （仅当已有香港公司）同步开 Stripe HK，**不要**新开 Lemon Squeezy | Stripe Dashboard 能进；KYC 提交 |
| 16:30–17:15 | **第 3 步**：新 Steam 账号 + Steamworks 入驻 + 付 $100 + 启动 W-8BEN | AppID 出现；税表已提交 |
| 17:15–17:30 | 把已拿到的密钥记入本文第 12 节表格（先留空的打 `[ ]`） | 本文件勾选与密码管理器同步 |
| **后天** | **第 4 步**：微信 MP 小游戏 + 抖音开放平台；同步启动软著（如果还没有） | 两个后台主体认证提交 |

**硬规则：** Steam 商店页 **Coming Soon 必须公开发布满 14 天** 才能发售；付 $100 之后还有 **21 天** 等待。所以 **第 3 步今晚交、商店页越早挂越好**——这是唯一带硬倒计时的通道。

---

## 2. 出发前桌面材料一次性备齐清单

把下列文件放进一个本地文件夹（例如桌面 `Fida_KYC_2026/`），**不要放进 git。**

### 2.1 身份

- [ ] 身份证 **正面 + 反面** 高清扫描件（JPEG/PNG，< 5 MB，四角完整、无反光、国徽清晰）
- [ ] **护照**个人信息页扫描件（强烈建议：Steam / Paddle / itch / Stripe 国际 KYC **优先护照**，秒过率最高）
- [ ] 护照机读名：`Surname / Given names` 抄下来，后文所有英文 Legal Name 必须 **逐字符一致**
- [ ] 一张手持护照的自拍（部分通道抽查；提前拍好，脸 + 证件号清楚）

### 2.2 收款银行卡英文对照表（先填空，再复制到各后台）

> 账户名必须 = 通道 Legal Name = 税表姓名。差一个空格都会 Name Mismatch。

| 字段 | 英文表单名 | 你的值（机主手填） |
| --- | --- | --- |
| 持卡人拼音 | Account holder / Beneficiary name | `_ _ _`（与护照一致，例如 `LIN XIAOSHI`） |
| 银行英文全称 | Bank name | 例：`INDUSTRIAL AND COMMERCIAL BANK OF CHINA` / `CHINA MERCHANTS BANK` |
| **SWIFT / BIC** | SWIFT / BIC code | **问柜台要「美元入账」那一条**，不是人民币 CNAPS。常见总行：ICBC `ICBKCNBJ` · 中行 `BKCHCNBJ` · 建行 `PCBCCNBJ` · 招行 `CMBCCNBS`（**支行可能不同，以柜台为准**） |
| 账号 | Account number | `_ _ _`（储蓄卡号，不要信用卡） |
| 支行英文地址 | Bank address | 让柜台出一份英文，含 City / Province / China |
| 开户行联行号 | CNAPS（国内用） | 微信/抖音广告结算用，Steam 不用 |
| 账户类型 | Account type | `Checking` / `Savings`（国内一类储蓄卡选 `Savings`） |
| 币种 | Currency | Steam / itch payout / Paddle：**USD** |
| 中转行 | Intermediary bank | 若银行给了，一并填；没有就留空 |

- [ ] **支持美元入账的一类储蓄卡**（或香港银行账户 / Wise 商业账户）
- [ ] 备选：香港公司对公户（只有这个才值得开 Stripe HK）
- [ ] 个人结汇提醒：内地个人年度便利化额度 **5 万美元**。Steam 收入上来后尽早换对公户，避免卡账

### 2.3 地址 / 账单证明（海外 KYC 备用）

- [ ] 英文住址：`Room/Unit, Building, Street, District, City, Province, China, Postal code`
- [ ] 水电燃气 / 银行账单 PDF（3 个月内，姓名地址一致）——Paddle / Stripe 抽查时用
- [ ] 若用公司：营业执照 + 英文译名 + 股权结构（>25% 股东名单）

### 2.4 品牌名锁死（填表前 10 分钟必须做的决定）

仓库里公开包名目前是 **提案**：`release_slimshi/public_names_slimshi.json` → 中文「青溪钓场」/ 英文 `Qingxi Angler`。国际通道一旦填进去很难改。

**推荐锁死方案（填表统一用这一套）：**

| 用途 | 推荐值 | 原因 |
| --- | --- | --- |
| 法律英文名 | `Fida Waters` | 与仓库/域名一致，Steam/Paddle/itch 用 |
| 法律中文名 | `Fida 钓场` | 国内文档、软著全称可用「Fida钓场」或另取纯中文 |
| 微信/抖音展示名 | **尽量纯中文**（例：`青溪钓场`） | 名称含英文会触发微信 IAA **必须交软著** |
| 开发者/发行商 | 护照拼音个人名，或未来公司英文名 | 全通道 Legal Entity 保持同一人 |
| 客服邮箱 | `support@<你的域名>` | 三页协议、商店页、Paddle 必须同一个 |
| 商务邮箱 | `biz@<你的域名>` | CrazyGames / Poki / 联运 |

- [ ] 商标粗查：在国家知识产权局 + USPTO TESS 搜 `Fida` / `Fida Waters` / `Qingxi Angler`
- [ ] 域名二选一买下（都能买就都买，主用一个）：`fidafish.com` **或** `playfida.com`

### 2.5 游戏基础元数据 · 可复制粘贴模板

**Short Description（Steam / itch / CrazyGames 英文，≤300 字符，直接粘贴）：**

```text
Fida Waters is a first-person fishing life sim in the browser and on desktop: five real techniques (float, lure, fly, ice, sea), 41 anatomically modeled fish, a Jiangnan courtyard pond, a royal aquarium, a 3D kitchen, and a loyal 3D pet on the bank. No gambling, no cash-out. Catch, keep, cook, visit friends.
```

**短简介中文（微信/抖音/国内商店，≤120 字）：**

```text
《Fida 钓场》是一款第一人称写实钓鱼生活游戏：台钓/路亚/飞蝇/冰钓/海钓五种真钓法，41 种硬核鱼种，苏式庭院鱼塘、皇家巨缸、3D 厨房与岸边萌宠陪钓。无赌博、无提现、无随机付费抽奖。钓上来，养起来，做顿菜，再去串门。
```

**Long Description 要点（Steam About This Game / Paddle 产品页，分段粘贴）：**

```text
WHAT YOU DO
• Fish for real: float fishing, lure, fly, ice and sea — not reskins, different physics.
• Keep living fish in a courtyard pond and a royal indoor aquarium.
• Cook what you catch in a 3D night kitchen and take the buff back to the water.
• Bring a hand-sculpted 3D pet (Shiba, Corgi, Samoyed, calico, orange tabby, Siamese).
• Visit friends’ ponds, leave notes, host a feast. Light social, not a guild MMO.

WHAT THIS IS NOT
• Not a gambling product. No real-money cash-out, no player-to-player marketplace, no loot boxes that convert to cash.
• Not a clone. 9 waters, 41 species, photo-scanned rocks, original pets and kitchen.

TECH
• Instant web play (no 50 GB client) and a full Steam desktop build.
• Cloud save and anti-cheat on the official server; portal/itch builds run offline.
```

**Tags（Steam / itch，英文逗号分隔）：**

```text
Fishing, Simulation, Relaxing, Cute, First-Person, Immersive Sim, Cooking, Pets, Nature, Singleplayer, Casual, Atmospheric, Exploration, Life Sim, Cozy
```

**中文标签（微信类目建议）：** `休闲` → 三级尽量选 **模拟经营 / 休闲益智**（以后台可选为准，内容必须一致）。

**客服 / 法律联系（全通道同一套）：**

```text
Support email:  support@<YOUR_DOMAIN>
Business email: biz@<YOUR_DOMAIN>
Refund contact: support@<YOUR_DOMAIN>
```

**退款承诺话术（Paddle / Steam / 独立站页脚，英文原样）：**

```text
Refund policy: If you purchased Fida Waters on our official site and the product cannot be accessed or does not launch, email support@<YOUR_DOMAIN> within 14 days of purchase. We honor refunds for technical failure and accidental duplicate charges. Steam purchases follow Steam's official refund policy. We never cash-out in-game coins or items to real money.
```

**中文退款承诺：**

```text
退款说明：若您在官网购买后 14 日内因技术原因无法启动或重复扣款，请邮件 support@<YOUR_DOMAIN>，我们将办理退款。Steam 购买遵循 Steam 官方退款政策。游戏内铜钱、道具、鱼类均不可兑换现金或等价物。
```

**年龄 / 内容声明（英文）：**

```text
PEGI-12 / ESRB Everyone 10+: mild cartoon animals, no sexual content, no real-world gambling, no graphic violence. Fishing is a deterministic skill activity, not a prize draw.
```

---

## 3. 第 0 步 · 明天上午前 30 分钟：所有通道的前置通行证

没有这三件事，后面 Paddle / Stripe / Steam 商店页 / Apple 都会卡死。

### 3.1 独立域名（Cloudflare Registrar，原价无溢价）

- 官方： [Cloudflare Registrar](https://www.cloudflare.com/products/registrar/) · 控制台 [dash.cloudflare.com](https://dash.cloudflare.com/)
- 备选注册商：Namecheap / Porkbun（也可以，但 DNS 最后仍建议切到 Cloudflare）

**逐屏：**

1. 注册 Cloudflare 账号，邮箱用你常用的私人邮箱（先别用还不存在的 `support@`）。
2. **Domain Registration** 搜 `fidafish.com` 与 `playfida.com`。两个都便宜就都买，主站用一个，另一个 301 过来。
3. 关闭 WHOIS 隐私如果某通道要求公开 registrant（多数情况 **打开隐私** 即可；Paddle 核的是网站内容不是 WHOIS）。
4. DNS：
   - 根域名 `@` 与 `www`：CNAME 到 Vercel 分配的 `cname.vercel-dns.com`（或内地加速 `cname-china.vercel-dns.com`，见 `docs_slimshi/CHINA_MAINLAND_DEPLOY_GUIDE_slimshi.md`）。
   - 打开小黄云 Proxy（CDN）。
5. SSL：Full (strict)。

**Fida 仓库对应动作：**

```bash
# 全球站：Vercel 绑定自定义域名即可（Framework Preset = Other，Build Command 留空）
# 见 fida/vercel.json · fida/README.md
# 暂不改代码。域名生效后把 https://<YOUR_DOMAIN>/ 能打开当作第 0 步完成。
```

**打回陷阱：**

- 域名还在注册商「pending」就提交 Paddle → 等 24h 再交。
- 用免费 `*.vercel.app` 当 Paddle 店铺域名 → 通过率低，必须自定义域。

### 3.2 域名邮箱（Cloudflare Email Routing，免费转发）

- 路径：Cloudflare Dashboard → 你的域名 → **Email** → **Email Routing** → Enable

**必须立刻建的两个地址：**

| 地址 | 转发到 | 用途 |
| --- | --- | --- |
| `support@<YOUR_DOMAIN>` | 你的日常邮箱 | 全通道客服、协议页、Steam 支持 |
| `biz@<YOUR_DOMAIN>` | 同一或第二个邮箱 | CrazyGames / Poki / 商务 |

- [ ] 发一封测试信到 `support@`，确认能在私人邮箱收到
- [ ] 用 `support@` 作为 Steam / Paddle / itch 的登录或通知邮箱（登录邮箱可以是私人 Gmail，**对外展示必须是 support@**）

### 3.3 官网底部三页合规协议（没有这 3 个公网链接，Paddle / Stripe / Steam 都会打回）

仓库截至 2026-12-11 **还没有** 这三个文件（全库搜不到 `privacy_slimshi.html` / `terms_slimshi.html` / `refund_slimshi.html`）。第 0 步你要做的是：**让下面三个 URL 在公网 200 OK**，页脚互相链接，并写上 `support@<YOUR_DOMAIN>`。

| 页面 | 必须公网 URL | 谁会核 |
| --- | --- | --- |
| 隐私政策 | `https://<YOUR_DOMAIN>/privacy_slimshi.html` | Paddle、Stripe、Steam、Apple、微信隐私指引 |
| 用户协议 | `https://<YOUR_DOMAIN>/terms_slimshi.html` | Paddle、Steam、门户 ToS |
| 退款说明 | `https://<YOUR_DOMAIN>/refund_slimshi.html` | **Paddle 账号核验三项必查之一** |

每页最少要写清（中英均可，国际通道建议英文为主、中文附录）：

1. 运营者身份（个人拼音名或公司名）与联系邮箱
2. 收集什么数据（账号、云存档、IP、设备；**不卖数据**）
3. 未成年人：海外 PEGI-12；国内走实名防沉迷（小游戏原生接口）
4. **明确写：游戏币与物品不可兑现实金**
5. 退款窗口 14 天 + Steam 走 Steam 政策
6. 账号删除：邮件 `support@` 即可申请删除云存档

**完成检查（无痕窗口）：**

- [ ] `https://<YOUR_DOMAIN>/privacy_slimshi.html` 能打开
- [ ] `https://<YOUR_DOMAIN>/terms_slimshi.html` 能打开
- [ ] `https://<YOUR_DOMAIN>/refund_slimshi.html` 能打开
- [ ] 首页页脚有这三条约，且 **不是** 登录墙后面

> 这三个 HTML 的撰写/提交由后续文档或另一轮改动完成。你明天若页面还没上线：**先不要点 Paddle「Submit domain」**，其余通道（itch 免费页、CrazyGames）可以先注册账号。

---

## 4. 第 1 步 · 明天上午 1 小时：0 成本全球首发双通道

### 4.1 itch.io 创作者与收款税务登记

- 注册：[https://itch.io/register](https://itch.io/register)
- 创作者文档：[https://itch.io/docs/creators](https://itch.io/docs/creators)
- 收款与税：[https://itch.io/docs/creators/payments](https://itch.io/docs/creators/payments)
- 上传页：登录后 `https://itch.io/game/new`

#### 账户类型

| | Individual 个人 | Company 企业 |
| --- | --- | --- |
| 门槛 | 护照即可 | 要营业执照 |
| 推荐 | **明天选个人** | 有公司再迁 |
| 抽成 | 默认 10%，可自己拖到 0%（自接支付时） | 同左 |

**强烈建议开启「Collected by itch.io (Payouts)」**：itch 当 MoR、帮你收 VAT，你只要完成 **一次 Tax Interview**，用 PayPal 或 Payoneer 提 USD。不要一上来自己接 Stripe（那会让你变 MoR）。

#### 逐屏填写

1. Register → Username 建议 `fidawaters`（先查是否被占）。
2. Settings → **Tax Information** → Start tax interview（第三方托管，类似 W-8BEN）：
   - Country of tax residence: `China`
   - Individual
   - Foreign TIN: **18 位身份证号**
   - Treaty: `China` · royalties **10%**（与 Steam 同一套逻辑，填错会按 30% 预扣）
3. Settings → Payouts → 绑 PayPal（邮箱）或 Payoneer。最低提现 **$5**；交易后 **7 天** 才可申请。
4. Create new project：

| 字段 | 填 |
| --- | --- |
| Title | `Fida Waters` |
| Project URL | `fidawaters` |
| Classification | `Games` |
| Kind of project | `HTML` |
| Release status | `Released`（网页版可先上）或 `In development` |
| Pricing | `Name your own price` 或 `$0+` 建议先免费 + 「Donate」；真收费等 Paddle 过了再加外链 |
| Genre | `Simulation` |
| Tags | 粘贴第 2.5 节 Tags |
| Description | 粘贴 Short + Long |
| Community | `Comments` |

5. Uploads → 上传 **根目录就是 `index.html` 的 zip**（见下方命令）。勾选 **This file will be played in the browser**。
6. 勾选 Embed in page。Viewport：`1024x768` 起，建议更大。
7. 保存并 Public。

#### 打包命令（在 `fida/` 下）

```bash
cd /Users/slimshi/VSCode/Tencent/fishing-game/fida
python3 tools_slimshi/pack_slimshi.py \
  tmp_work_slimshi/pack_itch_slimshi \
  --public --web
# 上传这个（index.html 在 zip 根目录）：
#   tmp_work_slimshi/pack_itch_slimshi/qingxi_web_<STAMP>_slimshi.zip
```

注意：`--public` 会按 `public_names_slimshi.json` 把对外标题打成「青溪钓场 / Qingxi Angler」。若你已锁死品牌为 Fida Waters，**先改 json 再打，或暂时不要 `--public`**（非 public 的 web zip 标题仍是 Fida）。门户包同理。

`--web` 会去掉社交层（无 `/api`），这是设计如此：itch / 门户 = 发现版，不是完整社区版。

#### 审核与陷阱

- itch **无人工过审**，填完即上线。
- 陷阱：zip 内多包一层文件夹 → 打开白屏。必须 `index.html` 在根。
- 陷阱：把带 `server_slimshi` 的包传上去（`--with-server` 与 `--web` 互斥，脚本会直接拒绝）。
- 陷阱：没做 Tax Interview 就攒钱 → 无法 payout，且可能按 30% 预扣。

| 回填项 | 值 |
| --- | --- |
| itch 页面 URL | `https://<user>.itch.io/fidawaters` |
| Tax interview | 完成日期：`____` |
| Payout method | PayPal / Payoneer：`____` |

---

### 4.2 CrazyGames 海外 Web 门户

- 开发者门户：[https://developer.crazygames.com/](https://developer.crazygames.com/)
- 技术要求：[https://docs.crazygames.com/requirements/intro/](https://docs.crazygames.com/requirements/intro/)
- FAQ：[https://docs.crazygames.com/faq/](https://docs.crazygames.com/faq/)
- SDK（仓库已接）：`https://sdk.crazygames.com/crazygames-sdk-v3.js`

#### 账户类型

个人即可，全球都收。用 `biz@<YOUR_DOMAIN>` 注册。

#### 逐屏

1. Sign up → 选 Developer。
2. Submit a game → 先用 Preview 自己跑一遍。
3. Metadata（英文）：

| 字段 | 填 |
| --- | --- |
| Title | `Fida Waters` |
| Short description | 第 2.5 节英文短简介 |
| Controls | `Mouse to look and cast. Click to hook. Follow on-screen prompts for five fishing styles. Touch supported.` |
| Category | Simulation / Sports（钓鱼常落 Simulation） |
| Languages | English + Chinese |
| Age | PEGI-12 |

4. 上传 `--portal crazygames` 打出来的 zip。
5. 封面 / 预告：至少 1 张横版封面 + 15～30 秒无中文硬字幕预告（可后补，但 Full Launch 会要）。

#### 打包命令

```bash
cd /Users/slimshi/VSCode/Tencent/fishing-game/fida
python3 tools_slimshi/pack_slimshi.py \
  tmp_work_slimshi/pack_crazygames_slimshi \
  --public --web --portal crazygames
# 看 pack_report_slimshi.json → limits.crazygames_total_250MB 与 crazygames_files_1500 必须都是 true
```

仓库已自动注入 CrazyGames SDK v3 + `portal_slimshi.js`。`--web` 包会去掉社交脚本，符合门户「发现版」。

**限额（2026 官方）：**

| 项 | 上限 | 仓库已检查 |
| --- | --- | --- |
| 总包体 | **250 MB** | `pack_report.limits.crazygames_total_250MB` |
| 文件数 | **1500** | `crazygames_files_1500` |
| 首包下载 | **≤ 50 MB**（上移动首页要 ≤ 20 MB） | 需你自己看 Network；超了加 `--webp` |

```bash
python3 tools_slimshi/pack_slimshi.py \
  tmp_work_slimshi/pack_crazygames_webp_slimshi \
  --public --web --portal crazygames --webp
```

#### 上线两阶段

| 阶段 | SDK | 广告分成 | 流量 |
| --- | --- | --- | --- |
| **Basic Launch** | 可选 | **没有** | 小流量试水 |
| **Full Launch** | **必须**（仓库已接） | 有，月结（常见 Tipalti，门槛约 €100） | 百万级网页玩家 |

Fida 已满足门户红线：

- 非赌博、非现金回兑、确定性垂钓（不是开箱赔率）
- 无站外登录墙（web 包已剥社交）
- PEGI-12 友好（萌宠、厨房、无色情）

**打回陷阱：**

- 首屏卡死 / 不能 15 秒内抛竿 → 总案已强调首局导演，提交前自己用门户 Preview 测
- 外挂自家广告或外链充值 → Full Launch 直接拒
- 只有中文 UI → 必须能切英文或默认英文
- 文件数 > 1500 或总包 > 250 MB

---

### 4.3 Poki（精选制，下午如果 itch/CG 提早结束就顺手交）

- 开发者：[https://developers.poki.com/](https://developers.poki.com/)
- 提交入口在登录后的 Submit game

Poki 比 CrazyGames **更挑留存和完成率**，匹配度总案评为「中高 / Phase 2」，但 **账号可以今天就开**，占坑不花钱。

| 字段 | 填 |
| --- | --- |
| Title | `Fida Waters` |
| Engine | `HTML5 / custom`（Three.js r160，零构建） |
| Contact | `biz@<YOUR_DOMAIN>` |
| Build | 与 CrazyGames 同结构的 zip，门户选 poki： |

```bash
python3 tools_slimshi/pack_slimshi.py \
  tmp_work_slimshi/pack_poki_slimshi \
  --public --web --portal poki
```

仓库会注入 `https://game-cdn.poki.com/scripts/v2/poki-sdk.js`。

**预期：** 可能一周没回音，属正常。不要每天催。有回复再补 retention 数据与英文默认语言包。

---

## 5. 第 2 步 · 明天下午 45 分钟：官网直充 MoR = Paddle

- 注册：[https://vendors.paddle.com/signup](https://vendors.paddle.com/signup)（若跳转 [paddle.com](https://www.paddle.com/) → Start selling）
- 开户必读：[Essentials to create a Paddle account](https://www.paddle.com/help/start/intro-to-paddle/essentials-to-sign-upcreate-a-paddle-account)
- 账号核验：[Account verification](https://www.paddle.com/help/start/account-verification/what-is-account-verification)
- 开发者：[https://developer.paddle.com/](https://developer.paddle.com/)

**为什么是 Paddle 不是 Stripe、不是 Lemon Squeezy：**

| 方案 | 明天是否开 | 原因 |
| --- | --- | --- |
| **Paddle MoR** | **开** | 代收全球 VAT/GST；个人可过 KYC；支持卡、Apple Pay、PayPal；支付宝需额外审批 |
| **Stripe HK** | 仅当已有香港公司 + 香港银行户 | 可接 **微信支付 + 支付宝**，费率更低，但你自己扛税 |
| **Lemon Squeezy** | **禁止新开** | 已并入 Stripe，新注册关闭 / 停运迁移期，开了也是坑 |
| **Stripe Managed Payments** | 不作为主路 | 当前 **不支持中国买家** |

#### 账户类型

- **Individual / Sole trader**：明天选这个。Business verification **可跳过**。
- Company：有执照再开，要股东 >25% 名单。

#### 逐屏（英文原样）

1. Sign up，登录邮箱可用私人邮箱，**Customer support email** 填 `support@<YOUR_DOMAIN>`。
2. Account type: `Individual`
3. Legal name: 护照拼音
4. Country of residence: `China`
5. Business / product: `Digital game / software`  
   一句话：`Fida Waters is a premium digital fishing game sold as cosmetics, a monthly pass and supporter packs. No gambling and no real-money cash-out.`
6. **Website approval** 添加：`https://<YOUR_DOMAIN>`  
   审核机器人会抓：
   - 定价或产品说明页
   - Terms of Service
   - Privacy Policy
   - **Refund Policy** ← 缺这个最常见打回
7. Identity verification：上传 **护照**（比身份证过得快）。
8. Payout：USD，填第 2.2 节银行表。
9. Checkout → Payment methods：打开 `Apple Pay`、`PayPal`、卡。`Alipay` 另提审批（要 CNY 定价）。
10. 建沙盒产品（先 Sandbox，**不要**一上来 Live）：

| Catalog 名 | 对应仓库 SKU | 价格 |
| --- | --- | --- |
| First Cast Memorial Pack | `starter_pack_v1` | `$0.99` / 可加 `CNY 6` |
| Jiangnan Monthly Pass 30d | `monthly_pass_30d` | `$4.99` |
| Four Seasons Angler Pass | `season_pass_s1` | `$6.99` |
| Festive Pet Wardrobe | `cosmetic_pet_wardrobe` | `$2.99` |
| Lotus Courtyard & Seal Pack | `cosmetic_courtyard_lotus` | `$3.99` |

**不要上架「大额金币包」。** 总案与 `billing_slimshi.py` 都把金币当赠品，主卖外观 / 月卡 / 纪念。

11. Developer Tools → Notifications → Webhook：

```text
URL:  https://<YOUR_DOMAIN>/api/billing_webhook
      （Vercel 会按 vercel.json 把 /api/:name 转到 api/index.py）
Secret: 复制到 PADDLE_WEBHOOK_SECRET
```

事件至少勾：`transaction.completed` / `transaction.updated` / 退款相关。

12. 生成 API key（密钥只显示一次）→ `PADDLE_API_KEY`。

#### Fida 已满足 Paddle 的内容红线

- 确定性精品垂钓，不是赌博机
- **无真金提现、无玩家间现金市场**（总案 3.3 节铁律）
- 沙盒 / 真收单由环境变量切换，缺密钥会 **自动退回 sandbox**，不会静默收真钱：

```text
FIDA_BILLING_MODE_SLIMSHI = sandbox | paddle | stripe | disabled
缺 PADDLE_WEBHOOK_SECRET 或（API key 与 checkout URL 都空）→ 强制 sandbox
```

#### 打回陷阱

- 域名打不开协议页
- 满屏「充值金币」截图（把商店改成外观/月卡再提交）
- 用 `*.vercel.app` 当店铺域
- 个人户却上传公司营业执照
- 过早切 Live 但 Vercel 仍是 `sandbox` → 用户付了钱游戏不发货

#### 审核时长

- 域名：常即时～48h
- 身份：1～5 工作日
- 支付宝：另算，可能再一周

---

### 5.1 选配同步：Stripe HK（有香港公司才做）

- 注册：[https://dashboard.stripe.com/register](https://dashboard.stripe.com/register)
- 国家选 **Hong Kong SAR**
- 需要：香港商业登记 + 香港银行户（ZA Bank / HSBC HK 等）。**不能结到内地人民币卡。**
- KYC：护照号填 Identity
- 开通 Payments → 打开 **Alipay**、**WeChat Pay**（香港账号定价页常见 `2.2% + HK$2` 量级，汇兑另计）
- Webhook：`https://<YOUR_DOMAIN>/api/billing_webhook` → `STRIPE_WEBHOOK_SECRET`
- Secret key → `STRIPE_SECRET_KEY`（`sk_live_…` / 测试 `sk_test_…`）
- Success / Cancel URL：

```text
STRIPE_SUCCESS_URL=https://<YOUR_DOMAIN>/?billing=success
STRIPE_CANCEL_URL=https://<YOUR_DOMAIN>/?billing=cancel
```

**没有香港主体：跳过本节，不要用内地个人信息硬开 Stripe。** 大陆不在 Stripe 自助开户名单里。

---

## 6. 第 3 步 · 明天傍晚 45 分钟：Steamworks（PC 买断主力）

- 入驻总览：[https://partner.steamgames.com/steamdirect](https://partner.steamgames.com/steamdirect)
- Onboarding 文档：[https://partner.steamgames.com/doc/gettingstarted/onboarding](https://partner.steamgames.com/doc/gettingstarted/onboarding)
- 合作伙伴后台（入驻后）：[https://partner.steamgames.com/](https://partner.steamgames.com/)
- 活动日历：[Upcoming Steam events](https://partner.steamgames.com/doc/marketing/upcoming_events)
- Next Fest 2027-06：[June 2027 edition](https://partner.steamgames.com/doc/marketing/upcoming_events/nextfest/june_2027)

### 6.1 账户类型

| | Individual | Company |
| --- | --- | --- |
| 税表 | **W-8BEN** | W-8BEN-E |
| 银行 | 个人美元卡，户名 = 护照名 | 对公户名 = 执照英文名 |
| 推荐 | **第一次上 Steam 用个人** | 收入过个人 5 万美金额度再迁公司 |

**不要用你平时玩游戏的 Steam 号。** 新注册一个仅用于 Partner 的账号，开 Steam Guard。以后再开一个低权限 Build Account 给 `steamcmd`。

### 6.2 入驻顺序（官方）

1. 数字协议签字（Legal name 护照拼音）
2. 付 **$100 USD AppID 押金**（Steam 钱包余额 **不行**，用卡付）
3. 银行 + 税表 + 身份核验（第三方，**15～30 天**）
4. 做商店页、传构建、定价
5. Valve 审商店页 + 构建：**1～5 天**
6. 额外时间锁（新伙伴前几个 App）：
   - 付费后 **21 天** 才能发售
   - 商店页 **Coming Soon 公开发布 ≥ 14 天** 才能发售

`$100` 在该 App **调整后总收入达 $1000** 后可返还。抽成常规 **70/30**。

### 6.3 W-8BEN 逐行（中国个人 · 锁死 10%，避免被扣 30%）

Steam 税表是网页问卷，对应 IRS **Form W-8BEN**。提交后第三方核验，期间 **不能改**，填错要等整轮（可到 30 天）才重来。

| 位置 | 英文标签 | 填什么 |
| --- | --- | --- |
| Part I L1 | Name of individual | 护照 `Surname Given names`，不要用微信名 |
| L2 | Country of citizenship | `China` |
| L3 | Permanent residence address | 身份证住址的英文，**不要填美国地址** |
| L4 | Mailing address | 同 L3，或你能收信的英文地址 |
| L5 | U.S. TIN | 没有就 **留空 / Not applicable**（不要乱填身份证） |
| **L6 Foreign TIN** | FTIN | **中国 18 位身份证号**，连续数字无空格 |
| L8 | Date of birth | 护照生日，格式按页面 |
| Part II L9 | Beneficial owner resident of | **`China`** |
| L10 | Claim of tax treaty benefits | 勾选；Special rates and conditions： |
| | Article | **`12`（Royalties / 特许权使用费）** |
| | Rate | **`10%`** |
| | 说明句（可粘贴） | `Software / video game royalties under the China–U.S. tax treaty Article 12, 10%.` |

**不要选 Article 11（Interest / 利息）**——那是存款利息，不是卖游戏。用户口头说的「11/12」里，**Steam 数字游戏走 Article 12**。中美协定这两条都是 10%，但条款性质填错会被 Lilaham / TaxIdentity 打回。

企业用 **W-8BEN-E**，Foreign TIN 改成 **18 位统一社会信用代码**。

- [ ] 提交后盯邮箱 30 天，第三方要补件就 48h 内回
- [ ] 银行户名、Legal Name、税表 Name **三个字符串全等**

### 6.4 商店页 Coming Soon（倒计时从「公开」那天算）

建议定价（总案）：**$6.99～$8.99** / 约 ¥42～¥58。先挂 Coming Soon 收愿望单，**不要**明天就点 Release。

AI 披露（总案 3.5）：商店页问卷选 **预生成 AI 内容经人工筛选集成**，不要填「No AI」。

### 6.5 Steam Next Fest 节点（以 2026-12-11 官方日历为准）

| 事项 | 日期 |
| --- | --- |
| Next Fest Feb 2027 | **已取消** |
| **Next Fest June 2027** | **2027-06-14 10:00 PDT → 2027-06-21 10:00 PDT** |
| 报名截止 | **2027-04-25 23:59 PDT** |
| Demo 若要进 Press Preview | 2027-05-10 前送审 Demo + 商店页 |
| 全部材料截止 | 2027-05-24 |
| 资格 | 公开 Coming Soon、**可玩 Demo**、**Fest 结束之后才发售**、每个游戏 **只能参加一届** |
| 下一届 | 文档写明计划 **2027-10** |

Fida 策略：用 `--desktop` 包做完整版，另打一个「15 分钟必爽」Demo 专门冲 June 2027 Next Fest。**不要**把正式版发在 Fest 前。

### 6.6 桌面包命令

```bash
cd /Users/slimshi/VSCode/Tencent/fishing-game/fida
python3 tools_slimshi/pack_slimshi.py \
  tmp_work_slimshi/pack_steam_slimshi \
  --public --desktop
# 输出目录给 Electron / Tauri 壳（release_slimshi/desktop_slimshi）
# 包内含 steam_hook_slimshi.js，无 Steam 桥接时保持惰性
```

Steam 完整版 **不要** `--web`（那是去社交的静态门户包），也 **不要** 塞广告 SDK。

### 6.7 打回陷阱

- 用游戏号当 Partner 号
- 税表不声明条约 → **30% 预扣**（比平台 30% 抽成还狠，是叠加在你那 70% 上的美国源预扣）
- Coming Soon 只做了草稿没点 **Publish**（14 天不算）
- 银行户名拼音与护照不一致（`LIN XIAO SHI` vs `LIN XIAOSHI`）
- 把门户广告版误传到 Steam

---

## 7. 第 4 步 · 后天：国内免版号合法变现（IAA）

**总原则（总案 3.6）：赚广告，不赚内购。** 选「当前及未来均不需要虚拟支付」。一开虚拟支付就进版号重区。

金币 / 月卡 / 外观包 **只存在于 Steam 与 Paddle 海外站**，微信/抖音包必须剥掉真钱收银台，只留激励视频（仓库 IAA 槽位已在 `billing_slimshi.py`：`chum_refill` / `pond_shield_ext` / `daily_task_refresh`）。

### 7.1 微信小游戏 IAA

- MP 后台：[https://mp.weixin.qq.com/](https://mp.weixin.qq.com/)
- 小游戏文档：[https://developers.weixin.qq.com/minigame/](https://developers.weixin.qq.com/minigame/)
- IAA 资质：[资质审核-IAA](https://developers.weixin.qq.com/minigame/introduction/guide/zzsh-iaa.html)（2026-04-01）
- IAA 发布指引：[IAA 游戏指引](https://developers.weixin.qq.com/minigame/introduction/guide/iaa.html)
- 小游戏备案：[小游戏备案](https://developers.weixin.qq.com/minigame/introduction/guide/nrjs.html)（2026-11-16）

#### 账户类型

| | 个人 | 企业 |
| --- | --- | --- |
| 认证费 | 约 ¥30 | 约 ¥300 |
| 软著 | **上线几乎必交** + 自审自查报告 | 名称含英文或「软件」、或品牌合作才强制；**Fida 英文名建议另取纯中文名** |
| 推荐 | 先个人跑通 IAA | 要信息流投放再升级 |

#### 材料清单（后天桌上放齐）

- [ ] 主体：微信认证通过的小游戏账号
- [ ] **计算机软件著作权登记证书**（个人强烈建议现在就去中国版权保护中心 / 代理提交，周期常 1～2 个月；电子版权认证更快但微信/抖音仍常要软著号）
- [ ] 游戏自审自查报告（个人必交；按后台模板勾选）
- [ ] 测试号 1～5 组 + 功能备注
- [ ] **12+ 适龄提示** 徽章与文案（后台「游戏设置 → 适龄提示」）
- [ ] 隐私指引
- [ ] 选择 **情况二：小游戏当前及未来均不需要开通虚拟支付**
- [ ] 类目与内容一致（休闲 / 模拟），**不申请支付资质**
- [ ] 联机（云存档/鱼塘）→ 必须走 **小程序备案（工信 ICP）**；纯单机可先发、再补小程序备案
- [ ] 微信原生 **实名 + 防沉迷** 接口（联机必接；未成年人按时长与付费限制——IAA 无内购也要接实名）
- [ ] 流量主 / 激励视频：广告组件开通门槛随类目与 DAU 变化，**先把版本过审再申请流量主**，不要倒过来

#### 后天逐屏（MP）

1. 注册小程序 → 类型选 **小游戏**。
2. 设置名称：优先 `青溪钓场`（纯中文，降低软著触发）；英文名放简介里。
3. **设置 → 游戏设置 → 资质管理 → 前往管理**
4. 选 **情况二** → 不申请支付 → 上传材料。错位上传（把软著放到「其他授权」）= 必拒。
5. **账号设置 → 小程序备案 → 小游戏备案 → 前往提交**  
   写清：场景（9 水域）、玩法（五钓法）、系统（鱼塘/厨房/宠物）。截图尺寸版本一致。
6. 适龄提示：12+。玩法不要写「赌博 / 赢现金 / 开箱」。
7. 版本审核可与备案并行（文化互动类除外，Fida 不是）。
8. 流量主：过审后再开通激励视频。广告位只用自愿位（断线抢救、双倍当次卖鱼、刷新每日任务、护塘延时）——总案 5.3，**首局 2 分钟内禁止插屏**。

#### 审核时长

| 环节 | 时长 |
| --- | --- |
| IAA 资质 | 正常 1～3 自然日 |
| 小游戏备案平台初审 | 1～2 工作日 |
| 主管部门 | **10～20 工作日** |
| 工信小程序备案 | 平台初审 + 短信核验 + 管局，常再 1～3 周 |

#### 打回陷阱

- 个人/「我司」混用
- 电子章、连笔艺术签
- 备案提交后改名或迁主体（审核中禁止）
- 名称含 `Fida` 却没交软著
- 误选「情况一 / 要虚拟支付」
- 把海外 Paddle 充值页截进小游戏介绍

#### 工程对应

微信小游戏需要独立轻量分支（总案 Phase 2），**不是**把当前 `index.html` 原样上传。后天只做 **账号 + 资质 + 软著启动**。代码改造另排期。打包仍用：

```bash
# 海外 web 包不能当微信包提交。国内服参考：
#   fida/deploy_china_slimshi/
#   docs_slimshi/CHINA_MAINLAND_DEPLOY_GUIDE_slimshi.md
```

---

### 7.2 抖音小游戏 IAA

- 开放平台：[https://developer.open-douyin.com/](https://developer.open-douyin.com/)
- 小游戏备案：[备案申报](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/guide/minigame/game-filing-application-works)
- ICP 核准：[ICP 核准指引](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/guide/minigame/icp/icp-filings)
- 资质规范：[小游戏资质规范](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/operation1/norms/credential-norms-for-mini-game)
- 发布与流量主：[发布小游戏](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/guide/minigame/release)
- 广告结算：[结算使用指南](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/guide/business-guide/revenue/introduction/douyin-games-guide)

#### 与微信的关键差别（后天按这个准备）

| 项 | 抖音更严的点 |
| --- | --- |
| 软著 | **一证一游**；软著名称 ≈ 小游戏名称；著作权人 = 后台主体，否则鲜章授权书 |
| 无版号上架 | 必须先 **小游戏备案通过**，再 **ICP 核准通过**，才能上架 |
| 内购 | 无版号 **禁止** 开虚拟支付 / 中心化商城 |
| 流量主 | 主体认证 + 对公验证后，在 **商业化 → 流量主** 申请；个人可无发票结算 |

#### 后天逐屏

1. 注册抖音开放平台 → 小游戏 → 主体认证（个人或个体户）。
2. 创建小游戏，名称与拟申请软著全称对齐（可忽略「软件 / app」后缀）。
3. 完善基本信息 + 上传软著清晰扫描件（可查中国版权登记）。
4. 确认自审自查（后台勾选即可，不必另传 Word）。
5. 用开发者工具传测试版并提审——**平台只对「基本信息过审 + 有过版本过审」自动报小游戏备案**。
6. 备案进度：设置 → 基础设置 → 资质信息 → 小游戏备案申请。
7. 备案通过后开放 **ICP 核准**：主办信息与证件原件彩扫、负责人、短信 24h 内核验。提交后 **不能撤回**。
8. 广告：商业化 → 流量主。IAA 走「广告收入」标签页月结。

**预估：整体开发+备案 常 30～50 天。** 后天目标是账号入驻 + 软著如果还没有就当天提交申请。

#### 打回陷阱

- 同一软著给两款游戏
- 游戏名与软著简称对不上（差一个「钓场」都不行）
- 无版号却做了商城/金币购买入口
- ICP 证件有效期 < 3 个月、复印件、屏幕再拍
- 个人主体授权书缺手写签名 / 身份证号 / 手印三件套

---

## 8. 第 5 步 · 选配扩展（本周不必做完）

### 8.1 Apple Developer（$99 / 年）

- [https://developer.apple.com/programs/](https://developer.apple.com/programs/)
- 个人即可。海外区 **不需要中国版号**；**中国区 App Store 上架游戏必须有版号**，现在不要往中国区提交。
- 工程已有 Capacitor 路线（`README_APP_BUILD_slimshi.md`）。本周只注册账号，不传包。

### 8.2 Google Play Console（$25 一次性）

- [https://play.google.com/console/signup](https://play.google.com/console/signup)
- 个人，护照 KYC。同样先海外轨道。

### 8.3 国内阿里云 / 腾讯云轻量 + ICP（给国内免翻墙社区服）

Vercel `*.vercel.app` 在内地常被 DNS/SNI 干扰。仓库已经准备了三套，**域名 ICP 备案只在你把源站放到大陆节点时才需要**。

| 方案 | 备案 | 延迟 | 命令 / 入口 |
| --- | --- | --- | --- |
| 自定义域 + Cloudflare / Vercel China DNS | **否** | 100～200 ms | `CHINA_MAINLAND_DEPLOY_GUIDE_slimshi.md` Option 1 |
| 腾讯云轻量 **香港/新加坡** | **否** | < 45 ms | `cd deploy_china_slimshi && ./deploy_lighthouse_slimshi.sh` |
| 腾讯云 / 阿里云 **上海/广州** + 已备案域名 | **是，先备案** | < 20 ms | 先 [工信部备案](https://beian.miit.gov.cn/) 再指到大陆机 |
| 容器香港/东京（Zeabur 等） | 否 | 60～120 ms | `deploy_china_slimshi/Dockerfile_slimshi` |

```bash
# 自建服打包（与 --web / --desktop 互斥：这是带 server_slimshi 的 VPS 包）
python3 tools_slimshi/pack_slimshi.py \
  tmp_work_slimshi/pack_vps_slimshi \
  --public --with-server
```

**无版号不要把大陆备案官网做成人民币游戏内购入口。** 备案站只做品牌 / 预约 / 跳转 Steam 与海外 Web。

---

## 9. 每个通道：沙盒 vs 真收单 & 仓库开关

真钱未接通时，`server_slimshi/billing_slimshi.py` 默认：

```text
FIDA_BILLING_MODE_SLIMSHI=sandbox
```

前端走演示发货，**不打支付网关**。切 Live 的唯一合法顺序：

1. 通道 KYC 通过
2. Webhook 用沙盒密钥打通 `/api/billing_webhook`（验签成功、订单幂等）
3. Vercel 环境变量填齐（第 12 节）
4. 才把 `FIDA_BILLING_MODE_SLIMSHI` 改为 `paddle` 或 `stripe`
5. 微信/抖音包保持不计费或 `disabled`，只走 IAA

缺密钥时函数会 **强制退回 sandbox**（`missing_paddle_webhook_secret` / `missing_stripe_secrets`），这是保护，不是故障。

Vercel 项目：Framework Preset **Other**，Build Command 空，`vercel.json` 已把 `/api/:name` rewrite 到 `api/index.py`（`maxDuration: 30`）。

---

## 10. 注册提交后 7 天推进时间轴（Day 1 → Day 7）

假设 **Day 1 = 你坐下注册的那天**（明天或后天）。审核空窗不要发呆，下面全是可并行事项。

### Day 1（注册日）

- [ ] 第 0 步：域名解析生效、`support@` 能收信、三页协议公网 200
- [ ] itch 账号 + Tax Interview +（可选）先传 HTML5 zip
- [ ] CrazyGames 账号 + 提交 Preview
- [ ] Poki 账号 + 提交意向
- [ ] Paddle 提交域名与护照
- [ ] Steam 新号 + 付 $100 + 银行 + **W-8BEN Article 12 / 10%**
- [ ] 密码管理器收录所有后台；密钥只进密码管理器，不进 git
- [ ] 拍 1 条「网页即开真钓鱼」短视频素材（总案脚本 1），先存着

### Day 2

- [ ] 微信 MP 小游戏账号 + 认证
- [ ] 抖音开放平台主体认证
- [ ] **软著**：若还没有，当天提交（名称与微信/抖音展示名对齐的纯中文名）
- [ ] Steam 商店页草稿：胶囊图、短简介、Tags、AI 披露问卷
- [ ] 检查 itch zip 在 itch Embed 里能否抛竿（自己点一次）
- [ ] 若 Paddle 域名被拒：按邮件补协议页再 Submit

### Day 3

- [ ] Steam 商店页素材：库边框、英雄图、至少 5 张截图（鱼塘 / 厨房 / 萌宠 / 搏鱼 / 五钓法）
- [ ] 60～90 秒预告分镜（真钓 + 萌宠 + 厨房 + 鱼塘，总案 7.5）
- [ ] CrazyGames 封面图 + 控制说明英文过一遍
- [ ] Vercel 绑定自定义域，确认 `https://<YOUR_DOMAIN>/` 冷启动
- [ ] 软著材料：鉴别材料（源码前 30 页 + 后 30 页）用当前 `js_slimshi/` 打印 PDF，**不要**把密钥打进去

### Day 4

- [ ] 若 Steam 税表要补件：24h 内回（护照 + 住址证明）
- [ ] Paddle Sandbox 下单 1 笔 `$0.99`，看 webhook 是否进 Vercel 日志（此时模式仍可 sandbox）
- [ ] 微信：填适龄 12+、隐私指引草稿、情况二资质（软著若还在办，能交的先交）
- [ ] 开始 Coming Soon 文案中英对照（第 2.5 节）

### Day 5

- [ ] Steam：身份/银行仍在 15～30 日窗口 → 只做页面，不幻想今天能发售
- [ ] 目标：**Coming Soon 点 Publish**（14 天倒计时从今天算）。没核完 Partner 就先把页面做到 Ready
- [ ] Next Fest：在日历写死 **2027-04-25 报名截止**；Demo 范围 = 首局 3 分钟必爽 + 厨房或鱼塘二选一
- [ ] 门户：按 QA 邮件改包，需要减体积就 `--webp`

### Day 6

- [ ] 抖音：基本信息填完，等软著
- [ ] 流量向：B 站 / 抖音 / Reddit `r/WebGames` `r/CozyGamers` 各准备一条，CTA = itch 或即将上线的 Steam 愿望单
- [ ] 确认所有通道 Legal Name 仍完全一致（抽查 itch / Paddle / Steam 三处拼写）

### Day 7

- [ ] 打开本文件第 12 节，把已拿到的 ID / 密钥勾进表
- [ ] 仍是 `FIDA_BILLING_MODE_SLIMSHI=sandbox`，**本周不切 Live**
- [ ] 写一封给自己的周报：哪个通道卡在哪一屏、缺哪份材料
- [ ] 国内 IAA：备案状态截图存档；Steam：税表状态截图存档

**本周明确不要做的事：**

- 不要切 Paddle/Stripe Live
- 不要在微信/抖音申请虚拟支付
- 不要新开 Lemon Squeezy
- 不要 `git push` 含密钥的 `.env`
- 不要把当前演示充值当正式收款对外宣传

---

## 11. 全通道打回 / 卡死速查

| 症状 | 最大可能 | 处理 |
| --- | --- | --- |
| Paddle Domain rejected | 缺退款页或域名未 HTTPS | 补 `refund_slimshi.html`，无痕打开后再 Submit |
| Stripe 要香港地址 | 你选了 HK 却用内地住址 | 没香港公司就停用 Stripe，只用 Paddle |
| Steam 税表 Invalid | TIN 空了或未勾条约 | Foreign TIN = 身份证号；China + Article **12** + **10%** |
| Steam Name mismatch | 银行名 ≠ 护照 | 去银行改英文名或税表按银行卡重填 |
| itch 白屏 | zip 多一层目录 | 必须 `index.html` 在根；用 `pack_slimshi.py --web` 那个 `*_web_*.zip` |
| CrazyGames QA fail | 包太大 / 只有中文 / 像赌博 | `--webp`；默认英文；文案去掉「爆率」「提现」 |
| 微信资质拒 | 材料错位、英文名无软著 | 对模块重传；改纯中文名或补软著 |
| 抖音备案一直「申请中」 | 市宣队列 | 正常，不改名不迁主体，等 |
| 用户付了钱没发货 | Live 密钥没进 Vercel 或 webhook URL 错 | 先改回 `sandbox`；核对 `/api/billing_webhook` 与签名头 |
| 被当成赌博 | 文案有「赢钱」「红包」 | 全通道统一：铜钱单向消耗，官方不回收 |

---

## 12. 环境变量与后台 ID 回填表（填完把勾打上）

在 Vercel → Project → Settings → Environment Variables 配置（Production + Preview）。**不要写入仓库。**

### 12.1 计费总开关（`server_slimshi/billing_slimshi.py`）

| 变量 | 允许值 | 本周填 | 勾 |
| --- | --- | --- | --- |
| `FIDA_BILLING_MODE_SLIMSHI` | `sandbox` / `paddle` / `stripe` / `disabled` | **`sandbox`** | [ ] |
| `FIDA_BILLING_METADATA_SECRET_SLIMSHI` | 随机长串 | 自己生成，不与 webhook 相同更佳 | [ ] |

### 12.2 Paddle

| 变量 | 从哪复制 | 值 | 勾 |
| --- | --- | --- | --- |
| `PADDLE_WEBHOOK_SECRET` | Paddle Notifications | | [ ] |
| `PADDLE_API_KEY` | Paddle Developer tools | | [ ] |
| `PADDLE_CHECKOUT_URL` | 默认可 `https://pay.paddle.com/checkout` | | [ ] |
| `PADDLE_PRICE_STARTER_PACK_V1` | Catalog price id | | [ ] |
| `PADDLE_PRICE_MONTHLY_PASS_30D` | | | [ ] |
| `PADDLE_PRICE_SEASON_PASS_S1` | | | [ ] |
| `PADDLE_PRICE_COSMETIC_PET_WARDROBE` | | | [ ] |
| `PADDLE_PRICE_COSMETIC_COURTYARD_LOTUS` | | | [ ] |
| Webhook URL | `https://<YOUR_DOMAIN>/api/billing_webhook` | | [ ] |
| Vendor ID | Paddle 账户 | | [ ] |

### 12.3 Stripe HK（选配）

| 变量 | 从哪复制 | 勾 |
| --- | --- | --- |
| `STRIPE_SECRET_KEY` | `sk_test_…` 先，Live 再换 `sk_live_…` | [ ] |
| `STRIPE_WEBHOOK_SECRET` | `whsec_…` | [ ] |
| `STRIPE_SUCCESS_URL` | `https://<YOUR_DOMAIN>/?billing=success` | [ ] |
| `STRIPE_CANCEL_URL` | `https://<YOUR_DOMAIN>/?billing=cancel` | [ ] |
| `STRIPE_PRICE_STARTER_PACK_V1` | | [ ] |
| `STRIPE_PRICE_MONTHLY_PASS_30D` | | [ ] |
| `STRIPE_PRICE_SEASON_PASS_S1` | | [ ] |
| `STRIPE_PRICE_COSMETIC_PET_WARDROBE` | | [ ] |
| `STRIPE_PRICE_COSMETIC_COURTYARD_LOTUS` | | [ ] |

### 12.4 通道账号台账（非密钥）

| 通道 | 登录邮箱 | 对外品牌名 | 后台 URL | App / 游戏 ID | 状态 | 勾 |
| --- | --- | --- | --- | --- | --- | --- |
| Cloudflare | | `<YOUR_DOMAIN>` | dash.cloudflare.com | — | | [ ] |
| itch.io | | Fida Waters | itch.io/dashboard | | Tax □ 已交 | [ ] |
| CrazyGames | biz@ | Fida Waters | developer.crazygames.com | | Basic / Full | [ ] |
| Poki | biz@ | Fida Waters | developers.poki.com | | | [ ] |
| Paddle | | Fida Waters | vendors.paddle.com | | Sandbox / Live | [ ] |
| Stripe HK | | | dashboard.stripe.com | | 跳过 / KYC | [ ] |
| Steamworks | 新号 | Fida Waters | partner.steamgames.com | AppID | $100 □ W-8BEN □ Coming Soon 公开日 `____` | [ ] |
| 微信小游戏 | | 纯中文名 | mp.weixin.qq.com | AppID | 情况二 □ 备案 □ 12+ □ | [ ] |
| 抖音小游戏 | | 与软著一致 | developer.open-douyin.com | AppID | 软著 □ 备案 □ ICP □ | [ ] |
| Apple | | | developer.apple.com | Team ID | 选配 | [ ] |
| Google Play | | | play.google.com/console | | 选配 | [ ] |

### 12.5 打包命令速查（复制即跑）

工作目录必须是 `fida/`。临时目录只用仓库内 `tmp_work_slimshi/`（已被 gitignore）。

```bash
cd /Users/slimshi/VSCode/Tencent/fishing-game/fida

# itch / 静态 Web（index.html 在 zip 根）
python3 tools_slimshi/pack_slimshi.py tmp_work_slimshi/pack_itch_slimshi --public --web

# CrazyGames
python3 tools_slimshi/pack_slimshi.py tmp_work_slimshi/pack_crazygames_slimshi --public --web --portal crazygames

# Poki
python3 tools_slimshi/pack_slimshi.py tmp_work_slimshi/pack_poki_slimshi --public --web --portal poki

# 超体积时
python3 tools_slimshi/pack_slimshi.py tmp_work_slimshi/pack_portal_webp_slimshi --public --web --portal crazygames --webp

# Steam 桌面
python3 tools_slimshi/pack_slimshi.py tmp_work_slimshi/pack_steam_slimshi --public --desktop

# 自建 VPS / 国内香港轻量（带 server_slimshi，无社交剥离）
python3 tools_slimshi/pack_slimshi.py tmp_work_slimshi/pack_vps_slimshi --public --with-server
```

`--portal` 必须搭配 `--web`。`--with-server` 不可与 `--web` / `--desktop` 同时用。

---

## 13. 明天出门前 12 格检查（打印或置顶）

- [ ] 护照 + 身份证扫描件在桌面
- [ ] 美元卡 SWIFT 英文表已填
- [ ] 品牌英文名锁死：`Fida Waters`
- [ ] 微信/抖音中文名锁死：`________`（建议纯中文）
- [ ] 域名已买，`support@` 能收信
- [ ] 三页协议 URL 无痕可开（否则跳过 Paddle 提交）
- [ ] itch Tax Interview 用身份证当 TIN + China 10%
- [ ] CrazyGames / Poki 账号用 `biz@`
- [ ] Paddle 个人户 + 护照；**不注册 Lemon Squeezy**
- [ ] Steam **新号** + $100 + W-8BEN **Article 12 / 10%** + 身份证 TIN
- [ ] 日历：Coming Soon 14 天；付费后 21 天；Next Fest 报名 2027-04-25
- [ ] `FIDA_BILLING_MODE_SLIMSHI=sandbox` 直到密钥齐且 webhook 打通

---

## 14. 政策与法务边界（再读 60 秒）

1. **中国大陆公网无版号 = 不要人民币游戏内购。** 微信/抖音只 IAA。
2. **游戏币单向消耗**，官方不回收、不提现、不做玩家现金市场。
3. 软著 ≠ ICP ≠ 版号。IAA 走备案，IAP 才走版号。
4. Steam / 全球 Web 面向全球玩家；不要把国内当人民币主盘来运营。
5. 本文是操作手册，涉及预扣税、条约、出版与支付牌照，**过正式 Live 前找一次税务 + 法务复核**。

---

*文档路径：`fida/docs_slimshi/CHANNEL_REGISTRATION_STEP_BY_STEP_slimshi.md`*  
*下次你问「从哪开始」：打开第 1 节时间盒 + 第 13 节 12 格。卡在某一屏：打开对应第 3～8 节 + 第 11 节速查。*
