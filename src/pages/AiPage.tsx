import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Page } from '../components/AppShell';
import { Notice, PageTitle } from '../components/ui';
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
          supabase.from('ai_threads').select('id,title,archived,last_message_at,created_at').eq('archived', false).order('last_message_at', { ascending: false }),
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
        setThreads((prev) => prev.map((item) => (item.id === threadId ? { ...item, title: nextTitle, last_message_at: new Date().toISOString() } : item)));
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

  function onKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void send(input);
    }
  }

  return (
    <Page className="ai-page">
      <PageTitle
        title="AI 助手"
        sub="日语答疑、例句与练习建议。对话只对当前账号可见。"
        action={
          <button className="btn btn-primary btn-sm" type="button" onClick={() => void newThread()}>
            新对话
          </button>
        }
      />
      {error ? <Notice tone="error">{error}</Notice> : null}
      {notice ? <Notice tone="warning">{notice}</Notice> : null}
      {aiAvailable === false ? (
        <Notice tone="info">
          云端 AI 模型尚未配置，当前会保存你的提问并返回离线提示。配置说明见{' '}
          <Link className="link" to="/status">
            运行状态
          </Link>
          。
        </Notice>
      ) : null}

      <div className="ai-layout">
        <aside className="card card-flush ai-threads">
          <div className="ai-thread-head">
            <span className="small muted">对话记录</span>
            <span className="spacer" />
            <span className="badge">今日 {usage} 次</span>
          </div>
          {loading ? (
            <div className="empty">
              <div className="spinner" />
            </div>
          ) : threads.length === 0 ? (
            <div className="empty">
              <div className="small muted">还没有对话</div>
            </div>
          ) : (
            <ul className="ai-thread-list">
              {threads.map((thread) => (
                <li key={thread.id}>
                  <button
                    type="button"
                    className={`ai-thread${activeId === thread.id ? ' active' : ''}`}
                    onClick={() => setActiveId(thread.id)}
                  >
                    <span className="ai-thread-title">{thread.title}</span>
                    <span className="tiny muted">{relativeTime(thread.last_message_at)}</span>
                  </button>
                  {activeId === thread.id ? (
                    <button className="ai-thread-archive" type="button" onClick={() => void archive(thread)}>
                      归档
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </aside>

        <section className="card ai-chat">
          <div className="ai-chat-head">
            <div>
              <div className="card-title">{activeThread?.title ?? 'AI 学习助手'}</div>
              <div className="tiny muted">
                {activeThread ? `创建于 ${formatDate(activeThread.created_at)}` : '选择或新建一个对话'}
              </div>
            </div>
            <span className="spacer" />
            <span className={`badge ${aiAvailable === false ? 'badge-warn' : 'badge-brand'}`}>
              {aiAvailable === false ? '离线模式' : aiAvailable ? '在线' : '待连接'}
            </span>
          </div>

          <div className="ai-messages" ref={scrollRef}>
            {messages.length === 0 ? (
              <div className="ai-welcome">
                <div className="ai-orb">AI</div>
                <h2>今天想练什么？</h2>
                <p className="small muted">选一个话题开始，或者直接输入你的问题。</p>
                <div className="ai-starters">
                  {STARTERS.map((starter) => (
                    <button key={starter} type="button" className="ai-starter" onClick={() => setInput(starter)}>
                      {starter}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((message) => (
                <div key={message.id} className={`ai-message ai-${message.role}`}>
                  <div className="ai-bubble">
                    {message.content?.text ?? ''}
                    <div className="ai-time">{relativeTime(message.created_at)}</div>
                  </div>
                </div>
              ))
            )}
            {busy ? (
              <div className="ai-message ai-assistant">
                <div className="ai-bubble ai-thinking">
                  <span className="spinner" />
                  正在组织回答…
                </div>
              </div>
            ) : null}
          </div>

          <div className="ai-composer">
            <textarea
              className="input textarea"
              rows={2}
              placeholder="用中文或日语提问，Enter 发送，Shift+Enter 换行"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={onKeyDown}
              maxLength={2000}
            />
            <button className="btn btn-primary" type="button" onClick={() => void send(input)} disabled={busy || !input.trim()}>
              发送
            </button>
          </div>
          <div className="tiny muted">
            AI 回复仅供学习参考；重要语法请以教材与辞书为准。今日已使用 {usage} 次。
          </div>
        </section>
      </div>
    </Page>
  );
}
