/* 应用外壳组件测试：页面骨架。 */

import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { PageShell } from './AppShell';
import { PageHead } from '../ui/primitives';

afterEach(cleanup);

describe('PageShell', () => {
  it('输出骨架标识并区分头部与正文', () => {
    const { container } = render(
      <PageShell skeleton="S2" head={<PageHead title="学习" desc="沉浸页" />}>
        <p>正文内容</p>
      </PageShell>,
    );

    const page = container.querySelector('.t-page');
    expect(page?.getAttribute('data-skeleton')).toBe('S2');
    expect(container.querySelector('.t-page__head')?.textContent).toContain('学习');
    expect(container.querySelector('.t-page__body')?.textContent).toContain('正文内容');
  });
});
