/* 通知栏快速学习本地适配器（阶段 5 / O4）。
 * 真实调度（仅应用存活时）、真实题目、真实作答落库、真实统计。
 * 浏览器无法在页面关闭后继续分钟级定时，本服务不注册后台任务，也不伪造推送。
 */

import { fail, ok, type ApiResponse } from '../../shared/api';
import type {
  NotificationAnswerResult,
  NotificationHistoryItem,
  NotificationIgnoreResult,
  NotificationMergeResult,
  NotificationNativePolicy,
  NotificationNativeReply,
  NotificationPushReason,
  NotificationPushResult,
  NotificationQueueTask,
  NotificationService,
  NotificationSettings,
  NotificationStatusView,
  NotificationTaskStatus,
  NotificationTaskView,
  NotificationTodayStats
} from '../../application/contracts/notification';
import type { PlatformService } from '../../application/contracts/platform';
import type { AppSettings, StorageService } from '../../application/contracts/storage';
import type { ServiceHealth } from '../../application/contracts/health';
import { getLegacyWF, type LegacyWF, type LegacyWord } from '../legacy/types';
import { blankRegion } from '@tapin/core/questions';
import { guardAsync, num, text } from './guard';
import { buildWordSentenceAnalysis } from './sentence-analysis';
import { getTapinDatabase } from './db/database';
import { appendEventSafe } from './db/events';
import { ensureLocalDatabase } from './db/ready';
import {
  getActiveLang,
  getPlan,
  getState,
  setState,
  STATE_KEYS
} from './db/state-repository';
import { getProgress, listDueProgress, listProgress, listWeakProgress } from './db/progress-repository';
import { make as makeQuestion, type QuestionsEnv, type Question as DomainQuestion } from '@tapin/core/questions';
import { isNative } from '../native/shell';
import { getNativePlugin, refillNativeQueue } from '../native/notifications';
import {
  applyAnswer,
  applyIgnore,
  applyPauseToday,
  applyPush,
  applyResume,
  applySnooze,
  clampHour,
  clampIntervalMinutes,
  decide,
  effectiveIntervalMinutes,
  inWindow,
  ignoreMessage,
  nextWindowAt,
  pauseReason,
  resumeAtFor,
  FIRST_PUSH_DELAY_MS,
  type NotificationPolicy
} from '@tapin/core/notification';

const MODULE = 'notification';
const DEFAULT_DICT: Record<'ja' | 'en', string> = { ja: 'jlpt-n5', en: 'cefr-b1' };
const NOTIF_TYPES = ['meaning', 'reverse', 'cloze', 'context'];
const EXP_PER_CORRECT = 2;
const EXP_DAILY_CAP = 20;
/** 原生队列最长覆盖窗口：预排两天，避免长时间不打开 App 后停止提醒（TD-24）。 */
const NATIVE_QUEUE_WINDOW_MS = 48 * 60 * 60 * 1000;
/** 原生队列单次生成上限，防止极短间隔策略把队列与数据库撑爆。 */
const NATIVE_QUEUE_MAX = 96;

interface NotificationQuestionRecord {
  id?: string;
  type?: string;
  typeLabel?: string;
  promptKind?: string;
  prompt?: string;
  highlight?: string;
  promptSub?: string;
  question?: string;
  options?: Array<{ id?: string; text?: string }>;
  answerId?: string;
  answerText?: string;
  hint?: string | null;
}

interface NotificationTaskRecord {
  id: string;
  wordId: string;
  lang?: string;
  spelling?: string;
  kana?: string;
  romaji?: string;
  definition?: string;
  exampleText?: string;
  exampleTrans?: string;
  question: NotificationQuestionRecord;
  createdAt?: number;
  status?: string;
  answerOptionId?: string;
  correct?: boolean | null;
  answeredAt?: number;
}

interface NotificationHistoryRecord {
  id?: string;
  wordId?: string;
  at?: number;
  answered?: boolean;
  correct?: boolean | null;
}

interface NotificationStatDay {
  pushed?: number;
  answered?: number;
  correct?: number;
  words?: string[];
  timeMs?: number;
}

interface Dependencies {
  storage: StorageService;
  platform: PlatformService;
}

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function dayKey(at: number): string {
  const date = new Date(at);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function firstDefinition(word: LegacyWord | null): string {
  const sense = word?.senses?.[0];
  if (!sense) return '';
  const zh = typeof sense.defZh === 'string' ? sense.defZh : '';
  if (/[\u4e00-\u9fff]/.test(zh)) return zh;
  const def = typeof sense.def === 'string' ? sense.def : '';
  return /[\u4e00-\u9fff]/.test(def) ? def : '';
}

function normalizeStatus(value: unknown): NotificationTaskStatus {
  return value === 'answered' || value === 'expired' || value === 'snoozed' || value === 'paused'
    ? value
    : 'pending';
}

function policyOf(settings: NotificationSettings): NotificationPolicy {
  return {
    enabled: settings.enabled,
    intervalMin: clampIntervalMinutes(settings.intervalMin),
    startHour: clampHour(settings.startHour, 9),
    endHour: clampHour(settings.endHour, 22),
    dnd: settings.dnd,
    pausedToday: settings.pausedToday,
    pausedUntil: settings.pausedUntil,
    consecutiveIgnore: settings.consecutiveIgnore,
    lastPushAt: settings.lastPushAt,
    nextAt: settings.nextAt
  };
}

function must<T>(response: ApiResponse<T>): T {
  if (!response.success) {
    const error = new Error(`${response.error.code}：${response.error.message}`) as Error & {
      code?: string;
    };
    error.code = response.error.code;
    throw error;
  }
  return response.data;
}

function hasWords(wf: LegacyWF, dictId: string): boolean {
  try {
    return wf.Store.wordsOfDict(dictId).length > 0;
  } catch {
    return false;
  }
}

function pickDictId(wf: LegacyWF, lang: 'ja' | 'en', saved?: string): string {
  if (saved && hasWords(wf, saved)) return saved;
  const candidates = [DEFAULT_DICT[lang]];
  for (const dict of wf.DICTS || []) {
    const id = text(dict.id);
    if (dict.lang === lang && id) candidates.push(id);
  }
  for (const id of candidates) {
    if (id && hasWords(wf, id)) return id;
  }
  return DEFAULT_DICT[lang];
}

function wordsOfLang(wf: LegacyWF, lang: string): LegacyWord[] {
  if (typeof wf.Store.wordsOfLang === 'function') return wf.Store.wordsOfLang(lang);
  return wf.Store.allWords().filter((word) => word.lang === lang);
}

function questionsEnv(wf: LegacyWF): QuestionsEnv {
  let questionRatio: Record<string, number | undefined> | undefined;
  try {
    questionRatio = wf.Store.settings().questionRatio as Record<string, number | undefined> | undefined;
  } catch {
    questionRatio = undefined;
  }
  return {
    levelOrder: wf.LEVEL_ORDER as Record<string, string[] | undefined> | undefined,
    ttsAvailable: () => false,
    questionRatio
  };
}

/** 只生成四选一的非听力题；通知卡不依赖 TTS。 */
function buildQuestion(
  wf: LegacyWF,
  word: LegacyWord,
  pool: LegacyWord[],
  sessionId: string
): DomainQuestion | null {
  const env = questionsEnv(wf);
  for (const type of NOTIF_TYPES) {
    const question = makeQuestion(type, word, pool, { index: 0, sessionId, kind: 'review' }, env);
    if (
      question &&
      question.inputMode !== 'text' &&
      !question.audio &&
      Array.isArray(question.options) &&
      question.options.length === 4 &&
      question.answerId &&
      question.answerText
    ) {
      return question;
    }
  }
  return null;
}

function taskView(record: NotificationTaskRecord): NotificationTaskView {
  const wf = getLegacyWF();
  const word = wf.Store.word(record.wordId);
  const question = record.question || {};
  const status = normalizeStatus(record.status);
  const answered = status === 'answered';
  const lang = text(record.lang) || text(word?.lang) || 'ja';
  const options = Array.isArray(question.options)
    ? question.options
        .map((option, index) => ({
          id: text(option?.id) || String(index),
          text: text(option?.text)
        }))
        .filter((option) => option.text)
    : [];
  const exampleText = text(record.exampleText) || text(word?.example?.text);
  /* 语境题沿用引擎给出的词形；其余题型按词条例句补出高亮目标。 */
  const highlight =
    text(question.highlight) || (word ? blankRegion(word, exampleText)?.matched : '') || '';

  return {
    id: record.id,
    wordId: record.wordId,
    lang,
    status,
    createdAt: num(record.createdAt),
    answeredAt: num(record.answeredAt),
    question: {
      id: text(question.id),
      type: text(question.type) || 'meaning',
      typeLabel: text(question.typeLabel) || '通知学习',
      promptKind: text(question.promptKind) || 'word',
      prompt: text(question.prompt),
      highlight,
      promptSub: text(question.promptSub),
      question: text(question.question),
      options,
      hint: typeof question.hint === 'string' ? question.hint : null
    },
    word: {
      wordId: record.wordId,
      spelling: text(record.spelling) || text(word?.spelling),
      kana: text(record.kana) || text(word?.kana),
      romaji: text(record.romaji) || text(word?.romaji),
      lang,
      definition: text(record.definition) || firstDefinition(word),
      exampleText,
      exampleTrans: text(record.exampleTrans) || text(word?.example?.trans)
    },
    answerText: answered ? text(question.answerText) : '',
    correctOptionId: answered ? text(question.answerId) : '',
    answerOptionId: text(record.answerOptionId),
    correct: record.correct === true ? true : record.correct === false ? false : null,
    analysis: answered && word ? buildWordSentenceAnalysis(wf, lang, word) : null
  };
}

export function createLocalNotificationService({ storage, platform }: Dependencies): NotificationService {
  let chain: Promise<unknown> = Promise.resolve();

  function serial<T>(task: () => Promise<T>): Promise<T> {
    const run = chain.then(task, task);
    chain = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  async function settings(): Promise<AppSettings> {
    return must(await storage.settings());
  }

  async function savePolicy(policy: NotificationPolicy): Promise<NotificationSettings> {
    return must(await storage.patchSettings({ notif: policy })).notif;
  }

  async function currentTask(): Promise<NotificationTaskRecord | null> {
    const db = getTapinDatabase();
    const raw = await getState<NotificationTaskRecord>(db, STATE_KEYS.notifCurrent);
    return raw && text(raw.id) && text(raw.wordId) ? raw : null;
  }

  async function writeCurrent(record: NotificationTaskRecord | null): Promise<void> {
    await setState(getTapinDatabase(), STATE_KEYS.notifCurrent, record);
  }

  async function readStats(): Promise<Record<string, NotificationStatDay>> {
    return (await getState<Record<string, NotificationStatDay>>(
      getTapinDatabase(),
      STATE_KEYS.notifStats
    )) ?? {};
  }

  async function readHistory(): Promise<NotificationHistoryRecord[]> {
    return (await getState<NotificationHistoryRecord[]>(
      getTapinDatabase(),
      STATE_KEYS.notifHistory
    )) ?? [];
  }

  async function todayStats(now: number): Promise<NotificationTodayStats> {
    const stats = await readStats();
    const row = stats[dayKey(now)] ?? {};
    const answered = num(row.answered);
    const correct = num(row.correct);
    return {
      pushed: num(row.pushed),
      answered,
      correct,
      accuracy: answered ? Math.round((correct / answered) * 100) : 0,
      timeMs: num(row.timeMs),
      words: Array.isArray(row.words) ? row.words.length : 0
    };
  }

  /**
   * 「下次推送」的真实时间：原生壳以系统队列首条任务为准，
   * 浏览器或队列为空时回退到本地策略时间；已过期的计划时间不再展示。
   */
  async function nextPushAt(fallback: number, at: number): Promise<number> {
    if (!isNative()) return fallback;
    try {
      const native = await getNativePlugin().status();
      if (num(native.queued) > 0) {
        // 与原生排程保持一致：取 max(队列首条计划时间, 现在 + 30 秒)。
        return Math.max(num(native.nextScheduledAt), at + 30_000);
      }
    } catch {
      /* 桥接不可用时按「未知」处理，不退回过期时间 */
      return 0;
    }
    return fallback > at ? fallback : 0;
  }

  async function statusView(): Promise<NotificationStatusView> {
    const at = Date.now();
    const appSettings = await settings();
    const policy = policyOf(appSettings.notif);
    const current = await currentTask();
    const capability = must(await platform.capability());
    const pause = pauseReason(policy, at);
    return {
      capability,
      settings: appSettings.notif,
      pause,
      resumeAt: resumeAtFor(policy, at),
      nextAt: pause ? 0 : await nextPushAt(policy.nextAt, at),
      inWindow: inWindow(policy, at),
      pending: current ? normalizeStatus(current.status) === 'pending' : false,
      unread: current && normalizeStatus(current.status) === 'pending' ? 1 : 0,
      current: current ? taskView(current) : null,
      today: await todayStats(at)
    };
  }

  async function candidates(lang: 'ja' | 'en'): Promise<string[]> {
    const db = getTapinDatabase();
    const wf = getLegacyWF();
    const history = await readHistory();
    const recent = new Set(
      history
        .slice(-6)
        .map((item) => text(item.wordId))
        .filter(Boolean)
    );
    const seen = new Set<string>();
    const out: string[] = [];

    const push = (wordId: unknown): void => {
      const id = text(wordId);
      if (!id || seen.has(id) || recent.has(id)) return;
      if (!wf.Store.word(id)) return;
      seen.add(id);
      out.push(id);
    };

    const weak = await listWeakProgress(db, lang);
    weak.forEach((row) => push(row.wordId));

    const due = await listDueProgress(db, lang);
    due.forEach((row) => push(row.wordId));

    const learned = await listProgress(db, lang);
    learned
      .filter((row) => !row.hidden && row.state !== 'new')
      .forEach((row) => push(row.wordId));

    const plan = await getPlan(db, lang);
    const dictId = pickDictId(wf, lang, text(plan?.dictId));
    try {
      wf.Store.wordsOfDict(dictId).forEach((word) => push(word.id));
    } catch {
      /* 词书不可用时继续回退全库。 */
    }

    wordsOfLang(wf, lang).forEach((word) => push(word.id));
    return out;
  }

  async function pushCore(
    reason: NotificationPushReason,
    ignorePause: boolean
  ): Promise<NotificationPushResult> {
    const at = Date.now();
    const appSettings = await settings();
    const policy = policyOf(appSettings.notif);
    const existing = await currentTask();
    if (existing && normalizeStatus(existing.status) === 'pending') {
      return {
        pushed: false,
        reason: 'existing',
        current: taskView(existing),
        status: await statusView()
      };
    }

    if (!ignorePause) {
      const pause = pauseReason(policy, at);
      if (pause) {
        return { pushed: false, reason: 'blocked', current: null, status: await statusView() };
      }
    }

    const lang = (await getActiveLang(getTapinDatabase())) as 'ja' | 'en';
    const wf = getLegacyWF();
    const list = await candidates(lang);
    const pool = wordsOfLang(wf, lang);
    const taskId = uid('ntf');
    let word: LegacyWord | null = null;
    let question: DomainQuestion | null = null;
    const slice = list.slice(0, 12);
    for (const wordId of slice) {
      const next = wf.Store.word(wordId);
      if (!next) continue;
      const built = buildQuestion(wf, next, pool, taskId);
      if (built) {
        word = next;
        question = built;
        break;
      }
    }

    if (!word || !question) {
      return { pushed: false, reason: 'no-candidate', current: null, status: await statusView() };
    }

    const record: NotificationTaskRecord = {
      id: taskId,
      wordId: word.id,
      lang,
      spelling: text(word.spelling),
      kana: text(word.kana),
      romaji: text(word.romaji),
      definition: firstDefinition(word),
      exampleText: text(word.example?.text),
      exampleTrans: text(word.example?.trans),
      question: {
        id: question.id,
        type: question.type,
        typeLabel: question.typeLabel,
        promptKind: question.promptKind,
        prompt: question.prompt,
        promptSub: question.promptSub,
        question: question.question,
        options: (question.options || []).map((option) => ({ id: option.id, text: option.text })),
        answerId: question.answerId,
        answerText: question.answerText,
        hint: question.hint
      },
      createdAt: at,
      status: 'pending',
      answerOptionId: '',
      correct: null,
      answeredAt: 0
    };

    await writeCurrent(record);
    const stats = await readStats();
    const key = dayKey(at);
    const row = stats[key] ?? { pushed: 0, answered: 0, correct: 0, words: [], timeMs: 0 };
    row.pushed = num(row.pushed) + 1;
    row.words = Array.isArray(row.words) ? row.words : [];
    stats[key] = row;
    await setState(getTapinDatabase(), STATE_KEYS.notifStats, stats);

    const history = await readHistory();
    history.push({ id: taskId, wordId: word.id, at, answered: false, correct: null });
    await setState(
      getTapinDatabase(),
      STATE_KEYS.notifHistory,
      history.length > 300 ? history.slice(-200) : history
    );

    const progress = await getProgress(getTapinDatabase(), word.id);
    if (progress) {
      progress.lastNotifAt = at;
      await getTapinDatabase().progress.put(progress);
    }

    await savePolicy(applyPush(policy, at));
    return { pushed: true, reason, current: taskView(record), status: await statusView() };
  }

  async function grantExp(lang: string, at: number): Promise<number> {
    const db = getTapinDatabase();
    const log = (await getState<Array<Record<string, unknown>>>(db, STATE_KEYS.expLog)) ?? [];
    const key = dayKey(at);
    const used = log
      .filter((item) => text(item.source) === 'notification' && text(item.dayKey) === key)
      .reduce((sum, item) => sum + num(item.amount), 0);
    if (used >= EXP_DAILY_CAP) return 0;
    const gained = Math.min(EXP_PER_CORRECT, EXP_DAILY_CAP - used);
    const exp = (await getState<Record<string, number>>(db, STATE_KEYS.exp)) ?? {};
    exp[lang] = num(exp[lang]) + gained;
    await setState(db, STATE_KEYS.exp, exp);
    log.push({ dayKey: key, lang, amount: gained, source: 'notification', sessionId: '', at });
    await setState(db, STATE_KEYS.expLog, log.length > 3000 ? log.slice(-2500) : log);
    return gained;
  }

  /**
   * 原生壳手动推送：与「通知测试」走完全相同的路径（platform.notify → 原生 showNow）。
   * 不再依赖微学习队列的 RemoteViews 通知：该渠道被系统关闭时仍会"投递成功"却不可见。
   * 通知内容取自队列生成器的题目预览，点击直达学习页作答。
   * 原生壳内不写站内任务，避免与原生队列双写；投递失败如实返回原因。
   */
  async function pushNativeNow(): Promise<NotificationPushResult> {
    const before = await getNativePlugin().status();
    if (before.permission !== 'granted') {
      return { pushed: false, reason: 'blocked', current: null, status: await statusView() };
    }
    // 同步补足系统队列，保证后台计划推送仍有任务可发。
    await refillNativeQueue({ notification: service }, true);

    let title = 'TAPIN · 微学习';
    let body = '今日学习已就绪 · 点按开始答题';
    try {
      const preview = await service.buildNativeQueue?.(1, [], 0);
      const task = preview?.success ? preview.data[0] : undefined;
      if (task) {
        title = `TAPIN · ${task.typeLabel || '微学习'}`;
        const question = task.question || task.prompt;
        body = task.spelling && question ? `${task.spelling} · ${question}` : question || body;
      }
    } catch {
      /* 题目预览生成失败时使用通用文案，不阻断即时通知 */
    }

    const direct = await platform.notify({
      title,
      body,
      tag: 'tapin-manual',
      url: './#/study',
      notificationId: 990001,
      silent: true
    });
    const delivered = direct.success && direct.data.shown;
    return {
      pushed: delivered,
      reason: delivered ? 'native-managed' : 'blocked',
      current: null,
      status: await statusView()
    };
  }

  /**
   * 原生壳同步：暂停/恢复通知或按新策略重排队列。
   * 浏览器中为空操作；桥接失败不影响站内策略保存。
   */
  async function syncNative(action: 'pause' | 'resume' | 'refresh'): Promise<void> {
    if (!isNative()) return;
    try {
      if (action === 'pause') {
        await getNativePlugin().pauseToday();
        return;
      }
      if (action === 'resume') {
        await getNativePlugin().resumeToday();
        return;
      }
      await refillNativeQueue({ notification: service }, true);
    } catch {
      /* 原生桥接不可用时保持站内策略，下次前台重试 */
    }
  }

  const service: NotificationService = {
    name: 'notification',

    status(): Promise<ApiResponse<NotificationStatusView>> {
      return guardAsync(MODULE, async () => {
        await ensureLocalDatabase();
        return ok(MODULE, await statusView());
      });
    },

    tick(): Promise<ApiResponse<NotificationPushResult>> {
      return guardAsync(MODULE, () =>
        serial(async () => {
          await ensureLocalDatabase();
          if (isNative()) {
            // 原生壳：定时由系统通知队列负责，Web 不再生成站内浮卡，避免双重提醒。
            return ok<NotificationPushResult>(MODULE, {
              pushed: false,
              reason: 'native-managed',
              current: null,
              status: await statusView()
            });
          }
          const at = Date.now();
          const appSettings = await settings();
          const policy = policyOf(appSettings.notif);
          const current = await currentTask();
          const decision = decide(policy, at, current ? normalizeStatus(current.status) === 'pending' : false);

          if (decision.action === 'initialize') {
            await savePolicy({ ...policy, nextAt: decision.nextAt });
            return ok<NotificationPushResult>(MODULE, {
              pushed: false,
              reason: 'initialize',
              current: current ? taskView(current) : null,
              status: await statusView()
            });
          }
          if (decision.action === 'pending') {
            return ok<NotificationPushResult>(MODULE, {
              pushed: false,
              reason: 'existing',
              current: current ? taskView(current) : null,
              status: await statusView()
            });
          }
          if (decision.action === 'paused') {
            return ok<NotificationPushResult>(MODULE, {
              pushed: false,
              reason: 'paused',
              current: null,
              status: await statusView()
            });
          }
          if (decision.action === 'wait') {
            return ok<NotificationPushResult>(MODULE, {
              pushed: false,
              reason: 'wait',
              current: null,
              status: await statusView()
            });
          }
          return ok(MODULE, await pushCore('schedule', false));
        })
      );
    },

    push(reason: 'manual' | 'schedule' = 'manual'): Promise<ApiResponse<NotificationPushResult>> {
      return guardAsync(MODULE, () =>
        serial(async () => {
          await ensureLocalDatabase();
          if (isNative()) {
            // 原生壳：定时与手动投递都由系统通知队列负责，Web 不再生成站内任务，避免双写。
            if (reason === 'manual') return ok(MODULE, await pushNativeNow());
            return ok<NotificationPushResult>(MODULE, {
              pushed: false,
              reason: 'native-managed',
              current: null,
              status: await statusView()
            });
          }
          return ok(MODULE, await pushCore(reason, reason === 'manual'));
        })
      );
    },

    answer(optionId: string): Promise<ApiResponse<NotificationAnswerResult>> {
      return guardAsync(MODULE, () =>
        serial(async () => {
          await ensureLocalDatabase();
          const db = getTapinDatabase();
          const at = Date.now();
          const current = await currentTask();
          if (!current || normalizeStatus(current.status) !== 'pending') {
            return fail(MODULE, 'NOTIFICATION_NOT_PENDING', '当前没有可作答的通知');
          }
          const options = Array.isArray(current.question.options) ? current.question.options : [];
          if (!options.some((option) => text(option?.id) === optionId)) {
            return fail(MODULE, 'NOTIFICATION_INVALID_OPTION', '选项不属于当前通知');
          }

          const correct = optionId === text(current.question.answerId);
          const elapsed = Math.max(0, at - num(current.createdAt));
          current.status = 'answered';
          current.answerOptionId = optionId;
          current.correct = correct;
          current.answeredAt = at;
          await writeCurrent(current);

          const stats = await readStats();
          const key = dayKey(at);
          const row = stats[key] ?? { pushed: 0, answered: 0, correct: 0, words: [], timeMs: 0 };
          row.answered = num(row.answered) + 1;
          if (correct) row.correct = num(row.correct) + 1;
          row.timeMs = num(row.timeMs) + elapsed;
          row.words = Array.isArray(row.words) ? row.words : [];
          if (row.words.indexOf(current.wordId) < 0) row.words.push(current.wordId);
          stats[key] = row;
          await setState(db, STATE_KEYS.notifStats, stats);

          const history = await readHistory();
          for (let index = history.length - 1; index >= 0; index -= 1) {
            if (text(history[index].id) === current.id) {
              history[index].answered = true;
              history[index].correct = correct;
              break;
            }
          }
          await setState(db, STATE_KEYS.notifHistory, history);

          /* 低权重记录：只更新通知计数，不改变正式掌握度、到期时间或状态。 */
          const progress = await getProgress(db, current.wordId);
          if (progress) {
            progress.notifAttempts = num(progress.notifAttempts) + 1;
            if (correct) progress.notifCorrect = num(progress.notifCorrect) + 1;
            else progress.notifWrong = num(progress.notifWrong) + 1;
            progress.lastNotifAt = at;
            await db.progress.put(progress);
          }

          await appendEventSafe(db, {
            id: `ev-${current.id}`,
            eventType: 'NOTIFICATION_ANSWERED',
            sessionId: '',
            wordId: current.wordId,
            lang: text(current.lang),
            kind: progress && progress.state !== 'new' ? 'review' : 'new',
            type: text(current.question.type),
            correct,
            skipped: false,
            hintUsed: false,
            timeMs: elapsed,
            masteryBefore: num(progress?.mastery),
            masteryAfter: num(progress?.mastery),
            dueAt: num(progress?.dueAt),
            at,
            source: 'notification',
            questionId: text(current.question.id),
            answer: optionId,
            correctAnswer: text(current.question.answerId),
            idempotencyKey: `notification:${current.id}`
          });

          const expGained = correct ? await grantExp(text(current.lang) || 'ja', at) : 0;
          const policy = policyOf((await settings()).notif);
          await savePolicy(applyAnswer(policy));

          const task = taskView(current);
          return ok<NotificationAnswerResult>(MODULE, {
            correct,
            correctOptionId: text(current.question.answerId),
            answerText: text(current.question.answerText),
            expGained,
            task,
            status: await statusView()
          });
        })
      );
    },

    next(): Promise<ApiResponse<NotificationPushResult>> {
      return guardAsync(MODULE, () =>
        serial(async () => {
          await ensureLocalDatabase();
          const at = Date.now();
          const current = await currentTask();
          if (current && normalizeStatus(current.status) === 'pending') {
            current.status = 'expired';
            current.answeredAt = at;
            await writeCurrent(current);
          }
          const policy = policyOf((await settings()).notif);
          await savePolicy({ ...policy, nextAt: at + 1000 });
          return ok(MODULE, await pushCore('manual', true));
        })
      );
    },

    ignore(): Promise<ApiResponse<NotificationIgnoreResult>> {
      return guardAsync(MODULE, () =>
        serial(async () => {
          await ensureLocalDatabase();
          const at = Date.now();
          const current = await currentTask();
          let expired = false;
          if (current && normalizeStatus(current.status) === 'pending') {
            current.status = 'expired';
            current.answeredAt = at;
            await writeCurrent(current);
            expired = true;
          }
          const policy = applyIgnore(policyOf((await settings()).notif));
          await savePolicy(policy);
          return ok<NotificationIgnoreResult>(MODULE, {
            expired,
            ignored: policy.consecutiveIgnore,
            message: expired ? ignoreMessage(policy.consecutiveIgnore) : null,
            status: await statusView()
          });
        })
      );
    },

    snooze(minutes = 10): Promise<ApiResponse<NotificationStatusView>> {
      return guardAsync(MODULE, () =>
        serial(async () => {
          await ensureLocalDatabase();
          const at = Date.now();
          const current = await currentTask();
          if (current && normalizeStatus(current.status) === 'pending') {
            current.status = 'snoozed';
            current.answeredAt = at;
            await writeCurrent(current);
          }
          const policy = applySnooze(policyOf((await settings()).notif), minutes, at);
          await savePolicy(policy);
          return ok(MODULE, await statusView());
        })
      );
    },

    pauseToday(): Promise<ApiResponse<NotificationStatusView>> {
      return guardAsync(MODULE, () =>
        serial(async () => {
          await ensureLocalDatabase();
          const at = Date.now();
          const current = await currentTask();
          if (current && normalizeStatus(current.status) === 'pending') {
            current.status = 'paused';
            current.answeredAt = at;
            await writeCurrent(current);
          }
          await savePolicy(applyPauseToday(policyOf((await settings()).notif)));
          await syncNative('pause');
          return ok(MODULE, await statusView());
        })
      );
    },

    resume(): Promise<ApiResponse<NotificationStatusView>> {
      return guardAsync(MODULE, () =>
        serial(async () => {
          await ensureLocalDatabase();
          await savePolicy(applyResume(policyOf((await settings()).notif), Date.now()));
          await syncNative('resume');
          return ok(MODULE, await statusView());
        })
      );
    },

    patchSettings(patch: Partial<NotificationSettings>): Promise<ApiResponse<NotificationStatusView>> {
      return guardAsync(MODULE, () =>
        serial(async () => {
          await ensureLocalDatabase();
          const at = Date.now();
          const appSettings = await settings();
          const policy = policyOf(appSettings.notif);
          const next: NotificationPolicy = { ...policy };
          if (typeof patch.enabled === 'boolean') next.enabled = patch.enabled;
          if (typeof patch.dnd === 'boolean') next.dnd = patch.dnd;
          if (typeof patch.pausedToday === 'boolean') next.pausedToday = patch.pausedToday;
          if (patch.intervalMin !== undefined) {
            next.intervalMin = clampIntervalMinutes(patch.intervalMin);
            next.nextAt = at + next.intervalMin * 60_000;
          }
          if (patch.startHour !== undefined) next.startHour = clampHour(patch.startHour, 9);
          if (patch.endHour !== undefined) next.endHour = clampHour(patch.endHour, 22);
          if (!next.enabled) {
            const current = await currentTask();
            if (current && normalizeStatus(current.status) === 'pending') {
              current.status = 'paused';
              current.answeredAt = at;
              await writeCurrent(current);
            }
          } else if (!next.nextAt || next.nextAt <= 0) {
            next.nextAt = at + 60_000;
          }
          await savePolicy(next);
          await syncNative('refresh');
          return ok(MODULE, await statusView());
        })
      );
    },

    requestPermission(): Promise<ApiResponse<NotificationStatusView>> {
      return guardAsync(MODULE, () =>
        serial(async () => {
          await ensureLocalDatabase();
          must(await platform.requestPermission());
          return ok(MODULE, await statusView());
        })
      );
    },

    /**
     * 原生壳：生成通知队列快照（不写 state，队列由原生持有）。
     * 仅生成四选一非听力题，按策略在允许时段内排期；
     * startAt 为已有队列尾部时间，新任务从其后继续排期；
     * 覆盖窗口上限 48 小时、条数上限 96，避免长间隔策略排到过期或撑爆队列。
     */
    buildNativeQueue(count = 20, exclude: string[] = [], startAt = 0): Promise<ApiResponse<NotificationQueueTask[]>> {
      return guardAsync(MODULE, async () => {
        await ensureLocalDatabase();
        const appSettings = await settings();
        const policy = policyOf(appSettings.notif);
        if (!policy.enabled) return ok<NotificationQueueTask[]>(MODULE, []);
        const db = getTapinDatabase();
        const lang = (await getActiveLang(db)) as 'ja' | 'en';
        const wf = getLegacyWF();
        const list = await candidates(lang);
        const pool = wordsOfLang(wf, lang);
        const excluded = new Set(exclude.map((id) => text(id)).filter(Boolean));
        const now = Date.now();
        const limit = Math.max(1, Math.min(NATIVE_QUEUE_MAX, Math.round(count)));
        const step = effectiveIntervalMinutes(policy) * 60_000;
        const anchor = Math.max(now + FIRST_PUSH_DELAY_MS, startAt > 0 ? startAt + 60_000 : 0);
        const first = nextWindowAt(policy, anchor);
        const deadline = now + NATIVE_QUEUE_WINDOW_MS;
        const tasks: NotificationQueueTask[] = [];
        for (const wordId of list) {
          if (tasks.length >= limit) break;
          const id = text(wordId);
          if (!id || excluded.has(id)) continue;
          const word = wf.Store.word(id);
          if (!word) continue;
          const taskId = `ntf-${now.toString(36)}-${tasks.length}`;
          const question = buildQuestion(wf, word, pool, taskId);
          if (!question) continue;
          excluded.add(id);
          const scheduledAt = tasks.length === 0 ? first : nextWindowAt(policy, first + step * tasks.length);
          if (scheduledAt > deadline) break;
          tasks.push({
            id: taskId,
            wordId: id,
            lang,
            type: text(question.type),
            typeLabel: text(question.typeLabel),
            prompt: text(question.prompt),
            promptSub: text(question.promptSub),
            question: text(question.question),
            options: (question.options || []).map((option) => ({ id: text(option.id), text: text(option.text) })),
            answerId: text(question.answerId),
            answerText: text(question.answerText),
            hint: typeof question.hint === 'string' ? question.hint : '',
            spelling: text(word.spelling),
            kana: text(word.kana),
            romaji: text(word.romaji),
            definition: firstDefinition(word),
            createdAt: now,
            scheduledAt
          });
        }
        return ok(MODULE, tasks);
      });
    },

    nativePolicy(): Promise<ApiResponse<NotificationNativePolicy>> {
      return guardAsync(MODULE, async () => {
        await ensureLocalDatabase();
        const appSettings = await settings();
        const policy = policyOf(appSettings.notif);
        const lang = (await getActiveLang(getTapinDatabase())) as 'ja' | 'en';
        return ok<NotificationNativePolicy>(MODULE, {
          enabled: policy.enabled,
          intervalMin: policy.intervalMin,
          startHour: policy.startHour,
          endHour: policy.endHour,
          lang
        });
      });
    },

    /** 幂等合并原生回复：事件已存在则跳过，避免重复统计与经验。 */
    applyNativeReply(reply: NotificationNativeReply): Promise<ApiResponse<NotificationMergeResult>> {
      return guardAsync(MODULE, async () => {
        await ensureLocalDatabase();
        const db = getTapinDatabase();
        const taskId = text(reply?.taskId);
        const wordId = text(reply?.wordId);
        if (!taskId || !wordId) {
          return fail(MODULE, 'NOTIFICATION_INVALID_REPLY', '原生回复缺少 taskId 或 wordId');
        }
        const eventId = `ev-${taskId}`;
        if (await db.events.get(eventId)) {
          return ok<NotificationMergeResult>(MODULE, { applied: false });
        }
        const at = num(reply.answeredAt) || Date.now();
        const shownAt = num(reply.shownAt) || at;
        const correct = reply.correct === true;
        const lang = text(reply.lang) || 'ja';

        const history = await readHistory();
        if (!history.some((item) => text(item.id) === taskId)) {
          history.push({ id: taskId, wordId, at, answered: true, correct });
          await setState(db, STATE_KEYS.notifHistory, history);
        }

        const stats = await readStats();
        const key = dayKey(at);
        const row = stats[key] ?? { pushed: 0, answered: 0, correct: 0, words: [], timeMs: 0 };
        row.answered = num(row.answered) + 1;
        if (correct) row.correct = num(row.correct) + 1;
        row.timeMs = num(row.timeMs) + Math.max(0, at - shownAt);
        row.words = Array.isArray(row.words) ? row.words : [];
        if (row.words.indexOf(wordId) < 0) row.words.push(wordId);
        stats[key] = row;
        await setState(db, STATE_KEYS.notifStats, stats);

        /* 低权重记录：只更新通知计数，不改变正式掌握度、到期时间或状态。 */
        const progress = await getProgress(db, wordId);
        if (progress) {
          progress.notifAttempts = num(progress.notifAttempts) + 1;
          if (correct) progress.notifCorrect = num(progress.notifCorrect) + 1;
          else progress.notifWrong = num(progress.notifWrong) + 1;
          progress.lastNotifAt = at;
          await db.progress.put(progress);
        }

        await appendEventSafe(db, {
          id: eventId,
          eventType: 'NOTIFICATION_ANSWERED',
          sessionId: '',
          wordId,
          lang,
          kind: progress && progress.state !== 'new' ? 'review' : 'new',
          type: text(reply.questionType),
          correct,
          skipped: false,
          hintUsed: false,
          timeMs: Math.max(0, at - shownAt),
          masteryBefore: num(progress?.mastery),
          masteryAfter: num(progress?.mastery),
          dueAt: num(progress?.dueAt),
          at,
          source: 'notification',
          questionId: `${text(reply.questionType)}-${wordId}`,
          answer: text(reply.optionId),
          correctAnswer: text(reply.correctAnswerId),
          idempotencyKey: `notification:${taskId}`
        });

        if (correct) await grantExp(lang, at);
        const policy = policyOf((await settings()).notif);
        await savePolicy(applyAnswer(policy));
        return ok<NotificationMergeResult>(MODULE, { applied: true });
      });
    },

    history(limit = 20): Promise<ApiResponse<NotificationHistoryItem[]>> {
      return guardAsync(MODULE, async () => {
        await ensureLocalDatabase();
        const wf = getLegacyWF();
        const raw = await readHistory();
        const items = raw
          .filter((item) => text(item.wordId))
          .slice(-Math.max(1, Math.min(100, Math.round(limit))))
          .reverse()
          .map((item) => ({
            id: text(item.id),
            wordId: text(item.wordId),
            spelling: text(wf.Store.word(text(item.wordId))?.spelling),
            at: num(item.at),
            answered: item.answered === true,
            correct: item.correct === true ? true : item.correct === false ? false : null
          }));
        return ok(MODULE, items);
      });
    },

    health(): Promise<ApiResponse<ServiceHealth>> {
      return guardAsync(MODULE, async () => {
        const checkedAt = new Date().toISOString();
        try {
          await ensureLocalDatabase();
          const current = await currentTask();
          const history = await readHistory();
          const stats = await readStats();
          const pending = current && normalizeStatus(current.status) === 'pending';
          /* 原生壳由系统通知队列在后台推送；浏览器只在应用存活时前台调度。 */
          const native = isNative();
          let background = false;
          if (native) {
            try {
              background = (await getNativePlugin().status()).background;
            } catch {
              background = false;
            }
          }
          return ok<ServiceHealth>(MODULE, {
            service: MODULE,
            state: 'ok',
            mode: 'local',
            detail: native
              ? pending
                ? '系统通知队列运行中；点按通知可直接作答'
                : '已接入系统通知队列；后台按设置推送'
              : pending
                ? '前台调度运行中；页面关闭后不会继续定时'
                : '前台调度已接入；页面关闭后不会继续定时',
            checkedAt,
            metrics: {
              pending: pending ? 1 : 0,
              history: history.length,
              days: Object.keys(stats).length,
              background
            }
          });
        } catch (err) {
          return ok<ServiceHealth>(MODULE, {
            service: MODULE,
            state: 'unavailable',
            mode: 'local',
            detail: `通知状态读取失败：${err instanceof Error ? err.message : String(err)}`,
            checkedAt,
            metrics: {}
          });
        }
      });
    }
  };

  return service;
}
