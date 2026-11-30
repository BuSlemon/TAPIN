/* 学习计划本地适配器。
 * 计划写入 Dexie state.plans；完成记录来自 settlements，历史不会被覆盖。
 * 默认词书/每日目标与旧 applySettings、Store.plan 口径一致。
 */

import { fail, ok, type ApiResponse } from '../../shared/api';
import type {
  PlanDictOption,
  PlanRecommendation,
  PlanRecommendProposal,
  PlanRecordRow,
  PlanSaveInput,
  PlanService,
  PlanSettings,
  PlanView,
  PlanWeekDay
} from '../../application/contracts/plan';
import type { ServiceHealth } from '../../application/contracts/health';
import { toneFor } from '@tapin/core/scoring';
import {
  recommendMain,
  type RecommendEvent,
  type RecommendProgress,
  type RecommendSession,
  type RecommendSource
} from '@tapin/core/schedule/recommend';
import { getLegacyWF } from '../legacy/types';
import { guardAsync, num, text } from './guard';
import { getTapinDatabase } from './db/database';
import { ensureLocalDatabase } from './db/ready';
import { listProgress } from './db/progress-repository';
import { getPlan, getState, setState, STATE_KEYS, type PlanRecord } from './db/state-repository';
import { createLocalLibraryService } from './library';
import { createLocalStorageService } from './storage';

const MODULE = 'plan';
const DAY = 86_400_000;
const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6];
const FORMAL_SOURCES = new Set(['app_formal', 'app_review', 'ai_training']);

function dayKey(at: number): string {
  const date = new Date(at || Date.now());
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  const parsed = num(value, fallback);
  return Math.min(max, Math.max(min, Math.round(parsed)));
}

function isDateKey(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function defaultPlan(dictId: string): PlanSettings {
  const now = Date.now();
  return {
    dictId,
    order: 'sequential',
    dailyNew: 10,
    dailyReview: 5,
    startDate: dayKey(now),
    endDate: dayKey(now + 90 * DAY),
    weekdays: WEEKDAYS.slice(),
    paused: false
  };
}

function normalizePlan(raw: PlanRecord | null, lang: string, dicts: PlanDictOption[]): PlanSettings {
  const fallbackId = dicts[0]?.id ?? (lang === 'en' ? 'cefr-b1' : 'jlpt-n5');
  const defaults = defaultPlan(fallbackId);
  const savedId = text(raw?.dictId);
  const validId = dicts.some((dict) => dict.id === savedId) ? savedId : fallbackId;
  const weekdays = Array.isArray(raw?.weekdays)
    ? raw!.weekdays.map((value) => num(value, -1)).filter((value) => value >= 0 && value <= 6)
    : [];
  return {
    dictId: validId,
    order: raw?.order === 'random' ? 'random' : 'sequential',
    dailyNew: clamp(raw?.dailyNew, 1, 100, defaults.dailyNew),
    dailyReview: clamp(raw?.dailyReview, 0, 100, defaults.dailyReview),
    startDate: isDateKey(text(raw?.startDate)) ? text(raw?.startDate) : defaults.startDate,
    endDate: isDateKey(text(raw?.endDate)) ? text(raw?.endDate) : defaults.endDate,
    weekdays: weekdays.length ? Array.from(new Set(weekdays)).sort() : WEEKDAYS.slice(),
    paused: raw?.paused === true
  };
}

function weekDays(
  events: Array<Record<string, unknown>>,
  plan: PlanSettings,
  now: number
): { days: PlanWeekDay[]; target: number; hit: number } {
  const days: PlanWeekDay[] = [];
  const map = new Map<string, PlanWeekDay>();
  for (let offset = 6; offset >= 0; offset -= 1) {
    const date = new Date(now - offset * DAY);
    date.setHours(0, 0, 0, 0);
    const row: PlanWeekDay = {
      key: dayKey(date.getTime()),
      dow: date.getDay(),
      total: 0,
      correct: 0
    };
    days.push(row);
    map.set(row.key, row);
  }
  events.forEach((event) => {
    if (!FORMAL_SOURCES.has(text(event.source))) return;
    const row = map.get(dayKey(num(event.at)));
    if (!row) return;
    if (!event.skipped) row.total += 1;
    if (event.correct === true) row.correct += 1;
  });

  let target = days.filter((day) => plan.weekdays.includes(day.dow)).length;
  const hit = days.filter((day) => plan.weekdays.includes(day.dow) && day.total > 0).length;
  if (plan.paused) {
    const today = days[days.length - 1];
    if (today && plan.weekdays.includes(today.dow) && today.total === 0) {
      target = Math.max(0, target - 1);
    }
  }
  return { days, target, hit };
}

async function readDicts(lang: string): Promise<PlanDictOption[]> {
  const result = await createLocalLibraryService().dicts(lang);
  if (!result.success) throw new Error(result.error.message);
  return result.data.map((card) => ({ id: card.id, name: card.name, total: card.total }));
}

function toProposal(item: {
  id: string;
  title: string;
  reason: string;
  why: string;
  count: number;
  eta: number;
  difficulty: string;
  comp: { new: number; review: number; wrong: number };
}): PlanRecommendProposal {
  return {
    id: item.id,
    title: item.title,
    reason: item.reason,
    why: item.why,
    count: item.count,
    eta: item.eta,
    difficulty: item.difficulty,
    comp: item.comp
  };
}

/** 六维推荐：进度取自 Dexie，词条与词书取自旧运行时的静态数据。 */
async function buildRecommendation(
  lang: 'ja' | 'en',
  plan: PlanSettings,
  events: Array<Record<string, unknown>>,
  sessions: Array<Record<string, unknown>>
): Promise<PlanRecommendation> {
  const db = getTapinDatabase();
  const [progress, interest, freeStats, recLog] = await Promise.all([
    listProgress(db, lang),
    getState<Record<string, Record<string, number>>>(db, STATE_KEYS.interest),
    getState<{ pauses?: number; adds?: number; cuts?: number }>(db, STATE_KEYS.freeStats),
    getState<Array<{ lang?: string; type?: string; at?: number }>>(db, STATE_KEYS.recLog)
  ]);
  const wn = getLegacyWF();
  const progMap = new Map(progress.map((item) => [item.wordId, item]));
  const source: RecommendSource = {
    lang,
    now: Date.now(),
    plan: { dictId: plan.dictId },
    progress: progress as unknown as RecommendProgress[],
    events: events as unknown as RecommendEvent[],
    sessions: sessions as unknown as RecommendSession[],
    interest: (interest && interest[lang]) || {},
    freeStats: freeStats || {},
    recLog: recLog || [],
    dicts: (wn.DICTS || []).map((meta) => ({
      id: text(meta.id),
      name: text(meta.name),
      lang: text(meta.lang),
      kind: text(meta.kind),
      desc: text(meta.desc)
    })),
    wordOf: (id) => wn.Store.word(id),
    wordsOfDict: (dictId) => wn.Store.wordsOfDict(dictId),
    progOf: (wordId) => progMap.get(wordId) ?? null,
    dictOf: (dictId) => wn.Store.dict(dictId),
    ttsAvailable: wn.Audio ? wn.Audio.ttsAvailable(lang) : false
  };
  const main = recommendMain(source);
  return {
    mood: main.mood,
    forecast: {
      total: main.forecast.total,
      newCount: main.forecast.newCount,
      reviewCount: main.forecast.reviewCount,
      wrongCount: main.forecast.wrongCount,
      eta: main.forecast.eta,
      basis: main.forecast.basis
    },
    primary: main.primary ? toProposal(main.primary) : null,
    alternates: main.alternates.map(toProposal)
  };
}

async function buildView(
  lang: 'ja' | 'en',
  plan: PlanSettings,
  dicts: PlanDictOption[]
): Promise<PlanView> {
  const db = getTapinDatabase();
  await ensureLocalDatabase();
  const events = (await db.events.where('lang').equals(lang).toArray()) as unknown as Array<
    Record<string, unknown>
  >;
  const settlements = (await db.settlements.where('lang').equals(lang).toArray()) as unknown as Array<
    Record<string, unknown>
  >;
  const sessions = (await db.sessions.where('lang').equals(lang).toArray()) as unknown as Array<
    Record<string, unknown>
  >;

  const now = Date.now();
  const todayKey = dayKey(now);
  const done = events.filter(
    (event) =>
      FORMAL_SOURCES.has(text(event.source)) &&
      !event.skipped &&
      dayKey(num(event.at)) === todayKey
  ).length;
  const target = plan.dailyNew + plan.dailyReview;

  const recent: PlanRecordRow[] = settlements
    .filter((item) => item.settled === true)
    .sort((a, b) => num(b.createdAt) - num(a.createdAt))
    .slice(0, 5)
    .map((item) => {
      const totalCount = num(item.totalCount);
      const correctCount = num(item.correctCount);
      const grade = text(item.finalGrade) || 'D';
      return {
        id: text(item.id),
        date: text(item.date),
        totalCount,
        correctCount,
        accuracy: totalCount ? Math.round((correctCount / totalCount) * 100) : 0,
        grade,
        tone: toneFor(grade)
      };
    });

  return {
    lang,
    plan,
    dicts,
    today: {
      done,
      target,
      pct: target ? Math.min(100, Math.round((done / target) * 100)) : 0,
      paused: plan.paused
    },
    week: weekDays(events, plan, now),
    recent,
    recommendation: await buildRecommendation(lang, plan, events, sessions)
  };
}

async function writePlan(
  lang: 'ja' | 'en',
  patch: Partial<PlanSettings> & Record<string, unknown>
): Promise<void> {
  const db = getTapinDatabase();
  await ensureLocalDatabase();
  const plans = (await getState<Record<string, PlanRecord>>(db, STATE_KEYS.plans)) ?? {};
  const current = plans[lang] ?? ({ lang, dictId: '' } as PlanRecord);
  plans[lang] = { ...current, ...patch, lang, updatedAt: Date.now() } as PlanRecord;
  await setState(db, STATE_KEYS.plans, plans);
}

function toLang(lang: string): 'ja' | 'en' | null {
  if (lang === 'ja' || lang === 'en') return lang;
  return null;
}

export function createLocalPlanService(): PlanService {
  return {
    name: 'plan',

    view(lang: string): Promise<ApiResponse<PlanView>> {
      return guardAsync(MODULE, async () => {
        const target = toLang(lang);
        if (!target) return fail(MODULE, 'PLAN_LANG_INVALID', `不支持的语言：${lang}`);
        const dicts = await readDicts(target);
        const saved = await getPlan(getTapinDatabase(), target);
        const plan = normalizePlan(saved, target, dicts);
        return ok(MODULE, await buildView(target, plan, dicts));
      });
    },

    save(lang: string, input: PlanSaveInput): Promise<ApiResponse<PlanView>> {
      return guardAsync(MODULE, async () => {
        const target = toLang(lang);
        if (!target) return fail(MODULE, 'PLAN_LANG_INVALID', `不支持的语言：${lang}`);
        const dicts = await readDicts(target);
        if (!isDateKey(input.startDate) || !isDateKey(input.endDate)) {
          return fail(MODULE, 'PLAN_DATE_INVALID', '请填写有效的开始与结束日期');
        }
        if (input.endDate < input.startDate) {
          return fail(MODULE, 'PLAN_DATE_INVALID', '结束日期不能早于开始日期');
        }
        const weekdays = Array.from(
          new Set((input.weekdays ?? []).filter((value) => value >= 0 && value <= 6))
        ).sort();
        if (!weekdays.length) {
          return fail(MODULE, 'PLAN_WEEKDAYS_INVALID', '至少选择一个学习日');
        }
        const dict = dicts.find((item) => item.id === input.dictId);
        if (!dict || dict.total <= 0) {
          return fail(MODULE, 'PLAN_DICT_EMPTY', '该词书词表筹备中，请另选一本');
        }

        const plan: PlanSettings = {
          dictId: dict.id,
          order: input.order === 'random' ? 'random' : 'sequential',
          dailyNew: clamp(input.dailyNew, 1, 100, 10),
          dailyReview: clamp(input.dailyReview, 0, 100, 5),
          startDate: input.startDate,
          endDate: input.endDate,
          weekdays,
          paused: false
        };
        /* 旧应用 savePlan 会把目标同步到设置；新应用保持同一口径，避免设置页显示过期值。 */
        const synced = await createLocalStorageService().patchSettings({
          dailyNew: plan.dailyNew,
          dailyReview: plan.dailyReview,
          order: plan.order
        });
        if (!synced.success) {
          return fail(MODULE, 'PLAN_SETTINGS_SYNC_FAILED', `计划设置同步失败：${synced.error.message}`);
        }
        const current = await getPlan(getTapinDatabase(), target);
        await writePlan(target, { ...plan, paused: current?.paused === true });
        return ok(MODULE, await buildView(target, { ...plan, paused: current?.paused === true }, dicts));
      });
    },

    setDict(lang: string, dictId: string): Promise<ApiResponse<PlanView>> {
      return guardAsync(MODULE, async () => {
        const target = toLang(lang);
        if (!target) return fail(MODULE, 'PLAN_LANG_INVALID', `不支持的语言：${lang}`);
        const dicts = await readDicts(target);
        const dict = dicts.find((item) => item.id === dictId);
        if (!dict) {
          return fail(MODULE, 'PLAN_DICT_NOT_FOUND', '未找到该词书，请刷新词表后重试');
        }
        if (dict.total <= 0) {
          return fail(MODULE, 'PLAN_DICT_EMPTY', '该词书词表筹备中，请另选一本');
        }

        const saved = await getPlan(getTapinDatabase(), target);
        const plan: PlanSettings = { ...normalizePlan(saved, target, dicts), dictId: dict.id };
        /* 只合并词书与更新时间，避免覆盖用户已有的目标、周期与暂停状态。 */
        await writePlan(target, { dictId: dict.id });
        return ok(MODULE, await buildView(target, plan, dicts));
      });
    },

    setPaused(lang: string, paused: boolean): Promise<ApiResponse<PlanView>> {
      return guardAsync(MODULE, async () => {
        const target = toLang(lang);
        if (!target) return fail(MODULE, 'PLAN_LANG_INVALID', `不支持的语言：${lang}`);
        const dicts = await readDicts(target);
        const saved = await getPlan(getTapinDatabase(), target);
        const plan = normalizePlan(saved, target, dicts);
        const next: PlanSettings = { ...plan, paused };
        await writePlan(target, {
          paused,
          pausedAt: paused ? Date.now() : 0,
          resumedAt: paused ? 0 : Date.now()
        });
        return ok(MODULE, await buildView(target, next, dicts));
      });
    },

    reset(lang: string): Promise<ApiResponse<PlanView>> {
      return guardAsync(MODULE, async () => {
        const target = toLang(lang);
        if (!target) return fail(MODULE, 'PLAN_LANG_INVALID', `不支持的语言：${lang}`);
        const dicts = await readDicts(target);
        const saved = await getPlan(getTapinDatabase(), target);
        const plan = { ...defaultPlan(normalizePlan(saved, target, dicts).dictId), paused: false };
        await createLocalStorageService().patchSettings({
          dailyNew: plan.dailyNew,
          dailyReview: plan.dailyReview,
          order: plan.order
        });
        await writePlan(target, plan);
        return ok(MODULE, await buildView(target, plan, dicts));
      });
    },

    health(): Promise<ApiResponse<ServiceHealth>> {
      return guardAsync(MODULE, async () => {
        const checkedAt = new Date().toISOString();
        try {
          await ensureLocalDatabase();
          const plans = await getState<Record<string, PlanRecord>>(
            getTapinDatabase(),
            STATE_KEYS.plans
          );
          const count = plans ? Object.keys(plans).length : 0;
          return ok<ServiceHealth>(MODULE, {
            service: MODULE,
            state: 'ok',
            mode: 'local',
            detail: `已保存 ${count} 份语言计划`,
            checkedAt,
            metrics: { plans: count }
          });
        } catch (err) {
          return ok<ServiceHealth>(MODULE, {
            service: MODULE,
            state: 'unavailable',
            mode: 'local',
            detail: `计划读取失败：${err instanceof Error ? err.message : String(err)}`,
            checkedAt,
            metrics: {}
          });
        }
      });
    }
  };
}
