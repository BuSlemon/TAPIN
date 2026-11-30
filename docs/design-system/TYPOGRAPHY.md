# 字体与排版 TYPOGRAPHY

> 版本：V1.1｜来源：`css/tapin-tokens.css`、`css/wf.css`、`css/tapin-screens.css`
> 规则：字体、字号、字重、行高、字距、对齐只允许引用 Token 或全局排版基线；禁止页面自造排版体系。
> 统一的是规则，不是每个页面的具体数值：页面可以有主次差异，但同一语义层级必须同值。

## 1. 字体家族（按语言分工）

| Token | 真实回退链 | 用途 |
|---|---|---|
| `--t-font` / `--t-font-cn` | Inter → PingFang SC → HarmonyOS Sans SC → Microsoft YaHei → Noto Sans CJK SC → Noto Sans SC → system-ui → sans-serif | 中文界面、正文、按钮（全局默认） |
| `--t-font-ja` | Inter → Noto Sans JP → Yu Gothic → Hiragino Sans → PingFang SC → sans-serif | 日语单词、假名、例句、整句 |
| `--t-font-en` | Inter → SF Pro Text → Segoe UI → system-ui → sans-serif | 英文界面 / 英文语料（备用） |
| `--t-font-num` | Inter → SF Pro Display → DIN Alternate → Segoe UI → system-ui → sans-serif | 数字、Combo、百分比、评级、统计 |

规则：
- `body` 默认 `font-family: var(--t-font)`；不因出现英文单词就切换字体。
- 日语内容通过语言标记启用日文栈，见第 6 节；英文语言下仍走中文栈（Inter 优先），不误用日文字体。
- 数字类信息使用 `--t-font-num` + `font-variant-numeric: tabular-nums`。
- 全部为系统字体回退，不加载外部字体 CDN、不打包大字库；离线可用。
- 中日汉字不得共用一套字形：日语内容必须命中 `--t-font-ja`。

## 2. 字号阶梯（语义角色）

| 语义 | Token | 值 | 用途 |
|---|---|---|---|
| Display XL | `--t-fs-display-xl`（=`--t-fs-display`） | 56px | 结算评级、巨型数字 |
| Display L | `--t-fs-display-l`（=`--t-fs-hero`） | 40px | 首页主视觉标题 |
| Display M | `--t-fs-display-m` | 32px | Combo、核心数据 |
| Brand | `--t-fs-brand` | 24px | 品牌字（首页 `.h3-brand`） |
| Page Title | `--t-fs-page-title`（=`--t-fs-title`） | 22px | 页面主标题 H1，全站唯一值 |
| Stat | `--t-fs-stat` | 24px | 统计块主数字（`.rv-stat b` / `.ui-stat b`） |
| Heading 2 | `--t-fs-h2` | 19px | 模块标题 |
| Heading 3 | `--t-fs-h3` | 15px | 小节标题（`.sec-title b`） |
| Body | `--t-fs-body` | 14.5px | 正文、列表、按钮 |
| Body S | `--t-fs-sm` | 12.5px | 辅助信息、翻译、说明 |
| Label | `--t-fs-xs` | 11px | 题型、单位、状态标签 |
| Caption | `--t-fs-caption` | 10px | 可读辅助信息下限；装饰性拉丁小标例外 |

说明：
- 项目基准保持紧凑（页面标题 22px，而非通用规范参考的 28px），这是既有视觉的刻意选择。
- 禁止同一语义层级在不同页面出现不同数值（如辞书页 24px、设置页 22px）。
- 禁止新增阶梯外字号直写；确需微调时基于 Token 用 `calc()` / `clamp()` 并注明原因。
- 例外：拉丁装饰小标（如 `.sec-title span`）允许 10px，属于有意的视觉标记，不承载必要信息。

## 3. 字重阶梯

| Token | 值 | 用途 |
|---|---|---|
| `--t-fw-regular` | 400 | 长正文、次要说明 |
| `--t-fw-medium`（=`--t-fw-body`） | 500 | 正文默认 |
| `--t-fw-semibold` | 600 | 辅助标签、次级强调 |
| `--t-fw-mid` | 700 | 小节标签、选项 |
| `--t-fw-bold` | 800 | 页面标题、小节标题、主按钮 |
| `--t-fw-black` | 900 | 评级、核心数字、品牌 |

禁止：整页统一一个字重；正文使用 800/900；标题字重低于正文。

## 4. 行高与字距

| Token | 值 | 用途 |
|---|---|---|
| `--t-lh-display` | 1.1 | 巨型数字、统计数字 |
| `--t-lh-tight` | 1.08 | 评级、Combo |
| `--t-lh-title` | 1.22 | 页面标题、区块标题 |
| `--t-lh-heading` | 1.3 | 小节标题 |
| `--t-lh-body` | 1.62 | 正文、例句、释义 |
| `--t-lh-caption` | 1.4 | 标签、小字 |
| `--t-ls-display` | -0.02em | 巨型数字 |
| `--t-ls-title` | -0.01em | 页面标题 |
| `--t-ls-body` | 0 | 正文 |
| `--t-ls-label` | 0.04em | 小号全大写标签 |

## 5. 对齐规则

| 内容 | 对齐 | 说明 |
|---|---|---|
| 页面标题、模块标题、小节标题 | 左对齐 | 与页面 18px 内容基线对齐，不使用居中标题 |
| 核心单词、评级、空状态文案 | 居中 | 视觉主体允许居中 |
| 右侧统计、进度、时间、计数 | 右对齐 + `tabular-nums` | 数字末尾对齐，单位紧随 |
| 列表行 | 主信息左、次信息右 | 两列基线一致 |
| 正文段落 | 左对齐 | 禁止两端对齐造成字距跳动 |

禁止全站统一居中；禁止标题居中而正文左对齐造成的视觉错位。

## 6. 语言标记机制

- `App.renderNav()` 在每次渲染导航时写入 `document.body.dataset.lang = Store.activeLang()`。
- CSS 通过 `body[data-lang="ja"]` 选择器，仅对日语内容（`.sx-word`、`.sx-reading`、`.sx-sentence`、`.sa-sentence`、`.dd-word`、`.notif-card__word`、`.rv-row__main b/em`）套用 `--t-font-ja`。
- 中文 / 英文语言下这些元素保持 `--t-font`（Inter 优先），不会出现日文字形。
- 新增日语文本节点时，必须把选择器补入 `css/wf.css` 的「排版基线」区块，不允许在组件内写 `font-family`。

## 7. 数字与评级排版

- 等宽数字统一在 `css/wf.css` 基线声明：`.h3-cell__num`、`.stat-big b`、`.stat-mini b`、`.pstats__hero b`、`.pstats__nums b`、`.h3-progress__row b`、`.grade-row__n`、`.sx-combo`、`.rx-letter`、`.ui-stat b`、`.rv-stat b`。
- 声明形式：`font-variant-numeric: tabular-nums; font-feature-settings: "tnum" 1;`，Combo / 成绩 / 百分比刷新时宽度不跳动。
- 数字与单位不得随意分离到两行；拆分时单位字号必须 ≤ 数字的 45%。
- 评级：`--t-fs-display` + `--t-fw-black` + `--t-lh-tight`；S / S+ / SS / SSS / SSS+ 必须完整显示，不截断、不缩写成 S3。
- 统计主数字统一 `--t-fs-stat`（24px），同一行多个统计块字号一致。

## 8. 各页面排版基准（实测值）

| 页面 | 页面标题 | 小节标题 | 正文/辅助 | 备注 |
|---|---|---|---|---|
| 首页 | 品牌 `.h3-brand` 独立 | 15px/800 | 14.5px / 12.5px | 主视觉用 Display L |
| 辞书 / 统计 / 考试语料 | 22px/800/-0.01em（`.home__brand`） | 15px/800 | 14.5px / 12.5px | 三个语料页共用同一标题值 |
| 背单词 | 沉浸态无 H1 | 15px/800 | 单词主体 ≤ 40.95px | 单词按长度自适应，不缩到不可读 |
| 释义 / 词条 | 22px/800 | 15px/800 | 例句 14.5px/1.62 | 日语走 `--t-font-ja` |
| 结算 | 评级 56px/900 | 15px/800 | 统计 24px/900 | 评级居中，统计两列 |
| 复习 | 22px/800（`.rv-title`） | 15px/800 | 14.5px / 11px | 统计 24px/900，悬浮按钮不参与排版流 |
| 设置 | 22px/800 | 15px/800 | 14.5px / 12.5px | 行标题 14.5px/800，说明 12.5px/500 |

页面可以在布局上不同，但同一语义层级必须取同一 Token 值。

## 9. 响应式与可访问性

| 宽度 | 规则 |
|---|---|
| 360px | 字号不缩小（保持可读下限 11px）；标题允许换行；例句行高保持 1.62 |
| 390px | 基准尺寸 |
| 430px | 不放大字号，只增加留白 |
| ≥768px | `.phone` 内排版不变，最大内容宽 430px |

- `html` 设置 `-webkit-text-size-adjust: 100%`，避免系统字体缩放导致布局跳变。
- 长单词、长释义由 `.viewport` / `.sheet__panel` / `.shade__sheet` 的 `overflow-wrap: break-word` 兜底，不产生横向滚动。
- 字号不得小于 10px；10px 仅用于装饰小标与图标旁数字。

## 10. 验收清单

- [x] 页面标题全站一致（22px/800/-0.01em，10 页实测）
- [x] 小节标题全站一致（15px/800）
- [x] 数字块使用 `tabular-nums`（计算属性实测 `tabular-nums`）
- [x] 日语内容命中 `--t-font-ja`，英文语言不命中
- [x] 统计主数字同级同值（24px）
- [x] 标题左对齐、核心内容居中、右侧统计右对齐
- [x] 无阶梯外字号新增；无外部字体 CDN
- [x] 360 / 390 / 430 无横向溢出，无 pageerror
- [ ] 新页面接入时复跑上述检查

## 11. 变更记录

| 版本 | 日期 | 内容 |
|---|---|---|
| V1.0 | 2026-11-21 | 初始字体规范 |
| V1.1 | 2026-11-21 | 第十二阶段：三套字体栈真实回退；页面标题统一 22px/800；数字等宽基线；`data-lang` 语言标记；对齐规则与例外说明；补各页面实测基准 |
