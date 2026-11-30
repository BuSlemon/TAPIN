# TAPIN 原版 UI 保真与交互动效 — 阶段五交付报告

> 任务：TAPIN｜原版 UI 保真与交互动效开发计划
> 视觉唯一真源：`f:\下载\TAPIN UI.sketch`（首页画板）
> 工程根：`F:\Documents\Trae-CN\temp_20261119_02`（npm workspaces，`apps/web` 为 React + Vite 应用）
> 原则：静态 UI 1:1 还原；仅在交互时出现动效；不做二次设计。

---

## 1. 设计到代码映射

| Sketch 图层 / 属性 | 代码位置 | 说明 |
|---|---|---|
| 首页画板（背景 #F5F5F5） | `components/home/DesktopHome.tsx` → `.dt-home` | 桌面首页根容器 |
| 六色斜向背景带（1920×163，-135°，10%） | `.dt-home__bands i:nth-child(1..6)` | 颜色/坐标逐条还原 |
| 互动栏底带 #E6E6E6@50% | `.dt-home__bar` | top 456 / h 190 |
| TAPIN 字标（144px，字距5，#FFE600→#F8A900） | `.dt-home__mark` | 渐变裁切文字 |
| 计划/笔记/复习 平行四边形 + 径向渐变 | `CardBg`（`CARD_PTS` + `RadialGrad`） | SVG `preserveAspectRatio=none` |
| 卡片图标（矩形拼合） | `PlanIcon` / `NotesIcon` / `ReviewIcon` | 精确坐标 |
| Start! 白框/内层橙框/三条竖条 | `StartBg` / `StartBars` | 白/橙平行四边形 + 径向渐变 |
| Start! 文字（36px，字距-1） | `.dt-start__label` | Google Sans 缺失→Segoe UI |
| 左侧 Rail（120↔210px） | `DesktopRail` + `.dt-rail` | 既有组件 |

---

## 2. 已完成页面与交互清单

- **桌面首页**（`useDesktopMode`，≥1280px 挂载）：
  - 计划 / 笔记 / 复习：`mouseenter` 聚焦、`mouseleave` 恢复（hover，不点击）。
  - Start!：`mouseenter` 独立放大、`mouseleave` 恢复。
  - 左侧 Rail：展开/收起、当前项标记滑动（既有）。
- **路由跳转不变**：计划→`/plan`、笔记→`/notes`、Start!→`/study`、复习→`/review`。
- 手机端布局未改动（沿用既有移动端首页）。

---

## 3. 已实现动效清单

| 动效 | 实现 |
|---|---|
| 弹簧引擎 | `presentation/motion/spring.ts`：半隐式欧拉积分；中途改目标继承速度，不归零重启 |
| 动态网格扩张 | 计划/笔记向左真实 `left/width` 扩张一倍（289→578）；复习向右 +166（289→455）——非 `scaleX` |
| 兄弟让位 | 笔记聚焦时计划同步左移（真实空间再分配）；复习独立，不挤压同级 |
| 前景/背景解耦 | 前景层独立 `translate + rotate`，不旋转整梯形 |
| 横向视觉居中补偿 | 计划/笔记 +144.5、复习 +83（随扩张量一半） |
| 竖向浮动 | ±3px 正弦浮动 |
| 连续波浪摇摆 | ±12° 低频正弦，仅前景；失焦幅度衰减、离开归零 |
| Start! 两态交叉淡化 | normal(380×280) ↔ hover(420×320) 双层透明度交叉，标签随态微移 |
| 离开平滑恢复 | `SPRING_LEAVE`（近临界阻尼），无瞬断 |
| 无障碍 | `prefers-reduced-motion` 下直接吸附目标态、无摇摆 |

> 所有幅度/频率/刚度/阻尼均为**占位值**，精确曲线待「动效指导计划」给定。

---

## 4. 未完成项 + 原因

1. **精确动效参数**（刚度/阻尼/质量/摇摆幅度/波浪频率/时长）：按计划推迟到「动效指导计划」，当前使用可工作的占位值。
2. **触屏聚焦**：桌面首页依赖 `mouseenter/leave`；触摸设备走既有移动端布局，未在桌面态追加 touch 逻辑。
3. **梯形斜边角度保持**：扩张时背景 SVG 以 `preserveAspectRatio=none` 拉伸，斜边角随宽度变化（属“背景几何随动效变化”，非静态偏差）。

---

## 5. 无法还原的精确差异（已显式登记，未静默降级）

| 项 | 原设计 | 现状 | 技术原因 |
|---|---|---|---|
| 标题字体 | `GenShinGothic-P-Bold` | 回退 `Segoe UI` | 本机无该字体 |
| Start! 字体 | `Google Sans` | 回退 `Segoe UI` | 本机无该字体 |
| 径向渐变 | Sketch 旋转椭圆径向渐变 | SVG `radialGradient` + `gradientTransform`（translate/rotate/scale + elipse） | CSS 无法表达旋转椭圆径向渐变 |
| 背景梯形几何 | 斜边角固定 | 扩张时按宽度拉伸，斜边角变化 | 采用整层拉伸方案，精确几何待定 |

---

## 6. 业务逻辑变更记录

- `pages/OverviewPage.tsx` 桌面分支改为 `() => <DesktopHome />`（移除 `home`/`notesTotal` 入参）；移动端分支不变。
- `DesktopHome` 移除原数据提示（hint，非 Sketch 元素）。
- **缺陷修复**：`.dt-home` 由 `overflow:hidden` 改为 `overflow:clip`。原 `hidden` 会生成滚动容器，六色带溢出（scrollWidth 2483 > 1800），键盘聚焦触发 `scrollIntoView` 使整页位移 (460,438)；`clip` 不再生成滚动容器。
- 无后端、数据层、路由协议变更。

---

## 7. 测试结果与已知问题

**构建**：`npm run build -w @tapin/web` → `tsc --noEmit` 通过 + `vite build` 成功（180 模块，~4.8s；仅既有 chunk >500kB 告警）。

**Playwright 实测（1600×1000，桌面态）**：

| 场景 | 结果 |
|---|---|
| 静态基线 | plan `left:460/width:289`（rect x483 y415 w241）；六色带 opacity 0.1；TAPIN `background-clip:text` 生效；无控制台错误 |
| 悬停计划 | `offsetLeft:171 / offsetWidth:578`，向左扩张 ✓ |
| 悬停笔记 | 笔记 `left:441`；计划被推挤至 `left:171` ✓ |
| 悬停复习 | `width:455`，左边缘固定 ✓ |
| 悬停 Start! | normal 透明度→0、hover→1 交叉淡化；前景 `translate(3.5,-15) rotate(≈5–12°)` ✓ |

**已知问题**：
- 动效参数为占位值，观感待「动效指导计划」精调。
- `index` 打包体积 >500kB（既有问题，与本任务无关）。
- 早期静态截图出现“黄色块”为字体/CSS 未 settle 的首帧抓取假象；`document.fonts.ready` + 稳定后渲染完全正确（已复测确认）。
