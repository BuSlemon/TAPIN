/* 设置（P-16）：资料、学习、音效、视觉、通知、其他与数据管理。
 * 所有开关与数值写入 Dexie state.settings；音效即时生效，通知设置跳转通知中心。
 */

import { useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useServices } from '../../app/ServicesProvider';
import { unwrap } from '../../shared/api';
import type { AppSettings, DatabaseStatus } from '../../application/contracts/storage';
import type { AccountProfile, SyncStatus } from '../../application/contracts/account';
import type { NotificationCapability } from '../../application/contracts/platform';
import {
  ACCOUNT_NAME_MAX,
  DEFAULT_DISPLAY_NAME,
  fallbackDisplayName
} from '@tapin/core/account';
import { normalizeAiEndpoint } from '@tapin/core/ai';
import { PageState } from '../components/PageState';
import { useOverlay, useToast } from '../components/overlays/OverlayHost';
import {
  BackButton,
  Button,
  PageHead,
  SectionTitle,
  SwitchRow
} from '../components/ui/primitives';
import { PageShell } from '../components/shell/AppShell';
import { setMotionPreference } from '../motion/runtime';
import { useAsync } from '../hooks/useAsync';
import { useSfx } from '../hooks/useSfx';
import { exportTextFileNative } from '../../infrastructure/native/backup';

const fmt = (value: number): string => value.toLocaleString('zh-CN');

const MIGRATION_LABEL: Record<DatabaseStatus['migrationStatus'], string> = {
  pending: '待迁移',
  migrated: '已迁移',
  'already-migrated': '已是最新',
  'no-legacy-data': '无旧数据',
  'source-changed': '旧数据源已变化'
};

function applyVisual(settings: AppSettings) {
  setMotionPreference(settings.animation === 'reduced' ? 'reduced' : 'full');
  document.documentElement.dataset.bgFx = settings.backgroundFx ? 'on' : 'off';
}

function Row({ label, hint, children }: { label: string; hint?: string; children?: ReactNode }) {
  return (
    <div className="settings-row">
      <span className="settings-row__main">
        <span>{label}</span>
        {hint ? <span className="settings-row__hint">{hint}</span> : null}
      </span>
      {children}
    </div>
  );
}

function todayKey(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

function fmtSyncTime(value: number | null): string {
  if (value === null) return '从未同步';
  return new Date(value).toLocaleString('zh-CN', { hour12: false });
}

/* ---------------- 开发进度 / 功能缺失清单 ---------------- */

type MissingKind = 'UI' | '交互' | '业务逻辑' | '接口' | '数据';
type MissingStatus = '已完成' | '部分完成' | '未实现' | '待验证';

interface MissingFeature {
  name: string;
  detail: string;
  kinds: MissingKind[];
  status: MissingStatus;
}

interface MissingModuleGroup {
  module: string;
  priority: '高' | '中' | '低';
  features: MissingFeature[];
}

/**
 * 依据实际代码检查结果登记，仅登记不实现。
 * 不得把未实现功能标记为已完成；依赖后端部署的能力记为「待验证」。
 */
const MISSING_FEATURES: MissingModuleGroup[] = [
  {
    module: '账号与同步',
    priority: '高',
    features: [
      {
        name: '账号登录 / 注册',
        detail:
          '本地模式 signIn 固定返回 LOCAL_ONLY，仅提供本地档案；服务端只签发访客身份，无真实账号注册、登录与找回能力。',
        kinds: ['业务逻辑', '接口'],
        status: '未实现'
      },
      {
        name: '跨设备云同步',
        detail:
          'sync.push / pull 固定返回 SYNC_NOT_CONFIGURED，未配置同步端点；学习进度、设置与词库无法自动跨设备同步，仅支持整包导出 / 恢复。',
        kinds: ['接口', '业务逻辑'],
        status: '未实现'
      }
    ]
  },
  {
    module: 'AI 学习中心',
    priority: '中',
    features: [
      {
        name: 'AI 在线解析（逐词 / 语法）',
        detail:
          '未配置同源 /api 代理与模型时返回 AI_NOT_CONFIGURED，依赖本地语料降级；需部署 apps/server 并在设置中配置代理与模型。',
        kinds: ['接口'],
        status: '部分完成'
      },
      {
        name: 'AI 对话（AI/CHAT）',
        detail:
          '官方模式经 apps/server 的 /api/ai/chat 流式返回；也可在 AI/CHAT 窗口内配置兼容模型直连。聊天室仅保存在本机，未接云同步。',
        kinds: ['接口'],
        status: '部分完成'
      }
    ]
  },
  {
    module: '数据管理',
    priority: '中',
    features: [
      {
        name: '知识库拆分表整包备份',
        detail:
          '整包备份包含原始知识库快照；拆分后的知识库表（kb-split）暂未纳入备份与恢复。',
        kinds: ['数据', '业务逻辑'],
        status: '部分完成'
      }
    ]
  }
];

function MissingFeatures() {
  return (
    <section className="settings-group feature-list">
      {MISSING_FEATURES.map((group) => (
        <details className="feature-list__group" key={group.module} open={group.priority === '高'}>
          <summary className="feature-list__summary">
            <span className="feature-list__module">{group.module}</span>
            <span className="feature-list__priority" data-priority={group.priority}>
              {group.priority}优先级
            </span>
            <span className="feature-list__count">{group.features.length} 项</span>
          </summary>
          <ul className="feature-list__items">
            {group.features.map((feature) => (
              <li className="feature-item" key={feature.name}>
                <div className="feature-item__head">
                  <strong className="feature-item__name">{feature.name}</strong>
                  <span className="feature-item__status" data-status={feature.status}>
                    {feature.status}
                  </span>
                </div>
                <p className="feature-item__detail">{feature.detail}</p>
                <div className="feature-item__meta">
                  <span>所属模块：{group.module}</span>
                  <span>缺失类型：{feature.kinds.join(' / ')}</span>
                </div>
              </li>
            ))}
          </ul>
        </details>
      ))}
    </section>
  );
}

function SettingsBody({
  settings: initial,
  db,
  lang: initialLang,
  profile,
  sync,
  capability,
  onReload
}: {
  settings: AppSettings;
  db: DatabaseStatus;
  lang: string;
  profile: AccountProfile;
  sync: SyncStatus;
  capability: NotificationCapability;
  onReload: () => void;
}) {
  const { services } = useServices();
  const toast = useToast();
  const overlay = useOverlay();
  const sfx = useSfx();
  const fileRef = useRef<HTMLInputElement>(null);
  const [settings, setSettings] = useState(initial);
  const [lang, setLang] = useState(initialLang);
  const [name, setName] = useState(initial.profile.name);
  const [aiEndpoint, setAiEndpoint] = useState(initial.ai.endpoint);
  const [aiModel, setAiModel] = useState(initial.ai.model);
  const [busy, setBusy] = useState<'export' | 'import' | 'reset' | null>(null);

  async function update(patch: Partial<AppSettings>, message?: string) {
    const previous = settings;
    setSettings((current) => ({ ...current, ...patch }));
    const result = await services.storage.patchSettings(patch);
    if (!result.success) {
      setSettings(previous);
      toast(`保存失败：${result.error.message}`, 'error');
      return;
    }
    setSettings(result.data);
    if (patch.animation || patch.backgroundFx !== undefined) applyVisual(result.data);
    if (patch.sfx) sfx?.configure(result.data.sfx);
    if (patch.speech) services.speech.configure(result.data.speech);
    if (message) toast(message);
  }

  async function saveName() {
    const next = fallbackDisplayName(name);
    const result = await services.auth.rename(next);
    if (!result.success) {
      setName(settings.profile.name || DEFAULT_DISPLAY_NAME);
      toast(`保存失败：${result.error.message}`, 'error');
      return;
    }
    setName(result.data.displayName);
    setSettings((current) => ({
      ...current,
      profile: { name: result.data.displayName }
    }));
    toast('昵称已保存');
  }

  async function saveAiEndpoint() {
    const next = aiEndpoint.trim();
    if (next && !normalizeAiEndpoint(next)) {
      toast('代理地址必须是同源 /api/ 路径，例如 /api/ai/chat', 'error');
      return;
    }
    setAiEndpoint(next);
    await update(
      { ai: { ...settings.ai, endpoint: next, provider: 'openai-compatible' } },
      'AI 代理地址已保存'
    );
  }

  async function saveAiModel() {
    const next = aiModel.trim();
    setAiModel(next);
    await update({ ai: { ...settings.ai, model: next } }, '模型名称已保存');
  }

  function toggleAi(next: boolean) {
    if (next && !normalizeAiEndpoint(settings.ai.endpoint)) {
      toast('请先填写同源 /api 代理地址', 'error');
      return;
    }
    if (next && !settings.ai.model.trim()) {
      toast('请先填写模型名称', 'error');
      return;
    }
    void update(
      { ai: { ...settings.ai, enabled: next, provider: 'openai-compatible' } },
      next ? 'AI 解析已开启' : 'AI 解析已关闭'
    );
  }

  async function switchLang(next: string) {
    if (next === lang) return;
    try {
      unwrap(await services.library.setActiveLang(next));
      setLang(next);
      toast(`学习语言已切换为${next === 'en' ? '英语' : '日语'}`);
    } catch (err) {
      toast(err instanceof Error ? err.message : '切换失败', 'error');
    }
  }

  async function exportAll() {
    setBusy('export');
    try {
      const payload = unwrap(await services.storage.backup());
      const filename = `tapin-backup-${todayKey()}.json`;
      if (await exportTextFileNative(filename, payload.payload)) {
        toast('备份已导出，请在系统面板中保存');
        return;
      }
      const blob = new Blob([payload.payload], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      toast('备份已导出');
    } catch (err) {
      toast(err instanceof Error ? err.message : '导出失败', 'error');
    } finally {
      setBusy(null);
    }
  }

  function pickImport() {
    fileRef.current?.click();
  }

  async function importFile(file: File) {
    let text = '';
    try {
      text = await file.text();
    } catch {
      toast('读取文件失败', 'error');
      return;
    }

    async function runImport(mode: 'overwrite' | 'merge') {
      overlay.close();
      setBusy('import');
      try {
        const result = unwrap(await services.storage.restore(text, mode));
        toast(
          `${mode === 'merge' ? '已合并导入' : '已覆盖导入'}：${fmt(result.counts.events)} 条答题记录`
        );
        onReload();
      } catch (err) {
        toast(err instanceof Error ? err.message : '导入失败，原数据未变', 'error');
      } finally {
        setBusy(null);
      }
    }

    overlay.open(
      'settings-import',
      <div className="settings-confirm">
        <p>
          <strong>覆盖</strong>：清空当前进度、设置与词库后写入导入文件。
          <br />
          <strong>合并</strong>：按主键合并，同一词条保留较新的学习记录，答题记录去重追加。
          <br />
          校验失败时不会改动现有数据。
        </p>
        <div className="settings-confirm__actions">
          <Button variant="ghost" onClick={overlay.close}>
            取消
          </Button>
          <Button variant="danger" onClick={() => runImport('overwrite')}>
            覆盖导入
          </Button>
          <Button variant="primary" onClick={() => runImport('merge')}>
            合并导入
          </Button>
        </div>
      </div>,
      { title: '导入整包备份？' }
    );
  }

  function confirmReset() {
    overlay.open(
      'settings-reset',
      <div className="settings-confirm">
        <p>进度、会话、结算、答题记录与自定义词会清空；设置与学习计划保留。此操作无法恢复。</p>
        <div className="settings-confirm__actions">
          <Button variant="ghost" onClick={overlay.close}>
            取消
          </Button>
          <Button
            variant="danger"
            onClick={async () => {
              overlay.close();
              setBusy('reset');
              try {
                unwrap(await services.storage.reset());
                toast('学习数据已重置');
                onReload();
              } catch (err) {
                toast(err instanceof Error ? err.message : '重置失败', 'error');
              } finally {
                setBusy(null);
              }
            }}
          >
            重置
          </Button>
        </div>
      </div>,
      { title: '重置学习数据？' }
    );
  }

  /* 通知权限以平台能力为准：原生壳无法通过 Notification.permission 反映系统开关。 */
  const permission = capability.permission;
  const notifState = !settings.notif.enabled
    ? '已关闭'
    : permission === 'granted'
      ? capability.background
        ? '已授权 · 系统队列'
        : '已授权'
      : permission === 'denied'
        ? '系统通知被拒绝'
        : '站内模式';

  return (
    <>
      <SectionTitle>账号与资料</SectionTitle>
      <section className="settings-group">
        <Row label="昵称">
          <input
            className="settings-input"
            maxLength={ACCOUNT_NAME_MAX}
            value={name}
            aria-label="昵称"
            onChange={(event) => setName(event.target.value)}
            onBlur={saveName}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur();
            }}
          />
        </Row>
        <Row label="账号模式" hint={`本地标识 ${profile.id}`}>
          <span className="settings-value">本地档案</span>
        </Row>
        <Row label="登录 / 注册" hint="当前为本地模式，账号登录尚未启用">
          <span className="settings-value">未启用</span>
        </Row>
        <Row label="当前语言">
          <div className="settings-lang" role="group" aria-label="当前语言" data-active={lang === 'ja' ? 0 : 1}>
            <button
              type="button"
              className="settings-lang__btn"
              aria-pressed={lang === 'ja'}
              onClick={() => switchLang('ja')}
            >
              日本語
            </button>
            <button
              type="button"
              className="settings-lang__btn"
              aria-pressed={lang === 'en'}
              onClick={() => switchLang('en')}
            >
              English
            </button>
          </div>
        </Row>
      </section>

      <SectionTitle>跨设备同步</SectionTitle>
      <section className="settings-group">
        <Row label="同步状态" hint={sync.reason}>
          <span className="settings-value">{sync.configured ? '已连接' : '未配置'}</span>
        </Row>
        <Row label="待同步写入" hint="本地变更不会上传">
          <span className="settings-value">{sync.pendingWrites}</span>
        </Row>
        <Row label="上次同步">
          <span className="settings-value">{fmtSyncTime(sync.lastSyncAt)}</span>
        </Row>
        <p className="stat-note">
          当前没有可用的同步端点，应用不会伪造同步成功。跨设备迁移请使用「数据管理」中的整包导出与恢复；
          设置状态里的原始知识库快照会随整包备份，拆分后的知识库表暂未纳入。
        </p>
      </section>

      <SectionTitle>学习系统</SectionTitle>
      <section className="settings-group">
        <Row label="每日目标与周期" hint={`新词 ${settings.dailyNew} · 复习 ${settings.dailyReview}`}>
          <Link className="t-btn" data-variant="ghost" data-size="sm" to="/plan">
            打开
          </Link>
        </Row>
        <Row label="复习范围">
          <Link className="t-btn" data-variant="ghost" data-size="sm" to="/review">
            打开
          </Link>
        </Row>
        <SwitchRow
          label="EXTRA STAGE 挑战"
          hint="关闭后不再进入追加题结算"
          checked={settings.extraStageEnabled}
          onChange={(next) => update({ extraStageEnabled: next }, next ? '已开启 EXTRA STAGE' : '已关闭 EXTRA STAGE')}
        />
      </section>

      <SectionTitle>声音与音效</SectionTitle>
      <section className="settings-group">
        <SwitchRow
          label="音效"
          checked={settings.sfx.enabled}
          onChange={(next) => update({ sfx: { ...settings.sfx, enabled: next } })}
        />
        <SwitchRow
          label="连击音"
          checked={settings.sfx.combo}
          onChange={(next) => update({ sfx: { ...settings.sfx, combo: next } })}
        />
        <SwitchRow
          label="结算音"
          checked={settings.sfx.result}
          onChange={(next) => update({ sfx: { ...settings.sfx, result: next } })}
        />
        <SwitchRow
          label="触感反馈"
          checked={settings.sfx.haptic}
          onChange={(next) => update({ sfx: { ...settings.sfx, haptic: next } })}
        />
        <Row label="音量" hint={`${Math.round(settings.sfx.volume * 100)}%`}>
          <input
            className="settings-range"
            type="range"
            min={0}
            max={100}
            value={Math.round(settings.sfx.volume * 100)}
            aria-label="音量"
            style={{ '--sr': `${Math.round(settings.sfx.volume * 100)}%` } as CSSProperties}
            onChange={(event) =>
              setSettings((current) => ({
                ...current,
                sfx: { ...current.sfx, volume: Number(event.target.value) / 100 }
              }))
            }
            onPointerUp={(event) =>
              update({ sfx: { ...settings.sfx, volume: Number(event.currentTarget.value) / 100 } })
            }
            onKeyUp={(event) =>
              update({ sfx: { ...settings.sfx, volume: Number(event.currentTarget.value) / 100 } })
            }
          />
        </Row>
        <Row label="试听" hint="实时合成，无音频文件">
          <Button size="sm" variant="ghost" onClick={() => sfx?.play('combo', 3)}>
            播放
          </Button>
        </Row>
        <p className="stat-note">
          {sfx && !sfx.status().supported
            ? '当前环境不支持音频合成，音效已自动静音降级。'
            : '音效由本地实时合成；关闭音效或音量为 0 时不会播放。'}
        </p>
      </section>

      <SectionTitle>朗读语音</SectionTitle>
      <section className="settings-group">
        <Row label="发音口音" hint="英语单词、例句与情景训练共用">
          <div className="settings-lang" role="group" aria-label="发音口音" data-active={settings.speech.accent === 'us' ? 0 : 1}>
            <button
              type="button"
              className="settings-lang__btn"
              aria-pressed={settings.speech.accent === 'us'}
              onClick={() =>
                update({ speech: { ...settings.speech, accent: 'us' } }, '已切换为美音')
              }
            >
              美音
            </button>
            <button
              type="button"
              className="settings-lang__btn"
              aria-pressed={settings.speech.accent === 'uk'}
              onClick={() =>
                update({ speech: { ...settings.speech, accent: 'uk' } }, '已切换为英音')
              }
            >
              英音
            </button>
          </div>
        </Row>
        <Row label="朗读语速" hint={`${settings.speech.rate.toFixed(2)}×`}>
          <input
            className="settings-range"
            type="range"
            min={50}
            max={140}
            step={2}
            value={Math.round(settings.speech.rate * 100)}
            aria-label="朗读语速"
            style={
              {
                '--sr': `${(((Math.round(settings.speech.rate * 100) - 50) / 90) * 100).toFixed(2)}%`
              } as CSSProperties
            }
            onChange={(event) =>
              setSettings((current) => ({
                ...current,
                speech: {
                  ...current.speech,
                  rate: Number(event.target.value) / 100
                }
              }))
            }
            onPointerUp={(event) =>
              update({
                speech: { ...settings.speech, rate: Number(event.currentTarget.value) / 100 }
              })
            }
            onKeyUp={(event) =>
              update({
                speech: { ...settings.speech, rate: Number(event.currentTarget.value) / 100 }
              })
            }
          />
        </Row>
        <p className="stat-note">
          {(() => {
            const voice = services.speech.status();
            if (!voice.supported) return '当前环境不支持系统语音，朗读按钮会给出提示。';
            if (voice.voiceCount === 0) return '系统语音正在检测；首次朗读会按所选口音选择语音。';
            if (settings.speech.accent === 'uk' && !voice.english.uk) {
              return '当前设备未检测到英音语音，朗读会回退到其它英语语音。';
            }
            if (settings.speech.accent === 'us' && !voice.english.us) {
              return '当前设备未检测到美音语音，朗读会回退到其它英语语音。';
            }
            return '朗读使用系统语音，口音与语速即时生效；慢速可在朗读控件中临时开启。';
          })()}
        </p>
      </section>

      <SectionTitle>视觉与个性化</SectionTitle>
      <section className="settings-group">
        <Row label="动效强度">
          <div className="settings-lang" role="group" aria-label="动效强度" data-active={settings.animation === 'full' ? 0 : 1}>
            <button
              type="button"
              className="settings-lang__btn"
              aria-pressed={settings.animation === 'full'}
              onClick={() => update({ animation: 'full' }, '已切换为完整动效')}
            >
              完整
            </button>
            <button
              type="button"
              className="settings-lang__btn"
              aria-pressed={settings.animation === 'reduced'}
              onClick={() => update({ animation: 'reduced' }, '已切换为精简动效')}
            >
              精简
            </button>
          </div>
        </Row>
        <SwitchRow
          label="背景动效"
          checked={settings.backgroundFx}
          onChange={(next) => update({ backgroundFx: next })}
        />
      </section>

      <SectionTitle>通知</SectionTitle>
      <section className="settings-group">
        <SwitchRow
          label="通知栏快速学习"
          hint={
            capability.background
              ? '由系统通知队列在后台推送，可在通知栏直接作答'
              : '应用打开时前台调度；页面关闭后不会继续定时'
          }
          checked={settings.notif.enabled}
          onChange={(next) => update({ notif: { ...settings.notif, enabled: next } })}
        />
        <Row label="调度状态" hint={notifState}>
          <span className="settings-value">
            {settings.notif.nextAt
              ? new Date(settings.notif.nextAt).toLocaleTimeString('zh-CN', {
                  hour: '2-digit',
                  minute: '2-digit',
                  hour12: false
                })
              : '未排期'}
          </span>
        </Row>
        <Row label="推送间隔" hint={`${settings.notif.intervalMin} 分钟（${settings.notif.startHour}:00–${settings.notif.endHour}:00）`}>
          <Link className="t-btn" data-variant="ghost" data-size="sm" to="/notifications">
            管理
          </Link>
        </Row>
        <p className="stat-note">
          {capability.background
            ? 'Android 系统通知队列会在后台按设置推送；间隔、时段、免打扰与暂停在通知中心管理。'
            : '浏览器不支持页面关闭后的分钟级定时；系统通知仅在标签页隐藏且已授权时投递。间隔、时段、免打扰与暂停在通知中心管理。'}
        </p>
      </section>

      <SectionTitle>AI 解析</SectionTitle>
      <section className="settings-group">
        <SwitchRow
          label="启用 AI 解析"
          hint="仅调用同源 /api 代理；模型密钥只保存在服务端"
          checked={settings.ai.enabled}
          onChange={toggleAi}
        />
        <Row label="代理地址" hint="必须是同源 /api/ 路径，例如 /api/ai/chat">
          <input
            className="settings-input"
            value={aiEndpoint}
            aria-label="AI 代理地址"
            placeholder="/api/ai/chat"
            onChange={(event) => setAiEndpoint(event.target.value)}
            onBlur={() => void saveAiEndpoint()}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur();
            }}
          />
        </Row>
        <Row label="模型名称" hint="由代理服务端决定可用模型">
          <input
            className="settings-input"
            value={aiModel}
            aria-label="AI 模型名称"
            placeholder="例如 gpt-4o-mini"
            onChange={(event) => setAiModel(event.target.value)}
            onBlur={() => void saveAiModel()}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur();
            }}
          />
        </Row>
        <p className="stat-note">
          未配置或调用失败时，AI 解析会返回明确错误码，不会用本地假结果冒充模型输出。
          逐词解析仍会经过结构化校验（文本覆盖、空段、日语助词切分）。
        </p>
      </section>

      <SectionTitle>其他功能</SectionTitle>
      <section className="settings-group">
        <Row label="服务状态">
          <Link className="t-btn" data-variant="ghost" data-size="sm" to="/status">
            查看
          </Link>
        </Row>
        <Row label="关于 TAPIN" hint="本地优先 · 通知微学习">
          <span className="settings-value">v0.1.0</span>
        </Row>
      </section>

      <SectionTitle>数据管理</SectionTitle>
      <section className="settings-group">
        <Row label="本机进度" hint={`数据库 ${db.name} · 迁移${MIGRATION_LABEL[db.migrationStatus]}`}>
          <span className="settings-value">
            {fmt(db.counts.settlements)} 次结算
          </span>
        </Row>
        <Row label="答题记录" hint={`${fmt(db.counts.progress)} 条进度 · ${fmt(db.counts.events)} 条事件`}>
          <span className="settings-value">{fmt(db.counts.sessions)} 组会话</span>
        </Row>
        <Row label="导出整包">
          <Button size="sm" variant="ghost" loading={busy === 'export'} onClick={exportAll}>
            导出
          </Button>
        </Row>
        <Row label="导入整包">
          <Button size="sm" variant="ghost" loading={busy === 'import'} onClick={pickImport}>
            导入
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            hidden
            aria-label="选择备份文件"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) importFile(file);
            }}
          />
        </Row>
        <Row label="重置学习数据" hint="设置与计划保留">
          <Button size="sm" variant="danger" loading={busy === 'reset'} onClick={confirmReset}>
            重置
          </Button>
        </Row>
      </section>

      <SectionTitle>开发进度 / 功能缺失清单</SectionTitle>
      <MissingFeatures />
    </>
  );
}

/* embedded：嵌入桌面半屏抽出面板时使用——去掉页头，由面板提供标题与关闭按钮。 */
export function SettingsPage({ embedded = false }: { embedded?: boolean }) {
  const { services } = useServices();
  const { state, reload } = useAsync(async () => {
    const settings = unwrap(await services.storage.settings());
    const db = unwrap(await services.storage.database());
    const active = unwrap(await services.library.activeLang());
    const profile = unwrap(await services.auth.profile());
    const sync = unwrap(await services.sync.status());
    const capability = unwrap(await services.platform.capability());
    applyVisual(settings);
    return { settings, db, lang: active.lang, profile, sync, capability };
  });

  return (
    <PageShell
      skeleton="S1"
      className={embedded ? 't-page--embedded' : undefined}
      head={embedded ? undefined : <PageHead title="设置" back={<BackButton to="/profile" />} />}
    >
      <PageState state={state} onRetry={reload} loadingText="正在读取设置…">
        {(data) => (
          <SettingsBody
            key={`${data.settings.profile.name}:${data.db.counts.events}`}
            settings={data.settings}
            db={data.db}
            lang={data.lang}
            profile={data.profile}
            sync={data.sync}
            capability={data.capability}
            onReload={reload}
          />
        )}
      </PageState>
    </PageShell>
  );
}
