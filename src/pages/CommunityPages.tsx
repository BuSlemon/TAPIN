import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Page } from '../components/AppShell';
import { Notice, PageTitle } from '../components/ui';
import { useAuth } from '../lib/auth';
import { supabase } from '../lib/supabase';
import { errorMessage, formatDate, relativeTime } from '../lib/utils';

type Room = {
  id: string;
  slug: string;
  name: string;
  topic: string;
  visibility: 'public' | 'private';
  owner_id: string;
  member_count: number;
  created_at: string;
};

export function CommunityPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [rooms, setRooms] = useState<Room[]>([]);
  const [joined, setJoined] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({ name: '', topic: '', visibility: 'public' as 'public' | 'private' });
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  async function load() {
    const [roomResult, memberResult] = await Promise.all([
      supabase
        .from('rooms')
        .select('id,slug,name,topic,visibility,owner_id,member_count,created_at')
        .order('member_count', { ascending: false })
        .order('created_at', { ascending: false }),
      supabase.from('room_members').select('room_id'),
    ]);
    if (roomResult.error) throw roomResult.error;
    setRooms((roomResult.data ?? []) as Room[]);
    setJoined(new Set(((memberResult.data ?? []) as { room_id: string }[]).map((row) => row.room_id)));
  }

  useEffect(() => {
    let active = true;
    load()
      .catch((err) => active && setError(errorMessage(err)))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rooms;
    return rooms.filter((room) => `${room.name} ${room.topic}`.toLowerCase().includes(q));
  }, [rooms, search]);

  async function create(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    setMessage('');
    if (!form.name.trim()) {
      setError('请填写房间名称');
      return;
    }
    setBusy(true);
    try {
      const { data, error: rpcError } = await supabase.rpc('create_room', {
        p_name: form.name.trim(),
        p_topic: form.topic.trim(),
        p_visibility: form.visibility,
      });
      if (rpcError) throw rpcError;
      const room = data as Room;
      setShowCreate(false);
      setForm({ name: '', topic: '', visibility: 'public' });
      setMessage('房间已创建，正在进入…');
      navigate(`/community/${room.id}`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function join(room: Room) {
    setBusy(true);
    setError('');
    try {
      const { error: rpcError } = await supabase.rpc('join_room', { p_room_id: room.id });
      if (rpcError) throw rpcError;
      setJoined((prev) => new Set(prev).add(room.id));
      navigate(`/community/${room.id}`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Page>
      <PageTitle
        title="学习社区"
        sub="创建或加入学习房间，和大家一起用日语交流。"
        action={
          <button className="btn btn-primary btn-sm" type="button" onClick={() => setShowCreate((prev) => !prev)}>
            {showCreate ? '收起' : '创建房间'}
          </button>
        }
      />
      {error ? <Notice tone="error">{error}</Notice> : null}
      {message ? <Notice tone="success">{message}</Notice> : null}

      {showCreate ? (
        <form className="card stack" onSubmit={create}>
          <h2 className="card-title">创建学习房间</h2>
          <div className="grid-2">
            <label className="label">
              房间名称 *
              <input
                className="input"
                maxLength={60}
                placeholder="例如：N4 听力打卡"
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
              />
            </label>
            <label className="label">
              可见性
              <select
                className="input"
                value={form.visibility}
                onChange={(event) => setForm({ ...form, visibility: event.target.value as 'public' | 'private' })}
              >
                <option value="public">公开房间</option>
                <option value="private">私有房间</option>
              </select>
            </label>
          </div>
          <label className="label">
            话题
            <input
              className="input"
              maxLength={120}
              placeholder="这个房间聊什么？"
              value={form.topic}
              onChange={(event) => setForm({ ...form, topic: event.target.value })}
            />
          </label>
          <div className="small muted">创建者自动成为房主；私有房间只有房主可以拉人进入。</div>
          <button className="btn btn-primary" type="submit" disabled={busy}>
            {busy ? '创建中…' : '创建并进入'}
          </button>
        </form>
      ) : null}

      <section className="card">
        <div className="search-box">
          <span className="search-icon" aria-hidden>
            ⌕
          </span>
          <input
            className="input search-input"
            placeholder="搜索房间名称或话题"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <div className="small muted">
          共 {filtered.length} 个可见房间 · 我加入了 {joined.size} 个
        </div>
      </section>

      {loading ? (
        <div className="center-screen">
          <div className="spinner" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="card empty">
          <div className="empty-icon">室</div>
          <div className="card-title">还没有房间</div>
          <div className="small muted">创建第一个学习房间，邀请朋友一起打卡。</div>
          <button className="btn btn-sm" type="button" onClick={() => setShowCreate(true)}>
            创建房间
          </button>
        </div>
      ) : (
        <div className="room-grid">
          {filtered.map((room) => {
            const isMember = joined.has(room.id);
            const isOwner = room.owner_id === user?.id;
            return (
              <div key={room.id} className="card room-card">
                <div className="row">
                  <span className={`badge ${room.visibility === 'private' ? 'badge-warn' : 'badge-brand'}`}>
                    {room.visibility === 'private' ? '私有' : '公开'}
                  </span>
                  {isOwner ? <span className="badge">房主</span> : isMember ? <span className="badge badge-success">已加入</span> : null}
                  <span className="spacer" />
                  <span className="tiny muted">{room.member_count} 人</span>
                </div>
                <h3 className="room-name">{room.name}</h3>
                <p className="small muted room-topic">{room.topic || '暂无话题介绍'}</p>
                <div className="row">
                  <span className="tiny muted">创建于 {formatDate(room.created_at)}</span>
                  <span className="spacer" />
                  {isMember ? (
                    <Link className="btn btn-sm btn-primary" to={`/community/${room.id}`}>
                      进入
                    </Link>
                  ) : (
                    <button className="btn btn-sm" type="button" onClick={() => void join(room)} disabled={busy}>
                      加入
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Page>
  );
}

type RoomMessage = {
  id: string;
  room_id: string;
  user_id: string | null;
  kind: string;
  body: { text?: string } | null;
  seq: number;
  created_at: string;
};

export function RoomPage() {
  const { roomId } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [room, setRoom] = useState<Room | null>(null);
  const [messages, setMessages] = useState<RoomMessage[]>([]);
  const [isMember, setIsMember] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    if (!roomId) return;
    (async () => {
      try {
        const [roomResult, messageResult, memberResult] = await Promise.all([
          supabase
            .from('rooms')
            .select('id,slug,name,topic,visibility,owner_id,member_count,created_at')
            .eq('id', roomId)
            .maybeSingle(),
          supabase
            .from('room_messages')
            .select('id,room_id,user_id,kind,body,seq,created_at')
            .eq('room_id', roomId)
            .order('seq', { ascending: false })
            .limit(200),
          supabase.from('room_members').select('user_id,role').eq('room_id', roomId).eq('user_id', user?.id ?? ''),
        ]);
        if (roomResult.error) throw roomResult.error;
        if (messageResult.error) throw messageResult.error;
        if (!active) return;
        setRoom((roomResult.data as Room | null) ?? null);
        setMessages(((messageResult.data ?? []) as RoomMessage[]).slice().reverse());
        setIsMember(Boolean(memberResult.data?.length));
        if (roomResult.data) {
          await supabase.rpc('mark_room_read', { p_room_id: roomId });
        }
      } catch (err) {
        if (active) setError(errorMessage(err));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [roomId, user?.id]);

  useEffect(() => {
    if (!roomId) return;
    const channel = supabase
      .channel(`room:${roomId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'room_messages', filter: `room_id=eq.${roomId}` },
        (payload) => {
          const incoming = payload.new as RoomMessage;
          setMessages((prev) => (prev.some((message) => message.id === incoming.id) ? prev : [...prev, incoming]));
        },
      )
      .subscribe((state) => {
        if (state === 'SUBSCRIBED') setStatus('实时连接已建立');
        else if (state === 'CHANNEL_ERROR') setStatus('实时连接异常，消息仍可手动刷新');
      });
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [roomId]);

  useEffect(() => {
    const node = scrollRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages]);

  async function join() {
    if (!room) return;
    setBusy(true);
    setError('');
    try {
      const { error: rpcError } = await supabase.rpc('join_room', { p_room_id: room.id });
      if (rpcError) throw rpcError;
      setIsMember(true);
      setRoom({ ...room, member_count: room.member_count + 1 });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function send() {
    const text = input.trim();
    if (!text || busy || !room || !isMember) return;
    setBusy(true);
    setError('');
    try {
      const { data, error: rpcError } = await supabase.rpc('send_room_message', {
        p_room_id: room.id,
        p_body: { text },
      });
      if (rpcError) throw rpcError;
      const row = data as RoomMessage;
      setMessages((prev) => (prev.some((message) => message.id === row.id) ? prev : [...prev, row]));
      setInput('');
      await supabase.rpc('mark_room_read', { p_room_id: room.id });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function leave() {
    if (!room) return;
    if (!window.confirm('退出这个房间？之后可以重新加入。')) return;
    try {
      const { error: rpcError } = await supabase.rpc('leave_room', { p_room_id: room.id });
      if (rpcError) throw rpcError;
      navigate('/community');
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function removeRoom() {
    if (!room) return;
    if (!window.confirm(`删除房间「${room.name}」？所有消息将一并删除。`)) return;
    try {
      const { error: deleteError } = await supabase.from('rooms').delete().eq('id', room.id);
      if (deleteError) throw deleteError;
      navigate('/community');
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  if (loading) {
    return (
      <Page narrow>
        <div className="center-screen">
          <div className="spinner" />
        </div>
      </Page>
    );
  }

  if (!room) {
    return (
      <Page narrow>
        <PageTitle title="房间" action={<Link className="btn btn-sm" to="/community">返回社区</Link>} />
        <div className="card empty">
          <div className="card-title">房间不存在或无权访问</div>
          <div className="small muted">私有房间只有成员可以进入。</div>
          <Link className="btn btn-sm" to="/community">
            浏览公开房间
          </Link>
        </div>
      </Page>
    );
  }

  const isOwner = room.owner_id === user?.id;

  return (
    <Page className="room-page">
      <div className="row">
        <Link className="btn btn-ghost btn-sm" to="/community">
          ← 社区
        </Link>
        <span className="spacer" />
        {isOwner ? (
          <button className="btn btn-ghost btn-sm" type="button" onClick={() => void removeRoom()}>
            删除房间
          </button>
        ) : isMember ? (
          <button className="btn btn-ghost btn-sm" type="button" onClick={() => void leave()}>
            退出房间
          </button>
        ) : null}
      </div>

      <section className="card room-head">
        <div className="row">
          <div>
            <h1 className="room-title">{room.name}</h1>
            <div className="small muted">{room.topic || '暂无话题介绍'}</div>
          </div>
          <span className="spacer" />
          <div className="stack-sm" style={{ justifyItems: 'end', gap: 2 }}>
            <span className={`badge ${room.visibility === 'private' ? 'badge-warn' : 'badge-brand'}`}>
              {room.visibility === 'private' ? '私有' : '公开'}
            </span>
            <span className="tiny muted">{room.member_count} 人</span>
          </div>
        </div>
        {status ? <div className="tiny muted">{status}</div> : null}
      </section>

      {error ? <Notice tone="error">{error}</Notice> : null}

      {!isMember ? (
        <section className="card join-banner">
          <div>
            <div className="card-title">你还不是这个房间的成员</div>
            <div className="small muted">加入后即可发言，并收到实时消息。</div>
          </div>
          <button className="btn btn-primary" type="button" onClick={() => void join()} disabled={busy}>
            加入房间
          </button>
        </section>
      ) : null}

      <section className="card card-flush chat-card">
        <div className="chat-messages" ref={scrollRef}>
          {messages.length === 0 ? (
            <div className="empty">
              <div className="card-title">还没有消息</div>
              <div className="small muted">说点什么，打个招呼吧。</div>
            </div>
          ) : (
            messages.map((message) => {
              const own = message.user_id === user?.id;
              const text = message.body?.text ?? '';
              return (
                <div key={message.id} className={`chat-row${own ? ' own' : ''}`}>
                  <div className="chat-avatar">{own ? '我' : message.kind === 'ai' ? 'AI' : '学'}</div>
                  <div className="chat-bubble-wrap">
                    <div className="chat-meta">
                      <span>{own ? '我' : message.kind === 'ai' ? 'AI 助手' : `成员 ${message.user_id?.slice(0, 4) ?? '—'}`}</span>
                      <span className="tiny muted">{relativeTime(message.created_at)}</span>
                    </div>
                    <div className={`chat-bubble${own ? ' own' : ''}`}>{text}</div>
                  </div>
                </div>
              );
            })
          )}
        </div>
        <div className="chat-composer">
          {isMember ? (
            <>
              <textarea
                className="input textarea"
                rows={2}
                maxLength={4000}
                placeholder="输入消息，Enter 发送，Shift+Enter 换行"
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault();
                    void send();
                  }
                }}
              />
              <button className="btn btn-primary" type="button" onClick={() => void send()} disabled={busy || !input.trim()}>
                发送
              </button>
            </>
          ) : (
            <div className="small muted">加入房间后即可参与讨论。</div>
          )}
        </div>
      </section>
      <div className="tiny muted">消息通过 Supabase Realtime 实时同步；请遵守社区规范，友善交流。</div>
    </Page>
  );
}
