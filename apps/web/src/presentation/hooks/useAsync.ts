/* 页面级异步状态：每个请求实例拥有独立生命周期，过期响应直接丢弃。 */

import { useCallback, useEffect, useRef, useState } from 'react';

export type AsyncState<T> =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: T };

export interface AsyncResult<T> {
  state: AsyncState<T>;
  reload: () => void;
}

export function useAsync<T>(run: () => Promise<T>): AsyncResult<T> {
  const [state, setState] = useState<AsyncState<T>>({ status: 'loading' });
  const [tick, setTick] = useState(0);
  const runRef = useRef(run);
  runRef.current = run;

  useEffect(() => {
    let active = true;
    setState({ status: 'loading' });
    runRef.current().then(
      (data) => {
        if (active) setState({ status: 'ready', data });
      },
      (err: unknown) => {
        if (active) setState({ status: 'error', message: err instanceof Error ? err.message : String(err) });
      }
    );
    return () => {
      active = false;
    };
  }, [tick]);

  const reload = useCallback(() => setTick((value) => value + 1), []);
  return { state, reload };
}
