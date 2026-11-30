// TAPIN · AI 学习助手
// 读取 AI_BASE_URL / AI_API_KEY / AI_MODEL 秘密，调用 OpenAI 兼容的 /chat/completions。
// 密钥只在 Edge Function 运行时可用，绝不下发到浏览器。

import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const DAILY_LIMIT = 50;
const MAX_MESSAGE = 4000;
const CONTEXT_MESSAGES = 20;

type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string };

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

function fail(code: string, message: string, status: number) {
  return json({ error: { code, message } }, status);
}

function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return fail('METHOD_NOT_ALLOWED', '仅支持 POST', 405);

  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) return fail('UNAUTHORIZED', '请先登录', 401);

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const {
    data: { user },
    error: authError,
  } = await userClient.auth.getUser();
  if (authError || !user) return fail('UNAUTHORIZED', '登录状态已失效', 401);

  let payload: { thread_id?: string; message?: string };
  try {
    payload = await req.json();
  } catch {
    return fail('BODY_INVALID', '请求体不是合法 JSON', 400);
  }

  const threadId = payload.thread_id?.trim();
  const message = payload.message?.trim();
  if (!threadId) return fail('THREAD_REQUIRED', '缺少会话 ID', 400);
  if (!message) return fail('MESSAGE_REQUIRED', '请输入内容', 400);
  if (message.length > MAX_MESSAGE) return fail('MESSAGE_TOO_LONG', `单条消息不能超过 ${MAX_MESSAGE} 字`, 400);

  const { data: thread, error: threadError } = await userClient
    .from('ai_threads')
    .select('id,title,archived')
    .eq('id', threadId)
    .eq('user_id', user.id)
    .maybeSingle();

  if (threadError) return fail('THREAD_READ_FAILED', threadError.message, 500);
  if (!thread) return fail('THREAD_NOT_FOUND', '会话不存在或无权访问', 404);
  if (thread.archived) return fail('THREAD_ARCHIVED', '该会话已归档', 400);

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: usage } = await admin
    .from('ai_usage_daily')
    .select('requests,input_tokens,output_tokens')
    .eq('user_id', user.id)
    .eq('usage_date', todayKey())
    .maybeSingle();

  if ((usage?.requests ?? 0) >= DAILY_LIMIT) {
    return fail('AI_RATE_LIMITED', `今日 AI 次数已用完（${DAILY_LIMIT} 次），明天再来。`, 429);
  }

  const apiKey = Deno.env.get('AI_API_KEY');
  if (!apiKey) {
    return fail('AI_NOT_CONFIGURED', 'AI 服务尚未配置，请联系管理员设置 AI_API_KEY。', 503);
  }

  const baseUrl = (Deno.env.get('AI_BASE_URL') ?? 'https://api.openai.com/v1').replace(/\/+$/, '');
  const model = Deno.env.get('AI_MODEL') ?? 'gpt-4o-mini';

  const { data: history } = await userClient
    .from('ai_messages')
    .select('role,content,created_at')
    .eq('thread_id', threadId)
    .order('created_at', { ascending: false })
    .limit(CONTEXT_MESSAGES);

  const previous: ChatMessage[] = (history ?? [])
    .reverse()
    .map((row) => {
      const content =
        typeof row.content === 'string'
          ? row.content
          : (row.content as { text?: string } | null)?.text ?? '';
      return { role: row.role as ChatMessage['role'], content };
    })
    .filter((row) => row.role !== 'system' && row.content.trim().length > 0);

  const { data: profile } = await userClient
    .from('profiles')
    .select('display_name')
    .eq('id', user.id)
    .maybeSingle();

  const system: ChatMessage = {
    role: 'system',
    content: [
      '你是 TAPIN 的日语学习助手，面向中文母语的日语学习者。',
      '回答用简体中文，日语例句保留原文并给假名与中文释义。',
      '讲解语法时给出结构、接续、语气和使用场景，必要时对比相近表达。',
      '不确定的内容要明确说明，不要编造词义或考试信息。',
      '回答保持紧凑，先给结论，再举例。',
      `当前学习者昵称：${profile?.display_name ?? '学习者'}。`,
    ].join('\n'),
  };

  const messages: ChatMessage[] = [system, ...previous, { role: 'user', content: message }];

  let upstream: Response;
  try {
    upstream = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: 0.7,
        max_tokens: 800,
      }),
      signal: AbortSignal.timeout(45_000),
    });
  } catch (error) {
    return fail('AI_NETWORK', `AI 服务连接失败：${(error as Error).message}`, 502);
  }

  if (!upstream.ok) {
    const detail = await upstream.text().catch(() => '');
    const status = upstream.status === 429 ? 429 : 502;
    return fail('AI_UPSTREAM', `AI 服务返回 ${upstream.status}${detail ? `：${detail.slice(0, 200)}` : ''}`, status);
  }

  const result = await upstream.json().catch(() => null);
  const reply: string | undefined = result?.choices?.[0]?.message?.content;
  if (!reply || !reply.trim()) return fail('AI_EMPTY', 'AI 没有返回内容，请重试。', 502);

  // 助手消息由前端在拿到 reply 后落库，保证只写入一次；这里只更新会话时间与用量。
  await userClient
    .from('ai_threads')
    .update({ last_message_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq('id', threadId)
    .eq('user_id', user.id);

  const inputTokens = Number(result?.usage?.prompt_tokens ?? 0);
  const outputTokens = Number(result?.usage?.completion_tokens ?? 0);
  await admin.from('ai_usage_daily').upsert(
    {
      user_id: user.id,
      usage_date: todayKey(),
      requests: Number(usage?.requests ?? 0) + 1,
      input_tokens: Number(usage?.input_tokens ?? 0) + inputTokens,
      output_tokens: Number(usage?.output_tokens ?? 0) + outputTokens,
    },
    { onConflict: 'user_id,usage_date' },
  );

  return json({ reply });
});
