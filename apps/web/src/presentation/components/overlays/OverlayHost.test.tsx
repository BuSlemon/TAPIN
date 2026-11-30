/* 覆盖层测试（B0）：单一覆盖层、Escape 关闭、焦点归还与轻提示。 */

import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { OverlayHost, useOverlay, useToast } from './OverlayHost';

afterEach(cleanup);

function Probe() {
  const overlay = useOverlay();
  const toast = useToast();

  return (
    <>
      <button
        type="button"
        onClick={() =>
          overlay.open('demo', <p>覆盖层内容</p>, { title: '示例面板', footer: '底部' })
        }
      >
        打开
      </button>
      <button type="button" onClick={() => toast('已保存')}>
        提示
      </button>
    </>
  );
}

function renderHost() {
  return render(
    <OverlayHost>
      <Probe />
    </OverlayHost>,
  );
}

describe('OverlayHost', () => {
  it('打开唯一的对话框并锁定页面滚动', () => {
    renderHost();
    fireEvent.click(screen.getByRole('button', { name: '打开' }));

    const dialog = screen.getByRole('dialog', { name: '示例面板' });
    expect(dialog.textContent).toContain('覆盖层内容');
    expect(document.body.style.overflow).toBe('hidden');
  });

  it('Escape 关闭并把焦点还给触发元素', async () => {
    renderHost();
    const trigger = screen.getByRole('button', { name: '打开' }) as HTMLButtonElement;
    trigger.focus();
    fireEvent.click(trigger);

    fireEvent.keyDown(document, { key: 'Escape' });

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(document.body.style.overflow).toBe('');
    expect(document.activeElement).toBe(trigger);
  });

  it('轻提示以 status 语义出现', () => {
    renderHost();
    fireEvent.click(screen.getByRole('button', { name: '提示' }));
    expect(screen.getByRole('status').textContent).toBe('已保存');
  });
});
