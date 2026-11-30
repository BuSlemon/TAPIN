/* P-06 个人词库测试（B3）：新增查重、删除确认、JSON 导入与导出。 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ServicesProvider } from '../../app/ServicesProvider';
import type { Services } from '../../application/contracts';
import type { LibraryCustomWord } from '../../application/contracts/library';
import { ok } from '../../shared/api';
import { OverlayHost } from '../components/overlays/OverlayHost';
import { CustomWordsPage } from './CustomWordsPage';

afterEach(cleanup);

const customWord: LibraryCustomWord = {
  id: 'c-1',
  lang: 'ja',
  spelling: '勉強',
  kana: 'べんきょう',
  ipa: '',
  pos: '名詞',
  def: '学习',
  example: '毎日勉強します。',
  trans: '每天学习。',
  level: 'N5',
  reviewStatus: 'unreviewed'
};

const addedWord: LibraryCustomWord = {
  ...customWord,
  id: 'c-2',
  spelling: '新語',
  kana: '',
  def: '新词',
  example: '',
  trans: '',
  reviewStatus: 'unreviewed'
};

function renderPage(overrides?: {
  customWords?: () => Promise<unknown>;
  addCustomWord?: (input: unknown) => Promise<unknown>;
  importCustom?: (raw: unknown) => Promise<unknown>;
}) {
  const library = {
    name: 'library',
    activeLang: vi.fn(async () => ok('library', { lang: 'ja' })),
    customWords: vi.fn(overrides?.customWords ?? (async () => ok('library', [customWord]))),
    addCustomWord: vi.fn(
      overrides?.addCustomWord ?? (async () => ok('library', { ok: true, word: addedWord }))
    ),
    removeCustomWord: vi.fn(async (wordId: string) => ok('library', { removed: true, wordId })),
    importCustom: vi.fn(
      overrides?.importCustom ??
        (async () => ok('library', { added: 1, duplicate: 0, invalid: 0, total: 1 }))
    ),
    exportCustom: vi.fn(async () =>
      ok('library', { filename: 'custom-words.json', payload: [customWord] })
    ),
    health: vi.fn()
  };
  const services = { library } as unknown as Services;

  render(
    <ServicesProvider value={{ services, info: { scripts: 1, entries: 1, initMs: 1 } }}>
      <MemoryRouter initialEntries={['/custom']}>
        <OverlayHost>
          <CustomWordsPage />
        </OverlayHost>
      </MemoryRouter>
    </ServicesProvider>
  );
  return { library };
}

describe('CustomWordsPage', () => {
  it('展示个人词条、语言与审核状态，并提供新增表单', async () => {
    const { library } = renderPage();

    expect(await screen.findByText('我的词条（1）')).not.toBeNull();
    const row = screen.getByText('勉強').closest('li') as HTMLElement;
    expect(within(row).getByText('日语')).not.toBeNull();
    expect(within(row).getByText('待审核')).not.toBeNull();
    expect(within(row).getByText('べんきょう')).not.toBeNull();
    expect(within(row).getByText('学习')).not.toBeNull();
    expect(within(row).getByText('毎日勉強します。（每天学习。）')).not.toBeNull();
    expect(screen.getByText('新增词条')).not.toBeNull();
    expect(library.activeLang).toHaveBeenCalled();
    expect(library.customWords).toHaveBeenCalledTimes(1);
  });

  it('新增词条调用 addCustomWord 并刷新列表', async () => {
    const { library } = renderPage();

    const spelling = await screen.findByPlaceholderText('例：勉強');
    fireEvent.change(spelling, { target: { value: '新語' } });
    fireEvent.change(screen.getByPlaceholderText('中文释义'), { target: { value: '新词' } });
    fireEvent.click(screen.getByRole('button', { name: '添加词条' }));

    expect(library.addCustomWord).toHaveBeenCalledWith({
      lang: 'ja',
      spelling: '新語',
      kana: undefined,
      ipa: undefined,
      pos: undefined,
      def: '新词',
      example: undefined,
      trans: undefined,
      level: undefined
    });
    expect(await screen.findByText('已添加「新語」')).not.toBeNull();
    expect((spelling as HTMLInputElement).value).toBe('');
    expect(library.customWords).toHaveBeenCalledTimes(2);
  });

  it('重复词条时提示已存在且保留输入', async () => {
    const { library } = renderPage({
      addCustomWord: async () =>
        ok('library', { ok: false, reason: 'duplicate', duplicateOf: '勉強' })
    });

    const spelling = await screen.findByPlaceholderText('例：勉強');
    fireEvent.change(spelling, { target: { value: '勉強' } });
    fireEvent.click(screen.getByRole('button', { name: '添加词条' }));

    expect(await screen.findByText('已存在相同词条：勉強')).not.toBeNull();
    expect((spelling as HTMLInputElement).value).toBe('勉強');
    expect(library.customWords).toHaveBeenCalledTimes(1);
  });

  it('删除需在覆盖层确认，确认后调用 removeCustomWord 并刷新', async () => {
    let calls = 0;
    const { library } = renderPage({
      customWords: async () => {
        calls += 1;
        return ok('library', calls === 1 ? [customWord] : []);
      }
    });

    await screen.findByText('勉強');
    fireEvent.click(screen.getByRole('button', { name: '删除' }));

    const dialog = await screen.findByRole('dialog', { name: '删除个人词条' });
    expect(within(dialog).getByText('确定删除「勉強」吗？删除后无法恢复。')).not.toBeNull();

    fireEvent.click(within(dialog).getByRole('button', { name: '删除' }));

    expect(library.removeCustomWord).toHaveBeenCalledWith('c-1');
    expect(await screen.findByText('已删除「勉強」')).not.toBeNull();
    expect(await screen.findByText('还没有个人词条')).not.toBeNull();
    expect(screen.getByText('我的词条（0）')).not.toBeNull();
  });

  it('导入 JSON 调用 importCustom 并提示导入结果', async () => {
    const { library } = renderPage();

    await screen.findByText('我的词条（1）');
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([JSON.stringify([{ spelling: '新語' }])], 'custom.json', {
      type: 'application/json'
    });
    fireEvent.change(fileInput, { target: { files: [file] } });

    expect(await screen.findByText('导入完成：新增 1 · 重复 0 · 无效 0')).not.toBeNull();
    expect(library.importCustom).toHaveBeenCalledWith([{ spelling: '新語' }]);
    expect(library.customWords).toHaveBeenCalledTimes(2);
  });

  it('导出 JSON 调用 exportCustom 并触发文件下载', async () => {
    const createObjectURL = vi.fn(() => 'blob:tapin');
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', {
      value: createObjectURL,
      configurable: true,
      writable: true
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      value: revokeObjectURL,
      configurable: true,
      writable: true
    });
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    const { library } = renderPage();

    await screen.findByText('我的词条（1）');
    fireEvent.click(screen.getByRole('button', { name: '导出 JSON' }));

    expect(await screen.findByText('已导出 custom-words.json')).not.toBeNull();
    expect(library.exportCustom).toHaveBeenCalledTimes(1);
    expect(createObjectURL).toHaveBeenCalledWith(expect.any(Blob));
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:tapin');
  });
});
