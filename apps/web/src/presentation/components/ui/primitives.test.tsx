/* 基础视觉原语测试（B0）：按钮状态、列表行语义与选项组切换。 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Button, ChipGroup, ListRow, Meter } from './primitives';

afterEach(cleanup);

describe('Button', () => {
  it('加载时禁用并标记 aria-busy', () => {
    render(<Button loading>提交</Button>);
    const button = screen.getByRole('button') as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(button.querySelector('.t-btn__spinner')).not.toBeNull();
  });

  it('默认变体可点击', () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>保存</Button>);
    const button = screen.getByRole('button');
    expect(button.getAttribute('data-variant')).toBe('default');
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe('ListRow', () => {
  it('href 时渲染为链接并携带选中语义', () => {
    render(
      <MemoryRouter>
        <ListRow href="/home" title="学习总览" selected />
      </MemoryRouter>,
    );
    const link = screen.getByRole('link');
    expect(link.getAttribute('href')).toBe('/home');
    expect(link.getAttribute('data-selected')).toBe('true');
    expect(link.getAttribute('aria-current')).toBe('true');
  });
});

describe('ChipGroup', () => {
  it('标记当前选项并在点击时回传 id', () => {
    const onChange = vi.fn();
    render(
      <ChipGroup
        ariaLabel="语言"
        value="ja"
        onChange={onChange}
        options={[
          { id: 'ja', label: '日语' },
          { id: 'en', label: '英语', count: 3 },
        ]}
      />,
    );

    const chips = screen.getAllByRole('button');
    expect(chips[0].getAttribute('aria-pressed')).toBe('true');
    expect(chips[1].getAttribute('aria-pressed')).toBe('false');
    expect(chips[1].textContent).toContain('3');

    fireEvent.click(chips[1]);
    expect(onChange).toHaveBeenCalledWith('en');
  });
});

describe('Meter', () => {
  it('进度比例夹取在 0 到 1 之间并暴露进度语义', () => {
    const { container } = render(<Meter value={120} max={100} />);
    const bar = screen.getByRole('progressbar');
    expect(bar.getAttribute('aria-valuenow')).toBe('100');
    const fill = container.querySelector('.t-meter__fill') as HTMLElement;
    expect(fill.style.transform).toBe('scaleX(1)');
  });
});
