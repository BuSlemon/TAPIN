# TAPIN 品牌图标与开屏黄色更新

本目录记录从唯一原始素材（用户上传的 300×300 LOGO）生成多平台图标的过程、验证数据与接入位置。
所有衍生素材的 LOGO 黄色统一为 **#FFE600**，白底保持 **#FFFFFF**；原始文件保持 **#FFEC42** 不变。

## 1. 原始素材与保护

| 项 | 值 |
| --- | --- |
| 原文件 | `f:\Documents\Tencent Files\2456635962\nt_qq\nt_data\Pic\2026-11\Ori\e53a7adb9152e78cd6c24b5c9a20df2e.png` |
| 只读副本 | `assets/brand/source/tapin-logo-original-300.png` |
| SHA-256 | `76024e6cfe2dc0dc9294cd9f588414db59879ae225ede231a7a4fb1ba9084cba`（原文件与副本逐字节一致） |
| 尺寸/模式 | 300×300 / RGB（无 alpha） |
| 背景 / LOGO 色 | `#FFFFFF` / `#FFEC42` |
| LOGO 外接矩形 | x 46.74–258.68、y 52.53–259.85（约 211.94×207.32） |
| 留白比例 | 宽 70.647%、高 69.107% |

原件只作为输入读取，生成脚本不会写入原路径；副本在生成前后 SHA-256 均与原件一致。

## 2. 颜色替换

- 衍生素材 LOGO：`#FFE600`；背景：`#FFFFFF`；不需要背景的图层 alpha=0。
- 开屏动画共 4 处 `#FFEC42` → `#FFE600`：
  - `apps/web/src/presentation/components/SplashIntro.tsx` 的 `YELLOW` 常量（1 处）
  - `apps/web/index.html` 内联首帧 SVG 的 3 个 `fill`
- **未改动**开屏几何、路径、时间轴（总时长 2350ms）、层级与文案；测试中也没有断言旧色。
- 原图仍是 `#FFEC42`，仅衍生素材按本次指令使用 `#FFE600`。

## 3. 矢量化方法与精度

1. 由 B 通道反推黄色覆盖率：`coverage = (255 - B) / (255 - 66)`，取 **50% 覆盖**作为 mask。
2. 连通域得到 3 个组件（左横杠、右横杠、竖笔）；逐行/逐列做亚像素边界积分，再用最小二乘拟合直线，求相邻边交点作为顶点。
3. 顶点（SVG 坐标，viewBox 0 0 300 300）：

| 多边形 | 顶点 |
| --- | --- |
| 左横杠 | (46.74, 52.53) (139.05, 52.53) (128.04, 87.95) (46.74, 87.95) |
| 右横杠 | (176.30, 52.53) (258.68, 52.53) (258.68, 87.95) (164.92, 87.95) |
| 竖笔 | (164.50, 89.66) (164.50, 259.85) (129.15, 259.85) (129.15, 203.35) |

- 顶点总数 **12**（3 个四边形）；SVG 中合并为 **2 个 path**：左横杠单独一个，右横杠 + 竖笔为同一 path 的两个子路径。
- `approxPolyDP` 参考 epsilon = **1.0 px**（仅用于轮廓简化参考，最终顶点来自直线拟合交点）。
- 直线拟合最大残差：左 0.0409px、右 0.1024px、竖笔 0.0484px（均为直线边缘）。
- 300×300 矢量渲染 vs 原图 50% 覆盖 mask：**IoU = 0.996484**（交集 10202 / 并集 10238；mask 面积 10205）。校验渲染采用 8× 超采样 + LANCZOS 抗锯齿，避免二值量化误差。
- 矢量源：`assets/brand/source/tapin-logo-vector.svg`，白底 + `#FFE600`。

## 4. 生成资源清单

所有 PNG 均为正方形、等比缩放、1:1，采用 **8× 超采样 + BOX 面积平均**抗锯齿下采样，无生成式 AI、无直接拉伸。标准图标沿用原件 300×300 的构图与留白，不重新居中。

| 文件 | 尺寸 | 画布/底 | 透明 | 用途与缩放 |
| --- | --- | --- | --- | --- |
| `icons/tapin-1024.png` | 1024² | 白底 RGB | 无 | 主图标/商店/PWA 源；LOGO 占 70.65%×69.11% |
| `icons/tapin-512.png` | 512² | 白底 RGB | 无 | Android 商店/通用 512 |
| `icons/pwa-192.png` | 192² | 白底 RGB | 无 | PWA 192 |
| `icons/pwa-512.png` | 512² | 白底 RGB | 无 | PWA 512 |
| `icons/pwa-maskable-512.png` | 512² | 白底 RGB | 无 | maskable；LOGO 外接矩形对角线 = 0.8×画布直径（scale 0.8095），LOGO 占 57.19%×55.94% |
| `icons/apple-touch-icon-180.png` | 180² | 白底 RGB | 无 | iOS 主屏 |
| `icons/favicon-48.png` | 48² | 白底 RGB | 无 | favicon 48 |
| `icons/favicon-32.png` | 32² | 白底 RGB | 无 | favicon 32 |
| `icons/favicon-16.png` | 16² | 白底 RGB | 无 | favicon 16 |
| `icons/android/ic_launcher_foreground-432.png` | 432² | 透明 RGBA | 圆外/非 LOGO 为 alpha 0 | adaptive 前景；LOGO 最长边 264px = 432×66/108（scale 0.8650），几何占比 61.11%×59.78% |
| `icons/android/ic_launcher-432-preview.png` | 432² | 白底 RGB | 无 | adaptive 前景白底合成预览 |
| `icons/windows/tapin.ico` | 16/24/32/48/64/128/256 | 白底 | 无 | Windows ICO，7 个独立 PNG 压缩帧 |

Android 资源（脚本同时写入）：

- `res/mipmap-{mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}/ic_launcher.png`：48/72/96/144/192，白底方形，标准留白。
- `.../ic_launcher_round.png`：同尺寸，白色圆形底、圆外 alpha=0；LOGO 外接矩形对角线收进画布 86%（scale 0.8707）。
- `res/mipmap-anydpi-v26/ic_launcher.xml`、`ic_launcher_round.xml`：adaptive-icon，background=`@color/ic_launcher_background`，foreground=`@drawable/ic_launcher_foreground`。
- `res/drawable/ic_launcher_foreground.xml`：108×108 viewport，`#FFE600`，居中于 66/108 安全区，无背景路径。
- `res/values/ic_launcher_background.xml`：`#FFFFFF`。

## 5. 平台接入位置

### Web

- `apps/web/public/favicon.ico`（多尺寸 ICO）
- `apps/web/public/icons/favicon-16x16.png`、`favicon-32x32.png`、`favicon-48x48.png`
- `apps/web/public/apple-touch-icon.png`
- `apps/web/public/icons/icon-192.png`、`icon-512.png`、`maskable-512.png`、`icon-1024.png`
- `apps/web/index.html`：移除红色 data-URI favicon，加入 16/32/48 PNG、`favicon.ico`、`apple-touch-icon`、`manifest` 链接；保留 boot logo 与其它 head 内容。
- `apps/web/public/manifest.webmanifest`：name/short_name `TAPIN`，`lang=zh-CN`，`start_url="/"`，`display=standalone`，`orientation=portrait`，`background_color/theme_color=#F5F5F5`，icons 含 192/512 + maskable 512。

### Android

- `apps/android/app/src/main/AndroidManifest.xml`：`android:icon="@mipmap/ic_launcher"`，新增 `android:roundIcon="@mipmap/ic_launcher_round"`。
- 已确认无其它位置引用旧 `@drawable/ic_launcher`，旧文件 `res/drawable/ic_launcher.xml` 已删除。
- `themes.xml` 的 `windowBackground=#F5F5F5`（Phase 1 由旧紫底更新为中性纸面）。
- `npx cap sync android` 已执行；`gradlew assembleDebug` 构建通过，APK 内包含上述 mipmap/adaptive/foreground 资源。

### Windows

- `assets/brand/icons/windows/tapin.ico`（16/24/32/48/64/128/256 多尺寸）。

## 6. 验证结果

- 原件与副本 SHA-256 完全一致；原件未被修改。
- 所有 PNG 尺寸与要求一致（见 `verification.json`）。
- 所有标准/白底素材的 LOGO 主色采样为 `#FFE600`，背景角点为 `#FFFFFF`；Apple touch 与 favicon 为 RGB（无 alpha）。
- adaptive 前景 alpha 范围 0..255，四角 alpha=0；圆角图标四角 alpha=0，白色圆内为不透明。
- 标准图标几何留白比例与原件一致（几何偏差 0%；像素 bbox 量化误差在 1024/512 上 ≤0.23%）。
- 1024 主图边缘为矢量抗锯齿：垂直扫描边缘仅 1 个过渡像素，无 300→1024 拉伸模糊带（渲染自 8192² 超采样）。
- 矢量 300 渲染 vs 原图 mask：IoU 0.996484 ≥ 0.99。
- 开屏：`SplashIntro.tsx` 单测通过（15 项）；typecheck、build 通过；运行中截图 `comparison/splash-ffe600.png` 采样为 `#FFE600`；时间轴与几何未变。
- 全量单测通过：56 个测试文件、337 项测试全部通过（首轮曾出现 1 个 `StatsPage` 并发偶发失败，单独重跑与全量重跑均通过，与本次改动无关）。
- dev server：`/favicon.ico`、`/icons/icon-192.png`、`/manifest.webmanifest` 等均返回 200。
- Android：`npx cap sync android` 成功，`gradlew assembleDebug` 成功，APK 输出于 `apps/android/app/build/outputs/apk/debug/app-debug.apk`。

## 7. 复现方式

```powershell
python assets/brand/tools/generate-icons.py
```

可选参数：`--source <原始PNG>`、`--skip-web`、`--skip-android`。脚本会：

- 校验并通过副本读取原件（不写原文件）；
- 重新拟合矢量、校验 IoU（<0.99 时拒绝输出）；
- 生成 `assets/brand/icons` 全部资源、`verification.json`、`comparison/contact-sheet.png`；
- 复制 Web public 图标并写入 Android res（可通过参数跳过）。

依赖：Python 3 + Pillow + numpy + opencv-python（环境已具备）。
