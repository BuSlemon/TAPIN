/* 桌面半屏抽出面板：社区 / 设置 / 计划 / 笔记 / 复习复用辞书工作区的
 * 「米色底板 + 白色内容列」形态，从导航栏右侧滑出、随导航栏展开一起右移；
 * 点击面板外或 Esc 收起。 */

import { createContext, useContext, useRef } from 'react';
import type { ReactNode } from 'react';
import { usePresence } from '../../motion/runtime';
import { SettingsPage } from '../../pages/SettingsPage';
import { CommunityPage } from '../../pages/CommunityPage';
import { PlanPage } from '../../pages/PlanPage';
import { NotesPage } from '../../pages/NotesPage';
import { ReviewPage } from '../../pages/ReviewPage';

export type DeskDrawerKind = 'community' | 'settings' | 'plan' | 'notes' | 'review';

const TITLES: Record<DeskDrawerKind, string> = {
  community: '社区',
  settings: '设置',
  plan: '学习计划',
  notes: '笔记',
  review: '复习',
};

/* 首页卡片通过该上下文打开抽屉，避免先跳路由再回首页导致首页重播入场动画。 */
const DrawerOpenContext = createContext<((kind: DeskDrawerKind) => void) | null>(null);

export function DeskDrawerOpenProvider({
  onOpen,
  children,
}: {
  onOpen: (kind: DeskDrawerKind) => void;
  children: ReactNode;
}) {
  return <DrawerOpenContext.Provider value={onOpen}>{children}</DrawerOpenContext.Provider>;
}

export function useOpenDeskDrawer(): ((kind: DeskDrawerKind) => void) | null {
  return useContext(DrawerOpenContext);
}

export function DeskDrawer({
  kind,
  onClose,
}: {
  kind: DeskDrawerKind | null;
  onClose: () => void;
}) {
  const { present } = usePresence(kind !== null, 380);
  /* 退场期间 kind 已为 null，保留最后一次的内容继续绘制到滑出结束。 */
  const shownRef = useRef<DeskDrawerKind>('community');
  if (kind) shownRef.current = kind;
  const shown = shownRef.current;

  return (
    <section
      className="dt-side"
      data-open={kind ? 'true' : 'false'}
      data-kind={shown}
      aria-label={`${TITLES[shown]}面板`}
      aria-hidden={!kind}
    >
      <div className="dt-side__board">
        <div className="dt-side__surface" aria-hidden="true" />
        <div className="dt-side__inner">
          <header className="dt-side__head">
            <h2 className="dt-side__title">{TITLES[shown]}</h2>
            <button type="button" className="dt-side__close" onClick={onClose} aria-label="关闭">
              <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
                <path
                  d="M4.5 4.5l11 11M15.5 4.5l-11 11"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="square"
                />
              </svg>
            </button>
          </header>
          {present ? (
            <div className="dt-side__body" key={shown}>
              {shown === 'settings' ? (
                <SettingsPage embedded />
              ) : shown === 'community' ? (
                <CommunityPage embedded />
              ) : shown === 'plan' ? (
                <PlanPage embedded />
              ) : shown === 'notes' ? (
                <NotesPage embedded />
              ) : (
                <ReviewPage embedded />
              )}
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
