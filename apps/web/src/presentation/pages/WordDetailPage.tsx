/* 词条页（P-04）：释义、例句逐词高亮与整句朗读、语法、近义词、
 * 掌握度与主观评级、重点 / 隐藏、AI 练习入口。数据全部来自 library.detail()。
 */

import { Fragment, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useServices } from '../../app/ServicesProvider';
import { unwrap } from '../../shared/api';
import type { DictionaryEntry } from '../../application/contracts/dictionary';
import type { LibraryWordDetail } from '../../application/contracts/library';
import {
  recognizeSentence,
  sentenceSimilarity,
  type SpeechRecognitionHandle
} from '../../infrastructure/speech/recognition';
import { useToast } from '../components/overlays/OverlayHost';
import { ENTRY_TYPE_LABEL } from '../components/dictionary/entryLabels';
import { syllabifyIpa } from '../components/dictionary/ipa';
import { SpeechControls } from '../components/speech/SpeechControls';
import {
  BackButton,
  Button,
  ChipGroup,
  EmptyState,
  Meter,
  MetaRow,
  PageHead,
  SectionTitle
} from '../components/ui/primitives';
import { PageShell } from '../components/shell/AppShell';

const RATINGS = [
  { id: '0', label: '未评' },
  { id: '1', label: '不会' },
  { id: '2', label: '有印象' },
  { id: '3', label: '基本认识' },
  { id: '4', label: '熟练使用' }
];

const STATE_LABEL: Record<string, string> = {
  new: '未学',
  learning: '学习中',
  mastered: '已掌握'
};

type ReadAlongState =
  | { status: 'idle' }
  | { status: 'listening' }
  | { status: 'done'; transcript: string; score: number }
  | { status: 'unsupported'; reason: string };

function fmtTime(value: number): string {
  if (!value) return '未安排';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '未安排' : date.toLocaleString('zh-CN');
}

const OFFENSIVE_LABEL: Record<string, string> = {
  none: '无',
  low: '低',
  medium: '中',
  high: '高'
};

/** 仅辞书词条的详情视图：展示完整词条元数据，但不提供学习进度操作。 */
function DictionaryEntryView({ entry }: { entry: DictionaryEntry }) {
  const type = entry.entryType || 'standard';
  const typeLabel = ENTRY_TYPE_LABEL[type] || type;
  const aliases = entry.aliases || [];
  const tagGroups: Array<{ label: string; items: string[] }> = [
    { label: '领域', items: entry.domain ? [entry.domain] : [] },
    { label: '语域', items: entry.register ? [entry.register] : [] },
    { label: '地区', items: entry.regions || [] },
    { label: '使用场景', items: entry.usageScenes || [] },
    { label: '别名 / 谐音', items: aliases.map((alias) => alias.text).filter(Boolean) },
    { label: '拼音', items: entry.pinyin || [] },
    { label: '流行状态', items: entry.memeStatus ? [entry.memeStatus] : [] },
    { label: '语义倾向', items: entry.connotation ? [entry.connotation] : [] },
    {
      label: '冒犯风险',
      items:
        entry.offensivenessRisk && entry.offensivenessRisk !== 'none'
          ? [OFFENSIVE_LABEL[entry.offensivenessRisk] || entry.offensivenessRisk]
          : []
    },
    { label: '常用搭配', items: entry.collocations || [] }
  ].filter((group) => group.items.length > 0);
  const metaItems = [
    { label: '词条编号', value: entry.entryId },
    { label: '类型', value: typeLabel },
    ...(entry.lastVerifiedAt ? [{ label: '最近核验', value: entry.lastVerifiedAt }] : []),
    ...(entry.updatedAt ? [{ label: '更新时间', value: entry.updatedAt }] : []),
    ...(entry.reviewStatus ? [{ label: '审核状态', value: entry.reviewStatus }] : [])
  ];
  const examples = entry.examples || [];
  const sources = entry.sourceRefs || [];

  return (
    <>
      <section className="panel entry-head">
        <div className="entry-head__top">
          <div>
            <p className="entry-head__word">
              {entry.headword}
              {entry.dictionaryOnly && <span className="badge">仅辞书</span>}
              {entry.verified && <span className="badge">已核验</span>}
              {entry.unverified && <span className="badge badge--warn">待验证</span>}
            </p>
            <p className="entry-head__reading">
              {entry.kana || entry.romaji || '—'}
              {entry.kana && entry.romaji ? ` · ${entry.romaji}` : ''}
            </p>
          </div>
        </div>
        <div className="entry-head__badges">
          <span className="badge">{typeLabel}</span>
          {entry.levels.map((level) => (
            <span key={level} className="badge">
              {level}
            </span>
          ))}
        </div>
        <p className="state-line">
          该词条仅用于辞书检索，尚未进入学习词池；加入个人词库后可进入学习与复习。
        </p>
      </section>

      <section className="panel">
        <SectionTitle>释义</SectionTitle>
        {entry.senses.length === 0 ? (
          <p className="state-line">{entry.primaryZh || entry.shortDef || '暂无释义。'}</p>
        ) : (
          <ol className="entry-senses">
            {entry.senses.map((sense, index) => (
              <li key={index} className="entry-sense">
                {sense.pos && <span className="badge">{sense.pos}</span>}
                <span>{sense.defZh || sense.def || '暂无释义'}</span>
              </li>
            ))}
          </ol>
        )}
        {tagGroups.length > 0 && (
          <div className="entry-tags">
            {tagGroups.map((group) => (
              <div key={group.label} className="entry-tag">
                <span className="entry-tag__label">{group.label}</span>
                <span className="entry-tag__items">{group.items.join('、')}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      {examples.length > 0 && (
        <section className="panel">
          <SectionTitle>例句</SectionTitle>
          <ul className="entry-senses">
            {examples.map((example, index) => (
              <li key={index} className="entry-ex">
                <p className="entry-ex__text">{example.text}</p>
                {example.translation && <p className="entry-ex__trans">{example.translation}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {sources.length > 0 && (
        <section className="panel">
          <SectionTitle>来源</SectionTitle>
          <ul className="notes">
            {sources.map((source, index) => (
              <li key={`${source.url}-${index}`}>
                {source.url ? (
                  <a href={source.url} target="_blank" rel="noreferrer">
                    {source.title || source.publisher || source.url}
                  </a>
                ) : (
                  source.title || source.publisher
                )}
                {source.publisher && source.title ? ` · ${source.publisher}` : ''}
                {source.verified ? ' · 已核验' : ''}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="panel">
        <SectionTitle>词条信息</SectionTitle>
        <MetaRow items={metaItems} />
        <div className="entry-actions">
          <Link className="t-btn" data-variant="ghost" data-size="sm" to="/dictionary">
            返回检索
          </Link>
        </div>
      </section>
    </>
  );
}

function WordDetail({ wordId }: { wordId: string }) {
  const { services } = useServices();
  const toast = useToast();
  const [detail, setDetail] = useState<LibraryWordDetail | null>(null);
  const [dictEntry, setDictEntry] = useState<DictionaryEntry | null>(null);
  const [phase, setPhase] = useState<'loading' | 'error' | 'ready'>('loading');
  const [error, setError] = useState('');
  const [activeToken, setActiveToken] = useState<number | null>(null);
  const [busy, setBusy] = useState<'star' | 'hide' | 'rate' | null>(null);
  const [readAlong, setReadAlong] = useState<ReadAlongState>({ status: 'idle' });
  const recognitionRef = useRef<SpeechRecognitionHandle | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  useEffect(() => {
    let active = true;
    setPhase('loading');
    setDetail(null);
    setDictEntry(null);
    setActiveToken(null);
    services.library.detail(wordId).then(unwrap).then(
      (result) => {
        if (!active) return;
        if (result) {
          setDetail(result);
          setPhase('ready');
          return;
        }
        /* 学习词池没有该条目时回退到辞书：专名、俚语、热梗等字典条目
         * 只进辞书不进词池，检索结果点进来必须能正常查看。 */
        services.dictionary.entry(wordId).then(unwrap).then(
          (entry) => {
            if (!active) return;
            setDictEntry(entry);
            setPhase('ready');
          },
          (err: unknown) => {
            if (!active) return;
            setError(err instanceof Error ? err.message : String(err));
            setPhase('error');
          }
        );
      },
      (err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : String(err));
        setPhase('error');
      }
    );
    return () => {
      active = false;
    };
  }, [services, wordId, tick]);

  async function toggleStar() {
    if (!detail || busy) return;
    setBusy('star');
    try {
      const result = unwrap(await services.library.setStarred(wordId, !detail.progress.starred));
      setDetail({ ...detail, progress: { ...detail.progress, starred: result.starred } });
      toast(result.starred ? '已标记为重点' : '已取消重点');
    } catch (err) {
      toast(err instanceof Error ? err.message : '操作失败', 'error');
    } finally {
      setBusy(null);
    }
  }

  async function toggleHidden() {
    if (!detail || busy) return;
    setBusy('hide');
    try {
      const result = unwrap(await services.library.setHidden(wordId, !detail.progress.hidden));
      setDetail({ ...detail, progress: { ...detail.progress, hidden: result.hidden } });
      toast(result.hidden ? '已移入隐藏词库' : '已恢复显示');
    } catch (err) {
      toast(err instanceof Error ? err.message : '操作失败', 'error');
    } finally {
      setBusy(null);
    }
  }

  async function rate(level: string) {
    if (!detail || busy) return;
    setBusy('rate');
    try {
      const result = unwrap(await services.library.setSubjective(wordId, Number(level)));
      setDetail({ ...detail, progress: { ...detail.progress, subjective: result.level } });
      toast('主观评级已更新');
    } catch (err) {
      toast(err instanceof Error ? err.message : '评级失败', 'error');
    } finally {
      setBusy(null);
    }
  }

  function startReadAlong(text: string) {
    if (!text || readAlong.status === 'listening') return;
    recognitionRef.current?.stop();
    setReadAlong({ status: 'listening' });
    const started = recognizeSentence(detail?.word.lang || 'ja', {
      onResult: (transcript) =>
        setReadAlong({ status: 'done', transcript, score: sentenceSimilarity(text, transcript) }),
      onError: (message) => {
        setReadAlong({ status: 'idle' });
        toast(message, 'error');
      }
    });
    if (!started.supported) {
      setReadAlong({ status: 'unsupported', reason: started.reason });
      return;
    }
    recognitionRef.current = started.handle;
  }

  if (phase === 'error') {
    return (
      <section className="panel panel--error">
        <p className="state-line">读取失败：{error}</p>
        <Button onClick={() => setTick((value) => value + 1)}>重试</Button>
      </section>
    );
  }

  if (phase === 'loading') {
    return (
      <section className="panel panel--muted">
        <p className="state-line">正在读取词条…</p>
      </section>
    );
  }

  if (!detail) {
    if (dictEntry) return <DictionaryEntryView entry={dictEntry} />;
    return (
      <EmptyState
        title="词条不存在"
        hint={`没有找到编号为「${wordId}」的词条。`}
        action={<Link className="t-btn" data-variant="primary" to="/dictionary">返回词书</Link>}
      />
    );
  }

  const { word, progress, example } = detail;
  const syllables = word.lang === 'en' ? syllabifyIpa(word.ipa) : null;
  const selectedToken =
    activeToken === null ? null : example?.tokens.find((token) => token.index === activeToken) ?? null;

  return (
    <>
      <div className="entry-layout">
        <div className="entry-layout__main">
      <section className="panel entry-head">
        <div className="entry-head__top">
          <div>
            <p className="entry-head__word">
              {word.spelling}
              {progress.hidden && <span className="badge badge--warn">已隐藏</span>}
              {detail.custom && <span className="badge">个人词条</span>}
            </p>
            <p className="entry-head__reading">
              {word.kana || word.ipa || '—'}
              {word.romaji ? ` · ${word.romaji}` : ''}
            </p>
            {syllables && syllables.parts.length > 0 && (
              <p className="entry-head__ipa">
                音节 {syllables.parts.join('·')}（按音标估算）
                {syllables.stressIndex >= 0
                  ? ` · 重读第 ${syllables.stressIndex + 1} 个音节`
                  : ''}
              </p>
            )}
          </div>
          <SpeechControls text={word.spelling} lang={word.lang} label="朗读单词" />
        </div>
        <div className="entry-head__badges">
          {word.pos && <span className="badge">{word.pos}</span>}
          {word.level && <span className="badge">{word.level}</span>}
          <span className="badge">{STATE_LABEL[progress.state] || progress.state}</span>
        </div>
      </section>

      <section className="panel">
        <SectionTitle>释义</SectionTitle>
        {detail.senses.length === 0 ? (
          <p className="state-line">暂无可追溯的释义。</p>
        ) : (
          <ol className="entry-senses">
            {detail.senses.map((sense, index) => (
              <li key={index} className="entry-sense">
                {sense.pos && <span className="badge">{sense.pos}</span>}
                <span>{sense.def || '暂无释义'}</span>
              </li>
            ))}
          </ol>
        )}
        {detail.senseGroups.length > 0 && (
          <div className="entry-groups">
            {detail.senseGroups.map((group) => (
              <div key={group.label} className="entry-group">
                <p className="entry-group__label">{group.label}</p>
                <p className="entry-group__items">{group.items.join('、')}</p>
              </div>
            ))}
          </div>
        )}
        {detail.tags.length > 0 && (
          <div className="entry-tags">
            {detail.tags.map((group) => (
              <div key={group.label} className="entry-tag">
                <span className="entry-tag__label">{group.label}</span>
                <span className="entry-tag__items">{group.items.join('、')}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="panel">
        <SectionTitle>例句</SectionTitle>
        {!example ? (
          <p className="state-line">该词条暂无可追溯的真实例句。</p>
        ) : (
          <>
            <p className="entry-ex__text">
              {example.tokens.length === 0
                ? example.text
                : (() => {
                    /* token 的 start/end 是原文偏移，逐词按钮之间必须补回
                     * 空格与标点，否则英语例句会挤成一串。 */
                    let cursor = 0;
                    const nodes = example.tokens.map((token) => {
                      const exact = example.text.slice(token.start, token.end) === token.surface;
                      const start = exact ? token.start : example.text.indexOf(token.surface, cursor);
                      const gap = start >= cursor ? example.text.slice(cursor, start) : '';
                      if (start >= 0) cursor = start + token.surface.length;
                      return (
                        <Fragment key={token.index}>
                          {gap && <span className="entry-ex__gap">{gap}</span>}
                          <button
                            type="button"
                            className="entry-ex__token"
                            data-target={token.index === example.targetIndex ? 'true' : undefined}
                            data-active={token.index === activeToken ? 'true' : undefined}
                            onClick={() =>
                              setActiveToken((current) =>
                                current === token.index ? null : token.index
                              )
                            }
                          >
                            {token.surface}
                          </button>
                        </Fragment>
                      );
                    });
                    const tail = example.text.slice(cursor);
                    return (
                      <>
                        {nodes}
                        {tail ? <span className="entry-ex__gap">{tail}</span> : null}
                      </>
                    );
                  })()}
            </p>
            {example.trans && <p className="entry-ex__trans">{example.trans}</p>}
            <div className="entry-readalong">
              <SpeechControls text={example.text} lang={word.lang} label="整句朗读" />
              <Button
                size="sm"
                variant="ghost"
                onClick={() => startReadAlong(example.text)}
                loading={readAlong.status === 'listening'}
              >
                {readAlong.status === 'listening' ? '正在听…' : '跟读例句'}
              </Button>
              {readAlong.status === 'done' && (
                <div className="panel panel--muted">
                  <p className="state-line">识别文本：{readAlong.transcript || '（空）'}</p>
                  <p className="entry-readalong__score">文本匹配 {readAlong.score}%</p>
                  <p className="panel__note">仅比对识别文本与例句，不评价音节、音素或语调。</p>
                </div>
              )}
              {readAlong.status === 'unsupported' && (
                <p className="panel__note">{readAlong.reason}</p>
              )}
            </div>
            {example.source && <p className="entry-ex__src">语料来源：{example.source}</p>}
            {selectedToken && (
              <div className="panel panel--muted entry-ex__pop">
                <p className="entry-ex__pop-word">
                  {selectedToken.surface}
                  {selectedToken.pos && <span className="badge">{selectedToken.pos}</span>}
                </p>
                <p className="state-line">{selectedToken.meaning || '暂无释义'}</p>
                {selectedToken.note && <p className="panel__note">{selectedToken.note}</p>}
              </div>
            )}
            {detail.grammarBasics.length > 0 && (
              <div className="entry-basics">
                {detail.grammarBasics.map((item, index) => (
                  <span key={`${item.surface}-${index}`} className="badge">
                    {item.surface} · {item.meaning}
                  </span>
                ))}
              </div>
            )}
            {detail.grammar.length > 0 && (
              <div className="entry-grammar">
                {detail.grammar.map((card) => (
                  <details key={card.id || card.name} className="entry-gram">
                    <summary className="entry-gram__summary">
                      <span className="entry-gram__name">{card.name}</span>
                      {card.formation && <span className="entry-gram__form">{card.formation}</span>}
                      {card.meaning && <span className="entry-gram__meaning">{card.meaning}</span>}
                    </summary>
                    <div className="entry-gram__body">
                      {card.role && <p>作用：{card.role}</p>}
                      {card.explanation && <p>{card.explanation}</p>}
                      {card.usage && <p>用法：{card.usage}</p>}
                      {card.example && (
                        <p className="entry-gram__example">
                          {card.example}
                          {card.exampleTranslation ? `（${card.exampleTranslation}）` : ''}
                        </p>
                      )}
                      {card.similar.length > 0 && <p className="panel__note">相近：{card.similar.join('、')}</p>}
                      {card.mistakes.length > 0 && <p className="panel__note">易错：{card.mistakes.join('；')}</p>}
                    </div>
                  </details>
                ))}
              </div>
            )}
          </>
        )}
      </section>

      {detail.synonym && (
        <section className="panel">
          <SectionTitle>近义词辨析</SectionTitle>
          <p className="entry-syn__head">
            {detail.synonym.head}
            {detail.synonym.level && <span className="badge">{detail.synonym.level}</span>}
          </p>
          <div className="entry-syn__current">
            <p className="entry-syn__word">{detail.synonym.current.word}</p>
            {detail.synonym.current.core && <p className="panel__note">{detail.synonym.current.core}</p>}
            {detail.synonym.current.scene && <p className="panel__note">场景：{detail.synonym.current.scene}</p>}
            {detail.synonym.current.note && <p className="panel__note">{detail.synonym.current.note}</p>}
          </div>
          {detail.synonym.others.length > 0 && (
            <ul className="entry-syn__list">
              {detail.synonym.others.map((item) => (
                <li key={`${item.wordId}-${item.word}`} className="entry-syn__item">
                  <p className="entry-syn__word">{item.word}</p>
                  {item.core && <p className="panel__note">{item.core}</p>}
                  {item.scene && <p className="panel__note">场景：{item.scene}</p>}
                  {item.note && <p className="panel__note">{item.note}</p>}
                  {item.wordId && (
                    <Link className="t-link" to={`/word/${encodeURIComponent(item.wordId)}`}>
                      查看词条
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          )}
          {detail.synonym.contrasts.length > 0 && (
            <div className="entry-syn__contrasts">
              {detail.synonym.contrasts.map((item, index) => (
                <div key={index} className="entry-syn__contrast">
                  <p className="entry-syn__word">{item.a} / {item.b}</p>
                  <p className="panel__note">可用：{item.can || '—'}</p>
                  <p className="panel__note">不可用：{item.cannot || '—'}</p>
                </div>
              ))}
            </div>
          )}
          {detail.synonym.examples.length > 0 && (
            <ul className="entry-syn__examples">
              {detail.synonym.examples.map((item, index) => (
                <li key={index}>
                  {item.text}
                  {item.trans ? `（${item.trans}）` : ''}
                </li>
              ))}
            </ul>
          )}
          {detail.synonym.pitfalls.length > 0 && (
            <ul className="notes">
              {detail.synonym.pitfalls.map((item, index) => <li key={index}>{item}</li>)}
            </ul>
          )}
        </section>
      )}

      {detail.relations.length > 0 && (
        <section className="panel">
          <SectionTitle>关联词</SectionTitle>
          {detail.relations.map((group) => (
            <div key={group.id} className="entry-relation">
              <p className="entry-relation__label">{group.label}</p>
              <div className="entry-relation__items">
                {group.items.map((item) =>
                  item.entryId ? (
                    <Link
                      key={`${group.id}-${item.entryId}-${item.label}`}
                      className="badge"
                      to={`/word/${encodeURIComponent(item.entryId)}`}
                    >
                      {item.label}
                    </Link>
                  ) : (
                    <span key={`${group.id}-${item.label}`} className="badge">{item.label}</span>
                  )
                )}
              </div>
            </div>
          ))}
        </section>
      )}

      {detail.readings.length > 1 && (
        <section className="panel">
          <SectionTitle>读音</SectionTitle>
          <div className="entry-readings">
            {detail.readings.map((reading) => (
              <span key={reading.kana} className="badge">
                {reading.kana}
                {reading.romaji ? ` · ${reading.romaji}` : ''}
              </span>
            ))}
          </div>
        </section>
      )}

        </div>

        <aside className="entry-layout__side">
      <section className="panel">
        <SectionTitle>掌握度</SectionTitle>
        <Meter
          value={progress.mastery}
          max={100}
          tone="mint"
          label={`掌握度 ${progress.mastery}% · 连续正确 ${progress.streak}`}
        />
        <div className="entry-stats">
          <div><span>状态</span><strong>{STATE_LABEL[progress.state] || progress.state}</strong></div>
          <div><span>正式答题</span><strong>{progress.formalCorrect} / {progress.formalAttempts}</strong></div>
          <div><span>通知答题</span><strong>{progress.notifCorrect} / {progress.notifAttempts}</strong></div>
          <div><span>复习间隔</span><strong>{progress.intervalDays} 天</strong></div>
          <div><span>下次复习</span><strong>{fmtTime(progress.dueAt)}</strong></div>
        </div>

        <p className="entry-rate__label">主观评级</p>
        <ChipGroup
          options={RATINGS}
          value={String(progress.subjective)}
          onChange={rate}
          ariaLabel="主观评级"
        />
      </section>

      <section className="panel panel--muted">
        <SectionTitle>词条信息</SectionTitle>
        <MetaRow items={detail.info.map((item) => ({ label: item.label, value: item.value }))} />
      </section>

      {progress.hidden && (
        <div className="notice notice--warn">
          该词已隐藏：不会出现在正式学习、复习与通知抽查中，学习记录仍保留。
        </div>
      )}

      <div className="entry-actions">
        <Button size="sm" variant="ghost" onClick={toggleStar} loading={busy === 'star'}>
          {progress.starred ? '取消重点' : '标记重点'}
        </Button>
        <Button size="sm" variant="ghost" onClick={toggleHidden} loading={busy === 'hide'}>
          {progress.hidden ? '恢复显示' : '不再显示'}
        </Button>
      </div>
        </aside>
      </div>
    </>
  );
}

export function WordDetailPage() {
  const { wordId = '' } = useParams<{ wordId: string }>();

  return (
    <PageShell
      skeleton="S1"
      head={
        <PageHead
          back={<BackButton label="返回" />}
          title="词条"
        />
      }
    >
      <WordDetail key={wordId} wordId={wordId} />
    </PageShell>
  );
}
