/* P-04 词条页测试（B3）：释义 / 例句、重点与隐藏、主观评级、例句 token 高亮。 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ServicesProvider } from '../../app/ServicesProvider';
import type { Services } from '../../application/contracts';
import type { DictionaryEntry } from '../../application/contracts/dictionary';
import type { LibraryWordDetail } from '../../application/contracts/library';
import { SPEECH_SLOW_RATE } from '../../application/contracts/speech';
import { ok } from '../../shared/api';
import { OverlayHost } from '../components/overlays/OverlayHost';
import { WordDetailPage } from './WordDetailPage';

afterEach(() => {
  cleanup();
  delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
});

function makeDetail(overrides?: Partial<LibraryWordDetail>): LibraryWordDetail {
  return {
    word: {
      id: 'w-1001',
      lang: 'ja',
      spelling: '勉強',
      kana: 'べんきょう',
      romaji: 'benkyou',
      ipa: '',
      level: 'N5',
      pos: '名詞',
      freq: 1200,
      dictNames: ['JLPT N5 核心']
    },
    progress: {
      state: 'learning',
      mastery: 62,
      streak: 3,
      starred: false,
      hidden: false,
      subjective: 2,
      formalAttempts: 10,
      formalCorrect: 8,
      notifAttempts: 4,
      notifCorrect: 3,
      dueAt: 0,
      intervalDays: 2
    },
    senses: [{ pos: '名詞', def: '学习' }],
    info: [{ label: '词频', value: '1200' }],
    tags: [{ label: '场景', items: ['学习', '日常'] }],
    relations: [],
    readings: [{ kana: 'べんきょう', romaji: 'benkyou' }],
    senseGroups: [],
    synonym: null,
    example: {
      text: '毎日日本語を勉強します。',
      trans: '每天学习日语。',
      source: 'TAPIN 例句库',
      tokens: [
        { index: 0, surface: '毎日', start: 0, end: 2, kind: 'word', pos: '名詞', meaning: '每天', note: '时间副词' },
        { index: 1, surface: '日本語', start: 2, end: 5, kind: 'word', pos: '名詞', meaning: '日语', note: '' },
        { index: 2, surface: 'を', start: 5, end: 6, kind: 'particle', pos: '助詞', meaning: '宾语助词', note: '' },
        { index: 3, surface: '勉強します', start: 6, end: 11, kind: 'word', pos: '動詞', meaning: '学习', note: '' }
      ],
      targetIndex: 3
    },
    grammar: [],
    grammarBasics: [{ surface: 'を', meaning: '宾语助词' }],
    custom: false,
    ...overrides
  };
}

/** 英语词条：用于验证例句空格 / 标点还原与音节展示。 */
function makeEnglishDetail(): LibraryWordDetail {
  const base = makeDetail();
  return makeDetail({
    word: {
      ...base.word,
      lang: 'en',
      spelling: 'teacher',
      kana: '',
      romaji: 'teacher',
      ipa: 'ˈtiːtʃə',
      level: 'A1',
      pos: 'noun'
    },
    senses: [{ pos: 'noun', def: '教师' }],
    info: [],
    tags: [],
    readings: [],
    grammar: [],
    grammarBasics: [],
    example: {
      text: 'I like apples.',
      trans: '我喜欢苹果。',
      source: 'TAPIN 例句库',
      tokens: [
        { index: 0, surface: 'I', start: 0, end: 1, kind: 'word', pos: 'pron.', meaning: '我', note: '' },
        { index: 1, surface: 'like', start: 2, end: 6, kind: 'word', pos: 'verb', meaning: '喜欢', note: '' },
        {
          index: 2,
          surface: 'apples',
          start: 7,
          end: 13,
          kind: 'word',
          pos: 'noun',
          meaning: '苹果',
          note: ''
        }
      ],
      targetIndex: 2
    }
  });
}

function createSpeechMock() {
  const handle = {
    text: '',
    lang: 'en',
    rate: 1,
    voice: 'en-US',
    pause: vi.fn(),
    resume: vi.fn(),
    stop: vi.fn(),
    replay: vi.fn(),
    isPaused: vi.fn(() => false)
  };
  const speech = {
    name: 'speech',
    configure: vi.fn(),
    settings: vi.fn(() => ({ accent: 'us', rate: 0.92 })),
    status: vi.fn(() => ({
      supported: true,
      speaking: false,
      paused: false,
      voiceCount: 2,
      english: { us: true, uk: true },
      japanese: true,
      reason: ''
    })),
    speak: vi.fn(() => ({
      supported: true,
      reason: '',
      handle,
      voiceLang: 'en-US',
      fallback: false
    })),
    stop: vi.fn(),
    health: vi.fn(async () => ok('speech', { ok: true, latencyMs: 0 }))
  };
  return { speech, handle };
}

function renderPage(detail: (wordId: string) => Promise<unknown>, dictEntry: DictionaryEntry | null = null) {
  const library = {
    name: 'library',
    detail: vi.fn(detail),
    setStarred: vi.fn(async (wordId: string, starred: boolean) =>
      ok('library', { wordId, starred })
    ),
    setHidden: vi.fn(async (wordId: string, hidden: boolean) => ok('library', { wordId, hidden })),
    setSubjective: vi.fn(async (wordId: string, level: number) =>
      ok('library', { wordId, level })
    ),
    health: vi.fn()
  };
  const dictionary = {
    name: 'dictionary',
    entry: vi.fn(async () => ok('dictionary', dictEntry)),
    health: vi.fn()
  };
  const { speech, handle } = createSpeechMock();
  const services = { library, dictionary, speech } as unknown as Services;

  render(
    <ServicesProvider value={{ services, info: { scripts: 1, entries: 1, initMs: 1 } }}>
      <MemoryRouter initialEntries={['/word/w-1001']}>
        <OverlayHost>
          <Routes>
            <Route path="/word/:wordId" element={<WordDetailPage />} />
          </Routes>
        </OverlayHost>
      </MemoryRouter>
    </ServicesProvider>
  );
  return { library, dictionary, speech, handle };
}

describe('WordDetailPage', () => {
  it('渲染释义、例句、语法基础与掌握度统计', async () => {
    renderPage(async () => ok('library', makeDetail()));

    expect(await screen.findByText('勉強')).not.toBeNull();
    expect(screen.getByText('べんきょう · benkyou')).not.toBeNull();
    expect(screen.getByText('学习')).not.toBeNull();
    expect(screen.getByText('每天学习日语。')).not.toBeNull();
    expect(screen.getByText('语料来源：TAPIN 例句库')).not.toBeNull();
    expect(screen.getByText('を · 宾语助词')).not.toBeNull();
    expect(screen.getByText('掌握度 62% · 连续正确 3')).not.toBeNull();
    expect(screen.getByText('8 / 10')).not.toBeNull();
    expect(screen.getByText('3 / 4')).not.toBeNull();
    expect(screen.getByText('2 天')).not.toBeNull();
    expect(screen.getByText('未安排')).not.toBeNull();
  });

  it('标记重点与不再显示分别调用 setStarred / setHidden 并更新按钮', async () => {
    const { library } = renderPage(async () => ok('library', makeDetail()));

    fireEvent.click(await screen.findByRole('button', { name: '标记重点' }));
    expect(library.setStarred).toHaveBeenCalledWith('w-1001', true);
    expect(await screen.findByRole('button', { name: '取消重点' })).not.toBeNull();
    expect(await screen.findByText('已标记为重点')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '不再显示' }));
    expect(library.setHidden).toHaveBeenCalledWith('w-1001', true);
    expect(await screen.findByRole('button', { name: '恢复显示' })).not.toBeNull();
    expect(
      await screen.findByText(
        '该词已隐藏：不会出现在正式学习、复习与通知抽查中，学习记录仍保留。'
      )
    ).not.toBeNull();
  });

  it('主观评级 ChipGroup 调用 setSubjective 并切换选中态', async () => {
    const { library } = renderPage(async () => ok('library', makeDetail()));

    const group = await screen.findByRole('group', { name: '主观评级' });
    expect(
      group.querySelector('button[aria-pressed="true"]')?.textContent
    ).toBe('有印象');

    fireEvent.click(screen.getByRole('button', { name: '熟练使用' }));

    expect(library.setSubjective).toHaveBeenCalledWith('w-1001', 4);
    expect(
      (await screen.findByRole('button', { name: '熟练使用' })).getAttribute('aria-pressed')
    ).toBe('true');
    expect(await screen.findByText('主观评级已更新')).not.toBeNull();
  });

  it('点击例句 token 高亮并展示释义，再次点击关闭', async () => {
    renderPage(async () => ok('library', makeDetail()));

    const token = await screen.findByRole('button', { name: '毎日' });
    expect(token.getAttribute('data-active')).toBeNull();

    fireEvent.click(token);
    expect(token.getAttribute('data-active')).toBe('true');
    expect(screen.getByText('每天')).not.toBeNull();
    expect(screen.getByText('时间副词')).not.toBeNull();

    fireEvent.click(token);
    expect(token.getAttribute('data-active')).toBeNull();
    expect(screen.queryByText('时间副词')).toBeNull();
  });

  it('学习词池没有该条目时回退到辞书并展示类型元数据', async () => {
    const entry: DictionaryEntry = {
      entryId: 'w-1001',
      lang: 'ja',
      headword: '草',
      kana: 'くさ',
      romaji: 'kusa',
      levels: [],
      primaryZh: '笑死',
      shortDef: '网络热梗',
      senses: [{ pos: '感動詞', def: '（ネット俗語）笑', defZh: '笑死' }],
      entryType: 'meme',
      memeStatus: '活跃',
      regions: ['网络'],
      usageScenes: ['弹幕', '聊天'],
      aliases: [{ text: 'www', type: 'meme' }],
      dictionaryOnly: true,
      verified: true,
      sourceRefs: [
        {
          url: 'https://example.com/kusa',
          title: '来源页',
          publisher: '示例站',
          retrievedAt: '2026-11-23',
          verified: true
        }
      ],
      examples: [{ text: '草、これはひどい。', translation: '笑死，这也太离谱了。' }]
    };
    const { dictionary } = renderPage(async () => ok('library', null), entry);

    expect(await screen.findByText('草')).not.toBeNull();
    expect(dictionary.entry).toHaveBeenCalledWith('w-1001');
    expect(screen.getAllByText('热梗').length).toBeGreaterThan(0);
    expect(
      screen.getByText(
        '该词条仅用于辞书检索，尚未进入学习词池；加入个人词库后可进入学习与复习。'
      )
    ).not.toBeNull();
    expect(screen.getByText('活跃')).not.toBeNull();
    expect(screen.getByText('www')).not.toBeNull();
    expect(screen.getByText('笑死，这也太离谱了。')).not.toBeNull();
    expect(screen.getByRole('link', { name: '来源页' }).getAttribute('href')).toBe(
      'https://example.com/kusa'
    );
    expect(screen.queryByRole('button', { name: '标记重点' })).toBeNull();
  });

  it('词条不存在时展示空态', async () => {
    renderPage(async () => ok('library', null));

    expect(await screen.findByText('词条不存在')).not.toBeNull();
    expect(screen.getByText('没有找到编号为「w-1001」的词条。')).not.toBeNull();
    expect(screen.getByRole('link', { name: '返回词书' }).getAttribute('href')).toBe('/dictionary');
  });

  it('支持语音识别时展示跟读文本匹配，并说明不含音素评分', async () => {
    class MockRecognition {
      lang = '';
      interimResults = true;
      maxAlternatives = 3;
      continuous = true;
      onresult: ((event: unknown) => void) | null = null;
      onerror: ((event: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        this.onresult?.({ results: [[{ transcript: '毎日日本語を勉強します' }]] });
        this.onend?.();
      }
      stop() {}
      abort() {}
    }
    (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition = MockRecognition;
    renderPage(async () => ok('library', makeDetail()));

    await screen.findByText('勉強');
    fireEvent.click(screen.getByRole('button', { name: '跟读例句' }));

    expect(await screen.findByText('识别文本：毎日日本語を勉強します')).not.toBeNull();
    expect(await screen.findByText('文本匹配 100%')).not.toBeNull();
    expect(
      screen.getByText('仅比对识别文本与例句，不评价音节、音素或语调。')
    ).not.toBeNull();
  });

  it('英语例句按原文偏移补回空格与标点，不靠 CSS 字间距', async () => {
    renderPage(async () => ok('library', makeEnglishDetail()));

    await screen.findByText('teacher');
    const text = document.querySelector('.entry-ex__text');
    expect(text?.textContent).toBe('I like apples.');
    expect(
      Array.from(text?.querySelectorAll('.entry-ex__gap') ?? []).map((node) => node.textContent)
    ).toEqual([' ', ' ', '.']);
  });

  it('英语词条按音标估算音节并标注重读位置', async () => {
    renderPage(async () => ok('library', makeEnglishDetail()));

    expect(
      await screen.findByText('音节 tiː·tʃə（按音标估算） · 重读第 1 个音节')
    ).not.toBeNull();
  });

  it('单词与整句朗读统一走语音服务，慢速不写回设置', async () => {
    const { speech, handle } = renderPage(async () => ok('library', makeEnglishDetail()));
    const calls = speech.speak.mock.calls as unknown as Array<
      [{ text: string; lang: string; rate: number }]
    >;

    const wordGroup = await screen.findByRole('group', { name: '朗读单词控制' });
    fireEvent.click(within(wordGroup).getByRole('button', { name: '朗读单词' }));
    expect(calls).toHaveLength(1);
    expect(calls[0][0]).toMatchObject({ text: 'teacher', lang: 'en', rate: 0.92 });

    fireEvent.click(within(wordGroup).getByRole('button', { name: '暂停' }));
    expect(handle.pause).toHaveBeenCalledTimes(1);
    fireEvent.click(within(wordGroup).getByRole('button', { name: '继续' }));
    expect(handle.resume).toHaveBeenCalledTimes(1);

    fireEvent.click(within(wordGroup).getByRole('button', { name: '慢速' }));
    expect(calls).toHaveLength(2);
    expect(calls[1][0].rate).toBe(SPEECH_SLOW_RATE);

    const sentenceGroup = screen.getByRole('group', { name: '整句朗读控制' });
    fireEvent.click(within(sentenceGroup).getByRole('button', { name: '整句朗读' }));
    expect(calls).toHaveLength(3);
    expect(calls[2][0]).toMatchObject({ text: 'I like apples.', lang: 'en', rate: 0.92 });
  });
});
