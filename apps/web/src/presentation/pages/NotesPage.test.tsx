/* 笔记页测试（P2）：真实列表/详情、创建、加入复习队列与跳转复习。 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { ServicesProvider } from '../../app/ServicesProvider';
import type { Services } from '../../application/contracts';
import type {
  NoteDetail,
  NoteSummary,
  NotesService,
  StudyQueueItem
} from '../../application/contracts/notes';
import { fail, ok } from '../../shared/api';
import { NotesPage } from './NotesPage';

afterEach(cleanup);

const summary: NoteSummary = {
  id: 'n1',
  title: '水的学习笔记',
  excerpt: '水を飲む。喝水。',
  kind: 'word',
  lang: 'ja',
  tags: ['日语'],
  source: 'ai_card',
  createdAt: 1_700_000_000_000,
  updatedAt: 1_700_000_000_000,
  linkCount: 1
};

const detail: NoteDetail = {
  ...summary,
  content: '水（みず） · 名詞 · N5\n释义：水\n例句：水を飲む。\n喝水。',
  links: [{ kind: 'entry', refId: 'ja-n5-1', label: '水', href: '/word/ja-n5-1' }]
};

const queueItem: StudyQueueItem = {
  wordId: 'ja-n5-1',
  lang: 'ja',
  spelling: '水',
  kana: 'みず',
  primaryZh: '水',
  noteId: 'n1',
  addedAt: 1_700_000_000_000
};

const enQueueItem: StudyQueueItem = {
  wordId: 'en-b1-1',
  lang: 'en',
  spelling: 'apple',
  kana: '',
  primaryZh: '苹果',
  noteId: 'n2',
  addedAt: 1_700_000_000_100
};

function makeNotes(overrides: Partial<NotesService> = {}): NotesService {
  return {
    name: 'notes',
    list: vi.fn(async () => ok('notes', [summary])),
    get: vi.fn(async () => ok('notes', detail)),
    create: vi.fn(async () => ok('notes', detail)),
    update: vi.fn(async () => ok('notes', detail)),
    remove: vi.fn(async () => ok('notes', { id: 'n1' })),
    tags: vi.fn(async () => ok('notes', ['日语'])),
    stats: vi.fn(async () =>
      ok('notes', {
        total: 1,
        byKind: { manual: 0, word: 1, grammar: 0, example: 0, question: 0, summary: 0 },
        queue: 0
      })
    ),
    saveCard: vi.fn(async () => ok('notes', detail)),
    saveMessage: vi.fn(async () => ok('notes', detail)),
    saveEntry: vi.fn(async () => ok('notes', detail)),
    queue: vi.fn(async () => ok('notes', [] as StudyQueueItem[])),
    enqueue: vi.fn(async () => ok('notes', queueItem)),
    dequeue: vi.fn(async () => ok('notes', { removed: true })),
    clearQueue: vi.fn(async () => ok('notes', { removed: 1 })),
    health: vi.fn(),
    ...overrides
  } as unknown as NotesService;
}

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{JSON.stringify(location.state)}</div>;
}

function renderPage(overrides: Partial<NotesService> = {}) {
  const notes = makeNotes(overrides);
  const services = { notes } as unknown as Services;
  render(
    <ServicesProvider value={{ services, info: { scripts: 1, entries: 1, initMs: 1 } }}>
      <MemoryRouter initialEntries={['/notes']}>
        <NotesPage />
        <LocationProbe />
      </MemoryRouter>
    </ServicesProvider>
  );
  return notes;
}

describe('NotesPage', () => {
  it('展示真实列表与详情，并对关联词条加入复习队列', async () => {
    const notes = renderPage();

    expect(await screen.findByText('水的学习笔记')).not.toBeNull();
    expect(screen.getByText('水を飲む。喝水。')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /水的学习笔记/ }));
    await waitFor(() => expect(notes.get).toHaveBeenCalledWith('n1'));

    expect(await screen.findByText(/例句：水を飲む。/)).not.toBeNull();
    expect(screen.getByRole('link', { name: /打开词条/ }).getAttribute('href')).toBe(
      '/word/ja-n5-1'
    );

    fireEvent.click(screen.getByRole('button', { name: /加入队列：水/ }));
    await waitFor(() =>
      expect(notes.enqueue).toHaveBeenCalledWith('ja-n5-1', 'ja', 'n1')
    );
    expect(await screen.findByText('已加入复习队列：水')).not.toBeNull();
  });

  it('新建笔记时提交真实标题、正文与标签', async () => {
    const notes = renderPage();

    await screen.findByText('水的学习笔记');
    fireEvent.click(screen.getByRole('button', { name: '新建笔记' }));

    fireEvent.change(screen.getByLabelText('笔记标题'), { target: { value: '新标题' } });
    fireEvent.change(screen.getByLabelText('笔记内容'), {
      target: { value: '新的正文内容' }
    });
    fireEvent.change(screen.getByLabelText('笔记标签'), {
      target: { value: '日语, 语法' }
    });
    fireEvent.click(screen.getByRole('button', { name: '保存' }));

    await waitFor(() =>
      expect(notes.create).toHaveBeenCalledWith({
        title: '新标题',
        content: '新的正文内容',
        tags: ['日语', '语法']
      })
    );
    expect(await screen.findByText('已保存')).not.toBeNull();
  });

  it('队列面板按语言标注，开始复习携带对应 lang', async () => {
    renderPage({
      queue: vi.fn(async () => ok('notes', [queueItem, enQueueItem]))
    });

    expect(await screen.findByText('共 2 个词条')).not.toBeNull();
    expect(screen.getByLabelText('日语复习队列')).not.toBeNull();
    expect(screen.getByLabelText('英语复习队列')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '开始复习（英语）' }));
    await waitFor(() =>
      expect(screen.getByTestId('location').textContent).toBe(
        '{"mode":"queue","lang":"en"}'
      )
    );
  });

  it('只有英语队列时仍可开始复习', async () => {
    renderPage({
      queue: vi.fn(async () => ok('notes', [enQueueItem]))
    });

    expect(await screen.findByText('共 1 个词条')).not.toBeNull();
    expect(screen.queryByLabelText('日语复习队列')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '开始复习（英语）' }));
    await waitFor(() =>
      expect(screen.getByTestId('location').textContent).toBe(
        '{"mode":"queue","lang":"en"}'
      )
    );
  });

  it('日语队列开始复习携带 lang=ja', async () => {
    renderPage({
      queue: vi.fn(async () => ok('notes', [queueItem]))
    });

    expect(await screen.findByText('共 1 个词条')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '开始复习（日语）' }));
    await waitFor(() =>
      expect(screen.getByTestId('location').textContent).toBe(
        '{"mode":"queue","lang":"ja"}'
      )
    );
  });

  it('移除与清空仍调用真实队列服务', async () => {
    const notes = renderPage({
      queue: vi.fn(async () => ok('notes', [queueItem]))
    });

    await screen.findByText('共 1 个词条');
    fireEvent.click(screen.getByRole('button', { name: '移除' }));
    await waitFor(() => expect(notes.dequeue).toHaveBeenCalledWith('ja-n5-1'));

    fireEvent.click(screen.getByRole('button', { name: '清空队列' }));
    await waitFor(() => expect(notes.clearQueue).toHaveBeenCalledTimes(1));
  });

  it('加入队列失败时明确展示真实原因', async () => {
    renderPage({
      enqueue: vi.fn(async () =>
        fail('notes', 'NOTE_WORD_NOT_FOUND', '该词条不在本地词库')
      )
    });

    await screen.findByText('水的学习笔记');
    fireEvent.click(screen.getByRole('button', { name: /水的学习笔记/ }));
    fireEvent.click(await screen.findByRole('button', { name: /加入队列：水/ }));

    expect(
      await screen.findByText('加入失败：NOTE_WORD_NOT_FOUND：该词条不在本地词库')
    ).not.toBeNull();
  });
});
