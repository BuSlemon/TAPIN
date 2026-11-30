import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from 'react';
import { useServices } from '../../../../app/ServicesProvider';
import { unwrap } from '../../../../shared/api';
import type { LibraryDictCard } from '../../../../application/contracts/library';
import type { LocalTranslationResult, TranslationLang } from '../../../../features/local-translation';
import { createLocalTranslation } from '../../../../infrastructure/local/translation';
import { usePresence } from '../../../motion/runtime';
import { WORKSPACE_MOTION } from './workspaceMotion';

/* 辞书工作区：页面态、数据请求与呈现态分离。
 * - present 只负责退出动画期间保留节点；
 * - 词库请求带序号，旧语言 / 旧请求不得覆盖新结果；
 * - 翻译输入独立保存，切换页面不丢失。 */

export type WorkspacePage = 'translate' | 'dictionary';
export type ShelfStatus = 'idle' | 'loading' | 'ready' | 'error';
export type TranslationStatus = 'idle' | 'loading' | 'ready' | 'error';
export type ChangeDictResult = { ok: true } | { ok: false; error: string };

export interface TranslationViewState {
  status: TranslationStatus;
  result: LocalTranslationResult | null;
  error: string;
}

export interface DictionaryWorkspaceValue {
  open: boolean;
  present: boolean;
  page: WorkspacePage;
  lang: string | null;
  dicts: LibraryDictCard[];
  learningDictId: string;
  changingDictId: string;
  shelfStatus: ShelfStatus;
  shelfError: string;
  translationInput: string;
  translationLang: TranslationLang;
  translation: TranslationViewState;
  openWorkspace: (page?: WorkspacePage) => void;
  closeWorkspace: () => void;
  toggleWorkspace: () => void;
  setPage: (page: WorkspacePage) => void;
  selectLang: (lang: string) => void;
  changeDict: (dictId: string) => Promise<ChangeDictResult>;
  retryShelf: () => void;
  setTranslationInput: (value: string) => void;
  setTranslationLang: (lang: TranslationLang) => void;
  retryTranslation: () => void;
}

const DictionaryWorkspaceContext = createContext<DictionaryWorkspaceValue | null>(null);

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export function DictionaryWorkspaceProvider({ children }: { children: ReactNode }) {
  const { services } = useServices();
  const [open, setOpen] = useState(false);
  const [page, setPageState] = useState<WorkspacePage>('translate');
  const [lang, setLang] = useState<string | null>(null);
  const [dicts, setDicts] = useState<LibraryDictCard[]>([]);
  const [learningDictId, setLearningDictId] = useState('');
  const [changingDictId, setChangingDictId] = useState('');
  const [shelfStatus, setShelfStatus] = useState<ShelfStatus>('idle');
  const [shelfError, setShelfError] = useState('');
  const [translationInput, setTranslationInput] = useState('');
  const [translationLang, setTranslationLang] = useState<TranslationLang>('auto');
  const [translation, setTranslation] = useState<TranslationViewState>({
    status: 'idle',
    result: null,
    error: ''
  });
  const { present } = usePresence(open, WORKSPACE_MOTION.exit);
  const translator = useMemo(() => createLocalTranslation(services), [services]);
  const translationSeqRef = useRef(0);

  /** 请求序号：语言切换 / 重试产生的旧响应直接丢弃。 */
  const seqRef = useRef(0);
  const langRef = useRef<string | null>(null);
  const loadedLangRef = useRef<string | null>(null);
  const loadingRef = useRef(false);
  const changingRef = useRef(false);

  const loadShelf = useCallback(
    async (target: string) => {
      const seq = seqRef.current + 1;
      seqRef.current = seq;
      setShelfStatus('loading');
      setShelfError('');
      try {
        const [dictsResult, planResult] = await Promise.all([
          services.library.dicts(target),
          services.plan.view(target)
        ]);
        if (seq !== seqRef.current) return;
        if (!dictsResult.success) throw new Error(dictsResult.error.message);
        setDicts(dictsResult.data);
        setLearningDictId(planResult.success ? planResult.data.plan.dictId : '');
        loadedLangRef.current = target;
        setShelfStatus('ready');
      } catch (error) {
        if (seq !== seqRef.current) return;
        setShelfStatus('error');
        setShelfError(messageOf(error, '辞书读取失败'));
      }
    },
    [services]
  );

  const ensureLang = useCallback(async (): Promise<string> => {
    if (langRef.current) return langRef.current;
    const result = unwrap(await services.library.activeLang());
    langRef.current = result.lang;
    setLang(result.lang);
    return result.lang;
  }, [services]);

  /* 展开后按需装载当前语言与辞书；同一语言只请求一次。 */
  useEffect(() => {
    if (!open || loadingRef.current) return undefined;
    if (langRef.current && loadedLangRef.current === langRef.current) return undefined;
    let alive = true;
    loadingRef.current = true;
    (async () => {
      try {
        const target = langRef.current ?? (await ensureLang());
        if (!alive) return;
        await loadShelf(target);
      } catch (error) {
        if (!alive) return;
        setShelfStatus('error');
        setShelfError(messageOf(error, '辞书读取失败'));
      } finally {
        loadingRef.current = false;
      }
    })();
    return () => {
      alive = false;
    };
  }, [open, ensureLang, loadShelf]);

  const openWorkspace = useCallback((next?: WorkspacePage) => {
    if (next) setPageState(next);
    setOpen(true);
  }, []);

  const closeWorkspace = useCallback(() => setOpen(false), []);

  const toggleWorkspace = useCallback(() => {
    setOpen((value) => !value);
  }, []);

  const setPage = useCallback((next: WorkspacePage) => {
    setPageState(next);
  }, []);

  const selectLang = useCallback(
    (next: string) => {
      if (next === langRef.current) return;
      const previous = langRef.current;
      langRef.current = next;
      setLang(next);
      loadingRef.current = true;
      (async () => {
        try {
          const result = await services.library.setActiveLang(next);
          if (!result.success) throw new Error(result.error.message);
          await loadShelf(next);
        } catch (error) {
          if (langRef.current !== next) return;
          langRef.current = previous;
          setLang(previous);
          setShelfStatus('error');
          setShelfError(messageOf(error, '切换语言失败'));
          if (previous) void loadShelf(previous);
        } finally {
          loadingRef.current = false;
        }
      })();
    },
    [loadShelf, services]
  );

  /* 真实更换当前语言的学习辞书：写入计划后即时更新列表中的「学习中」归属。 */
  const changeDict = useCallback(
    async (dictId: string): Promise<ChangeDictResult> => {
      const target = langRef.current;
      if (!target) return { ok: false, error: '当前语言尚未就绪' };
      if (changingRef.current) return { ok: false, error: '正在更换辞书，请稍候' };
      changingRef.current = true;
      setChangingDictId(dictId);
      try {
        const result = await services.plan.setDict(target, dictId);
        if (!result.success) return { ok: false, error: result.error.message };
        if (langRef.current === target) setLearningDictId(result.data.plan.dictId);
        return { ok: true };
      } catch (error) {
        return { ok: false, error: messageOf(error, '更换辞书失败') };
      } finally {
        changingRef.current = false;
        setChangingDictId('');
      }
    },
    [services]
  );

  const retryShelf = useCallback(() => {
    if (!langRef.current || loadingRef.current) return;
    loadingRef.current = true;
    void loadShelf(langRef.current).finally(() => {
      loadingRef.current = false;
    });
  }, [loadShelf]);

  /* 翻译：输入防抖 + 请求序号。输入变化立刻使在途请求失效，旧译文不会覆盖新输入。 */
  const runTranslation = useCallback(
    async (value: string, mode: TranslationLang, seq: number) => {
      setTranslation({ status: 'loading', result: null, error: '' });
      try {
        const result = await translator.translate(value, mode);
        if (seq !== translationSeqRef.current) return;
        setTranslation({ status: 'ready', result, error: '' });
      } catch (error) {
        if (seq !== translationSeqRef.current) return;
        setTranslation({ status: 'error', result: null, error: messageOf(error, '本地翻译失败') });
      }
    },
    [translator]
  );

  useEffect(() => {
    const value = translationInput.trim();
    const seq = translationSeqRef.current + 1;
    translationSeqRef.current = seq;
    if (!value) {
      setTranslation({ status: 'idle', result: null, error: '' });
      return undefined;
    }
    const timer = window.setTimeout(() => {
      void runTranslation(value, translationLang, seq);
    }, 260);
    return () => window.clearTimeout(timer);
  }, [translationInput, translationLang, runTranslation]);

  const retryTranslation = useCallback(() => {
    const value = translationInput.trim();
    if (!value) return;
    const seq = translationSeqRef.current + 1;
    translationSeqRef.current = seq;
    void runTranslation(value, translationLang, seq);
  }, [translationInput, translationLang, runTranslation]);

  /* 完全关闭后回到默认翻译页；只在真正由开到关时重置，避免覆盖首次直达辞书页的目标页。 */
  const wasPresentRef = useRef(false);
  useEffect(() => {
    if (wasPresentRef.current && !present) setPageState('translate');
    wasPresentRef.current = present;
  }, [present]);

  const value = useMemo<DictionaryWorkspaceValue>(
    () => ({
      open,
      present,
      page,
      lang,
      dicts,
      learningDictId,
      changingDictId,
      shelfStatus,
      shelfError,
      translationInput,
      translationLang,
      translation,
      openWorkspace,
      closeWorkspace,
      toggleWorkspace,
      setPage,
      selectLang,
      changeDict,
      retryShelf,
      setTranslationInput,
      setTranslationLang,
      retryTranslation
    }),
    [
      open,
      present,
      page,
      lang,
      dicts,
      learningDictId,
      changingDictId,
      shelfStatus,
      shelfError,
      translationInput,
      translationLang,
      translation,
      openWorkspace,
      closeWorkspace,
      toggleWorkspace,
      setPage,
      selectLang,
      changeDict,
      retryShelf,
      retryTranslation
    ]
  );

  return (
    <DictionaryWorkspaceContext.Provider value={value}>
      {children}
    </DictionaryWorkspaceContext.Provider>
  );
}

export function useDictionaryWorkspace(): DictionaryWorkspaceValue {
  const value = useContext(DictionaryWorkspaceContext);
  if (!value) throw new Error('useDictionaryWorkspace 必须在 DictionaryWorkspaceProvider 内使用');
  return value;
}
