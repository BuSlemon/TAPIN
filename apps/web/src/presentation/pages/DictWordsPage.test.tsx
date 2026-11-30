/* P-03 词表页测试（B3）：进度 / 词性筛选、行链接、加载更多与空态。 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ServicesProvider } from '../../app/ServicesProvider';
import type { Services } from '../../application/contracts';
import type {
  LibraryDictCard,
  LibraryEntryRow,
  LibraryWordList
} from '../../application/contracts/library';
import { ok } from '../../shared/api';
import { OverlayHost } from '../components/overlays/OverlayHost';
import { DictWordsPage } from './DictWordsPage';

afterEach(cleanup);

const dictCard: LibraryDictCard = {
  id: 'jlpt-n5',
  name: 'JLPT N5 核心',
  lang: 'ja',
  kind: '分级',
  level: 'N5',
  desc: 'N5 高频词',
  source: 'TAPIN',
  license: '内部',
  total: 120,
  learned: 60,
  mastered: 30,
  unlearned: 60,
  rate: 50,
  phase: 'doing'
};

const row1: LibraryEntryRow = {
  id: 'w-1001',
  spelling: '勉強',
  kana: 'べんきょう',
  romaji: 'benkyou',
  pos: '名詞',
  level: 'N5',
  def: '学习',
  state: 'learning',
  starred: true,
  hidden: false
};

const row2: LibraryEntryRow = {
  id: 'w-1002',
  spelling: '日本語',
  kana: 'にほんご',
  romaji: 'nihongo',
  pos: '名詞',
  level: 'N5',
  def: '日语',
  state: 'new',
  starred: false,
  hidden: false
};

const row3: LibraryEntryRow = {
  id: 'w-1003',
  spelling: '学校',
  kana: 'がっこう',
  romaji: 'gakkou',
  pos: '名詞',
  level: 'N5',
  def: '学校',
  state: 'mastered',
  starred: false,
  hidden: true
};

function makeList(overrides?: Partial<LibraryWordList>): LibraryWordList {
  return {
    dict: dictCard,
    filter: 'all',
    pos: '',
    rows: [row1, row2],
    total: 120,
    hasMore: false,
    nextOffset: 2,
    filters: [
      { id: 'all', label: '全部', count: 120 },
      { id: 'new', label: '未学', count: 80 },
      { id: 'learning', label: '学习中', count: 30 },
      { id: 'mastered', label: '已掌握', count: 10 }
    ],
    posOptions: [
      { id: 'n', label: '名词', count: 60 },
      { id: 'v', label: '动词', count: 40 }
    ],
    ...overrides
  };
}

function renderPage(
  dictWords: (query: { offset?: number }) => Promise<unknown>,
  initialPlanDictId = 'other-dict'
) {
  let planDictId = initialPlanDictId;
  const library = {
    name: 'library',
    activeLang: vi.fn(async () => ok('library', { lang: 'ja' })),
    setActiveLang: vi.fn(async (lang: string) => ok('library', { lang })),
    dicts: vi.fn(async () => ok('library', [dictCard])),
    dictWords: vi.fn(dictWords),
    health: vi.fn()
  };
  const plan = {
    name: 'plan',
    view: vi.fn(async (lang: string) => ok('plan', { lang, plan: { dictId: planDictId } })),
    setDict: vi.fn(async (lang: string, dictId: string) => {
      planDictId = dictId;
      return ok('plan', { lang, plan: { dictId } });
    }),
    health: vi.fn()
  };
  const services = { library, plan } as unknown as Services;

  render(
    <ServicesProvider value={{ services, info: { scripts: 1, entries: 1, initMs: 1 } }}>
      <MemoryRouter initialEntries={['/dictionary/jlpt-n5']}>
        <OverlayHost>
          <Routes>
            <Route path="/dictionary/:dictId" element={<DictWordsPage />} />
          </Routes>
        </OverlayHost>
      </MemoryRouter>
    </ServicesProvider>
  );
  return { library, plan };
}

describe('DictWordsPage', () => {
  it('渲染词书概要与词条行，行链接指向词条详情', async () => {
    const { library } = renderPage(async () => ok('library', makeList()));

    expect(await screen.findByText('勉強')).not.toBeNull();
    expect(screen.getByText('べんきょう · benkyou')).not.toBeNull();
    expect(screen.getByText('学习')).not.toBeNull();
    expect(screen.getByText('日语')).not.toBeNull();
    expect(screen.getByText('已显示 2 / 120')).not.toBeNull();

    const link = screen.getByRole('link', { name: /勉強/ });
    expect(link.getAttribute('href')).toBe('/word/w-1001');
    expect(screen.getByRole('link', { name: /日本語/ }).getAttribute('href')).toBe('/word/w-1002');

    expect(library.dictWords).toHaveBeenCalledWith({
      dictId: 'jlpt-n5',
      filter: 'all',
      pos: undefined,
      limit: 80
    });
  });

  it('切换进度与词性筛选时重新查询词表', async () => {
    const { library } = renderPage(async () => ok('library', makeList()));

    await screen.findByText('勉強');
    fireEvent.click(
      withinGroup(screen.getByRole('group', { name: '按学习进度筛选' }), '已掌握')
    );

    expect(library.dictWords).toHaveBeenCalledWith({
      dictId: 'jlpt-n5',
      filter: 'mastered',
      pos: undefined,
      limit: 80
    });

    // 筛选会重新请求词表，期间列表进入加载态，等待筛选组重新出现。
    const posGroup = await screen.findByRole('group', { name: '按词性筛选' });
    fireEvent.click(withinGroup(posGroup, '名词'));

    expect(library.dictWords).toHaveBeenCalledWith({
      dictId: 'jlpt-n5',
      filter: 'mastered',
      pos: 'n',
      limit: 80
    });
  });

  it('加载更多会携带偏移量并追加词条', async () => {
    const { library } = renderPage(async (query) =>
      query.offset
        ? ok('library', makeList({ rows: [row3], total: 120, hasMore: false, nextOffset: 3 }))
        : ok('library', makeList({ rows: [row1, row2], total: 120, hasMore: true, nextOffset: 2 }))
    );

    await screen.findByText('勉強');
    fireEvent.click(screen.getByRole('button', { name: '加载更多' }));

    expect(await screen.findAllByText('学校')).toHaveLength(2);
    expect(library.dictWords).toHaveBeenCalledWith({
      dictId: 'jlpt-n5',
      filter: 'all',
      pos: undefined,
      offset: 2,
      limit: 80
    });
    expect(screen.getByText('已显示 3 / 120')).not.toBeNull();
    expect(screen.queryByRole('button', { name: '加载更多' })).toBeNull();
  });

  it('筛选结果为空时展示空态', async () => {
    renderPage(async () => ok('library', makeList({ rows: [], total: 0 })));

    expect(await screen.findByText('该筛选下没有词条')).not.toBeNull();
    expect(screen.getByText('换一个进度或词性条件试试。')).not.toBeNull();
  });

  it('未设为当前计划时可一键设置并同步当前语言', async () => {
    const { library, plan } = renderPage(async () => ok('library', makeList()), 'other-dict');

    const button = await screen.findByRole('button', { name: '设为当前计划' });
    expect(plan.view).toHaveBeenCalledWith('ja');
    fireEvent.click(button);

    await waitFor(() => expect(plan.setDict).toHaveBeenCalledWith('ja', 'jlpt-n5'));
    await waitFor(() => expect(library.setActiveLang).toHaveBeenCalledWith('ja'));
    expect(await screen.findByText('已将「JLPT N5 核心」设为当前计划')).not.toBeNull();
    expect(await screen.findByText('当前计划')).not.toBeNull();
    expect(screen.queryByRole('button', { name: '设为当前计划' })).toBeNull();
  });

  it('词书已是当前计划时展示只读标识', async () => {
    renderPage(async () => ok('library', makeList()), 'jlpt-n5');

    expect(await screen.findByText('当前计划')).not.toBeNull();
    expect(screen.queryByRole('button', { name: '设为当前计划' })).toBeNull();
  });

  it('空词书禁用设置并说明原因', async () => {
    renderPage(
      async () =>
        ok(
          'library',
          makeList({
            rows: [],
            total: 0,
            dict: { ...dictCard, total: 0, unlearned: 0, rate: 0 }
          })
        ),
      'other-dict'
    );

    expect(await screen.findByText('该词书暂无词条，暂不能设为当前计划。')).not.toBeNull();
    const button = screen.getByRole('button', { name: '设为当前计划' });
    expect(button.hasAttribute('disabled')).toBe(true);
  });
});

/** 在筛选分组内按标签文本查找按钮（标签与计数分属两个 span）。 */
function withinGroup(group: HTMLElement, label: string): HTMLElement {
  const button = Array.from(group.querySelectorAll('button')).find((node) =>
    node.textContent?.includes(label)
  );
  if (!button) throw new Error(`未找到筛选按钮：${label}`);
  return button;
}
