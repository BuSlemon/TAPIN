import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Logo, Ribbons } from '../ds';
import { useMotionPrefs } from '../motion';
import { ease } from '../motion/tokens';
import { splashPreset } from '../motion/presets';

/**
 * 开屏动画（仅应用启动播放一次，普通路由切换不播放）
 * 顺序：水平线扩展 → 黄色区域覆盖 → 白色切线淡出 → Logo 与首页 Crossfade。
 * 总时长约 2.4s（含 0.42s 交接淡出）；Reduce Motion 下直接交出界面。
 */
export function Splash({ onDone }: { onDone: () => void }) {
  const { reduced } = useMotionPrefs();
  const [stage, setStage] = useState(0);
  const doneRef = useRef(onDone);
  const finishedRef = useRef(false);
  const exitTimerRef = useRef<number | null>(null);

  useEffect(() => {
    doneRef.current = onDone;
  }, [onDone]);

  // 进入第 5 阶段后不立即卸载：先播完覆盖层淡出，再把界面交还首页。
  const finish = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setStage(5);
    exitTimerRef.current = window.setTimeout(
      () => doneRef.current(),
      reduced ? 0 : splashPreset.crossfade * 1000,
    );
  }, [reduced]);

  const finishRef = useRef(finish);
  useEffect(() => {
    finishRef.current = finish;
  }, [finish]);

  useEffect(() => {
    if (reduced) {
      const id = window.setTimeout(() => {
        if (!finishedRef.current) {
          finishedRef.current = true;
          doneRef.current();
        }
      }, 120);
      return () => window.clearTimeout(id);
    }
    const timers: number[] = [];
    const steps = [
      [180, 1],
      [520, 2],
      [980, 3],
      [1560, 4],
    ] as const;
    steps.forEach(([at, next]) => {
      timers.push(window.setTimeout(() => setStage(next), at));
    });
    timers.push(window.setTimeout(() => finishRef.current(), 2320));
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      if (exitTimerRef.current) window.clearTimeout(exitTimerRef.current);
    };
  }, [reduced]);

  if (reduced) return null;

  return (
    <motion.div
      className="t-splash"
      role="presentation"
      onClick={finish}
      initial={{ opacity: 1 }}
      animate={{ opacity: stage >= 5 ? 0 : 1 }}
      transition={{ duration: splashPreset.crossfade, ease: ease.out }}
    >
      <Ribbons />
      <div className="t-splash__paper" />

      <motion.div
        className="t-splash__line"
        initial={{ scaleX: 0 }}
        animate={{ scaleX: stage >= 1 ? 1 : 0 }}
        transition={{ duration: splashPreset.lines, ease: ease.emph }}
      />

      <motion.div
        className="t-splash__fill"
        initial={{ scaleY: 0 }}
        animate={{ scaleY: stage >= 2 ? 1 : 0 }}
        transition={{ duration: splashPreset.fill, ease: ease.emph }}
      />

      <motion.div
        className="t-splash__slice"
        initial={{ x: '-120%' }}
        animate={{ x: stage >= 3 ? '0%' : '-120%' }}
        transition={{ duration: 0.62, ease: ease.emph }}
      />

      <motion.div
        className="t-splash__logo"
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: stage >= 4 ? 1 : 0, scale: stage >= 4 ? 1 : 0.96 }}
        transition={{ duration: splashPreset.crossfade, ease: ease.out }}
      >
        <Logo size={300} />
      </motion.div>

      <button
        type="button"
        className="t-splash__skip"
        onClick={(event) => {
          event.stopPropagation();
          finish();
        }}
      >
        跳过
      </button>
    </motion.div>
  );
}
