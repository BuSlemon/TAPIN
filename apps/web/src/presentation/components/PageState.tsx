/* 统一的加载 / 失败 / 成功三态渲染，避免每个页面各写一套。 */

import type { ReactNode } from 'react';
import type { AsyncState } from '../hooks/useAsync';
import { Button } from './ui/primitives';

interface PageStateProps<T> {
  state: AsyncState<T>;
  onRetry: () => void;
  loadingText?: string;
  children: (data: T) => ReactNode;
}

export function PageState<T>({ state, onRetry, loadingText, children }: PageStateProps<T>) {
  if (state.status === 'loading') {
    return (
      <section className="page-state" role="status">
        <span className="page-state__pulse" aria-hidden="true" />
        <p className="page-state__text">{loadingText || '正在读取本地数据…'}</p>
      </section>
    );
  }
  if (state.status === 'error') {
    return (
      <section className="page-state page-state--error" role="alert">
        <p className="page-state__text">读取失败：{state.message}</p>
        <Button variant="primary" onClick={onRetry}>
          重试
        </Button>
      </section>
    );
  }
  return <>{children(state.data)}</>;
}
