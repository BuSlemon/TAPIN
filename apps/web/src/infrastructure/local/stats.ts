/* 统计与个人概览本地适配器。
 * 唯一数据源：Dexie 的 progress / sessions / settlements / events / state。
 * 评级顺序与题型名称复用 domain 层，页面不再自行维护副本。
 */

import { ok, type ApiResponse } from '../../shared/api';
import type {
  ProfileView,
  StatsDay,
  StatsDictRow,
  StatsGradeRow,
  StatsNotif,
  StatsOverview,
  StatsService,
  StatsSettlement,
  StatsTypeRow
} from '../../application/contracts/stats';
import type { ServiceHealth } from '../../application/contracts/health';
import { THRESHOLDS, toneFor } from '@tapin/core/scoring';
import { TYPES } from '@tapin/core/questions';
import { ACHIEVEMENTS } from '@tapin/core/profile/achievements';
import { rankFor } from '@tapin/core/profile/rank';
import { DEFAULT_DISPLAY_NAME } from '@tapin/core/account';
import { guardAsync, num, text } from './guard';
import { getTapinDatabase } from './db/database';
import { ensureLocalDatabase } from './db/ready';
import { getState, STATE_KEYS } from './db/state-repository';
import { createLocalLibraryService } from './library';
import { createLocalStorageService } from './storage';

const MODULE = 'stats';
const WEEK_LABEL = ['日', '一', '二', '三', '四', '五', '六'];
const FORMAL_SOURCES = new Set(['app_formal', 'app_review', 'ai_training']);

interface NotifDay {
  pushed?: number;
  answered?: number;
  correct?: number;
  timeMs?: number;
}

function dayKey(at: number): string {
  const date = new Date(at || Date.now());
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function isFormal(source: string): boolean {
  return FORMAL_SOURCES.has(source);
}

function settlementView(item: Record<string, unknown>): StatsSettlement {
  const grade = text(item.finalGrade) || 'D';
  return {
    id: text(item.id),
    date: text(item.date),
    kind: text(item.kind) === 'review' ? 'review' : 'new',
    score: num(item.finalScore),
    grade,
    tone: toneFor(grade),
    maxCombo: num(item.maxCombo),
    totalCount: num(item.totalCount),
    correctCount: num(item.correctCount),
    fullCombo: item.fullCombo === true,
    createdAt: num(item.createdAt)
  };
}

function weekBars(events: Array<Record<string, unknown>>, now: number): StatsDay[] {
  const rows: StatsDay[] = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const date = new Date(now - offset * 86_400_000);
    const key = dayKey(date.getTime());
    const count = events.filter(
      (event) => isFormal(text(event.source)) && !event.skipped && dayKey(num(event.at)) === key
    ).length;
    rows.push({
      key,
      label: `${date.getMonth() + 1}/${date.getDate()}`,
      count,
      today: offset === 0
    });
  }
  return rows;
}

function notifView(
  events: Array<Record<string, unknown>>,
  stats: Record<string, NotifDay> | null,
  today: string
): StatsNotif {
  const todayRow = stats?.[today] ?? {};
  const all = Object.values(stats ?? {});
  const touched = new Map<string, number>();
  events.forEach((event) => {
    if (text(event.source) !== 'notification' || !text(event.wordId)) return;
    const at = num(event.at);
    const wordId = text(event.wordId);
    const previous = touched.get(wordId);
    if (previous === undefined || at < previous) touched.set(wordId, at);
  });

  const converted = new Set<string>();
  let convTotal = 0;
  let convCorrect = 0;
  events.forEach((event) => {
    if (!isFormal(text(event.source)) || event.skipped) return;
    const wordId = text(event.wordId);
    const firstAt = touched.get(wordId);
    if (firstAt === undefined || num(event.at) < firstAt) return;
    converted.add(wordId);
    convTotal += 1;
    if (event.correct === true) convCorrect += 1;
  });

  return {
    todayPushed: num(todayRow.pushed),
    todayAnswered: num(todayRow.answered),
    allPushed: all.reduce((sum, row) => sum + num(row.pushed), 0),
    allAnswered: all.reduce((sum, row) => sum + num(row.answered), 0),
    timeMs: all.reduce((sum, row) => sum + num(row.timeMs), 0),
    contacted: touched.size,
    converted: converted.size,
    rate: touched.size ? Math.round((converted.size / touched.size) * 100) : 0,
    accuracy: convTotal ? Math.round((convCorrect / convTotal) * 100) : 0
  };
}

async function load(lang: string): Promise<{
  overview: StatsOverview;
  achievementsUnlocked: Record<string, unknown>;
  profileName: string;
}> {
  const db = getTapinDatabase();
  await ensureLocalDatabase();

  const wfHome = await createLocalLibraryService().home(lang);
  if (!wfHome.success) throw new Error(wfHome.error.message);
  const home = wfHome.data;

  const events = (await db.events.where('lang').equals(lang).toArray()) as unknown as Array<
    Record<string, unknown>
  >;
  const settlements = (await db.settlements.where('lang').equals(lang).toArray()) as unknown as Array<
    Record<string, unknown>
  >;
  const settled = settlements
    .filter((item) => item.settled === true)
    .sort((a, b) => num(b.createdAt) - num(a.createdAt));

  const expMap = (await getState<Record<string, number>>(db, STATE_KEYS.exp)) ?? {};
  const exp = num(expMap[lang]);
  const rank = rankFor(exp);

  const todayKey = dayKey(Date.now());
  const todayEvents = events.filter(
    (event) => isFormal(text(event.source)) && dayKey(num(event.at)) === todayKey
  );
  const todayCorrect = todayEvents.filter((event) => event.correct === true).length;
  const todayWrong = todayEvents.filter((event) => event.correct === false).length;
  const todayTotal = todayEvents.filter((event) => !event.skipped).length;

  const grades: StatsGradeRow[] = THRESHOLDS.map((band) => ({
    grade: band.grade,
    tone: toneFor(band.grade),
    count: settled.filter((item) => text(item.finalGrade) === band.grade).length
  }));

  const typeCount = new Map<string, { total: number; correct: number }>();
  events.forEach((event) => {
    if (!isFormal(text(event.source))) return;
    const type = text(event.type) || 'unknown';
    const row = typeCount.get(type) ?? { total: 0, correct: 0 };
    row.total += 1;
    if (event.correct === true) row.correct += 1;
    typeCount.set(type, row);
  });
  const types: StatsTypeRow[] = Array.from(typeCount.entries())
    .map(([type, row]) => ({
      type,
      label: TYPES[type]?.label ?? type,
      total: row.total,
      correct: row.correct,
      accuracy: row.total ? Math.round((row.correct / row.total) * 100) : 0
    }))
    .sort((a, b) => b.total - a.total);

  const dictsResult = await createLocalLibraryService().dicts(lang);
  const dicts: StatsDictRow[] = dictsResult.success
    ? dictsResult.data.map((card) => ({
        id: card.id,
        name: card.name,
        kind: card.kind,
        total: card.total,
        learned: card.learned,
        mastered: card.mastered,
        rate: card.rate
      }))
    : [];

  const notifStats = await getState<Record<string, NotifDay>>(db, STATE_KEYS.notifStats);
  const notif = notifView(events, notifStats, todayKey);

  const overview: StatsOverview = {
    lang,
    dayKey: todayKey,
    streak: home.streak,
    exp,
    rank,
    learnedCount: home.learned,
    masteredCount: home.mastered,
    totalWords: home.totalWords,
    learningDays: home.days,
    today: {
      total: todayTotal,
      correct: todayCorrect,
      wrong: todayWrong,
      newWords: todayEvents.filter((event) => event.kind === 'new' && event.correct === true).length,
      reviewWords: todayEvents.filter((event) => event.kind === 'review' && event.correct === true)
        .length,
      accuracy: todayTotal ? Math.round((todayCorrect / todayTotal) * 100) : 0
    },
    week: weekBars(events, Date.now()),
    grades,
    types,
    dicts,
    settlements: settled.slice(0, 8).map(settlementView),
    maxCombo: home.maxCombo,
    fullCombos: settled.filter((item) => item.fullCombo === true).length,
    extraSuccess: settled.filter((item) => {
      const extra = item.extra;
      return !!extra && typeof extra === 'object' && (extra as Record<string, unknown>).status === 'success';
    }).length,
    notif
  };

  const settings = await createLocalStorageService().settings();
  const achievementsUnlocked =
    (await getState<Record<string, unknown>>(db, STATE_KEYS.achievements)) ?? {};

  return {
    overview,
    achievementsUnlocked,
    profileName: settings.success ? settings.data.profile.name : DEFAULT_DISPLAY_NAME
  };
}

export function createLocalStatsService(): StatsService {
  return {
    name: 'stats',

    overview(lang: string): Promise<ApiResponse<StatsOverview>> {
      return guardAsync(MODULE, async () => {
        const { overview } = await load(lang);
        return ok(MODULE, overview);
      });
    },

    profile(lang: string): Promise<ApiResponse<ProfileView>> {
      return guardAsync(MODULE, async () => {
        const { overview, achievementsUnlocked, profileName } = await load(lang);
        const achievements = ACHIEVEMENTS.map((item) => ({
          id: item.id,
          name: item.name,
          desc: item.desc,
          icon: item.icon,
          unlocked: Boolean(achievementsUnlocked[item.id])
        }));
        return ok<ProfileView>(MODULE, {
          name: profileName,
          lang,
          exp: overview.exp,
          rank: overview.rank,
          streak: overview.streak,
          learnedCount: overview.learnedCount,
          masteredCount: overview.masteredCount,
          learningDays: overview.learningDays,
          todayAccuracy: overview.today.total ? overview.today.accuracy : null,
          todayTotal: overview.today.total,
          week: overview.week.map((day) => {
            const [year, month, date] = day.key.split('-').map(Number);
            return { ...day, label: WEEK_LABEL[new Date(year, month - 1, date).getDay()] };
          }),
          grades: overview.grades,
          achievements
        });
      });
    },

    health(): Promise<ApiResponse<ServiceHealth>> {
      return guardAsync(MODULE, async () => {
        const db = getTapinDatabase();
        const checkedAt = new Date().toISOString();
        try {
          await ensureLocalDatabase();
          const [events, settlements] = await Promise.all([
            db.events.count(),
            db.settlements.count()
          ]);
          return ok<ServiceHealth>(MODULE, {
            service: MODULE,
            state: 'ok',
            mode: 'local',
            detail: `已记录 ${events} 条答题事件，${settlements} 份结算`,
            checkedAt,
            metrics: { events, settlements }
          });
        } catch (err) {
          return ok<ServiceHealth>(MODULE, {
            service: MODULE,
            state: 'unavailable',
            mode: 'local',
            detail: `统计读取失败：${err instanceof Error ? err.message : String(err)}`,
            checkedAt,
            metrics: {}
          });
        }
      });
    }
  };
}
