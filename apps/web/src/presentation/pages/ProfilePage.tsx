/* 我的（P-15）：昵称、段位 / EXP、连续天数、今日正确率、周趋势、入口与成就。
 * 全部数字来自 stats.profile()，页面不重算评级或掌握度。
 */

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useServices } from '../../app/ServicesProvider';
import { unwrap } from '../../shared/api';
import type { ProfileView } from '../../application/contracts/stats';
import { PageState } from '../components/PageState';
import {
  ChipGroup,
  ListRow,
  Meter,
  PageHead,
  SectionTitle
} from '../components/ui/primitives';
import { PageShell } from '../components/shell/AppShell';
import { useAsync } from '../hooks/useAsync';

const LANG_OPTIONS = [
  { id: 'ja', label: '日语' },
  { id: 'en', label: '英语' }
];

const fmt = (value: number): string => value.toLocaleString('zh-CN');

function gradeLine(grades: ProfileView['grades']): string {
  const parts = grades.filter((row) => row.count > 0).map((row) => `${row.grade} ×${row.count}`);
  return parts.length ? parts.join(' · ') : '尚无正式结算';
}

function ProfileBody({ data, background }: { data: ProfileView; background: boolean }) {
  const weekMax = Math.max(1, ...data.week.map((day) => day.count));
  const avatar = (data.name || 'T').slice(0, 1).toUpperCase();

  return (
    <>
      <section className="profile-head">
        <span className="profile-head__avatar" aria-hidden="true">
          {avatar}
        </span>
        <span className="profile-head__main">
          <span className="profile-head__name">{data.name}</span>
          <span className="profile-head__rank" data-color={data.rank.color}>
            {data.rank.name} · {fmt(data.exp)} EXP
          </span>
        </span>
        <Link className="profile-head__gear" to="/settings" aria-label="设置">
          <span aria-hidden="true">⚙</span>
        </Link>
      </section>

      <Meter
        value={Math.round(data.rank.pct * 100)}
        max={100}
        tone="pink"
        className="profile-exp"
        label={
          data.rank.nextAt === null
            ? '已达最高段位'
            : `距离下一段位 ${fmt(Math.max(0, data.rank.nextAt - data.exp))} EXP`
        }
      />

      <SectionTitle>统计</SectionTitle>
      <Link className="profile-stats profile-stats--link" to="/stats" aria-label="查看详细统计">
        <div className="profile-stats__hero">
          <span className="profile-stats__value">
            {data.todayAccuracy === null ? '—' : data.todayAccuracy}
          </span>
          <span className="profile-stats__label">
            今日正确率{data.todayTotal > 0 ? ` · ${fmt(data.todayTotal)} 题` : ''}
          </span>
        </div>
        <div className="profile-stats__nums">
          <div>
            <strong>{fmt(data.streak)}</strong>
            <span>连续天数</span>
          </div>
          <div>
            <strong>{fmt(data.learningDays)}</strong>
            <span>学习天数</span>
          </div>
          <div>
            <strong>{fmt(data.learnedCount)}</strong>
            <span>已学单词</span>
          </div>
          <div>
            <strong>{fmt(data.masteredCount)}</strong>
            <span>正式掌握</span>
          </div>
        </div>
        <div className="profile-week" aria-label="近 7 日学习量">
          {data.week.map((day) => (
            <div className="profile-week__col" key={day.key} data-active={day.count ? 'true' : undefined}>
              <span
                className="profile-week__bar"
                style={{ height: `${Math.max(6, Math.round((day.count / weekMax) * 100))}%` }}
                title={`${day.key} · ${day.count} 题`}
              />
              <span className="profile-week__label">{day.label}</span>
            </div>
          ))}
        </div>
        <p className="stat-note">{gradeLine(data.grades)}</p>
        <span className="profile-stats__more">查看详细统计 ›</span>
      </Link>

      <div className="profile-links">
        <ListRow href="/plan" title="学习计划" subtitle="默认词书 · 出词顺序 · 每日目标" trailing="›" />
        <ListRow href="/settings" title="设置" subtitle="资料 · 音效 · 视觉 · 数据" trailing="›" />
      </div>

      <SectionTitle>通知微学习</SectionTitle>
      <section className="panel">
        <p className="panel__note">
          {background ? '由系统通知后台投递' : '由前台调度器投递'}
        </p>
        <p className="profile-notif-hint">
          通知授权、间隔与数据入口位于{' '}
          <Link className="t-link" to="/notifications">
            通知微学习
          </Link>{' '}
          与{' '}
          <Link className="t-link" to="/settings">
            设置
          </Link>
          。
        </p>
      </section>

      <SectionTitle>成就</SectionTitle>
      <section className="achievement-grid">
        {data.achievements.map((item) => (
          <div
            className="achievement"
            key={item.id}
            data-unlocked={item.unlocked ? 'true' : undefined}
            title={item.desc}
          >
            <span className="achievement__icon" aria-hidden="true">
              {item.icon}
            </span>
            <span className="achievement__name">{item.name}</span>
          </div>
        ))}
      </section>
    </>
  );
}

/* embedded：嵌入桌面半屏抽出面板时使用——去掉页头，由面板提供标题与关闭按钮。 */
export function ProfilePage({ embedded = false }: { embedded?: boolean }) {
  const { services } = useServices();
  const [lang, setLang] = useState('ja');
  const [switching, setSwitching] = useState(false);

  const { state, reload } = useAsync(async () => {
    const active = unwrap(await services.library.activeLang());
    setLang(active.lang);
    const profile = unwrap(await services.stats.profile(active.lang));
    const capability = unwrap(await services.platform.capability());
    return { profile, background: capability.background };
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
      className={embedded ? 't-page--embedded' : undefined}
      head={embedded ? undefined : <PageHead title="我的" />}
    >
      <ChipGroup
        ariaLabel="选择学习语言"
        options={LANG_OPTIONS}
        value={lang}
        onChange={switchLang}
      />

      <PageState state={state} onRetry={reload} loadingText="正在读取个人档案…">
        {(data) => <ProfileBody data={data.profile} background={data.background} />}
      </PageState>
    </PageShell>
  );
}
