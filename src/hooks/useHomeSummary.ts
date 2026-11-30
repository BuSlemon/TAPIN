import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';

export type HomeSummary = {
  loading: boolean;
  newGoal: number;
  reviewGoal: number;
  newDone: number;
  reviewDone: number;
  accuracy: number;
  streak: number;
  dueCount: number;
  unreadCount: number;
  planId: string | null;
};

type PlanRow = { id: string; daily_new: number; daily_review: number };
type DailyRow = { new_learned: number | null; reviewed: number | null; correct: number | null; wrong: number | null; streak: number | null };

const EMPTY: HomeSummary = {
  loading: true,
  newGoal: 10,
  reviewGoal: 30,
  newDone: 0,
  reviewDone: 0,
  accuracy: 0,
  streak: 0,
  dueCount: 0,
  unreadCount: 0,
  planId: null,
};

function todayKey() {
  const now = new Date();
  const offset = now.getTimezoneOffset();
  return new Date(now.getTime() - offset * 60_000).toISOString().slice(0, 10);
}

export function useHomeSummary() {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [summary, setSummary] = useState<HomeSummary>(EMPTY);

  const refresh = useCallback(async () => {
    if (!userId) {
      setSummary({ ...EMPTY, loading: false });
      return;
    }
    const today = todayKey();
    const [planRes, statsRes, dueRes, unreadRes] = await Promise.all([
      supabase
        .from('study_plans')
        .select('id, daily_new, daily_review')
        .eq('user_id', userId)
        .eq('is_active', true)
        .order('created_at', { ascending: false })
        .limit(1),
      supabase
        .from('daily_stats')
        .select('new_learned, reviewed, correct, wrong, streak')
        .eq('user_id', userId)
        .eq('stat_date', today)
        .limit(1),
      supabase
        .from('review_items')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .lte('due_at', new Date().toISOString()),
      supabase
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .is('read_at', null),
    ]);

    const plan = ((planRes.data ?? []) as PlanRow[])[0];
    const daily = ((statsRes.data ?? []) as DailyRow[])[0];
    const answered = (daily?.correct ?? 0) + (daily?.wrong ?? 0);
    setSummary({
      loading: false,
      newGoal: plan?.daily_new ?? 10,
      reviewGoal: plan?.daily_review ?? 30,
      newDone: daily?.new_learned ?? 0,
      reviewDone: daily?.reviewed ?? 0,
      accuracy: answered > 0 ? Math.round(((daily?.correct ?? 0) / answered) * 100) : 0,
      streak: daily?.streak ?? 0,
      dueCount: dueRes.count ?? (dueRes.data ? dueRes.data.length : 0),
      unreadCount: unreadRes.count ?? (unreadRes.data ? unreadRes.data.length : 0),
      planId: plan?.id ?? null,
    });
  }, [userId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { summary, refresh };
}
