import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createMockSupabase } from '../mocks/supabase-mock';

const url = import.meta.env.VITE_SUPABASE_URL;
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export const isSupabaseConfigured = Boolean(url && publishableKey);

/**
 * 配置了 Supabase 环境变量时使用真实客户端；
 * 否则回退到本地 Mock Adapter（W0 阶段默认），保证前端可以独立运行。
 */
export const supabase = (isSupabaseConfigured
  ? createClient(url, publishableKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: 'pkce',
      },
    })
  : createMockSupabase()) as unknown as SupabaseClient;

export const isMockMode = !isSupabaseConfigured;
