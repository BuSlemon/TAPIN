/* 学习计划（P-14）：每日目标、周期、学习日、默认词书、出词顺序与完成记录。
 * 保存只写 Dexie 计划配置；已完成的学习记录与结算不会被覆盖。
 */

import { useEffect, useRef, useState } from 'react';
import { useServices } from '../../app/ServicesProvider';
import { unwrap } from '../../shared/api';
import type { PlanSettings, PlanView } from '../../application/contracts/plan';
import { PageState } from '../components/PageState';
import { useOverlay, useToast } from '../components/overlays/OverlayHost';
import {
  BackButton,
  Button,
  ChipGroup,
  Meter,
  PageHead,
  SectionTitle
} from '../components/ui/primitives';
import { PageShell } from '../components/shell/AppShell';
import { useAsync } from '../hooks/useAsync';

const DAY_NAMES = ['日', '一', '二', '三', '四', '五', '六'];

const LANG_OPTIONS = [
  { id: 'ja', label: '日语' },
  { id: 'en', label: '英语' }
];

const fmt = (value: number): string => value.toLocaleString('zh-CN');

function Stepper({
  label,
  value,
  min,
  max,
  onChange
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (next: number) => void;
}) {
  return (
    <div className="plan-row">
      <span>{label}</span>
      <span className="plan-stepper">
        <button
          type="button"
          aria-label={`减少${label}`}
          disabled={value <= min}
          onClick={() => onChange(Math.max(min, value - 1))}
        >
          −
        </button>
        <b>{value}</b>
        <button
          type="button"
          aria-label={`增加${label}`}
          disabled={value >= max}
          onClick={() => onChange(Math.min(max, value + 1))}
        >
          ＋
        </button>
      </span>
    </div>
  );
}

/** 判断可编辑的草稿字段是否与基准一致（paused 只读，不计入未保存改动）。 */
function sameEditablePlan(a: PlanSettings, b: PlanSettings): boolean {
  return (
    a.dictId === b.dictId &&
    a.order === b.order &&
    a.dailyNew === b.dailyNew &&
    a.dailyReview === b.dailyReview &&
    a.startDate === b.startDate &&
    a.endDate === b.endDate &&
    a.weekdays.length === b.weekdays.length &&
    a.weekdays.every((day, index) => day === b.weekdays[index])
  );
}

function PlanBoard({
  data,
  onRefresh,
  draftCacheRef
}: {
  data: PlanView;
  onRefresh: () => void;
  /** 页面级草稿缓存：同一语言刷新重建后恢复未保存的编辑。 */
  draftCacheRef: {
    current: { lang: string; draft: PlanSettings; base: PlanSettings } | null;
  };
}) {
  const { services } = useServices();
  const toast = useToast();
  const overlay = useOverlay();
  const cachedEntry = draftCacheRef.current;
  /* 只有草稿确实有未保存改动时才恢复；否则跟随服务端刷新。 */
  const restoreDraft = Boolean(
    cachedEntry &&
      cachedEntry.lang === data.lang &&
      !sameEditablePlan(cachedEntry.draft, cachedEntry.base)
  );
  const [draft, setDraft] = useState<PlanSettings>(() => {
    if (restoreDraft && cachedEntry) {
      /* paused 只读，始终以服务端为准。 */
      return { ...cachedEntry.draft, paused: data.plan.paused };
    }
    return data.plan;
  });
  /** 未保存草稿的基准值：恢复时沿用旧基准，否则以当前服务端计划为基准。 */
  const baseRef = useRef<PlanSettings>(
    restoreDraft && cachedEntry ? cachedEntry.base : data.plan
  );
  const [busy, setBusy] = useState<'save' | 'pause' | 'reset' | null>(null);

  /* 把草稿同步到页面级缓存；语言切换时由外层清除，避免串用旧语言草稿。 */
  useEffect(() => {
    draftCacheRef.current = { lang: data.lang, draft, base: baseRef.current };
  }, [data.lang, draft, draftCacheRef]);

  function patch(next: Partial<PlanSettings>) {
    setDraft((current) => ({ ...current, ...next }));
  }

  function toggleDay(day: number) {
    const active = draft.weekdays.includes(day);
    if (active && draft.weekdays.length === 1) {
      toast('至少保留一个学习日', 'error');
      return;
    }
    patch({
      weekdays: active
        ? draft.weekdays.filter((value) => value !== day)
        : [...draft.weekdays, day].sort((a, b) => a - b)
    });
  }

  function openDictPicker() {
    overlay.open(
      'plan-dict',
      <div className="plan-pick">
        {data.dicts.map((dict) => {
          const disabled = dict.total <= 0;
          return (
            <button
              key={dict.id}
              type="button"
              className="t-row"
              data-selected={dict.id === draft.dictId ? 'true' : undefined}
              disabled={disabled}
              onClick={() => {
                patch({ dictId: dict.id });
                overlay.close();
              }}
            >
              <span className="t-row__body">
                <span className="t-row__title">{dict.name}</span>
                <span className="t-row__subtitle">
                  {disabled ? '词表筹备中' : `${fmt(dict.total)} 词`}
                </span>
              </span>
              {dict.id === draft.dictId ? <span className="t-row__trailing">✓</span> : null}
            </button>
          );
        })}
      </div>,
      { title: '选择默认词书' }
    );
  }

  async function save() {
    setBusy('save');
    try {
      const result = await services.plan.save(data.lang, {
        dictId: draft.dictId,
        order: draft.order,
        dailyNew: draft.dailyNew,
        dailyReview: draft.dailyReview,
        startDate: draft.startDate,
        endDate: draft.endDate,
        weekdays: draft.weekdays
      });
      unwrap(result);
      /* 保存成功后才对齐全局当前语言；保存失败不得先切语言。 */
      unwrap(await services.library.setActiveLang(data.lang));
      /* 草稿已落库，刷新后以服务端计划为准。 */
      draftCacheRef.current = null;
      toast('计划已保存，下次开始学习生效');
      onRefresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : '保存失败', 'error');
    } finally {
      setBusy(null);
    }
  }

  async function togglePause() {
    setBusy('pause');
    try {
      unwrap(await services.plan.setPaused(data.lang, !draft.paused));
      toast(draft.paused ? '计划已恢复，今日目标立即生效' : '计划已暂停，今日目标不计入本周达标');
      onRefresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : '操作失败', 'error');
    } finally {
      setBusy(null);
    }
  }

  function confirmReset() {
    overlay.open(
      'plan-reset',
      <div className="plan-confirm">
        <p>每日目标、周期与学习日会恢复默认；已有学习记录和结算不会被删除。</p>
        <div className="plan-confirm__actions">
          <Button variant="ghost" onClick={overlay.close}>
            取消
          </Button>
          <Button
            variant="danger"
            onClick={async () => {
              overlay.close();
              setBusy('reset');
              try {
                unwrap(await services.plan.reset(data.lang));
                /* 重置是明确操作，丢弃草稿缓存，展示重置后的计划。 */
                draftCacheRef.current = null;
                toast('计划已重置');
                onRefresh();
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
      { title: '重置计划设置？' }
    );
  }

  const dictName = data.dicts.find((dict) => dict.id === draft.dictId)?.name ?? draft.dictId;
  /* 预计用时沿用旧应用口径：新词 20 秒、复习 12 秒。 */
  const estimate = Math.max(1, Math.round((draft.dailyNew * 20 + draft.dailyReview * 12) / 60));
  const recommend = data.recommendation;
  const forecast = recommend.forecast;

  function applyForecast() {
    if (!recommend.primary) {
      toast('当前没有可采用的推荐', 'error');
      return;
    }
    patch({
      dailyNew: Math.min(100, Math.max(1, forecast.newCount)),
      dailyReview: Math.min(100, Math.max(0, forecast.reviewCount))
    });
    toast('已填入今日目标，确认后点击保存计划');
  }

  return (
    <>
      <section className={draft.paused ? 'plan-hero plan-hero--paused' : 'plan-hero'}>
        <div className="plan-hero__main">
          {draft.paused ? (
            <>
              <b>计划已暂停</b>
              <span>今日已学 {fmt(data.today.done)} 题</span>
            </>
          ) : (
            <>
              <b>
                今日 {fmt(data.today.done)} / {fmt(data.today.target)}
              </b>
              <span>完成 {data.today.pct}%</span>
            </>
          )}
        </div>
        {draft.paused ? null : (
          <Meter
            value={Math.min(data.today.done, data.today.target)}
            max={Math.max(data.today.target, 1)}
            tone="lemon"
            className="plan-hero__meter"
          />
        )}
        <p className="plan-hero__meta">
          本周达标 <b>{data.week.hit} / {data.week.target}</b> 天
          {draft.paused ? ' · 暂停中' : ''}
        </p>
      </section>

      <div className="plan-layout">
        <div className="plan-main">
          <SectionTitle>每日目标</SectionTitle>
      <section className="panel plan-card">
        <Stepper
          label="新词"
          value={draft.dailyNew}
          min={1}
          max={100}
          onChange={(next) => patch({ dailyNew: next })}
        />
        <Stepper
          label="复习"
          value={draft.dailyReview}
          min={0}
          max={100}
          onChange={(next) => patch({ dailyReview: next })}
        />
        <div className="plan-row">
          <span>预计用时</span>
          <b>{estimate} 分钟</b>
        </div>
      </section>

      <SectionTitle>学习周期</SectionTitle>
      <section className="panel plan-card">
        <label className="plan-row">
          <span>开始日期</span>
          <input
            className="plan-date"
            type="date"
            value={draft.startDate}
            onChange={(event) => patch({ startDate: event.target.value })}
          />
        </label>
        <label className="plan-row">
          <span>结束日期</span>
          <input
            className="plan-date"
            type="date"
            value={draft.endDate}
            onChange={(event) => patch({ endDate: event.target.value })}
          />
        </label>
        <div className="plan-days-label">每周学习日</div>
        <div className="plan-days">
          {DAY_NAMES.map((name, index) => (
            <button
              key={name}
              type="button"
              className="plan-day"
              aria-pressed={draft.weekdays.includes(index)}
              onClick={() => toggleDay(index)}
            >
              {name}
            </button>
          ))}
        </div>
      </section>

      <SectionTitle>学习安排</SectionTitle>
      <section className="panel plan-card">
        <div className="plan-row">
          <span>默认词书</span>
          <button type="button" className="plan-pick-btn" onClick={openDictPicker}>
            {dictName}
          </button>
        </div>
        <div className="plan-row plan-row--col">
          <span>出词顺序</span>
          <div className="plan-modes">
            <button
              type="button"
              className="plan-mode"
              aria-pressed={draft.order === 'sequential'}
              onClick={() => patch({ order: 'sequential' })}
            >
              顺序模式
            </button>
            <button
              type="button"
              className="plan-mode"
              aria-pressed={draft.order === 'random'}
              onClick={() => patch({ order: 'random' })}
            >
              随机模式
            </button>
          </div>
        </div>
      </section>

      <SectionTitle>完成记录</SectionTitle>
      <section className="panel">
        {data.recent.length ? (
          <ul className="plan-records">
            {data.recent.map((item) => (
              <li className="plan-record" key={item.id}>
                <b>{item.date.slice(5)}</b>
                <span>
                  {fmt(item.totalCount)} 题 · 正确 {item.accuracy}%
                </span>
                <em data-tone={item.tone}>{item.grade}</em>
              </li>
            ))}
          </ul>
        ) : (
          <p className="stat-note">还没有结算记录，完成一次学习后会显示在这里。</p>
        )}
      </section>

        </div>

        <aside className="plan-aside">
          <SectionTitle>今日推荐</SectionTitle>
          <section className="panel plan-card">
            {recommend.primary ? (
              <>
                <div className="plan-row">
                  <span>建议总量</span>
                  <b>
                    {fmt(forecast.total)} 词 · 约 {forecast.eta} 分钟
                  </b>
                </div>
                <div className="plan-row">
                  <span>新词 / 复习 / 错词</span>
                  <b>
                    {fmt(forecast.newCount)} / {fmt(forecast.reviewCount)} / {fmt(forecast.wrongCount)}
                  </b>
                </div>
                <p className="stat-note">{forecast.basis.join('；')}</p>
                <div className="plan-row plan-row--col">
                  <span>主推荐</span>
                  <b>
                    {recommend.primary.title} · {fmt(recommend.primary.count)} 词 · 约{' '}
                    {recommend.primary.eta} 分钟 · {recommend.primary.difficulty}
                  </b>
                </div>
                <p className="stat-note">
                  {recommend.primary.reason}
                  {recommend.primary.why ? `；${recommend.primary.why}` : ''}
                </p>
                {recommend.alternates.length ? (
                  <div className="plan-row plan-row--col">
                    <span>替代方案</span>
                    <span>
                      {recommend.alternates
                        .map((item) => `${item.title} ${fmt(item.count)} 词`)
                        .join(' · ')}
                    </span>
                  </div>
                ) : null}
                <Button variant="ghost" block onClick={applyForecast}>
                  采用建议数量
                </Button>
              </>
            ) : (
              <p className="stat-note">
                暂无可用推荐：当前词书还没有可学习的词条，或词库尚未加载完成。
              </p>
            )}
          </section>

          <div className="plan-actions">
        <Button variant="primary" block loading={busy === 'save'} onClick={save}>
          保存计划
        </Button>
        <Button variant="ghost" block loading={busy === 'pause'} onClick={togglePause}>
          {draft.paused ? '恢复计划' : '暂停计划'}
        </Button>
        <Button variant="ghost" block loading={busy === 'reset'} onClick={confirmReset}>
          重置计划设置
        </Button>
      </div>

          <p className="stat-note">
            保存后影响下一次开始学习；周期与学习日用于计划进度统计，不阻止手动学习，也不覆盖已完成记录。
          </p>
        </aside>
      </div>
    </>
  );
}

export function PlanPage({ embedded = false }: { embedded?: boolean }) {
  const { services } = useServices();
  const toast = useToast();
  const [lang, setLang] = useState<string | null>(null);
  const [switching, setSwitching] = useState(false);
  /** 跨 reload 保留草稿；切换语言时必须清空，确保重置为新语言计划。 */
  const draftCacheRef = useRef<{
    lang: string;
    draft: PlanSettings;
    base: PlanSettings;
  } | null>(null);
  const { state, reload } = useAsync(async () => {
    const active = unwrap(await services.library.activeLang());
    setLang(active.lang);
    return unwrap(await services.plan.view(active.lang));
  });

  const activeLang = lang ?? (state.status === 'ready' ? state.data.lang : null);

  async function switchLang(next: string) {
    if (next === activeLang || switching) return;
    setSwitching(true);
    try {
      unwrap(await services.library.setActiveLang(next));
      draftCacheRef.current = null;
      setLang(next);
      reload();
    } catch (err) {
      toast(err instanceof Error ? err.message : '切换语言失败', 'error');
    } finally {
      setSwitching(false);
    }
  }

  return (
    <PageShell
      skeleton="S1"
      head={embedded ? undefined : <PageHead title="学习计划" back={<BackButton to="/profile" />} />}
    >
      <ChipGroup
        options={LANG_OPTIONS}
        value={activeLang}
        onChange={switchLang}
        ariaLabel="选择学习语言"
      />
      <PageState state={state} onRetry={reload} loadingText="正在读取计划…">
        {(data) => (
          <PlanBoard
            key={`${data.lang}:${JSON.stringify(data.plan)}`}
            data={data}
            onRefresh={reload}
            draftCacheRef={draftCacheRef}
          />
        )}
      </PageState>
    </PageShell>
  );
}
