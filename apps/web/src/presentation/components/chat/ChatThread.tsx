import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent
} from 'react';
import type { AiChatCard } from '../../../application/contracts/ai-chat';
import type { ChatMessage } from './chatStore';
import type { ChatSession } from './useChatSession';
import { ChatIcon } from './ChatIcon';

export interface StreamingView {
  messageId: string;
  content: string;
  cards: AiChatCard[];
}

interface ChatThreadProps {
  messages: ChatMessage[];
  streaming: StreamingView | null;
  session: ChatSession;
  roomId: string;
  searchQuery?: string;
  activeSearchMessageId?: string | null;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function Highlight({ text, query }: { text: string; query?: string }) {
  if (!query?.trim()) return <>{text}</>;
  const parts = text.split(new RegExp(`(${escapeRegExp(query.trim())})`, 'gi'));
  const lower = query.trim().toLowerCase();
  return (
    <>
      {parts.map((part, index) =>
        part.toLowerCase() === lower ? <mark key={`${part}-${index}`}>{part}</mark> : part
      )}
    </>
  );
}

/* 用户发送的链接：蓝色 + 底描边线，点击在新标签页打开。 */
const URL_PATTERN = /((?:https?:\/\/|www\.)[^\s<>"']+)/gi;

function RichText({ text, query }: { text: string; query?: string }) {
  const parts = text.split(URL_PATTERN);
  return (
    <>
      {parts.map((part, index) => {
        if (!part) return null;
        if (/^(?:https?:\/\/|www\.)/i.test(part)) {
          const href = /^www\./i.test(part) ? `https://${part}` : part;
          return (
            <a
              key={`link-${index}`}
              className="chat-link"
              href={href}
              target="_blank"
              rel="noreferrer noopener"
              onPointerDown={(event) => event.stopPropagation()}
              onContextMenu={(event) => event.stopPropagation()}
            >
              {part}
            </a>
          );
        }
        return <Highlight key={`text-${index}`} text={part} query={query} />;
      })}
    </>
  );
}

/** 单词卡复制内容：单词 / 片假名 / 罗马音 / 翻译 / 词性。 */
export function cardToText(card: AiChatCard): string {
  const payload = card.payload;
  return [
    payload.spelling ? `单词：${payload.spelling}` : '',
    payload.kana ? `片假名：${payload.kana}` : '',
    payload.romaji ? `罗马音：${payload.romaji}` : '',
    payload.primaryZh ? `翻译：${payload.primaryZh}` : '',
    payload.pos ? `词性：${payload.pos}` : ''
  ]
    .filter(Boolean)
    .join('\n');
}

export async function writeClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* 回退到 execCommand */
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

function WordCard({ card }: { card: AiChatCard }) {
  const payload = card.payload;
  const reading = [payload.kana, payload.romaji].filter(Boolean).join(' · ');
  const tag = payload.source === 'extra' ? '来源：网络' : '来源：本地';
  const meta = [payload.pos, payload.level].filter(Boolean).join(' · ');

  return (
    <article className="chat-card">
      <i className="chat-card__bar" aria-hidden="true" />
      <span className="chat-card__reading">{reading || '—'}</span>
      <span className="chat-card__source">{tag}</span>
      <span className="chat-card__word">{payload.spelling}</span>
      <i className="chat-card__divider" aria-hidden="true" />
      <span className="chat-card__translation">{payload.primaryZh || '—'}</span>
      <span className="chat-card__pos">{meta || '—'}</span>
    </article>
  );
}

function CardMask({ card }: { card: AiChatCard }) {
  return (
    <div className="chat-card-mask">
      <span className="chat-card-mask__label">你可能在找</span>
      <WordCard card={card} />
    </div>
  );
}

function MessageActions({
  closing,
  onCopy,
  onNote,
  onDelete
}: {
  closing: boolean;
  onCopy: () => void;
  onNote: (() => void) | null;
  onDelete: () => void;
}) {
  return (
    <div
      className={`chat-actions${closing ? ' is-closing' : ''}`}
      role="menu"
      aria-label="消息操作"
      onPointerDown={(event) => event.stopPropagation()}
    >
      <button
        type="button"
        role="menuitem"
        aria-label="复制"
        title="复制"
        /* 复制在按下的瞬间立即执行。 */
        onPointerDown={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onCopy();
        }}
      >
        <ChatIcon name="copy" size={24} />
      </button>
      <button
        type="button"
        role="menuitem"
        aria-label="存入笔记"
        title={onNote ? '存入笔记' : '这条消息没有可保存的文本'}
        disabled={!onNote}
        onClick={() => onNote?.()}
      >
        <ChatIcon name="note" size={24} />
      </button>
      <span className="chat-actions__divider" aria-hidden="true" />
      <button type="button" role="menuitem" aria-label="删除" title="删除" onClick={onDelete}>
        <ChatIcon name="trash" size={24} />
      </button>
    </div>
  );
}

function MessageRow({
  message,
  session,
  query,
  isActiveSearch,
  animationDelay,
  registerRef
}: {
  message: ChatMessage;
  session: ChatSession;
  query?: string;
  isActiveSearch: boolean;
  animationDelay: number;
  registerRef: (id: string, element: HTMLDivElement | null) => void;
}) {
  const [actionsOpen, setActionsOpen] = useState(false);
  const [actionsClosing, setActionsClosing] = useState(false);
  const [actionsBelow, setActionsBelow] = useState(false);
  const pressTimer = useRef<number | null>(null);
  const closeTimer = useRef<number | null>(null);
  const rowRef = useRef<HTMLDivElement | null>(null);
  const isAssistant = message.role === 'assistant';
  const hasCards = message.cards.length > 0;
  /* 存入笔记：查询结果卡优先存入卡片；普通消息存入文本。 */
  const noteAvailable =
    message.status === 'done' && (hasCards || Boolean(message.content.trim()))
      ? () => {
          if (message.cards.length) {
            message.cards.forEach((card) => void session.saveCardToNotes(card, message.id));
          } else {
            void session.saveMessageToNotes(message);
          }
        }
      : null;

  const clearCloseTimer = () => {
    if (closeTimer.current) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  };

  const openActions = useCallback(() => {
    clearCloseTimer();
    /* 顶部消息上方没有足够空间时，操作栏改为在气泡下方展开，避免被滚动容器裁掉。 */
    const content = rowRef.current?.querySelector<HTMLElement>('.chat-msg__content');
    if (content) {
      const scroller = content.closest('.chat-thread');
      const box = content.getBoundingClientRect();
      const bound = scroller?.getBoundingClientRect();
      setActionsBelow(box.top - (bound?.top ?? 0) < 88);
    }
    setActionsClosing(false);
    setActionsOpen(true);
  }, []);

  /* 点击空白处：长按菜单 50ms 内淡出，独立执行，不阻塞其他操作。 */
  const closeActions = useCallback(() => {
    if (!actionsOpen || actionsClosing) return;
    setActionsClosing(true);
    clearCloseTimer();
    closeTimer.current = window.setTimeout(() => {
      setActionsOpen(false);
      setActionsClosing(false);
    }, 50);
  }, [actionsOpen, actionsClosing]);

  useEffect(() => {
    if (!actionsOpen) return;
    function onOutside(event: MouseEvent) {
      if (rowRef.current && event.target instanceof Node && rowRef.current.contains(event.target)) {
        return;
      }
      closeActions();
    }
    function onKey(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape') closeActions();
    }
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, [actionsOpen, closeActions]);

  useEffect(() => {
    return () => {
      if (pressTimer.current) window.clearTimeout(pressTimer.current);
      clearCloseTimer();
    };
  }, []);

  function clearPress() {
    if (pressTimer.current) {
      window.clearTimeout(pressTimer.current);
      pressTimer.current = null;
    }
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    if ((event.target as HTMLElement).closest('button, a')) return;
    clearPress();
    pressTimer.current = window.setTimeout(openActions, 520);
  }

  async function copyMessage() {
    const text = [message.content, ...message.cards.map(cardToText)].filter(Boolean).join('\n\n');
    const ok = await writeClipboard(text);
    session.notify(ok ? '已复制' : '复制失败', ok ? 'ok' : 'error');
    closeActions();
  }

  const contentClass = [
    'chat-msg__content',
    actionsOpen ? 'is-actions-open' : '',
    actionsOpen && actionsBelow ? 'is-actions-below' : '',
    hasCards ? 'has-cards' : ''
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      ref={(element) => {
        rowRef.current = element;
        registerRef(message.id, element);
      }}
      className={[
        'chat-msg',
        isAssistant ? 'chat-msg--assistant' : 'chat-msg--user',
        isActiveSearch ? 'is-search-active' : ''
      ]
        .filter(Boolean)
        .join(' ')}
      style={{ '--msg-delay': `${animationDelay}ms` } as CSSProperties}
      data-chat-message-id={message.id}
    >
      {isAssistant && (
        <div
          className="chat-msg__ai-label"
          aria-hidden="true"
          onContextMenu={(event) => {
            event.preventDefault();
            event.stopPropagation();
            openActions();
          }}
        >
          AI
        </div>
      )}

      <div
        className={contentClass}
        onContextMenu={(event) => {
          event.preventDefault();
          openActions();
        }}
        onPointerDown={onPointerDown}
        onPointerMove={clearPress}
        onPointerUp={clearPress}
        onPointerCancel={clearPress}
        onPointerLeave={clearPress}
      >
        {actionsOpen && (
          <MessageActions
            closing={actionsClosing}
            onCopy={() => void copyMessage()}
            onNote={
              noteAvailable
                ? () => {
                    noteAvailable();
                    closeActions();
                  }
                : null
            }
            onDelete={() => {
              session.deleteMessage(message.id);
              closeActions();
            }}
          />
        )}

        {message.content.trim() && (
          <div
            className={[
              'chat-bubble',
              isAssistant ? 'chat-bubble--assistant' : 'chat-bubble--user',
              message.status === 'error' ? 'chat-bubble--error' : ''
            ]
              .filter(Boolean)
              .join(' ')}
          >
            {message.status === 'error' && <span className="chat-bubble__error-label">请求失败</span>}
            <span className="chat-bubble__text">
              <RichText text={message.content} query={query} />
            </span>
          </div>
        )}

        {hasCards && (
          <div className="chat-msg__cards">
            {message.cards.map((card) => (
              <CardMask key={card.id} card={card} />
            ))}
          </div>
        )}
      </div>

      {!isAssistant && (
        <div
          className="chat-avatar chat-avatar--user"
          aria-hidden="true"
          onContextMenu={(event) => {
            event.preventDefault();
            event.stopPropagation();
            openActions();
          }}
        />
      )}
    </div>
  );
}

/* 进入聊天室时，每条消息按 50ms 依次浮出（头像先、气泡后 50ms）。 */
const STAGGER_MS = 50;

export function ChatThread({
  messages,
  streaming,
  session,
  roomId,
  searchQuery,
  activeSearchMessageId
}: ChatThreadProps) {
  const refs = useRef(new Map<string, HTMLDivElement>());
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const stickToBottom = useRef(true);
  const firstPaint = useRef(true);
  const initialDelays = useRef<Map<string, number> | null>(null);
  const targetScroll = useRef(0);
  const wheelRaf = useRef<number | null>(null);

  if (initialDelays.current === null) {
    const map = new Map<string, number>();
    messages.forEach((message, index) => {
      map.set(message.id, index * STAGGER_MS);
    });
    initialDelays.current = map;
  }

  const registerRef = useCallback((id: string, element: HTMLDivElement | null) => {
    if (element) refs.current.set(id, element);
    else refs.current.delete(id);
  }, []);

  /* 切换聊天室时自动停留在对应聊天室底部。 */
  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    stickToBottom.current = true;
    element.scrollTop = element.scrollHeight;
    targetScroll.current = element.scrollTop;
  }, [roomId]);

  /* 新消息 / 流式增量抵达时贴底；用户主动上翻阅读历史时不打扰。 */
  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    if (firstPaint.current || stickToBottom.current) {
      element.scrollTop = element.scrollHeight;
      targetScroll.current = element.scrollTop;
      firstPaint.current = false;
    }
  }, [messages.length, streaming?.content]);

  /* 静默滚动 + 加速度：滚轮输入累加目标位置，rAF 以缓动逼近，产生自然的加速与柔和停止。 */
  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    targetScroll.current = element.scrollTop;

    const step = () => {
      const node = scrollRef.current;
      if (!node) {
        wheelRaf.current = null;
        return;
      }
      const diff = targetScroll.current - node.scrollTop;
      if (Math.abs(diff) < 0.5) {
        node.scrollTop = targetScroll.current;
        wheelRaf.current = null;
        return;
      }
      node.scrollTop += diff * 0.24;
      wheelRaf.current = requestAnimationFrame(step);
    };

    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey) return;
      event.preventDefault();
      const max = element.scrollHeight - element.clientHeight;
      targetScroll.current = Math.max(0, Math.min(max, targetScroll.current + event.deltaY));
      stickToBottom.current = targetScroll.current >= max - 120;
      if (wheelRaf.current === null) wheelRaf.current = requestAnimationFrame(step);
    };

    element.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      element.removeEventListener('wheel', onWheel);
      if (wheelRaf.current !== null) {
        cancelAnimationFrame(wheelRaf.current);
        wheelRaf.current = null;
      }
    };
  }, []);

  function handleScroll() {
    const element = scrollRef.current;
    if (!element) return;
    stickToBottom.current =
      element.scrollHeight - element.scrollTop - element.clientHeight < 120;
    if (wheelRaf.current === null) targetScroll.current = element.scrollTop;
  }

  useEffect(() => {
    if (!activeSearchMessageId) return;
    refs.current.get(activeSearchMessageId)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [activeSearchMessageId]);

  const empty = !messages.length && !streaming;

  return (
    <div className="chat-thread" role="log" aria-live="polite" ref={scrollRef} onScroll={handleScroll}>
      {empty && (
        <div className="chat-empty">
          <p className="chat-empty__title">开始和 AI 聊天吧</p>
          <p className="chat-empty__hint">向AI提出你的问题并邀请其他人组成聊天室协作学习！</p>
        </div>
      )}
      {messages.map((message) => (
        <MessageRow
          key={message.id}
          message={message}
          session={session}
          query={searchQuery}
          isActiveSearch={activeSearchMessageId === message.id}
          animationDelay={initialDelays.current?.get(message.id) ?? 0}
          registerRef={registerRef}
        />
      ))}
      {streaming && (
        <div
          className="chat-msg chat-msg--assistant is-streaming-row"
          data-chat-message-id={streaming.messageId}
        >
          <div className="chat-msg__ai-label" aria-hidden="true">
            AI
          </div>
          <div className="chat-msg__content is-streaming">
            {streaming.content.trim() && (
              <div className="chat-bubble chat-bubble--assistant">
                <span className="chat-bubble__text">
                  <RichText text={streaming.content} query={searchQuery} />
                  <span className="chat-caret" aria-hidden="true" />
                </span>
              </div>
            )}
            {streaming.cards.length > 0 && (
              <div className="chat-msg__cards">
                {streaming.cards.map((card) => (
                  <CardMask key={card.id} card={card} />
                ))}
              </div>
            )}
            {!streaming.content.trim() && !streaming.cards.length && (
              <div className="chat-bubble chat-bubble--assistant chat-bubble--waiting">
                <span className="chat-typing" aria-label="AI 正在回复">
                  <i />
                  <i />
                  <i />
                </span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

interface ChatComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  disabled: boolean;
  warning: boolean;
}

export function ChatComposer({ value, onChange, onSend, disabled, warning }: ChatComposerProps) {
  const canSend = value.trim().length > 0 && !disabled;

  function submit(event?: FormEvent) {
    event?.preventDefault();
    if (!canSend) return;
    onSend();
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== 'Enter' || event.shiftKey) return;
    if (event.nativeEvent.isComposing) return;
    event.preventDefault();
    submit();
  }

  return (
    <div className="chat-composer-wrap">
      {warning && (
        <p className="chat-composer__warning">聊天记录已超过 50 条，达到 100 条后将自动清理最早记录</p>
      )}
      <form className="chat-composer" onSubmit={submit}>
        <textarea
          className="chat-composer__input"
          value={value}
          placeholder="请输入文本"
          aria-label="输入消息"
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={onKeyDown}
        />
        <button
          className="chat-send"
          type="submit"
          disabled={!canSend}
          aria-label="发送"
          title="发送"
        >
          <span className="chat-send__arrow" aria-hidden="true" />
        </button>
      </form>
    </div>
  );
}
