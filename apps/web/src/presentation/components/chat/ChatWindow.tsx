import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent
} from 'react';
import { useChatWindow } from './ChatWindowProvider';
import { ChatIcon } from './ChatIcon';
import { ChatComposer, ChatThread } from './ChatThread';
import { ConfigPanelBody, InvitePanelBody, MembersPanelBody } from './ChatPanels';
import {
  loadWindowPosition,
  roomTone,
  saveWindowPosition,
  type ChatPosition
} from './chatStore';
import './chat.css';

const STAGE_WIDTH = 1920;
const STAGE_HEIGHT = 1080;
const WINDOW_WIDTH = 1087;
const WINDOW_HEIGHT = 714;
/* Sketch 中 AI/CHAT 窗口的落点：417, 173。 */
const DEFAULT_POSITION: ChatPosition = {
  left: Math.round((STAGE_WIDTH - WINDOW_WIDTH) / 2),
  top: 173
};

type Panel = 'config' | 'invite' | 'members' | null;

function clampPosition(
  position: ChatPosition,
  bounds: { width: number; height: number } = { width: STAGE_WIDTH, height: STAGE_HEIGHT }
): ChatPosition {
  return {
    left: Math.min(Math.max(0, position.left), bounds.width - WINDOW_WIDTH),
    top: Math.min(Math.max(0, position.top), bounds.height - WINDOW_HEIGHT)
  };
}

function normalize(value: string): string {
  return value.toLowerCase().replace(/\s+/g, '');
}

/* 关键词 / 错位 / 拼合检索：整串、分词、乱序子序列三种方式。 */
function isFuzzyMatch(haystack: string, query: string): boolean {
  const needle = normalize(query);
  if (needle.length < 2) return false;
  const hay = normalize(haystack);
  if (hay.includes(needle)) return true;
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length > 1 && tokens.every((token) => hay.includes(normalize(token)))) return true;
  let index = 0;
  for (const char of hay) {
    if (char === needle[index]) index += 1;
    if (index === needle.length) return true;
  }
  return false;
}

export function ChatWindow() {
  const { open, pinned, session, closeWindow, togglePinned } = useChatWindow();
  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);
  const [entering, setEntering] = useState(open);
  const [panel, setPanel] = useState<Panel>(null);
  const [panelClosing, setPanelClosing] = useState(false);
  const [plusMenu, setPlusMenu] = useState(false);
  const [plusClosing, setPlusClosing] = useState(false);
  const [plusMenuTop, setPlusMenuTop] = useState(326);
  const [joinCode, setJoinCode] = useState('');
  const [input, setInput] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchClosing, setSearchClosing] = useState(false);
  const [query, setQuery] = useState('');
  const [matchIndex, setMatchIndex] = useState(0);
  const [headerMenu, setHeaderMenu] = useState<{ x: number; y: number } | null>(null);
  const [position, setPosition] = useState<ChatPosition>(() =>
    clampPosition(loadWindowPosition() ?? DEFAULT_POSITION)
  );
  const [dragging, setDragging] = useState(false);
  const [exitingRoomId, setExitingRoomId] = useState<string | null>(null);
  const [enteringRoomId, setEnteringRoomId] = useState<string | null>(null);
  const [railMenu, setRailMenu] = useState<{ roomId: string; top: number } | null>(null);
  const [railMenuClosing, setRailMenuClosing] = useState(false);
  const [noticeView, setNoticeView] = useState<{
    tone: 'ok' | 'error';
    text: string;
    key: number;
  } | null>(null);
  const [noticeLeaving, setNoticeLeaving] = useState(false);

  const windowRef = useRef<HTMLElement | null>(null);
  const railListRef = useRef<HTMLDivElement | null>(null);
  const railPositions = useRef(new Map<string, number>());
  const knownRoomIds = useRef(new Set<string>());
  const positionRef = useRef(position);
  const dragRef = useRef<{
    pointerId: number;
    originX: number;
    originY: number;
    startLeft: number;
    startTop: number;
    scale: number;
    moved: boolean;
    samples: Array<{ t: number; x: number; y: number }>;
  } | null>(null);
  const inertiaRef = useRef<number | null>(null);
  const panelTimer = useRef<number | null>(null);
  const searchTimer = useRef<number | null>(null);
  const plusTimer = useRef<number | null>(null);
  const exitTimer = useRef<number | null>(null);
  const railMenuTimer = useRef<number | null>(null);
  const noticeLeaveTimer = useRef<number | null>(null);
  const noticeSeq = useRef(0);
  const railMenuRef = useRef(railMenu);
  const noticeViewRef = useRef(noticeView);

  positionRef.current = position;
  railMenuRef.current = railMenu;
  noticeViewRef.current = noticeView;

  useEffect(() => {
    const ids = new Set(session.rooms.map((item) => item.id));
    const added = session.rooms.find((item) => !knownRoomIds.current.has(item.id));
    const firstSync = knownRoomIds.current.size === 0;
    knownRoomIds.current = ids;
    if (firstSync || !added) return;
    setEnteringRoomId(added.id);
    const timer = window.setTimeout(() => setEnteringRoomId(null), 340);
    return () => window.clearTimeout(timer);
  }, [session.rooms]);

  function clearTimer(timer: { current: number | null }) {
    if (timer.current) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
  }

  function readStageScale(): number {
    const stage = windowRef.current?.closest('.dt-stage');
    if (!(stage instanceof HTMLElement)) return 1;
    const raw = getComputedStyle(stage).getPropertyValue('--dt-scale');
    const value = Number.parseFloat(raw);
    return Number.isFinite(value) && value > 0 ? value : 1;
  }

  /* 舞台可能大于 1920×1080（超宽/竖高窗口），拖拽边界以实际舞台尺寸为准。 */
  function readStageBounds(): { width: number; height: number } {
    const stage = windowRef.current?.closest('.dt-stage') ?? document.querySelector('.dt-stage');
    if (!(stage instanceof HTMLElement)) return { width: STAGE_WIDTH, height: STAGE_HEIGHT };
    const style = getComputedStyle(stage);
    const width = Number.parseFloat(style.getPropertyValue('--dt-stage-w'));
    const height = Number.parseFloat(style.getPropertyValue('--dt-stage-h'));
    return {
      width: Number.isFinite(width) && width > 0 ? width : STAGE_WIDTH,
      height: Number.isFinite(height) && height > 0 ? height : STAGE_HEIGHT
    };
  }

  const closePanel = useCallback(() => {
    if (panelClosing) return;
    setPanelClosing(true);
    clearTimer(panelTimer);
    panelTimer.current = window.setTimeout(() => {
      setPanel(null);
      setPanelClosing(false);
    }, 210);
  }, [panelClosing]);

  const closeSearch = useCallback(() => {
    if (searchClosing) return;
    setSearchClosing(true);
    clearTimer(searchTimer);
    searchTimer.current = window.setTimeout(() => {
      setSearchOpen(false);
      setSearchClosing(false);
      setQuery('');
      setMatchIndex(0);
    }, 200);
  }, [searchClosing]);

  /* 会话栏「加入会话」浮层：关闭时先淡出 180ms 再卸载。 */
  const closePlusMenu = useCallback(() => {
    if (!plusMenu || plusClosing) return;
    clearTimer(plusTimer);
    setPlusClosing(true);
    plusTimer.current = window.setTimeout(() => {
      setPlusMenu(false);
      setPlusClosing(false);
    }, 180);
  }, [plusMenu, plusClosing]);

  /* 房间头像右键的成员条：关闭时先淡出 180ms 再卸载。 */
  const closeRailMenu = useCallback(() => {
    if (!railMenuRef.current || railMenuTimer.current) return;
    setRailMenuClosing(true);
    railMenuTimer.current = window.setTimeout(() => {
      setRailMenu(null);
      setRailMenuClosing(false);
      railMenuTimer.current = null;
    }, 180);
  }, []);

  /* 房间码等操作提示：先播入场；提示被清除后保留 DOM 播完退场再卸载。 */
  useEffect(() => {
    const next = session.notice;
    if (next) {
      if (noticeLeaveTimer.current) {
        window.clearTimeout(noticeLeaveTimer.current);
        noticeLeaveTimer.current = null;
      }
      noticeSeq.current += 1;
      setNoticeLeaving(false);
      setNoticeView({ tone: next.tone, text: next.text, key: noticeSeq.current });
      return;
    }
    if (!noticeViewRef.current) return;
    setNoticeLeaving(true);
    noticeLeaveTimer.current = window.setTimeout(() => {
      setNoticeView(null);
      setNoticeLeaving(false);
      noticeLeaveTimer.current = null;
    }, 180);
  }, [session.notice]);

  useEffect(() => {
    if (open) {
      setMounted(true);
      /* 首次打开且无历史位置：按实际舞台居中，超宽/竖高窗口也保持落点合理。 */
      if (!loadWindowPosition()) {
        const bounds = readStageBounds();
        const centered: ChatPosition = {
          left: Math.round((bounds.width - WINDOW_WIDTH) / 2),
          top: Math.min(
            173 + Math.round(Math.max(0, bounds.height - STAGE_HEIGHT) / 2),
            bounds.height - WINDOW_HEIGHT
          )
        };
        setPosition(centered);
        saveWindowPosition(centered);
      }
      setClosing(false);
      /* 入场动画只在打开时播放一次，避免拖拽等重渲染重播。 */
      setEntering(true);
      const timer = window.setTimeout(() => setEntering(false), 480);
      setPanel(null);
      setPanelClosing(false);
      setSearchOpen(false);
      setSearchClosing(false);
      setQuery('');
      clearTimer(plusTimer);
      setPlusMenu(false);
      setPlusClosing(false);
      clearTimer(railMenuTimer);
      setRailMenu(null);
      setRailMenuClosing(false);
      return () => window.clearTimeout(timer);
    }
    if (!mounted) return;
    setClosing(true);
    const timer = window.setTimeout(() => {
      setMounted(false);
      setClosing(false);
    }, 200);
    return () => window.clearTimeout(timer);
  }, [open, mounted]);

  useEffect(() => {
    if (!open) return;
    function onKey(event: globalThis.KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        setSearchClosing(false);
        setSearchOpen(true);
        setPanel(null);
        closePlusMenu();
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, closePlusMenu]);

  useEffect(() => {
    if (!plusMenu && !headerMenu && !railMenu) return;
    function close(event: MouseEvent) {
      if (
        event.target instanceof HTMLElement &&
        event.target.closest('.chat-plus-menu, .chat-window-menu, .chat-memberbar')
      ) {
        return;
      }
      closePlusMenu();
      setHeaderMenu(null);
      closeRailMenu();
    }
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [plusMenu, headerMenu, railMenu, closePlusMenu, closeRailMenu]);

  useEffect(() => {
    return () => {
      if (inertiaRef.current) cancelAnimationFrame(inertiaRef.current);
      clearTimer(panelTimer);
      clearTimer(searchTimer);
      clearTimer(plusTimer);
      clearTimer(exitTimer);
      clearTimer(railMenuTimer);
      clearTimer(noticeLeaveTimer);
    };
  }, []);

  /* 新增 / 删除聊天室：其余头像以 FLIP 加速度补位，保持对齐。 */
  useLayoutEffect(() => {
    const container = railListRef.current;
    if (!container) return;
    const nodes = Array.from(container.querySelectorAll<HTMLElement>('[data-room-avatar]'));
    const next = new Map<string, number>();
    nodes.forEach((node) => {
      const id = node.dataset.roomAvatar ?? '';
      const top = node.offsetTop;
      if (id && id !== exitingRoomId) {
        const prev = railPositions.current.get(id);
        if (prev !== undefined && Math.abs(prev - top) > 0.5) {
          node.animate(
            [{ transform: `translateY(${prev - top}px)` }, { transform: 'translateY(0)' }],
            { duration: 280, easing: 'cubic-bezier(0.22,0.61,0.36,1)' }
          );
        }
      }
      if (id) next.set(id, top);
    });
    railPositions.current = next;
  }, [session.rooms, exitingRoomId]);

  const room = session.activeRoom;

  const matches = (() => {
    if (!room || !query.trim()) return [];
    return room.messages.filter((message) => {
      const haystack = [
        message.content,
        ...message.cards.map((card) =>
          [
            card.payload.spelling,
            card.payload.kana,
            card.payload.romaji,
            card.payload.primaryZh,
            card.payload.pos
          ].join(' ')
        )
      ].join(' ');
      return isFuzzyMatch(haystack, query);
    });
  })();

  const safeMatchIndex = matches.length ? Math.min(matchIndex, matches.length - 1) : 0;
  const activeMatch = matches[safeMatchIndex] ?? null;

  useEffect(() => {
    setMatchIndex(0);
  }, [query, session.activeRoomId]);

  function stepMatch(direction: 1 | -1) {
    if (!matches.length) return;
    setMatchIndex((prev) => {
      const next = prev + direction;
      if (next < 0) return matches.length - 1;
      if (next >= matches.length) return 0;
      return next;
    });
  }

  function openSearch() {
    clearTimer(searchTimer);
    setSearchClosing(false);
    setSearchOpen(true);
    setPanel(null);
    closePlusMenu();
  }

  function toggleSearch() {
    if (searchOpen) closeSearch();
    else openSearch();
  }

  function openPanel(next: Exclude<Panel, null>) {
    clearTimer(panelTimer);
    setPanelClosing(false);
    if (panel === next && !panelClosing) {
      closePanel();
      return;
    }
    setPanel(next);
    closePlusMenu();
    setHeaderMenu(null);
    closeRailMenu();
    if (searchOpen) closeSearch();
  }

  function onHeaderPointerDown(event: ReactPointerEvent<HTMLElement>) {
    if (event.button !== 0) return;
    if ((event.target as HTMLElement).closest('button, input')) return;
    if (inertiaRef.current) {
      cancelAnimationFrame(inertiaRef.current);
      inertiaRef.current = null;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      originX: event.clientX,
      originY: event.clientY,
      startLeft: positionRef.current.left,
      startTop: positionRef.current.top,
      scale: readStageScale(),
      moved: false,
      samples: [{ t: performance.now(), x: event.clientX, y: event.clientY }]
    };
  }

  function onHeaderPointerMove(event: ReactPointerEvent<HTMLElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.originX;
    const dy = event.clientY - drag.originY;
    if (!drag.moved) {
      // 拖动阈值：轻微抖动/点击不会被识别为移动，避免窗口过度灵敏
      if (Math.hypot(dx, dy) < 7) return;
      drag.moved = true;
      setDragging(true);
    }
    const next = clampPosition(
      {
        left: drag.startLeft + dx / drag.scale,
        top: drag.startTop + dy / drag.scale
      },
      readStageBounds()
    );
    setPosition(next);
    drag.samples.push({ t: performance.now(), x: event.clientX, y: event.clientY });
    if (drag.samples.length > 4) drag.samples.shift();
  }

  function onHeaderPointerUp(event: ReactPointerEvent<HTMLElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (!drag.moved) return;
    setDragging(false);
    saveWindowPosition(positionRef.current);

    const last = drag.samples[drag.samples.length - 1];
    const prev = drag.samples[drag.samples.length - 2];
    if (!last || !prev) return;
    const dt = last.t - prev.t;
    if (dt <= 0 || dt > 120) return;
    let vx = (((last.x - prev.x) / dt) * 16) / drag.scale;
    let vy = (((last.y - prev.y) / dt) * 16) / drag.scale;
    // 降低灵敏度：限制甩动速度并显著衰减惯性，窗口基本跟随指针
    const speed = Math.hypot(vx, vy);
    const cap = 9;
    if (speed > cap) {
      vx = (vx / speed) * cap;
      vy = (vy / speed) * cap;
    }
    vx *= 0.45;
    vy *= 0.45;
    if (Math.abs(vx) < 0.3 && Math.abs(vy) < 0.3) return;

    function glide() {
      vx *= 0.9;
      vy *= 0.9;
      const current = positionRef.current;
      const next = clampPosition(
        { left: current.left + vx, top: current.top + vy },
        readStageBounds()
      );
      if (next.left !== current.left + vx) vx = 0;
      if (next.top !== current.top + vy) vy = 0;
      setPosition(next);
      if (Math.abs(vx) < 0.15 && Math.abs(vy) < 0.15) {
        saveWindowPosition(next);
        inertiaRef.current = null;
        return;
      }
      inertiaRef.current = requestAnimationFrame(glide);
    }
    inertiaRef.current = requestAnimationFrame(glide);
  }

  function handleExitRoom() {
    const id = session.activeRoomId;
    closePanel();
    closeRailMenu();
    setExitingRoomId(id);
    clearTimer(exitTimer);
    /* 左侧图标先快速淡出，再移除房间并让下方图标加速度补位。 */
    exitTimer.current = window.setTimeout(() => {
      session.exitRoom();
      setExitingRoomId(null);
    }, 170);
  }

  if (!mounted || !room) return null;

  const streaming =
    session.streaming && session.streaming.roomId === room.id
      ? {
          messageId: session.streaming.messageId,
          content: session.streaming.content,
          cards: session.streaming.cards
        }
      : null;

  const railMenuRoom = railMenu ? session.rooms.find((item) => item.id === railMenu.roomId) : null;

  function sendMessage() {
    const text = input;
    setInput('');
    void session.send(text);
  }

  return (
    <section
      ref={windowRef}
      className={[
        'chat-window',
        entering ? 'is-entering' : '',
        closing ? 'is-closing' : '',
        dragging ? 'is-dragging' : '',
        pinned ? 'is-pinned' : ''
      ]
        .filter(Boolean)
        .join(' ')}
      style={{ left: position.left, top: position.top }}
      role="dialog"
      aria-label="AI 聊天窗口"
      aria-modal="false"
      data-chat-window
    >
      <header
        className="chat-window__header"
        onPointerDown={onHeaderPointerDown}
        onPointerMove={onHeaderPointerMove}
        onPointerUp={onHeaderPointerUp}
        onPointerCancel={onHeaderPointerUp}
        onContextMenu={(event) => {
          event.preventDefault();
          const rect = windowRef.current?.getBoundingClientRect();
          if (!rect) return;
          const scale = readStageScale();
          setHeaderMenu({
            x: Math.max(
              0,
              Math.min((event.clientX - rect.left) / scale, WINDOW_WIDTH - 168)
            ),
            y: Math.max(
              0,
              Math.min((event.clientY - rect.top) / scale, WINDOW_HEIGHT - 96)
            )
          });
          closePlusMenu();
          closeRailMenu();
        }}
      >
        <button
          type="button"
          className="chat-window__back"
          aria-label="关闭聊天窗口"
          title="关闭"
          onClick={() => closeWindow()}
          onPointerDown={(event) => event.stopPropagation()}
        >
          <span className="chat-window__x" aria-hidden="true">
            <i />
            <i />
          </span>
        </button>
        <div className="chat-window__tools">
          <button
            type="button"
            className={searchOpen ? 'is-active' : ''}
            aria-label="搜索聊天记录"
            title="搜索聊天记录（Ctrl+F）"
            onClick={toggleSearch}
            onPointerDown={(event) => event.stopPropagation()}
          >
            <ChatIcon name="search" size={22} />
          </button>
          <button
            type="button"
            className={panel === 'config' && !panelClosing ? 'is-active' : ''}
            aria-label="AI 配置"
            title="AI 配置"
            onClick={() => openPanel('config')}
            onPointerDown={(event) => event.stopPropagation()}
          >
            <ChatIcon name="sliders" size={22} />
          </button>
          <button
            type="button"
            className={panel === 'invite' && !panelClosing ? 'is-active' : ''}
            aria-label="邀请"
            title="邀请"
            onClick={() => openPanel('invite')}
            onPointerDown={(event) => event.stopPropagation()}
          >
            <ChatIcon name="user-plus" size={22} />
          </button>
          <button
            type="button"
            className={panel === 'members' && !panelClosing ? 'is-active' : ''}
            aria-label="成员与设置"
            title="成员与设置"
            onClick={() => openPanel('members')}
            onPointerDown={(event) => event.stopPropagation()}
          >
            <ChatIcon name="users" size={22} />
          </button>
        </div>
      </header>

      {noticeView && (
        <button
          key={noticeView.key}
          type="button"
          className={`chat-notice is-${noticeView.tone}${noticeLeaving ? ' is-leaving' : ''}`}
          onClick={() => session.clearNotice()}
        >
          {noticeView.text}
        </button>
      )}

      <div className="chat-window__body">
        <aside className="chat-rail" aria-label="本机聊天室">
          <div className="chat-rail__list" ref={railListRef}>
            {session.rooms.map((item, index) => (
              <button
                key={item.id}
                type="button"
                data-room-avatar={item.id}
                className={[
                  'chat-rail__avatar',
                  item.id === room.id ? 'is-active' : '',
                  item.id === exitingRoomId ? 'is-leaving' : '',
                  item.id === enteringRoomId ? 'is-entering' : ''
                ]
                  .filter(Boolean)
                  .join(' ')}
                style={{ background: roomTone(index) }}
                title={item.name}
                aria-label={`切换到${item.name}`}
                aria-pressed={item.id === room.id}
                onClick={() => {
                  if (item.id === exitingRoomId) return;
                  session.selectRoom(item.id);
                }}
                onContextMenu={(event) => {
                  event.preventDefault();
                  const windowRect = windowRef.current?.getBoundingClientRect();
                  if (!windowRect) return;
                  const avatarRect = event.currentTarget.getBoundingClientRect();
                  const scale = readStageScale();
                  clearTimer(railMenuTimer);
                  setRailMenuClosing(false);
                  setRailMenu({
                    roomId: item.id,
                    top: Math.max(0, (avatarRect.top - windowRect.top) / scale)
                  });
                  closePlusMenu();
                  setHeaderMenu(null);
                }}
              >
                <span className="chat-rail__initial" aria-hidden="true">
                  {item.name.trim().slice(0, 1) || '·'}
                </span>
              </button>
            ))}
          </div>
          <button
            type="button"
            className="chat-rail__plus"
            aria-label="新建聊天室"
            title="新建聊天室"
            onClick={(event) => {
              event.stopPropagation();
              const windowRect = windowRef.current?.getBoundingClientRect();
              if (windowRect) {
                const plusRect = event.currentTarget.getBoundingClientRect();
                setPlusMenuTop(
                  Math.round((plusRect.top - windowRect.top) / readStageScale())
                );
              }
              if (plusMenu) {
                closePlusMenu();
              } else {
                clearTimer(plusTimer);
                setPlusClosing(false);
                setPlusMenu(true);
              }
              closeRailMenu();
            }}
          >
            <span className="chat-plus-glyph" aria-hidden="true" />
          </button>
        </aside>

        <div className="chat-main">
          <ChatThread
            key={room.id}
            messages={room.messages}
            streaming={streaming}
            session={session}
            roomId={room.id}
            searchQuery={searchOpen ? query : ''}
            activeSearchMessageId={searchOpen ? (activeMatch?.id ?? null) : null}
          />

          <ChatComposer
            value={input}
            onChange={setInput}
            onSend={sendMessage}
            disabled={Boolean(session.streaming)}
            warning={session.userMessageCount > session.maxUserMessages / 2}
          />

        </div>
      </div>

      {searchOpen && (
        <div className={`chat-search-overlay${searchClosing ? ' is-closing' : ''}`}>
          <div className="chat-searchbar" role="search">
            <input
              autoFocus
              value={query}
              placeholder="查询聊天记录"
              aria-label="查询聊天记录"
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') closeSearch();
                if (event.key === 'Enter') {
                  event.preventDefault();
                  stepMatch(event.shiftKey ? -1 : 1);
                }
              }}
            />
          </div>
          <div className="chat-searchnav">
            <button
              type="button"
              aria-label="上一个匹配"
              title="上一个匹配"
              disabled={!matches.length}
              onClick={() => stepMatch(-1)}
            >
              <ChatIcon name="chevron-up" size={24} />
            </button>
            <button
              type="button"
              aria-label="下一个匹配"
              title="下一个匹配"
              disabled={!matches.length}
              onClick={() => stepMatch(1)}
            >
              <ChatIcon name="chevron-down" size={24} />
            </button>
            <button
              type="button"
              aria-label="关闭搜索"
              title="关闭搜索"
              onClick={closeSearch}
            >
              <ChatIcon name="close" size={24} />
            </button>
          </div>
        </div>
      )}

      {panel === 'config' && (
        <div className={`chat-float chat-float--config${panelClosing ? ' is-closing' : ''}`}>
          <ConfigPanelBody
            config={session.config}
            onApply={session.applyConfig}
            onDone={closePanel}
          />
        </div>
      )}

      {panel === 'invite' && (
        <div className={`chat-float chat-float--invite${panelClosing ? ' is-closing' : ''}`}>
          <InvitePanelBody room={room} session={session} />
        </div>
      )}

      {panel === 'members' && (
        <div className={`chat-float chat-float--members${panelClosing ? ' is-closing' : ''}`}>
          <MembersPanelBody room={room} session={session} onExit={handleExitRoom} />
        </div>
      )}

      {plusMenu && (
        <div
          className={`chat-plus-menu${plusClosing ? ' is-closing' : ''}`}
          role="menu"
          aria-label="聊天室操作"
          style={{ top: plusMenuTop }}
        >
          <button
            type="button"
            role="menuitem"
            className="chat-plus-menu__create"
            onClick={() => {
              session.createNewRoom();
              closePlusMenu();
            }}
          >
            <span className="chat-plus-menu__bar" aria-hidden="true" />
            <span>发起新的会话，邀请其他人自动创建聊天室</span>
          </button>
          <form
            className="chat-plus-menu__join"
            onSubmit={(event) => {
              event.preventDefault();
              const ok = session.joinRoom(joinCode);
              if (ok) {
                setJoinCode('');
                closePlusMenu();
              }
            }}
          >
            <span className="chat-plus-menu__bar" aria-hidden="true" />
            <span className="chat-plus-menu__title">加入其他人的聊天室</span>
            <input
              value={joinCode}
              placeholder="输入房间码/链接"
              aria-label="输入房间码或邀请链接"
              onChange={(event) => setJoinCode(event.target.value)}
            />
          </form>
        </div>
      )}

      {railMenu && railMenuRoom && (
        <div
          className={`chat-memberbar${railMenuClosing ? ' is-closing' : ''}`}
          style={{ top: railMenu.top }}
          role="menu"
          aria-label="会话成员"
        >
          <span className="chat-memberbar__title">{railMenuRoom.name}</span>
          <span className="chat-memberbar__row">
            <span className="chat-avatar chat-avatar--user" />
            <span>我（本机用户）</span>
          </span>
          <span className="chat-memberbar__note">仅本机 · 未接云同步</span>
        </div>
      )}

      {headerMenu && (
        <div
          className="chat-window-menu"
          style={{ left: headerMenu.x, top: headerMenu.y }}
          role="menu"
          onPointerDown={(event) => event.stopPropagation()}
        >
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={pinned}
            onClick={() => {
              togglePinned();
              setHeaderMenu(null);
            }}
          >
            <span className="chat-window-menu__label">
              <ChatIcon name="chevron-up" size={16} />
              始终置顶窗口
            </span>
            {pinned && <ChatIcon name="check" size={16} />}
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setHeaderMenu(null);
              closeWindow();
            }}
          >
            <span className="chat-window-menu__label">
              <ChatIcon name="close" size={16} />
              关闭窗口
            </span>
          </button>
        </div>
      )}
    </section>
  );
}
