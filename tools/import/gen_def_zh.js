// 日语释义中文机器翻译预生成（Google dict-chrome-ex，走本机代理）
// 输入：data/corpus-ja.js 中每条词义的三元组 [词性, 英文释义, 现有中文]
// 输出：tools/import/.cache/def_zh.json —— { 英文释义: 中文译文 }
// 说明：生成结果仅作为“机器翻译辅助”释义，构建时优先于 ECDICT 反查，
//       原始 JMdict 英文释义始终保留在词条中，可追溯、可复核。
const fs = require('fs');
const path = require('path');
const http = require('http');
const tls = require('tls');

const ROOT = 'F:/Documents/Trae-CN/temp_20261119_02';
const OUT = path.join(ROOT, 'tools/import/.cache/def_zh.json');
const CORPUS = path.join(ROOT, 'data/corpus-ja.js');
const PROXY = { host: '127.0.0.1', port: 7890 };
const HOST = 'clients5.google.com';
const CONCURRENCY = 6;
const MAX_URL = 1500;
const BATCH = 8;

function loadRows() {
  const code = fs.readFileSync(CORPUS, 'utf8');
  const sandbox = { window: {} };
  return new Function('window', code + '\n;return window.WF.JA_CORPUS;')(sandbox.window);
}

function collect() {
  const rows = loadRows();
  const set = new Set();
  rows.forEach((r) => {
    (r[6] || []).forEach((s) => {
      const en = String(s[1] || '').trim().replace(/\s+/g, ' ');
      if (en) set.add(en.slice(0, 160));
    });
  });
  return Array.from(set);
}

class Tunnel {
  constructor() { this.sock = null; }
  connect() {
    return new Promise((resolve, reject) => {
      const req = http.request({ host: PROXY.host, port: PROXY.port, method: 'CONNECT', path: HOST + ':443', headers: { Host: HOST + ':443' } });
      req.on('connect', (res, socket) => {
        if (res.statusCode !== 200) { reject(new Error('proxy ' + res.statusCode)); return; }
        const t = tls.connect({ socket, servername: HOST });
        t.on('secureConnect', () => { this.sock = t; resolve(t); });
        t.on('error', (e) => { this.sock = null; reject(e); });
      });
      req.on('error', reject);
      req.setTimeout(15000, () => { req.destroy(); reject(new Error('proxy timeout')); });
      req.end();
    });
  }
  async ensure() {
    if (!this.sock || this.sock.destroyed) await this.connect();
    return this.sock;
  }
  drop() { try { this.sock && this.sock.destroy(); } catch (e) {} this.sock = null; }
  get(urlPath) {
    return new Promise((resolve, reject) => {
      const sock = this.sock;
      let buf = Buffer.alloc(0);
      const timer = setTimeout(() => { cleanup(); reject(new Error('timeout')); }, 20000);
      const onData = (d) => {
        buf = Buffer.concat([buf, d]);
        const headEnd = buf.indexOf('\r\n\r\n');
        if (headEnd < 0) return;
        const head = buf.slice(0, headEnd).toString();
        const status = +head.split(' ')[1];
        let body = buf.slice(headEnd + 4);
        const te = /transfer-encoding:\s*chunked/i.test(head);
        const cl = /content-length:\s*(\d+)/i.test(head) ? +RegExp.$1 : -1;
        if (te) { if (body.indexOf('\r\n0\r\n\r\n') < 0) return; }
        else if (cl >= 0 && body.length < cl) return;
        cleanup();
        if (te) {
          let outStr = '', rest = body;
          try {
            while (true) {
              const i = rest.indexOf('\r\n');
              if (i < 0) break;
              const n = parseInt(rest.slice(0, i).toString(), 16);
              if (!n) break;
              outStr += rest.slice(i + 2, i + 2 + n).toString();
              rest = rest.slice(i + 2 + n + 2);
            }
            body = Buffer.from(outStr);
          } catch (e) { return reject(e); }
        } else if (cl >= 0) body = body.slice(0, cl);
        resolve({ status, body: body.toString() });
      };
      const onErr = (e) => { cleanup(); reject(e); };
      const cleanup = () => {
        clearTimeout(timer);
        sock.removeListener('data', onData);
        sock.removeListener('error', onErr);
        sock.removeListener('close', onClose);
      };
      const onClose = () => { cleanup(); reject(new Error('closed')); };
      sock.on('data', onData);
      sock.on('error', onErr);
      sock.on('close', onClose);
      sock.write('GET ' + urlPath + ' HTTP/1.1\r\nHost: ' + HOST + '\r\nUser-Agent: Mozilla/5.0\r\nAccept: */*\r\nConnection: keep-alive\r\n\r\n');
    });
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hasCJK = (s) => /[\u4e00-\u9fff]/.test(s || '');

/* 清理机翻噪声：括号不配对、重复片段、英文分号 */
function cleanZh(v) {
  let s = String(v || '').trim();
  if (s.endsWith('）') && s.indexOf('（') < 0) s = s.replace(/）$/, '');
  s = s.replace(/\s+/g, ' ');
  const parts = s.split(/[;；]/).map((x) => x.trim()).filter(Boolean);
  const seen = new Set();
  const out = [];
  parts.forEach((p) => { if (!seen.has(p)) { seen.add(p); out.push(p); } });
  s = out.join('；');
  if (!s || !hasCJK(s)) return '';
  return s;
}

async function translateBatch(tunnel, list) {
  const qs = list.map((s) => 'q=' + encodeURIComponent(s)).join('&');
  const urlPath = '/translate_a/t?client=dict-chrome-ex&sl=en&tl=zh-CN&' + qs;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const r = await tunnel.ensure().then(() => tunnel.get(urlPath));
      if (r.status !== 200) { await sleep(1200 * (attempt + 1)); tunnel.drop(); continue; }
      const j = JSON.parse(r.body);
      const arr = Array.isArray(j) && j.length === 1 && Array.isArray(j[0]) ? j[0] : j;
      if (Array.isArray(arr) && arr.length === list.length) return arr;
      return null;
    } catch (e) {
      tunnel.drop();
      await sleep(600 * (attempt + 1));
    }
  }
  return null;
}

async function worker(tunnel, queue, cache, stats) {
  while (queue.length) {
    const batch = queue.shift();
    if (!batch) break;
    const need = batch.filter((s) => !cache[s]);
    if (!need.length) { stats.done += batch.length; continue; }
    const arr = await translateBatch(tunnel, need);
    if (arr) {
      need.forEach((s, i) => {
        const zh = cleanZh(arr[i]);
        if (!zh || zh === s) { stats.empty++; return; }
        cache[s] = zh;
        stats.ok++;
      });
    } else {
      stats.batchFail++;
      for (const s of need) {
        if (cache[s]) continue;
        const one = await translateBatch(tunnel, [s]);
        const zh = one && cleanZh(one[0]);
        if (zh && zh !== s) { cache[s] = zh; stats.ok++; } else stats.fail++;
        await sleep(120);
      }
    }
    stats.done += batch.length;
    if (stats.done % 400 < batch.length) {
      save(cache);
      console.log('done ' + stats.done + '/' + stats.total + ' ok=' + stats.ok +
        ' empty=' + stats.empty + ' fail=' + stats.fail + ' batchFail=' + stats.batchFail);
    }
  }
}

function makeBatches(list) {
  const out = [];
  let cur = [];
  let bytes = 0;
  list.forEach((s) => {
    const add = encodeURIComponent(s).length + 3;
    if (cur.length >= BATCH || bytes + add > MAX_URL) {
      if (cur.length) out.push(cur);
      cur = [];
      bytes = 0;
    }
    cur.push(s);
    bytes += add;
  });
  if (cur.length) out.push(cur);
  return out;
}

function save(cache) {
  fs.writeFileSync(OUT, JSON.stringify(cache), 'utf8');
}

(async () => {
  let cache = {};
  if (fs.existsSync(OUT)) {
    try { cache = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch (e) { console.log('cache reset', e.message); }
  }
  const all = collect();
  const todo = all.filter((s) => !cache[s]);
  console.log('glosses=' + all.length + ' cached=' + Object.keys(cache).length + ' todo=' + todo.length);
  if (!todo.length) return;
  const queue = makeBatches(todo);
  console.log('batches=' + queue.length);
  const stats = { total: todo.length, done: 0, ok: 0, empty: 0, fail: 0, batchFail: 0 };
  const tunnels = [];
  for (let i = 0; i < CONCURRENCY; i++) tunnels.push(new Tunnel());
  await Promise.all(tunnels.map((t) => worker(t, queue, cache, stats)));
  tunnels.forEach((t) => t.drop());
  save(cache);
  console.log('FINISHED', JSON.stringify(stats), 'kept=' + Object.keys(cache).length);
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
