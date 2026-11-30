import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Badge,
  Button,
  Dialog,
  Empty,
  Icon,
  IconButton,
  Input,
  Notice,
  Select,
  Spinner,
  Textarea,
  cx,
  useToast,
} from '../ds';
import { useAuth } from '../lib/auth';
import { supabase } from '../lib/supabase';
import { errorMessage, localDateKey, relativeTime } from '../lib/utils';
import { useMotionPrefs } from '../motion';
import '../styles/ai.css';

type Workspace = 'ai' | 'rooms';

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

type Room = {
  id: string;
  slug: string;
  name: string;
  topic: string;
  visibility: 'public' | 'private';
  owner_id: string;
  member_count: number;
  ai_enabled: boolean;
  created_at: string;
};

type RoomMessage = {
  id: string;
  room_id: string;
  user_id: string | null;
  kind: 'text' | 'ai' | 'system';
  body: { text?: string } | null;
  seq: number;
  created_at: string;
};

type Member = {
  user_id: string;
  display_name: string;
  role: 'owner' | 'admin' | 'member';
  joined_at: string;
};

type RoomAiConfig = {
  room_id: string;
  mode: 'official' | 'custom';
  enabled: boolean;
  endpoint: string;
  model: string;
  format: 'auto' | 'openai' | 'anthropic';
  key_hint: string;
  has_key: boolean;
  verified_at: string | null;
  updated_at: string;
  can_edit: boolean;
};

type ConfigDraft = {
  mode: 'official' | 'custom';
  enabled: boolean;
  endpoint: string;
  model: string;
  format: 'auto' | 'openai' | 'anthropic';
  apiKey: string;
};

const STARTERS = [
  '解释一下「は」和「が」的区别',
  '用 N5 词汇帮我写三段自我介绍',
  '帮我分析这句日语错在哪里：私は学校を行きます',
  '今天想练习动词て形，请出五道题',
];

const FALLBACK_TEXT =
  'AI 助手暂时未接入模型密钥，无法生成新的回复。你的问题已经保存，等管理员在云端配置模型密钥后即可继续对话。\n\n在此期间，可以先用辞书查词、用学习计划复习，或在聊天室里与其他学习者交流。';

const EMPTY_DRAFT: ConfigDraft = {
  mode: 'official',
  enabled: true,
  endpoint: '',
  model: '',
  format: 'auto',
  apiKey: '',
};

function initial(text: string) {
  return (text.trim()[0] ?? '·').toUpperCase();
}

function roomSubtitle(room: Room) {
  const parts = [
    room.visibility === 'public' ? '公开房间' : '私密房间',
    `${room.member_count} 位成员`,
    room.ai_enabled ? '房间 AI 已启用' : '房间 AI 已关闭',
  ];
  return parts.join(' · ');
}

/* ------------------------------------------------------------------ */
/* AI / CHAT 工作区                                                    */
/* ------------------------------------------------------------------ */

export function AiPage() {
  const [params, setParams] = useSearchParams();
  const { user } = useAuth();
  const { reduced } = useMotionPrefs();
  const toast = useToast();
  const workspace: Workspace = params.get('tab') === 'rooms' ? 'rooms' : 'ai';
  const activeRoomId = params.get('room');

  /* 个人 AI 对话 */
  const [threads, setThreads] = useState<Thread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState(params.get('q') ?? '');
  const [busy, setBusy] = useState(false);
  const [typing, setTyping] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [aiAvailable, setAiAvailable] = useState<boolean | null>(null);
  const [usage, setUsage] = useState(0);

  /* 聊天室 */
  const [rooms, setRooms] = useState<Room[]>([]);
  const [joined, setJoined] = useState<Set<string>>(new Set());
  const [room, setRoom] = useState<Room | null>(null);
  const [roomMessages, setRoomMessages] = useState<RoomMessage[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [roomConfig, setRoomConfig] = useState<RoomAiConfig | null>(null);
  const [isMember, setIsMember] = useState(false);
  const [roomInput, setRoomInput] = useState('');
  const [roomLoading, setRoomLoading] = useState(false);
  const [roomError, setRoomError] = useState('');
  const [rtState, setRtState] = useState('');

  /* 浮层 */
  const [panel, setPanel] = useState<'members' | 'invite' | 'config' | 'create' | 'browse' | null>(null);
  const [configDraft, setConfigDraft] = useState<ConfigDraft>(EMPTY_DRAFT);
  const [configBusy, setConfigBusy] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteBusy, setInviteBusy] = useState(false);
  const [roomSearch, setRoomSearch] = useState('');
  const [createForm, setCreateForm] = useState({ name: '', topic: '', visibility: 'public' as 'public' | 'private' });
  const [createBusy, setCreateBusy] = useState(false);

  const logRef = useRef<HTMLDivElement | null>(null);
  const roomLogRef = useRef<HTMLDivElement | null>(null);

  const activeThread = useMemo(
    () => threads.find((thread) => thread.id === activeThreadId) ?? null,
    [activeThreadId, threads],
  );
  const memberNames = useMemo(
    () => new Map(members.map((member) => [member.user_id, member.display_name])),
    [members],
  );
  const filteredRooms = useMemo(() => {
    const q = roomSearch.trim().toLowerCase();
    if (!q) return rooms;
    return rooms.filter((item) => `${item.name} ${item.topic}`.toLowerCase().includes(q));
  }, [roomSearch, rooms]);

  function switchWorkspace(next: Workspace) {
    setPanel(null);
    setError('');
    setRoomError('');
    if (next === 'rooms') setParams({ tab: 'rooms' });
    else setParams({});
  }

  function openRoom(id: string) {
    setParams({ tab: 'rooms', room: id });
    setRoomError('');
  }

  /* ---------------- 初次加载：对话 + 房间 ---------------- */
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [threadResult, usageResult, roomResult, memberResult] = await Promise.all([
          supabase
            .from('ai_threads')
            .select('id,title,archived,last_message_at,created_at')
            .eq('archived', false)
            .order('last_message_at', { ascending: false }),
          supabase.from('ai_usage_daily').select('requests').eq('usage_date', localDateKey()).maybeSingle(),
          supabase
            .from('rooms')
            .select('id,slug,name,topic,visibility,owner_id,member_count,ai_enabled,created_at')
            .order('member_count', { ascending: false })
            .order('created_at', { ascending: false }),
          supabase.from('room_members').select('room_id'),
        ]);
        if (threadResult.error) throw threadResult.error;
        if (!active) return;
        const list = (threadResult.data ?? []) as Thread[];
        setThreads(list);
        setUsage((usageResult.data as { requests: number } | null)?.requests ?? 0);
        if (list.length) setActiveThreadId(list[0].id);
        setRooms((roomResult.data ?? []) as Room[]);
        setJoined(new Set(((memberResult.data ?? []) as { room_id: string }[]).map((row) => row.room_id)));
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

  /* 从辞书携带问题进入 */
  useEffect(() => {
    const q = params.get('q');
    if (q) {
      setInput(q);
      setParams((prev) => {
        const copy = new URLSearchParams(prev);
        copy.delete('q');
        return copy;
      }, { replace: true });
    }
  }, [params, setParams]);

  /* ---------------- 对话消息 ---------------- */
  useEffect(() => {
    let active = true;
    if (!activeThreadId) {
      setMessages([]);
      return;
    }
    (async () => {
      const { data, error: queryError } = await supabase
        .from('ai_messages')
        .select('id,thread_id,role,content,created_at')
        .eq('thread_id', activeThreadId)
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
  }, [activeThreadId]);

  useEffect(() => {
    const node = logRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages, typing]);

  useEffect(() => {
    const node = roomLogRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [roomMessages]);

  /* ---------------- 房间数据 ---------------- */
  useEffect(() => {
    let active = true;
    if (!activeRoomId) {
      setRoom(null);
      setRoomMessages([]);
      setMembers([]);
      setRoomConfig(null);
      setIsMember(false);
      return;
    }
    setRoomLoading(true);
    setRoomError('');
    (async () => {
      try {
        const [roomResult, messageResult, memberResult] = await Promise.all([
          supabase
            .from('rooms')
            .select('id,slug,name,topic,visibility,owner_id,member_count,ai_enabled,created_at')
            .eq('id', activeRoomId)
            .maybeSingle(),
          supabase
            .from('room_messages')
            .select('id,room_id,user_id,kind,body,seq,created_at')
            .eq('room_id', activeRoomId)
            .order('seq', { ascending: false })
            .limit(200),
          supabase.from('room_members').select('user_id,role').eq('room_id', activeRoomId).eq('user_id', user?.id ?? ''),
        ]);
        if (roomResult.error) throw roomResult.error;
        if (messageResult.error) throw messageResult.error;
        if (!active) return;
        setRoom((roomResult.data as Room | null) ?? null);
        setRoomMessages(((messageResult.data ?? []) as RoomMessage[]).slice().reverse());
        setIsMember(Boolean(memberResult.data?.length));

        const [memberOverview, configResult] = await Promise.all([
          supabase.rpc('room_member_overview', { p_room_id: activeRoomId }),
          supabase.rpc('room_ai_config', { p_room_id: activeRoomId }),
        ]);
        if (!active) return;
        if (!memberOverview.error) setMembers((memberOverview.data ?? []) as Member[]);
        else {
          const fallback = (memberResult.data ?? []) as { user_id: string; role: Member['role'] }[];
          setMembers(
            fallback.map((row) => ({
              user_id: row.user_id,
              display_name: '学习者',
              role: row.role,
              joined_at: new Date().toISOString(),
            })),
          );
        }
        if (!configResult.error) {
          const row = ((configResult.data ?? []) as RoomAiConfig[])[0] ?? null;
          setRoomConfig(row);
        } else {
          setRoomConfig(null);
        }
        if (memberResult.data?.length) {
          void supabase.rpc('mark_room_read', { p_room_id: activeRoomId });
        }
      } catch (err) {
        if (active) setRoomError(errorMessage(err));
      } finally {
        if (active) setRoomLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [activeRoomId, user?.id]);

  useEffect(() => {
    if (!activeRoomId || !isMember) return;
    const channel = supabase
      .channel(`room:${activeRoomId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'room_messages', filter: `room_id=eq.${activeRoomId}` },
        (payload) => {
          const incoming = payload.new as RoomMessage;
          setRoomMessages((prev) => (prev.some((item) => item.id === incoming.id) ? prev : [...prev, incoming]));
        },
      )
      .subscribe((state) => {
        if (state === 'SUBSCRIBED') setRtState('实时');
        else if (state === 'CHANNEL_ERROR') setRtState('重连中');
      });
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [activeRoomId, isMember]);

  /* ---------------- 个人 AI 行为 ---------------- */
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
    setActiveThreadId(thread.id);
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

  async function archiveThread(thread: Thread) {
    if (!window.confirm(`归档对话「${thread.title}」？归档后不会出现在列表中。`)) return;
    try {
      const { error: updateError } = await supabase.from('ai_threads').update({ archived: true }).eq('id', thread.id);
      if (updateError) throw updateError;
      setThreads((prev) => prev.filter((item) => item.id !== thread.id));
      if (activeThreadId === thread.id) {
        const next = threads.find((item) => item.id !== thread.id) ?? null;
        setActiveThreadId(next?.id ?? null);
      }
      toast.push('对话已归档', 'info');
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function sendMessage(text: string) {
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const { data: userData } = await supabase.auth.getUser();
      const current = userData.user;
      if (!current) throw new Error('未登录');
      let thread = activeThread;
      if (!thread) thread = await createThread();
      if (!thread) throw new Error('无法创建对话');
      const threadId = thread.id;

      const { data: inserted, error: insertError } = await supabase
        .from('ai_messages')
        .insert({ thread_id: threadId, user_id: current.id, role: 'user', content: { text: body } })
        .select('id,thread_id,role,content,created_at')
        .single();
      if (insertError) throw insertError;
      setMessages((prev) => [...prev, inserted as Message]);
      setInput('');
      setTyping(true);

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

      if (degraded) setNotice('本次回复为离线提示：AI 模型密钥尚未配置。');

      const { data: assistantRow, error: assistantError } = await supabase
        .from('ai_messages')
        .insert({ thread_id: threadId, user_id: current.id, role: 'assistant', content: { text: reply } })
        .select('id,thread_id,role,content,created_at')
        .single();
      if (assistantError) throw assistantError;
      setMessages((prev) => [...prev, assistantRow as Message]);
      if (!degraded) setUsage((prev) => prev + 1);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setTyping(false);
      setBusy(false);
    }
  }

  function onComposerKey(event: ReactKeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void sendMessage(input);
    }
  }

  /* ---------------- 房间行为 ---------------- */
  async function refreshMembers(roomId: string) {
    const { data } = await supabase.rpc('room_member_overview', { p_room_id: roomId });
    if (data) setMembers(data as Member[]);
  }

  async function refreshConfig(roomId: string) {
    const { data, error: configError } = await supabase.rpc('room_ai_config', { p_room_id: roomId });
    if (!configError) setRoomConfig(((data ?? []) as RoomAiConfig[])[0] ?? null);
  }

  async function joinRoom(target: Room) {
    setRoomError('');
    try {
      const { error: rpcError } = await supabase.rpc('join_room', { p_room_id: target.id });
      if (rpcError) throw rpcError;
      setJoined((prev) => new Set(prev).add(target.id));
      setRooms((prev) =>
        prev.map((item) => (item.id === target.id ? { ...item, member_count: item.member_count + 1 } : item)),
      );
      setPanel(null);
      openRoom(target.id);
    } catch (err) {
      setRoomError(errorMessage(err));
    }
  }

  async function createRoom() {
    if (!createForm.name.trim()) {
      setRoomError('请填写房间名称');
      return;
    }
    setCreateBusy(true);
    setRoomError('');
    try {
      const { data, error: rpcError } = await supabase.rpc('create_room', {
        p_name: createForm.name.trim(),
        p_topic: createForm.topic.trim(),
        p_visibility: createForm.visibility,
      });
      if (rpcError) throw rpcError;
      const created = data as Room;
      setRooms((prev) => [created, ...prev]);
      setJoined((prev) => new Set(prev).add(created.id));
      setCreateForm({ name: '', topic: '', visibility: 'public' });
      setPanel(null);
      openRoom(created.id);
      toast.push('聊天室已创建', 'correct');
    } catch (err) {
      setRoomError(errorMessage(err));
    } finally {
      setCreateBusy(false);
    }
  }

  async function sendRoomMessage() {
    const text = roomInput.trim();
    if (!text || !room || !isMember || busy) return;
    setBusy(true);
    setRoomError('');
    try {
      const { data, error: rpcError } = await supabase.rpc('send_room_message', {
        p_room_id: room.id,
        p_body: { text },
      });
      if (rpcError) throw rpcError;
      const row = data as RoomMessage;
      setRoomMessages((prev) => (prev.some((item) => item.id === row.id) ? prev : [...prev, row]));
      setRoomInput('');
      void supabase.rpc('mark_room_read', { p_room_id: room.id });
    } catch (err) {
      setRoomError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function onRoomKey(event: ReactKeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void sendRoomMessage();
    }
  }

  async function leaveRoom() {
    if (!room) return;
    if (!window.confirm('退出这个聊天室？之后可以重新加入。')) return;
    try {
      const { error: rpcError } = await supabase.rpc('leave_room', { p_room_id: room.id });
      if (rpcError) throw rpcError;
      setJoined((prev) => {
        const next = new Set(prev);
        next.delete(room.id);
        return next;
      });
      setParams({ tab: 'rooms' });
      toast.push('已退出聊天室', 'info');
    } catch (err) {
      setRoomError(errorMessage(err));
    }
  }

  async function saveConfig() {
    if (!room || !roomConfig?.can_edit) return;
    if (configDraft.mode === 'custom' && !configDraft.endpoint.trim()) {
      setRoomError('自行添加模型需要填写接口地址');
      return;
    }
    if (configDraft.mode === 'custom' && !configDraft.model.trim()) {
      setRoomError('自行添加模型需要填写模型名称');
      return;
    }
    setConfigBusy(true);
    setRoomError('');
    try {
      const { error: rpcError } = await supabase.rpc('save_room_ai_config', {
        p_room_id: room.id,
        p_mode: configDraft.mode,
        p_enabled: configDraft.enabled,
        p_endpoint: configDraft.endpoint.trim(),
        p_model: configDraft.model.trim(),
        p_format: configDraft.format,
        p_api_key: configDraft.apiKey.trim() || null,
      });
      if (rpcError) throw rpcError;
      await refreshConfig(room.id);
      setRoom((prev) => (prev ? { ...prev, ai_enabled: configDraft.enabled } : prev));
      setConfigDraft((prev) => ({ ...prev, apiKey: '' }));
      setPanel(null);
      toast.push('房间 AI 配置已保存，本房间全部成员共享', 'correct');
    } catch (err) {
      setRoomError(errorMessage(err));
    } finally {
      setConfigBusy(false);
    }
  }

  async function inviteMember() {
    if (!room || !inviteEmail.trim()) return;
    setInviteBusy(true);
    setRoomError('');
    try {
      await supabase.rpc('invite_room_member', { p_room_id: room.id, p_email: inviteEmail.trim() });
      await refreshMembers(room.id);
      setInviteEmail('');
      setPanel('members');
      toast.push('已把成员加入聊天室', 'correct');
    } catch (err) {
      setRoomError(errorMessage(err));
    } finally {
      setInviteBusy(false);
    }
  }

  function openConfig() {
    if (!room) return;
    setConfigDraft(
      roomConfig
        ? {
            mode: roomConfig.mode,
            enabled: roomConfig.enabled,
            endpoint: roomConfig.endpoint,
            model: roomConfig.model,
            format: roomConfig.format,
            apiKey: '',
          }
        : EMPTY_DRAFT,
    );
    setPanel('config');
  }

  const roomCount = joined.size;

  return (
    <div className="ai-page">
      <div className="ai-workbench">
        <aside className="ai-rail" aria-label={workspace === 'ai' ? '对话导航' : '聊天室导航'}>
          <div className="ai-rail__cap" aria-hidden="true">
            {workspace === 'ai' ? 'AI' : 'CHAT'}
          </div>

          <div className="ai-rail__items">
            {workspace === 'ai'
              ? threads.map((thread) => (
                  <button
                    key={thread.id}
                    type="button"
                    className={cx('ai-rail__item', thread.id === activeThreadId && 'is-active')}
                    title={thread.title}
                    aria-label={thread.title}
                    onClick={() => {
                      setActiveThreadId(thread.id);
                      setNotice('');
                    }}
                  >
                    {initial(thread.title)}
                  </button>
                ))
              : rooms
                  .filter((item) => joined.has(item.id))
                  .map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={cx('ai-rail__item', item.id === activeRoomId && 'is-active')}
                      title={item.name}
                      aria-label={item.name}
                      onClick={() => openRoom(item.id)}
                    >
                      {initial(item.name)}
                    </button>
                  ))}
          </div>

          <div className="ai-rail__foot">
            {workspace === 'ai' ? (
              <button type="button" className="ai-rail__add" title="新对话" aria-label="新对话" onClick={() => void newThread()}>
                <Icon name="plus" size={18} />
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="ai-rail__add"
                  title="浏览聊天室"
                  aria-label="浏览聊天室"
                  onClick={() => setPanel('browse')}
                >
                  <Icon name="search" size={17} />
                </button>
                <button
                  type="button"
                  className="ai-rail__add"
                  title="创建聊天室"
                  aria-label="创建聊天室"
                  onClick={() => setPanel('create')}
                >
                  <Icon name="plus" size={18} />
                </button>
              </>
            )}
          </div>
        </aside>

        <section className="ai-main">
          <header className="ai-head">
            <div className="ai-head__id">
              <div className="ai-switch" role="tablist" aria-label="AI / CHAT">
                <button
                  type="button"
                  role="tab"
                  aria-selected={workspace === 'ai'}
                  className={cx(workspace === 'ai' && 'is-active')}
                  onClick={() => switchWorkspace('ai')}
                >
                  AI 对话
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={workspace === 'rooms'}
                  className={cx(workspace === 'rooms' && 'is-active')}
                  onClick={() => switchWorkspace('rooms')}
                >
                  聊天室
                </button>
              </div>
              <div className="ai-head__title">
                <h1>
                  {workspace === 'ai'
                    ? activeThread?.title ?? '新的对话'
                    : room?.name ?? '聊天室'}
                </h1>
                <p>
                  {workspace === 'ai'
                    ? `仅当前账号可见 · 今日 ${usage} 次调用`
                    : room
                      ? roomSubtitle(room)
                      : `${roomCount} 个已加入 · 每个房间拥有独立 AI`}
                </p>
              </div>
            </div>

            <div className="ai-head__tools">
              {workspace === 'ai' ? (
                <>
                  <span className={cx('ai-live', aiAvailable === false && 'is-degraded')}>
                    <i />
                    {aiAvailable === false ? '离线提示' : 'AI 在线'}
                  </span>
                  <IconButton icon="edit" label="新对话" onClick={() => void newThread()} />
                  <IconButton
                    icon="trash"
                    label="归档当前对话"
                    disabled={!activeThread}
                    onClick={() => activeThread && void archiveThread(activeThread)}
                  />
                </>
              ) : room ? (
                <>
                  <span className={cx('ai-live', rtState === '重连中' && 'is-degraded')}>
                    <i />
                    {rtState || '已连接'}
                  </span>
                  <IconButton
                    icon="user"
                    label="邀请成员"
                    disabled={room.owner_id !== user?.id}
                    onClick={() => setPanel('invite')}
                  />
                  <IconButton icon="users" label="成员管理" onClick={() => setPanel('members')} />
                  <IconButton icon="settings" label="房间 AI 配置" onClick={openConfig} />
                </>
              ) : (
                <>
                  <Button size="sm" icon="search" onClick={() => setPanel('browse')}>
                    浏览
                  </Button>
                  <Button size="sm" variant="primary" icon="plus" onClick={() => setPanel('create')}>
                    创建
                  </Button>
                </>
              )}
            </div>
          </header>

          {workspace === 'ai' ? (
            <div className="ai-thread">
              {error ? <Notice tone="wrong">{error}</Notice> : null}
              {notice ? <Notice tone="warning">{notice}</Notice> : null}

              <div className="ai-log" ref={logRef}>
                {loading ? (
                  <div className="ai-center">
                    <Spinner />
                    <span>加载对话…</span>
                  </div>
                ) : messages.length === 0 ? (
                  <div className="ai-empty">
                    <span className="ai-empty__tag">TAPIN AI</span>
                    <h2>把日语学习里的疑问，直接说出来。</h2>
                    <p>对话只对当前账号可见。AI 可以解释语法、改写句子、按等级出题，也会参考辞书与学习计划。</p>
                    <div className="ai-starters">
                      {STARTERS.map((item, index) => (
                        <motion.button
                          key={item}
                          type="button"
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: reduced ? 0 : 0.3, delay: reduced ? 0 : index * 0.05 }}
                          onClick={() => {
                            setInput(item);
                            void sendMessage(item);
                          }}
                        >
                          <Icon name="sparkle" size={15} />
                          {item}
                        </motion.button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="ai-msglist">
                    <AnimatePresence initial={false}>
                      {messages.map((message) => (
                        <motion.div
                          key={message.id}
                          className={cx('ai-msg', message.role === 'user' ? 'is-me' : 'is-ai')}
                          initial={reduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: reduced ? 0 : 0.26, ease: [0.22, 1, 0.36, 1] }}
                        >
                          {message.role !== 'user' ? <span className="ai-msg__tag">AI</span> : null}
                          <div className="ai-msg__bubble">{message.content?.text ?? ''}</div>
                        </motion.div>
                      ))}
                    </AnimatePresence>
                    {typing ? (
                      <div className="ai-msg is-ai">
                        <span className="ai-msg__tag">AI</span>
                        <div className="ai-msg__bubble ai-typing">
                          <i />
                          <i />
                          <i />
                        </div>
                      </div>
                    ) : null}
                  </div>
                )}
              </div>

              <footer className="ai-composer">
                <Textarea
                  rows={2}
                  value={input}
                  placeholder="向 AI 提问，Enter 发送，Shift + Enter 换行…"
                  onChange={(event) => setInput(event.target.value)}
                  onKeyDown={onComposerKey}
                />
                <button
                  type="button"
                  className="ai-send"
                  disabled={busy || !input.trim()}
                  onClick={() => void sendMessage(input)}
                >
                  <Icon name="send" size={18} />
                  <span>发送</span>
                  <i aria-hidden="true" />
                </button>
              </footer>
            </div>
          ) : room ? (
            <div className="ai-thread">
              {roomError ? <Notice tone="wrong">{roomError}</Notice> : null}
              {roomLoading ? (
                <div className="ai-center">
                  <Spinner />
                  <span>加载聊天室…</span>
                </div>
              ) : (
                <>
                  <div className="ai-log" ref={roomLogRef}>
                    {!isMember ? (
                      <div className="ai-roomgate">
                        <span className="ai-empty__tag">邀请加入</span>
                        <h2>{room.name}</h2>
                        <p>{room.topic || '这个聊天室还没有填写简介。'}</p>
                        <p className="ai-muted">{roomSubtitle(room)}</p>
                        <Button variant="primary" onClick={() => void joinRoom(room)}>
                          加入聊天室
                        </Button>
                      </div>
                    ) : roomMessages.length === 0 ? (
                      <div className="ai-center">
                        <Icon name="users" size={28} />
                        <span>还没有消息，先打个招呼。</span>
                      </div>
                    ) : (
                      <div className="ai-msglist">
                        {roomMessages.map((message) => {
                          const mine = message.user_id === user?.id;
                          const isAi = message.kind === 'ai';
                          const name = message.user_id
                            ? memberNames.get(message.user_id) ?? '学习者'
                            : isAi
                              ? '房间 AI'
                              : '系统';
                          return (
                            <div key={message.id} className={cx('ai-msg', mine && 'is-me', isAi && 'is-ai')}>
                              {!mine ? (
                                <span className={cx('ai-msg__tag', isAi && 'is-brand')}>{isAi ? 'AI' : initial(name)}</span>
                              ) : null}
                              <div className="ai-msg__wrap">
                                {!mine ? <span className="ai-msg__name">{name}</span> : null}
                                <div className="ai-msg__bubble">{message.body?.text ?? '（空消息）'}</div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {isMember ? (
                    <footer className="ai-composer">
                      <Textarea
                        rows={2}
                        value={roomInput}
                        placeholder={`在「${room.name}」发言，Enter 发送…`}
                        onChange={(event) => setRoomInput(event.target.value)}
                        onKeyDown={onRoomKey}
                      />
                      <button
                        type="button"
                        className="ai-send"
                        disabled={busy || !roomInput.trim()}
                        onClick={() => void sendRoomMessage()}
                      >
                        <Icon name="send" size={18} />
                        <span>发送</span>
                        <i aria-hidden="true" />
                      </button>
                      <div className="ai-composer__meta">
                        <span>{relativeTime(room.created_at)}创建</span>
                        <span>{room.visibility === 'public' ? '公开房间' : '私密房间'}</span>
                        <span>{room.ai_enabled ? 'AI 已启用' : 'AI 已关闭'}</span>
                        <button type="button" onClick={() => void leaveRoom()}>
                          退出房间
                        </button>
                      </div>
                    </footer>
                  ) : null}
                </>
              )}
            </div>
          ) : (
            <div className="ai-thread">
              {roomError ? <Notice tone="wrong">{roomError}</Notice> : null}
              <div className="ai-log ai-rooms">
                <div className="ai-rooms__head">
                  <span className="ai-empty__tag">CHAT</span>
                  <h2>聊天室</h2>
                  <p>每个聊天室拥有独立 AI 配置，由创建者设置，房间内全部成员共享。个人 AI 对话与聊天室互不混用。</p>
                </div>
                <div className="ai-rooms__grid">
                  {rooms.length === 0 ? (
                    <Empty
                      title="还没有聊天室"
                      icon="users"
                      action={
                        <Button variant="primary" size="sm" onClick={() => setPanel('create')}>
                          创建聊天室
                        </Button>
                      }
                    >
                      创建一个房间，邀请同学一起用日语交流。
                    </Empty>
                  ) : (
                    rooms.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className="ai-roomcard"
                        onClick={() => (joined.has(item.id) ? openRoom(item.id) : void joinRoom(item))}
                      >
                        <span className="ai-roomcard__mark">{initial(item.name)}</span>
                        <span className="ai-roomcard__body">
                          <strong>{item.name}</strong>
                          <small>{item.topic || '未填写简介'}</small>
                          <em>{roomSubtitle(item)}</em>
                        </span>
                        <span className="ai-roomcard__join">
                          {joined.has(item.id) ? '进入' : item.visibility === 'public' ? '加入' : '私密'}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* ---------------- 成员管理 ---------------- */}
      <Dialog open={panel === 'members'} onClose={() => setPanel(null)} title="成员管理" variant="side" width={360}>
        <div className="ai-members">
          <p className="ai-muted">
            {room ? `${room.name} · ${members.length} 位成员` : '选择聊天室后查看成员。'}
          </p>
          <div className="ai-memberlist">
            {members.map((member) => (
              <div key={member.user_id} className="ai-member">
                <span className="ai-member__avatar">{initial(member.display_name)}</span>
                <div>
                  <strong>{member.display_name}</strong>
                  <small>
                    {member.role === 'owner' ? '创建者' : member.role === 'admin' ? '管理员' : '成员'} ·{' '}
                    {relativeTime(member.joined_at)}加入
                  </small>
                </div>
                {member.user_id === user?.id ? <Badge tone="brand">我</Badge> : null}
              </div>
            ))}
          </div>
          {room?.owner_id === user?.id ? (
            <Button variant="primary" block icon="user" onClick={() => setPanel('invite')}>
              邀请成员
            </Button>
          ) : null}
          <p className="ai-muted ai-members__note">
            AI 配置按聊天室共享：创建者设置一次，房间内所有成员使用同一模型与密钥。
          </p>
        </div>
      </Dialog>

      {/* ---------------- 邀请 ---------------- */}
      <Dialog open={panel === 'invite'} onClose={() => setPanel(null)} title="邀请成员" width={380}>
        <div className="ai-invite">
          {roomError ? <Notice tone="wrong">{roomError}</Notice> : null}
          <p>输入已注册 TAPIN 的邮箱，邀请对方加入「{room?.name ?? '聊天室'}」。</p>
          <Input
            type="email"
            value={inviteEmail}
            placeholder="name@example.com"
            onChange={(event) => setInviteEmail(event.target.value)}
          />
          <div className="ai-invite__actions">
            <Button onClick={() => setPanel(null)}>取消</Button>
            <Button variant="primary" loading={inviteBusy} disabled={!inviteEmail.trim()} onClick={() => void inviteMember()}>
              发送邀请
            </Button>
          </div>
          <p className="ai-muted">只有聊天室创建者可以邀请成员。邀请会直接加入房间。</p>
        </div>
      </Dialog>

      {/* ---------------- 房间 AI 配置 ---------------- */}
      <Dialog
        open={panel === 'config'}
        onClose={() => setPanel(null)}
        title="房间 AI"
        width={400}
        footer={
          roomConfig?.can_edit ? (
            <div className="ai-config__foot">
              <Button onClick={() => setPanel(null)}>取消</Button>
              <Button variant="primary" loading={configBusy} onClick={() => void saveConfig()}>
                保存配置
              </Button>
            </div>
          ) : (
            <Button block onClick={() => setPanel(null)}>
              关闭
            </Button>
          )
        }
      >
        <div className="ai-config">
          {roomError ? <Notice tone="wrong">{roomError}</Notice> : null}
          <p className="ai-muted">
            {roomConfig?.can_edit
              ? '你是这个聊天室的创建者，可以设置房间 AI。配置对本房间所有成员生效。'
              : '只有聊天室创建者可以修改 AI。下面是该房间当前共享的配置。'}
          </p>

          <div className="ai-config__modes">
            {(['official', 'custom'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                disabled={!roomConfig?.can_edit}
                className={cx('ai-config__mode', configDraft.mode === mode && 'is-active')}
                onClick={() => setConfigDraft((prev) => ({ ...prev, mode }))}
              >
                <strong>{mode === 'official' ? '官方 AI' : '自行添加模型'}</strong>
                <small>
                  {mode === 'official'
                    ? '使用平台提供的模型，无需填写密钥。'
                    : '连接你自己的 OpenAI / Anthropic 兼容接口。'}
                </small>
              </button>
            ))}
          </div>

          <label className="ai-config__toggle">
            <input
              type="checkbox"
              checked={configDraft.enabled}
              disabled={!roomConfig?.can_edit}
              onChange={(event) => setConfigDraft((prev) => ({ ...prev, enabled: event.target.checked }))}
            />
            <span>在聊天室中启用 AI</span>
          </label>

          {configDraft.mode === 'custom' ? (
            <div className="ai-config__fields">
              <label>
                <span>接口地址</span>
                <Input
                  value={configDraft.endpoint}
                  disabled={!roomConfig?.can_edit}
                  placeholder="https://api.openai.com/v1"
                  onChange={(event) => setConfigDraft((prev) => ({ ...prev, endpoint: event.target.value }))}
                />
              </label>
              <label>
                <span>模型名称</span>
                <Input
                  value={configDraft.model}
                  disabled={!roomConfig?.can_edit}
                  placeholder="gpt-4o-mini"
                  onChange={(event) => setConfigDraft((prev) => ({ ...prev, model: event.target.value }))}
                />
              </label>
              <label>
                <span>接口格式</span>
                <Select
                  value={configDraft.format}
                  disabled={!roomConfig?.can_edit}
                  onChange={(event) =>
                    setConfigDraft((prev) => ({
                      ...prev,
                      format: event.target.value as ConfigDraft['format'],
                    }))
                  }
                >
                  <option value="auto">自动识别</option>
                  <option value="openai">OpenAI Chat Completions</option>
                  <option value="anthropic">Anthropic Messages</option>
                </Select>
              </label>
              <label>
                <span>API Key</span>
                <Input
                  type="password"
                  value={configDraft.apiKey}
                  disabled={!roomConfig?.can_edit}
                  placeholder={roomConfig?.has_key ? `已保存 ${roomConfig.key_hint}` : '仅创建者可填写'}
                  onChange={(event) => setConfigDraft((prev) => ({ ...prev, apiKey: event.target.value }))}
                />
              </label>
              <p className="ai-muted">密钥仅用于本房间的 AI 调用，不会展示给其他成员。</p>
            </div>
          ) : (
            <div className="ai-config__official">
              <Icon name="sparkle" size={18} />
              <div>
                <strong>平台官方 AI</strong>
                <p>房间所有成员共享同一个官方模型；调用次数计入当前账号的今日用量。</p>
              </div>
            </div>
          )}

          {roomConfig ? (
            <p className="ai-muted">
              {roomConfig.has_key ? `已保存密钥 ${roomConfig.key_hint}` : '尚未保存独立密钥'} ·{' '}
              {relativeTime(roomConfig.updated_at)}更新
            </p>
          ) : null}
        </div>
      </Dialog>

      {/* ---------------- 创建聊天室 ---------------- */}
      <Dialog
        open={panel === 'create'}
        onClose={() => setPanel(null)}
        title="创建聊天室"
        width={440}
        footer={
          <div className="ai-config__foot">
            <Button onClick={() => setPanel(null)}>取消</Button>
            <Button variant="primary" loading={createBusy} onClick={() => void createRoom()}>
              创建并进入
            </Button>
          </div>
        }
      >
        <div className="ai-form">
          {roomError ? <Notice tone="wrong">{roomError}</Notice> : null}
          <label>
            <span>房间名称</span>
            <Input
              value={createForm.name}
              maxLength={40}
              placeholder="例如：N4 语法自习室"
              onChange={(event) => setCreateForm((prev) => ({ ...prev, name: event.target.value }))}
            />
          </label>
          <label>
            <span>简介</span>
            <Textarea
              rows={3}
              maxLength={160}
              value={createForm.topic}
              placeholder="这个房间主要聊什么？"
              onChange={(event) => setCreateForm((prev) => ({ ...prev, topic: event.target.value }))}
            />
          </label>
          <label>
            <span>可见性</span>
            <Select
              value={createForm.visibility}
              onChange={(event) =>
                setCreateForm((prev) => ({ ...prev, visibility: event.target.value as 'public' | 'private' }))
              }
            >
              <option value="public">公开 · 所有人可浏览并加入</option>
              <option value="private">私密 · 仅成员可见，由创建者邀请</option>
            </Select>
          </label>
          <p className="ai-muted">你将成为创建者，并负责这个房间的 AI 配置。</p>
        </div>
      </Dialog>

      {/* ---------------- 浏览聊天室 ---------------- */}
      <Dialog open={panel === 'browse'} onClose={() => setPanel(null)} title="浏览聊天室" width={520}>
        <div className="ai-browse">
          {roomError ? <Notice tone="wrong">{roomError}</Notice> : null}
          <div className="ai-browse__search">
            <Icon name="search" size={17} />
            <Input
              value={roomSearch}
              placeholder="搜索房间名称或简介"
              onChange={(event) => setRoomSearch(event.target.value)}
            />
          </div>
          <div className="ai-browse__list">
            {filteredRooms.map((item) => (
              <div key={item.id} className="ai-browse__row">
                <span className="ai-member__avatar">{initial(item.name)}</span>
                <div>
                  <strong>{item.name}</strong>
                  <small>{item.topic || '未填写简介'}</small>
                  <em>{roomSubtitle(item)}</em>
                </div>
                {joined.has(item.id) ? (
                  <Button size="sm" onClick={() => openRoom(item.id)}>
                    进入
                  </Button>
                ) : (
                  <Button size="sm" variant="primary" onClick={() => void joinRoom(item)}>
                    {item.visibility === 'public' ? '加入' : '私密'}
                  </Button>
                )}
              </div>
            ))}
            {filteredRooms.length === 0 ? <p className="ai-muted">没有匹配的聊天室。</p> : null}
          </div>
          <Button block icon="plus" onClick={() => setPanel('create')}>
            创建新的聊天室
          </Button>
        </div>
      </Dialog>

      {panel === 'config' && roomError ? <span className="ai-srerror">{roomError}</span> : null}
    </div>
  );
}
