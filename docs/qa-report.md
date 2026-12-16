# 《等温线 ISOTHERM》独立 QA 报告

- **测试日期**：2026-12-15（Asia/Shanghai）
- **被测对象**：D:/Projects/Web/MindTrip，生产构建 dist/（React 19 + Vite 8 + TypeScript；系统 Chrome，Playwright 1.66，channel=chrome）
- **最终构建指纹**：入口 CSS **assets/index-m38ZbaC9.css**，入口 JS **assets/index-C7MG-UIW.js**；懒加载块含 **DestinationDialog-woil9pPc.js**、**DuelSection-D-kuqEom.js**、**TripSection-DkXvXt9m.js**、**SourcesDialog-DAowtTh_.js**。
- **最终结论**：**npm run build 成功；最终构建上全量 npx playwright test 为 42 passed / 0 failed（3.3m，无 retry、无 skip）**。验收项 1–13 全部通过；无未关闭阻断缺陷，另有 5 项已关闭缺陷与 4 项非阻断观察/自动化局限。

> QA 只写入 tests/e2e/**、tests/a11y/**、docs/qa-report.md、artifacts/screenshots/**，未修改 package.json、构建/测试配置或任何功能代码。
>
> **最终构建补记（2026-12-15 21:46 CST）**：QA 的 42/42 全量证据采集于入口 index-Gh9sQRl-.js / index-B1ElxwFv.css（已含全部无障碍、焦点循环、Sources 焦点归还修复）。此后 Lead 仅追加两项收尾：① 移动端顶栏 CSS（390px 隐藏拉丁字标，使登机牌计数徽标完整可见；320/360/390/768 实测徽标右缘 305/345/370/735，均不溢出）；② 懒加载章节的 Suspense 占位去掉 id 并为导航滚动加就绪重试，消除占位被真实章节替换时滚动命中游离节点的竞态（该竞态曾在 Lead 与 QA 并发跑测试时暴露为 A10-tablet 一次失败，另 3 例为两份套件共用 test-results 导致 trace 压缩包损坏）。Lead 随后单独执行 **npm run build + npx playwright test → 42 passed / 0 failed（3.3m，EXIT=0）**，最终日志 [qa-run-lead-final2.log](../artifacts/screenshots/qa-run-lead-final2.log)，并刷新桌面/移动端截图与 HTML 报告；构建指纹与第 2 节功能结论全部适用于最终构建。
>
> 公开 Git 仓库不收录 `artifacts/` 证据目录；本报告中的相对链接在本地交付工作区有效。

---

## 1. 最终执行记录

| 步骤 | 命令 | 结果 |
| --- | --- | --- |
| 类型检查（QA 文件） | npx tsc --noEmit，过滤 tests/e2e 与 tests/a11y 错误 | 无输出（测试侧零类型错误）；Lead 侧全项目 tsc 通过 |
| 生产构建 | npm run build | EXIT=0，built in 765ms，日志见 [qa-build.log](../artifacts/screenshots/qa-build.log) |
| 全量 E2E / 无障碍 / 响应式 / 降级 / 视觉采集 | npx playwright test | **42 passed (3.2m)**，EXIT=0，HTML 报告重新生成于 playwright-report/index.html |

**测试资产**：8 个 spec（accessibility 9、duel 3、journey 8、performance 1、resilience 7、responsive 2、trip-export 10、visual 2）共 42 用例；共享辅助 tests/e2e/helpers.ts、tests/a11y/axe.ts。

**运行配置**：workers=1、retries=0、trace=retain-on-failure、locale=zh-CN、timezone=Asia/Shanghai、baseURL=http://127.0.0.1:4173，webServer 自动 preview（已有 preview 时 reuse）。桌面默认 1440×900；移动端用独立 browser context：390×844、isMobile=true、hasTouch=true、DPR=2；平板 768×1024、hasTouch=true、DPR=2。

**执行过程说明**：首轮构建（BUILD_READY）实跑 25 passed / 16 failed，其中真实缺陷、过时测试断言与一次 Lead 并发重建导致的偶发 HTTP 500 混合存在；所有真实缺陷由 Lead 修复后，经 BUILD_READY_3 重建并全量复跑得到 42/42。下列通过数据均取最终一轮报告内嵌 annotations 与落盘 JSON，不沿用旧轮数字。

---

## 2. 验收项逐项结果（实测）

| # | 验收项 | 结论 | 对应自动化用例 |
| --- | --- | --- | --- |
| 1 | 开场、h1、14 坐标、WebGL/fallback、零报错 | **PASS** | [A01] |
| 2 | 追雪筛选 5 幅、aria-pressed/live region、未命中禁用、复位 14 | **PASS** | [A02] |
| 3 | 让冬天替我选：忙碌、~2s 内唯一 dialog | **PASS** | [A03] |
| 4 | 三幕切换/键盘/图片字幕、加入行程、深链、ESC、焦点归还、未知地不打开 | **PASS** | [A04-deeplink] [A04-click] [A04-unknown] |
| 5 | 满登机牌 4 站提示且不超限 | **PASS** | [A05] |
| 6 | 纸雪白长卷可读、mood 面板数、左右滚动、点面板开对应切片 | **PASS** | [A06] |
| 7 | 冰火对决默认双方、重选/同 id 互换/交换、温度缝、真实光谱、URL | **PASS** | [A07-default] [A07-select-swap] [A07-seam] |
| 8 | 空态/汇总/天数与边界/排序移除/清空/刷新恢复/复制成功 | **PASS** | [A08-empty] … [A08-copy]、[A08-return-edit] |
| 9 | PNG 导出真实 download 1080×1350 >30KB、失败重试 | **PASS** | [A09-export] [A09-failure] |
| 10 | 390×844 触屏 / 768×1024 主流程可达、无横向溢出、标题不遮控件、trip 不被遮挡 | **PASS** | [A10-mobile-390] [A10-tablet-768] |
| 11 | axe 无 serious/critical、纯键盘旅程、焦点圈定、减弱动态 | **PASS**（附人工复核项） | [A11-axe-opening/slice/full/sources] [A11-keyboard] [A11-focus-trap] [A11-reduced-motion] |
| 12 | 无 WebGL、断图占位、storage 抛错、剪贴板被拒、畸形 URL、Sources 弹层 | **PASS** | [R01] [R02-dialog] [R02-gallery] [R03] [R03b] [R04] [R05] [A12-sources] [A12-sources-focus] |
| 13 | 首屏 JS+CSS gzip ≤300KB，字体/图片分开报告 | **PASS** | [A13-budget] |

### 1) 开场与资源健康 — [A01]
- WebGL2 实际可用：[data-testid="atlas"][data-atlas-state="webgl"]，atlas-canvas 1440×900，dataset.renderer="webgl2"（annotation：**WebGL2 canvas 1440x900**）；另由 [R01] 强制无 WebGL 验证静态 fallback。
- h1 可访问名「等温线」且含可见标题文本；14 个坐标按钮全部可见、启用、aria-disabled="false"、data-mood-match="true"；可访问名为内容派生新结构：短地名 + 温区 + 隐藏后缀「，打开冬境切片」，例如「漠河 −35°~−18° ，打开冬境切片」「版纳 +12°~+26° ，打开冬境切片」。
- 初始 live region「全部：14 个冬境」，mood-all aria-pressed="true"，长卷 14 幅、空登机牌可见。全程 console.error＝0、未捕获 pageerror＝0、requestfailed＝0、HTTP≥400＝0。

### 2) 追雪筛选 — [A02]
- 点「追雪」后：mood-snow aria-pressed="true"、mood-all="false"、#atlas[data-mood="snow"]；atlas-readout（role=status aria-live=polite）文本 **「追雪：5 个冬境」**；gallery-status 为 **「追雪 · 5 幅」**。
- 长卷仅剩 5 个命中面板：mohe、harbin、changbaishan、hemu、beijing；其余 9 个面板 count=0。9 个未命中坐标 data-mood-match="false"、aria-disabled="true" 且原生 disabled；对三亚坐标执行程序化 .click() 后仍无 dialog。
- 点击长卷「看全部」恢复 14 幅、14 个坐标全部启用、mood-all="true"；再用「全部」按钮复位、再次点已激活「追雪」切换回全部，均恢复 14。

### 3) 让冬天替我选 — [A03]
- 点击后立即 disabled、aria-busy="true"；转动期间对其中心坐标连点 4 次鼠标并额外程序化 .click() 3 次。
- 结果只出现 **1 个 role=dialog**（dialog[open] 计数=1），annotation：**dialog visible after 1658ms; picked harbin**（含 Playwright 调度开销；实现转动 1100ms，测试阈值 <2500ms）。dialog 内 h2「哈尔滨」、三幕按钮「清晨/午后/入夜」、关闭按钮「关闭冬境切片」齐全；结束后表盘恢复 enabled、aria-busy="false"，URL 的 place 与结果一致。

### 4) 冬境切片 — [A04-deeplink] [A04-click] [A04-unknown]
- 深链 /?place=harbin 直接打开唯一 dialog，data-destination-id="harbin"，可访问名「哈尔滨」；默认清晨：aria-pressed 仅 morning=true，caption 文本「清晨 · 晨雪街角」，data-moment="morning"；对应 slide data-active="true"、非活动 slide aria-hidden="true"。
- 切午后：caption「午后 · 冰雪城堡」，slide afternoon 的 img src 含 afternoon 且 naturalWidth>0，alt 非空，计算 opacity→1，旧 morning opacity→0；切入夜：caption「入夜 · 蓝调冰灯」，night active、opacity→1；黎明/昼/夜三张图 src 两两不同。
- 键盘：从关闭按钮聚焦状态按 ArrowRight 切午后、再切入夜，ArrowLeft 回午后、再回清晨；从清晨 ArrowLeft 环绕至入夜。坐标点击打开后同样生效。
- 点「加入行程」：按钮文本含 **已盖印**（可见印章字如「冰已盖印」，属有意设计）、aria-pressed="true"、data-state="sealed"；header「登机牌」徽标 aria-label 0 站→**1 站**、文本 0→1；URL trip=harbin:4；localStorage isotherm:trip:v1 = [{"id":"harbin","days":4}]；Toast 含「哈尔滨」。
- 冒号/逗号由 URLSearchParams 编码（地址栏 trip=harbin%3A4，searchParams.get('trip') === 'harbin:4'）。
- ESC：dialog 卸载，place 参数移除、body.is-locked 清除、trip 保留；焦点回到确切触发按钮 atlas-beacon-harbin（data-destination-id="harbin"）。
- /?place=atlantis：不打开任何 dialog；随后点真实坐标大理仍能正常打开并 ESC 关闭。
- 漠河最终真实字幕已实测：清晨「雪屋炊烟」、午后「神州北极」、入夜「木屋灯火」。

### 5) 满态登机牌 — [A05]
- /?place=xiamen&trip=harbin:4,sanya:5,dali:4,lijiang:3：徽标 4 站，厦门切片按钮为「加入行程」、aria-pressed="false"。
- 点击加入后 **dialog 内部** destination-trip-hint（role=status）可见并包含完整提示 **「登机牌最多 4 站，先取下一枚印章再添」**；按钮仍为「加入行程」/aria-pressed="false"，徽标仍 4 站；URL 的 trip 仍为四站 harbin:4,sanya:5,dali:4,lijiang:3（不含 xiamen），localStorage 仍四条，trip-stop-xiamen 不存在；全局 Toast 也含「最多 4 站」。
- 移除丽江释放名额后再从坐标打开厦门点击加入：变「已盖印」、徽标仍 4 站、URL 变为 harbin:4,sanya:5,dali:4,xiamen:3（默认 3 天）。

### 6) 冬境长卷 — [A06]
- #gallery.theme-paper 存在；实测 computed 背景亮度 >0.55、标题墨色对比度 ≥7 的阈值断言通过，标题「冬境长卷」可见；不是深色底。
- 逐项点 mood 后长卷幅数与 live 标签同步：追雪 5、避寒 7、慢住 8、逛吃 4、出片 10；全部 14。避寒激活时面板恰为 dali、tengchong、quanzhou、chaoshan、xiamen、sanya、xishuangbanna（哈尔滨不存在）。
- 全部状态下左右按钮：初始左禁用右启用；右按钮后 scrollLeft **0 → 1363**（annotation），左按钮后回到 **0**（允许平滑滚动，poll 等待）。面板可访问名包含「打开漠河冬境切片」/「打开三亚冬境切片」。
- 点击长卷面板打开对应切片：漠河面板 → dialog data-destination-id="mohe"、标题「漠河」；三亚面板 → id=sanya、标题「三亚」；ESC 均可关闭。

### 7) 冰火对决 — [A07-default] [A07-select-swap] [A07-seam]
- 默认：两个 select 可访问名「更换左侧冬境 / 更换右侧冬境」，值 harbin / sanya；stage data-left="harbin" data-right="sanya"；两侧背景层 data-destination-id 相应。7 行光谱均可见：参考温区、人均日预算、建议停留 + 人气/松弛/出片/逛吃。
- 真实文本值（默认）：左哈尔滨温区 **−24° ~ −12°**、日预算 **¥800–¥1,300**、建议 **4 天**、分值 5/2/5/4；右三亚 **+20° ~ +27°**、**¥1,100–¥1,700**、**5 天**、分值 5/3/4/3；预算带「估算」限定，左右徽标/舞台温度章显示哈尔滨−24°、三亚+27°。
- 换人：左改漠河 → 左值全部变 −35°~−18° / ¥700–¥1,100 / 3 天 / 3,4,5,2，右保持不变，URL vs=mohe,sanya。右再改哈尔滨 → mohe,harbin，两侧数值同步更新。
- 同 id 互换：在左侧选右侧已有的 harbin → 双方交换为 harbin,mohe（select 值、stage data、两侧背景层、光谱全部对应），URL vs=harbin,mohe；在右侧选左侧已有的 harbin → 再交换为 mohe,harbin，始终无重复。
- 「交换对决双方」按钮：mohe,harbin → harbin,mohe，光谱左右对调、URL 同步；再交换恢复。
- 温度缝 range（可访问名「拖动冰火温度缝」，testid duel-range，min18 max82）：annotation **initial=50, keys=53, drag=62, home=18, end=82, programmatic=68**；--split 与 data-split 同步 50→53→62，Home/End 钳制 18/82，再按 ArrowLeft 仍 18、ArrowRight→19。
- 真实鼠标拖动 range 后值由 52→62；clip-path 实测也变化：**polygon(0px 0px, 50% 0px, calc(50% - 72px) 100%, 0px 100%)** → **… 62% … calc(62% - 72px) …**。

### 8) 寒假登机牌与管理 — [A08-*]
- 空态：trip-empty 可见，按钮「去寻一个冬天」（testid go-explore）可见，汇总「0 站 · 共 0 天」，预算/温区均为「—」，导出按钮 disabled，徽标 0 站；点 CTA 后滚动回开场顶部且 atlas 进入视口。
- /?trip=harbin:4,sanya:5：徽标 2 站；列表顺序哈尔滨、三亚；输出 aria-label「哈尔滨停留 4 天」「三亚停留 5 天」；汇总 **「2 站 · 共 9 天」**；人均预算 **¥8,700–¥13,700**（哈 4×(800–1300)=3200–5200；三 5×(1100–1700)=5500–8500）；温区 **−24°~+27°**；两个温区刻度存在；文案含「不含出发地往返大交通」「估算」；localStorage 同步两条。
- 增减：哈尔滨 4→3 天：汇总 2 站/8 天、预算 ¥7,900–¥12,400、URL harbin:3,sanya:5、存储同步；再 +→4 天恢复 9 天/¥8,700–¥13,700；三亚 5→4：汇总 8 天、¥7,600–¥12,000、URL harbin:4,sanya:4；再 + 恢复。
- 边界：/?trip=harbin:1,sanya:8 时减哈尔滨 disabled、加三亚 disabled，另两按钮 enabled；汇总 9 天/¥9,600–¥14,900。哈尔滨 +→2：减恢复 enabled、10 天、¥10,400–¥16,200；三亚 −→7：加恢复 enabled、9 天、¥9,300–¥14,500、URL harbin:2,sanya:7；哈尔滨 −→1 后减再次 disabled。
- 排序/移除/清空：初始上移哈尔滨 disabled、下移三亚 disabled、上移三亚 enabled、下移哈尔滨 enabled；下移哈尔滨 → 顺序 [sanya, harbin]、URL sanya:5,harbin:4、存储顺序一致、按钮禁用态对调；上移哈尔滨恢复。移除三亚 → 仅剩哈尔滨，1 站/4 天、¥3,200–¥5,200、温区 −24°~−12°，URL trip=harbin:4；移除哈尔滨 → 空态重现、0 站/0 天、导出 disabled、徽标 0 站、URL 查询串为空（trip 被移除）、存储 []。
- 刷新恢复：/?place=harbin 打开切片加入 → URL trip=harbin:4 → ESC → page.reload() 后仍 1 站/4 天/¥3,200–¥5,200；再加到 5 天（预算 ¥4,000–¥6,500、存储 days:5）后直接访问无参数的 /，仅凭 localStorage 恢复「哈尔滨 5 天」、1 站/5 天/¥4,000–¥6,500。
- 共享链接继续编辑 [A08-return-edit]：/?trip=harbin:4 → 点坐标厦门 → 加入（已盖印、徽标 2 站、URL harbin:4,xiamen:3）→ ESC 关闭后徽标仍 2 站、两站均保留、汇总「2 站 · 共 7 天」、URL 保留 harbin:4,xiamen:3、localStorage 两条。
- 复制链接（授权 clipboard-read/write）：点「复制行程链接」后 copy-status（role=status aria-live=polite）显示「已复制」，无手动降级框；navigator.clipboard.readText() 实测等于 **http://127.0.0.1:4173/?trip=harbin%3A4%2Csanya%3A5**（annotation）。

### 9) 海报导出 — [A09-export] [A09-failure]
- 点击「下载我的寒假登机牌」后 poster-dialog 可见、唯一 role=dialog 可访问名「登机牌预览」，标题「登机牌预览」，预览 img src 以 data:image/png;base64, 开头、complete、naturalWidth=1080、naturalHeight=1350、width/height 属性 1080/1350、alt 非空。
- 真实存在 **a[download="isotherm-ticket.png"]**（tagName=A，可访问名含「保存 PNG」，href 为 PNG data URL 且 >30,000 字符）。通过 page.waitForEvent('download') 点击下载：suggestedFilename=isotherm-ticket.png，download.failure() === null，saveAs 保存到 [poster-download.png](../artifacts/screenshots/poster-download.png)。
- 实际保存文件解析（独立读取与测试 annotation 一致）：**1,703,806 字节（约 1.63 MiB / 1664 KiB）**，PNG 签名 **89504e470d0a1a0a**，首个块 **IHDR**，**宽 1080 × 高 1350**，bitDepth=8，colorType=6，超过 30KB 门槛；人工目检票据版式完整清晰（标题、冰/椰印章、哈尔滨4天、三亚5天、9天/2站、¥8,700–¥13,700、温区条、签发日期/编号、免责小字）。海报预览 dialog 截图为 [desktop-1440-poster-preview.png](../artifacts/screenshots/desktop-1440-poster-preview.png) / [mobile-390-poster-preview.png](../artifacts/screenshots/mobile-390-poster-preview.png)，另有导出用例留证 [export-preview-dialog-harbin-sanya.png](../artifacts/screenshots/export-preview-dialog-harbin-sanya.png)。
- 失败态：addInitScript 临时覆写 HTMLCanvasElement.prototype.toDataURL 仅首次抛错。点击导出后 rail 出现 poster-error（role=alert），文案「没能盖出这张登机牌，请稍后重试。」，含「重试」按钮；dialog 未打开，导出按钮恢复 enabled/非 busy，页面 h1 与行程汇总仍正常（见 [export-failure-retry-state.png](../artifacts/screenshots/export-failure-retry-state.png)）。点击「重试」后第二次委托真实编码器成功：预览 dialog 可见、naturalWidth=1080、保存链接出现、错误节点消失，无未捕获异常。

### 10) 响应式 390×844 与 768×1024 — [A10-mobile-390] [A10-tablet-768]
- 真实触屏 context 下只用 .tap() 完成：追雪筛选（5 幅）→ 点哈尔滨坐标 → 切片清晨/午后/入夜切换 → 加入行程（已盖印，徽标 1 站）→ 关闭 → 长卷「看全部」恢复 14 → 对决交换（left=sanya right=harbin，URL vs=sanya,harbin，温度读数对调）→ 满登机牌 harbin:4,sanya:5,dali:4,lijiang:3 → 加减/排序/移除/导出/复制等控件逐个可滚动到视口并可命中 → 真实点击「增加哈尔滨天数」后 4 站/17 天、预算 ¥13,500–¥21,450、URL harbin:5,sanya:5,dali:4,lijiang:3 → 点导出打开海报预览（naturalWidth=1080）、关闭后焦点回 download-ticket → 访问 /?trip= 空态 → 点「去寻一个冬天」滚回开场。
- **横向溢出**：mobile 在 opening、after-snow-filter、slice-open、after-slice-close、gallery、duel、trip-full、poster-preview、trip-empty 九个状态 scrollWidth 均为 **390 = innerWidth 390**；tablet 九状态均为 **768 = innerWidth 768**，全部满足 ≤ innerWidth+1；poster dialog 包围盒左右/上下亦未越出视口。
- **标题不遮控件**：几何上 h1 与 6 个 mood 按钮 + 随机表盘的相交面积均为 0；表格盘与追雪/全部按钮滚动到视口后中心点 hit-test 均命中自身（elementFromPoint 不被标题/其他层遮挡）。
- **trip sticky**：动态枚举 #trip 所有后代计算样式，最终布局未发现 position: fixed/sticky 的覆盖条（annotations 均为 []）。对 13 个行程控件（各站加减/上下移/移除、导出、复制）逐个滚动至视口中心：包围盒四边均在视口内且中心 hit-test 命中自身；若未来加入 sticky，用例会动态校验子控件归属与相交面积。页面底部亦检查 footer 不被 trip 内 sticky 覆盖。
- 截图：[mobile-390-opening.png](../artifacts/screenshots/mobile-390-opening.png)、[mobile-390-gallery.png](../artifacts/screenshots/mobile-390-gallery.png)、[mobile-390-duel.png](../artifacts/screenshots/mobile-390-duel.png)、[mobile-390-poster-preview.png](../artifacts/screenshots/mobile-390-poster-preview.png)、[mobile-390-trip-full.png](../artifacts/screenshots/mobile-390-trip-full.png)、[mobile-390-trip-empty.png](../artifacts/screenshots/mobile-390-trip-empty.png)、[tablet-768-opening.png](../artifacts/screenshots/tablet-768-opening.png)、[tablet-768-gallery.png](../artifacts/screenshots/tablet-768-gallery.png)、[tablet-768-duel.png](../artifacts/screenshots/tablet-768-duel.png)、[tablet-768-slice-harbin-morning.png](../artifacts/screenshots/tablet-768-slice-harbin-morning.png)、[tablet-768-slice-harbin-night-sealed.png](../artifacts/screenshots/tablet-768-slice-harbin-night-sealed.png)、[tablet-768-trip-full.png](../artifacts/screenshots/tablet-768-trip-full.png)、[tablet-768-trip-empty.png](../artifacts/screenshots/tablet-768-trip-empty.png)、[tablet-768-poster-preview.png](../artifacts/screenshots/tablet-768-poster-preview.png)。

### 11) 无障碍与减弱动态 — axe ×4、[A11-keyboard]、[A11-focus-trap]、[A11-reduced-motion]、[A12-*]
**axe-core（@axe-core/playwright 1.66 / axe 4.14，withTags wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa）最终结果：**

| 状态 | critical | serious | moderate | minor | 通过规则数 | incomplete（非 violation，需人工复核） | 证据 |
| --- | ---: | ---: | ---: | ---: | ---: | --- | --- |
| 开场 / | 0 | 0 | 0 | 0 | 27 | color-contrast 299 节点 | [opening.json](../artifacts/screenshots/axe/opening.json) |
| 打开切片 /?place=harbin | 0 | 0 | 0 | 0 | 23 | color-contrast 50 节点；aria-prohibited-attr 1 节点 | [slice-harbin.json](../artifacts/screenshots/axe/slice-harbin.json) |
| 满登机牌（4 站） | 0 | 0 | 0 | 0 | 30 | color-contrast 335 节点 | [boarding-pass-full.json](../artifacts/screenshots/axe/boarding-pass-full.json) |
| Sources 弹层 | 0 | 0 | 0 | 0 | 18 | color-contrast 40 节点 | [sources-dialog.json](../artifacts/screenshots/axe/sources-dialog.json) |

**纯键盘旅程 [A11-keyboard]**：全程仅 Tab/Enter/Escape/Arrow 键。从页面初始焦点按 Tab **22 次**到 mood-snow → Enter，aria-pressed=true、readout「追雪：5 个冬境」、长卷 5 幅；再 Tab **5 次**到 random-winter → Enter，立即 disabled+busy，**1928ms** 后打开唯一 dialog（选中长白山）；方向键右→午后、右→入夜、左→午后；ESC 关闭后焦点回 random-winter；继续 Tab **25 次**到启用中的 atlas-beacon-mohe → Enter 打开漠河，字幕随 ArrowRight/ArrowLeft 在「神州北极」与「雪屋炊烟」间切换；ESC 后焦点回 atlas-beacon-mohe。annotation 原文：**tabs to mood-snow=22, to random-winter=5, random opened changbaishan in 1928ms, tabs to beacon-mohe=25**。

**焦点圈定 [A11-focus-trap]**：打开切片后初始焦点在 destination-close；连续 20 次 Tab 的 activeElement 均在 dialog 内（destination-dialog.contains(activeElement)=true）。循环序列 annotation：**destination-moment-morning → destination-moment-afternoon → destination-moment-night → destination-toggle-trip → destination-duel → destination-prev → destination-next → destination-close**，随后进入第二轮并完整重复到第 20 步，全程无 BODY/背景元素。ESC 关闭后 activeElement 回 atlas-beacon-harbin。

**减弱动态 [A11-reduced-motion]**（page.emulateMedia reducedMotion=reduce + 注入 rAF 计数/读取切片 2D canvas 像素）：annotation 原文 **normalRafPer700ms=64, normalAmbientPixels=844, reducedRafPer1000msWithDialog=0, reducedRafAfterSwitch=0, reducedAmbientPixels=0, reducedRafPer1000msAtlas=0, reducedRandomOpenMs=480, dialAnimation={animationName:"none",animationDuration:"1e-06s",animationIterationCount:"1"}**。即：普通模式实时动画循环确实运行（对照 64 次/700ms，粒子 canvas 844 个非透明像素）；减弱动态下打开切片 1000ms 内 rAF **0** 次、切换午后仍 0 次、粒子 canvas 非透明像素 **0**、开场 atlas 1000ms 内 rAF **0** 次、表盘动画 none；随机选城不再等待 1100ms 转动，约 480ms（含点击调度）即打开；三幕切换仍正确改变 active/caption。截图 [reduced-motion-opening.png](../artifacts/screenshots/reduced-motion-opening.png)、[reduced-motion-slice-harbin.png](../artifacts/screenshots/reduced-motion-slice-harbin.png)。

**Sources 弹层 [A12-sources] [A12-sources-focus]**：页脚按钮「影像与数据来源」（open-sources）打开原生 dialog，可访问名「影像与数据来源」，打开后焦点在内部关闭按钮；四个 h3 精确为「数字怎样得来」「温区参考依据」「影像来源」「字体与制作」；含口径原文（温区参考非实时预报、预算非报价、编辑分值非统计、非标准地图、不提供预订/支付、Noto 字体 OFL 1.1 等）；14 条气候来源 li（含「中国天气网、CMA 1991–2020（哈尔滨）」）；14 个可展开来源分组共 **42 张**；展开漠河组有 3 条 credit li，含真实作者、许可（CC/Unsplash 等）与 ≥3 个 http(s) 原始/许可链接，文本含「清晨」。点击关闭按钮与按 Escape 均关闭并解除 body 锁；[A12-sources-focus] annotation 实测两条路径关闭后 activeElement 均为 **{"tag":"button","testId":"open-sources","text":"影像与数据来源"}**。

### 12) 降级与韧性 — [R01] [R02-*] [R03/R03b] [R04] [R05]
- **无 WebGL [R01]**：init script 让 HTMLCanvasElement.prototype.getContext('webgl'/'webgl2') 返回 null。atlas data-atlas-state="fallback"，无 atlas-canvas，atlas-fallback[data-fallback-renderer="svg"] 可见，静态 SVG 1440×900、图形元素 >20、渐变 >3；截图 [degraded-no-webgl-opening.png](../artifacts/screenshots/degraded-no-webgl-opening.png)。14 坐标可点；点追雪仍筛选 5 幅；点随机仍 disabled/busy 后 **1952ms** 打开唯一 dialog（annotation：static SVG 1440x900, random opened beijing in 1952ms），选项在追雪池内；ESC 焦点回 random-winter；重置全部后点大理坐标打开正确切片，2D ambient canvas 存在；全程零 console error/pageerror。
- **切片断图 [R02-dialog]**：page.route 按 pathname 含 /media/harbin/morning- abort。确认 failedRequests 含注入 URL；清晨 slide 的 ResponsivePhoto 输出 .photo-fallback[role=img][aria-label*="影像暂不可用"]，可见文本「影像暂歇」，该 slide 无残留 img（不破图）。aria/caption 仍正常；切换午后成功后真实 img naturalWidth>0，证明其他幕不受影响。截图 [degraded-image-fallback-dialog-harbin.png](../artifacts/screenshots/degraded-image-fallback-dialog-harbin.png)。
- **长卷断图 [R02-gallery]**：abort /media/mohe/morning-；漠河面板显示「影像暂歇」role=img、无破损 img，按钮仍可打开漠河切片；邻接哈尔滨面板仍是真实照片且无 fallback；截图 [degraded-image-fallback-gallery.png](../artifacts/screenshots/degraded-image-fallback-gallery.png)。
- **localStorage 抛错 [R03]**：覆写 Storage.prototype 的 getItem/setItem/removeItem/clear/key 抛 SecurityError，并实测确认页面内调用抛错。直接访问 /?trip=harbin:4：应用正常渲染 14 坐标、1 站行程；授权剪贴板后复制链接成功显示「已复制」，剪贴板文本等于 **http://127.0.0.1:4173/?trip=harbin%3A4**；加一天到 5 天，汇总/预算 ¥4,000–¥6,500 与 URL trip=harbin:5 正常更新，无 pageerror。
- **[R03b] 存储不可用时切片内加站后关闭**：从 / 打开哈尔滨切片加入（已盖印、徽标 1 站、URL trip=harbin:4）→ ESC 后徽标仍 1 站、trip-stop-harbin 仍在、URL trip=harbin:4 保留，不丢失新增。
- **剪贴板被拒 [R04]**：覆写 navigator.clipboard.writeText 返回 rejected NotAllowedError。点击后 copy-fallback 可见含「请手动复制链接」，只读 share-url-input（aria-label「行程分享链接」）可见，value 等于正确分享 URL **http://127.0.0.1:4173/?trip=harbin%3A4%2Csanya%3A5**，readonly 属性存在，copy-status 不显示已复制；手动框自动获得焦点且 selectionStart=0、selectionEnd=value.length（全选），按钮恢复可用非 busy，主标题与汇总仍正常；截图 [clipboard-denied-manual-copy.png](../artifacts/screenshots/clipboard-denied-manual-copy.png)。随后点哈尔滨 +1 天，汇总变 2 站/10 天，copy-fallback 随 CopyTripLink remount 消失，组件恢复 idle，应用未崩。
- **畸形 URL [R05]**：/?place=unknown&vs=x,x&trip=bad:99,harbin:-2,harbin:3。正常加载 h1/14 坐标，无 dialog；对决回落为不同合法双方 harbin / sanya（stage data 与光谱值 −24°~−12° / +20°~+27° 正常）。trip 经清理/钳制后仅 1 站 harbin、1 天（bad 未知剔除；harbin:-2 钳为 1；重复 harbin:3 丢弃），UI「1 站 · 共 1 天」、预算 ¥800–¥1,300、温区 −24°~−12°、徽标 1 站；localStorage 写入 **[{"id":"harbin","days":1}]**。随后加一天：汇总 1 站/2 天、预算 ¥1,600–¥2,600，URL trip 参数被写回规范化 harbin:2；左侧改漠河后 URL vs 写回 mohe,sanya。截图 [resilience-malformed-url-sanitized.png](../artifacts/screenshots/resilience-malformed-url-sanitized.png)。（初始地址栏未立即重写的细节见第 4 节观察项。）

### 13) 首屏资源预算 — [A13-budget]
测量方法：① 解析最终 dist/index.html 实际引用的入口 JS/CSS，用 Node zlib.gzipSync(buffer,{level:9}) 计算；② 通过 preview 首次打开 /、等待字体与 networkidle 后再等 1.5s，读取浏览器 PerformanceResourceTiming 交叉核对。完整数据见 [performance-budget.json](../artifacts/screenshots/performance-budget.json)。

| 构建产物（构建时引用） | 原始字节 | gzip level 9 | 说明 |
| --- | ---: | ---: | --- |
| JS assets/index-Gh9sQRl-.js | 485,857 B（474.5 KiB） | **159,494 B（155.8 KiB）** | React 入口 + 首屏 atlas/gallery 等 |
| CSS assets/index-B1ElxwFv.css | 277,155 B（270.7 KiB） | **107,751 B（105.2 KiB）** | 入口样式（含字体 @font-face） |
| **JS+CSS 合计** | **763,012 B** | **267,245 B（261.0 KiB）** | **≤ 300 KiB（307,200 B）PASS；占预算 87.0%，余量 39,955 B** |

浏览器实测首次加载（同一 Timing 分组；与构建 gzip 口径不同，仅作真实传输报告）：

| 类别 | 请求数 | transferSize 合计 | encodedBodySize 合计 | 备注 |
| --- | ---: | ---: | ---: | --- |
| 导航 HTML | 1 | 1,015 B | 715 B | DOMContentLoaded≈45ms、load≈45ms（本地 preview） |
| Script | 5 | 189,700 B（185.3 KiB） | 188,200 B | 含空闲期预取的 lazy 章节 JS chunk，故多于入口 1 文件 |
| Stylesheet | 5 | 127,832 B（124.8 KiB） | 126,332 B | 含 lazy 章节 CSS chunk |
| **字体（单独报告）** | **34** | **1,661,544 B（约 1,622.6 KiB / 1.58 MiB）** | 1,651,344 B | Noto Serif SC 900 + Noto Sans SC 变量字体按 unicode-range 分片；未计入 300KB JS/CSS 门槛 |
| **图片（单独报告）** | **7** | **574,132 B（约 560.7 KiB）** | 572,032 B | 含 favicon.svg 836 B、长卷首屏下方 eager 缩略图及对决两侧先行加载大图（如 sanya/afternoon-1920.avif 203,998 B、harbin/morning-1920.avif 265,983 B） |
| 其他 | 0 | 0 | 0 | 无第三方外链请求 |

**预算结论**：首屏入口 JS+CSS gzip **267,245 B ≤ 307,200 B**，通过且余量 39,955 B（约 39.0 KiB）。字体与图片按验收要求分开透明报告；字体传输约 1.62MiB、首屏窗口内图片约 561KiB 不属于本次 JS/CSS 门槛，但若后续要优化真实网络首屏体验，可作为优先观察项。

---

## 3. 缺陷清单（本轮 QA 发现，均已在最终构建修复并复验）

> 最终轮无未关闭缺陷。以下保留缺陷的复现、期望/实际、定位及回归证据，供迭代追溯。

| ID | 严重度 | 状态 | 缺陷摘要与定位 | 复现步骤、期望 vs 实际 | 最终回归证据 |
| --- | --- | --- | --- | --- | --- |
| D1 | Serious（WCAG 2.5.3 Label in Name） | **已修复/复验通过** | axe label-content-name-mismatch：自定义 aria-label 未包含可见文字。涉及 AtlasExperience.tsx 的 14 坐标按钮与随机表盘、WinterGallery.tsx 的 14 面板按钮、DuelSection.tsx 的两个「进入冬境」按钮、DestinationDialog.tsx 的三个时刻按钮。 | 对 / 或满登机牌状态运行 axe：修复前实际 serious 1 类、31 节点；/?place=harbin 实际 serious 1 类、3 节点；期望 serious/critical=0。修复后坐标改内容派生名+隐藏后缀，随机表盘副文案改 CSS 装饰，长卷内容派生名+隐藏后缀，对决改「进入冬境：{name}」，三幕大字改 CSS data-glyph 保留可访问名。 | 最终 axe 四态 violations 全 0；[A11-axe-opening/slice/full/sources] 全绿，JSON 见 artifacts/screenshots/axe/。 |
| D2 | Medium（键盘焦点） | **已修复/复验通过** | 原生 dialog 末尾 Tab 落到 BODY：打开切片后从 destination-duel 再按一次 Tab，document.activeElement 变 BODY，未在 dialog 内循环；下一 Tab 才回 prev。定位 DestinationDialog.tsx 键盘处理。 | 打开 /?place=harbin → 焦点初始在关闭按钮 → 依次 Tab 5 次到「去对决」→ 第 6 次 Tab：修复前 activeElement=body（dialog 仍 open，背景 inert）；期望始终在 dialog 内。修复为显式循环后连续 20 次 Tab 都在内部。 | [A11-focus-trap] 通过；最终 annotation 显示 8 个可聚焦控件完整循环两轮半。 |
| D3 | Medium（对话框焦点归还） | **已修复/复验通过** | SourcesDialog 关闭后未把焦点还给触发按钮。定位 SourcesDialog.tsx cleanup/onClose 未保存/恢复 opener。 | 页脚点「影像与数据来源」打开弹层 → 点关闭按钮或按 Escape：修复前两种路径 activeElement 均为 BODY；期望回到触发按钮 open-sources。 | 新增 [A12-sources-focus]；最终 annotation afterCloseButton 与 afterEscape 均为 button#open-sources，通过。 |
| D4 | High（若出现会丢失用户编辑） | **源码审阅预判；Lead 修复；回归用例通过** | App.tsx 关闭切片的 history 回退路径在已存在 trip 参数时可能用旧 history entry 的 trip 覆盖当前编辑；storage 不可用时从 / 加站后 ESC 可能回退为空。 | 期望：/?trip=harbin:4 → 打开厦门切片加入 → ESC 后仍 2 站/7 天，URL trip=harbin:4,xiamen:3，存储两条；存储抛错时从 / 加哈尔滨 → ESC 后仍 1 站。最终用例实测两者均保持。 | [A08-return-edit]、[R03b] 最终通过（二者在首轮曾因测试断言提前失败，修正断言后最终构建实测保留成功）。 |
| D5 | Low（章节高亮） | **Lead 修复；最终视觉采集验证** | 懒加载章节/长距离跳转后 SiteHeader 高亮可能停留在上一章：QA 探针点「登机牌」后滚动到 trip，aria-current 仍 nav-gallery；另出现过高亮消失。定位 SiteHeader.tsx IntersectionObserver 仅按变化 entries 判定。 | 期望滚动到哪一章，data-testid="nav-trip" 等对应按钮 aria-current="location"。Lead 改为按滚动位置实时计算；最终视觉采集以真实导航按钮逐章进入，截图中登机牌/对决/长卷下划线均对应正确。 | 视觉采集 [VIS-desktop-1440]/[VIS-mobile-390] 最终通过，见各章节截图。未单列独立不变量测试，高亮现状由真实导航截图佐证。 |

### 测试侧调整（不是功能缺陷，已说明）
1. 「已盖印」按钮可见文本设计性包含印章字（冰/浪/雨等），严格 toHaveText('已盖印') 改为 toContainText('已盖印')，同时保留 aria-pressed="true" 断言。
2. 漠河字幕以最终真实照片文案为准：清晨「雪屋炊烟」、午后「神州北极」、入夜「木屋灯火」。
3. A06 原测试在 mood 循环末尾（photo 激活时）才校验 warm 面板 ID，属测试时序 bug；改为 warm 激活当下校验，结果 dali/tengchong/quanzhou/chaoshan/xiamen/sanya/xishuangbanna 全部命中。
4. 响应式满态预算期望修正为正确的 4 站三天数：初始 ¥12,700–¥20,150、哈尔滨 +1 天后 ¥13,500–¥21,450（旧手算误把丽江按 4 天计）。
5. A01 新坐标可访问名改为按内容派生断言（短名+隐藏后缀「打开冬境切片」）；西双版纳图钉短名实际为「版纳」，映射已修正。
6. 两处长卷面板可访问名断言改为正则 /打开漠河冬境切片/；Sources h3 精确「影像来源」并保留「42 张」计数存在性验证。
7. R02 对注入 abort 的最小豁免：仅允许 requestFailure 匹配注入 URL（/media/harbin/morning- 或 /media/mohe/morning-），以及 Chromium 对应资源噪声 console error = "Failed to load resource: net::ERR_FAILED"；其余 console/page/HTTP 错误仍严格失败。
8. 视觉采集改用真实页眉章节导航与懒加载就绪等待，修正截图取景，确保登机牌空/满态、对决等截图确为目标章节（旧时序曾误拍对决画面）。最终 canonical 截图均人工抽查过关键图（长卷、对决、满登机牌桌面/移动、下载 PNG）。

---

## 4. 非阻断观察与建议

1. **axe incomplete 需人工复核色彩对比**：最终 violations 为 0，但 axe 对复杂背景（照片、渐变、canvas 叠加）上的文字色彩对比标记 incomplete：开场 299 节点、满登机牌 335、切片 50、Sources 40；切片另有 1 个 aria-prohibited-attr incomplete 节点（axe 未判定为 violation）。自动扫描门禁通过；建议上线前做一次人工/真机对比度走查，重点检查照片上的小号标签文字。
2. **畸形 URL 初始不回写**：R05 annotation 记录加载后原始地址仍为 /?place=unknown&vs=x,x&trip=bad:99,harbin:-2,harbin:3；应用状态与 localStorage 已即时规范化（harbin:1），首次行程/对决编辑即把对应参数写回合法值。若产品希望地址栏自加载起即可分享，可在初始化后 replaceState 一次规范化；不影响本次验收。
3. **trip 当前无 sticky 覆盖层**：最终样式未发现 #trip 内 fixed/sticky 元素，故不存在遮挡；响应式用例已写成动态探测，后续若加入 sticky 会校验命中与重叠。建议保留移动端底部安全区/滚动内边距。
4. **后续性能优化空间（非失败）**：入口 JS+CSS gzip 261KiB 通过；真正网络首屏还加载 34 个字体分片约 1.58MiB transfer 与 7 个图片约 561KiB。若面向慢网或流量用户，可考虑进一步字体子集化、延后非首屏 eager 图片；不影响本次首屏预算验收。

---

## 5. 证据文件索引

所有路径相对仓库根目录；除特别说明外均为最终构建（BUILD_READY_3）全量运行生成。

### 5.1 核心交付物
- 下载海报原件：[poster-download.png](../artifacts/screenshots/poster-download.png)（真实浏览器 download 保存，PNG IHDR 1080×1350，1,703,806 B）
- 资源预算原始数据：[performance-budget.json](../artifacts/screenshots/performance-budget.json)
- axe 原始扫描：[opening.json](../artifacts/screenshots/axe/opening.json)、[slice-harbin.json](../artifacts/screenshots/axe/slice-harbin.json)、[boarding-pass-full.json](../artifacts/screenshots/axe/boarding-pass-full.json)、[sources-dialog.json](../artifacts/screenshots/axe/sources-dialog.json)
- 构建日志：[qa-build.log](../artifacts/screenshots/qa-build.log)

### 5.2 1440×900 桌面 canonical 截图（12 张）
[opening](../artifacts/screenshots/desktop-1440-opening.png)、[gallery](../artifacts/screenshots/desktop-1440-gallery.png)、[duel](../artifacts/screenshots/desktop-1440-duel.png)、[slice-harbin-morning](../artifacts/screenshots/desktop-1440-slice-harbin-morning.png)、[slice-harbin-afternoon](../artifacts/screenshots/desktop-1440-slice-harbin-afternoon.png)、[slice-harbin-night](../artifacts/screenshots/desktop-1440-slice-harbin-night.png)、[boarding-pass-empty](../artifacts/screenshots/desktop-1440-boarding-pass-empty.png)、[boarding-pass-empty-ticket](../artifacts/screenshots/desktop-1440-boarding-pass-empty-ticket.png)、[boarding-pass-full](../artifacts/screenshots/desktop-1440-boarding-pass-full.png)、[boarding-pass-full-ticket](../artifacts/screenshots/desktop-1440-boarding-pass-full-ticket.png)、[poster-preview](../artifacts/screenshots/desktop-1440-poster-preview.png)、[sources-dialog](../artifacts/screenshots/desktop-1440-sources-dialog.png)。

### 5.3 390×844 触屏 canonical 截图（12 张 + 响应式过程留证；DPR=2，输出 780×1688）
[opening](../artifacts/screenshots/mobile-390-opening.png)、[gallery](../artifacts/screenshots/mobile-390-gallery.png)、[duel](../artifacts/screenshots/mobile-390-duel.png)、[slice-harbin-morning](../artifacts/screenshots/mobile-390-slice-harbin-morning.png)、[slice-harbin-afternoon](../artifacts/screenshots/mobile-390-slice-harbin-afternoon.png)、[slice-harbin-night](../artifacts/screenshots/mobile-390-slice-harbin-night.png)、[boarding-pass-empty](../artifacts/screenshots/mobile-390-boarding-pass-empty.png)、[boarding-pass-empty-ticket](../artifacts/screenshots/mobile-390-boarding-pass-empty-ticket.png)、[boarding-pass-full](../artifacts/screenshots/mobile-390-boarding-pass-full.png)、[boarding-pass-full-ticket](../artifacts/screenshots/mobile-390-boarding-pass-full-ticket.png)、[poster-preview](../artifacts/screenshots/mobile-390-poster-preview.png)、[sources-dialog](../artifacts/screenshots/mobile-390-sources-dialog.png)；响应式过程留证 [slice-harbin-night-sealed](../artifacts/screenshots/mobile-390-slice-harbin-night-sealed.png)、[trip-empty](../artifacts/screenshots/mobile-390-trip-empty.png)、[trip-full](../artifacts/screenshots/mobile-390-trip-full.png)。（viewport 截图高 1688 为 DPR2 物理像素，元素级整张票据另存于 *-ticket.png，覆盖完整票面。）

### 5.4 768×1024 平板响应式证据（DPR=2，输出 1536×2048）
[opening](../artifacts/screenshots/tablet-768-opening.png)、[gallery](../artifacts/screenshots/tablet-768-gallery.png)、[duel](../artifacts/screenshots/tablet-768-duel.png)、[slice-harbin-morning](../artifacts/screenshots/tablet-768-slice-harbin-morning.png)、[slice-harbin-night-sealed](../artifacts/screenshots/tablet-768-slice-harbin-night-sealed.png)、[trip-full](../artifacts/screenshots/tablet-768-trip-full.png)、[trip-empty](../artifacts/screenshots/tablet-768-trip-empty.png)、[poster-preview](../artifacts/screenshots/tablet-768-poster-preview.png)。

### 5.5 降级 / 动效 / 导出 / 剪贴板等过程证据
- 无 WebGL fallback：[degraded-no-webgl-opening.png](../artifacts/screenshots/degraded-no-webgl-opening.png)
- 断图占位：[degraded-image-fallback-dialog-harbin.png](../artifacts/screenshots/degraded-image-fallback-dialog-harbin.png)、[degraded-image-fallback-gallery.png](../artifacts/screenshots/degraded-image-fallback-gallery.png)
- 剪贴板被拒手动复制：[clipboard-denied-manual-copy.png](../artifacts/screenshots/clipboard-denied-manual-copy.png)
- 减少动态：[reduced-motion-opening.png](../artifacts/screenshots/reduced-motion-opening.png)、[reduced-motion-slice-harbin.png](../artifacts/screenshots/reduced-motion-slice-harbin.png)
- 导出失败与重试前后：[export-failure-retry-state.png](../artifacts/screenshots/export-failure-retry-state.png)、[export-preview-dialog-harbin-sanya.png](../artifacts/screenshots/export-preview-dialog-harbin-sanya.png)
- 畸形 URL 编辑后回写：[resilience-malformed-url-sanitized.png](../artifacts/screenshots/resilience-malformed-url-sanitized.png)
- Sources 展开署名细节：[sources-dialog-desktop-1440.png](../artifacts/screenshots/sources-dialog-desktop-1440.png)

以上共 46 张 PNG（含下载海报原件）、5 份 JSON 证据与构建日志；截图均集中在 artifacts/screenshots/（axe 子目录仅存扫描 JSON）。最终全量 Playwright HTML 报告在本机 playwright-report/index.html。

---

## 6. 最终判定

- **通过率**：42 / 42（100%），其中桌面主流程、对决、行程与导出 21 例；axe/键盘/焦点/减弱动态/Sources 9 例；响应式 2 例；降级韧性 7 例；资源预算 1 例；视觉采集 2 例。
- **验收 1–13**：全部通过；D1–D3 为 QA 实测发现并修复的真实无障碍缺陷，D4–D5 为 QA 审阅/探针提出并修复项，均已在最终构建回归；没有未关闭的功能缺陷。
- **签署意见**：最终构建满足本轮验收标准，可交付；建议保留第 4 节的人工对比度复核与后续性能优化作为非阻断改进项。

---

## 7. 2026-12-16 性能优化与切片交互修复复测（Lead）

- **最终构建指纹（含 7.3 字体裁切修复）**：入口 JS `assets/index-B72CdNNM.js`（raw 486,217B / gzip level 9 159,578B）+ CSS `assets/index-zvVXzqGb.css`（raw 49,826B / gzip 11,038B）；懒加载对决 `DuelSection-0YxuFL6f.js`，字体为 `noto-sans-sc-wght-subset-CzKgEjcd.woff2` 与 `noto-serif-sc-900-subset-D28WTiia.woff2`（与裁切修复前字节一致）。
- **最终判定**：`npx tsc --noEmit` 0 错；`npm run lint` 0 错；`npm test` **142/142** 通过（移除 2 条已删除点击关闭常量的旧单测，补 1 条非 DOM 键盘目标单测）；`npx playwright test` **48 passed / 0 failed（3.3m，EXIT=0）**，最终日志 [qa-perf-run-final.log](../artifacts/screenshots/qa-perf-run-final.log)。性能门槛（6/6 连续复跑）、标题字形几何与全部既有交互/导出/无障碍回归均通过。

### 7.1 缺陷根因与修复证据

- **根因**：旧 `DestinationDialog` 的 `handleDialogPointerDown` 将任意 `!isDismissBlocked(target)` 的点击记为 `backdrop`，`handleDialogClick` 随后调用 `onClose()`；全屏 pod 里只有顶栏品牌/导航、右栏 `aside`、底栏标了 `data-no-dismiss`，左侧主视觉 `section.hero`、标题、说明、印章、标签、`.strip`、`.view/.grid/.pod` 留白均未标，因而都被误判为背景。基线调查在旧构建上实测 23 个非豁免位置全部关闭切片并清 `place`（桌面证据见 `.cache/agents/slice/desktop-clicks.json`），手机触控走同一 pointer 事件链，新增回归用例在旧构建上桌面与触控两条均复现失败。
- **修复**：删除整个点击遮罩关闭机制、`isDismissBlocked`、`BACKDROP_CLICK_TOLERANCE`、`suppressClickUntilRef` 和 `data-no-dismiss` 标记；保留原生 `<dialog>`、焦点圈定、`ArrowLeft/ArrowRight`、Esc 与显式关闭按钮/上一处/下一处/加入行程/去对决；主视觉水平滑动由 `resolveSwipe` 处理，仍可切幕。全屏叙事画布不再被当作可点外部菜单。
- **新增回归**：[destination-interaction.spec.ts](../tests/e2e/destination-interaction.spec.ts) 4 条——`[A04-pane-desktop]` 实际点击照片天空/林海、标题、清晨旁白、经纬度温区、体验签、行李签后切片、标题、时刻与 `place=mohe` 均不变；`[A04-controls]` 三时刻按钮、鼠标横滑切午后、下一处到哈尔滨、加入行程盖印/计数、关闭按钮、URL 清除 `place` 并保留 `trip`；`[A04-pane-touch]` 390×844 触控轻点照片/标题/旁白保持打开且午后按钮可用；`[A04-map-history]` 从坐标针打开后点标题与主视觉不关闭、不增减 history、保持清晨与 URL，Esc 清除 `place` 并归还焦点。`[A13-atlas-pause]` 置于性能套件，验证打开切片时 `atlas-canvas[data-animating]` 由 true 变 false、Esc 后恢复 true。

### 7.2 性能优化项与门槛

- **本地字体子集**：移除 `@fontsource/*` 依赖与全量字体 CSS，新增 [fonts.css](../src/styles/fonts.css)、两份 OFL 许可字体与可重复生成的 [build-font-subsets.py](../scripts/fonts/build-font-subsets.py)（固定上游 URL、SHA-256 校验；重跑生成两个文件字节一致）。旧构建 `dist/assets` 12,636,980B（含 196 WOFF2 + 98 WOFF）降至 **1,292,510B / 12 文件**（2 个 WOFF2 共 590,208B）；主 CSS raw 277,293→49,826B，gzip 107,776→11,038B；首屏字体请求 34→2，字体 wire 1,661,544→590,808B。
- **首屏外延迟加载**：对决照片由 `IntersectionObserver`（rootMargin 提前 400px）在接近视口时才挂载，长卷图片改 `loading=lazy`/`fetchPriority=low`，空闲预取延后到 `window.load` 后。桌面冷首屏由 51 项 / 2,553,214B 降至 **17 项 / 915,709B wire，含文档 916,726B**；图片+favicon 7 项 574,132B→5 项 104,151B，不再在首屏请求两张 1920 AVIF（469,981B）。
- **模态遮挡暂停 GPU**：`IsothermField.setOccluded` 与 `AtlasExperience.occluded` 联动 `App` 的 `placeId/sourcesOpen`；打开切片/来源后底层 WebGL rAF 取消，关闭后恢复，离屏/隐藏/减弱动态原逻辑不变。最终运行时实测 6s 切片空闲窗口内 atlas `tick` 0 次，仅 AmbientCanvas 1,079 次绘制，帧 p95 5.7ms、>25ms 帧 0、长任务 0（旧构建两循环各 289 次、各约 48fps、p95 32.8ms、62 帧 >25ms）。
- **收紧的门槛** `tests/e2e/performance.spec.ts`：JS+CSS gzip ≤200KiB（实际 170,616B / 166.6KiB）；字体 ≤2 个且 ≤640KiB（实际 2 个 / 590,808B）；首屏无 1280/1920 图片（实际仅 4 张 640 AVIF + favicon）；总 wire（资源+文档）≤1MiB（实际 916,726B）。在最终构建上 `--repeat-each=3` 得到 **6 passed（18.7s，EXIT=0）**，三个独立新上下文的预算门槛均通过。确定性视口挂载防止了原生懒加载在布局暂态时偶发提前拉取 1920 对决图。
- **优化前后性能**（Playwright + Chrome 158 headless，AMD Radeon 610M D3D11，桌面 1440×900 / Pixel 7，CDP 冷热缓存与限速；非真机实地数据）：桌面冷 FCP=LCP 中位 1,620→1,576ms，热重载 216→144ms；移动热重载 168–252→108–132ms；移动 Fast 4G-like+4× CPU 冷 FCP 中位 2,524→2,352ms，FCP 后阻塞约 1.2s→0.22s，总 blocking 约 2.6–2.7s→1.52s；Lighthouse-like 弱网+4× CPU 冷 FCP 中位约 3,882→3,228ms，总 blocking 约 1.8→1.32s。最终桌面冷/热与移动冷 CLS 为 0；限速冷启动 CLS 0–0.00378。
- **保留的限制与未采用实验**：冷启动首屏主线程仍有约 0.75s 的 React 首树/首帧初始化任务，桌面本地冷 FCP 只小幅改善；曾试验将布局测量改到绘制后（FCP 仍约 1,560ms，无收益）以及把 WebGL 构造延后到首帧后（FCP 可提前到约 1.0s，但新增约 1.1s 后续长任务、总 blocking 上升），两者均已回退。低端实体手机 GPU、Firefox/Safari 与实地中国网络仍未实测；既有功能限制同第 5 节。

### 7.3 首页渐变标题裁切修复（用户实测反馈）

- **现象**：用户反馈首页大字「等温线」后两个字被切割。真实 Edge 截图与 1707×950 DPR1.5 复现显示，「温」「线」下缘部分笔画缺失；两者用 `background-clip: text` 与透明文字填色，背景渐变仅绘制在元素的 padding box 内。CSS 为紧凑大字设置 `line-height:0.88`、`letter-spacing:-0.038em`，字形墨迹下缘/右缘超出 span 盒后被裁掉。基线构建同样存在（如 320×720 时底缘墨迹比绘制盒低约 5.66px），不是子集缺字或字体未加载；两字体 `document.fonts` 均为 loaded 且覆盖所需字符。
- **修复**：仅对 `.titleWarm, .titleLine` 增加 `padding-bottom:0.14em`、`padding-right:0.06em` 与等量负 `margin-bottom/margin-right`，既扩展渐变绘制区域又保持原有三字间距、标题行盒高度和下方标语位置；同时按新绘制高度等比换算两段渐变停靠点（0.88/1.02）以保留原色阶。普通纸白前景色「等」不变。
- **回归验证**：新增 [typography.spec.ts](../tests/e2e/typography.spec.ts) 的 `[A16-title-ink]`，在全新上下文中覆盖 320×720、390×844、768×1024、1024×768、1215×760、1440×900、1707×950、1920×1080、2560×1440 九个视口，用 Canvas `measureText` 的实际墨迹升降部与左右边界对比渲染后的 span 渐变绘制盒，并确认页面无横向溢出。修复前该用例在 320px 处失败（底缘超出约 5.66px）；修复后通过。人工复核 1707×950 DPR1.5 截图确认后两字笔画完整、与「等」及标语对齐正常。全量 48 项 E2E 包含该新用例、既有移动视觉、减弱动态、无障碍、登机牌 Canvas 海报导出与重试等，全部通过。裁切前后证据：[用户反馈裁片](../artifacts/screenshots/font-clip-before-user-edge.png)、[修复后 1707px 标题裁片](../artifacts/screenshots/font-clip-after-1707-title.png)。
- **上线复验**：修复提交 `d3d2cbb` 与文档提交 `de5ce47` 推送后，帽子云自动重建并从公网提供与本地逐字节一致的 12 个 `dist/assets` 文件（含新 `index-B72CdNNM.js`、`index-zvVXzqGb.css` 与两字体）。2026-12-16 12:20 CST 用全新浏览器上下文访问 `https://isotherm1215-10l3s4cb.maozi.io`：桌面 1440×900、1707×950@DPR1.5、1920×1080 下两字体状态均为 loaded，渐变字墨迹底缘相对绘制盒余量约 10.6–16.3px、右缘余量约 6px，无溢出；桌面从首页进入漠河切片后点击标题、主视觉与旁白保持打开、URL/历史不变、底层等温场暂停，Esc 后恢复并归还焦点；手机 390×844 深链切片触控轻点标题/主视觉/旁白不关闭，三时刻与关闭正常且无横向溢出；两端 console/page/network 错误均为 0。线上裁片见 [live-title-fixed-1707px-crop.png](../artifacts/screenshots/live-title-fixed-1707px-crop.png)。若用户浏览器仍保留旧版缓存，刷新页面即可获取新哈希 CSS。

> 注：字体文件校验不变；相对 7.2 的中间构建，标题裁切修复只使主 CSS 从 49,681B 增至 49,826B（raw），首屏 CSS 传输与总传输仍远低于预算。

## 8. 2026-12-16 审美质感改版 · Kimi K3.1 Pro 评审（Lead）

### 8.1 评审方式与约束

- 用户反馈原话：“寻冬（整体）、冰火对决（整体）、登机牌（主要是背景）和网站图标，他们的配色和不同颜色之间的过度设计导致了整体呈现出一种异样和廉价感”。
- DSH 当前子代理路由把 Kimi 拦住（`dsh-opencode-go/kimi-k3.1-pro` 返回 `not allowed by the current subagent model selection setting`），按用户授权与兜底，主代理将四区真实截图和关键颜色/渐变/过渡代码整理为 [KIMI-PROMPT.md](../artifacts/design-review/KIMI-PROMPT.md) 与 9 张 PNG；用户在新窗口把材料交给 **Kimi K3.1 Pro**，其未读取仓库、未调用工具、未渲染页面，只返回文字设计处方。主代理结合渲染对比度与无障碍约束落地。
- 评审方向：以「墨色极夜、纸白编辑、霜青与氧化黄铜数据色」统一，冷暖只解释温度，不再兼任装饰、照明与滤镜；保留编辑旅行杂志识别、功能、文案与布局骨架。

### 8.2 四区实际改动

| 区域 | 改版前问题（Kimi 诊断） | 已落地改动 |
|---|---|---|
| 寻冬整体 | 地图过曝/过饱和，暖金与青白等高线争夺注意，标题三色渐变与橙金旋钮/彩线抢眼，筛选后标签淡到难读 | 背光单墨青池；标题纸白主导 62%/68% 后下缘轻染色；纯色陶红平按钮+墨字无外光晕/脉冲，hover 160ms；WebGL `1.08` 曝光、`1.10` 饱和度、`.018` 颗粒、`.24` 暗角、`1.02+.02E` 前置增益；6 mood 固定 cold/warm，只调 bias/contrast/energy(.88–.98)/tempo，混合约 320ms；未命中标签 opacity1/filter none |
| 冰火对决整体 | 彩色五层 scrim 糊住照片，白芯+16px 彩色光弧与彩虹手柄盖过照片与读数 | section 纯墨色线性底；两层 scrim（中性底部渐隐+14% cold/warm 方向薄染）；删 halo/beamWide/spectrumGlow 与 conic 环；手柄纯墨蓝 #0a1f29、纸白42%边；大温度纸白无阴影，小标/圆点/条形左冷右暖，光谱面板纯 #071923；入场 260–300ms、条 280/180ms；保留照片原始光影并以实测中性渐隐保证亮背景可读 |
| 登机牌背景（主） | 右上暖橙与左下冰青在墨底形成褐/橄榄浊色，条带与斜线纹理过杂；票纸金青高光与橙金渐变按钮加剧廉价 | 暗底仅一团 rgba(216,184,117,.055) 黄铜柔光+墨色三段渐变；无左冷光；环色 rgba(216,184,117,.06)/opacity.55/mask42%；点阵 .07/opacity.4 去斜线；票纸纯象牙线性渐变+低黑投影+纸白边；下载按钮哑光 #d8b875/墨字无光晕；温区带冷蓝→暖灰→陶红；印章为 32% accent + 68% 纸白淡彩。导出海报、品牌字标与粒子色同步 |
| favicon | 三色渐变在 16/32px 糊成彩线，白点与波峰粘连，深色标签页底板无边界 | 纯色：底板 #0A1F29 rx13 + #42565E 描边，波线 #A9D8D4 6px，观测点 #D96F4E r5 + #06151D 1.5px 分离描边；无 gradient/defs |

### 8.3 验证证据

- **设计系统回归** [design-system.spec.ts](../tests/e2e/design-system.spec.ts) 新增 3 条（D01 色板/寻冬/标签，D02 对决 scrim/光弧/读数/动效，D03 登机牌/favicon），真实浏览器计算样式全部通过；`atlas.test.ts`/`destination-atmosphere.test.ts` 更新为新色板期望，`npm test` 142/142。
- **渲染对比度**：`duel-contrast.mjs` 先实测去掉彩雾后的亮海景：右侧大号温度最低 2.73:1、小号黄铜极性标仅 1.43:1，不满足门槛；据此加深底部中性渐隐，再测最低值：桌面大字左 13.38:1 / 右 10.31:1，小标左 7.04:1 / 右 5.39:1；手机大字左 15.28:1 / 右 13.47:1，小标左 7.92:1 / 右 7.39:1。静态令牌：墨字/黄铜 9.74、墨字/陶红 5.59、纸白/墨底 16.41、冷蓝/墨底 9.00、黄铜/墨底 9.74。
- **最终构建指纹**：CSS `assets/index-BrcCQrzV.css`（raw 47,995B / gzip 10,801B）；JS `assets/index-ChHdnqTB.js`（raw 485,713B / gzip 159,425B）；首屏 JS+CSS gzip **170,226B / 166.2KiB ≤200KiB**；资源+文档 wire **914,796B**（17 项，字体 2 个 590,808B、图片 5 项 103,970B），`artifacts/screenshots/performance-budget.json`。
- **最终构建判定（本地）**：`npx tsc --noEmit` 0 错；`npm run lint` 0 错；`npm test` **142/142**；`npx playwright test` **51 passed / 0 failed（3.3m，EXIT=0）**，日志 [qa-redesign-run-final.log](../artifacts/screenshots/qa-redesign-run-final.log)；`tests/e2e/performance.spec.ts --repeat-each=3` **6/6 passed（18.1s，EXIT=0）**。覆盖 axe 四态、键盘/焦点、减弱动态、390/768 响应式、字体九视口几何、切片刻画、对决/长卷/登机牌全流程、PNG 导出与失败重试、无 WebGL/断图/存储/剪贴板/畸形 URL。改版前后桌面/手机真实截图分别见 `artifacts/design-review/` 与 `artifacts/design-review-after/`。

### 8.4 上线复验（2026-12-16 13:42 CST）

- 8 个提交（`f16ab3c` 令牌、`8ad5d4b` 寻冬、`feb1c86` 海报、`0c204e4` 登机牌、`1f8259f` 对决、`685a9e2` favicon、`d6099ed` 设计回归、`f83dc7b` 本地文档）推送 `e9a51a1..f83dc7b main -> main`，`PUSH_EXIT=0`；本地 HEAD、GitHub `origin/main` 均为 `f83dc7b8e72402bbd959c064aa3941beee190a82`，工作区干净。
- 帽子云自动重建完成后公网返回 HTTP 200，入口为 `index-ChHdnqTB.js` + `index-BrcCQrzV.css`，线上 `/favicon.svg` 已是纯色新版；逐一 SHA-256 核对线上 12 个 `dist/assets` 与本地最终构建，**12 matched / 0 mismatched**。
- 用隔离页面的全新 Chrome 上下文对公网复验（避免把主动跳转取消的上一页懒加载误记为站点错误）：桌面 1440×900 的寻冬至钻石；根 token `--cold #8ebbd3 / --warm #d8b875 / --ember #d96f4e / --focus #e5c98d`，两种字体 `loaded`，WebGL 开启、14 个坐标 `opacity:1/filter:none`，点击避寒后未命中项保持不透明且原生 disabled；点漠河坐标打开切片、Esc 关闭正常。对决 section 纯墨渐变、2 层 scrim 无 radial/彩雾、异常光弧/beam/spectrumGlow 数量 0、手柄纯 `#0a1f29`、`::before` content `none`、双极条只出现冷蓝/黄铜。登机牌为单团黄铜柔光+墨底、象牙纸、纯色黄铜按钮、淡彩 `color(srgb …)` 印章、新温区带。favicon 200、无 gradient/defs/url。桌面三个区域 console/pageerror/requestfailed/≥400 响应全为 0。
- 手机 390×844 触控上下文分别复验寻冬/对决/登机牌：无横向溢出、字体与图标加载、三页诊断全 0；公网真实截图保存在 `artifacts/screenshots/live-redesign-{atlas,duel,trip}-{desktop,mobile}.png`。
