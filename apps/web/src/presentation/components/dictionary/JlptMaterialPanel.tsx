/* JLPT 素材：并入对应等级（N1–N5）辞书，按语法、来源与专项练习分区展示。
 * 数据仍来自已采集的公开样题派生事实，不展示题干原文。
 */

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { judgePracticeAnswer, summarizePractice } from '@tapin/core/exam';
import { useServices } from '../../../app/ServicesProvider';
import { unwrap } from '../../../shared/api';
import type {
  ExamGrammarList,
  ExamOverview,
  ExamPracticeQuestion,
  ExamPracticeSet,
  ExamSourceList
} from '../../../application/contracts/exam';
import { PageState } from '../PageState';
import { AnswerOption, type AnswerOptionState } from '../session/SessionParts';
import {
  Button,
  ChipGroup,
  EmptyState,
  SectionTitle,
  cx
} from '../ui/primitives';
import { useAsync } from '../../hooks/useAsync';

type MaterialTab = 'overview' | 'grammar' | 'sources' | 'practice';

const TAB_OPTIONS = [
  { id: 'overview', label: '概览' },
  { id: 'grammar', label: '语法' },
  { id: 'sources', label: '来源' },
  { id: 'practice', label: '专项练习' }
];

function OverviewSection({ level }: { level: string }) {
  const { services } = useServices();
  const { state, reload } = useAsync(async () => unwrap(await services.exam.overview()));

  return (
    <PageState state={state} onRetry={reload} loadingText="正在读取 JLPT 素材概览…">
      {(data: ExamOverview) => {
        const row = data.levels.find((item) => item.level === level);
        if (!row) {
          return <EmptyState title="暂无该等级素材" hint="已采集资料中没有对应等级的记录。" />;
        }
        return (
          <>
            <div className="t-chips">
              <span className="badge">资料 {row.materials}</span>
              <span className="badge">关联题目 {row.questions}</span>
              <span className="badge">关联词条 {row.words}</span>
              <span className="badge">语法 {row.grammar}</span>
            </div>
            <p className="stat-note">
              语料版本 {data.version} · 当前可用关联词条 {data.loadedWords} 条
            </p>
            <p className="stat-note">
              来源：{data.policy.sourceLicense} · {data.policy.usage}
            </p>
            <p className="stat-note">{data.disclaimer}</p>
          </>
        );
      }}
    </PageState>
  );
}

function GrammarSection({ level }: { level: string }) {
  const { services } = useServices();
  const { state, reload } = useAsync(async () => unwrap(await services.exam.grammar(level)));

  return (
    <PageState state={state} onRetry={reload} loadingText="正在读取语法素材…">
      {(data: ExamGrammarList) =>
        data.rows.length === 0 ? (
          <EmptyState title="暂无语法素材" hint="该等级还没有从真题中抽取到语法点。" />
        ) : (
          <>
            <p className="panel__note">
              已关联 {data.linked} 条 · 待审核 {data.candidates} 条
            </p>
            <ul className="lib-word-list">
              {data.rows.map((row) => (
                <li key={row.id}>
                  <div className="lib-word">
                    <span className="lib-word__main">
                      <span className="lib-word__top">
                        <span className="lib-word__spelling">{row.name}</span>
                        <span className="badge">{row.level || level}</span>
                      </span>
                      <span className="lib-word__reading">
                        {row.typeLabels.length > 0 ? row.typeLabels.join(' · ') : '未标注题型'}
                      </span>
                    </span>
                    <span className="lib-word__tags">
                      <span
                        className={cx(
                          'badge',
                          row.status === 'linked' ? 'badge--brand' : 'badge--warn'
                        )}
                      >
                        {row.status === 'linked' ? '已关联' : '待审核'}
                      </span>
                      <span className="badge">出现 {row.count}</span>
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )
      }
    </PageState>
  );
}

function SourcesSection({ level }: { level: string }) {
  const { services } = useServices();
  const { state, reload } = useAsync(async () => unwrap(await services.exam.sources(level)));

  return (
    <PageState state={state} onRetry={reload} loadingText="正在读取来源素材…">
      {(data: ExamSourceList) =>
        data.rows.length === 0 ? (
          <EmptyState title="暂无来源素材" hint="该等级还没有登记公开样题来源。" />
        ) : (
          <>
            <p className="panel__note">
              已解析 {data.parsed} 份 · 需 OCR {data.needsOcr} 份 · 仅参考 {data.reference} 份
            </p>
            <ul className="lib-word-list">
              {data.rows.map((row) => (
                <li key={row.id}>
                  <div className="lib-word">
                    <span className="lib-word__main">
                      <span className="lib-word__top">
                        <span className="lib-word__spelling">{row.name}</span>
                        <span className="badge">{row.level || level}</span>
                      </span>
                      <span className="lib-word__reading">
                        {[row.year ? String(row.year) : '', row.section].filter(Boolean).join(' · ') ||
                          '未标注出处'}
                      </span>
                    </span>
                    <span className="lib-word__tags">
                      <span className="badge">{row.statusLabel || row.status}</span>
                      <span className="badge">
                        {row.answered}/{row.questions} 题
                      </span>
                    </span>
                  </div>
                </li>
              ))}
            </ul>
            <p className="stat-note">
              仅展示来源元数据与许可说明，题干、选项及原文不进入本地库。
            </p>
          </>
        )
      }
    </PageState>
  );
}

function PracticeSection({ level }: { level: string }) {
  const { services } = useServices();
  const [set, setSet] = useState<ExamPracticeSet | null>(null);
  const [index, setIndex] = useState(0);
  const [choice, setChoice] = useState('');
  const [feedback, setFeedback] = useState<boolean | null>(null);
  const [results, setResults] = useState<boolean[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const start = async () => {
    setBusy(true);
    setError('');
    try {
      const next = unwrap(await services.exam.practice({ level, limit: 10 }));
      setSet(next);
      setIndex(0);
      setChoice('');
      setFeedback(null);
      setResults([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    setSet(null);
    setIndex(0);
    setChoice('');
    setFeedback(null);
    setResults([]);
    setError('');
  };

  const answer = (question: ExamPracticeQuestion, optionId: string) => {
    if (feedback !== null || busy) return;
    const correct = judgePracticeAnswer(question, optionId);
    setChoice(optionId);
    setFeedback(correct);
    setResults((list) => list.concat(correct));
  };

  const advance = () => {
    if (!set) return;
    setIndex((value) => value + 1);
    setChoice('');
    setFeedback(null);
  };

  const summary = set && index >= set.questions.length ? summarizePractice(results) : null;
  const question = set && summary === null ? set.questions[index] : null;

  if (!set) {
    return (
      <div>
        <p className="panel__note">
          从该等级已采集的高频词中抽题，只用于专项练习，不写入正式掌握度与复习排期。
        </p>
        <div className="t-chips">
          <Button variant="primary" loading={busy} onClick={() => void start()}>
            开始专项练习
          </Button>
        </div>
        {error ? <p className="ai-notice">{error}</p> : null}
      </div>
    );
  }

  if (question) {
    const answerText =
      question.options.find((item) => item.id === question.answerId)?.text || '';
    return (
      <div>
        <div className="quiz-head">
          <p className="quiz-head__progress">
            第 {index + 1} / {set.questions.length} 题
          </p>
          <span className="badge">{question.typeLabel}</span>
        </div>
        <p className="quiz__prompt-sub">
          {question.level || 'JLPT'} · {set.levelLabel}
        </p>
        <p className="quiz__prompt" data-kind="text">
          {question.prompt}
        </p>
        {question.promptSub ? <p className="quiz__prompt-sub">{question.promptSub}</p> : null}
        {question.question ? <p className="stat-note">{question.question}</p> : null}
        <ul className="quiz__options" key={question.id}>
          {question.options.map((option, optionIndex) => {
            let state: AnswerOptionState = 'idle';
            if (feedback !== null) {
              if (option.id === question.answerId) state = 'correct';
              else if (option.id === choice) state = 'wrong';
              else state = 'dim';
            }
            return (
              <AnswerOption
                key={`${question.id}-${option.id}`}
                option={option}
                index={optionIndex}
                state={state}
                disabled={feedback !== null}
                onSelect={(optionId) => answer(question, optionId)}
              />
            );
          })}
        </ul>
        {feedback !== null ? (
          <div>
            <div className={cx('notif-feedback', feedback ? 'is-ok' : 'is-bad')}>
              <p>{feedback ? '回答正确' : `回答错误，正确答案：${answerText}`}</p>
            </div>
            <p className="stat-note">
              词条 {question.spelling}
              {question.kana ? `（${question.kana}）` : ''} ·{' '}
              <Link to={`/word/${question.wordId}`}>查看词条</Link>
            </p>
            <Button variant="primary" onClick={advance}>
              {index + 1 >= set.questions.length ? '查看结果' : '下一题'}
            </Button>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div>
      <SectionTitle>{set.title}结果</SectionTitle>
      <p className="quiz__prompt">
        {summary?.correct ?? 0} / {summary?.total ?? 0}
      </p>
      <p className="stat-note">
        正确率 {summary?.accuracy ?? 0}% · 答错 {summary?.wrong ?? 0} 题
      </p>
      <p className="stat-note">{set.note}</p>
      <div className="t-chips">
        <Button variant="primary" loading={busy} onClick={() => void start()}>
          再练一组
        </Button>
        <Button onClick={reset}>结束练习</Button>
      </div>
    </div>
  );
}

export function JlptMaterialPanel({ level }: { level: string }) {
  const [tab, setTab] = useState<MaterialTab>('overview');

  return (
    <section className="panel lib-jlpt">
      <div className="notif-status__head">
        <h2 className="panel__title">JLPT {level} 素材</h2>
        <span className="panel__note">已采集公开样题 · 随本辞书浏览</span>
      </div>
      <ChipGroup
        ariaLabel="JLPT 素材分区"
        value={tab}
        options={TAB_OPTIONS}
        onChange={(next) => setTab(next as MaterialTab)}
      />
      {tab === 'overview' ? <OverviewSection level={level} /> : null}
      {tab === 'grammar' ? <GrammarSection level={level} /> : null}
      {tab === 'sources' ? <SourcesSection level={level} /> : null}
      {tab === 'practice' ? <PracticeSection level={level} /> : null}
    </section>
  );
}
