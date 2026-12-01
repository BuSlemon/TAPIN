import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useChatSession, type ChatSession } from './useChatSession';

interface ChatWindowContextValue {
  open: boolean;
  /** 始终置顶：置顶后聊天窗恒定高于辞书面板。 */
  pinned: boolean;
  session: ChatSession;
  openWindow: () => void;
  closeWindow: () => void;
  toggleWindow: () => void;
  togglePinned: () => void;
}

const ChatWindowContext = createContext<ChatWindowContextValue | null>(null);

export function ChatWindowProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const session = useChatSession();

  const openWindow = useCallback(() => setOpen(true), []);
  const closeWindow = useCallback(() => setOpen(false), []);
  const toggleWindow = useCallback(() => setOpen((prev) => !prev), []);
  const togglePinned = useCallback(() => setPinned((prev) => !prev), []);

  /* 邀请链接 `#/ai?room=XXXXXXXX`：进入页面后自动打开聊天窗并加入对应房间。 */
  useEffect(() => {
    const matched = window.location.hash.match(/[?&]room=([A-Za-z0-9]+)/);
    if (!matched) return;
    if (session.joinRoom(matched[1])) setOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const value = useMemo<ChatWindowContextValue>(
    () => ({ open, pinned, session, openWindow, closeWindow, toggleWindow, togglePinned }),
    [open, pinned, session, openWindow, closeWindow, toggleWindow, togglePinned]
  );

  return <ChatWindowContext.Provider value={value}>{children}</ChatWindowContext.Provider>;
}

export function useChatWindow(): ChatWindowContextValue {
  const value = useContext(ChatWindowContext);
  if (!value) throw new Error('useChatWindow 必须在 ChatWindowProvider 内使用');
  return value;
}
