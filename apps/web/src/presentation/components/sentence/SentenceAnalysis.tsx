/* 例句解析共享组件。
 * AI 情景训练与学习答题反馈复用同一套逐词点选 / 语法卡片展示口径。
 */

import { useState } from 'react';
import type { ReactNode } from 'react';
import type {
  AiTrainingGrammarCard,
  AiTrainingSegmentView
} from '../../../application/contracts/ai-training';
import type { ReviewSentenceAnalysis } from '../../../application/contracts/review';
import { cx } from '../ui/primitives';

export function SentenceTokens({
  sentence,
  segments,
  selectedIndex,
  onSelect,
  blankIndex = -1,
  placeholder = '＿＿',
  activeIndex = null
}: {
  sentence: string;
  segments: AiTrainingSegmentView[];
  selectedIndex: number | null;
  onSelect: (index: number) => void;
  blankIndex?: number;
  placeholder?: string;
  activeIndex?: number | null;
}) {
  let cursor = 0;
  const nodes = segments.map((segment) => {
    const pieces: ReactNode[] = [];
    if (segment.start > cursor) {
      pieces.push(<span key={`gap-${segment.index}`}>{sentence.slice(cursor, segment.start)}</span>);
    }
    const blank = segment.index === blankIndex;
    const content = blank ? placeholder : segment.surface;
    if (segment.kind === 'punct' || segment.kind === 'space') {
      pieces.push(<span key={`seg-${segment.index}`}>{content}</span>);
    } else {
      pieces.push(
        <button
          key={`seg-${segment.index}`}
          type="button"
          className={cx(
            'ai-token',
            blank && 'is-blank',
            activeIndex === segment.index && 'is-speaking',
            selectedIndex === segment.index && 'is-selected'
          )}
          disabled={blank}
          onClick={() => onSelect(segment.index)}
        >
          {content}
        </button>
      );
    }
    cursor = Math.max(cursor, segment.end);
    return pieces;
  });
  return <>{nodes}</>;
}

export function GrammarCards({
  title,
  cards,
  expanded,
  onToggle,
  emptyText
}: {
  title: string;
  cards: AiTrainingGrammarCard[];
  expanded: string | null;
  onToggle: (key: string) => void;
  emptyText: string;
}) {
  return (
    <section className="panel ai-grammar">
      <div className="ai-grammar__head">
        <h2 className="panel__title">{title}</h2>
        <span className="badge">{cards.length} 张</span>
      </div>
      {cards.length === 0 ? (
        <p className="panel__note">{emptyText}</p>
      ) : (
        <ul className="ai-grammar__list">
          {cards.map((card) => {
            const key = `${title}-${card.id}`;
            const open = expanded === key;
            return (
              <li key={key} className="ai-grammar__item">
                <button
                  type="button"
                  className="ai-grammar__row"
                  aria-expanded={open}
                  onClick={() => onToggle(key)}
                >
                  <span className="ai-grammar__name">{card.name || card.surface || '语法'}</span>
                  {card.surface && card.surface !== card.name ? (
                    <span className="ai-grammar__surface">{card.surface}</span>
                  ) : null}
                  <span className="ai-grammar__meaning">{card.meaning || '—'}</span>
                  <span className="ai-grammar__chevron" aria-hidden="true">
                    {open ? '−' : '+'}
                  </span>
                </button>
                {open ? (
                  <div className="ai-grammar__detail">
                    <p>
                      <span>结构</span>
                      {card.formation || '—'}
                    </p>
                    <p>
                      <span>含义</span>
                      {card.meaning || '—'}
                    </p>
                    {card.role ? (
                      <p>
                        <span>作用</span>
                        {card.role}
                      </p>
                    ) : null}
                    {card.category || card.level ? (
                      <p className="ai-grammar__tags">
                        {card.category ? <em className="badge">{card.category}</em> : null}
                        {card.level ? <em className="badge">{card.level}</em> : null}
                      </p>
                    ) : null}
                    {card.explanation ? <p className="ai-grammar__text">{card.explanation}</p> : null}
                    {card.usage ? <p className="ai-grammar__text">{card.usage}</p> : null}
                    {card.example ? (
                      <p className="ai-grammar__example">
                        {card.example}
                        {card.exampleTranslation ? <em>{card.exampleTranslation}</em> : null}
                      </p>
                    ) : null}
                    {card.similar.length > 0 ? (
                      <p>
                        <span>近义</span>
                        {card.similar.join('、')}
                      </p>
                    ) : null}
                    {card.confusables.length > 0 ? (
                      <p>
                        <span>易混</span>
                        {card.confusables.join('、')}
                      </p>
                    ) : null}
                    {card.mistakes.length > 0 ? (
                      <p>
                        <span>常见错误</span>
                        {card.mistakes.join('；')}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** 答题后的单页解析：整句、整句翻译、点选单词与语法卡片。 */
export function SentenceAnalysisPanel({ analysis }: { analysis: ReviewSentenceAnalysis }) {
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const selected =
    selectedIndex === null ? null : analysis.segments[selectedIndex] ?? null;
  const toggle = (key: string) =>
    setExpanded((current) => (current === key ? null : key));

  return (
    <div className="feedback-analysis">
      <div className="feedback-analysis__head">
        <span className="feedback-analysis__eyebrow">本句解析</span>
        <span className="badge">{analysis.lang === 'ja' ? '日语' : '英语'}</span>
      </div>

      <div className="ai-sentence" lang={analysis.lang}>
        <SentenceTokens
          sentence={analysis.sentence}
          segments={analysis.segments}
          selectedIndex={selectedIndex}
          onSelect={(index) =>
            setSelectedIndex((current) => (current === index ? null : index))
          }
        />
      </div>

      {selected ? (
        <div className="ai-word">
          <div className="ai-word__head">
            <div>
              <strong>{selected.surface}</strong>
              {selected.reading && selected.reading !== selected.surface ? (
                <span className="ai-word__reading">{selected.reading}</span>
              ) : null}
              {selected.pos ? <em className="badge">{selected.pos}</em> : null}
            </div>
            <button
              type="button"
              className="ai-word__close"
              aria-label="关闭词汇详情"
              onClick={() => setSelectedIndex(null)}
            >
              ×
            </button>
          </div>
          {selected.base && selected.base !== selected.surface ? (
            <p className="panel__note">原形：{selected.base}</p>
          ) : null}
          <p className="ai-word__meaning">{selected.meaning || '该词暂未收录释义。'}</p>
          {selected.note ? <p className="panel__note">{selected.note}</p> : null}
        </div>
      ) : (
        <p className="ai-hint">点选例句中的单词，查看读音、词性与释义。</p>
      )}

      <div className="feedback-analysis__translation">
        <span>整句翻译</span>
        <p>{analysis.translation || '本地语料暂无整句翻译。'}</p>
      </div>

      <GrammarCards
        title="本句语法"
        cards={analysis.grammar}
        expanded={expanded}
        onToggle={toggle}
        emptyText={
          analysis.lang === 'ja'
            ? '本句未匹配到语法卡片。'
            : '英语例句暂不提供语法卡片（本地语法库仅覆盖日语）。'
        }
      />
      {analysis.basics.length > 0 ? (
        <GrammarCards
          title="基础结构"
          cards={analysis.basics}
          expanded={expanded}
          onToggle={toggle}
          emptyText=""
        />
      ) : null}
    </div>
  );
}
