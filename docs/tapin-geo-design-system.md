# TAPIN 几何碎片设计系统 · 实现说明

> 适用范围：TAPIN 全部页面。实现文件：`js/geo.js`（碎片生成/挂载/视差）、`css/wf.css` 末尾「TAPIN v4 · 几何碎片视觉系统」段（token 与组件几何化）。

## 1 设计原则

1. **单一纯色**：每个碎片只用一种纯色填充，禁止碎片内部渐变、禁止整张背景渐变图、禁止用模糊渐变代替几何切割。
2. **不对称构图**：碎片使用斜切矩形、不规则四边形、三角形、梯形、平行四边形与边缘截断块，按方向性穿插、错位、叠加。
3. **图层关系**：不同纯色块通过透明度、位移、层级 `z-index` 形成纵深层级；允许叠加产生第三种视觉色，但叠加结果不是渐变。
4. **不挡交互**：碎片层整体 `pointer-events:none`；所有按钮保持完整矩形热区，视觉斜切不等于热区斜切。
5. **确定性**：同一页面每次渲染的构图一致（哈希种子），避免刷新跳变。

## 2 设计 Token

色板（`js/geo.js` 的 `C` 与 `css/wf.css` 的 `:root` 同源）：

| 语义 | 变量 | 值 |
|---|---|---|
| 主紫 | `--violet` | `#7956E8` |
| 深紫 | `--violet-deep` | `#4F35A8` |
| 浅紫 | `--violet-soft` | `#B9A5FF` |
| 粉色 | `--pink` | `#F29AD9` |
| 浅粉 | `--pink-soft` | `#F9D6F1` |
| 天蓝 | `--sky` | `#8ED9F6` |
| 浅蓝 | `--sky-soft` | `#D1F0FF` |
| 青色 | `--cyan` | `#8FE8E4` |
| 暖黄 | `--yellow` | `#FFE0A1` |
| 正文 | `--ink` | `#40318B` |
| 页面底色 | `--bg` | `#F7F4FF` |

形状库（`CLIP`，单位多边形，全部为 `clip-path: polygon(...)`）：

| 名称 | 形状 |
|---|---|
| `quad` | 不规则四边形（右下内收） |
| `quad2` | 直角四边形（右下切角） |
| `tri` | 底边三角形 |
| `tri2` | 顶点偏移三角形 |
| `trap` | 梯形 |
| `para` | 平行四边形 |
| `shard` | 锐角长碎片 |
| `shard2` | 反向锐角碎片 |
| `edge` | 边缘截断块 |
| `cut` | 六边形切角块 |

## 3 构图预设

`PRESETS` 为每个页面声明 2～7 个主碎片，字段：`x/y`（左上角百分比）、`w/h`（宽高百分比）、`c`（纯色）、`k`（形状名）、`o`（透明度）、`r`（旋转角度）、`d`（视差深度 1–3）、`z`（层级）。

| 页面 | 主碎片数 | 说明 |
|---|---|---|
| home | 7 + 3 随机 | 左上浅紫大碎片、右上浅粉三角、右侧天蓝边缘块、左下暖黄平行四边形、右下青绿收边 + 3 个小碎片 |
| study | 4 + 1 | 低透明度大色块，保证题目与选项对比度 |
| result | 6 + 3 | 更饱满的构图，服务结算仪式感 |
| dict | 3 | 顶部粉/蓝、底部暖黄 |
| plan | 3 | 左上浅紫、右侧浅粉、底部青 |
| profile | 3 | 顶部浅蓝/浅粉、右下暖黄 |
| ai | 3 | 左右对称的浅粉/浅蓝 + 底部暖黄 |
| stats / settings | 2–3 | 轻量装饰 |
| 其它（dict-words/dict-detail/hidden/custom/extra/review） | 回退 home 预设 + 1 个随机碎片 | 未声明页面的统一回退，保证不空场 |

额外随机碎片由 `seeded(hash(preset))` 的 LCG 生成，深度固定为 3（远景），透明度 0.35–0.75。

## 4 挂载与生命周期

- `Geo.attach(root, preset)`：先释放旧的视差监听（避免同屏换题时监听器累积），再 `mount`。
- `mount`：若页面内不存在 `[data-geo]` 则创建并插到 `root.firstChild`；已有则只在为空时填充，防止重复随机。
- `unmount(root)`：清理监听并清空碎片容器（路由切走时调用）。
- `parallax`：读取 `Store.settings().animation === 'reduced'`、`backgroundFx === false` 或 `prefers-reduced-motion` 时直接跳过；否则监听 `#phone` 的 `pointermove`，用 rAF 把指针位置折算为 `--tx/--ty`，按 `data-depth` 放大位移（仅写 CSS 变量，走合成层）。
- CSS：`.geo-frag` 的基础变换为 `translate3d(var(--tx), var(--ty), 0) rotate(var(--g-rot))`；`.screen > *:not(.geo)` 提升到 `z-index:1`，保证内容永远在装饰层之上。

## 5 组件几何化清单

| 组件 | 几何处理 |
|---|---|
| 首页入口方块 `.h3-tile` | 各自不同的 clip-path，四种纯色，错位排列 |
| 首页通知状态条 `.h3-notif` | 斜切长条，状态点 + 文案 + 箭头 |
| 背词主词板 `.sx-slab` | 斜切大板 + 内部角落纯色块 |
| 背词四选项 `.sx-opt` | 四个选项四种纯色 + 四种不同 clip-path，正确/错误态只改描边与亮度 |
| 释义面板 `.sx-note` | 斜切整页板，`verdict` 为纯色结论条 |
| 结算评级 `.rx-grade` | 白色几何衬底 + 超大字重字母，外圈为大面积斜切块 |
| 结算 FULL COMBO `.rx-fc` | 粉色斜切条 |
| 结算判定 `.rx-judge` | PERFECT/GREAT/GOOD/MISS 四色块 |
| 弹层 `.sheet__panel`、`.r3-sheet`、`.shade__sheet` | 全部去矩形化，内部角落色块 |
| 导航 `.nav` | 中央 START 圆形浮起（保留原结构），其余图标保持线性 |

## 6 约束校验

- 碎片层 `pointer-events:none`：浏览器实测点击四选项、开始按钮、通知状态条均可命中。
- 每个碎片的内联 `background` 为单一色值，无 `linear-gradient`。
- 页面首次入场后碎片保留设计透明度（已修复动画结束清空 inline opacity 的问题）。
- `prefers-reduced-motion` 与设置中的「减少动画」同时生效时，碎片静止、视差关闭。
