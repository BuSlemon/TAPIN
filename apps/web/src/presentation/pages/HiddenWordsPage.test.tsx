/* P-05 隐藏词库测试（B3）：列表渲染、恢复调用与刷新、空态。 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ServicesProvider } from '../../app/ServicesProvider';
import type { Services } from '../../application/contracts';
import type { LibraryHiddenWord } from '../../application/contracts/library';
import { ok } from '../../shared/api';
import { OverlayHost } from '../components/overlays/OverlayHost';
import { HiddenWordsPage } from './HiddenWordsPage';

afterEach(cleanup);

const word1: LibraryHiddenWord = {
  id: 'w-1001',
  lang: 'ja',
  spelling: '勉強',
  kana: 'べんきょう',
  romaji: 'benkyou',
  def: '学习'
};

const word2: LibraryHiddenWord = {
  id: 'w-1002',
  lang: 'ja',
  spelling: '学校',
  kana: 'がっこう',
  romaji: 'gakkou',
  def: '学校'
};

function renderPage(hiddenWords: () => Promise<unknown>) {
  const library = {
    name: 'library',
    activeLang: vi.fn(async () => ok('library', { lang: 'ja' })),
    hiddenWords: vi.fn(hiddenWords),
    restoreHidden: vi.fn(async (wordId: string) => ok('library', { wordId })),
    health: vi.fn()
  };
  const services = { library } as unknown as Services;

  render(
    <ServicesProvider value={{ services, info: { scripts: 1, entries: 1, initMs: 1 } }}>
      <MemoryRouter initialEntries={['/hidden']}>
        <OverlayHost>
          <HiddenWordsPage />
        </OverlayHost>
      </MemoryRouter>
    </ServicesProvider>
  );
  return { library };
}

describe('HiddenWordsPage', () => {
  it('列出隐藏词条并链接到词条详情', async () => {
    const { library } = renderPage(async () => ok('library', [word1, word2]));

    expect(await screen.findByText('勉強')).not.toBeNull();
    expect(screen.getByText('べんきょう')).not.toBeNull();
    expect(screen.getByText('学习')).not.toBeNull();
    // 「学校」同时出现在词形与释义中。
    expect(screen.getAllByText('学校')).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: '恢复' })).toHaveLength(2);
    // 每个词条都有「查看」链接，分别指向词条详情。
    expect(screen.getAllByRole('link', { name: '查看' })).toHaveLength(2);
    expect(
      screen.getAllByRole('link', { name: '查看' })[0].getAttribute('href')
    ).toBe('/word/w-1001');
    expect(library.hiddenWords).toHaveBeenCalledWith('ja');
  });

  it('点击恢复调用 restoreHidden 并刷新列表', async () => {
    let call = 0;
    const { library } = renderPage(async () => {
      call += 1;
      return ok('library', call === 1 ? [word1, word2] : [word2]);
    });

    await screen.findByText('勉強');
    const buttons = screen.getAllByRole('button', { name: '恢复' });
    fireEvent.click(buttons[0]);

    expect(library.restoreHidden).toHaveBeenCalledWith('w-1001');
    expect(await screen.findByText('已恢复「勉強」')).not.toBeNull();

    // 刷新后仅剩未恢复的词条。
    await waitFor(() => expect(library.hiddenWords).toHaveBeenCalledTimes(2));
    expect(screen.queryAllByText('勉強')).toHaveLength(0);
  });

  it('没有隐藏词时展示空态', async () => {
    renderPage(async () => ok('library', []));

    expect(await screen.findByText('没有隐藏词')).not.toBeNull();
    expect(
      screen.getByText('在词条页选择「不再显示」后，词条会出现在这里。')
    ).not.toBeNull();
    expect(screen.getByRole('link', { name: '浏览词书' }).getAttribute('href')).toBe('/dictionary');
  });
});
