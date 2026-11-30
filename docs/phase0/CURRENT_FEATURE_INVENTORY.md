# TAPIN 当前功能清单（A-G 归类）

> 归类：A 已验证（自动化测试 / 探针 / 部署证据）；B 已实现未充分验证；C 部分实现；D 仅 UI；E 未实现；F 有缺陷；G 废弃 / 重复 / 产物。
> 基线：`FEATURE_REGISTRY` V1.0（63 项）+ 阶段 0 代码核验；`[滞后]` 表示实现已超出注册表状态。

## M01 词库与词书

| 编号 | 功能 | 类 | 证据 / 备注 |
|---|---|---|---|
| F-101 | 语言切换（日 / 英） | B | `activeLang` 贯穿全链路，无自动化 |
| F-102 | 词库分类与词书列表 | B | `dictionaries.js` + plans |
| F-103 | 辞书检索（拼写 / 假名 / 罗马音 / 词形 / 纠错 / 长句） | A | `WF.Dict` 362 项 Node + 16 指标 + 浏览器 20 项 `[滞后]` |
| F-104 | 词表与掌握度 | B | progress → dictStats |
| F-105 | 单词详情（语法卡展开 / 关系网络） | B | 详情 + relations |
| F-106 | 隐藏词管理 | B | progress.hidden |
| F-107 | 自定义词库 | B | customWords / customDicts |
| F-108 | 导入 / 导出词库 | C | 快照 + 失败回滚已实现 `[滞后]`；引擎另有 81 项导入测试 |
| F-109 | 词书进度筛选 | B | 全部 / 未开始 / 进行中 / 已完成 |

## M02 学习引擎

| 编号 | 功能 | 类 | 证据 / 备注 |
|---|---|---|---|
| F-201 | 组卷与会话 | A | 探针覆盖 |
| F-202 | 题型系统（10 种） | A | meaning / reverse / listen-word / listen-meaning / cloze / context / spelling / synonym / confusable / form；数据不足自动降级，不生成伪题 |
| F-203 | 选择 / 输入 / 听力机制 | A | mode: choice / input / audio |
| F-204 | 判分与事件 | A | `recordAnswer` 单一判分来源 |
| F-205 | Combo | A | 会话 + 统计 + 升调音效 |
| F-206 | 评级与分数 | A | `grade.js` 13 档 SSS+101 ~ D0；Android `Grade.kt` 同源 |
| F-207 | 结算与再次学习 | A | settlements 幂等 |
| F-208 | EXTRA STAGE | A | 零错 / 零跳 / 零提示 / 100 分；通过后 101 SSS+ |
| F-209 | 错词复习 | A | events / answers |
| F-210 | 学习提示 | A | hintUsed ×0.6 |

## M03 复习系统

| 编号 | 功能 | 类 | 证据 / 备注 |
|---|---|---|---|
| F-301 | 到期调度（SRS） | A | 1/2/4/7/14 天阶梯 |
| F-302 | 复习会话 | A | kind: review |
| F-303 | 复习结算 | A | REVIEW 标签 |
| F-304 | 复习概览页 | A | screens-review |
| F-305 | 掌握度展示 | C | progress.stage 粒度待细化 |

## M04 学习计划

| 编号 | 功能 | 类 | 证据 / 备注 |
|---|---|---|---|
| F-401 | 词书偏好 | B | plans[lang].dictId |
| F-402 | 每日目标 / 周期 / 词量 | B | plans + 新字段自动补齐 |
| F-403 | 复习安排 | B | reviewCfg |
| F-404 | 计划进度 / 完成记录 | B | events / settlements |
| F-405 | 计划重置 / 暂停 | C | 暂停 / 恢复已上线（`paused/resumedAt`）`[滞后]` |

## M05 例句与语法

| 编号 | 功能 | 类 | 证据 / 备注 |
|---|---|---|---|
| F-501 | 日语分词与词条定位 | B | `ai-seg.js` 本地规则 |
| F-502 | 整句朗读 | B | 助词读音修正（は→wa） |
| F-503 | 逐词高亮 | B | spans |
| F-504 | 语法句型与助词分组 | B | `ai-grammar.js` + `grammar-ja.js` |
| F-505 | 近义词 / 用法区别 | C | 来源分散（kb-syn ×4 + relations）待统一 |

## M06 AI 情景训练

| 编号 | 功能 | 类 | 证据 / 备注 |
|---|---|---|---|
| F-601 | 情景例句与逐词交互 | B | 本地语料，非在线 LLM |
| F-602 | 情景作答与反馈 | B | — |
| F-603 | 正确率统计 | B | ai_training 事件 |
| F-604 | 计入统计不改 SRS | B | — |
| F-605 | 在线 AI Provider | E | 仅 `ai.endpoint` 原始 fetch，默认关闭 |

## M07 统计

| 编号 | 功能 | 类 | 证据 / 备注 |
|---|---|---|---|
| F-701 | 每日学习量 / 正确率 | A | 探针 |
| F-702 | 学习时长 | A | events.ms / sessions |
| F-703 | 趋势图 / 热力 | A | 不伪造数据 |
| F-704 | 评级分布 | A | settlements |
| F-705 | 词库掌握分布 | A | progress.stage |
| F-706 | 通知转化口径 | A | 唯一词去重 + 仅正式作答（contacted=3 / converted=1） |

## M08 通知栏快速学习

| 编号 | 功能 | 类 | 证据 / 备注 |
|---|---|---|---|
| F-801 | 调度与降频（15s tick） | A | settings.notif |
| F-802 | 系统通知 / 站内降级 | A | showNotification + Notification + 应用内三级 |
| F-803 | 快速答题（四选一） | A | notifCurrent |
| F-804 | 自动下一题 | A | 1.8s / 2.8s |
| F-805 | 通知记录 / 统计 | A | notifHistory / notifStats |
| F-806 | 稍后 / 今日暂停 / 恢复 | B | settings.notif |
| F-807 | 后台分钟级定时 | E（如实降级） | SW 平台限制，无伪装 |

## M09 设置与个人

| 编号 | 功能 | 类 | 证据 / 备注 |
|---|---|---|---|
| F-901 | 学习体验设置 | B | — |
| F-902 | 通知设置 | B | — |
| F-903 | 视觉 / 动效设置 | B | animation / backgroundFx |
| F-904 | 音效开关 / 音量 | B | WebAudio 分组开关 |
| F-905 | 个人资料 | B | 昵称本地保存 |
| F-906 | 数据备份 / 恢复 / 清空 | A | 导入校验、失败回滚、快照恢复 `[滞后]` |
| F-907 | 个性化 | C | 注册表标注 |

## M10 扩展体系

| 编号 | 功能 | 类 | 证据 / 备注 |
|---|---|---|---|
| F-1001 | JLPT 专项 | A | `exam-store.js`（36KB）+ `jlpt-exam.js`（803KB） |
| F-1002 | 知识库浏览 | B | kb-core / syn / gen / tasks |
| F-1003 | 知识库测验 | B | 复用学习框架 |
| F-1004 | 近义词辨析测验 | B | kb-syn ×4 |

## 注册表之外的功能（审计新增登记）

| 项 | 类 | 说明 |
|---|---|---|
| 辞书引擎统一 API（`WF.Dict` 20 方法） | A | 前序任务交付，362 项测试 |
| 导入生产线（批次 / 签名去重 / rollback） | A | 81 项测试 |
| 关系网络（七类边、来源、可撤销） | A | 41 项测试 |
| 智能自由学习决策（`recommend.js`） | B | 40KB，主 / 通知双候选源 |
| 知识库后台任务（采集 / 审计 / 计划） | B | fetch 带 AbortController |
| 几何碎片渲染（`geo.js`）/ Motion 系统 | B | WAAPI 快照退场 |
| 成就系统 | B | achievementList / checkAchievements |
| 账号体系与跨设备同步 | E | 仅本地昵称 + 文件级备份 |
| 服务端 AI 代理 | E | 无后端 |
