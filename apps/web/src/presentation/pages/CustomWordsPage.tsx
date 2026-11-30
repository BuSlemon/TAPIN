/* 个人词库（P-06）：新增查重、删除、JSON 导入 / 导出与待审核标记。 */

import { useRef, useState, type FormEvent } from 'react';
import { useServices } from '../../app/ServicesProvider';
import { unwrap } from '../../shared/api';
import type { LibraryCustomWord } from '../../application/contracts/library';
import { PageState } from '../components/PageState';
import { useOverlay, useToast } from '../components/overlays/OverlayHost';
import {
  BackButton,
  Button,
  ChipGroup,
  EmptyState,
  PageHead,
  SectionTitle
} from '../components/ui/primitives';
import { PageShell } from '../components/shell/AppShell';
import { useAsync } from '../hooks/useAsync';
import { exportTextFileNative } from '../../infrastructure/native/backup';

const LANG_OPTIONS = [
  { id: 'ja', label: '日语' },
  { id: 'en', label: '英语' }
];

const LANG_LABEL: Record<string, string> = { ja: '日语', en: '英语' };

const REVIEW_LABEL: Record<string, string> = {
  unreviewed: '待审核',
  reviewed: '已审阅',
  verified: '已校验',
  rejected: '未通过'
};

interface FormState {
  spelling: string;
  kana: string;
  ipa: string;
  pos: string;
  def: string;
  example: string;
  trans: string;
  level: string;
}

const EMPTY_FORM: FormState = {
  spelling: '',
  kana: '',
  ipa: '',
  pos: '',
  def: '',
  example: '',
  trans: '',
  level: ''
};

export function CustomWordsPage() {
  const { services } = useServices();
  const toast = useToast();
  const overlay = useOverlay();
  const fileRef = useRef<HTMLInputElement>(null);
  const [lang, setLang] = useState('ja');
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const { state, reload } = useAsync(async () => {
    const active = unwrap(await services.library.activeLang());
    const words = unwrap(await services.library.customWords());
    setLang(active.lang);
    return { lang: active.lang, words };
  });

  function patch(key: keyof FormState, value: string) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!form.spelling.trim()) {
      toast('请填写拼写', 'error');
      return;
    }
    setSaving(true);
    try {
      const result = unwrap(
        await services.library.addCustomWord({
          lang,
          spelling: form.spelling.trim(),
          kana: form.kana.trim() || undefined,
          ipa: form.ipa.trim() || undefined,
          pos: form.pos.trim() || undefined,
          def: form.def.trim() || undefined,
          example: form.example.trim() || undefined,
          trans: form.trans.trim() || undefined,
          level: form.level.trim() || undefined
        })
      );
      if (!result.ok) {
        if (result.reason === 'duplicate') {
          toast(`已存在相同词条${result.duplicateOf ? `：${result.duplicateOf}` : ''}`, 'error');
        } else {
          toast('拼写不能为空', 'error');
        }
        return;
      }
      toast(`已添加「${result.word?.spelling || form.spelling.trim()}」`);
      setForm(EMPTY_FORM);
      reload();
    } catch (err) {
      toast(err instanceof Error ? err.message : '添加失败', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function exportJson() {
    setExporting(true);
    try {
      const data = unwrap(await services.library.exportCustom());
      const content = JSON.stringify(data.payload, null, 2);
      if (await exportTextFileNative(data.filename, content)) {
        toast(`已导出 ${data.filename}，请在系统面板中保存`);
        return;
      }
      const blob = new Blob([content], {
        type: 'application/json'
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = data.filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      toast(`已导出 ${data.filename}`);
    } catch (err) {
      toast(err instanceof Error ? err.message : '导出失败', 'error');
    } finally {
      setExporting(false);
    }
  }

  async function importJson(file: File) {
    setImporting(true);
    try {
      let parsed: unknown;
      try {
        parsed = JSON.parse(await file.text());
      } catch {
        toast('JSON 解析失败，请检查文件格式', 'error');
        return;
      }
      const result = unwrap(await services.library.importCustom(parsed));
      if (result.total === 0) {
        toast('文件中没有可导入的词条', 'error');
        return;
      }
      toast(
        `导入完成：新增 ${result.added} · 重复 ${result.duplicate} · 无效 ${result.invalid}`
      );
      reload();
    } catch (err) {
      toast(err instanceof Error ? err.message : '导入失败', 'error');
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  function confirmRemove(word: LibraryCustomWord) {
    overlay.open(
      'custom-remove',
      <p className="state-line">确定删除「{word.spelling}」吗？删除后无法恢复。</p>,
      {
        title: '删除个人词条',
        footer: (
          <div className="custom-confirm">
            <Button variant="ghost" onClick={overlay.close}>取消</Button>
            <Button variant="primary" onClick={() => remove(word)}>删除</Button>
          </div>
        )
      }
    );
  }

  async function remove(word: LibraryCustomWord) {
    if (busyId) return;
    setBusyId(word.id);
    try {
      unwrap(await services.library.removeCustomWord(word.id));
      overlay.close();
      toast(`已删除「${word.spelling}」`);
      reload();
    } catch (err) {
      toast(err instanceof Error ? err.message : '删除失败', 'error');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <PageShell
      skeleton="S1"
      head={
        <PageHead
          back={<BackButton to="/dictionary" label="词书" />}
          title="个人词库"
          desc="自建词条会参与学习与复习，并标记为待审核。"
        />
      }
    >
      <PageState state={state} onRetry={reload} loadingText="正在读取个人词库…">
        {(data) => (
          <>
            <section className="panel">
              <SectionTitle>新增词条</SectionTitle>
              <ChipGroup
                options={LANG_OPTIONS}
                value={lang}
                onChange={setLang}
                ariaLabel="词条语言"
                className="custom-lang"
              />
              <form className="custom-form" onSubmit={submit}>
                <label className="custom-field">
                  <span>拼写 *</span>
                  <input
                    className="custom-input"
                    value={form.spelling}
                    onChange={(event) => patch('spelling', event.target.value)}
                    placeholder={lang === 'ja' ? '例：勉強' : '例：apple'}
                    required
                  />
                </label>
                <label className="custom-field">
                  <span>{lang === 'ja' ? '假名' : '音标'}</span>
                  <input
                    className="custom-input"
                    value={lang === 'ja' ? form.kana : form.ipa}
                    onChange={(event) =>
                      patch(lang === 'ja' ? 'kana' : 'ipa', event.target.value)
                    }
                    placeholder={lang === 'ja' ? '例：べんきょう' : '例：/ˈæp.əl/'}
                  />
                </label>
                <label className="custom-field">
                  <span>词性</span>
                  <input
                    className="custom-input"
                    value={form.pos}
                    onChange={(event) => patch('pos', event.target.value)}
                    placeholder="例：名词 / 动词"
                  />
                </label>
                <label className="custom-field">
                  <span>等级</span>
                  <input
                    className="custom-input"
                    value={form.level}
                    onChange={(event) => patch('level', event.target.value)}
                    placeholder="例：N3 / 自定义"
                  />
                </label>
                <label className="custom-field custom-field--wide">
                  <span>释义</span>
                  <input
                    className="custom-input"
                    value={form.def}
                    onChange={(event) => patch('def', event.target.value)}
                    placeholder="中文释义"
                  />
                </label>
                <label className="custom-field custom-field--wide">
                  <span>例句</span>
                  <input
                    className="custom-input"
                    value={form.example}
                    onChange={(event) => patch('example', event.target.value)}
                    placeholder="可选，填写真实例句"
                  />
                </label>
                <label className="custom-field custom-field--wide">
                  <span>例句翻译</span>
                  <input
                    className="custom-input"
                    value={form.trans}
                    onChange={(event) => patch('trans', event.target.value)}
                    placeholder="可选"
                  />
                </label>
                <div className="custom-form__actions">
                  <Button type="submit" variant="primary" loading={saving}>
                    添加词条
                  </Button>
                </div>
              </form>
            </section>

            <section className="panel">
              <SectionTitle
                action={
                  <div className="custom-tools">
                    <Button size="sm" variant="ghost" onClick={exportJson} loading={exporting}>
                      导出 JSON
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => fileRef.current?.click()}
                      loading={importing}
                    >
                      导入 JSON
                    </Button>
                    <input
                      ref={fileRef}
                      className="custom-file"
                      type="file"
                      accept="application/json,.json"
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        if (file) void importJson(file);
                      }}
                    />
                  </div>
                }
              >
                我的词条（{data.words.length}）
              </SectionTitle>

              {data.words.length === 0 ? (
                <EmptyState title="还没有个人词条" hint="在上方填写拼写即可新增，或导入 JSON 文件。" />
              ) : (
                <ul className="custom-list">
                  {data.words.map((word) => (
                    <li key={word.id} className="custom-row">
                      <div className="custom-row__main">
                        <p className="custom-row__word">
                          {word.spelling}
                          <span className="badge">{LANG_LABEL[word.lang] || word.lang}</span>
                          {word.reviewStatus && (
                            <span className="badge badge--warn">
                              {REVIEW_LABEL[word.reviewStatus] || word.reviewStatus}
                            </span>
                          )}
                        </p>
                        {(word.kana || word.ipa) && (
                          <p className="custom-row__kana">{word.kana || word.ipa}</p>
                        )}
                        <p className="custom-row__def">{word.def || '暂无释义'}</p>
                        {word.example && (
                          <p className="custom-row__example">
                            {word.example}
                            {word.trans ? `（${word.trans}）` : ''}
                          </p>
                        )}
                      </div>
                      <div className="custom-row__side">
                        <div className="custom-row__tags">
                          {word.pos && <span className="badge">{word.pos}</span>}
                          {word.level && <span className="badge">{word.level}</span>}
                        </div>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => confirmRemove(word)}
                          loading={busyId === word.id}
                        >
                          删除
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </PageState>
    </PageShell>
  );
}
