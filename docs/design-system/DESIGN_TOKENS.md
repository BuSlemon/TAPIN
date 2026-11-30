# 设计 Token 总纲 DESIGN TOKENS

> 版本：V1.0（待确认）｜唯一来源：`css/tapin-tokens.css`
> 状态：已实现待固化
> 规则：页面与组件只允许引用语义 Token，禁止硬编码颜色、字号、间距、动效时长。

## 1. 文件层级与加载顺序

`index.html` 固定顺序：

```
css/tapin-tokens.css      ← 变量唯一来源
css/motion.css            ← 动效工具类
css/wf.css                ← 基础布局与历史视觉（含 v4 几何覆盖）
css/tapin-screens.css     ← 新增页面/组件层（不覆盖既有视觉）
```

- 未加载的 `tapin-base.css`、`tapin-components.css`、`tapin-study.css` 已于 P2 批次 0 删除；不得恢复同名覆盖层。
- 新样式优先追加到 `tapin-screens.css`，不得用行内样式或临时覆盖解决系统问题。
- `wf.css` 内旧 `:root`（紫/圆角）与 v4 覆盖并存；新代码只依赖 `--t-*`，不依赖旧变量。

## 2. 命名规则

| 前缀 | 含义 | 示例 |
|---|---|---|
| `--t-` | 语义 Token（唯一推荐） | `--t-brand`、`--t-fs-body` |
| `--page-` | 页面识别色（由 `data-tab` 注入） | `--page-accent`、`--page-tint` |
| 旧变量 | 兼容层，禁止新增引用 | `--violet`、`--ink`、`--radius` |

命名原则：**语义 > 色值**。不得出现 `--purple2`、`--big-font` 等无语义变量。

## 3. Token 分类

| 类别 | 代表 Token | 说明 |
|---|---|---|
| 基础色 | `--t-paper` `--t-surface` `--t-ink` `--t-line` | 背景、面板、文字、分隔 |
| 品牌色 | `--t-brand` `--t-brand-deep` `--t-brand-bright` `--t-brand-soft` | 主操作与强调 |
| 功能色 | `--t-correct` `--t-wrong` `--t-combo` `--t-info` `--t-warning` | 正误、连击、信息、警告 |
| 页面色 | `--t-cyan` `--t-pink` `--t-lemon` `--t-mint` | 章节氛围 |
| 评级色 | `--t-grade-rainbow/gold/cyan/violet/blue/dim` | S~D |
| 字体 | `--t-font` `--t-font-ja` `--t-font-num` | 中/日/数字 |
| 字号 | `--t-fs-display/hero/title/h2/h3/body/sm/xs` | 8 级 |
| 字重/行高 | `--t-fw-*` `--t-lh-*` | |
| 间距 | `--t-s1..s8` | 4px 基数 |
| 几何 | `--t-cut-xs/sm/…/xl` | 切角，非圆角 |
| 动效 | `--t-dur-1..6` `--t-ease-*` | 90–760ms |
| 层级 | `--t-z-bg/content/header/nav/sheet/toast/fx` | |
| 布局 | `--t-page-x` `--t-nav-h` `--t-sat` `--t-sab` | 页面边距、导航、安全区 |

## 4. 使用规则

1. 颜色：只用语义 Token；页面氛围用 `--page-accent/--page-tint`。
2. 字体：正文 `--t-font`，日文 `--t-font-ja`，数字/评级 `--t-font-num`。
3. 字号：按层级选 Token，不写 `font-size: 17px`。
4. 间距：只用 4 的倍数 Token；特殊对齐用 `calc()` 组合 Token。
5. 几何：优先切角 `--t-cut-*`；圆角只允许在既有兼容样式中存在。
6. 动效：只用 `--t-dur-*` 与 `--t-ease-*`；禁止 `transition: all .3s`。
7. 层级：浮层必须使用 `--t-z-*`，不得随意 `z-index: 9999`。

## 5. 固定与可变

**固定：** Token 名称、语义、页面色映射、字号阶梯、间距基数、动效时长档位、评级色语义。

**可变：** 具体色值微调（需整体评估对比度）、阴影强度、局部透明度、组件内部 calc 组合。

## 6. 变更审批

1. 新增 Token：说明语义、使用页面、替代的硬编码。
2. 修改值：列出影响页面与截图对比，检查对比度与暗色/减弱动效。
3. 删除 Token：确认无引用（全局搜索 `var(--t-…)`）。
4. 更新本文件与 `COLOR_SYSTEM/TYPOGRAPHY/SPACING_SYSTEM` 对应表格。

## 7. 现状与差距

| 项 | 现状 | 差距 |
|---|---|---|
| Token 源 | `tapin-tokens.css` 完整 | 部分页面仍有旧变量/硬编码 |
| 加载链 | tokens→motion→wf→screens | 未加载 CSS 已删除（批次 0） |
| 页面色 | `data-tab` 已映射 | `review` 已补 `--page-accent/--page-tint` |
| 兼容层 | 旧变量集中在 tokens 末尾 | 新代码禁止继续引用 |

## 8. 验收清单

- [ ] 新增样式无硬编码颜色/字号/间距/时长
- [ ] 所有颜色引用 `--t-*` 或 `--page-*`
- [ ] 浮层层级使用 `--t-z-*`
- [ ] 旧变量未新增引用
- [ ] Token 修改已更新文档与影响页面

## 9. 变更记录

| 版本 | 日期 | 内容 |
|---|---|---|
| V1.0 | 2026-11-21 | 初始 Token 总纲 |
