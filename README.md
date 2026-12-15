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
| Fontsource：Noto Serif SC（900 展示体）/ Noto Sans SC 可变体 | 本地中文字体 | SIL OFL 1.1；展示体只取 1 个字重以控制首屏 CSS；无需运行时访问字体 CDN |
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

> 公开 Git 仓库只收录可复现的源码、测试、文档与站点媒体；`artifacts/` 中的截图、下载海报和 QA 日志体积较大，保留在本地交付工作区，不随仓库提交。源码独有的资源都会随仓库发布。

### 本机实测记录（2026-12-15）

- **类型与静态检查**：`npx tsc --noEmit` 0 错误；`npm run lint` 0 错误、0 警告。
- **单元测试**：`npm test` → 8 个文件、**143 / 143 通过**（数据完整性与 42 张图/来源、URL 状态、行程与海报几何、图库/对决、切片/氛围、首屏投影/避让/筛选等）。
- **生产构建**：`npm run build` 成功；最终入口 `index-C7MG-UIW.js`（gzip 约 161KB）+ `index-m38ZbaC9.css`（gzip 约 111KB），首屏 JS+CSS gzip 合计约 **267KB ≤ 300KB**；Duel / Trip / DestinationDialog / Sources 动态拆分并在空闲时预取。
- **端到端**：最终构建上 `npx playwright test` → **42 / 42 通过**（3.3 分钟，无重试、无跳过）；覆盖桌面主流程、axe 四态、键盘与焦点循环、减弱动态、390/768 响应式、无 WebGL、断图占位、存储与剪贴板拒绝、畸形 URL、PNG 导出与失败重试。最终日志见 `artifacts/screenshots/qa-run-lead-final2.log`，逐项证据与人工复核项见 `docs/qa-report.md`。
- **真实产物**：42 张图均解码校验并生成 AVIF/WebP 多档；`poster-download.png` 为 1080×1350 PNG；桌面 1440×900、平板 768×1024、手机 390×844 截图已归档。
- **已知限制（非阻断）**：自动化只在 Windows 系统 Chrome 上运行，Firefox/Safari 未实机验证；位图许可证与署名已逐项核对，但部分温区通过公开气候表转引 CMA 常年值（`content-sources.md` 已披露），禾木为编辑综合；首屏为写意非标准地图；WebGL 帧率未在低端实体手机 GPU 上测量。

## 无障碍与性能约定

- 全流程可用键盘操作；dialog 使用原生 `showModal()` 管理焦点与 Esc，关闭后归还焦点；打开切片或来源时暂停背景滚动。
- 减弱动态偏好下，首屏只画静态帧、不启动粒子循环、随机选城不旋转、过渡退化为即时切换。
- 图片使用 `<picture>` + AVIF/WebP `srcset`、显式宽高、懒加载；加载失败显示带说明的色块占位。正文对比度、焦点可见性与触摸目标按 WCAG AA 方向检查。
- WebGL 失败或上下文丢失切到 CSS/SVG 回退；localStorage、剪贴板被禁用与畸形 URL 均有可用兜底。

## 许可与致谢

- 代码与原创视觉：本项目。第三方包遵循各自 MIT / Apache-2.0 / ISC / OFL 许可。
- 字体：Noto Serif SC、Noto Sans SC（Google / Adobe，SIL OFL 1.1），经 Fontsource 自托管。
- 照片：各摄影者与许可详见应用内「影像与数据来源」及 `docs/credits-north.md`、`docs/credits-south.md`。
- 轮廓参考数据：来源与处理见地图数据说明；仅作写意艺术示意。
