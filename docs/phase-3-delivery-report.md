# TAPIN 第三阶段交付报告

> 日期：2026-11-30
> 范围：原 Supabase 项目安全重置 + 全新 TAPIN 实现 + 前端云端上线

## 1. 交付结论

- 全新 TAPIN 已在原 Supabase 项目上完成初始化，旧业务数据与账号为零，结构与策略全部按新规划重建。
- Web 前端已完成开发、构建、验收并部署到 TRAE 云端，支持前端路由直达与刷新。
- 线上地址：<https://37mvb1mf34khbm5dqqu.traesite.cn>
- 站点 ID：`37mvb1mf34khbm5dqqu`；当前部署 ID：`dep_6b0d468a6fb8f10976ffe4db`；可见性：所有人可见。
- Supabase Project Ref：`dkbomfnzpqtilfjztwpa`；URL：`https://dkbomfnzpqtilfjztwpa.supabase.co`（密钥不下发到文档）。

## 2. Supabase 初始化结果

| 项目 | 结果 |
| --- | --- |
| 迁移 | 14 个，全部登记于 `supabase_migrations.schema_migrations` |
| 业务表 | 29 张，全部启用 RLS |
| RLS 策略 | 43 条 |
| 账号 | `auth.users` = 0（旧账号与测试账号均已删除，未导出） |
| Storage 桶 | 0（当前无文件型业务） |
| 公开 RPC | 12 个（建房、加入/退出、发消息、已读、通知已读、学习结算、设备登记、增量同步、删号等） |
| Edge Function | `ai-chat`（JWT 校验、归属校验、每日 50 次配额、503 离线降级） |
| 定时任务 | `tapin-scheduled-notifications`，`* * * * *`，active |
| 内容数据 | `tapin-core-ja-zh` v1.0.0，200 词，published，含校验和 |
| Auth | 匿名登录开启；`site_url` 与 allowlist 已切换为新域名，并保留本地开发地址 |

迁移顺序：

1. `20261130120000_extensions`
2. `20261130120100_platform_tables`
3. `20261130120200_platform_rls`
4. `20261130120300_platform_functions`
5. `20261130120400_platform_grants`
6. `20261130130000_domain_tables`
7. `20261130130100_domain_rls`
8. `20261130130200_domain_functions`
9. `20261130130300_domain_grants`
10. `20261130140000_realtime`
11. `20261130140500_fix_delete_account`
12. `20261130150000_seed_content`
13. `20261130160000_notifications`
14. `20261130170000_log_change_guard`

## 3. 功能实现清单

| 模块 | 路由 | 已实现 |
| --- | --- | --- |
| 欢迎与登录 | `/welcome`、`/auth/link`、`/auth/recovery`、`/auth/reset` | 邮箱密码、匿名访客、访客升级、找回密码、回调落地 |
| 首页 | `/home` | 问候、今日进度、到期复习、连续学习、快捷入口 |
| 辞书 | `/dictionary`、`/dictionary/:dictId`、`/word/:wordId` | 200 词检索、等级/词性筛选、词条详情、例句、相关词、加入学习/笔记/隐藏 |
| 学习计划 | `/plan` | 每日新词与复习量、学习日、计划启停 |
| 学习 | `/study` | 新学/复习/混合、卡片作答、提示、四档评分、会话结算 |
| 复习 | `/review` | 到期队列、薄弱词、按计划取词 |
| 结果 | `/result/:id` | 正确率、用时、得分、错题、再练一组 |
| 统计 | `/stats` | 7 天趋势、热力图、正确率、连续天数、词表 |
| AI 助手 | `/ai` | 多会话、归档、上下文落库、每日用量、模型未配置时离线提示 |
| 社区 | `/community`、`/community/:roomId` | 公开/私密房间、加入/退出、消息、已读、成员加入通知、Realtime |
| 通知 | `/notifications` | 欢迎通知、列表、全部已读、跳转关联页面 |
| 笔记 | `/notes` | 新建/编辑/删除、标签、搜索、词条关联、刷新持久化 |
| 自定义词 | `/custom` | 增删改查、标签、例句、导入/导出 |
| 隐藏词 | `/hidden` | 隐藏与恢复，不进入学习队列 |
| 个人资料 | `/profile` | 头像、正式/访客标识、菜单、退出 |
| 设置 | `/settings` | 昵称时区、主题、通知偏好、改密、注销账号 |
| 运行状态 | `/status`、`/overview` | 连接/密钥/会话/辞书校验/数据集/版本；数据概览 |

## 4. 验收记录

| 验收项 | 结果 |
| --- | --- |
| `npm run build`（`tsc --noEmit && vite build`） | 通过 |
| `node scripts/smoke-test.mjs` | 18/18 通过 |
| 笔记新建 + 刷新持久化（浏览器） | PASS |
| 深色主题切换 + 刷新保持（浏览器） | PASS |
| 欢迎通知 + 全部已读 + 刷新保持（浏览器） | PASS |
| 线上访客登录 → 辞书搜索「学生」→ 词条详情 → 刷新（浏览器） | PASS，console 0 error |
| 线上深链 `/dictionary`、`/auth/link`、`/study`、`/word/:id` | HTTP 200，SPA 正常渲染 |
| 社区 REST 集成（建房/可见/加入/通知/发消息/已读/退出） | 全部通过 |
| AI 未配置路径 | 返回 `AI_NOT_CONFIGURED` 503，前端离线提示且不计次 |
| 注销与账号清理 | `delete_my_account` 级联正常；管理侧删号触发审计保护已修复 |
| 测试数据清理 | 线上与本地测试账号全部删除，当前 `auth.users` = 0 |

## 5. 运维说明

环境变量（仅列名称，值保存在 TRAE 环境）：

- `SUPABASE_ACCESS_TOKEN`
- `SUPABASE_DB_PASSWORD`
- `SUPABASE_PROJECT_ID`
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`

常用命令：

```bash
npm run build                 # 类型检查 + 生产构建
node scripts/apply-migrations.mjs          # 应用未执行迁移
node scripts/apply-migrations.mjs --status # 查看迁移状态
node scripts/smoke-test.mjs                # 端到端冒烟
```

部署说明：

- 前端为 SPA，静态托管不支持深链回退，因此站点以 `FunctionWeb`（Node.js 20）运行。
- 服务器仅做静态文件服务与无扩展名路由回退到 `index.html`，不承载业务逻辑。
- 每次发版：`npm run build` → 以构建产物准备部署包 → 新建 Deployment → 等待成功。
- Supabase Auth 的 `site_url` 与 `uri_allow_list` 必须包含当前站点域名及其 `/**`。

AI 配置（待外部凭据）：

- 在 Supabase Edge Function 环境设置 `AI_API_KEY`；可选 `AI_BASE_URL`、`AI_MODEL`。
- 未设置时函数返回 503 `AI_NOT_CONFIGURED`，前端保存提问并展示离线提示，不消耗配额。

通知调度检查：

```sql
select jobid, jobname, schedule, active from cron.job;
select app.generate_scheduled_notifications();
```

## 6. 安全与数据

- 所有 `public` 表启用 RLS，跨用户访问由 `auth.uid()` 与成员关系函数限制。
- `SECURITY DEFINER` 函数固定 `search_path`，内部逻辑位于 `app` schema。
- 前端仅持有 publishable key；AI、推送等第三方密钥只应存在于服务端环境。
- 注销账号通过 `delete_my_account()` 级联删除业务数据；管理侧直接删除账号的审计外键问题已由 `20261130170000_log_change_guard` 修复。
- 旧账号、旧数据未导出；当前库内无任何旧业务残留。

## 7. 已知限制与后续

| 项目 | 状态 | 说明 |
| --- | --- | --- |
| AI 在线回答 | 待外部凭据 | 代码与函数已完成，缺少 `AI_API_KEY` |
| Android 安装包 | 未包含在本轮 | Web 端已上线；Android 需 Capacitor 工程与签名打包，另行迭代 |
| Web Push | 未启用 | 当前为站内通知 + 定时生成；浏览器推送需 VAPID 与投递器 |
| 本地优先/离线 | 未启用 | 当前在线优先；增量同步 RPC 与 `change_log` 已就绪，客户端离线层待接入 |
| 辞书规模 | 200 词 | 架构支持版本化数据集，可继续扩充词库与例句 |

以上为当前交付边界。AI 密钥、Android 打包与 Web Push 均需要额外的外部条件或独立迭代，不改变现有 Web 产品的可用性。

## 8. 旧表现层退役与全量重建（2026-11-30）

按“Legacy Audit → 旧实现退役 → 全新架构重建 → 功能迁移 → 旧代码清理 → 完整验收”执行，未采用套皮、CSS 覆盖或新旧并存。

| 项目 | 结果 |
| --- | --- |
| 旧实现删除 | `src/styles/app.css`、`src/components/AppShell.tsx`、`src/components/ui.tsx`、`src/components/icons.tsx` |
| 旧引用 | 全局检索 0 命中；`src/components` 目录为空 |
| 新组件库 | `src/ui/`（AppFrame、Page、PageHeader、Card、Section、Grid、表单、列表、反馈等） |
| 新样式系统 | `src/styles/ui.css` 聚合 6 个分层文件，全部 `tp-` 命名空间 |
| 页面迁移 | 25 条路径全部切换到新架构，查询参数与数据契约不变 |
| 类型/构建 | `tsc --noEmit`、`npm run build` 通过 |
| 冒烟 | `smoke-test` 18/18 |
| 桌面验收 | 账号总览 9 项、运行状态 8 项、社区与 AI 正常；旧类选择器 0；控制台 0 错误 |
| 移动验收 | 390×844 无横向溢出；Dock 可见；AI composer 位于 Dock 上方（top 533.8 < 786） |
| 业务回归 | 学习评分、辞书检索、笔记持久化、主题切换、通知均通过 |
| 测试数据 | 匿名访客账号已清理；正式账号与业务数据未改动 |

验收结论：新版组件树与样式系统独立，旧实现已无运行路径，无重复挂载、无旧动画/样式残留；原有业务能力与数据完整性保持。
