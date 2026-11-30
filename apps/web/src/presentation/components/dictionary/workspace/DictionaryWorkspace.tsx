import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { useServices } from '../../../../app/ServicesProvider';
import type { DictionaryCandidate } from '../../../../application/contracts/dictionary';
import type { LibraryDictCard } from '../../../../application/contracts/library';
import { lookupProperNoun } from '../../../../features/local-translation';
import type {
  LocalWord,
  TranslationConfidence,
  TranslationLang
} from '../../../../features/local-translation';
import { useProgressiveSearch } from '../../../hooks/useProgressiveSearch';
import { useToast } from '../../overlays/OverlayHost';
import {
  useDictionaryWorkspace,
  type ShelfStatus,
  type WorkspacePage
} from './DictionaryWorkspaceProvider';
import { WORKSPACE_MOTION, WORKSPACE_MOTION_VARS } from './workspaceMotion';
import './workspace.css';

interface LangChoice {
  id: string;
  label: string;
  tone: 'auto' | 'ja' | 'en' | 'placeholder';
  interactive: boolean;
  /** Sketch 卡片几何：语言条内绝对定位，宽度不完全等分。 */
  x: number;
  width: number;
  /** 后期扩展槽位：保留配色与结构模板，但当前不渲染。 */
  hidden?: boolean;
}

/* Sketch「辞书查询/更换」语言条：日语 0×170、英语 170×170，其余留白。 */
const DICT_LANGS: LangChoice[] = [
  { id: 'ja', label: '日语', tone: 'ja', interactive: true, x: 0, width: 170 },
  { id: 'en', label: '英语', tone: 'en', interactive: true, x: 170, width: 170 }
];

/* Sketch「查词/翻译/AI联网查询」语言条：智能识别 0×180、日语 180×170、英语 350×170。 */
const TRANSLATE_LANGS: LangChoice[] = [
  { id: 'auto', label: '智能识别', tone: 'auto', interactive: true, x: 0, width: 180 },
  { id: 'ja', label: '日语', tone: 'ja', interactive: true, x: 180, width: 170 },
  { id: 'en', label: '英语', tone: 'en', interactive: true, x: 350, width: 170 }
];

const TAB_STEP = 466;
const TAB_SWITCH_MS = WORKSPACE_MOTION.page;

/* 辞书列表色相：仅用于释义卡等局部装饰；辞书卡本身严格按 Sketch 三套色板取色。 */
const DICT_HUES: Record<string, number> = {
  'jlpt-n5': 196,
  'jlpt-n4': 176,
  'jlpt-n3': 156,
  'jlpt-n2': 356,
  'jlpt-n1': 216,
  'ja-unrated': 201,
  'ja-biz': 207,
  'ja-trade': 213,
  'ja-travel': 219,
  'ja-food': 225,
  'ja-work': 231,
  'ja-daily': 237,
  'ja-shop': 243,
  'ja-transit': 249,
  'ja-it': 255,
  'ja-acad': 261,
  'kb-ja': 192,
  'cefr-a1': 268,
  'cefr-a2': 274,
  'cefr-b1': 280,
  'cefr-b2': 286,
  'cefr-c1': 292,
  'cefr-c2': 298,
  'en-unrated': 247,
  'kb-en': 241,
  gk: 18,
  cet4: 24,
  cet6: 30,
  tem4: 36,
  tem8: 42,
  ky: 48,
  ielts: 54,
  toefl: 60
};

function hashId(id: string): number {
  let hash = 0;
  for (let index = 0; index < id.length; index += 1) {
    hash = (hash * 31 + id.charCodeAt(index)) % 997;
  }
  return hash;
}

function dictHue(id: string): number {
  if (!id) return 210;
  const fixed = DICT_HUES[id];
  if (fixed !== undefined) return fixed;
  return 200 + (hashId(id) % 11) * 5;
}

type DictTone = 'blue' | 'red' | 'green';

/** Sketch 只提供三套平面色板：N1 蓝、N2 红，其余分级统一绿。 */
function dictTone(id: string): DictTone {
  if (id === 'jlpt-n1') return 'blue';
  if (id === 'jlpt-n2') return 'red';
  return 'green';
}

function clampRate(rate: number): number {
  if (!Number.isFinite(rate)) return 0;
  return Math.min(100, Math.max(0, Math.round(rate)));
}

/* 语言条：卡片几何严格按 Sketch（辞书页 0/170/340×180，翻译页 0/180/350/520）。 */
function LangStrip({
  choices,
  selected,
  onSelect,
  ariaLabel,
  variant
}: {
  choices: LangChoice[];
  selected: string;
  onSelect?: (id: string) => void;
  ariaLabel: string;
  variant: 'translate' | 'dictionary';
}) {
  const visible = choices.filter((choice) => !choice.hidden);
  const active = visible.find((choice) => choice.id === selected);
  return (
    <div
      className={`dt-ws__lang-strip dt-ws__lang-strip--${variant}`}
      role="group"
      aria-label={ariaLabel}
    >
      {visible.map((choice) => {
        const isActive = choice.id === selected;
        const className = `dt-ws__lang-card dt-ws__lang-card--${choice.tone}${
          isActive ? ' is-active' : ''
        }`;
        const style = {
          '--lang-x': `${choice.x}px`,
          '--lang-width': `${choice.width}px`
        } as CSSProperties;
        if (!choice.interactive || !onSelect) {
          return (
            <span key={choice.id} className={className} style={style} aria-disabled="true">
              {choice.label}
            </span>
          );
        }
        return (
          <button
            key={choice.id}
            type="button"
            className={className}
            style={style}
            aria-pressed={isActive}
            onClick={() => onSelect(choice.id)}
          >
            {choice.label}
          </button>
        );
      })}
      {active && (
        <span
          className="dt-ws__lang-ink"
          data-tone={active.tone}
          aria-hidden="true"
          style={
            {
              width: `${active.width}px`,
              transform: `translateX(${active.x}px)`
            } as CSSProperties
          }
        />
      )}
    </div>
  );
}

function DictCard({
  dict,
  learning,
  index,
  switching,
  onSwitch,
  onOpen
}: {
  dict: LibraryDictCard;
  learning: boolean;
  index: number;
  switching: boolean;
  onSwitch: () => void;
  onOpen: () => void;
}) {
  return (
    <li
      className="dt-dcard"
      data-dict-id={dict.id}
      data-tone={dictTone(dict.id)}
      data-learning={learning ? 'true' : 'false'}
      style={{ '--dt-dcard-index': index } as CSSProperties}
    >
      <span className="dt-dcard__tag" aria-hidden="true" />
      <div className="dt-dcard__name">
        <span className="dt-dcard__name-plate" aria-hidden="true" />
        <span className="dt-dcard__name-text">{dict.name}</span>
        <Link
          className="dt-dcard__open"
          to={`/dictionary/${encodeURIComponent(dict.id)}`}
          onClick={onOpen}
        >
          查看词表
        </Link>
      </div>
      <div className="dt-dcard__grade">
        <span className="dt-dcard__grade-plate" aria-hidden="true" />
        <span className="dt-dcard__grade-label">分级</span>
        <span className="dt-dcard__grade-value">{dict.level || '—'}</span>
      </div>
      <div className="dt-dcard__progress">
        <span className="dt-dcard__progress-label">学习进度</span>
        <span className="dt-dcard__progress-pct">{clampRate(dict.rate)}%</span>
        <span className="dt-dcard__progress-track">
          <i style={{ width: `${clampRate(dict.rate)}%` }} />
        </span>
      </div>
      <div className="dt-dcard__count">
        <span className="dt-dcard__count-label">总单词数</span>
        <span className="dt-dcard__count-value">{dict.total}</span>
        <span className="dt-dcard__count-unit">词</span>
      </div>
      {learning ? (
        <span className="dt-dcard__learning">学习中</span>
      ) : (
        <button
          className="dt-dcard__switch"
          type="button"
          disabled={switching}
          aria-label={`将《${dict.name}》设为学习辞书`}
          onClick={onSwitch}
        >
          {switching ? '切换中…' : '更换辞书'}
        </button>
      )}
    </li>
  );
}

const LEGEND: Array<{ confidence: TranslationConfidence; label: string }> = [
  { confidence: 'high', label: '符合' },
  { confidence: 'medium', label: '可能符合' },
  { confidence: 'low', label: '低度符合' }
];

function WordCard({ word, index }: { word: LocalWord; index: number }) {
  const kana = word.kana || word.headword;
  const fitsRomaji =
    Boolean(word.romaji) && kana.length * 20 + 9 + word.romaji.length * 12 <= 145;
  const reading = fitsRomaji ? `${kana} · ${word.romaji}` : kana;
  return (
    <li
      className="dt-word"
      data-confidence={word.confidence}
      data-dict-id={word.dictId || ''}
      style={
        {
          '--dt-word-index': index,
          '--dict-hue': dictHue(word.dictId || '')
        } as CSSProperties
      }
    >
      <span className="dt-word__bar" aria-hidden="true" />
      <span className="dt-word__reading">{reading}</span>
      <span className="dt-word__source dt-word__source--local">来源：本地</span>
      <span className="dt-word__head">{word.headword}</span>
      <span className="dt-word__rule" aria-hidden="true" />
      <span className="dt-word__def">{word.definition || '—'}</span>
      <span className="dt-word__pos">{word.pos}</span>
    </li>
  );
}

/** 联网候选：与本地词条共用词卡版式——标题占词头位、来源网站占读音位、介绍占释义位。 */
function CandidateCard({
  candidate,
  index,
  state,
  onImport
}: {
  candidate: DictionaryCandidate;
  index: number;
  state: 'idle' | 'importing' | 'joined';
  onImport: (candidate: DictionaryCandidate) => void;
}) {
  const summary = candidate.summary || candidate.subtitle || '';
  return (
    <li
      className="dt-word dt-word--cand"
      style={
        {
          '--dt-word-index': index,
          '--dict-hue': dictHue(candidate.provider || candidate.id)
        } as CSSProperties
      }
    >
      <span className="dt-word__bar" aria-hidden="true" />
      <span className="dt-word__reading">{candidate.provider || '联网'}</span>
      <span className="dt-word__head">
        {candidate.url ? (
          <a
            className="dt-word__head-link"
            href={candidate.url}
            target="_blank"
            rel="noreferrer"
            title="打开原文链接"
          >
            {candidate.title}
          </a>
        ) : (
          candidate.title
        )}
      </span>
      <button
        type="button"
        className="dt-word__source dt-word__import"
        disabled={state !== 'idle'}
        aria-label={
          state === 'joined'
            ? '来源：网络，已加入本地词库'
            : state === 'importing'
              ? '来源：网络，正在导入'
              : '来源：网络，点击导入到本地词库'
        }
        title={state === 'idle' ? '点击导入到本地词库' : undefined}
        onClick={() => onImport(candidate)}
      >
        {state === 'joined' ? '已加入' : state === 'importing' ? '导入中' : '来源：网络'}
      </button>
      <span className="dt-word__rule" aria-hidden="true" />
      <span className="dt-word__def">{summary || '—'}</span>
    </li>
  );
}

function TranslatePane() {
  const {
    translationInput,
    setTranslationInput,
    translation,
    translationLang,
    retryTranslation
  } = useDictionaryWorkspace();
  const { status, result, error } = translation;
  const { services } = useServices();
  /* 搜索与本地翻译共用输入：显式英语、或纯拉丁输入走英语辞书，其余走日语辞书。 */
  const latinOnly = /[a-zA-Z]/.test(translationInput) && !/[\u3040-\u30ff\u4e00-\u9fff]/.test(translationInput);
  const searchLang =
    translationLang === 'en' || (translationLang === 'auto' && latinOnly) ? 'en' : 'ja';
  /* 完整命中专有名词时结果已在本地确定，不再发起联网检索，避免混入同形普通词候选。 */
  const properNoun = lookupProperNoun(translationInput);
  const preview = useProgressiveSearch(properNoun ? '' : translationInput, searchLang);
  const [imported, setImported] = useState<Record<string, string>>({});
  const [importingId, setImportingId] = useState('');

  const candidates = preview.onlineCandidates.length
    ? preview.onlineCandidates
    : preview.cacheCandidates;
  /* 本地已有完整命中或专名精确命中时，候选不抢完整结果的位置。 */
  const visibleCandidates =
    properNoun || preview.hasFullMatch ? [] : candidates.slice(0, 6);
  /* 联网检索静默进行：候选与本地词条同处一条结果流，不单独成栏、不显示检索进度。 */
  const words = status === 'ready' && result ? result.words : [];
  const listed = words.length + visibleCandidates.length > 0;

  async function importCandidate(candidate: DictionaryCandidate) {
    if (!services.dictionary.importCandidate || importingId) return;
    setImportingId(candidate.id);
    try {
      const response = await services.dictionary.importCandidate(candidate);
      if (response.success && (response.data.ok || response.data.reason === 'duplicate')) {
        setImported((prev) => ({ ...prev, [candidate.id]: response.data.entryId }));
      }
    } finally {
      setImportingId('');
    }
  }

  return (
    <>
      <div className="dt-ws__translate">
        <div className="dt-ws__translate-col">
          <span className="dt-ws__translate-label">翻译输入</span>
          <textarea
            className="dt-ws__textarea"
            value={translationInput}
            onChange={(event) => setTranslationInput(event.target.value)}
            placeholder="点此输入文本"
            aria-label="输入待翻译文本"
            spellCheck={false}
          />
        </div>
        <div className="dt-ws__translate-col">
          <span className="dt-ws__translate-label">翻译结果</span>
          <div className="dt-ws__translation" aria-live="polite">
            {status === 'ready' && result ? (
              <div
                className="dt-ws__translation-body"
                key={`${result.text}|${result.kind}|${result.note ?? ''}`}
              >
                <p className={`dt-ws__translation-text${result.kind === 'none' ? ' is-empty' : ''}`}>
                  {result.text}
                </p>
                {result.note && <span className="dt-ws__translation-note">{result.note}</span>}
              </div>
            ) : (
              <p className="dt-ws__translation-hint">
                {status === 'loading'
                  ? '正在翻译…'
                  : status === 'error'
                    ? error || '翻译失败'
                    : '此处显示翻译'}
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="dt-ws__results" aria-live="polite">
        {listed && (
          <ul className="dt-ws__words" key={`${result?.query ?? ''}-${result?.lang ?? ''}`}>
            {words.map((word, index) => (
              <WordCard key={word.id} word={word} index={index} />
            ))}
            {visibleCandidates.map((candidate, index) => (
              <CandidateCard
                key={candidate.id}
                candidate={candidate}
                index={words.length + index}
                state={
                  imported[candidate.id]
                    ? 'joined'
                    : importingId === candidate.id
                      ? 'importing'
                      : 'idle'
                }
                onImport={importCandidate}
              />
            ))}
          </ul>
        )}
        {status === 'ready' && result && words.length === 0 && !visibleCandidates.length && (
          <p className="dt-ws__results-hint">本地辞书未找到相关词条</p>
        )}
        {status === 'loading' && <p className="dt-ws__results-hint">正在本地检索…</p>}
        {status === 'error' && (
          <div className="dt-ws__results-error">
            <p>{error || '本地翻译失败'}</p>
            <button type="button" className="dt-ws__retry" onClick={retryTranslation}>
              重试
            </button>
          </div>
        )}
      </div>

      <div className="dt-ws__legend" role="list" aria-label="检索置信度图例">
        {LEGEND.map((item) => (
          <span key={item.confidence} className="dt-ws__legend-item" data-confidence={item.confidence} role="listitem">
            <i aria-hidden="true" />
            <b>{item.label}</b>
          </span>
        ))}
      </div>
    </>
  );
}

const SHELF_STATUS_TEXT: Record<Exclude<ShelfStatus, 'idle' | 'ready'>, string> = {
  loading: '正在读取辞书…',
  error: '辞书读取失败'
};

function DictionaryPane() {
  const {
    dicts,
    learningDictId,
    changingDictId,
    shelfStatus,
    shelfError,
    retryShelf,
    changeDict,
    closeWorkspace
  } = useDictionaryWorkspace();
  const toast = useToast();

  const ordered = useMemo(() => {
    if (!learningDictId) return dicts;
    const index = dicts.findIndex((dict) => dict.id === learningDictId);
    if (index <= 0) return dicts;
    return [dicts[index], ...dicts.slice(0, index), ...dicts.slice(index + 1)];
  }, [dicts, learningDictId]);

  /* 辞书排序 FLIP：选中辞书上移到顶部，其余辞书保持原顺序整体平滑下移。
     缓动与主导航选中标识一致（480ms 加速度曲线），不使用弹性回弹。 */
  const shelfListRef = useRef<HTMLUListElement>(null);
  const shelfTopsRef = useRef(new Map<string, number>());

  useLayoutEffect(() => {
    const list = shelfListRef.current;
    if (!list) return;
    const nodes = Array.from(list.querySelectorAll<HTMLElement>('[data-dict-id]'));
    const nextTops = new Map<string, number>();
    for (const node of nodes) {
      const id = node.dataset.dictId;
      if (!id) continue;
      const top = node.offsetTop;
      nextTops.set(id, top);
      const previous = shelfTopsRef.current.get(id);
      if (previous === undefined || Math.abs(previous - top) < 0.5) continue;
      node
        .getAnimations()
        .filter((animation) => animation.id === 'dict-sort-flip')
        .forEach((animation) => animation.cancel());
      node.animate(
        [
          { transform: `translateY(${previous - top}px)` },
          { transform: 'translateY(0px)' }
        ],
        {
          id: 'dict-sort-flip',
          duration: 480,
          easing: 'cubic-bezier(0.65, 0, 0.35, 1)',
          fill: 'none'
        }
      );
    }
    shelfTopsRef.current = nextTops;
  }, [ordered]);

  const handleSwitch = async (dict: LibraryDictCard) => {
    if (changingDictId) return;
    const result = await changeDict(dict.id);
    if (result.ok) toast(`已将《${dict.name}》设为学习辞书`);
    else toast(result.error, 'error');
  };

  return (
    <div className="dt-ws__shelf">
      {shelfStatus === 'ready' && ordered.length > 0 && (
        <ul className="dt-ws__shelf-list" ref={shelfListRef}>
          {ordered.map((dict, index) => (
            <DictCard
              key={dict.id}
              dict={dict}
              learning={dict.id === learningDictId}
              index={index}
              switching={changingDictId === dict.id}
              onSwitch={() => void handleSwitch(dict)}
              onOpen={closeWorkspace}
            />
          ))}
        </ul>
      )}
      {shelfStatus === 'ready' && ordered.length === 0 && (
        <p className="dt-ws__hint">该语言下暂无辞书</p>
      )}
      {(shelfStatus === 'loading' || shelfStatus === 'error') && (
        <div className="dt-ws__hint-block">
          <p className="dt-ws__hint">{SHELF_STATUS_TEXT[shelfStatus]}</p>
          {shelfStatus === 'error' && (
            <>
              {shelfError && <p className="dt-ws__hint dt-ws__hint--error">{shelfError}</p>}
              <button className="dt-ws__retry" type="button" onClick={retryShelf}>
                重试
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

const TABS: Array<{ page: WorkspacePage; label: string }> = [
  { page: 'translate', label: '查词/翻译/AI联网查询' },
  { page: 'dictionary', label: '辞书查询/更换' }
];

/* 两个功能页常驻挂载，切换时只改 class，避免重挂导致画面闪烁与入场动画重播。 */
const PANE_ORDER: WorkspacePage[] = ['translate', 'dictionary'];

/** 辞书工作区：悬浮在内容区之上的 1100×1080 面板，白色内容列固定在 x=209。 */
export function DictionaryWorkspace() {
  const {
    open,
    present,
    page,
    lang,
    translationLang,
    setPage,
    closeWorkspace,
    selectLang,
    setTranslationLang
  } = useDictionaryWorkspace();
  const rootRef = useRef<HTMLDivElement>(null);

  /* 关闭后移出可交互与可聚焦范围，但不销毁节点（保证下次展开可播放过渡）。 */
  useEffect(() => {
    const node = rootRef.current;
    if (!node) return;
    node.inert = !present;
  }, [present]);

  /* 点击导航栏、聊天窗与辞书面板以外的区域关闭；辞书 / AI 导航按钮由各自切换，不在此处关闭。 */
  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest('.dt-ws')) return;
      if (target.closest('[data-chat-window]')) return;
      if (target.closest('[data-rail-id="dict"]')) return;
      if (target.closest('[data-rail-id="ai"]')) return;
      closeWorkspace();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [open, closeWorkspace]);

  const activeIndex = page === 'translate' ? 0 : 1;

  /* 列表入场只在面板展开后的首次呈现播放：播放完毕即撤掉动画标记。
     否则换辞书重排列表时 React 会移动 DOM 节点，Chromium 会把已播完的
     CSS 入场动画重新拉回起点，整列卡片瞬间消失，看起来像「整页刷新」。 */
  const [reveal, setReveal] = useState(false);
  useLayoutEffect(() => {
    if (!open) {
      setReveal(false);
      return undefined;
    }
    setReveal(true);
    const timer = window.setTimeout(() => setReveal(false), 1200);
    return () => window.clearTimeout(timer);
  }, [open]);

  /* 页面切换：离场页保留到动画结束，入场页与 tab 指示条同频（480ms）进退。
   * 用 layoutEffect 在浏览器绘制前落地离场态，避免出现「旧页已卸载、新页未就位」的空帧闪烁；
   * 两个 pane 常驻挂载，仅切换 class，避免重挂导致的内容闪烁与入场动画重播。 */
  const [leaving, setLeaving] = useState<{ page: WorkspacePage; dir: 1 | -1 } | null>(null);
  const previousPageRef = useRef(page);
  useLayoutEffect(() => {
    if (previousPageRef.current === page) return undefined;
    const dir: 1 | -1 = page === 'dictionary' ? 1 : -1;
    setLeaving({ page: previousPageRef.current, dir });
    previousPageRef.current = page;
    const timer = window.setTimeout(() => setLeaving(null), TAB_SWITCH_MS);
    return () => window.clearTimeout(timer);
  }, [page]);

  const direction = leaving?.dir ?? (page === 'dictionary' ? 1 : -1);
  const renderPane = (target: WorkspacePage) =>
    target === 'translate' ? <TranslatePane /> : <DictionaryPane />;
  const renderLang = (target: WorkspacePage) =>
    target === 'translate' ? (
      <LangStrip
        choices={TRANSLATE_LANGS}
        selected={translationLang}
        onSelect={(id) => setTranslationLang(id as TranslationLang)}
        ariaLabel="翻译语言"
        variant="translate"
      />
    ) : (
      <LangStrip
        choices={DICT_LANGS}
        selected={lang ?? 'ja'}
        onSelect={selectLang}
        ariaLabel="选择学习语言"
        variant="dictionary"
      />
    );

  return (
    <section
      ref={rootRef}
      className="dt-ws"
      data-open={open ? 'true' : 'false'}
      data-reveal={reveal ? 'true' : 'false'}
      style={WORKSPACE_MOTION_VARS}
      aria-label="辞书工作区"
      aria-hidden={!open}
    >
      <div className="dt-ws__board">
        <div className="dt-ws__surface" aria-hidden="true">
          <span className="dt-ws__band dt-ws__band--mint" />
          <span className="dt-ws__band dt-ws__band--lime" />
        </div>
        <div className="dt-ws__inner">
          <div className="dt-ws__layer dt-ws__layer--tabs">
            <div className="dt-ws__tabs" role="tablist" aria-label="辞书功能切换" data-page={page}>
              {TABS.map((tab) => (
                <button
                  key={tab.page}
                  type="button"
                  role="tab"
                  data-tab={tab.page}
                  aria-selected={page === tab.page}
                  className={`dt-ws__tab${page === tab.page ? ' is-active' : ''}`}
                  onClick={() => setPage(tab.page)}
                >
                  {tab.label}
                </button>
              ))}
              <span className="dt-ws__tab-line" data-tab="translate" aria-hidden="true" />
              <span className="dt-ws__tab-line" data-tab="dictionary" aria-hidden="true" />
              <span
                className="dt-ws__tab-ink"
                aria-hidden="true"
                style={{ transform: `translateX(${activeIndex * TAB_STEP}px)` }}
              />
            </div>
          </div>
          <div className="dt-ws__layer dt-ws__layer--lang">
            {PANE_ORDER.map((target) => {
              const state =
                page === target ? 'is-active' : leaving?.page === target ? 'is-leaving' : 'is-hidden';
              return (
                <div
                  key={target}
                  className={`dt-ws__lang-swap ${state}`}
                  data-dir={direction}
                  aria-hidden={page !== target}
                >
                  {renderLang(target)}
                </div>
              );
            })}
          </div>
          <div className="dt-ws__layer dt-ws__layer--page">
            <div className="dt-ws__page" data-dir={direction}>
              {PANE_ORDER.map((target) => {
                const state =
                  page === target ? 'is-active' : leaving?.page === target ? 'is-leaving' : 'is-hidden';
                return (
                  <div
                    key={target}
                    className={`dt-ws__pane ${state}`}
                    data-page={target}
                    aria-hidden={page !== target}
                  >
                    {renderPane(target)}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
