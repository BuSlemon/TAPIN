/* TAPIN AI 情景训练 · 浏览器验收
 * 三轮：
 *   real  —— 真实 Chrome + 真实 speechSynthesis（若系统无日语语音，如实记录阻塞，不伪造）
 *   mock  —— 注入具备日语语音与逐字 boundary 时间轴的 mock，验证同步/暂停/重播/切题清理
 *   nobnd —— 注入无 boundary 的 mock，验证退化为整句播放状态、不伪造逐词高亮
 * 覆盖任务书第九节五个场景，输出 JSON 与截图。
 * 运行：node tools/ai-acceptance.js
 */
const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SHOTS = path.join(ROOT, '.screenshots');
const URL = process.env.TAPIN_URL || 'http://127.0.0.1:8765/index.html';
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

const result = {
  startedAt: new Date().toISOString(),
  passes: {},
  errors: [],
  shots: [],
  summary: {}
};

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

/* ------------------------------ mock TTS ------------------------------ */
/* 自包含，注入到页面上下文；按真实时间轴逐字触发 boundary，支持 pause/resume/cancel。 */
function installMockTTS(opts) {
  const EMIT = !opts || opts.boundary !== false;
  const CHAR_MS = 220;
  const PAUSE_MS = 420;
  const synth = {
    speaking: false,
    pending: false,
    paused: false,
    __mock: true,
    getVoices() {
      return [{ name: 'Mock Japanese (ja-JP)', lang: 'ja-JP', localService: true, default: true, voiceURI: 'mock-ja' }];
    },
    addEventListener() {},
    removeEventListener() {},
    cancel() {
      if (window.__mockSpeak) window.__mockSpeak.cancel();
      synth.speaking = false;
      synth.pending = false;
      synth.paused = false;
    },
    pause() {
      if (window.__mockSpeak) window.__mockSpeak.pause();
      synth.paused = true;
    },
    resume() {
      if (window.__mockSpeak) window.__mockSpeak.resume();
      synth.paused = false;
    },
    speak(u) {
      synth.cancel();
      synth.speaking = true;
      synth.pending = false;
      window.__mockSpeak = makeSpeak(u);
    }
  };

  function makeSpeak(u) {
    const text = u.text || '';
    const t0 = performance.now();
    const marks = [];
    let t = 0;
    for (let k = 0; k < text.length; k++) {
      marks.push({ t, ci: k });
      t += /[、。！？,.!?]/.test(text.charAt(k)) ? PAUSE_MS : CHAR_MS;
    }
    const endAt = t + CHAR_MS;
    let cancelled = false;
    let paused = false;
    let started = false;
    let pos = 0;
    let pausedAt = 0;
    let pausedTotal = 0;

    if (window.__tts) window.__tts.events.push({ type: 'speak', text, t: t0 });
    const timer = setInterval(tick, 20);
    function tick() {
      if (cancelled) return;
      if (paused) return;
      const el = performance.now() - t0 - pausedTotal;
      if (!started && el >= 30) {
        started = true;
        if (window.__tts) window.__tts.events.push({ type: 'start', t: performance.now() });
        try { u.onstart && u.onstart(); } catch (e) { /* noop */ }
      }
      while (EMIT && pos < marks.length && marks[pos].t <= el) {
        const m = marks[pos++];
        if (window.__tts) window.__tts.events.push({ type: 'boundary', ci: m.ci, len: 1, t: performance.now() });
        try { u.onboundary && u.onboundary({ charIndex: m.ci, charLength: 1 }); } catch (e) { /* noop */ }
      }
      if (el >= endAt) {
        clearInterval(timer);
        synth.speaking = false;
        synth.pending = false;
        if (window.__tts) window.__tts.events.push({ type: 'end', t: performance.now() });
        if (window.__mockSpeak === api) window.__mockSpeak = null;
        try { u.onend && u.onend(); } catch (e) { /* noop */ }
      }
    }
    const api = {
      cancel() {
        cancelled = true;
        clearInterval(timer);
      },
      pause() {
        if (paused) return;
        paused = true;
        pausedAt = performance.now();
        if (window.__tts) window.__tts.events.push({ type: 'pause', t: pausedAt });
      },
      resume() {
        if (!paused) return;
        paused = false;
        pausedTotal += performance.now() - pausedAt;
        if (window.__tts) window.__tts.events.push({ type: 'resume', t: performance.now() });
      }
    };
    return api;
  }

  Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
  function MockUtterance(text) {
    this.text = text;
    this.lang = '';
    this.rate = 1;
    this.pitch = 1;
    this.volume = 1;
    this.voice = null;
    this.onstart = null;
    this.onboundary = null;
    this.onend = null;
    this.onerror = null;
  }
  Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: MockUtterance, configurable: true });
}

function installHighlightProbe() {
  window.__hl = [];
  document.addEventListener('DOMContentLoaded', () => {
    const mo = new MutationObserver(list => {
      list.forEach(m => {
        const el = m.target;
        if (!el || !el.classList || !el.classList.contains('sa-w')) return;
        const on = el.classList.contains('is-speaking');
        const before = m.oldValue ? /(^|\s)is-speaking(\s|$)/.test(m.oldValue) : false;
        if (on === before) return;
        if (window.__hl.length > 500) window.__hl.shift();
        window.__hl.push({ on, gi: +(el.getAttribute('data-gi') || -1), w: el.textContent, t: performance.now() });
      });
    });
    mo.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'], attributeOldValue: true });
  });
}

/* ------------------------------ 页面辅助 ------------------------------ */
function helpers(page) {
  const H = {};
  H.sleep = sleep;
  H.shot = async (name) => {
    const file = path.join(SHOTS, name);
    await page.screenshot({ path: file });
    result.shots.push(file);
    return file;
  };
  H.wordState = () => page.evaluate(() => {
    const box = document.querySelector('#saWord');
    return {
      hidden: !!box.hidden,
      open: !!(box && box.classList.contains('is-open')),
      height: box ? Math.round(box.getBoundingClientRect().height) : 0,
      surface: (box.querySelector('.sa-word__surface') || {}).textContent || '',
      text: box.textContent.replace(/\s+/g, ' ').trim().slice(0, 260)
    };
  });
  H.audioState = () => page.evaluate(() => {
    const btn = document.querySelector('[data-act="toggle"]');
    return {
      state: (document.querySelector('#saAudioState') || {}).textContent || '',
      replayHidden: !!document.querySelector('[data-act="replay"]').hidden,
      toggleOn: !!(btn && btn.classList.contains('is-on')),
      speaking: document.querySelectorAll('.sa-w.is-speaking').length,
      reading: !!document.querySelector('.sa-sentence.is-reading')
    };
  });
  H.sentence = () => page.evaluate(() => {
    const box = document.querySelector('#saSentence');
    return {
      text: box ? box.textContent : '',
      words: [...document.querySelectorAll('#saSentence .sa-w')].map(b => ({
        t: b.textContent, gi: +b.dataset.gi, func: b.classList.contains('sa-w--func'), unk: b.classList.contains('sa-w--unk')
      })),
      blank: !!document.querySelector('#saSentence .sa-blank'),
      gramCards: [...document.querySelectorAll('#saGramList .sa-g')].map(b => (b.querySelector('b') || {}).textContent || ''),
      gramCount: (document.querySelector('#saGramCount') || {}).textContent || ''
    };
  });
  /* 句子在 DOM 中的字符区间（用于把 boundary.charIndex 映射到 data-gi） */
  H.segments = () => page.evaluate(() => {
    const box = document.querySelector('#saSentence');
    const segs = [];
    let pos = 0;
    [...box.children].forEach(el => {
      const txt = el.textContent || '';
      if (el.classList && el.classList.contains('sa-w')) {
        segs.push({ gi: +el.getAttribute('data-gi'), start: pos, end: pos + txt.length, t: txt });
      }
      pos += txt.length;
    });
    return { text: box.textContent, segs };
  });
  H.hl = () => page.evaluate(() => (window.__hl || []).slice());
  H.tts = () => page.evaluate(() => ((window.__tts && window.__tts.events) || []).slice());
  H.resetTimeline = () => page.evaluate(() => { window.__hl = []; window.__tts = { events: [] }; });
  H.answerAndNext = async (opt) => {
    const hasBlank = await page.evaluate(() => !!document.querySelector('#saSentence .sa-blank'));
    if (hasBlank) {
      await page.click('.sa-opt[data-opt="' + opt + '"]');
      await sleep(140);
    }
    const next = await page.$('[data-next]');
    if (next) await page.click('[data-next]');
    await sleep(520);
  };
  H.findGrammarQuestion = async (max) => {
    for (let i = 0; i < (max || 8); i++) {
      const s = await H.sentence();
      if (s.gramCards.length) return { tries: i, s };
      await H.answerAndNext(i % 4);
    }
    return { tries: max, s: await H.sentence() };
  };
  return H;
}

/* ------------------------------ 场景执行 ------------------------------ */
async function runWordScenario(page, H, pass, tag) {
  const s = await H.sentence();
  const out = { initial: s, shots: [] };
  out.shots.push(await H.shot('ai-' + tag + '-01-initial.png'));

  /* 逐词点击：覆盖实词、助词、未收录词；记录内容与面板稳定性 */
  const probe = [];
  const list = s.words.slice(0, 9);
  for (const w of list) {
    await page.click('#saSentence .sa-w[data-gi="' + w.gi + '"]');
    await sleep(240);
    const st = await H.wordState();
    probe.push({ word: w, surface: st.surface, hidden: st.hidden, open: st.open, height: st.height, text: st.text.slice(0, 180) });
  }
  out.probe = probe;
  out.switchStable = probe.every(p => !p.hidden && p.open && p.height > 0);
  out.hasMeaning = probe.some(p => /释义|原形|词性/.test(p.text));
  out.hasFuncInfo = probe.some(p => p.word.func && /助词|语法成分|原形/.test(p.text));
  out.inflected = probe.filter(p => /是「.+」的/.test(p.text)).map(p => ({ surface: p.surface, text: p.text }));

  /* 快速连点 */
  for (const w of s.words.slice(0, 4)) {
    await page.click('#saSentence .sa-w[data-gi="' + w.gi + '"]', { delay: 4 });
    await sleep(45);
  }
  await sleep(240);
  out.rapid = await H.wordState();
  out.rapidStable = !out.rapid.hidden && out.rapid.open;

  out.shots.push(await H.shot('ai-' + tag + '-02-word-panel.png'));

  /* 再点同一词 → 收起；点空白 → 收起；Esc → 收起 */
  const first = s.words[0];
  await page.click('#saSentence .sa-w[data-gi="' + first.gi + '"]');
  await sleep(220);
  await page.click('#saSentence .sa-w[data-gi="' + first.gi + '"]');
  await sleep(260);
  out.toggleClose = await H.wordState();
  await page.click('#saSentence .sa-w[data-gi="' + s.words[1].gi + '"]');
  await sleep(220);
  await page.click('.sa-scene-row');
  await sleep(300);
  out.outsideClose = await H.wordState();
  await page.click('#saSentence .sa-w[data-gi="' + s.words[1].gi + '"]');
  await sleep(200);
  await page.keyboard.press('Escape');
  await sleep(260);
  out.escClose = await H.wordState();

  pass.steps = pass.steps || {};
  pass.steps.words = out;
  return out;
}

async function runAudioScenario(page, H, pass, tag, mode) {
  const out = {};
  const pre = await H.audioState();
  out.initial = pre;

  if (mode === 'real') {
    await page.click('[data-act="toggle"]');
    await sleep(500);
    out.afterClick = await H.audioState();
    out.tts = await H.tts();
    out.honest = out.afterClick.state === '语音不可用' && out.afterClick.speaking === 0 && !out.afterClick.reading;
    await H.shot('ai-' + tag + '-03-audio-unavailable.png');
    pass.steps.audio = out;
    return out;
  }

  if (mode === 'nobnd') {
    await H.resetTimeline();
    await page.click('[data-act="toggle"]');
    await sleep(1900);
    out.fallback = await H.audioState();
    const t1 = await H.tts();
    out.boundaryCount = t1.filter(e => e.type === 'boundary').length;
    out.hlCount = (await H.hl()).length;
    out.honestFallback = out.boundaryCount === 0 && out.hlCount === 0 &&
      out.fallback.state === '朗读中' && out.fallback.reading === true;
    await H.shot('ai-' + tag + '-03-audio-fallback.png');
    let done = false;
    for (let i = 0; i < 120; i++) {
      const a = await H.audioState();
      if (a.state === '整句朗读' && a.speaking === 0) { done = true; out.end = a; break; }
      await sleep(100);
    }
    out.endClean = done;
    pass.steps.audio = out;
    return out;
  }

  /* mock：完整播放 */
  await H.resetTimeline();
  await page.click('[data-act="toggle"]');
  await sleep(900);
  out.playing = await H.audioState();
  await H.shot('ai-' + tag + '-03-playing.png');

  /* 播放中点击单词：不应打断朗读 */
  const s = await H.sentence();
  await page.click('#saSentence .sa-w[data-gi="' + s.words[1].gi + '"]');
  await sleep(300);
  out.wordWhilePlaying = { audio: await H.audioState(), word: await H.wordState() };
  await page.click('#saWord [data-wclose]');
  await sleep(200);

  /* 暂停冻结 */
  await page.click('[data-act="toggle"]');
  await sleep(300);
  out.paused = await H.audioState();
  const c1 = { b: (await H.tts()).length, h: (await H.hl()).length };
  await sleep(800);
  const c2 = { b: (await H.tts()).length, h: (await H.hl()).length };
  out.pauseFrozen = c1.b === c2.b && c1.h === c2.h;
  out.pauseCounts = { c1, c2 };
  await H.shot('ai-' + tag + '-04-paused.png');

  /* 继续 */
  await page.click('[data-act="toggle"]');
  await sleep(500);
  out.resumed = await H.audioState();
  const c3 = { b: (await H.tts()).length, h: (await H.hl()).length };
  out.resumeAdvanced = c3.b > c2.b;
  out.resumeCounts = c3;

  /* 重播：清空上一轮高亮，从 0 开始 */
  await H.resetTimeline();
  const replayVisible = await page.evaluate(() => {
    const b = document.querySelector('[data-act="replay"]');
    return !!(b && !b.hidden);
  });
  if (!replayVisible) {
    out.replay = { skipped: 'replay 按钮不可见（播放已结束或不可用）', state: await H.audioState() };
    await page.click('[data-act="toggle"]');
    await sleep(420);
  } else {
    await page.click('[data-act="replay"]');
    await sleep(420);
  }
  const replaySkipped = replayVisible ? '' : 'replay 按钮不可见（播放已结束或不可用）';
  const replayBoundary = (await H.tts()).filter(e => e.type === 'boundary');
  out.replay = {
    skipped: replaySkipped,
    state: await H.audioState(),
    firstBoundary: replayBoundary[0] || null,
    speakingWords: (await H.hl()).filter(x => x.on).map(x => x.gi),
    startsFromZero: replayBoundary.length ? replayBoundary[0].ci <= 2 : false
  };

  /* 快速连续重播 3 次：只保留最后一轮，不叠加、不重复朗读 */
  await H.resetTimeline();
  for (let i = 0; i < 3; i++) {
    await page.click('[data-act="replay"]');
    await sleep(60);
  }
  await sleep(420);
  const rapidTts = await H.tts();
  const rapidB = rapidTts.filter(e => e.type === 'boundary');
  out.rapidReplay = {
    speakCalls: rapidTts.filter(e => e.type === 'speak').length,
    firstCi: rapidB.length ? rapidB[0].ci : null,
    boundaryCount: rapidB.length,
    state: await H.audioState(),
    singleTimeline: rapidB.length > 0 && rapidB[0].ci <= 2
  };

  /* 等自然结束 */
  let ended = false;
  for (let i = 0; i < 140; i++) {
    const a = await H.audioState();
    if (a.state === '整句朗读' && a.speaking === 0) { ended = true; out.end = a; break; }
    await sleep(100);
  }
  out.endClean = ended;

  /* 答题后朗读完整句（填空已还原），记录完整时间轴做映射校验 */
  const hasBlank = await page.evaluate(() => !!document.querySelector('#saSentence .sa-blank'));
  if (hasBlank) {
    await page.click('.sa-opt[data-opt="0"]');
    await sleep(380);
  }
  out.afterAnswer = { audio: await H.audioState(), sentence: await H.sentence() };
  const seg = await H.segments();
  await H.resetTimeline();
  await page.click('[data-act="toggle"]');
  await sleep(500);
  let fin = false;
  for (let i = 0; i < 140; i++) {
    const a = await H.audioState();
    if (a.state === '整句朗读' && a.speaking === 0) { fin = true; break; }
    await sleep(100);
  }
  const tts = await H.tts();
  const hl = await H.hl();
  const giSeq = hl.filter(x => x.on).map(x => x.gi);
  const bounds = tts.filter(e => e.type === 'boundary');
  const map = bounds.map(b => {
    const s2 = seg.segs.find(g => b.ci >= g.start && b.ci < g.end);
    return s2 ? s2.gi : null;
  });
  const mapped = [];
  map.forEach(g => { if (g !== null && mapped[mapped.length - 1] !== g) mapped.push(g); });
  const firstOn = hl.filter(x => x.on)[0];
  out.sync = {
    text: seg.text,
    boundaryCount: bounds.length,
    boundaryCi: bounds.map(b => b.ci),
    speakTexts: tts.filter(e => e.type === 'speak').map(e => e.text),
    highlightCount: giSeq.length,
    finishClean: fin,
    giSeq,
    mappedSeq: mapped,
    orderFollowsSentence: mapped.every((g, i) => i === 0 || g >= mapped[i - 1]),
    matchesMapping: JSON.stringify(giSeq) === JSON.stringify(mapped),
    firstOn: firstOn || null,
    firstBoundary: bounds[0] || null,
    latencyMs: firstOn && bounds[0] ? Math.round(firstOn.t - bounds[0].t) : null
  };
  out.answeredShot = await H.shot('ai-' + tag + '-05-answered.png');

  /* 新题播放中切换下一题：立即停止旧音频与高亮 */
  const nextAvail = await page.$('[data-next]');
  if (nextAvail) await page.click('[data-next]');
  await sleep(560);
  await H.resetTimeline();
  await page.click('[data-act="toggle"]');
  await sleep(520);
  const playingBefore = await H.audioState();
  const blankNow = await page.evaluate(() => !!document.querySelector('#saSentence .sa-blank'));
  if (blankNow) {
    await page.click('.sa-opt[data-opt="1"]');
    await sleep(120);
  }
  /* 以“点下一题前的瞬间”为基线，避免把答题间隙的正常 boundary 误判为残留 */
  const bcBefore = (await H.tts()).length;
  await page.click('[data-next]');
  await sleep(180);
  const afterSwitch = await H.audioState();
  const bcAtIdle = (await H.tts()).length;
  await sleep(700);
  const bcAfter = (await H.tts()).length;
  out.switchClean = {
    playingBefore,
    afterSwitch,
    boundaryAtSwitch: bcBefore,
    boundaryAtIdle: bcAtIdle,
    boundaryAfterWait: bcAfter,
    noNewBoundary: bcAfter === bcAtIdle,
    idle: afterSwitch.state === '整句朗读' && afterSwitch.speaking === 0
  };

  pass.steps.audio = out;
  return out;
}

async function runGrammarScenario(page, H, pass, tag) {
  const found = await H.findGrammarQuestion(8);
  const s = found.s;
  const out = { tries: found.tries, sentence: s.text, cards: s.gramCards };
  if (!s.gramCards.length) {
    out.skipped = '未找到含语法卡片的题目';
    pass.steps.grammar = out;
    return out;
  }
  await page.click('#saGramList .sa-g:nth-child(1)');
  await sleep(320);
  const g1 = await page.evaluate(() => ({
    hidden: document.querySelector('#saGramDetail').hidden,
    open: document.querySelector('#saGramDetail').classList.contains('is-open'),
    text: document.querySelector('#saGramDetail').textContent.replace(/\s+/g, ' ').trim().slice(0, 500),
    active: [...document.querySelectorAll('#saGramList .sa-g.is-active')].map(b => (b.querySelector('b') || {}).textContent)
  }));
  out.first = g1;
  await H.shot('ai-' + tag + '-06-grammar.png');

  if (s.gramCards.length > 1) {
    await page.click('#saGramList .sa-g:nth-child(2)');
    await sleep(300);
    out.second = await page.evaluate(() => ({
      text: document.querySelector('#saGramDetail').textContent.replace(/\s+/g, ' ').trim().slice(0, 500),
      active: [...document.querySelectorAll('#saGramList .sa-g.is-active')].map(b => (b.querySelector('b') || {}).textContent),
      open: document.querySelector('#saGramDetail').classList.contains('is-open')
    }));
    out.switched = out.second.open && out.second.text !== g1.text;
  }

  /* 再次点击当前卡片 → 收起 */
  await page.click('#saGramList .sa-g.is-active');
  await sleep(300);
  out.collapse = await page.evaluate(() => ({
    hidden: document.querySelector('#saGramDetail').hidden,
    open: document.querySelector('#saGramDetail').classList.contains('is-open')
  }));

  /* 横向滑动 */
  out.scroll = await page.evaluate(() => {
    const list = document.querySelector('#saGramList');
    list.scrollLeft = 200;
    return { scrollLeft: list.scrollLeft, scrollWidth: list.scrollWidth, clientWidth: list.clientWidth };
  });

  /* 关闭按钮 */
  await page.click('#saGramList .sa-g:nth-child(1)');
  await sleep(280);
  await page.click('#saGramDetail [data-gclose]');
  await sleep(300);
  out.closed = await page.evaluate(() => ({
    hidden: document.querySelector('#saGramDetail').hidden,
    open: document.querySelector('#saGramDetail').classList.contains('is-open')
  }));

  /* 作答后：完整句可见，语法卡应与整句实际内容一致（补上被填空遮住的语法点） */
  await page.click('.sa-opt[data-opt="0"]');
  await sleep(380);
  out.afterAnswer = await H.sentence();
  out.consistency = await page.evaluate(() => {
    const text = document.querySelector('#saSentence').textContent;
    const tokens = WF.JaSeg.tokenize(text, 'ja');
    const groups = WF.JaSeg.group(tokens, text);
    const expected = WF.AiGrammar.analyze(text, tokens, groups).map(c => c.name);
    const shown = [...document.querySelectorAll('#saGramList .sa-g')].map(b => (b.querySelector('b') || {}).textContent);
    return { text, expected, shown, match: JSON.stringify(expected) === JSON.stringify(shown) };
  });

  pass.steps.grammar = out;
  return out;
}

async function runContinuousScenario(page, H, pass, tag) {
  const flows = [];
  for (let i = 0; i < 3; i++) {
    /* 语法场景结束时可能已作答：先翻到下一题，保证从可作答状态开始 */
    const answered = await page.evaluate(() => !!document.querySelector('.sa-opt[disabled]'));
    if (answered) { await page.click('[data-next]'); await sleep(420); }
    const before = await H.sentence();
    await page.click('.sa-opt[data-opt="' + (i % 4) + '"]');
    await sleep(90);
    const next = await page.$('[data-next]');
    if (next) await page.click('[data-next]');
    await sleep(420);
    const after = await H.sentence();
    const audio = await H.audioState();
    flows.push({
      before: before.text.slice(0, 40),
      after: after.text.slice(0, 40),
      changed: before.text !== after.text,
      blank: after.blank,
      grammar: after.gramCards.length,
      speaking: audio.speaking,
      audioIdle: audio.state === '整句朗读'
    });
  }
  pass.steps.continuous = { flows };

  /* 离开 → 返回 */
  await page.click('[data-nav="home"]');
  await sleep(450);
  await page.click('[data-nav="ai"]');
  await page.waitForSelector('#saSentence .sa-w');
  await sleep(650);
  const revisit = {
    audio: await H.audioState(),
    sentence: await H.sentence(),
    hlNow: await page.evaluate(() => document.querySelectorAll('.sa-w.is-speaking').length)
  };
  pass.steps.revisit = revisit;
  await H.shot('ai-' + tag + '-07-revisit.png');
  return { flows, revisit };
}

/* ------------------------------ 单轮 ------------------------------ */
async function runPass(browser, mode) {
  const tag = mode;
  const pass = { mode, steps: {}, console: [], errors: [], tts: {} };
  const ctx = await browser.newContext({ viewport: { width: 430, height: 900 }, deviceScaleFactor: 2, locale: 'zh-CN' });
  if (mode !== 'real') {
    await ctx.addInitScript(installMockTTS, { boundary: mode !== 'nobnd' });
  }
  await ctx.addInitScript(installHighlightProbe);
  await ctx.addInitScript(() => { window.__tts = { events: [] }; });
  const page = await ctx.newPage();
  page.on('console', m => {
    if (m.type() === 'error' || m.type() === 'warning') pass.console.push(m.type() + ': ' + m.text());
  });
  page.on('pageerror', e => pass.errors.push(String((e && e.message) || e)));
  const H = helpers(page);

  try {
    await page.goto(URL, { waitUntil: 'networkidle' });
    await page.waitForSelector('#nav .nav__item[data-nav="ai"]');
    await page.click('[data-nav="ai"]');
    await page.waitForSelector('#saSentence .sa-w');
    await sleep(700);

    pass.voices = await page.evaluate(async () => {
      const s = window.speechSynthesis;
      if (!s) return [];
      for (let i = 0; i < 20 && !s.getVoices().length; i++) await new Promise(r => setTimeout(r, 100));
      return s.getVoices().map(v => ({ name: v.name, lang: v.lang, local: v.localService }));
    });
    pass.tts.availableJa = await page.evaluate(() => !!(window.WF.Audio.ttsAvailable && window.WF.Audio.ttsAvailable('ja-JP')));
    pass.tts.availableEn = await page.evaluate(() => !!(window.WF.Audio.ttsAvailable && window.WF.Audio.ttsAvailable('en-US')));
    pass.tts.mock = await page.evaluate(() => !!(window.speechSynthesis && window.speechSynthesis.__mock));

    await runWordScenario(page, H, pass, tag);
    await runAudioScenario(page, H, pass, tag, mode);
    if (mode === 'mock' || mode === 'real') {
      await runGrammarScenario(page, H, pass, tag);
      await runContinuousScenario(page, H, pass, tag);
    }
  } catch (e) {
    pass.errors.push('FATAL: ' + ((e && e.stack) || e));
  } finally {
    try { await ctx.close(); } catch (e) { /* noop */ }
  }
  result.passes[mode] = pass;
  return pass;
}

/* ------------------------------ 主流程 ------------------------------ */
(async () => {
  if (!fs.existsSync(SHOTS)) fs.mkdirSync(SHOTS, { recursive: true });
  const browser = await chromium.launch({
    executablePath: CHROME,
    headless: false,
    args: ['--autoplay-policy=no-user-gesture-required', '--font-render-hinting=none']
  });
  try {
    const real = await runPass(browser, 'real');
    const mock = await runPass(browser, 'mock');
    const nobnd = await runPass(browser, 'nobnd');

    const jaVoices = (real.voices || []).filter(v => /^ja([-_]|$)/i.test(v.lang));
    result.summary = {
      realJapaneseTTS: jaVoices.length > 0,
      realJaVoices: jaVoices,
      realAudioHonestError: !!(real.steps.audio && real.steps.audio.honest),
      mockSync: mock.steps.audio && mock.steps.audio.sync,
      mockSyncPass: !!(mock.steps.audio && mock.steps.audio.sync && mock.steps.audio.sync.matchesMapping && mock.steps.audio.sync.finishClean),
      mockPauseResume: !!(mock.steps.audio && mock.steps.audio.pauseFrozen && mock.steps.audio.resumeAdvanced),
      mockSwitchClean: !!(mock.steps.audio && mock.steps.audio.switchClean && mock.steps.audio.switchClean.idle),
      noBoundaryFallback: !!(nobnd.steps.audio && nobnd.steps.audio.honestFallback && nobnd.steps.audio.endClean),
      wordInteraction: !!(mock.steps.words && mock.steps.words.switchStable && mock.steps.words.rapidStable && mock.steps.words.outsideClose.hidden),
      grammarInteraction: !!(mock.steps.grammar && mock.steps.grammar.first && mock.steps.grammar.first.open && mock.steps.grammar.consistency && mock.steps.grammar.consistency.match),
      pageErrors: [].concat(real.errors, mock.errors, nobnd.errors)
    };
    result.summary.allPass = result.summary.pageErrors.length === 0 &&
      result.summary.wordInteraction && result.summary.grammarInteraction &&
      result.summary.mockSyncPass && result.summary.mockPauseResume &&
      result.summary.mockSwitchClean && result.summary.noBoundaryFallback &&
      (!result.summary.realJapaneseTTS || result.summary.realAudioHonestError);
  } finally {
    try { await browser.close(); } catch (e) { /* noop */ }
    result.finishedAt = new Date().toISOString();
    const out = path.join(ROOT, 'artifacts', 'ai-acceptance.json');
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, JSON.stringify(result, null, 2));
    console.log(JSON.stringify(result.summary, null, 2));
    console.log('artifacts: ' + out);
    console.log('shots: ' + result.shots.length);
  }
})();
