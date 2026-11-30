# 色彩系统 COLOR SYSTEM（已废止）

> **现行版本：v5 黄色体系（2026-11-28）。** 唯一来源为 `apps/web/public/css/tapin-tokens.css` 与 `apps/web/contracts/design-system.v1.json`；本文 V1 紫色数值仅存档，不得再作为实现依据。
>
> 版本：V1.0（已废止）｜来源：`css/tapin-tokens.css`（旧 v3，已删除）
> 规则：颜色只允许引用语义 Token；页面氛围由 `data-tab` 注入，不在页面内写死。

## 1. 基础色

| Token | 值 | 用途 |
|---|---|---|
| `--t-paper` | `#f5f2fc` | 页面底色（浅紫粉彩） |
| `--t-paper-2` | `#ece6f9` | 次级背景 |
| `--t-surface` | `#ffffff` | 卡片/面板 |
| `--t-surface-2` | `#faf8ff` | 次级面板 |
| `--t-ink` | `#1f1740` | 主文字 |
| `--t-ink-2` | `#5b5180` | 次文字 |
| `--t-ink-3` | `#8f87ab` | 辅助文字 |
| `--t-line` | `rgba(31,23,64,.12)` | 分隔线 |
| `--t-line-soft` | `rgba(31,23,64,.07)` | 弱分隔 |

## 2. 品牌色

| Token | 值 | 用途 |
|---|---|---|
| `--t-brand` | `#5b34e8` | 主操作、品牌 |
| `--t-brand-deep` | `#3f21b8` | 按压/深色文字 |
| `--t-brand-bright` | `#7a55ff` | 高光/渐变 |
| `--t-brand-soft` | `#e8e0ff` | 浅底 |
| `--t-brand-pale` | `#f2edff` | 页面 tint |

## 3. 功能语义色

| Token | 值 | 语义 | 禁止 |
|---|---|---|---|
| `--t-correct` | `#22a06b` | 正确、成功 | 不用于装饰 |
| `--t-wrong` | `#e03e6d` | 错误、危险 | 不用于普通强调 |
| `--t-combo` | `#f5a623` | Combo、连击 | 不用于主按钮 |
| `--t-combo-hot` | `#ff5f8f` | 高连击/热状态 | 不常驻 |
| `--t-info` | `#2f7fe0` | 信息、链接 | |
| `--t-warning` | `#d98314` | 警告、待处理 | |
| `--t-disabled` | `#c9c3dd` | 禁用 | 需配合透明度/`aria-disabled` |

浅底：`--t-correct-soft` `#d6f3e4`、`--t-wrong-soft` `#fbd7e1`、`--t-info-soft` `#d9e9ff`、`--t-warning-soft` `#ffefd2`。

## 4. 页面识别色

| Token | 值 | 语义 |
|---|---|---|
| `--t-cyan` | `#35c3e0` | 词书/查词 |
| `--t-pink` | `#f45f9f` | 学习 |
| `--t-lemon` | `#ffc83d` | AI/额外挑战 |
| `--t-mint` | `#2fb98a` | 我的 |
| `--t-violet-soft` | `#e3dbff` | 专项/知识库 |

映射（`body[data-tab]`）：

| data-tab | accent | tint |
|---|---|---|
| home | brand | brand-pale |
| dict | cyan | `#eefafd` |
| study | pink | `#fdf0f6` |
| result | brand | brand-pale |
| extra | lemon | `#fff8e4` |
| profile | mint | `#eefaf5` |
| settings/plan/stats | brand | brand-pale |
| ai | lemon | `#fff8e4` |
| exam/kb | violet-soft | `#f1eaff` |

规则：页面识别色只用于背景氛围、图标底、局部强调；主 CTA 仍用品牌色，避免语义漂移。

## 5. 评级色

| Token | 值 | 用途 |
|---|---|---|
| `--t-grade-rainbow` | `#ff5f8f` | SSS+/EXTRA 彩虹起点 |
| `--t-grade-gold` | `#f0a91c` | SSS/SS |
| `--t-grade-cyan` | `#1fb6d8` | S+/S |
| `--t-grade-violet` | `#6a45f0` | A/品牌关联 |
| `--t-grade-blue` | `#3f7fe0` | B |
| `--t-grade-dim` | `#8f87ab` | C/D/未评级 |

评级颜色必须与 `grade.js` 输出一致，不得按页面自行改色。

## 6. 使用比例与对比度

- 背景/面板约 70%，文字/线约 20%，品牌与功能色约 10%。
- 正文对比度目标 ≥ 4.5:1；大字号 ≥ 3:1。
- 浅底上的彩色文字优先用 `--t-brand-deep` 或功能色深值。
- 禁止纯黑 `#000`、纯白文字铺在浅色上。
- 状态不能只靠颜色：必须同时有文案/图标/形状。

## 7. 固定与可变

**固定：** Token 名称与语义、页面映射、功能色含义、评级色语义。

**可变：** 局部透明度、渐变角度、阴影颜色（仍由 Token 派生）。

## 8. 验收清单

- [ ] 无 Token 外颜色
- [ ] 正误/Combo/评级语义正确
- [ ] 页面色不覆盖主 CTA 语义
- [ ] 状态有非颜色提示
- [ ] 对比度达标

## 9. 变更记录

| 版本 | 日期 | 内容 |
|---|---|---|
| V1.0 | 2026-11-21 | 初始色彩系统 |
