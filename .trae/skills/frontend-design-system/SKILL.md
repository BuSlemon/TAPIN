---
name: frontend-design-system
description: TAPIN 前端设计系统与视觉交互规范。用于页面布局、组件样式、颜色/字体/间距、动效、答题反馈、响应式与安全区适配，或需要避免出现第二套设计语言时。
---

# 前端设计系统（frontend-design-system）

## 1. 技能职责
- 保证全站视觉、排版、动效、交互反馈只有一套实现来源。
- 指导页面按音游化视觉定位设计，而不是通用 SaaS 卡片风。
- 在改动样式前识别受影响的页面与弹层。

## 2. 适用场景
- 新增页面/组件/弹窗/抽屉/答题选项。
- 调整颜色、字体、间距、圆角、阴影、层级、动效。
- 处理刘海屏/手势条安全区、响应式、横竖屏。
- 修复视觉错位、动画突兀、点击区域不一致。

## 3. 自动触发条件
- 请求包含：UI、样式、视觉、布局、颜色、字体、动效、动画、交互、安全区、响应式、答题反馈。
- 修改 `ds.css`、`tapin-tokens.css`、页面样式时由 Hook 提示加载。

## 4. 需要读取的项目资料
1. `css/tapin-tokens.css`（唯一 Token 源）。
2. `apps/web/src/presentation/styles/ds.css`（组件样式）。
3. `apps/web/contracts/component-contract.v1.json`（组件清单/层级）。
4. `docs/design-system/`：COLOR/TYPOGRAPHY/SPACING/GEOMETRY/MOTION/INTERACTION。
5. 对应页面规格：`docs/pages/*_SPEC.md`。
6. `project-knowledge/development/compatibility.md`（安全区/机型差异）。

## 5. 标准工作流程
1. 确认页面规格与现有同类页面，禁止另起风格。
2. 只使用语义 Token；缺少 Token 时先补 Token，再写组件。
3. 复用契约组件（C-xx），不复制一套相似组件。
4. 处理加载/错误/空/禁用四态与点击区域。
5. 动效使用 `presentation/motion` 既有配置，确认不阻塞答题。
6. 抽查共用样式影响的所有页面与弹层；必要时截图比对。

## 6. 具体操作方法
- 颜色/间距/时长：禁止硬编码，使用 `--t-*` 变量。
- 页面骨架：优先 `PageShell`/`PageTransition`/`PageHead` 等既有结构。
- 答题态：选项、反馈、解析、Combo 必须沿用既有组件与状态样式。
- 装饰 vs 交互：装饰色块不可获得可点击语义；可点击区域必须≥44px 且整格可点。
- 安全区：使用 `--t-sab` 等变量，底部导航与悬浮操作不得被手势条遮挡。
- 动画：进入/退出/按压/Combo/结算使用统一缓动；动画必须可清理，避免与业务状态竞争。
- 数字排版：Combo、百分比、评级使用数字专用字体/字重规则。

## 7. 禁止行为
- 禁止新增第二套颜色、字体、圆角、阴影或动画时长。
- 禁止用内联 style 绕过设计系统（除非动态几何值）。
- 禁止为填充页面添加无意义英文副标题/装饰小字。
- 禁止关闭动画、隐藏元素来掩盖布局问题。
- 禁止只改单个页面而不检查共用 `ds.css` 的同类影响。

## 8. 与其他 Skill 的协作
- 影响面：`change-impact-analysis`；实现：`react-feature-development`。
- Android WebView/安全区：`android-platform`；视觉回归：`quality-verification`。

## 9. 检查清单
- [ ] 仅使用语义 Token
- [ ] 复用契约组件，无重复组件
- [ ] 四态齐全，点击区域与禁用态正确
- [ ] 安全区/响应式已验证
- [ ] 动效统一且不影响答题
- [ ] 共用样式影响面已抽查

## 10. 完成验收标准
- 页面在 Web 与 Android WebView 下布局一致、无遮挡。
- 新增样式全部可在 Token 中找到来源。
- 与既有同类页面并排比对无明显风格断层。

## 11. 参考资料
- `docs/design-system/MOTION_SYSTEM.md`
- `docs/design-system/INTERACTION_SYSTEM.md`
- `docs/phase4/TAPIN_VISUAL_SPEC.md`
