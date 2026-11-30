/* 隐藏词库（P-05）：列出当前语言下被隐藏的词条，并可逐个恢复。 */

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useServices } from '../../app/ServicesProvider';
import { unwrap } from '../../shared/api';
import type { LibraryHiddenWord } from '../../application/contracts/library';
import { PageState } from '../components/PageState';
import { useToast } from '../components/overlays/OverlayHost';
import { BackButton, Button, EmptyState, PageHead } from '../components/ui/primitives';
import { PageShell } from '../components/shell/AppShell';
import { useAsync } from '../hooks/useAsync';

export function HiddenWordsPage() {
  const { services } = useServices();
  const toast = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);

  const { state, reload } = useAsync(async () => {
    const { lang } = unwrap(await services.library.activeLang());
    const words = unwrap(await services.library.hiddenWords(lang));
    return { lang, words };
  });

  async function restore(word: LibraryHiddenWord) {
    if (busyId) return;
    setBusyId(word.id);
    try {
      unwrap(await services.library.restoreHidden(word.id));
      toast(`已恢复「${word.spelling}」`);
      reload();
    } catch (err) {
      toast(err instanceof Error ? err.message : '恢复失败', 'error');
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
          title="隐藏词库"
          desc="隐藏词不进入正式学习、复习与通知抽查；恢复后重新参与抽词，原有掌握度不变。"
        />
      }
    >
      <PageState state={state} onRetry={reload} loadingText="正在读取隐藏词…">
        {(data) =>
          data.words.length === 0 ? (
            <EmptyState
              title="没有隐藏词"
              hint="在词条页选择「不再显示」后，词条会出现在这里。"
              action={<Link className="t-btn" data-variant="primary" to="/dictionary">浏览词书</Link>}
            />
          ) : (
            <ul className="hidden-list">
              {data.words.map((word) => (
                <li key={word.id} className="hidden-row">
                  <div className="hidden-row__main">
                    <p className="hidden-row__word">
                      {word.spelling}
                      {word.kana && <span className="hidden-row__kana">{word.kana}</span>}
                    </p>
                    <p className="hidden-row__def">{word.def || '暂无释义'}</p>
                  </div>
                  <div className="hidden-row__actions">
                    <Link className="t-link" to={`/word/${encodeURIComponent(word.id)}`}>
                      查看
                    </Link>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => restore(word)}
                      loading={busyId === word.id}
                    >
                      恢复
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )
        }
      </PageState>
    </PageShell>
  );
}
