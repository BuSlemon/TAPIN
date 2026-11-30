﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿/* TAPIN 通用工具 */
(function (W) {
  'use strict';

  function h(s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function qs(sel, root) { return (root || document).querySelector(sel); }
  function qsa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function on(root, sel, ev, fn) {
    root.addEventListener(ev, function (e) {
      var t = e.target.closest(sel);
      if (t && root.contains(t)) fn(e, t);
    });
  }
  function fmtDuration(ms) {
    var s = Math.max(0, Math.round(ms / 1000));
    var m = Math.floor(s / 60);
    s = s % 60;
    return m + ':' + String(s).padStart(2, '0');
  }
  function fmtClock(ts) {
    var d = new Date(ts);
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }
  function fmtDateCN(ts) {
    var d = new Date(ts);
    return (d.getMonth() + 1) + '月' + d.getDate() + '日';
  }
  function toast(msg, tone) {
    var root = document.getElementById('toastRoot');
    if (!root) return;
    var el = document.createElement('div');
    el.className = 'toast toast--' + (tone || 'default');
    el.textContent = msg;
    root.appendChild(el);
    requestAnimationFrame(function () { el.classList.add('is-show'); });
    setTimeout(function () {
      el.classList.remove('is-show');
      setTimeout(function () { el.remove(); }, 300);
    }, 2200);
  }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function pct(n) { return Math.round(n) + '%'; }
  /* 中文释义词闸门：只接受含汉字的义项，防止英文/符号被当作中文释义展示 */
  function zhDef(sense, fallback) {
    if (!sense) return fallback || '';
    var zh = String(sense.defZh || '');
    var def = String(sense.def || '');
    if (/[\u3400-\u9fff]/.test(zh)) return zh;
    if (/[\u3400-\u9fff]/.test(def)) return def;
    return fallback || '';
  }

  W.U = { h: h, qs: qs, qsa: qsa, on: on, fmtDuration: fmtDuration, fmtClock: fmtClock, fmtDateCN: fmtDateCN, toast: toast, clamp: clamp, pct: pct, zhDef: zhDef };
})(window.WF = window.WF || {});
