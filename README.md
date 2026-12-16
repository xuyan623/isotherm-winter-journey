# 等温线 ISOTHERM

> 这个寒假，去 0℃ 的哪一边？

《等温线 ISOTHERM》是一张会呼吸的寒假中国冬游图志：一条原创的 WebGL 寒暖光带横贯写意大地，14 个真实冬境坐标分布其间。用户可选一种「冬天人格」让页面替自己选一个目的地，再进入全屏气候舱看晨、昼、夜三幕影像，把心动的冬天带进冰火对决，最后盖印做成一张可下载的寒假登机牌。

主体验没有说明段落：只有地名、短句、数据、照片与动画。所有口径说明与图片署名收在「影像与数据来源」弹层与 `docs/` 中。14 地 × 晨/昼/夜三幕共 42 张开放许可实拍，均由页面本地自托管。

## 启动

要求 Node.js ≥ 22 与现代浏览器（建议 Chrome / Edge）。依赖全部装在项目目录内。

```bash
npm install
npm run dev        # 开发预览 http://127.0.0.1:5173
npm run build      # 类型检查 + 生产构建到 dist/
npm run preview    # 预览生产构建 http://127.0.0.1:4173
```

构建使用 Vite 的 `base: './'`，`dist/` 可放到任意静态目录或静态托管服务；页面只使用查询参数（`?place=`、`?vs=`、`?trip=`），不需要服务端路由重写。

## 体验地图

1. **寻冬（开场，`#atlas`）**：OGL/WebGL2 绘制的等温场与写意轮廓，14 个 HTML 坐标针；五类冬游罗盘（追雪 / 避寒 / 慢住 / 逛吃 / 出片）；「让冬天替我选」在候选坐标间转动罗盘后打开结果。WebGL 不可用时自动退回静态寒暖场，功能不缺。
2. **冬境长卷（`#gallery`）**：纸雪白展墙上的横向冬境胶片，支持拖拽、触控横滑、左右箭头与滚动吸附，悬停/聚焦展宽；开场筛选会同步作用于长卷。
3. **冬境切片（全屏 dialog）**：每地三幕真实摄影（晨 / 昼 / 夜）、按氛围预设运行的 Canvas 粒子、短邀约、参考温区、人均日预算、建议停留、四项编辑倾向、四个体验签与两个行李签；可加入/移出行程、切换上一处/下一处、直达对决。
4. **冰火对决（`#duel`）**：默认哈尔滨对三亚；两侧可重选与交换，可拖动的斜向温度缝揭示两种冬天；双极光谱对比温区、预算、天数与编辑倾向。
5. **寒假登机牌（`#trip`）**：最多 4 站、每站 1–8 天，可增减、排序、移除；实时汇总天数、人均预算区间与温度带；复制行程链接；Canvas 2D 原生绘制 1080×1350 的 `isotherm-ticket.png` 海报供预览与下载。行程保存在 URL 与 localStorage。

## 工具选型

| 工具 | 作用 | 说明 |
|---|---|---|
| React 19 + TypeScript 严格模式 + Vite 8 | UI 与构建 | 组件边界清楚，静态部署简单 |
| OGL + 手写 GLSL | 首屏活体等温场 | 轻量 WebGL2 封装；寒暖场、等高线、等温光带、颗粒与指针扰动均为原创着色器 |
| d3-geo | 坐标投影与写意轮廓 | 轮廓数据预简化入仓，运行时不请求地图瓦片或外网 |
| 原生 Canvas 2D | 切片氛围粒子、登机牌导出 | 不依赖 DOM 截图库，也不发第三方图片请求 |
| 原生 CSS 过渡/关键帧 + Web Animations | 章节展开、印章、拨盘与票根等编排 | 不额外引入动画运行时；首屏 JS 保持轻量，`prefers-reduced-motion` 下退化 |
| Noto Serif SC（900 展示体）/ Noto Sans SC 可变字重 + FontTools 子集脚本 | 本地中文字体 | SIL OFL 1.1；由官方/ Fontsource 上游生成 2 个 WOFF2 子集（共约 590KB），只含站内文案与海报用字；`scripts/fonts/build-font-subsets.py` 可按当前源码重建，无需运行时访问字体 CDN |
| Sharp + Node 脚本 | 摄影资产管线 | 下载原图、生成响应式 AVIF/WebP、LQIP、主色与许可清单 |
| Vitest / Playwright / axe-core | 单测、真浏览器 E2E、无障碍扫描 | 验收见下文 |

## 内容与数据口径

- **14 个冬境**：漠河、哈尔滨、长白山、阿勒泰·禾木、北京、拉萨、丽江、大理、腾冲、泉州、潮汕、厦门、三亚、西双版纳。每地的短邀约、三幕画面、体验签、行李签、参考温区、人均日预算、建议天数与编辑倾向分位于 `src/data/destinations.ts`，类型契约在 `src/types/domain.ts`，共享词表与口径在 `src/data/taxonomy.ts`。
- **气候**：`winter` 是 1–2 月气候参考温区，不是实时天气预报。逐项来源、链接、查阅日期与口径见 [`docs/content-sources.md`](docs/content-sources.md)。
- **预算**：`dailyBudget` 是编辑估算区间（人民币/人/天）：两人同行、舒适型住宿、常规餐饮、当地交通与普通门票；不含出发地往返大交通，也不是任何平台的实时报价。
- **编辑倾向**：`crowd / calm / photo / food` 是 1–5 的编辑判断，不是统计数据；人流分越高越热闹。
- **底图**：首屏轮廓是写意旅行示意，不画行政边界，也不是标准地图或导航用图；坐标使用真实经纬度。轮廓来源与降级策略见 `src/assets/map/README.md`（若存在）与代码注释。
- **服务边界**：只做旅行灵感与行程草稿，不提供预订、支付、库存或实时价格。

## 影像资产管线

南北两组计划文件位于 `assets-src/photo-plan-north.json` 与 `assets-src/photo-plan-south.json`。每项记录目的地、时刻、原图直链、原始文件页、作者、许可、标题与中文替代文本。运行：

```bash
node scripts/assets/process-media.mjs --region north
node scripts/assets/process-media.mjs --region south
```

脚本会校验每区 21 项镜头齐全、许可仅限 CC0 / Public domain / CC BY / CC BY-SA / Unsplash License，将原图缓存在 `.cache/sources/`，用 Sharp（不改动构图，等比缩放）生成 640 / 1280 / 1920 三档中不超过原图宽度的 AVIF（质量 58）与 WebP（质量 78），提取 1×1 主色与 32px 内嵌 LQIP，并输出：

- `public/media/{destinationId}/{moment}-{width}.{avif,webp}` — 运行时本地资源；
- `src/data/media-{north,south}.json` — 页面消费的媒体清单；
- `docs/credits-{north,south}.md` — 自动生成的逐图署名与许可表，应用内「影像与数据来源」同步读取清单。

许可与署名规则：

- 优先 Wikimedia Commons；只在缺少合适画面时用 Unsplash License 补位。拒绝 NC/ND、版权不明、水印与拼贴。
- 页面不运行时热链外部图片；所有 42 张照片均本地处理。
- 署名保留作者、许可链接、原始来源页、作品名与编辑说明（缩放、转码、页面调色/裁切）。CC BY-SA 素材的改编与再分发须遵守相同许可与署名要求。

## 目录

```text
src/
  app/          应用壳、全局状态、URL 与深链同步
  assets/fonts/ 本地字体子集（OFL 许可文本同目录）
  components/   图标、印章、响应式照片、页头页脚、来源弹层、Toast
  data/         内容事实源、词表、生成的媒体清单
  features/
    atlas/      首屏活体等温场、坐标针、冬游罗盘、随机选城
    gallery/    冬境长卷
    destination/ 全屏冬境切片与氛围粒子
    compare/    冰火对决
    trip/       寒假登机牌与海报预览
  lib/          格式、媒体、行程、URL、海报绘制、内容合并
  styles/       设计令牌与全局基础样式
scripts/
  assets/       摄影资产管线
  fonts/        站内用字字体子集生成（Python + fontTools + brotli）
  maps/         写意轮廓数据生成（若使用）
assets-src/     照片计划（来源元数据）
docs/           内容来源、影像署名、QA 报告
tests/          单元测试、E2E 与无障碍测试
```

## 验证命令

```bash
npm run typecheck
npm run lint
npm test
npm run build
npx playwright test        # 使用本机 Chrome（playwright.config.ts 中 channel: chrome）
```

首次跑 E2E 前需确认 `http://127.0.0.1:4173` 上正在运行或由 Playwright 自动启动 `npm run preview`。视觉截图与 QA 结论记录在 `docs/qa-report.md` 与 `artifacts/screenshots/`。

字体子集随源码提交，日常构建不需要 Python。若新增或修改了会显示在页面/海报上的文案，可按需重建子集（缺失的新字会先回退系统字体，但字形会与 Noto 略有差异）：

```bash
python -m pip install fonttools brotli
python scripts/fonts/build-font-subsets.py
```

脚本把官方 Noto Sans SC 可变字体与 Fontsource 打包的 Noto Serif SC 900 源文件下载到 `.cache/font-work/`（不提交），按 `index.html` 与 `src/` 中所有文本重新生成两个 WOFF2 并核对固定校验。

> 公开 Git 仓库只收录可复现的源码、测试、文档与站点媒体；`artifacts/` 中的截图、下载海报和 QA 日志体积较大，保留在本地交付工作区，不随仓库提交。源码独有的资源都会随仓库发布。

### 本机实测记录（2026-12-16 · 性能优化与切片交互修复）

#### 最终构建与优化结果

- **构建指纹（字体裁切修复后最终版）**：入口 `assets/index-B72CdNNM.js` + `assets/index-zvVXzqGb.css`；字体 `noto-sans-sc-wght-subset-CzKgEjcd.woff2`（可变 100–900）、`noto-serif-sc-900-subset-D28WTiia.woff2`；懒加载对决 `DuelSection-0YxuFL6f.js`、切片 `DestinationDialog-XKMmsEPu.js`、行程 `TripSection-D1Ye6pCQ.js`、来源 `SourcesDialog-CFexk2Pk.js` 独立拆分。
- **资产规模**：`dist/assets` 由旧的 12,636,980B（5 JS、5 CSS、196 WOFF2 + 98 WOFF，大量无用的 WOFF 也被复制）降到 **1,292,510B**（5 JS、5 CSS、2 WOFF2，共 12 个文件），其中字体原始字节 **590,208B**；含全部公共摄影素材的完整 `dist/` 由 51.52MB / 548 文件降到约 40.17MB / 256 文件。首屏 JS+CSS 的 gzip 由约 267KB 降到 **170,616B（166.6KiB）**，预算收紧为 200KiB。
- **字体策略**：不再引入 Fontsource 的全量 `@font-face` CSS（旧主 CSS 约 82% 是字体声明），改为 `src/styles/fonts.css` 中两个本地 `@font-face`。可变无衬线保留 100–900 全字重，展示衬线保持 900；子集覆盖当前 UI 与 Canvas 海报全部文案（1,279 个请求字符，无衬线覆盖全部；衬线缺的 ℃/箭头/数学符号等由同一无衬线回退）。新文案可按上文脚本重建；`@fontsource/*` 依赖已从 `package.json`/锁文件移除。
- **首页字体裁切修复**：用户上线后发现「等温线」后两字「温」「线」被切割。根因不是子集缺字，而是 `.titleWarm/.titleLine` 用 `background-clip:text` 上色时，背景只在 span 的盒内绘制，而标题为 `line-height: 0.88` 与负字距，字形下缘及右侧实际超出盒；旧构建已有此缺陷。修复为仅给这两个渐变字增加 `padding-bottom: 0.14em`、`padding-right: 0.06em` 并用等量负 `margin` 抵消，保持原有间距、行盒与标题下方短句的位置；渐变接点按新增绘制区域等比调整以保留原色阶。「等」仍使用普通文字前景色，不受影响。新增 [typography.spec.ts](tests/e2e/typography.spec.ts) 在 320/390/768/1024/1215/1440/1707/1920/2560 九种宽度用真实字形墨迹边界核对渐变绘制盒并检查无横向溢出，修复前失败、修复后 1/1 通过。
- **首屏外媒体**：`DuelSection` 通过 `IntersectionObserver`（提前 400px）在接近视口时才挂载两张对决照片，避免原生懒加载在布局暂态时提前请求；长卷图片同样设为 `loading=lazy`、`fetchPriority=low`，对决照片挂载后也保持低优先级懒加载。切片/来源浮层的空闲预取改为在 `window.load` 之后调度，立即点击仍可按需加载。
- **运行时**：`App` 把 `placeId !== null || sourcesOpen` 通过 `AtlasExperience.occluded` 传给 `IsothermField`。打开全屏切片或来源时，底层 WebGL 的 rAF 取消且不发绘制；关闭后恢复，既有滚轮离屏、标签页隐藏和减弱动态逻辑不变。
- **切片交互缺陷**：旧逻辑把「点击目标没有 `data-no-dismiss` 且不是控件」当成点在遮罩上，而全屏 pod 从未给左侧主视觉或留白加该标记，所以照片、标题、说明、经纬度、印章、标签及栏缝都会触发 `onClose()`。现已彻底移除该点击判定、容差常量和 `data-no-dismiss` 白名单，全屏切片只由显式关闭按钮、Esc 或「去对决」等调用方动作离开；主视觉横向滑动仍切晨/昼/夜，纵向拖动不切幕。

#### 优化前后测量

测量环境：Windows、系统 Chrome 158（headless，硬件 GPU ANGLE AMD Radeon 610M D3D11）、本地生产预览；同一套 Playwright + CDP 脚本先测 `7fc202b` 基线再测最终构建。桌面 1440×900 DPR1，移动 Pixel 7 412×915 DPR2.625；冷缓存为全新上下文，热缓存为同上下文重载。限速为 CDP 网络模拟 + CPU 倍率，不是实地运营商或真机数据。

| 指标 | 优化前 | 最终构建 |
|---|---:|---:|
| `dist/assets`（不含 `public/media` 副本） | 12,636,980B | **1,292,510B** |
| 首屏冷启动请求数 / ResourceTiming wire（桌面） | 51 项 / 2,553,214B | **17 项 / 915,709B（约 915.7KB）**；含文档的总 wire **916,726B**（约 916.7KB） |
| 首屏字体请求 | 34 项 / 1,661,544B | **2 项 / 590,808B** |
| 首屏 CSS wire（5 个块） | 127,858B | **30,972B** |
| 首屏图片 + favicon wire | 7 项 / 574,132B（含首屏外 2 张 1920 对决图 469,981B） | **5 项 / 104,151B**（4 张长卷 640 AVIF + favicon；无 1280/1920 图） |
| 桌面冷启动 FCP = LCP（3 次中位） | 1,620ms | **1,576ms** |
| 桌面热重载 FCP = LCP（中位） | 216ms | **144ms** |
| 移动冷启动 FCP = LCP（3 次范围） | 1,416–1,480ms | **1,324–1,416ms**（中位 1,396ms） |
| 移动热重载 FCP = LCP（范围） | 168–252ms | **108–132ms** |
| 移动 Fast 4G-like（9/1.5Mbps、40ms RTT）+ 4× CPU 冷启动 FCP = LCP | 中位 2,524ms | **中位 2,352ms** |
| 同上：FCP 后阻塞 / 总 blocking | 约 1.2s / 约 2.6–2.7s | **约 0.22s / 约 1.52s** |
| 移动 Lighthouse-like（1.6/0.75Mbps、150ms RTT）+ 4× CPU 冷启动 FCP = LCP | 约 3,882ms | **3,228ms**（3,264 / 3,192ms） |
| 同上：总 blocking | 约 1.8s | **约 1.32s** |
| CLS | 桌面 0.00057–0.00076；移动 0.00018 | **桌面冷/热与移动冷均为 0**；限速冷启动 0–0.00378 |

说明：冷启动首屏主线程仍有一次约 0.75s 的 React 首树/首帧初始化任务（3 次中位 777ms），因此桌面本地冷 FCP 仅小幅提前；本轮主要收益在网络字节、字体/CSS 体积、移动节流下的阻塞与切片打开后的帧调度。曾试过把布局测量或 WebGL 初始化延后到首帧后：FCP 可提前到约 1.0s，但产生约 1.1s 的后续阻塞任务、总 blocking 升高，未保留。

**运行时帧表现**（同一 1440×900 硬件 GPU 基准，6s 窗口）：优化前打开切片时底层 `IsothermField.tick` 289 次与切片 `AmbientCanvas` 289 次同时运行，各约 48fps，帧 p95 32.8ms，62 帧间隔 >25ms；最终构建切片空闲窗口内 `tick` 0 次、仅 `AmbientCanvas` 1,079 次绘制，帧 p95 **5.7ms**、max 6.5ms、>25ms 帧 **0**、长任务 **0**。切换目的地及切换午/夜后 `tick` 仍为 0；关闭切片后 `tick` 立即恢复；合成隐藏时所有 rAF 归零。首屏等温场静止时约 58.6fps、p95 24.75ms、6s 内长任务 0。脚本已按真实事件状态输出帧间隔，不用轮询注入延迟作为交互耗时。

**最终质量门槛结果**：`npx tsc --noEmit` 与 `npm run lint` 均 0 错；`npm test` **142 / 142** 通过；`npx playwright test` **48 / 48 通过**（3.3 分钟，无重试/跳过）；性能预算门槛连续 3 次独立复跑 6 / 6 通过。逐项证据与全套日志见 [`docs/qa-report.md`](docs/qa-report.md) 的 2026-12-16 追加章节。

**上线复验**：修复提交推送后帽子云自动重建，2026-12-16 12:20 CST 公网页面入口已为 `index-B72CdNNM.js` / `index-zvVXzqGb.css`，线上 12 个 `dist/assets` 文件均与本地构建逐字节一致；全新浏览器上下文在公网 1440×900、1707×950@1.5x、1920×1080 下确认渐变标题无裁切，桌面与手机触控复验无报错且切片点击不回退。

### 本机实测记录（2026-12-16 · Kimi K3.1 Pro 审美评审后的质感改版）

针对用户反馈「寻冬整体、冰火对决整体、登机牌主要是背景、网站图标」的配色与多色过渡“异样、廉价”。按用户要求，先把四个区域的桌面/手机真实截图与关键 token/渐变/过渡代码整理成自包含评审包 [KIMI-PROMPT.md](artifacts/design-review/KIMI-PROMPT.md)（`artifacts/design-review/`，9 张图），由用户在新窗口交给 **Kimi K3.1 Pro**；评审模型没有读取仓库、调用工具或渲染页面，仅返回文字处方。主代理据此改版并保留内容、布局骨架、功能与无障碍。

#### 改版落地

- **统一色彩系统**：墨色与纸白仍是主体；彩色 token 改为低饱和钴蓝 `--cold #8ebbd3`、氧化黄铜 `--warm #d8b875`、霜青 `--frost #a9d8d4`、余烬陶红 `--ember #d96f4e`、朱砂 `--cinnabar #b94f3c`、松石绿 `#79b39b`、山茶粉 `#c98d96`；`--fg-faint` 提至 `0.58`，focus 用 `#e5c98d` / 纸白主题 `#9a3f2d`。城市 accent 只保留在印章/标签，不再驱动整张照片或大面积背景，`atmosphere` 粒子色与 header glyph 同步。
- **寻冬**：背光由冷/暖/冰三团径向光改为单一墨青池；标题改为纸白占 62%/68% 后再在下缘微染黄铜→陶红或霜青；短标线/罗盘分隔线/热力图示去掉多色渐变，主按钮「让冬天替我选」改纯色余烬陶红、墨字、仅 1px 纸白内描边，hover `#e18462` 160ms，移除呼吸脉冲。WebGL 曝光 `1.32→1.08`、饱和度 `1.42→1.10`、颗粒 `.031→.018`、暗角 `.34→.24`、前置增益 `1.08+.06E→1.02+.02E`；所有 mood 固定钴蓝/黄铜冷暖并仅改变 bias/contrast/energy(.88–.98)/tempo，rAF 过渡约 320ms。筛选后 14 个坐标标签保持 `opacity:1`、无褪色滤镜，未命中仅由原生 disabled 语义标记。
- **冰火对决**：删掉 section 冷暖两团径向光，底为纯墨色线性渐变；照片彩色五层 scrim 压为「中性底部渐隐 + 12°方向冷/暖 14% 极薄染色」两层，删掉 blur(16px) 彩色光弧、白色芯、彩虹 conic 手柄描边与光谱环境光。为保住去掉彩雾后的可读性，底部中性渐隐实测加强为 `.98→.90@18%→.78@34%→.34@52%→transparent@72%`。大温度数字统一纸白、无 text-shadow；极地小标/圆点/光谱条左冷右暖；手柄纯色 `#0a1f29`、纸白 42% 线；入场 260–300ms、条形 280/180ms，减弱动态不播放入场光效。
- **登机牌**：背景删掉左下冰青与旧橙光，只留 `rgba(216,184,117,.055)` 单团黄铜柔光 + `#071820→#06151d→#040f16` 墨底；同心环改低透明黄铜 `rgba(216,184,117,.06)`、mask 收至 42%；纸尘只留 `rgba(244,241,232,.07)` 点阵，去掉斜向刻线。票纸由金/青两团高光改纯 `#f8f4ea→#efe9dc` 暖纸渐变 + 单层黑投影+1px 纸白边；下载按钮纯色 `#d8b875`、墨字、无光晕，hover `#e1c589`；温区带缩为 `#8ebbd3→#d8d5c7→#d96f4e`；印章底色为 `color-mix(in srgb, accent 32%, #f4f1e8)`。海报导出 Canvas 同步新色板/纸面/印章/带色，品牌字标改为无渐变霜青波线。
- **网站图标**：移除三色渐变与 defs，改为 `#0A1F29` 墨蓝底 + 1px `#42565E` 内描边 rx13、单条 `#A9D8D4` 6px 霜青波线与 `#D96F4E` 5px 观测点加 1.5px 墨色分离描边；16/32/64px 深浅主题下均可辨认。

#### 验证与结果

- **新增设计系统回归** [design-system.spec.ts](tests/e2e/design-system.spec.ts) 3 条：D01 校验令牌/对比度/标题/纯色旋钮/筛选标签全清晰；D02 校验对决两层 scrim、无光弧/彩虹手柄、纸白数字、冷/暖读数与动效时长；D03 校验登机牌背景/纸票/按钮/温区带/淡彩印章与无渐变 favicon。原 `atlas.test.ts`、`destination-atmosphere.test.ts` 的旧色板期望已更新为新语义。
- **对比度实测**：从真实渲染隐藏文字后的像素计算，对决左/右大数字最低对比度桌面 13.38/10.31、手机 15.28/13.47；小号极性文字最低桌面 7.04/5.39、手机 7.92/7.39（均优于大字 3:1、小字 4.5:1 门槛）。令牌静态对比：墨字 on 黄铜 9.74、墨字 on 陶红 5.59、纸白 on 墨底 16.41、冷蓝 on 墨底 9.00、黄铜 on 墨底 9.74。
- **最终构建质量门槛（2026-12-16）**：入口 `assets/index-ChHdnqTB.js` + `assets/index-BrcCQrzV.css`（raw 485,713B / 47,995B；gzip 159,425B / 10,801B，合计 **170,226B / 166.2KiB ≤200KiB**）；`npx tsc --noEmit` 0 错、`npm run lint` 0 错、`npm test` **142/142**；`npx playwright test` **51/51 通过**（3.3 分钟，EXIT=0，含 axe、键盘、减弱动态、响应式、字体裁切、海报导出、故障韧性及新增设计回归）；性能/模态暂停门槛 `--repeat-each=3` **6/6**。
- **资源预算仍有余量**：首屏 17 项资源 / 含文档 **914,796B** wire（字体 2 个 590,808B、图片+favicon 5 项 103,970B、CSS 5 块 29,714B、JS 5 块 189,289B），JS+CSS gzip 166.2KiB。改版截图（真实 Chrome，1440×900 与 390×844）：改版前 `artifacts/design-review/`、改版后 `artifacts/design-review-after/`；官方视觉测试截图仍更新在 `artifacts/screenshots/`。

**上线复验（2026-12-16 13:42 CST）**：`e9a51a1..f83dc7b` 的 8 个设计提交推送后帽子云自动重建；公网入口已切至 `index-ChHdnqTB.js` / `index-BrcCQrzV.css`，12 个 `dist/assets` 与本地最终构建逐字节一致。全新浏览器上下文实测桌面 1440×900 与触控手机 390×844：根令牌/标题/对决/section/两层 scrim/纯色手柄/双极条/登机牌背景与纸票/哑光按钮/淡彩印章/favicon 均符合新体系；寻冬 WebGL 与 14 个标签保持可读（避寒筛选后仍不透明），从坐标打开漠河切片并 Esc 关闭正常；两类字体 loaded，所有资源由 `isotherm1215-10l3s4cb.maozi.io` 提供；桌面寻冬/对决/登机牌与手机三态 console/page/network 错误均为 0。公网截图见 `artifacts/screenshots/live-redesign-*.png`。

已知限制：自动化仍为 Windows 系统 Chrome；Firefox/Safari 与低端实体手机帧率未实测。

### 历史交付实测记录（2026-12-15）

- **类型与静态检查**：`npx tsc --noEmit` 0 错误；`npm run lint` 0 错误、0 警告。
- **单元测试**：`npm test` → 8 个文件、**143 / 143 通过**（数据完整性与 42 张图/来源、URL 状态、行程与海报几何、图库/对决、切片/氛围、首屏投影/避让/筛选等）。
- **生产构建**：`npm run build` 成功；最终入口 `index-C7MG-UIW.js`（gzip 约 161KB）+ `index-m38ZbaC9.css`（gzip 约 111KB），首屏 JS+CSS gzip 合计约 **267KB ≤ 300KB**；Duel / Trip / DestinationDialog / Sources 动态拆分并在空闲时预取。
- **端到端**：最终构建上 `npx playwright test` → **42 / 42 通过**（3.3 分钟，无重试、无跳过）；覆盖桌面主流程、axe 四态、键盘与焦点循环、减弱动态、390/768 响应式、无 WebGL、断图占位、存储与剪贴板拒绝、畸形 URL、PNG 导出与失败重试。最终日志见 `artifacts/screenshots/qa-run-lead-final2.log`，逐项证据与人工复核项见 `docs/qa-report.md`。
- **真实产物**：42 张图均解码校验并生成 AVIF/WebP 多档；`poster-download.png` 为 1080×1350 PNG；桌面 1440×900、平板 768×1024、手机 390×844 截图已归档。
- **已知限制（非阻断）**：自动化只在 Windows 系统 Chrome 上运行，Firefox/Safari 未实机验证；位图许可证与署名已逐项核对，但部分温区通过公开气候表转引 CMA 常年值（`content-sources.md` 已披露），禾木为编辑综合；首屏为写意非标准地图；WebGL 帧率未在低端实体手机 GPU 上测量。

## 无障碍与性能约定

- 全流程可用键盘操作；dialog 使用原生 `showModal()` 管理焦点与 Esc，关闭后归还焦点；打开切片或来源时暂停背景滚动与底层等温场，关闭后恢复。全屏切片是完整叙事画布：点照片、标题、印章、标签、留白都不会关闭它，只有关闭按钮、Esc 或「去对决」等显式动作会离开；主视觉上的水平滑动仍用于切换晨/昼/夜。
- 减弱动态偏好下，首屏只画静态帧、不启动粒子循环、随机选城不旋转、过渡退化为即时切换。
- 图片使用 `<picture>` + AVIF/WebP `srcset`、显式宽高、懒加载；长卷与首屏外的对决大图采用低优先级懒加载，首屏不下载 1280/1920 照片。交互浮层的预取延后到 `window.load` 之后，立即点击仍由按需加载兜底。
- 字体只用两个本地子集（可变无衬线 100–900 + 展示衬线 900），不按几十个 unicode-range 分片；粗细、字面与海报 Canvas 字体栈保持不变。`npm run build` 的 JS+CSS gzip 预算为 200KiB，`tests/e2e/performance.spec.ts` 同时锁定 ≤2 个字体文件、首屏无高清大图、总传输 ≤1MiB。
- WebGL 失败或上下文丢失切到 CSS/SVG 回退；localStorage、剪贴板被禁用与畸形 URL 均有可用兜底。

## 许可与致谢

- 代码与原创视觉：本项目。第三方包遵循各自 MIT / Apache-2.0 / ISC / OFL 许可。
- 字体：Noto Serif SC、Noto Sans SC（Google / Adobe，SIL OFL 1.1），由 Fontsource / Google Fonts 上游子集化为站内用字并自托管；许可全文见 `src/assets/fonts/OFL-*.txt`。
- 照片：各摄影者与许可详见应用内「影像与数据来源」及 `docs/credits-north.md`、`docs/credits-south.md`。
- 轮廓参考数据：来源与处理见地图数据说明；仅作写意艺术示意。
