import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  EmptyState,
  Field,
  Grid,
  Icon,
  Inline,
  Notice,
  Page,
  PageHeader,
  Select,
  Spinner,
  Stack,
  TextArea,
  TextInput,
} from '../ui';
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

  async function create(event: FormEvent) {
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
      <Stack gap="lg">
        <PageHeader
          eyebrow="COMMUNITY"
          title="学习社区"
          description="创建或加入学习房间，和大家一起用日语交流。"
          actions={
            <Button variant="primary" size="sm" onClick={() => setShowCreate((prev) => !prev)}>
              {showCreate ? '收起' : '创建房间'}
            </Button>
          }
        />
        {error ? <Notice tone="error">{error}</Notice> : null}
        {message ? <Notice tone="success">{message}</Notice> : null}

        {showCreate ? (
          <Card>
            <form onSubmit={create}>
              <Stack gap="md">
                <h2 className="tp-card-title">创建学习房间</h2>
                <Grid cols={2}>
                  <Field label="房间名称" htmlFor="room-name" hint="必填，最多 60 字">
                    <TextInput
                      id="room-name"
                      maxLength={60}
                      placeholder="例如：N4 听力打卡"
                      value={form.name}
                      onChange={(event) => setForm({ ...form, name: event.target.value })}
                    />
                  </Field>
                  <Field label="可见性" htmlFor="room-visibility">
                    <Select
                      id="room-visibility"
                      value={form.visibility}
                      onChange={(event) =>
                        setForm({ ...form, visibility: event.target.value as 'public' | 'private' })
                      }
                    >
                      <option value="public">公开房间</option>
                      <option value="private">私有房间</option>
                    </Select>
                  </Field>
                </Grid>
                <Field label="话题" htmlFor="room-topic" hint="最多 120 字">
                  <TextInput
                    id="room-topic"
                    maxLength={120}
                    placeholder="这个房间聊什么？"
                    value={form.topic}
                    onChange={(event) => setForm({ ...form, topic: event.target.value })}
                  />
                </Field>
                <p className="tp-small tp-muted">创建者自动成为房主；私有房间只有房主可以拉人进入。</p>
                <div>
                  <Button type="submit" variant="primary" disabled={busy}>
                    {busy ? '创建中…' : '创建并进入'}
                  </Button>
                </div>
              </Stack>
            </form>
          </Card>
        ) : null}

        <Card>
          <Stack gap="sm">
            <div className="tp-search">
              <Icon name="search" size={18} />
              <TextInput
                aria-label="搜索房间"
                placeholder="搜索房间名称或话题"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
              {search ? (
                <Button variant="ghost" size="sm" onClick={() => setSearch('')}>
                  清空
                </Button>
              ) : null}
            </div>
            <p className="tp-small tp-muted">
              共 {filtered.length} 个可见房间 · 我加入了 {joined.size} 个
            </p>
          </Stack>
        </Card>

        {loading ? (
          <div style={{ display: 'grid', placeItems: 'center', padding: 48 }}>
            <Spinner label="加载房间" />
          </div>
        ) : filtered.length === 0 ? (
          <Card>
            <EmptyState
              title="还没有房间"
              hint="创建第一个学习房间，邀请朋友一起打卡。"
              icon="users"
              action={
                <Button size="sm" onClick={() => setShowCreate(true)}>
                  创建房间
                </Button>
              }
            />
          </Card>
        ) : (
          <Grid cols={2}>
            {filtered.map((room) => {
              const isMember = joined.has(room.id);
              const isOwner = room.owner_id === user?.id;
              return (
                <Card key={room.id}>
                  <Stack gap="sm">
                    <Inline gap="xs">
                      <Badge tone={room.visibility === 'private' ? 'warning' : 'brand'}>
                        {room.visibility === 'private' ? '私有' : '公开'}
                      </Badge>
                      {isOwner ? <Badge>房主</Badge> : isMember ? <Badge tone="success">已加入</Badge> : null}
                      <span className="tp-caption" style={{ marginLeft: 'auto' }}>
                        {room.member_count} 人
                      </span>
                    </Inline>
                    <div>
                      <h3 className="tp-card-title">{room.name}</h3>
                      <p className="tp-small tp-muted" style={{ marginTop: 4 }}>
                        {room.topic || '暂无话题介绍'}
                      </p>
                    </div>
                    <Inline justify="between">
                      <span className="tp-caption">创建于 {formatDate(room.created_at)}</span>
                      {isMember ? (
                        <ButtonLink to={`/community/${room.id}`} size="sm" variant="primary">
                          进入
                        </ButtonLink>
                      ) : (
                        <Button size="sm" onClick={() => void join(room)} disabled={busy}>
                          加入
                        </Button>
                      )}
                    </Inline>
                  </Stack>
                </Card>
              );
            })}
          </Grid>
        )}
      </Stack>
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
      <Page width="narrow">
        <div style={{ display: 'grid', placeItems: 'center', minHeight: '50vh' }}>
          <Spinner label="加载房间" />
        </div>
      </Page>
    );
  }

  if (!room) {
    return (
      <Page width="narrow">
        <Stack gap="lg">
          <PageHeader eyebrow="COMMUNITY" title="房间" backTo="/community" backLabel="返回社区" />
          <Card>
            <EmptyState
              title="房间不存在或无权访问"
              hint="私有房间只有成员可以进入。"
              icon="lock"
              action={
                <ButtonLink to="/community" size="sm">
                  浏览公开房间
                </ButtonLink>
              }
            />
          </Card>
        </Stack>
      </Page>
    );
  }

  const isOwner = room.owner_id === user?.id;

  return (
    <Page>
      <Stack gap="md">
        <PageHeader
          eyebrow="ROOM"
          title={room.name}
          description={room.topic || '暂无话题介绍'}
          backTo="/community"
          backLabel="社区"
          actions={
            isOwner ? (
              <Button variant="ghost" size="sm" onClick={() => void removeRoom()}>
                删除房间
              </Button>
            ) : isMember ? (
              <Button variant="ghost" size="sm" onClick={() => void leave()}>
                退出房间
              </Button>
            ) : undefined
          }
        />

        {error ? <Notice tone="error">{error}</Notice> : null}

        {!isMember ? (
          <Card>
            <Inline justify="between" wrap>
              <div>
                <div className="tp-card-title">你还不是这个房间的成员</div>
                <p className="tp-small tp-muted" style={{ marginTop: 4 }}>
                  加入后即可发言，并收到实时消息。
                </p>
              </div>
              <Button variant="primary" onClick={() => void join()} disabled={busy}>
                加入房间
              </Button>
            </Inline>
          </Card>
        ) : null}

        <div className="tp-chat">
          <div className="tp-chat__head">
            <div className="tp-chat__id">
              <div>
                <div className="tp-chat__title">{room.name}</div>
                <div className="tp-chat__sub">{status || '消息通过 Supabase Realtime 实时同步'}</div>
              </div>
            </div>
            <Inline gap="xs">
              <Badge tone={room.visibility === 'private' ? 'warning' : 'brand'}>
                {room.visibility === 'private' ? '私有' : '公开'}
              </Badge>
              <Badge>{room.member_count} 人</Badge>
            </Inline>
          </div>

          <div className="tp-chat__log" ref={scrollRef}>
            {messages.length === 0 ? (
              <div className="tp-chat__empty">还没有消息，说点什么，打个招呼吧。</div>
            ) : (
              messages.map((message) => {
                const own = message.user_id === user?.id;
                const text = message.body?.text ?? '';
                return (
                  <div key={message.id} className={`tp-msg${own ? ' is-mine' : ''}`}>
                    <div className="tp-msg__meta">
                      {own ? '我' : message.kind === 'ai' ? 'AI 助手' : `成员 ${message.user_id?.slice(0, 4) ?? '—'}`} ·{' '}
                      {relativeTime(message.created_at)}
                    </div>
                    <div className="tp-msg__bubble">{text}</div>
                  </div>
                );
              })
            )}
          </div>

          <div className="tp-chat__composer">
            {isMember ? (
              <>
                <TextArea
                  rows={2}
                  maxLength={4000}
                  placeholder="输入消息，Enter 发送，Shift+Enter 换行"
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  onKeyDown={(event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
                    if (event.key === 'Enter' && !event.shiftKey) {
                      event.preventDefault();
                      void send();
                    }
                  }}
                />
                <Button variant="primary" type="button" onClick={() => void send()} disabled={busy || !input.trim()}>
                  发送
                </Button>
              </>
            ) : (
              <p className="tp-small tp-muted">加入房间后即可参与讨论。</p>
            )}
          </div>
        </div>

        <p className="tp-caption">请遵守社区规范，友善交流。</p>
      </Stack>
    </Page>
  );
}
