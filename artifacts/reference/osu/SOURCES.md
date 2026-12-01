# osu! 参考样本库 · 索引与来源

采集时间：2026-11-20（Asia/Shanghai）
用途：TAPIN 视觉与交互对照研究，仅作为内部设计参考，不随产品发布。

## 授权说明

- osu! 官方 wiki 仓库（`ppy/osu-wiki`）内容整体采用 **CC BY-NC 4.0**，允许非商业使用并需署名。
- 用户提供的两张 osu!lazer 截图版权归 osu! 及截图作者，仅用于本项目内部对照。
- `osu.ppy.sh` 官网截图由本项目在 2026-11-20 实际访问抓取，版权归 osu! 所有。
- 以上图片均存放在 `artifacts/reference/osu/`，不进入部署产物（部署只包含 index.html / css / js / data / assets）。

## 样本清单

| 编号 | 文件 | 分类 | 场景 | 来源 |
| --- | --- | --- | --- | --- |
| A01 | A01-main-menu.jpg | A 首页与导航 | osu! 主菜单（logo 圆盘 + Play/Edit/Browse/Exit 斜切按钮） | `ppy/osu-wiki` `wiki/Client/Interface/img/main-menu.jpg` |
| A02 | A02-play-menu.jpg | A 首页与导航 | Play 子菜单（难度/谱面选择入口） | `ppy/osu-wiki` `wiki/Client/Interface/img/play-menu.jpg` |
| A03 | A03-quick-play-menu.png | A 首页与导航 | lazer Quick Play 主菜单（新导航结构） | `ppy/osu-wiki` `wiki/Gameplay/Quick_play/img/quick-play-main-menu.png` |
| A04 | A04-user-main-menu.png | A 首页与导航 | 用户提供的 lazer 主菜单实机截图（宽屏、彩色斜切菜单条） | 用户上传 |
| A05 | A05-osu-website.png | A 首页与导航 | osu! 官网首页（品牌视觉、字体、配色） | 2026-11-20 实际访问 `https://osu.ppy.sh/` 截图 |
| B01 | B01-song-selection.jpg | B 选择与交互 | 选曲界面（左侧封面、右侧谱面列表、底部操作） | `ppy/osu-wiki` `wiki/Client/Interface/img/song-selection.jpg` |
| B02 | B02-beatmap-cards.jpg | B 选择与交互 | 谱面卡片列表（悬停/选中态） | `ppy/osu-wiki` `wiki/Client/Interface/img/beatmap-cards.jpg` |
| B03 | B03-beatmap-options.jpg | B 选择与交互 | 谱面选项展开面板 | `ppy/osu-wiki` `wiki/Client/Interface/img/beatmap-options.jpg` |
| B04 | B04-user-song-select.png | B 选择与交互 | 用户提供的 lazer 选曲实机截图（轮播 + 谱面面板） | 用户上传 |
| C01 | C01-gameplay-kiai.png | C 游戏过程与反馈 | 游戏内 Kiai 段落（打击圈、判定文字 300/激、连击 382x） | `ppy/osu-wiki` `wiki/Gameplay/Kiai_time/img/kiai-time-osu-gameplay.png` |
| C02 | C02-gameplay-toolbox.jpg | C 游戏过程与反馈 | 游戏内工具箱（顶部 HUD、右侧快捷键、进度条） | `ppy/osu-wiki` `wiki/Client/Interface/img/gameplay-toolbox.jpg` |
| C03 | C03-intro-screen.jpg | C 游戏过程与反馈 | 谱面开场（准备阶段与中央提示） | `ppy/osu-wiki` `wiki/Client/Interface/img/intro-screen.jpg` |
| D01 | D01-results-osu.jpg | D 结算界面 | 结算页（超大 S 评级、Ranking 标题、判定统计、Perfect 横幅） | `ppy/osu-wiki` `wiki/Client/Interface/img/results-osu.jpg` |
| D02 | D02-extended-results.jpg | D 结算界面 | 扩展结算（成绩曲线、详细统计） | `ppy/osu-wiki` `wiki/Client/Interface/img/extended-results-screen.jpg` |
| D03 | D03-medal-unlock.jpg | D 结算界面 | 奖章解锁揭晓（成绩后的成就反馈） | `ppy/osu-wiki` `wiki/Client/Interface/img/medal-unlock.jpg` |

每个分类至少 3 个场景：A=5、B=4、C=3、D=3。

## 未能获取 / 待研究

- **osu! 客户端实机录屏**：当前环境无法运行 osu! stable / lazer（需 Windows 桌面 + .NET + 游戏资源），因此动态交互只能依据官方 wiki 实机截图、官网与 osu! 源码中的时序参数进行对照，未伪造录屏。
- **osu! 皮肤级逐帧动画**：未获取到可再分发的逐帧素材；Combo/判定的动画时长与缓动依据 `ppy/osu` 源码（见 `docs/osu-lazer-ui-research.md`）标注为“源码推断”，不宣称实机逐帧一致。
