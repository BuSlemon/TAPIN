/* 本机聊天会话状态：房间、消息、流式回复与笔记保存。
 * 所有数据只写入 localStorage；不做云端同步，也不伪造其他成员。
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useServices } from '../../../app/ServicesProvider';
import type { AiChatCard, AiChatMessageInput } from '../../../application/contracts/ai-chat';
import {
  createRoom,
  createRoomCode,
  countUserMessages,
  loadActiveRoomId,
  loadConfig,
  loadRooms,
  saveActiveRoomId,
  saveConfig,
  saveRooms,
  trimUserMessages,
  newMessageId,
  MAX_USER_MESSAGES,
  type ChatConfig,
  type ChatMessage,
  type ChatRoom
} from './chatStore';
import { streamCustomChat } from './customProvider';

interface StreamingDraft {
  roomId: string;
  messageId: string;
  content: string;
  cards: AiChatCard[];
}

interface Notice {
  tone: 'ok' | 'error';
  text: string;
}

const REQUEST_TIMEOUT_MS = 120_000;
const HISTORY_LIMIT = 20;

function initialActiveId(rooms: ChatRoom[]): string {
  const stored = loadActiveRoomId();
  if (stored && rooms.some((room) => room.id === stored)) return stored;
  return rooms[0].id;
}

function saveResultText(
  response:
    | { success: true; data: { duplicate?: boolean } }
    | { success: false; error: { code: string; message: string } },
  successText: string
): Notice {
  if (!response.success) {
    return { tone: 'error', text: `保存失败：${response.error.message || response.error.code}` };
  }
  return {
    tone: 'ok',
    text: response.data.duplicate ? '已在笔记中' : successText
  };
}

function toHistory(messages: ChatMessage[]): AiChatMessageInput[] {
  return messages
    .filter((message) => message.status === 'done' && message.content.trim())
    .slice(-HISTORY_LIMIT)
    .map((message) => ({ role: message.role, content: message.content }));
}

export function useChatSession() {
  const { services } = useServices();
  const notes = services.notes;

  const initialRef = useRef<{ rooms: ChatRoom[]; activeId: string } | null>(null);
  if (!initialRef.current) {
    const initial = loadRooms().map((room) => ({
      ...room,
      messages: trimUserMessages(room.messages)
    }));
    const seeded = initial.length ? initial : [createRoom('我的聊天室')];
    initialRef.current = { rooms: seeded, activeId: initialActiveId(seeded) };
  }
  const [rooms, setRooms] = useState<ChatRoom[]>(initialRef.current.rooms);
  const [activeRoomId, setActiveRoomId] = useState<string>(initialRef.current.activeId);
  const [config, setConfig] = useState<ChatConfig>(loadConfig);
  const [streaming, setStreaming] = useState<StreamingDraft | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  const roomsRef = useRef(rooms);
  const activeRef = useRef(activeRoomId);
  const streamingRef = useRef(streaming);
  const noticeTimer = useRef<number | null>(null);
  const mountedRef = useRef(true);

  roomsRef.current = rooms;
  activeRef.current = activeRoomId;
  streamingRef.current = streaming;

  useEffect(() => {
    saveRooms(rooms);
  }, [rooms]);

  useEffect(() => {
    saveActiveRoomId(activeRoomId);
  }, [activeRoomId]);

  useEffect(() => {
    if (!rooms.some((room) => room.id === activeRoomId) && rooms.length) {
      setActiveRoomId(rooms[0].id);
    }
  }, [rooms, activeRoomId]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
    };
  }, []);

  const flash = useCallback((next: Notice) => {
    if (!mountedRef.current) return;
    setNotice(next);
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => {
      if (mountedRef.current) setNotice(null);
    }, 2400);
  }, []);

  const activeRoom = rooms.find((room) => room.id === activeRoomId) ?? rooms[0] ?? null;

  const selectRoom = useCallback((id: string) => {
    if (roomsRef.current.some((room) => room.id === id)) setActiveRoomId(id);
  }, []);

  /* 通过 8 位房间码 / 邀请链接加入；本机已有同码房间则直接切换，否则新建本机房间。 */
  const joinRoom = useCallback(
    (raw: string): boolean => {
      let code = raw.trim();
      const matched = code.match(/room=([A-Za-z0-9]+)/i);
      if (matched) code = matched[1];
      code = code.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
      if (code.length !== 8) {
        flash({ tone: 'error', text: '房间码应为 8 位字母或数字' });
        return false;
      }
      const existing = roomsRef.current.find((room) => room.code.toUpperCase() === code);
      if (existing) {
        setActiveRoomId(existing.id);
        flash({ tone: 'ok', text: '已加入聊天室' });
        return true;
      }
      const room = createRoom(`聊天室 ${code}`);
      room.code = code;
      setRooms((prev) => [...prev, room]);
      setActiveRoomId(room.id);
      flash({ tone: 'ok', text: `已加入聊天室 ${code}` });
      return true;
    },
    [flash]
  );

  const createNewRoom = useCallback(() => {
    const room = createRoom();
    setRooms((prev) => [...prev, { ...room, name: `聊天室 ${prev.length + 1}` }]);
    setActiveRoomId(room.id);
  }, []);

  const renameRoom = useCallback((name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setRooms((prev) =>
      prev.map((room) =>
        room.id === activeRef.current ? { ...room, name: trimmed, updatedAt: Date.now() } : room
      )
    );
  }, []);

  const regenerateCode = useCallback(() => {
    const code = createRoomCode();
    setRooms((prev) =>
      prev.map((room) =>
        room.id === activeRef.current ? { ...room, code, updatedAt: Date.now() } : room
      )
    );
    flash({ tone: 'ok', text: `房间码已更新：${code}` });
  }, [flash]);

  const exitRoom = useCallback(() => {
    const remaining = roomsRef.current.filter((room) => room.id !== activeRef.current);
    if (remaining.length) {
      setRooms(remaining);
      setActiveRoomId(remaining[0].id);
      return;
    }
    const fresh = createRoom();
    setRooms([fresh]);
    setActiveRoomId(fresh.id);
  }, []);

  const deleteMessage = useCallback((messageId: string) => {
    setRooms((prev) =>
      prev.map((room) =>
        room.id === activeRef.current
          ? {
              ...room,
              messages: room.messages.filter((message) => message.id !== messageId),
              updatedAt: Date.now()
            }
          : room
      )
    );
  }, []);

  const deleteCard = useCallback((messageId: string, cardId: string) => {
    setRooms((prev) =>
      prev.map((room) => {
        if (room.id !== activeRef.current) return room;
        const messages = room.messages
          .map((message) =>
            message.id === messageId
              ? { ...message, cards: message.cards.filter((card) => card.id !== cardId) }
              : message
          )
          .filter((message) => message.role === 'user' || message.content.trim() || message.cards.length);
        return { ...room, messages, updatedAt: Date.now() };
      })
    );
  }, []);

  const saveCardToNotes = useCallback(
    async (card: AiChatCard, messageId?: string) => {
      const response = await notes.saveCard({
        card: { id: card.id, type: card.type, payload: card.payload },
        conversationId: activeRef.current,
        ...(messageId ? { messageId } : {})
      });
      flash(saveResultText(response, '已保存到笔记'));
    },
    [notes, flash]
  );

  const saveMessageToNotes = useCallback(
    async (message: ChatMessage) => {
      if (!message.content.trim()) {
        flash({ tone: 'error', text: '这条消息没有可保存的文本' });
        return;
      }
      const response = await notes.saveMessage({
        conversationId: activeRef.current,
        messageId: message.id,
        content: message.content
      });
      flash(saveResultText(response, '已保存到笔记'));
    },
    [notes, flash]
  );

  const applyConfig = useCallback((next: ChatConfig) => {
    saveConfig(next);
    setConfig(next);
  }, []);

  const send = useCallback(
    async (raw: string, targetRoomId?: string) => {
      const text = raw.trim();
      if (!text || streamingRef.current) return false;
      const roomId = targetRoomId ?? activeRef.current;
      const room = roomsRef.current.find((item) => item.id === roomId);
      if (!room) return false;

      const userMessage: ChatMessage = {
        id: newMessageId(),
        role: 'user',
        content: text,
        cards: [],
        status: 'done',
        error: null,
        createdAt: Date.now()
      };
      const history = [...toHistory(room.messages), { role: 'user' as const, content: text }];
      const draftId = newMessageId();

      setRooms((prev) =>
        prev.map((item) =>
          item.id === roomId
            ? {
                ...item,
                messages: trimUserMessages([...item.messages, userMessage]),
                updatedAt: Date.now()
              }
            : item
        )
      );
      setStreaming({ roomId, messageId: draftId, content: '', cards: [] });

      const controller = new AbortController();
      let timedOut = false;
      const timer = window.setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, REQUEST_TIMEOUT_MS);

      let content = '';
      let cards: AiChatCard[] = [];
      let error: string | null = null;

      try {
        if (config.mode === 'custom') {
          const result = await streamCustomChat(config, history, {
            signal: controller.signal,
            onDelta: (delta) => {
              content += delta;
              if (!mountedRef.current) return;
              setStreaming((prev) =>
                prev && prev.messageId === draftId
                  ? { ...prev, content, cards }
                  : prev
              );
            }
          });
          content = result.content || content;
          error = result.error;
        } else {
          const result = await services.aiChat.stream({
            messages: history,
            signal: controller.signal,
            onEvent: (event) => {
              if (!mountedRef.current) return;
              if (event.type === 'card') {
                if (!cards.some((card) => card.id === event.card.id)) {
                  cards = [...cards, event.card];
                }
                setStreaming((prev) =>
                  prev && prev.messageId === draftId ? { ...prev, cards } : prev
                );
              } else if (event.type === 'delta') {
                content += event.text;
                setStreaming((prev) =>
                  prev && prev.messageId === draftId
                    ? { ...prev, content, cards }
                    : prev
                );
              }
            }
          });
          content = result.content || content;
          cards = result.cards.length ? result.cards : cards;
          error = result.error?.message ?? null;
        }
      } catch (err) {
        error = err instanceof Error ? err.message : String(err);
      } finally {
        window.clearTimeout(timer);
      }

      if (timedOut) error = '请求超时（120 秒），请检查网络或模型配置';
      if (controller.signal.aborted && !timedOut) {
        /* 页面卸载导致的中断：不再写入任何消息 */
        if (!mountedRef.current) return false;
        error = error ?? '请求已中断';
      }
      if (!error && !content.trim() && !cards.length) error = '模型未返回内容';

      const finalMessage: ChatMessage = {
        id: draftId,
        role: 'assistant',
        content: error ? error : content,
        cards: error ? [] : cards,
        status: error ? 'error' : 'done',
        error,
        createdAt: Date.now()
      };

      if (!mountedRef.current) return false;
      setRooms((prev) =>
        prev.map((item) =>
          item.id === roomId
            ? {
                ...item,
                messages: trimUserMessages([...item.messages, finalMessage]),
                updatedAt: Date.now()
              }
            : item
        )
      );
      setStreaming(null);
      return true;
    },
    [config, services]
  );

  const userMessageCount = activeRoom ? countUserMessages(activeRoom) : 0;

  return {
    rooms,
    activeRoom,
    activeRoomId,
    config,
    streaming,
    notice,
    userMessageCount,
    maxUserMessages: MAX_USER_MESSAGES,
    selectRoom,
    joinRoom,
    createNewRoom,
    renameRoom,
    regenerateCode,
    exitRoom,
    send,
    deleteMessage,
    deleteCard,
    saveCardToNotes,
    saveMessageToNotes,
    applyConfig,
    notify: (text: string, tone: 'ok' | 'error' = 'ok') => flash({ tone, text }),
    clearNotice: () => setNotice(null)
  };
}

export type ChatSession = ReturnType<typeof useChatSession>;
