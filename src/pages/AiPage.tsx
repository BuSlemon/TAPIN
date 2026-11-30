import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  Inline,
  List,
  ListRow,
  Notice,
  Page,
  PageHeader,
  Spinner,
  Stack,
  TextArea,
} from '../ui';
import { supabase } from '../lib/supabase';
import { errorMessage, formatDate, localDateKey, relativeTime } from '../lib/utils';

type Thread = {
  id: string;
  title: string;
  archived: boolean;
  last_message_at: string;
  created_at: string;
};

type Message = {
  id: string;
  thread_id: string;
  role: 'user' | 'assistant' | 'system';
  content: { text?: string } | null;
  created_at: string;
};

const STARTERS = [
  '解释一下「は」和「が」的区别',
  '用 N5 词汇帮我写三段自我介绍',
  '帮我分析这句日语错在哪里：私は学校を行きます',
  '今天想练习动词て形，请出五道题',
];

const FALLBACK_TEXT =
  'AI 助手暂时未接入模型密钥，无法生成新的回复。你的问题已经保存，等管理员在云端配置模型密钥后即可继续对话。\n\n在此期间，可以先用辞书查词、用学习计划复习，或在社区房间与其他学习者交流。';

export function AiPage() {
  const [threads, setThreads] = useState<Thread[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [aiAvailable, setAiAvailable] = useState<boolean | null>(null);
  const [usage, setUsage] = useState(0);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const activeThread = useMemo(() => threads.find((thread) => thread.id === activeId) ?? null, [activeId, threads]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [threadResult, usageResult] = await Promise.all([
          supabase
            .from('ai_threads')
            .select('id,title,archived,last_message_at,created_at')
            .eq('archived', false)
            .order('last_message_at', { ascending: false }),
          supabase.from('ai_usage_daily').select('requests').eq('usage_date', localDateKey()).maybeSingle(),
        ]);
        if (threadResult.error) throw threadResult.error;
        if (!active) return;
        const list = (threadResult.data ?? []) as Thread[];
        setThreads(list);
        setUsage((usageResult.data as { requests: number } | null)?.requests ?? 0);
        if (list.length) setActiveId(list[0].id);
      } catch (err) {
        if (active) setError(errorMessage(err));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    if (!activeId) {
      setMessages([]);
      return;
    }
    (async () => {
      const { data, error: queryError } = await supabase
        .from('ai_messages')
        .select('id,thread_id,role,content,created_at')
        .eq('thread_id', activeId)
        .order('created_at', { ascending: true });
      if (queryError) {
        if (active) setError(errorMessage(queryError));
        return;
      }
      if (active) setMessages((data ?? []) as Message[]);
    })();
    return () => {
      active = false;
    };
  }, [activeId]);

  useEffect(() => {
    const node = scrollRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages]);

  async function createThread(): Promise<Thread | null> {
    const { data: userData } = await supabase.auth.getUser();
    if (!userData.user) throw new Error('未登录');
    const { data, error: insertError } = await supabase
      .from('ai_threads')
      .insert({ user_id: userData.user.id, title: '新对话' })
      .select('id,title,archived,last_message_at,created_at')
      .single();
    if (insertError) throw insertError;
    const thread = data as Thread;
    setThreads((prev) => [thread, ...prev]);
    setActiveId(thread.id);
    setMessages([]);
    return thread;
  }

  async function newThread() {
    setError('');
    try {
      await createThread();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function archive(thread: Thread) {
    if (!window.confirm(`归档对话「${thread.title}」？`)) return;
    try {
      const { error: updateError } = await supabase.from('ai_threads').update({ archived: true }).eq('id', thread.id);
      if (updateError) throw updateError;
      setThreads((prev) => prev.filter((item) => item.id !== thread.id));
      if (activeId === thread.id) {
        const next = threads.find((item) => item.id !== thread.id) ?? null;
        setActiveId(next?.id ?? null);
      }
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function send(text: string) {
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const { data: userData } = await supabase.auth.getUser();
      const user = userData.user;
      if (!user) throw new Error('未登录');
      let thread = activeThread;
      if (!thread) thread = await createThread();
      if (!thread) throw new Error('无法创建对话');
      const threadId = thread.id;

      const { data: inserted, error: insertError } = await supabase
        .from('ai_messages')
        .insert({ thread_id: threadId, user_id: user.id, role: 'user', content: { text: body } })
        .select('id,thread_id,role,content,created_at')
        .single();
      if (insertError) throw insertError;
      setMessages((prev) => [...prev, inserted as Message]);
      setInput('');

      const nextTitle = thread.title === '新对话' ? body.slice(0, 24) : thread.title;
      const { error: touchError } = await supabase
        .from('ai_threads')
        .update({ title: nextTitle, last_message_at: new Date().toISOString() })
        .eq('id', threadId);
      if (!touchError) {
        setThreads((prev) =>
          prev.map((item) =>
            item.id === threadId ? { ...item, title: nextTitle, last_message_at: new Date().toISOString() } : item,
          ),
        );
      }

      let reply = FALLBACK_TEXT;
      let degraded = aiAvailable === false;
      if (aiAvailable !== false) {
        try {
          const { data: runData, error: runError } = await supabase.functions.invoke('ai-chat', {
            body: { thread_id: threadId, message: body },
          });
          if (runError) throw runError;
          const payload = runData as { reply?: unknown; content?: unknown; message?: unknown } | null;
          const candidate = payload?.reply ?? payload?.content ?? payload?.message;
          if (typeof candidate === 'string' && candidate.trim()) {
            reply = candidate;
            setAiAvailable(true);
            degraded = false;
          } else {
            setAiAvailable(false);
            degraded = true;
          }
        } catch (err) {
          console.warn('AI 调用失败', err);
          setAiAvailable(false);
          degraded = true;
        }
      }

      if (degraded) {
        setNotice('本次回复为离线提示：AI 模型密钥尚未配置。');
      }

      const { data: assistantRow, error: assistantError } = await supabase
        .from('ai_messages')
        .insert({ thread_id: threadId, user_id: user.id, role: 'assistant', content: { text: reply } })
        .select('id,thread_id,role,content,created_at')
        .single();
      if (assistantError) throw assistantError;
      setMessages((prev) => [...prev, assistantRow as Message]);
      if (!degraded) setUsage((prev) => prev + 1);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function onKeyDown(event: ReactKeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void send(input);
    }
  }

  return (
    <Page>
      <Stack gap="lg">
        <PageHeader
          eyebrow="AI"
          title="AI 助手"
          description="日语答疑、例句与练习建议。对话只对当前账号可见。"
          actions={
            <Button variant="primary" size="sm" onClick={() => void newThread()}>
              新对话
            </Button>
          }
        />

        {error ? <Notice tone="error">{error}</Notice> : null}
        {notice ? <Notice tone="warning">{notice}</Notice> : null}
        {aiAvailable === false ? (
          <Notice tone="info">
            <Inline gap="sm" justify="between" wrap>
              <span>云端 AI 模型尚未配置，当前会保存你的提问并返回离线提示。</span>
              <ButtonLink to="/status" size="sm">
                查看运行状态
              </ButtonLink>
            </Inline>
          </Notice>
        ) : null}

        <div className="tp-notes-layout tp-ai-layout">
          <Card padded={false}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '12px 16px',
                borderBottom: '1px solid var(--border-secondary)',
              }}
            >
              <span className="tp-small tp-muted">对话记录</span>
              <span className="tp-caption" style={{ marginLeft: 'auto' }}>
                今日 {usage} 次
              </span>
            </div>
            {loading ? (
              <div style={{ display: 'grid', placeItems: 'center', padding: 32 }}>
                <Spinner label="加载对话" />
              </div>
            ) : threads.length === 0 ? (
              <p className="tp-small tp-muted" style={{ padding: '16px' }}>
                还没有对话，点击右上角「新对话」开始。
              </p>
            ) : (
              <List>
                {threads.map((thread) => (
                  <ListRow
                    key={thread.id}
                    active={activeId === thread.id}
                    onClick={() => setActiveId(thread.id)}
                    title={thread.title}
                    meta={relativeTime(thread.last_message_at)}
                  />
                ))}
              </List>
            )}
          </Card>

          <div className="tp-chat">
            <div className="tp-chat__head">
              <div className="tp-chat__id">
                <div>
                  <div className="tp-chat__title">{activeThread?.title ?? 'AI 学习助手'}</div>
                  <div className="tp-chat__sub">
                    {activeThread ? `创建于 ${formatDate(activeThread.created_at)}` : '选择或新建一个对话'}
                  </div>
                </div>
              </div>
              <Inline gap="xs">
                <Badge tone={aiAvailable === false ? 'warning' : aiAvailable ? 'success' : 'brand'}>
                  {aiAvailable === false ? '离线模式' : aiAvailable ? '在线' : '待连接'}
                </Badge>
                {activeThread ? (
                  <Button variant="ghost" size="sm" onClick={() => void archive(activeThread)}>
                    归档
                  </Button>
                ) : null}
              </Inline>
            </div>

            <div className="tp-chat__log" ref={scrollRef}>
              {messages.length === 0 ? (
                <div className="tp-chat__empty">
                  <p className="tp-card-title">今天想练什么？</p>
                  <p style={{ marginTop: 6 }}>选一个话题开始，或者直接输入你的问题。</p>
                  <Stack gap="xs">
                    {STARTERS.map((starter) => (
                      <Button key={starter} variant="outline" size="sm" block onClick={() => setInput(starter)}>
                        {starter}
                      </Button>
                    ))}
                  </Stack>
                </div>
              ) : (
                messages.map((message) => {
                  const own = message.role === 'user';
                  return (
                    <div key={message.id} className={`tp-msg${own ? ' is-mine' : ''}`}>
                      <div className="tp-msg__meta">
                        {own ? '我' : message.role === 'assistant' ? 'AI 助手' : '系统'} ·{' '}
                        {relativeTime(message.created_at)}
                      </div>
                      <div className="tp-msg__bubble">{message.content?.text ?? ''}</div>
                    </div>
                  );
                })
              )}
              {busy ? (
                <div className="tp-msg">
                  <div className="tp-msg__meta">AI 助手</div>
                  <div className="tp-msg__bubble">正在组织回答…</div>
                </div>
              ) : null}
            </div>

            <div className="tp-chat__composer">
              <TextArea
                rows={2}
                maxLength={2000}
                placeholder="用中文或日语提问，Enter 发送，Shift+Enter 换行"
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={onKeyDown}
              />
              <Button variant="primary" type="button" onClick={() => void send(input)} disabled={busy || !input.trim()}>
                发送
              </Button>
            </div>
            <p className="tp-caption" style={{ padding: '8px 14px', borderTop: '1px solid var(--border-secondary)' }}>
              AI 回复仅供学习参考；重要语法请以教材与辞书为准。今日已使用 {usage} 次。
            </p>
          </div>
        </div>
      </Stack>
    </Page>
  );
}
