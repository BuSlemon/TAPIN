import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { HighlightedText } from './HighlightedText';

afterEach(cleanup);

describe('HighlightedText', () => {
  it('没有目标词时原样输出整句', () => {
    const { container } = render(<HighlightedText text="毎日日本語を勉強します。" />);
    expect(container.textContent).toBe('毎日日本語を勉強します。');
    expect(container.querySelector('mark')).toBeNull();
  });

  it('命中目标词时只标记命中的片段', () => {
    const { container } = render(
      <HighlightedText text="毎日日本語を勉強します。" highlight="勉強" />
    );
    const mark = container.querySelector('mark');
    expect(mark?.textContent).toBe('勉強');
    expect(container.textContent).toBe('毎日日本語を勉強します。');
    expect(container.textContent).not.toContain('勉強します。'.repeat(2));
  });

  it('同一目标词出现多次时全部标记', () => {
    render(<HighlightedText text="勉強して、また勉強する。" highlight="勉強" />);
    expect(screen.getAllByText('勉強')).toHaveLength(2);
  });

  it('目标词不在句中时不输出标记', () => {
    const { container } = render(<HighlightedText text="毎日日本語を勉強します。" highlight="運動" />);
    expect(container.querySelector('mark')).toBeNull();
    expect(container.textContent).toBe('毎日日本語を勉強します。');
  });
});
