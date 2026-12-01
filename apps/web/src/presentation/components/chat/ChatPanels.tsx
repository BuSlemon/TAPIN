/* AI/CHAT 三个浮层面板：配置 / 邀请 / 成员。
 * 尺寸、间距、配色全部取自 TAPIN UI.sketch 的 CHAT 画板；本机模式不伪造云端成员。
 */

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent
} from 'react';
import { ChatIcon } from './ChatIcon';
import type { ChatConfig, ChatRoom, CustomApiFormat } from './chatStore';
import type { ChatSession } from './useChatSession';

const FORMAT_OPTIONS: Array<{ value: CustomApiFormat; label: string }> = [
  { value: 'auto', label: '自动识别' },
  { value: 'chat', label: 'OpenAI Chat Completions' },
  { value: 'responses', label: 'OpenAI Responses API' },
  { value: 'anthropic', label: 'Anthropic Messages' }
];

function formatLabel(value: CustomApiFormat): string {
  return FORMAT_OPTIONS.find((item) => item.value === value)?.label ?? '自动识别';
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    /* 回退到 execCommand，兼容非安全上下文 */
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

/* ── 配置 ───────────────────────────────────────────────── */

export function ConfigPanelBody({
  config,
  onApply,
  onDone
}: {
  config: ChatConfig;
  onApply: (next: ChatConfig) => void;
  onDone?: () => void;
}) {
  const [mode, setMode] = useState<ChatConfig['mode']>(config.mode);
  const [endpoint, setEndpoint] = useState(config.endpoint);
  const [apiKey, setApiKey] = useState(config.apiKey);
  const [model, setModel] = useState(config.model);
  const [format, setFormat] = useState<CustomApiFormat>(config.format);
  const [formatOpen, setFormatOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const formatListRef = useRef<HTMLUListElement | null>(null);

  useEffect(() => {
    const list = formatListRef.current;
    if (!formatOpen || !list) return;
    let target = list.scrollTop;
    let raf = 0;
    const glide = () => {
      const diff = target - list.scrollTop;
      if (Math.abs(diff) < 0.5) {
        list.scrollTop = target;
        raf = 0;
        return;
      }
      list.scrollTop += diff * 0.26;
      raf = requestAnimationFrame(glide);
    };
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const max = Math.max(0, list.scrollHeight - list.clientHeight);
      target = Math.max(0, Math.min(max, target + event.deltaY));
      if (!raf) raf = requestAnimationFrame(glide);
    };
    list.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      list.removeEventListener('wheel', onWheel);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [formatOpen]);

  function confirm() {
    if (mode === 'custom') {
      if (!endpoint.trim() || !apiKey.trim() || !model.trim()) {
        const text = '配置失败：请求地址、API Key、模型 ID 均为必填';
        setFeedback({ tone: 'error', text });
        return;
      }
    }
    onApply({
      mode,
      endpoint: endpoint.trim(),
      apiKey: apiKey.trim(),
      model: model.trim(),
      format
    });
    /* 配置已落地：按需求直接收起配置面板。 */
    onDone?.();
    setFeedback({
      tone: 'ok',
      text:
        mode === 'custom'
          ? '配置成功，已保存到本地并启用自定义模型'
          : '配置成功，已启用 TAPIN 官方 AI'
    });
    /* 配置完成后立即收起配置面板 */
    onDone?.();
  }

  return (
    <div className={`chat-config${mode === 'custom' ? ' is-custom' : ''}`}>
      <div className="chat-config__official">
        <button
          type="button"
          className={`chat-config__mode${mode === 'official' ? ' is-active' : ''}`}
          onClick={() => {
            setMode('official');
            setFeedback(null);
          }}
        >
          使用TAPIN官方AI
        </button>
        <button
          type="button"
          className={`chat-config__mode${mode === 'custom' ? ' is-active' : ''}`}
          onClick={() => {
            setMode('custom');
            setFeedback(null);
          }}
        >
          使用自定义模型
        </button>
        <button type="button" className="chat-config__confirm" onClick={confirm}>
          确认使用此配置
        </button>
        {feedback && (
          <p className={`chat-config__feedback is-${feedback.tone}`} role="status">
            {feedback.text}
          </p>
        )}
      </div>

      {mode === 'custom' && (
        <div className="chat-config__custom">
          <label className="chat-field">
            <span className="chat-field__label">自定义请求地址</span>
            <input
              className="chat-field__input"
              value={endpoint}
              placeholder="例如：https://api.openai.com/v1"
              spellCheck={false}
              onChange={(event: ChangeEvent<HTMLInputElement>) => setEndpoint(event.target.value)}
            />
          </label>
          <label className="chat-field">
            <span className="chat-field__label">api key</span>
            <input
              className="chat-field__input"
              type="password"
              value={apiKey}
              placeholder="输入api key"
              autoComplete="off"
              spellCheck={false}
              onChange={(event: ChangeEvent<HTMLInputElement>) => setApiKey(event.target.value)}
            />
          </label>
          <label className="chat-field">
            <span className="chat-field__label">模型id</span>
            <input
              className="chat-field__input"
              value={model}
              placeholder="输入模型id"
              spellCheck={false}
              onChange={(event: ChangeEvent<HTMLInputElement>) => setModel(event.target.value)}
            />
          </label>
          <div className={`chat-field chat-field--format${formatOpen ? ' is-open' : ''}`}>
            <span className="chat-field__label">api格式</span>
            <button
              type="button"
              className="chat-field__input chat-format__button"
              aria-haspopup="listbox"
              aria-expanded={formatOpen}
              onClick={() => setFormatOpen((open) => !open)}
            >
              <span>{formatLabel(format)}</span>
              <ChatIcon name="chevron-down" size={24} />
            </button>
            {formatOpen && (
              <ul className="chat-format__list" role="listbox" ref={formatListRef}>
                {FORMAT_OPTIONS.map((option) => (
                  <li key={option.value}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={format === option.value}
                      className={format === option.value ? 'is-active' : ''}
                      onClick={() => {
                        setFormat(option.value);
                        setFormatOpen(false);
                      }}
                    >
                      {option.label}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ── 邀请 ───────────────────────────────────────────────── */

function inviteLink(code: string): string {
  const { origin, pathname } = window.location;
  return `${origin}${pathname}#/ai?room=${code}`;
}

export function InvitePanelBody({
  room,
  session
}: {
  room: ChatRoom;
  session: ChatSession;
}) {
  async function copyCode() {
    const ok = await copyText(`TAPIN 聊天室邀请码：${room.code}`);
    session.notify(ok ? '已复制房间码' : '复制失败', ok ? 'ok' : 'error');
  }

  async function copyLink() {
    const ok = await copyText(inviteLink(room.code));
    session.notify(ok ? '已复制邀请链接' : '复制失败', ok ? 'ok' : 'error');
  }

  return (
    <div className="chat-invite">
      <div className="chat-invite__row">
        <span className="chat-invite__title">复制房间码与密码邀请</span>
        <span className="chat-invite__pill">
          <span className="chat-invite__code">邀请码：{room.code}</span>
          <button
            type="button"
            className="chat-invite__refresh"
            aria-label="刷新房间码"
            title="刷新房间码"
            onClick={session.regenerateCode}
          >
            <ChatIcon name="refresh" size={12} />
          </button>
        </span>
        <button
          type="button"
          className="chat-invite__copy"
          aria-label="复制房间码"
          title="复制房间码"
          onClick={() => void copyCode()}
        >
          <ChatIcon name="copy" size={24} />
        </button>
      </div>
      <div className="chat-invite__row chat-invite__row--link">
        <span className="chat-invite__title">复制链接</span>
        <span className="chat-invite__pill chat-invite__pill--link">
          <span className="chat-invite__link">{inviteLink(room.code)}</span>
        </span>
        <button
          type="button"
          className="chat-invite__copy"
          aria-label="复制链接"
          title="复制链接"
          onClick={() => void copyLink()}
        >
          <ChatIcon name="copy" size={24} />
        </button>
      </div>
    </div>
  );
}

/* ── 成员 ───────────────────────────────────────────────── */

type MemberMenu = {
  id: string;
  name: string;
  self: boolean;
  left: number;
  top: number;
  /* 每次右键都递增，用于重放展开动画，而不是复用上一帧的静态菜单 */
  seq: number;
} | null;

/** 成员消息预留发送者字段；本机线程只有 user/assistant，AI 与用户消息不带 authorId。 */
export interface MemberMessageLike {
  authorId?: string;
}

/** 按成员 id 过滤被屏蔽成员的消息；不带 authorId 的消息（AI / 本机用户）始终保留。 */
export function filterBlockedMessages<T extends MemberMessageLike>(
  messages: readonly T[],
  blockedIds: readonly string[]
): T[] {
  if (!blockedIds.length) return [...messages];
  return messages.filter(
    (message) => !message.authorId || !blockedIds.includes(message.authorId)
  );
}

const BLOCKED_STORAGE_PREFIX = 'tapin.chat.blocked.';

function loadBlockedMembers(roomId: string): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(`${BLOCKED_STORAGE_PREFIX}${roomId}`);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string')
      : [];
  } catch {
    return [];
  }
}

function saveBlockedMembers(roomId: string, ids: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    const key = `${BLOCKED_STORAGE_PREFIX}${roomId}`;
    if (ids.length) window.localStorage.setItem(key, JSON.stringify(ids));
    else window.localStorage.removeItem(key);
  } catch {
    /* 隐私模式 / 配额不足时仅保留内存状态 */
  }
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

type MemberPosition = { left: number; top: number };

function readMemberPositions(container: HTMLElement | null): Map<string, MemberPosition> {
  const positions = new Map<string, MemberPosition>();
  if (!container) return positions;
  container.querySelectorAll<HTMLElement>('[data-member-id]').forEach((node) => {
    const id = node.dataset.memberId;
    if (id) positions.set(id, { left: node.offsetLeft, top: node.offsetTop });
  });
  return positions;
}

const MEMBER_SLIDE_MS = 380;
const MEMBER_WRAP_OUT_MS = 220;
const MEMBER_WRAP_IN_MS = 420;
const MEMBER_WRAP_TOTAL_MS = MEMBER_WRAP_OUT_MS + MEMBER_WRAP_IN_MS;

const OTHER_MEMBERS = [
  { id: 'other-1' },
  { id: 'other-2' },
  { id: 'other-3' },
  { id: 'other-4' },
  { id: 'other-5' },
  { id: 'other-6' },
  { id: 'other-7' },
  { id: 'other-8' },
  { id: 'other-9' }
];

export function MembersPanelBody({
  room,
  session,
  onExit
}: {
  room: ChatRoom;
  session: ChatSession;
  onExit: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(room.name);
  const [menu, setMenu] = useState<MemberMenu>(null);
  const [blockedOthers, setBlockedOthers] = useState<string[]>(() => loadBlockedMembers(room.id));
  const [removedOthers, setRemovedOthers] = useState<string[]>([]);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteClosing, setInviteClosing] = useState(false);
  const [tip, setTip] = useState<string | null>(null);
  const [tipClosing, setTipClosing] = useState(false);
  const [menuClosing, setMenuClosing] = useState(false);
  const avatarsRef = useRef<HTMLDivElement | null>(null);
  const actionsRef = useRef<HTMLDivElement | null>(null);
  const lastMenuRect = useRef<DOMRect | null>(null);
  const flipStart = useRef<Map<string, MemberPosition> | null>(null);
  const pressTimer = useRef<number | null>(null);
  const tipTimer = useRef<number | null>(null);
  const tipCloseTimer = useRef<number | null>(null);
  const menuTimer = useRef<number | null>(null);
  const inviteTimer = useRef<number | null>(null);

  useEffect(() => {
    setDraft(room.name);
  }, [room.name]);

  /* 屏蔽状态按房间持久化：切换房间时重新读取该房间自己的名单。 */
  useLayoutEffect(() => {
    setBlockedOthers(loadBlockedMembers(room.id));
  }, [room.id]);

  useEffect(() => {
    return () => {
      if (pressTimer.current) window.clearTimeout(pressTimer.current);
      if (tipTimer.current) window.clearTimeout(tipTimer.current);
      if (tipCloseTimer.current) window.clearTimeout(tipCloseTimer.current);
      if (menuTimer.current) window.clearTimeout(menuTimer.current);
      if (inviteTimer.current) window.clearTimeout(inviteTimer.current);
    };
  }, []);

  /* 成员操作栏：先淡出 160ms 再卸载，避免瞬间消失。 */
  const closeMenu = useCallback(() => {
    if (!menu || menuClosing) return;
    if (menuTimer.current) window.clearTimeout(menuTimer.current);
    setMenuClosing(true);
    menuTimer.current = window.setTimeout(() => {
      setMenu(null);
      setMenuClosing(false);
      menuTimer.current = null;
    }, 190);
  }, [menu, menuClosing]);

  /* 邀请卡：先淡出 180ms 再卸载。 */
  const closeInvite = useCallback(() => {
    if (!inviteOpen || inviteClosing) return;
    if (inviteTimer.current) window.clearTimeout(inviteTimer.current);
    setInviteClosing(true);
    inviteTimer.current = window.setTimeout(() => {
      setInviteOpen(false);
      setInviteClosing(false);
      inviteTimer.current = null;
    }, 200);
  }, [inviteOpen, inviteClosing]);

  useEffect(() => {
    if (!inviteOpen) return;
    function onKey(event: globalThis.KeyboardEvent) {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      closeInvite();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [inviteOpen, closeInvite]);

  /* 移除成员后的 FLIP：普通头像 380ms 平滑补位；跨行头像先左滑淡出，再从目标行右侧同时滑入。 */
  useLayoutEffect(() => {
    const container = avatarsRef.current;
    const previous = flipStart.current;
    flipStart.current = null;
    if (!container || !previous) return;
    if (prefersReducedMotion()) return;

    const nodes = Array.from(container.querySelectorAll<HTMLElement>('[data-member-id]'));
    nodes.forEach((node) => node.getAnimations().forEach((animation) => animation.cancel()));

    const moves: Array<{ node: HTMLElement; dx: number; dy: number; newLeft: number }> = [];
    nodes.forEach((node) => {
      const id = node.dataset.memberId;
      const before = id ? previous.get(id) : undefined;
      if (!before) return;
      const dx = before.left - node.offsetLeft;
      const dy = before.top - node.offsetTop;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
      moves.push({ node, dx, dy, newLeft: node.offsetLeft });
    });

    const switchOffset = MEMBER_WRAP_OUT_MS / MEMBER_WRAP_TOTAL_MS;
    const enterDistance = container.clientWidth + 38;

    moves.forEach((move) => {
      if (move.dy <= 0.5) {
        move.node.animate(
          [
            { transform: `translate(${move.dx}px, ${move.dy}px)` },
            { transform: 'translate(0, 0)' }
          ],
          { duration: MEMBER_SLIDE_MS, easing: 'cubic-bezier(0.33, 1, 0.68, 1)' }
        );
        return;
      }
      /* 从下一行顶到上一行：先向左滑出栏目并淡出，再从目标行右侧边界滑入。 */
      move.node.animate(
        [
          {
            transform: `translate(${move.dx}px, ${move.dy}px)`,
            opacity: 1,
            easing: 'cubic-bezier(0.4, 0, 1, 1)'
          },
          {
            transform: `translate(${-(move.newLeft + 46)}px, ${move.dy}px)`,
            opacity: 0,
            offset: switchOffset
          },
          {
            transform: `translate(${enterDistance - move.newLeft}px, 0px)`,
            opacity: 0,
            offset: switchOffset,
            easing: 'cubic-bezier(0.16, 1, 0.3, 1)'
          },
          { transform: 'translate(0, 0)', opacity: 1 }
        ],
        { duration: MEMBER_WRAP_TOTAL_MS, fill: 'both' }
      );
    });
  }, [removedOthers]);

  function showTip(text: string) {
    setTip(text);
    setTipClosing(false);
    if (tipTimer.current) window.clearTimeout(tipTimer.current);
    if (tipCloseTimer.current) window.clearTimeout(tipCloseTimer.current);
    tipTimer.current = window.setTimeout(() => {
      setTipClosing(true);
      tipCloseTimer.current = window.setTimeout(() => {
        setTip(null);
        setTipClosing(false);
        tipCloseTimer.current = null;
      }, 180);
    }, 1800);
  }

  function commitName(event?: FormEvent) {
    event?.preventDefault();
    const next = draft.trim();
    setEditing(false);
    if (!next || next === room.name) {
      setDraft(room.name);
      return;
    }
    session.renameRoom(next);
    showTip('聊天室名称已更新');
  }

  function setBlocked(id: string, blocked: boolean) {
    const next = blocked
      ? Array.from(new Set([...blockedOthers, id]))
      : blockedOthers.filter((item) => item !== id);
    setBlockedOthers(next);
    saveBlockedMembers(room.id, next);
  }

  function openMenu(target: { id: string; name: string; self: boolean }, element: HTMLElement) {
    const container = avatarsRef.current;
    const maxLeft = container ? Math.max(8, container.clientWidth - 218) : element.offsetLeft;
    lastMenuRect.current = actionsRef.current?.getBoundingClientRect() ?? null;
    if (menuTimer.current) {
      window.clearTimeout(menuTimer.current);
      menuTimer.current = null;
    }
    setMenuClosing(false);
    setMenu({
      ...target,
      left: Math.min(element.offsetLeft, maxLeft),
      top: element.offsetTop + 65,
      seq: Date.now()
    });
  }

  /* 成员之间连续右键：让操作栏从上一个位置平滑滑到新位置，而不是瞬移 */
  useLayoutEffect(() => {
    const el = actionsRef.current;
    const prev = lastMenuRect.current;
    lastMenuRect.current = null;
    if (!el || !prev || prefersReducedMotion()) return;
    const next = el.getBoundingClientRect();
    const dx = prev.left - next.left;
    const dy = prev.top - next.top;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
    el.animate(
      [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }],
      { duration: 280, easing: 'cubic-bezier(0.22, 0.61, 0.36, 1)' }
    );
  }, [menu?.seq]);

  function startPress(
    target: { id: string; name: string; self: boolean },
    element: HTMLElement
  ) {
    if (pressTimer.current) window.clearTimeout(pressTimer.current);
    pressTimer.current = window.setTimeout(() => openMenu(target, element), 480);
  }

  function clearPress() {
    if (pressTimer.current) {
      window.clearTimeout(pressTimer.current);
      pressTimer.current = null;
    }
  }

  const menuBlocked = menu ? blockedOthers.includes(menu.id) : false;

  /* 点击空白处 / Esc 收起成员操作栏 */
  useEffect(() => {
    if (!menu) return;
    const onDown = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (target?.closest('.chat-member-actions') || target?.closest('.chat-member')) return;
      closeMenu();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeMenu();
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menu, closeMenu]);

  function openInvite() {
    if (inviteTimer.current) {
      window.clearTimeout(inviteTimer.current);
      inviteTimer.current = null;
    }
    setInviteClosing(false);
    setInviteOpen(true);
  }

  return (
    <div className="chat-members">
      <div
        className={`chat-members__avatars${menu ? ' is-menu-open' : ''}`}
        ref={avatarsRef}
      >
        <button
          type="button"
          data-member-id="self"
          className="chat-member"
          onPointerDown={(event) =>
            startPress({ id: 'self', name: '我（本机用户）', self: true }, event.currentTarget)
          }
          onPointerUp={clearPress}
          onPointerLeave={clearPress}
          onContextMenu={(event) => {
            event.preventDefault();
            openMenu({ id: 'self', name: '我（本机用户）', self: true }, event.currentTarget);
          }}
        >
          <span className="chat-avatar chat-avatar--user" aria-hidden="true" />
          <span className="chat-member__name">我（本机用户）</span>
        </button>

        {OTHER_MEMBERS.filter((item) => !removedOthers.includes(item.id)).map((item) => {
          const blocked = blockedOthers.includes(item.id);
          return (
            <button
              key={item.id}
              type="button"
              data-member-id={item.id}
              className={['chat-member', 'chat-member--other', blocked ? 'is-blocked' : '']
                .filter(Boolean)
                .join(' ')}
              aria-label={blocked ? '其他成员（已屏蔽消息）' : '其他成员'}
              onPointerDown={(event) =>
                startPress({ id: item.id, name: '其他成员', self: false }, event.currentTarget)
              }
              onPointerUp={clearPress}
              onPointerLeave={clearPress}
              onContextMenu={(event) => {
                event.preventDefault();
                openMenu({ id: item.id, name: '其他成员', self: false }, event.currentTarget);
              }}
            >
              <span className="chat-avatar chat-avatar--other" aria-hidden="true" />
              {blocked && (
                <span className="chat-member__blocked" aria-hidden="true">
                  屏蔽中
                </span>
              )}
              <span className="chat-member__name">
                {blocked ? '其他成员（屏蔽中）' : '其他成员'}
              </span>
            </button>
          );
        })}

        <button
          type="button"
          data-member-id="invite"
          className="chat-members__invite"
          aria-label="邀请其他人"
          title="邀请其他人"
          onClick={() => {
            closeMenu();
            openInvite();
          }}
        >
          <span className="chat-plus-glyph" aria-hidden="true" />
        </button>

        {menu && (
          <div
            key={`${menu.id}-${menu.seq}`}
            ref={actionsRef}
            className={`chat-member-actions${menu.self ? ' is-self' : ''}${
              menuClosing ? ' is-closing' : ''
            }`}
            role="menu"
            style={{ left: menu.left, top: menu.top }}
            onPointerDown={(event) => event.stopPropagation()}
          >
            <span className="chat-member-actions__name">{menu.name}</span>
            {menu.self ? (
              <>
                <span className="chat-member-actions__badge">自己</span>
                <i className="chat-member-actions__divider chat-member-actions__divider--self" aria-hidden="true" />
                <span className="chat-member-actions__note">本机用户 · 仅自己可见</span>
              </>
            ) : (
              <>
                <i className="chat-member-actions__divider" aria-hidden="true" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    if (menuBlocked) {
                      setBlocked(menu.id, false);
                      showTip('已恢复显示该用户');
                    } else {
                      setBlocked(menu.id, true);
                      showTip('已屏蔽该用户的消息');
                    }
                    closeMenu();
                  }}
                >
                  {menuBlocked ? '恢复显示该用户' : '不显示该用户'}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    flipStart.current = readMemberPositions(avatarsRef.current);
                    setRemovedOthers((prev) => [...prev, menu.id]);
                    showTip('已移除该用户');
                    closeMenu();
                  }}
                >
                  移除该用户
                </button>
              </>
            )}
          </div>
        )}
      </div>

      <div
        className="chat-members__room"
        role="button"
        tabIndex={0}
        title="点击修改聊天室名称"
        onClick={() => {
          if (!editing) {
            setDraft(room.name);
            setEditing(true);
          }
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !editing) setEditing(true);
        }}
      >
        {editing ? (
          <form className="chat-members__rename" onSubmit={commitName}>
            <input
              autoFocus
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onBlur={() => commitName()}
              aria-label="聊天室名称"
            />
          </form>
        ) : (
          <span className="chat-members__roomname">由 {room.name} 创建的聊天室</span>
        )}
        <span className="chat-members__pencil" aria-hidden="true">
          <ChatIcon name="pencil" size={16} />
        </span>
      </div>

      <button type="button" className="chat-members__exit" onClick={onExit}>
        退出聊天室
      </button>

      {tip && (
        <span className={`chat-members__tip${tipClosing ? ' is-closing' : ''}`}>{tip}</span>
      )}

      {inviteOpen && (
        <div
          className={`chat-members__invite-layer${inviteClosing ? ' is-closing' : ''}`}
          onPointerDown={(event) => {
            if (event.target === event.currentTarget) closeInvite();
          }}
        >
          <button
            type="button"
            className="chat-members__invite-close"
            aria-label="关闭邀请"
            title="关闭邀请"
            onClick={closeInvite}
          >
            <ChatIcon name="close" size={16} />
          </button>
          <div className="chat-members__invite-card" role="dialog" aria-label="邀请其他人">
            <InvitePanelBody room={room} session={session} />
          </div>
        </div>
      )}
    </div>
  );
}
