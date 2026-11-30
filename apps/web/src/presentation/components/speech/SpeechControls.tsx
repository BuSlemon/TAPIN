/* 朗读控件（T3）：单词卡片与例句共用。
 * 统一读取设置里的口音与语速；慢速只在本次播放临时生效，不写回设置。
 */

import { useEffect, useRef, useState } from 'react';
import { useServices } from '../../../app/ServicesProvider';
import type { SpeechHandle } from '../../../application/contracts/speech';
import { SPEECH_SLOW_RATE } from '../../../application/contracts/speech';
import { useToast } from '../overlays/OverlayHost';
import { Button } from '../ui/primitives';

export function SpeechControls({
  text,
  lang,
  label = '朗读'
}: {
  text: string;
  lang: string;
  label?: string;
}) {
  const { services } = useServices();
  const toast = useToast();
  const [state, setState] = useState<'idle' | 'playing' | 'paused'>('idle');
  const [slow, setSlow] = useState(false);
  const handleRef = useRef<SpeechHandle | null>(null);

  useEffect(() => {
    return () => {
      /* 页面切走时停止朗读，避免跨页面串音。 */
      handleRef.current?.stop();
      handleRef.current = null;
    };
  }, []);

  function rateFor(slowMode: boolean): number {
    const settings = services.speech.settings();
    return slowMode ? Math.min(settings.rate, SPEECH_SLOW_RATE) : settings.rate;
  }

  function start(slowMode = slow) {
    const result = services.speech.speak(
      { text, lang, rate: rateFor(slowMode) },
      {
        onStart: () => setState('playing'),
        onEnd: () => {
          handleRef.current = null;
          setState('idle');
        },
        onError: (message) => {
          handleRef.current = null;
          setState('idle');
          toast(message || '朗读失败', 'error');
        }
      }
    );
    if (!result.supported || !result.handle) {
      handleRef.current = null;
      setState('idle');
      toast(result.reason || '当前环境不支持朗读', 'error');
      return;
    }
    handleRef.current = result.handle;
    setState('playing');
  }

  function pause() {
    handleRef.current?.pause();
    setState('paused');
  }

  function resume() {
    handleRef.current?.resume();
    setState('playing');
  }

  function stop() {
    handleRef.current?.stop();
    handleRef.current = null;
    setState('idle');
  }

  function toggleSlow() {
    const next = !slow;
    setSlow(next);
    if (state !== 'idle') start(next);
  }

  return (
    <div className="speech-tools" role="group" aria-label={`${label}控制`}>
      {state === 'idle' ? (
        <Button size="sm" variant="ghost" onClick={() => start()}>
          {label}
        </Button>
      ) : state === 'playing' ? (
        <Button size="sm" variant="ghost" onClick={pause}>
          暂停
        </Button>
      ) : (
        <Button size="sm" variant="ghost" onClick={resume}>
          继续
        </Button>
      )}
      {state !== 'idle' ? (
        <>
          <Button size="sm" variant="ghost" onClick={() => start()}>
            重复
          </Button>
          <Button size="sm" variant="ghost" onClick={stop}>
            停止
          </Button>
        </>
      ) : null}
      <button
        type="button"
        className="speech-tools__slow"
        aria-pressed={slow}
        onClick={toggleSlow}
      >
        慢速
      </button>
    </div>
  );
}
