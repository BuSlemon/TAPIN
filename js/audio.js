﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿/* TAPIN 音效系统
 * 全部音效由 WebAudio 实时合成，不依赖任何音频文件。
 * Combo 音阶：DO → RE → MI → FA → SOL → LA 循环升调。
 * 语音朗读使用浏览器 speechSynthesis；没有可靠语音时不生成听力题。
 */
(function (W) {
  'use strict';

  var ctx = null;
  var master = null;
  var unlocked = false;
  var volume = 0.7;
  var enabled = true;
  var sfxConf = { enabled: true, volume: 0.7, combo: true, result: true, haptic: true };
  var voices = [];
  var voicesReady = false;

  /* osu! 的节流语义：同一音效有最小间隔，避免快速连点叠成噪音；
   * 全局活跃振荡器有预算，超过时丢弃低优先级请求。 */
  var GAP = { tap: 40, combo: 55, wrong: 120, fullCombo: 800, extra: 900, settle: 800, achievement: 900, notif: 260 };
  var lastAt = {};
  var liveUntil = [];
  var MAX_VOICES = 16;

  function gate(name) {
    var now = (window.performance && performance.now) ? performance.now() : Date.now();
    var gap = GAP[name] || 0;
    if (now - (lastAt[name] || 0) < gap) return false;
    lastAt[name] = now;
    return true;
  }

  function reserve(t0, dur) {
    if (!ctx) return false;
    var now = ctx.currentTime;
    liveUntil = liveUntil.filter(function (t) { return t > now; });
    if (liveUntil.length >= MAX_VOICES) return false;
    liveUntil.push(t0 + dur);
    return true;
  }

  function groupEnabled(name) {
    if (name === 'combo') return sfxConf.combo !== false;
    if (name === 'fullCombo' || name === 'extra' || name === 'settle' || name === 'achievement') return sfxConf.result !== false;
    return true;
  }

  function jitter(freq, cents) {
    var pct = (cents === undefined ? 1 : cents) / 100;
    return freq * (1 + (Math.random() * 2 - 1) * pct);
  }

  var NOTES = [523.25, 587.33, 659.25, 698.46, 783.99, 880.0]; // C5 D5 E5 F5 G5 A5
  var NAMES = ['DO', 'RE', 'MI', 'FA', 'SOL', 'LA'];

  /* 日语实际发音修正：假名文本交给 TTS 时，助词必须按口语读音书写，
   * 否则「彼は」会被读成 kare ha、「を」会被读成 wo。
   * 替换均为等长（1 字符换 1 字符），不会破坏 boundary 的字位对应。 */
  function isJa(lang) { return /^ja\b|^ja-/i.test(String(lang || '')); }
  /* 整词朗读时直接按口语假名替换（等长，保护 boundary 字位） */
  var JA_SAY = {
    'は': 'わ', 'へ': 'え', 'を': 'お',
    'では': 'でわ', 'には': 'にわ', 'とは': 'とわ',
    'からは': 'からわ', 'までは': 'までわ', 'へは': 'えわ'
  };
  function jaPron(text) {
    var s = String(text == null ? '' : text);
    var key = s.trim();
    if (JA_SAY[key]) return s.replace(key, JA_SAY[key]);
    return s
      .replace(/こんにちは/g, 'こんにちわ')
      .replace(/こんばんは/g, 'こんばんわ')
      .replace(/ではありません/g, 'でわありません')
      .replace(/ではない/g, 'でわない')
      .replace(/ではなく/g, 'でわなく');
  }

  function ensureCtx() {
    if (ctx) return ctx;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = volume;
      master.connect(ctx.destination);
    } catch (e) { ctx = null; }
    return ctx;
  }

  function unlock() {
    var c = ensureCtx();
    if (!c) return;
    if (c.state === 'suspended') c.resume();
    if (!unlocked) {
      unlocked = true;
      // 一个极短的静音脉冲，用于正式解锁 iOS 音频
      var o = c.createOscillator();
      var g = c.createGain();
      g.gain.value = 0.0001;
      o.connect(g); g.connect(master);
      o.start(); o.stop(c.currentTime + 0.02);
    }
  }

  function tone(freq, dur, opts) {
    var c = ensureCtx();
    if (!c || !enabled) return;
    opts = opts || {};
    var t0 = c.currentTime + (opts.delay || 0);
    if (!reserve(t0, dur)) return;
    var g = c.createGain();
    var peak = (opts.gain !== undefined ? opts.gain : 0.22);
    var attack = opts.attack !== undefined ? opts.attack : 0.006;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    g.connect(master);

    var o = c.createOscillator();
    o.type = opts.type || 'sine';
    o.frequency.setValueAtTime(freq, t0);
    if (opts.glideTo) o.frequency.exponentialRampToValueAtTime(opts.glideTo, t0 + dur);
    o.connect(g);
    o.start(t0);
    o.stop(t0 + dur + 0.02);

    // 泛音层：钟琴质感
    if (opts.bell !== false) {
      var o2 = c.createOscillator();
      var g2 = c.createGain();
      o2.type = 'sine';
      o2.frequency.setValueAtTime(freq * 2.01, t0);
      g2.gain.setValueAtTime(0.0001, t0);
      g2.gain.exponentialRampToValueAtTime(peak * 0.32, t0 + attack);
      g2.gain.exponentialRampToValueAtTime(0.0001, t0 + dur * 0.8);
      o2.connect(g2); g2.connect(master);
      o2.start(t0); o2.stop(t0 + dur);
    }
  }

  function noiseBurst(dur, opts) {
    var c = ensureCtx();
    if (!c || !enabled) return;
    opts = opts || {};
    if (!reserve(c.currentTime + (opts.delay || 0), dur)) return;
    var len = Math.floor(c.sampleRate * dur);
    var buf = c.createBuffer(1, len, c.sampleRate);
    var data = buf.getChannelData(0);
    for (var i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
    var src = c.createBufferSource();
    src.buffer = buf;
    var f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = opts.freq || 900;
    f.Q.value = opts.q || 0.8;
    var g = c.createGain();
    g.gain.value = opts.gain !== undefined ? opts.gain : 0.12;
    src.connect(f); f.connect(g); g.connect(master);
    src.start(c.currentTime + (opts.delay || 0));
  }

  /* ------------------------------ 具体音效 ------------------------------ */
  function combo(level) {
    var idx = Math.max(0, (level - 1)) % NOTES.length;
    var f = jitter(NOTES[idx], 1);
    tone(f, 0.34, { gain: 0.2, type: 'sine' });
    tone(f * 4, 0.16, { gain: 0.05, type: 'sine', delay: 0.01 });
  }

  function wrong() {
    tone(320, 0.22, { gain: 0.16, type: 'triangle', glideTo: 180, bell: false });
    tone(160, 0.26, { gain: 0.1, type: 'sine', delay: 0.06, bell: false });
  }

  function fullCombo() {
    [523.25, 659.25, 783.99, 1046.5].forEach(function (f, i) {
      tone(f, 0.5, { gain: 0.18, delay: i * 0.075 });
    });
    noiseBurst(0.5, { freq: 2400, gain: 0.06, delay: 0.3 });
  }

  function extraStart() {
    var c = ensureCtx();
    if (!c || !enabled) return;
    var t0 = c.currentTime;
    var o = c.createOscillator();
    var g = c.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(180, t0);
    o.frequency.exponentialRampToValueAtTime(1400, t0 + 0.55);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.09, t0 + 0.2);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.6);
    var f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 1800;
    o.connect(f); f.connect(g); g.connect(master);
    o.start(t0); o.stop(t0 + 0.65);
    [523.25, 698.46, 880].forEach(function (fr, i) {
      tone(fr, 0.6, { gain: 0.1, delay: 0.45 + i * 0.02 });
    });
  }

  function settle() {
    [392.0, 523.25, 659.25].forEach(function (f, i) {
      tone(f, 0.7, { gain: 0.14, delay: i * 0.1 });
    });
  }

  function tap() {
    tone(jitter(1180, 1), 0.06, { gain: 0.05, bell: false, type: 'sine' });
  }

  function notif() {
    tone(880, 0.2, { gain: 0.12 });
    tone(1318.5, 0.28, { gain: 0.09, delay: 0.12 });
  }

  function achievement() {
    [659.25, 783.99, 1046.5, 1318.5].forEach(function (f, i) {
      tone(f, 0.4, { gain: 0.13, delay: i * 0.06 });
    });
  }

  function play(name, arg) {
    if (!enabled) return;
    unlock();
    if (!groupEnabled(name) || !gate(name)) return;
    switch (name) {
      case 'combo': combo(arg || 1); break;
      case 'wrong': wrong(); break;
      case 'fullCombo': fullCombo(); break;
      case 'extra': extraStart(); break;
      case 'settle': settle(); break;
      case 'tap': tap(); break;
      case 'notif': notif(); break;
      case 'achievement': achievement(); break;
      default: tap();
    }
  }

  /* ------------------------------ 语音 ------------------------------ */
  function refreshVoices() {
    if (!('speechSynthesis' in window)) return;
    voices = window.speechSynthesis.getVoices() || [];
    if (voices.length) voicesReady = true;
  }
  if ('speechSynthesis' in window) {
    refreshVoices();
    window.speechSynthesis.addEventListener('voiceschanged', refreshVoices);
    window.speechSynthesis.addEventListener('voiceschanged', function () {
      if (W.Questions && typeof W.Questions.availability === 'function') { /* 新会话会自动生效 */ }
    });
  }

  function pickVoice(lang) {
    var code = String(lang || '').toLowerCase();
    var prefix = code.indexOf('ja') === 0 ? 'ja' : 'en';
    var candidates = voices.filter(function (v) { return (v.lang || '').toLowerCase().indexOf(prefix) === 0; });
    if (!candidates.length) return null;
    // 优先本地语音，避免网络延迟
    var local = candidates.filter(function (v) { return v.localService; });
    return (local[0] || candidates[0]);
  }

  function ttsAvailable(lang) {
    if (!('speechSynthesis' in window)) return false;
    if (!voicesReady) refreshVoices();
    return !!pickVoice(lang);
  }

  function speak(text, lang, opts) {
    if (!('speechSynthesis' in window) || !text) return false;
    var v = pickVoice(lang);
    if (!v) return false;
    try {
      speechSeq++;
      window.speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(isJa(lang) ? jaPron(text) : text);
      u.voice = v;
      u.lang = v.lang;
      u.rate = (opts && opts.rate) || 0.92;
      u.pitch = 1;
      u.volume = Math.min(1, volume + 0.2);
      window.speechSynthesis.speak(u);
      return true;
    } catch (e) { return false; }
  }

  /* ------------------------- 整句朗读（可控制） -------------------------
   * 返回句柄：{stop, pause, resume, isPaused, started, boundaries}
   * 所有回调都带会话序号，旧句子的迟到回调会被丢弃。
   * 同步依据是 TTS 的 boundary 事件（真实语音时间轴），不做定时器伪造。
   */
  var speechSeq = 0;

  function nowMs() {
    return (window.performance && performance.now) ? performance.now() : Date.now();
  }

  function readSentence(text, lang, handlers) {
    handlers = handlers || {};
    if (!('speechSynthesis' in window) || !text) {
      if (handlers.onUnavailable) handlers.onUnavailable('unsupported');
      return null;
    }
    if (!voicesReady) refreshVoices();
    var v = pickVoice(lang);
    if (!v) {
      if (handlers.onUnavailable) handlers.onUnavailable('no-voice');
      return null;
    }
    text = isJa(lang) ? jaPron(text) : text;
    var synth = window.speechSynthesis;
    var seq = speechSeq;
    var my = {
      started: false,
      paused: false,
      boundaries: [],
      stop: stop,
      pause: pause,
      resume: resume,
      isPaused: function () { return my.paused; }
    };
    var startedAt = 0;

    function alive() { return seq === speechSeq; }

    function stop() {
      if (!alive()) return;
      speechSeq++;
      my.paused = false;
      try { synth.cancel(); } catch (e) {}
    }

    function pause() {
      if (!alive() || my.paused) return;
      my.paused = true;
      try { synth.pause(); } catch (e) {}
    }

    function resume() {
      if (!alive() || !my.paused) return;
      my.paused = false;
      try { synth.resume(); } catch (e) {}
    }

    function build() {
      var u = new SpeechSynthesisUtterance(text);
      u.voice = v;
      u.lang = v.lang;
      u.rate = 0.92;
      u.pitch = 1;
      u.volume = Math.min(1, volume + 0.2);
      u.onstart = function () {
        if (!alive()) return;
        my.started = true;
        startedAt = nowMs();
        if (handlers.onStart) handlers.onStart();
      };
      u.onboundary = function (ev) {
        if (!alive()) return;
        var rec = {
          charIndex: ev.charIndex || 0,
          charLength: ev.charLength || 0,
          at: startedAt ? nowMs() - startedAt : 0
        };
        my.boundaries.push(rec);
        if (!my.started) {
          my.started = true;
          if (handlers.onStart) handlers.onStart();
        }
        if (handlers.onBoundary) handlers.onBoundary(rec);
      };
      u.onend = function () {
        if (!alive()) return;
        speechSeq++;
        my.paused = false;
        if (handlers.onEnd) handlers.onEnd();
      };
      u.onerror = function (ev) {
        if (!alive()) return;
        var reason = (ev && ev.error) || 'error';
        if (reason === 'canceled' || reason === 'interrupted') return;
        speechSeq++;
        my.paused = false;
        if (handlers.onError) handlers.onError(reason);
      };
      return u;
    }

    /* 立即打断上一句（不管是哪个模块发起的），稍等再做新的朗读，
     * 避免 Chrome 在 cancel 之后吞掉新的 speak（旧音频残留在听觉上更糟）。 */
    try {
      speechSeq++;
      seq = speechSeq;
      synth.cancel();
    } catch (e) {}
    setTimeout(function () {
      if (!alive()) return;
      try { synth.speak(build()); } catch (e) {
        if (handlers.onError) handlers.onError('speak-failed');
      }
    }, 60);
    return my;
  }

  /* ------------------------------ 配置 ------------------------------ */
  function configure(sfx) {
    if (!sfx) return;
    sfxConf = Object.assign({}, sfxConf, sfx);
    enabled = sfxConf.enabled !== false;
    volume = sfxConf.volume === undefined ? 0.7 : sfxConf.volume;
    if (master) master.gain.value = enabled ? volume : 0;
  }

  function haptic(pattern) {
    if (!enabled || sfxConf.haptic === false) return;
    try { if (navigator.vibrate) navigator.vibrate(pattern); } catch (e) {}
  }

  // 首次交互解锁音频（浏览器策略）
  ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) {
    window.addEventListener(ev, function once() {
      unlock();
      window.removeEventListener(ev, once);
    }, { once: true, passive: true });
  });

  W.Audio = {
    play: play,
    speak: speak,
    readSentence: readSentence,
    ttsAvailable: ttsAvailable,
    configure: configure,
    unlock: unlock,
    haptic: haptic,
    notes: NOTES,
    noteNames: NAMES,
    jaPron: jaPron,
    isEnabled: function () { return enabled; }
  };
})(window.WF = window.WF || {});
