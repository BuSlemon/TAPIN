# -*- coding: utf-8 -*-
"""四套词库验收：分类数量、抽词来源、学习/统计/通知回归（file:// 加载）"""
import os, json
from playwright.sync_api import sync_playwright

URL = 'file:///F:/Documents/Trae-CN/temp_20261119_02/index.html'
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'artifacts', 'reference', 'tapin')
os.makedirs(OUT, exist_ok=True)

SETS = [['ja', 'jlpt-n5'], ['ja', 'ja-it'], ['ja', 'ja-trade'],
        ['en', 'cefr-b1'], ['en', 'toefl'], ['en', 'tem8']]

def main():
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='chrome', headless=True)
        ctx = browser.new_context(viewport={'width': 430, 'height': 932}, device_scale_factor=2,
                                  locale='zh-CN', timezone_id='Asia/Shanghai')
        ctx.route('**/sw.js', lambda r: r.abort())
        page = ctx.new_page()
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(URL, wait_until='load', timeout=120000)
        page.wait_for_function(
            "window.WF && WF.Store && WF.Store.db() && WF.Store.allWords().length > 20000",
            timeout=120000)
        page.wait_for_timeout(500)

        counts = page.evaluate("""() => {
          const S = WF.Store, out = {};
          (WF.DICTS || []).forEach(d => {
            const st = S.dictStats(d.id);
            out[d.id] = { name: d.name, lang: d.lang, kind: d.kind, total: st.total };
          });
          return { dicts: out, all: S.allWords().length,
                   ja: S.wordsOfLang('ja').length, en: S.wordsOfLang('en').length,
                   extras: !!WF.CORPUS_EXTRAS };
        }""")
        print('COUNTS', json.dumps(counts, ensure_ascii=False))

        probes = page.evaluate("""(sets) => {
          const S = WF.Store, out = {};
          sets.forEach(([lang, dictId]) => {
            S.savePlan(lang, { dictId: dictId });
            const q = S.queueOf(lang);
            const items = ((q && q.items) || []).slice(0, 5).map(it => {
              const w = S.word(it.wordId);
              const zh = (w.senses || []).map(s => s.defZh || s.def).filter(Boolean)[0] || '';
              return { id: w.id, spelling: w.spelling, level: w.level,
                       dicts: w.dicts.slice(), zh: zh };
            });
            out[lang + '|' + dictId] = {
              queueDictId: q && q.dictId,
              total: q ? q.items.length : 0,
              allInDict: items.length > 0 && items.every(x => x.dicts.indexOf(dictId) >= 0),
              items: items
            };
          });
          return out;
        }""", SETS)
        print('PROBES', json.dumps(probes, ensure_ascii=False))

        notif = page.evaluate("""() => {
          const S = WF.Store;
          S.setActiveLang('en');
          S.savePlan('en', { dictId: 'toefl' });
          const ids = WF.Notify.candidates().slice(0, 20);
          const words = ids.map(id => S.word(id)).filter(Boolean);
          return { n: words.length,
                   inDict: words.filter(w => w.dicts.indexOf('toefl') >= 0).length,
                   sample: words.slice(0, 4).map(w => w.spelling) };
        }""")
        print('NOTIF', json.dumps(notif, ensure_ascii=False))

        # 辞书页：日语专题
        page.evaluate("WF.Store.setActiveLang('ja'); WF.App.go('dict')")
        page.wait_for_timeout(800)
        page.locator('.dict-card[data-dict="ja-biz"]').scroll_into_view_if_needed()
        page.wait_for_timeout(400)
        page.screenshot(path=os.path.join(OUT, 'D01-dict-ja-topics.png'))
        # 词表：IT 专题
        page.evaluate("WF.App.go('dict-words', { dictId: 'ja-it' })")
        page.wait_for_timeout(700)
        page.screenshot(path=os.path.join(OUT, 'D02-dict-ja-it-words.png'))
        # 辞书页：英语考试
        page.evaluate("WF.Store.setActiveLang('en'); WF.App.go('dict')")
        page.wait_for_timeout(800)
        page.locator('.dict-card[data-dict="toefl"]').scroll_into_view_if_needed()
        page.wait_for_timeout(400)
        page.screenshot(path=os.path.join(OUT, 'D03-dict-en-exams.png'))
        page.evaluate("WF.App.go('dict-words', { dictId: 'tem8' })")
        page.wait_for_timeout(700)
        page.screenshot(path=os.path.join(OUT, 'D04-dict-en-tem8-words.png'))
        # 统计页词库分布
        page.evaluate("WF.App.go('stats')")
        page.wait_for_timeout(800)
        page.screenshot(path=os.path.join(OUT, 'D05-stats-dicts.png'))
        # 学习页（英语考试抽词）
        page.evaluate("WF.Store.setActiveLang('en'); WF.Store.savePlan('en', { dictId: 'toefl' })")
        start = page.evaluate("""() => {
          const s = WF.Store.startSession('en');
          if (!s) return null;
          WF.App.go('study', { sessionId: s.id });
          return s.id;
        }""")
        page.wait_for_timeout(1200)
        page.screenshot(path=os.path.join(OUT, 'D06-study-toefl.png'))
        study = page.evaluate("""() => {
          const S = WF.Store;
          const sessId = S.db().currentSession['en'];
          const sess = sessId ? S.session(sessId) : null;
          const it = sess && sess.items ? sess.items[sess.cursor || 0] : null;
          const wid = it ? (it.wordId || (it.question && it.question.wordId)) : null;
          const w = wid ? S.word(wid) : null;
          return { hasSession: !!sess, word: w ? w.spelling : '',
                   dicts: w ? w.dicts.slice() : [], type: it && it.question ? it.question.type : '' };
        }""")
        print('STUDY', json.dumps(study, ensure_ascii=False))

        # 学习 → 结算 → 次日复习队列回归（英/日两套独立词库）
        regress = page.evaluate("""(plans) => {
          const S = WF.Store, out = {};
          plans.forEach(([lang, dictId]) => {
            S.setActiveLang(lang);
            S.savePlan(lang, { dictId: dictId });
            const sess = S.startSession(lang);
            if (!sess) { out[lang] = { error: 'no-session' }; return; }
            sess.items.forEach((it, i) => S.recordAnswer(sess.id, i, {
              correct: true, choiceId: it.question.answerId, timeMs: 1200 }));
            const st = S.settleFormal(sess.id);
            const committed = S.commitSettlement(st.id);
            const q2 = S.buildQueue(lang, true);
            out[lang] = {
              dictId: dictId, items: sess.items.length, maxCombo: sess.maxCombo,
              score: st.formalScore, grade: st.formalGrade,
              exp: committed.expGained,
              reviewInNextQueue: q2.items.filter(x => x.kind === 'review').length,
              learned: S.dictStats(dictId).learned,
              otherLangTotal: lang === 'en' ? S.dictStats('jlpt-n5').total : S.dictStats('cefr-b1').total
            };
          });
          return out;
        }""", [['en', 'toefl'], ['ja', 'ja-trade']])
        print('REGRESS', json.dumps(regress, ensure_ascii=False))

        # 统计页（学习后）确认通用/专项分组渲染
        page.evaluate("WF.Store.setActiveLang('en'); WF.App.go('stats')")
        page.wait_for_timeout(800)
        stats_en = page.evaluate("() => document.body.innerText")
        page.screenshot(path=os.path.join(OUT, 'D07-stats-after.png'))
        page.evaluate("WF.Store.setActiveLang('ja'); WF.App.go('stats')")
        page.wait_for_timeout(800)
        stats_ja = page.evaluate("() => document.body.innerText")
        print('STATS_GROUPS', json.dumps({
            'en_hasGeneral': '通用词库' in stats_en,
            'en_hasSpecial': '专项词库' in stats_en,
            'en_hasToefl': 'TOEFL' in stats_en,
            'ja_hasSpecial': '专项词库' in stats_ja,
            'ja_hasTrade': '外贸日语' in stats_ja,
        }, ensure_ascii=False))
        page.screenshot(path=os.path.join(OUT, 'D08-stats-ja.png'))
        print('ERRORS', json.dumps(errors, ensure_ascii=False))
        browser.close()

if __name__ == '__main__':
    main()
