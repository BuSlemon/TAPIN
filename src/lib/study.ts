import { supabase } from './supabase';
import { loadDictionary, type DictEntry } from './dict';
import { schedule, type Grade, type ReviewState } from './srs';
import { localDateKey } from './utils';

export type StudyPlan = {
  id: string;
  user_id: string;
  name: string;
  daily_new: number;
  daily_review: number;
  active: boolean;
  version: number;
  created_at: string;
  updated_at: string;
};

export type ReviewItem = {
  id: string;
  user_id: string;
  entry_key: string;
  entry: DictEntry | Record<string, never>;
  direction: 'jp2zh' | 'zh2jp';
  state: ReviewState;
  due_at: string;
  stability: number;
  difficulty: number;
  reps: number;
  lapses: number;
  last_grade: number | null;
  version: number;
  server_updated_at: string;
};

export type QueueCard = {
  item: ReviewItem;
  entry: DictEntry;
  mode: 'new' | 'review';
};

export type DailyStat = {
  user_id: string;
  stat_date: string;
  timezone: string;
  new_learned: number;
  reviewed: number;
  correct: number;
  wrong: number;
  study_ms: number;
  streak: number;
  updated_at: string;
};

export const WEEKDAY_LABELS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

export async function ensurePlan(): Promise<StudyPlan> {
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) throw new Error('未登录');

  const { data: existing, error } = await supabase
    .from('study_plans')
    .select('*')
    .eq('user_id', user.id)
    .eq('active', true)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (existing) return existing as StudyPlan;

  const { data: created, error: insertError } = await supabase
    .from('study_plans')
    .insert({ user_id: user.id, name: '我的学习计划', daily_new: 10, daily_review: 30 })
    .select('*')
    .single();
  if (insertError) throw insertError;
  const plan = created as StudyPlan;

  const days = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ plan_id: plan.id, weekday }));
  await supabase.from('study_plan_days').upsert(days, { onConflict: 'plan_id,weekday', ignoreDuplicates: true });
  return plan;
}

export async function getPlanDays(planId: string): Promise<number[]> {
  const { data, error } = await supabase.from('study_plan_days').select('weekday').eq('plan_id', planId);
  if (error) throw error;
  return ((data ?? []) as { weekday: number }[]).map((row) => row.weekday).sort((a, b) => a - b);
}

export async function savePlan(
  plan: StudyPlan,
  patch: { name: string; daily_new: number; daily_review: number },
  weekdays: number[],
): Promise<void> {
  const { error } = await supabase
    .from('study_plans')
    .update({
      name: patch.name,
      daily_new: patch.daily_new,
      daily_review: patch.daily_review,
    })
    .eq('id', plan.id);
  if (error) throw error;

  await supabase.from('study_plan_days').delete().eq('plan_id', plan.id);
  if (weekdays.length) {
    const rows = weekdays.map((weekday) => ({ plan_id: plan.id, weekday }));
    const { error: dayError } = await supabase.from('study_plan_days').insert(rows);
    if (dayError) throw dayError;
  }
}

export async function recordDevice(): Promise<void> {
  try {
    let deviceId = localStorage.getItem('tapin-device-id');
    if (!deviceId) {
      deviceId = crypto.randomUUID();
      localStorage.setItem('tapin-device-id', deviceId);
    }
    await supabase.rpc('record_device', { p_device_id: deviceId, p_platform: 'web', p_app_version: '0.1.0' });
  } catch (error) {
    console.warn('设备登记失败', error);
  }
}

async function hiddenKeys(): Promise<Set<string>> {
  const { data } = await supabase.from('hidden_entries').select('entry_key');
  return new Set(((data ?? []) as { entry_key: string }[]).map((row) => row.entry_key));
}

export async function ensureReviewItem(entry: DictEntry, direction: 'jp2zh' | 'zh2jp' = 'jp2zh'): Promise<ReviewItem> {
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) throw new Error('未登录');

  const { error: upsertError } = await supabase.from('review_items').upsert(
    {
      user_id: user.id,
      entry_key: entry.id,
      entry,
      direction,
      state: 'new',
      due_at: new Date().toISOString(),
    },
    { onConflict: 'user_id,entry_key,direction', ignoreDuplicates: true },
  );
  if (upsertError) throw upsertError;

  const { data, error } = await supabase
    .from('review_items')
    .select('*')
    .eq('user_id', user.id)
    .eq('entry_key', entry.id)
    .eq('direction', direction)
    .single();
  if (error) throw error;
  return data as ReviewItem;
}

export async function countStudyState(plan: StudyPlan): Promise<{
  due: number;
  newAvailable: number;
  learned: number;
  hidden: number;
}> {
  const now = new Date().toISOString();
  const [dueResult, learnedResult, existingResult, hiddenSet, dict] = await Promise.all([
    supabase
      .from('review_items')
      .select('id', { count: 'exact', head: true })
      .neq('state', 'suspended')
      .lte('due_at', now),
    supabase.from('review_items').select('id', { count: 'exact', head: true }).gt('reps', 0),
    supabase.from('review_items').select('entry_key'),
    hiddenKeys(),
    loadDictionary(),
  ]);

  const existing = new Set(((existingResult.data ?? []) as { entry_key: string }[]).map((row) => row.entry_key));
  const newAvailable = dict.entries.filter((entry) => !existing.has(entry.id) && !hiddenSet.has(entry.id)).length;

  return {
    due: dueResult.count ?? 0,
    newAvailable: Math.min(newAvailable, plan.daily_new),
    learned: learnedResult.count ?? 0,
    hidden: hiddenSet.size,
  };
}

export async function buildQueue(mode: 'new' | 'review' | 'mixed', plan: StudyPlan): Promise<QueueCard[]> {
  const dict = await loadDictionary();
  const hidden = await hiddenKeys();
  const cards: QueueCard[] = [];

  if (mode !== 'new') {
    const { data, error } = await supabase
      .from('review_items')
      .select('*')
      .neq('state', 'suspended')
      .lte('due_at', new Date().toISOString())
      .order('due_at', { ascending: true })
      .limit(plan.daily_review);
    if (error) throw error;
    for (const row of (data ?? []) as ReviewItem[]) {
      const entry = resolveEntry(row, dict.entries);
      if (!entry || hidden.has(row.entry_key)) continue;
      cards.push({ item: row, entry, mode: row.reps > 0 ? 'review' : 'new' });
    }
  }

  if (mode !== 'review') {
    const { data: mine } = await supabase.from('review_items').select('entry_key');
    const existing = new Set(((mine ?? []) as { entry_key: string }[]).map((row) => row.entry_key));
    const fresh = dict.entries.filter((entry) => !existing.has(entry.id) && !hidden.has(entry.id)).slice(0, plan.daily_new);
    for (const entry of fresh) {
      const created = await ensureReviewItem(entry);
      cards.push({ item: created, entry, mode: 'new' });
    }
  }

  if (mode === 'mixed') {
    const seen = new Set<string>();
    return cards.filter((card) => {
      if (seen.has(card.item.entry_key)) return false;
      seen.add(card.item.entry_key);
      return true;
    });
  }
  return cards;
}

function resolveEntry(item: ReviewItem, entries: DictEntry[]): DictEntry | null {
  const snapshot = item.entry as Partial<DictEntry> | null;
  if (snapshot && typeof snapshot.term === 'string' && Array.isArray(snapshot.meanings)) {
    return snapshot as DictEntry;
  }
  return entries.find((entry) => entry.id === item.entry_key) ?? null;
}

export async function startSession(
  mode: 'new' | 'review' | 'mixed',
  planId: string | null,
): Promise<string> {
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) throw new Error('未登录');
  const { data, error } = await supabase
    .from('study_sessions')
    .insert({ user_id: user.id, plan_id: planId, mode, status: 'active' })
    .select('id')
    .single();
  if (error) throw error;
  return (data as { id: string }).id;
}

export async function gradeCard(
  card: QueueCard,
  grade: Grade,
  sessionId: string,
  elapsedMs: number,
): Promise<void> {
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) throw new Error('未登录');

  const next = schedule(
    {
      state: card.item.state,
      stability: card.item.stability,
      difficulty: card.item.difficulty,
      reps: card.item.reps,
      lapses: card.item.lapses,
    },
    grade,
  );

  const { error: updateError } = await supabase
    .from('review_items')
    .update({
      state: next.state,
      stability: next.stability,
      difficulty: next.difficulty,
      due_at: next.due_at,
      reps: next.reps,
      lapses: next.lapses,
      last_grade: grade,
    })
    .eq('id', card.item.id);
  if (updateError) throw updateError;

  const { error: answerError } = await supabase.from('study_answers').insert({
    session_id: sessionId,
    user_id: user.id,
    review_item_id: card.item.id,
    entry_key: card.item.entry_key,
    mode: card.mode,
    grade,
    correct: grade > 0,
    elapsed_ms: Math.max(0, Math.round(elapsedMs)),
  });
  if (answerError) throw answerError;
}

export async function finishSession(sessionId: string, durationMs: number): Promise<void> {
  const { error } = await supabase.rpc('finish_study_session', {
    p_session_id: sessionId,
    p_duration_ms: Math.max(0, Math.round(durationMs)),
  });
  if (error) throw error;
}

export async function abandonSession(sessionId: string): Promise<void> {
  await supabase.from('study_sessions').update({ status: 'abandoned', ended_at: new Date().toISOString() }).eq('id', sessionId);
}

export async function getDailyStats(days = 30): Promise<DailyStat[]> {
  const from = new Date();
  from.setDate(from.getDate() - (days - 1));
  const { data, error } = await supabase
    .from('daily_stats')
    .select('*')
    .gte('stat_date', localDateKey(from))
    .order('stat_date', { ascending: true });
  if (error) throw error;
  return (data ?? []) as DailyStat[];
}

export async function getTodayStat(): Promise<DailyStat | null> {
  const { data, error } = await supabase
    .from('daily_stats')
    .select('*')
    .eq('stat_date', localDateKey())
    .maybeSingle();
  if (error) throw error;
  return (data as DailyStat | null) ?? null;
}

export async function getDuePreview(limit = 5): Promise<QueueCard[]> {
  const dict = await loadDictionary();
  const { data, error } = await supabase
    .from('review_items')
    .select('*')
    .neq('state', 'suspended')
    .lte('due_at', new Date().toISOString())
    .order('due_at', { ascending: true })
    .limit(limit);
  if (error) throw error;
  const cards: QueueCard[] = [];
  for (const row of (data ?? []) as ReviewItem[]) {
    const entry = resolveEntry(row, dict.entries);
    if (entry) cards.push({ item: row, entry, mode: row.reps > 0 ? 'review' : 'new' });
  }
  return cards;
}

export async function getSessionResult(sessionId: string): Promise<{
  session: {
    id: string;
    mode: string;
    status: string;
    new_count: number;
    review_count: number;
    correct_count: number;
    wrong_count: number;
    duration_ms: number;
    started_at: string;
    ended_at: string | null;
  } | null;
  answers: { entry_key: string; grade: number; correct: boolean; elapsed_ms: number; mode: string }[];
}> {
  const [sessionResult, answersResult] = await Promise.all([
    supabase
      .from('study_sessions')
      .select('id,mode,status,new_count,review_count,correct_count,wrong_count,duration_ms,started_at,ended_at')
      .eq('id', sessionId)
      .maybeSingle(),
    supabase
      .from('study_answers')
      .select('entry_key,grade,correct,elapsed_ms,mode')
      .eq('session_id', sessionId)
      .order('answered_at', { ascending: true }),
  ]);
  if (sessionResult.error) throw sessionResult.error;
  if (answersResult.error) throw answersResult.error;
  return {
    session: sessionResult.data as never,
    answers: (answersResult.data ?? []) as never,
  };
}
