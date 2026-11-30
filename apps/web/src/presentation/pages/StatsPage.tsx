/* 统计页（P-13）：今日概览、词库分布、近 7 日、评级分布、题型正确率与历史结算。
 * 所有数字来自 stats.overview()，页面不重算评级或掌握度。
 */

import { useState } from 'react';
import { useServices } from '../../app/ServicesProvider';
import { unwrap } from '../../shared/api';
import type { StatsOverview } from '../../application/contracts/stats';
import { PageState } from '../components/PageState';
import {
  BackButton,
  ChipGroup,
  EmptyState,
  PageHead,
  SectionTitle
} from '../components/ui/primitives';
import { PageShell } from '../components/shell/AppShell';
import { useAsync } from '../hooks/useAsync';

const LANG_OPTIONS = [
  { id: 'ja', label: '日语' },
  { id: 'en', label: '英语' }
];

const KIND_LABEL: Record<string, string> = {
  new: '正式',
  review: '复习'
};

const fmt = (value: number): string => value.toLocaleString('zh-CN');

function GradeRow({ label, value, rate, tone }: { label: string; value: string; rate: number; tone?: string }) {
  return (
    <div className="rate-row" data-tone={tone}>
      <span className="rate-row__label">{label}</span>
      <span className="rate-row__track">
        <span className="rate-row__fill" style={{ width: `${Math.min(100, Math.max(0, rate))}%` }} />
      </span>
      <span className="rate-row__value">{value}</span>
    </div>
  );
}

function StatsBody({ data }: { data: StatsOverview }) {
  const weekMax = Math.max(1, ...data.week.map((day) => day.count));
  const gradeMax = Math.max(1, ...data.grades.map((row) => row.count));
  const gradeRows = data.grades.filter((row) => row.count > 0);

  return (
    <>
      <SectionTitle>今日</SectionTitle>
      <section className="stats-hero">
        <div className="stats-hero__cell">
          <span className="stats-hero__value">
            {data.today.accuracy}
            <i>%</i>
          </span>
          <span className="stats-hero__label">
            正式正确率 · {fmt(data.today.correct)} / {fmt(data.today.total)}
          </span>
        </div>
        <div className="stats-hero__cell stats-hero__cell--alt">
          <span className="stats-hero__value">
            {fmt(data.learningDays)}
            <i> 天</i>
          </span>
          <span className="stats-hero__label">累计学习 · {data.rank.name}</span>
        </div>
      </section>

      <section className="stat-grid stats-mini">
        <article className="stat">
          <p className="stat__label">已学词 / 总量</p>
          <p className="stat__value">
            {fmt(data.learnedCount)}
            <span className="stats-mini__sub"> / {fmt(data.totalWords)}</span>
          </p>
        </article>
        <article className="stat">
          <p className="stat__label">正式掌握</p>
          <p className="stat__value">{fmt(data.masteredCount)}</p>
        </article>
        <article className="stat">
          <p className="stat__label">今日新词答对</p>
          <p className="stat__value">{fmt(data.today.newWords)}</p>
        </article>
        <article className="stat">
          <p className="stat__label">今日复习答对</p>
          <p className="stat__value">{fmt(data.today.reviewWords)}</p>
        </article>
      </section>

      <SectionTitle>词库分布</SectionTitle>
      <section className="panel">
        {data.dicts.length ? (
          <div className="rate-list">
            {data.dicts.map((dict) => (
              <div className="rate-row" key={dict.id}>
                <span className="rate-row__label rate-row__label--wide">{dict.name}</span>
                <span className="rate-row__track">
                  <span
                    className="rate-row__fill"
                    style={{ width: `${dict.total ? Math.round((dict.learned / dict.total) * 100) : 0}%` }}
                  />
                </span>
                <span className="rate-row__value">
                  {fmt(dict.learned)}/{fmt(dict.total)}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState title="词库索引为空" hint="请确认本地词库已完整同步。" />
        )}
      </section>

      <SectionTitle>近 7 日</SectionTitle>
      <section className="panel">
        <div className="bar-chart" aria-label="近 7 日答题量">
          {data.week.map((day) => (
            <div className="bar-chart__col" key={day.key}>
              <span
                className="bar-chart__bar"
                data-today={day.today ? 'true' : undefined}
                style={{ height: `${Math.max(day.count ? 8 : 2, Math.round((day.count / weekMax) * 100))}%` }}
                title={`${day.key} · ${day.count} 题`}
              />
              <span className="bar-chart__label">{day.label}</span>
            </div>
          ))}
        </div>
        <p className="stat-note">
          峰值 {fmt(weekMax)} 题 · 今日 {fmt(data.week[data.week.length - 1]?.count ?? 0)} 题
        </p>
      </section>

      <SectionTitle>评级分布</SectionTitle>
      <section className="panel">
        {gradeRows.length ? (
          <div className="rate-list">
            {gradeRows.map((row) => (
              <GradeRow
                key={row.grade}
                label={row.grade}
                tone={row.tone}
                value={fmt(row.count)}
                rate={Math.round((row.count / gradeMax) * 100)}
              />
            ))}
          </div>
        ) : (
          <EmptyState title="还没有结算成绩" hint="完成一次学习后，这里会记录评级分布。" />
        )}
      </section>

      <SectionTitle>题型正确率</SectionTitle>
      <section className="panel">
        {data.types.length ? (
          <div className="rate-list">
            {data.types.map((row) => (
              <GradeRow
                key={row.type}
                label={row.label}
                value={`${row.accuracy}%`}
                rate={row.accuracy}
              />
            ))}
          </div>
        ) : (
          <EmptyState title="还没有答题记录" hint="答题后这里会出现分题型表现。" />
        )}
      </section>

      <SectionTitle>通知微学习</SectionTitle>
      <section className="panel">
        <div className="stat-grid stats-mini">
          <article className="stat">
            <p className="stat__label">今日推送</p>
            <p className="stat__value">{fmt(data.notif.todayPushed)}</p>
          </article>
          <article className="stat">
            <p className="stat__label">今日作答</p>
            <p className="stat__value">{fmt(data.notif.todayAnswered)}</p>
          </article>
          <article className="stat">
            <p className="stat__label">累计推送</p>
            <p className="stat__value">{fmt(data.notif.allPushed)}</p>
          </article>
          <article className="stat">
            <p className="stat__label">累计作答</p>
            <p className="stat__value">{fmt(data.notif.allAnswered)}</p>
          </article>
        </div>
        <div className="stat-lines">
          <div className="stat-line">
            <span>接触转化</span>
            <strong>
              {fmt(data.notif.contacted)} 词被通知触达，其中 {fmt(data.notif.converted)} 词进入正式学习 ·{' '}
              {data.notif.rate}%
            </strong>
          </div>
          <div className="stat-line">
            <span>转化正确率</span>
            <strong>{data.notif.accuracy}%（触达后正式作答口径）</strong>
          </div>
          <div className="stat-line">
            <span>连击记录</span>
            <strong>
              最高 {fmt(data.maxCombo)} · FULL COMBO {fmt(data.fullCombos)} 次 · EXTRA 通过{' '}
              {fmt(data.extraSuccess)} 次
            </strong>
          </div>
        </div>
        <p className="stat-note">以上为本地已记录的真实计数；通知微学习数据来源于真实调度与已授权的系统通知。</p>
      </section>

      <SectionTitle>历史结算</SectionTitle>
      <section className="panel">
        {data.settlements.length ? (
          <ul className="settle-list">
            {data.settlements.map((item) => (
              <li className="settle-row" key={item.id}>
                <span className="settle-row__grade" data-tone={item.tone}>
                  {item.grade}
                </span>
                <span className="settle-row__main">
                  <span className="settle-row__top">
                    {item.score.toFixed(1)}% · {KIND_LABEL[item.kind] ?? item.kind}
                    {item.fullCombo ? <span className="badge badge--brand">FULL COMBO</span> : null}
                  </span>
                  <span className="settle-row__meta">
                    {item.date} · 最高连击 {fmt(item.maxCombo)} · {fmt(item.totalCount)} 题
                  </span>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title="还没有结算记录" hint="完成一次正式学习后，这里会记录评级与连击。" />
        )}
      </section>
    </>
  );
}

export function StatsPage() {
  const { services } = useServices();
  const [lang, setLang] = useState('ja');
  const [switching, setSwitching] = useState(false);

  const { state, reload } = useAsync(async () => {
    const active = unwrap(await services.library.activeLang());
    setLang(active.lang);
    return unwrap(await services.stats.overview(active.lang));
  });

  async function switchLang(next: string) {
    if (next === lang || switching) return;
    setSwitching(true);
    try {
      unwrap(await services.library.setActiveLang(next));
      reload();
    } finally {
      setSwitching(false);
    }
  }

  return (
    <PageShell
      skeleton="S1"
      head={
        <PageHead
          title="统计"
          back={<BackButton to="/profile" />}
        />
      }
    >
      <ChipGroup
        ariaLabel="选择统计语言"
        options={LANG_OPTIONS}
        value={lang}
        onChange={switchLang}
      />

      <PageState state={state} onRetry={reload} loadingText="正在汇总学习数据…">
        {(data) => <StatsBody data={data} />}
      </PageState>
    </PageShell>
  );
}
