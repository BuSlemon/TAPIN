# -*- coding: utf-8 -*-
"""构建英语考试词库与日语专题词库（真实数据，非演示）

数据源：
  * JMdict 3.6.2 full（EDRDG, CC BY-SA 4.0）——日语专题分类依据 <field>/<misc> 标签与词头关键词
  * ECDICT 1.0.28（MIT）——英语词条的释义/音标/词频，以及 gk/cet4/cet6/ky/ielts/toefl 考试标签
  * KyleBing/english-vocabulary（BSD-3-Clause, commit 见报告）——TEM-4 / TEM-8 词表、音标与例句

产物：
  * data/corpus-index.js  —— 专题/考试索引 + 基础词库未覆盖的新词条（紧凑元组）
  * tools/import/exam_topic_report.json —— 每个分类的数量、来源、样本与验证结果

运行：python tools/import/build_exam_topics.py
"""
import json
import os
import re
import sqlite3
import subprocess
import sys
import tarfile
import zipfile
from datetime import datetime, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_corpus as bc  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
CACHE = os.path.join(ROOT, 'tools', 'import', '.cache')
KB_REPO = os.path.join(CACHE, 'gh-kb')
OUT_JS = os.path.join(ROOT, 'data', 'corpus-index.js')
OUT_REPORT = os.path.join(ROOT, 'tools', 'import', 'exam_topic_report.json')

BAD_MISC = {
    'surname', 'place', 'person', 'work', 'company', 'product', 'organization',
    'given', 'group', 'char', 'creature', 'deity', 'myth', 'leg', 'obj'
}

# ------------------------------------------------------------------ 日语专题
# fields：JMdict <field> 标签；kws：词头/假名关键词；misc：<misc> 标签
TOPICS = [
    dict(id='ja-biz', name='商务日语', kind='field',
         fields={'bus', 'econ', 'finc', 'stockm'}, kws=[], misc=set(), cap=900,
         rule='JMdict field ∈ {bus, econ, finc, stockm}'),
    dict(id='ja-trade', name='外贸日语', kind='kw',
         fields=set(),
         kws=['貿易', '輸出', '輸入', '関税', '通関', '為替', '決済', '見積', '納期',
              '契約書', '船積', 'インボイス', '荷為替', '保税', '通商', '外貨', '商社',
              '発注', '受注', '納品', '成約', '信用状', '取引先', '輸出業', '輸入業'],
         gloss=['trade', 'exports?', 'imports?', 'customs', 'tariffs?', 'foreign exchange',
                'letter of credit', 'shipment', 'quotation', 'invoice'],
         misc=set(), cap=500,
         rule='JMdict 词头关键词或英文释义含贸易/通关/结算/订单语义（派生规则，非官方考纲）'),
    dict(id='ja-travel', name='旅游日语', kind='kw',
         fields=set(),
         kws=['旅行', '観光', '旅館', 'ホテル', '宿泊', '空港', '温泉', '案内', '観光地',
              'パスポート', 'ビザ', '搭乗', '予約', '土産', '名所', '景色', '見学'],
         misc=set(), cap=400, rule='JMdict 词头含旅行/观光/住宿/交通枢纽等关键词'),
    dict(id='ja-food', name='餐饮服务', kind='mixed',
         fields={'food'},
         kws=['料理', '飲食', 'メニュー', '注文', '定食', '居酒屋', '喫茶', 'カフェ',
              'レストラン', '給仕', '厨房', '味付け', '食材'],
         misc=set(), cap=1500, rule='JMdict field=food 或词头含餐饮服务关键词'),
    dict(id='ja-work', name='职场日语', kind='kw',
         fields=set(),
         kws=['会社', '会議', '上司', '部下', '同僚', '出張', '残業', '給料', '面接',
              '採用', '退職', '昇進', '部署', '名刺', '報告書', '打ち合わせ', '就職',
              '転職', '職場', '勤務'],
         misc=set(), cap=600, rule='JMdict 词头含职场/人事/会议等关键词'),
    dict(id='ja-daily', name='日常会话', kind='misc',
         fields=set(), kws=[], misc={'col', 'fam'}, cap=1200,
         rule='JMdict misc ∈ {col, fam}（口语/亲近语体标签）'),
    dict(id='ja-shop', name='购物与生活', kind='kw',
         fields=set(),
         kws=['買う', '売る', '買い物', '値段', '割引', '^レジ', 'レジ袋', 'レジスター',
              '商品', '返品', 'レシート',
              'スーパー', 'コンビニ', '会計', '試着', '商店', '市場', '売場', '店員',
              '店舗', '店主', '売店', '特売', '在庫', '棚卸', 'セール', '値引き'],
         misc=set(), cap=900, rule='JMdict 词头含购物/店铺/结算等关键词'),
    dict(id='ja-transit', name='交通与出行', kind='mixed',
         fields={'rail', 'aviat', 'motor'},
         kws=['電車', '地下鉄', '^バス', '駅', '切符', '乗り換え', '運転', '道路', '信号',
              '駐車', '飛行機', '新幹線', '改札', '出発', '到着', '運賃', '定期券'],
         misc=set(), cap=800,
         rule='JMdict field ∈ {rail, aviat, motor} 或词头含交通出行关键词（^ 为整词匹配）'),
    dict(id='ja-it', name='IT 与计算机', kind='field',
         fields={'comp', 'internet', 'telec'}, kws=[], misc=set(), cap=3000,
         rule='JMdict field ∈ {comp, internet, telec}'),
    dict(id='ja-acad', name='学术与专业表达', kind='field',
         fields={'ling', 'math', 'physics', 'chem', 'biol', 'phil', 'stat', 'geol',
                 'astron', 'law'},
         kws=[], misc=set(), cap=3000,
         rule='JMdict field ∈ {ling, math, physics, chem, biol, phil, stat, geol, astron, law}'),
]

# ------------------------------------------------------------------ 英语考试
EXAMS = [
    dict(id='gk', name='高考英语', label='高考', tag='gk',
         source='ECDICT 1.0.28 考试标签 gk', license='MIT (ECDICT)', cap=None),
    dict(id='cet4', name='CET-4 四级', label='CET-4', tag='cet4',
         source='ECDICT 1.0.28 考试标签 cet4', license='MIT (ECDICT)', cap=None),
    dict(id='cet6', name='CET-6 六级', label='CET-6', tag='cet6',
         source='ECDICT 1.0.28 考试标签 cet6', license='MIT (ECDICT)', cap=None),
    dict(id='tem4', name='TEM-4 专四', label='TEM-4', tag=None,
         source='KyleBing/english-vocabulary 专四词表', license='BSD-3-Clause', cap=None),
    dict(id='tem8', name='TEM-8 专八', label='TEM-8', tag=None,
         source='KyleBing/english-vocabulary 专八词表', license='BSD-3-Clause', cap=None),
    dict(id='ky', name='考研英语', label='考研', tag='ky',
         source='ECDICT 1.0.28 考试标签 ky', license='MIT (ECDICT)', cap=None),
    dict(id='ielts', name='IELTS 雅思', label='IELTS', tag='ielts',
         source='ECDICT 1.0.28 考试标签 ielts', license='MIT (ECDICT)', cap=None),
    dict(id='toefl', name='TOEFL 托福', label='TOEFL', tag='toefl',
         source='ECDICT 1.0.28 考试标签 toefl', license='MIT (ECDICT)', cap=None),
]

WORD_RE = re.compile(r"^[a-z][a-z'\-]*$")


def load_base(path, var):
    s = open(path, encoding='utf-8').read()
    anchor = 'W.%s = ' % var
    i = s.index(anchor) + len(anchor)
    j = s.rindex(']') + 1
    return json.loads(s[i:j])


def has_kanji(s):
    return any('\u4e00' <= ch <= '\u9fff' for ch in s or '')


def is_short_kata(s):
    """全片假名且长度 ≤3 的关键词，需按前缀匹配（子串会误伤 プレジデント 之类）。"""
    if not s or len(s) > 3:
        return False
    return all('\u30a1' <= ch <= '\u30fa' or ch == 'ー' for ch in s)


def entry_text(entry):
    parts = [k.get('text') or '' for k in entry.get('kanji') or []]
    parts += [k.get('text') or '' for k in entry.get('kana') or []]
    return ''.join(parts)


def entry_texts(entry):
    out = [k.get('text') for k in entry.get('kanji') or [] if k.get('text')]
    out += [k.get('text') for k in entry.get('kana') or [] if k.get('text')]
    return out


def entry_glosses(entry):
    out = []
    for sense in entry.get('sense') or []:
        for g in sense.get('gloss') or []:
            if g.get('lang') == 'eng' and g.get('text'):
                out.append(g['text'])
    return out


def primary_glosses(entry):
    """仅取第一个有英文释义的义项，避免次要义项里的 trade 把无关词拉进专题。"""
    for sense in entry.get('sense') or []:
        out = [g['text'] for g in sense.get('gloss') or []
               if g.get('lang') == 'eng' and g.get('text')]
        if out:
            return out
    return []


def entry_misc(entry):
    out = set()
    for sense in entry.get('sense') or []:
        out.update(sense.get('misc') or [])
    return out


def entry_fields(entry):
    out = set()
    for sense in entry.get('sense') or []:
        out.update(sense.get('field') or [])
    return out


BAD_POS = {'prt', 'aux', 'aux-v', 'aux-adj', 'ctr', 'suf', 'pref', 'cop'}


def entry_pos(entry):
    out = set()
    for sense in entry.get('sense') or []:
        out.update(sense.get('partOfSpeech') or [])
    return out


def jmdict_ok(entry):
    kana = [k for k in entry.get('kana') or [] if k.get('text')]
    if not kana:
        return False
    if entry_misc(entry) & BAD_MISC:
        return False
    pos = entry_pos(entry)
    # 排除助词/助动词/量词/词缀/系词等无实义词条；片假名词条（如 IT 术语）保留
    if not pos or pos <= BAD_POS:
        return False
    return bool(entry_glosses(entry))


def freq_rank(entry):
    rank = 999999
    for k in (entry.get('kanji') or []) + (entry.get('kana') or []):
        c = k.get('common')
        if isinstance(c, dict):
            v = c.get('value')
        elif c is True:
            v = 0
        else:
            v = None
        if isinstance(v, int):
            rank = min(rank, v)
    return rank


def make_ja_tuple(entry, ecdict, examples, spelling=None, kana=None):
    spelling = spelling or bc.entry_spelling(entry)
    kana = kana or bc.entry_kana(entry)
    if not spelling or not kana:
        return None
    senses = []
    antonyms = []
    for sense in (entry.get('sense') or [])[:6]:
        glosses = [g.get('text') for g in sense.get('gloss') or [] if g.get('lang') == 'eng']
        glosses = [g for g in glosses if g]
        if not glosses:
            continue
        zh = ''
        for g in glosses[:3]:
            zh = ecdict.zh_of_gloss(g)
            if zh:
                break
        senses.append([bc.pos_ja(sense.get('partOfSpeech')), '; '.join(glosses[:3]), zh])
        antonyms.extend(bc.flatten_links(sense.get('antonym')))
    if not senses or not any(s[2] for s in senses):
        return None
    forms = [k['text'] for k in entry.get('kanji') or [] if k.get('text') != spelling][:4]
    readings = []
    for k in entry.get('kana') or []:
        t = k.get('text')
        if t and t != kana and t not in readings:
            readings.append(t)
    row = {
        'id': 'ja-jmdict-' + entry['id'],
        'spelling': spelling,
        'kana': kana,
        'romaji': bc.romanize(kana),
        'level': '',
        'pos': senses[0][0],
        'senses': senses,
        'example': examples.get(entry['id']),
        'forms': forms,
        'readings': readings[:4],
        'antonyms': [x for x in dict.fromkeys(antonyms)][:4],
        'dicts': [],
        'zh': True,
    }
    return bc.tuple_ja(row)


# ------------------------------------------------------------------ 英语数据
def load_kylebing(name):
    path = 'full_line_jsonl/full/正序/%s.jsonl' % name
    out = subprocess.run(['git', '-C', KB_REPO, 'show', 'HEAD:' + path],
                         capture_output=True)
    if out.returncode != 0:
        raise RuntimeError('git show failed: ' + path)
    data = []
    for line in out.stdout.decode('utf-8-sig').splitlines():
        line = line.strip()
        if not line:
            continue
        try:
            o = json.loads(line)
        except Exception:
            continue
        word = o.get('headWord') or ''
        content = ((o.get('content') or {}).get('word') or {}).get('content') or {}
        data.append((word, content))
    return data


def kb_senses(content):
    senses = []
    for t in content.get('trans') or []:
        zh = (t.get('tranCn') or '').strip()
        pos = bc.normalize_pos_en((t.get('pos') or '').strip())
        en = (t.get('tranOther') or '').strip()
        if not zh:
            continue
        group = []
        for frag in re.split(r'[,，;；、]', zh):
            frag = bc.clean_fragment(frag)
            if frag and len(frag) <= 24:
                group.append([pos or 'other', frag, ''])
        if group and en:
            group[-1][2] = en[:160]
        senses.extend(group)
    return senses[:6]


def kb_example(content):
    for s in ((content.get('sentence') or {}).get('sentences') or []):
        en = (s.get('sContent') or '').strip()
        zh = (s.get('sCn') or '').strip()
        if en:
            return [en, '', zh, 'KyleBing/english-vocabulary']
    return None


def make_en_tuple(key, spelling, row, kb, dicts):
    phonetic = ''
    if kb:
        phonetic = (kb.get('usphone') or kb.get('phone') or '').strip()
    if not phonetic and row:
        phonetic = (row[1] or '').strip()
    ipa = ''
    if phonetic:
        ipa = phonetic if phonetic.startswith('/') else '/' + phonetic + '/'

    senses = []
    if kb:
        senses = kb_senses(kb)
    if not senses and row:
        for line in (row[3] or '').split('\n'):
            pos_raw, text = bc.split_pos(line)
            if not text:
                continue
            for frag in re.split(r'[,，;；、]', text):
                frag = bc.clean_fragment(frag)
                if not frag or len(frag) > 24:
                    continue
                senses.append([bc.normalize_pos_en(pos_raw) or 'other', frag, ''])
    senses = [s for s in senses if s[1]][:6]
    if not senses:
        return None

    def_en = []
    if row:
        for line in (row[2] or '').split('\n'):
            _, text = bc.split_pos(line)
            text = bc.clean_fragment(text)
            if text:
                def_en.append(text)
    for s in senses:
        if not s[2] and def_en:
            s[2] = def_en.pop(0)

    example = kb_example(kb) if kb else None
    freq = 0
    if row:
        vals = [v for v in ((row[6] or 0), (row[7] or 0)) if v]
        freq = min(vals) if vals else 0
    forms = []
    if row:
        exmap = {}
        for part in (row[5] or '').split('/'):
            if ':' in part:
                k, v = part.split(':', 1)
                exmap[k.strip()] = v.strip()
        if exmap.get('p') or exmap.get('d') or exmap.get('i') or exmap.get('3'):
            forms = [exmap.get('p', ''), exmap.get('d', ''), exmap.get('i', ''), exmap.get('3', '')]
        elif exmap.get('s'):
            forms = [exmap['s']]

    labels = []
    for e in EXAMS:
        if e['id'] in dicts:
            labels.append(e['label'])
    return [
        'en-' + key,
        spelling,
        ipa,
        labels[0] if labels else '',
        senses[0][0],
        senses,
        example,
        [f for f in forms if f],
        [],
        [],
        freq,
        sorted(dicts),
        [],
    ]


def main():
    report = {
        'generatedAt': datetime.now(timezone.utc).isoformat(),
        'sources': {},
        'jaTopics': {},
        'enExams': {},
        'validation': {},
    }

    print('[1/5] 加载基础词库…')
    base_ja = load_base(os.path.join(ROOT, 'data', 'corpus-ja.js'), 'JA_CORPUS')
    base_en = load_base(os.path.join(ROOT, 'data', 'corpus-en.js'), 'EN_CORPUS')
    base_ja_ids = {t[0] for t in base_ja}
    base_en_spell = {t[1].lower() for t in base_en}
    print('    基础日语 %d 条，基础英语 %d 条' % (len(base_ja), len(base_en)))

    print('[2/5] 读取 JMdict / 例句 / ECDICT…')
    t = tarfile.open(os.path.join(CACHE, 'jmdict_full.bin'))
    jm = json.loads(t.extractfile(t.getnames()[0]).read())
    jm_words = jm['words']
    jm_version = jm.get('version')
    examples, _ = bc.load_examples()
    ecdict = bc.Ecdict(os.path.join(CACHE, 'ecdict.db'))
    print('    JMdict %d 条，version=%s' % (len(jm_words), jm_version))

    print('[3/5] 归类日语专题…')
    candidates = []
    for entry in jm_words:
        if not jmdict_ok(entry):
            continue
        candidates.append((entry, entry_text(entry), entry_texts(entry),
                           entry_fields(entry), entry_misc(entry),
                           [g.lower() for g in primary_glosses(entry)]))
    print('    可归类的实义词条 %d' % len(candidates))

    topic_index = {}
    topic_rows = {}
    base_ja_spell = {row[1] for row in base_ja}
    new_row_by_seq = {}       # JMdict 条目 id -> 已导入的新词行（同一条目可属多个专题）
    new_spell_owner = {}      # 新词拼写 -> JMdict 条目 id（识别不同条目的同形词）
    for topic in TOPICS:
        plain = [k for k in topic['kws'] if not k.startswith('^')]
        # 短片假名关键词（≤3 字）用前缀匹配，避免 レジ 命中 プレジデント 这类子串误挂
        pref = [k for k in plain if is_short_kata(k)]
        subs = [k for k in plain if k not in pref]
        exact = set(k[1:] for k in topic['kws'] if k.startswith('^'))
        gre = None
        if topic.get('gloss'):
            # 只匹配释义开头，避免 "bad custom"、"trade-in" 之类的短语把无关词拉进专题
            gre = re.compile(r'(?:%s)(?![a-z\-])' % '|'.join(topic['gloss']))
        matched = []
        for entry, text, texts, fields, misc, gl in candidates:
            hit = False
            if topic['fields'] and (fields & topic['fields']):
                hit = True
            if not hit and topic['misc'] and (misc & topic['misc']):
                hit = True
            if not hit and subs and any(k in text for k in subs):
                hit = True
            if not hit and pref and any(t.startswith(k) for k in pref for t in texts):
                hit = True
            if not hit and exact and any(t in exact for t in texts):
                hit = True
            if not hit and gre and any(gre.match(g) for g in gl):
                hit = True
            if hit:
                matched.append(entry)
        matched.sort(key=lambda e: (freq_rank(e), e['id']))
        base_hit = [e for e in matched if ('ja-jmdict-' + e['id']) in base_ja_ids]
        new_hit = [e for e in matched if ('ja-jmdict-' + e['id']) not in base_ja_ids]

        picks = []
        added = 0
        linked = 0
        skipped_no_zh = 0
        skipped_homograph = 0
        # 先收专题新增词（更贴近专题本身），再用基础库中命中标签的词补足，避免首屏全是通用高频词
        for entry in new_hit:
            if len(picks) >= topic['cap']:
                break
            seq = entry['id']
            if seq in new_row_by_seq:
                # 同一条目已在其它专题导入，直接复用同一条词，追加归属
                picks.append((new_row_by_seq[seq][0], new_row_by_seq[seq][1]))
                linked += 1
                continue
            spell = bc.entry_spelling(entry)
            if not spell:
                continue
            # 同形不同条目（含与基础库撞形）不合并，否则会把无关义项挂到该分类下
            if spell in base_ja_spell or spell in new_spell_owner:
                skipped_homograph += 1
                continue
            row = make_ja_tuple(entry, ecdict, examples, spelling=spell)
            if not row:
                skipped_no_zh += 1
                continue
            new_row_by_seq[seq] = (row[0], spell)
            new_spell_owner[spell] = seq
            topic_rows[row[0]] = row
            picks.append((row[0], spell))
            added += 1
        for entry in base_hit:
            if len(picks) >= topic['cap']:
                break
            picks.append(('ja-jmdict-' + entry['id'], bc.entry_spelling(entry)))
        capped = len(picks) >= topic['cap']
        for wid, _ in picks:
            topic_index.setdefault(wid, [])
            if topic['id'] not in topic_index[wid]:
                topic_index[wid].append(topic['id'])
        samples = [sp for _, sp in picks[:3]]
        report['jaTopics'][topic['id']] = {
            'name': topic['name'], 'rule': topic['rule'],
            'matched': len(matched), 'fromBase': len(base_hit), 'newEntries': added,
            'linkedExisting': linked,
            'skippedNoZh': skipped_no_zh,
            'skippedHomograph': skipped_homograph,
            'capped': capped, 'total': len(picks), 'samples': samples,
        }
        print('    %-10s 命中 %5d  基础 %4d  新增 %4d  复用 %4d  同形跳过 %4d  总计 %4d%s' % (
            topic['id'], len(matched), len(base_hit), added, linked, skipped_homograph,
            len(picks), '（达到上限）' if capped else ''))

    print('[4/5] 构建英语考试索引…')
    exam_index = {}
    exam_rows = {}
    cur = ecdict.cur
    for exam in EXAMS:
        if not exam['tag']:
            continue
        rows = cur.execute(
            "select word, phonetic, definition, translation, pos, exchange, bnc, frq "
            "from stardict where (' ' || tag || ' ') like ? order by word",
            ('% ' + exam['tag'] + ' %',)).fetchall()
        kept = 0
        for r in rows:
            word = (r[0] or '').strip()
            key = word.lower()
            if not WORD_RE.match(key) or len(key) < 2 or len(key) > 30:
                continue
            if not (r[3] or '').strip():
                continue
            exam_index.setdefault(key, set()).add(exam['id'])
            kept += 1
        exam['_count'] = kept

    kb_meta = {}
    for exam, fname in ((EXAMS[3], '专四'), (EXAMS[4], '专八')):
        data = load_kylebing(fname)
        kept = 0
        for word, content in data:
            key = (word or '').strip().lower()
            if not WORD_RE.match(key) or len(key) < 2 or len(key) > 30:
                continue
            if not content.get('trans'):
                continue
            exam_index.setdefault(key, set()).add(exam['id'])
            kb_meta.setdefault(key, content)
            kept += 1
        exam['_count'] = kept
        commit = subprocess.run(['git', '-C', KB_REPO, 'rev-parse', 'HEAD'],
                                capture_output=True).stdout.decode().strip()
        kb_meta['_commit'] = commit

    added_en = 0
    skipped_en = 0
    for key in sorted(exam_index):
        ids = sorted(exam_index[key])
        if not ids:
            continue
        if key in base_en_spell:
            continue
        row = cur.execute(
            "select word, phonetic, definition, translation, pos, exchange, bnc, frq "
            "from stardict where word = ? limit 1", (key,)).fetchone()
        kb = kb_meta.get(key)
        tup = make_en_tuple(key, key, row, kb, ids)
        if not tup:
            skipped_en += 1
            continue
        exam_rows[tup[0]] = tup
        added_en += 1
    print('    考试索引 %d 词，其中新增词条 %d，跳过 %d' % (
        len(exam_index), added_en, skipped_en))

    for exam in EXAMS:
        members = sum(1 for k, v in exam_index.items() if exam['id'] in v)
        samples = [k for k, v in exam_index.items() if exam['id'] in v][:5]
        from_base = sum(1 for k, v in exam_index.items() if exam['id'] in v and k in base_en_spell)
        report['enExams'][exam['id']] = {
            'name': exam['name'], 'source': exam['source'], 'license': exam['license'],
            'rawTagged': exam.get('_count', 0), 'total': members,
            'fromBase': from_base, 'newEntries': members - from_base,
            'samples': samples,
        }

    # ---------------------------------------------------------------- 写文件
    print('[5/5] 写出 corpus-index.js…')
    payload = {
        'version': '2026.11.20',
        'jaTopicIndex': topic_index,
        'jaTopicCorpus': sorted(topic_rows.values(), key=lambda t: t[0]),
        'enExamIndex': {k: sorted(v) for k, v in sorted(exam_index.items())},
        'enExamCorpus': sorted(exam_rows.values(), key=lambda t: t[0]),
        'meta': {
            'generatedAt': report['generatedAt'],
            'jmdict': jm_version,
            'ecdict': '1.0.28',
            'kylebingCommit': kb_meta.get('_commit', ''),
            'kbRepo': 'KyleBing/english-vocabulary',
            'topics': report['jaTopics'],
            'exams': report['enExams'],
        },
    }
    js = json.dumps(payload, ensure_ascii=False, separators=(',', ':'))
    with open(OUT_JS, 'w', encoding='utf-8', newline='\n') as f:
        f.write('/* TAPIN 专项词库索引（自动生成，勿手改）\n'
                ' * 生成脚本：python tools/import/build_exam_topics.py\n'
                ' * 日语专题：JMdict 3.6.2 field/misc 标签与词头关键词\n'
                ' * 英语考试：ECDICT 1.0.28 考试标签 + KyleBing/english-vocabulary 专四专八词表\n'
                ' * 只包含基础词库未覆盖的新词条；已有词条仅追加分类归属，不重复计数。\n'
                ' */\n')
        f.write("(function (W) {\n  'use strict';\n  W.CORPUS_EXTRAS = ")
        f.write(js)
        f.write(';\n})(window.WF = window.WF || {});\n')

    # 验证：id/拼写唯一，新词条均有中文释义
    ids = [t[0] for t in payload['jaTopicCorpus']] + [t[0] for t in payload['enExamCorpus']]
    spells = [t[1] for t in payload['jaTopicCorpus']] + [t[1] for t in payload['enExamCorpus']]
    no_zh_ja = [t[0] for t in payload['jaTopicCorpus'] if not any(s[2] for s in t[6])]
    no_zh_en = [t[0] for t in payload['enExamCorpus'] if not any(s[1] for s in t[5])]
    report['validation'] = {
        'jsBytes': os.path.getsize(OUT_JS),
        'jaTopicCorpus': len(payload['jaTopicCorpus']),
        'enExamCorpus': len(payload['enExamCorpus']),
        'duplicateIds': len(ids) - len(set(ids)),
        'duplicateSpellings': len(spells) - len(set(spells)),
        'jaMissingZh': len(no_zh_ja),
        'enMissingZh': len(no_zh_en),
        'uniqueEnExamWords': len(exam_index),
        'uniqueJaTopicWords': len(topic_index),
    }
    report['sources'] = {
        'jmdict': {
            'repo': 'scriptin/jmdict-simplified',
            'release': '%s+20261116213322' % jm_version,
            'path': 'jmdict-eng-3.6.2.json (tools/import/.cache/jmdict_full.bin)',
            'license': 'CC BY-SA 4.0 (EDRDG)',
            'usage': '日语专题分类依据 field/misc 标签、词头关键词与英文释义',
        },
        'jmdict_examples': {
            'repo': 'scriptin/jmdict-simplified',
            'release': '%s+20261116213322' % jm_version,
            'path': 'jmdict-examples-eng-3.6.2.json (tools/import/.cache/jmdict_examples.bin)',
            'license': 'CC BY-SA 4.0 (JMdict examples, Tatoeba-derived)',
        },
        'ecdict': {
            'repo': 'skywind3000/ECDICT',
            'release': '1.0.28',
            'path': 'ecdict-sqlite-28.zip → stardict 表（word/phonetic/translation/pos/frq/tag）',
            'license': 'MIT',
            'usage': '英语考试标签 gk/cet4/cet6/ky/ielts/toefl；释义/音标/词频',
        },
        'kylebing': {
            'repo': 'KyleBing/english-vocabulary',
            'path': 'full_line_jsonl/full/正序/专四.jsonl、专八.jsonl',
            'commit': kb_meta.get('_commit', ''),
            'license': 'BSD-3-Clause',
            'usage': 'TEM-4 / TEM-8 词表、音标、例句',
        },
    }

    with open(OUT_REPORT, 'w', encoding='utf-8', newline='\n') as f:
        json.dump(report, f, ensure_ascii=False, indent=2)

    print('\n完成：%s (%.2f MB)' % (OUT_JS, os.path.getsize(OUT_JS) / 1024 / 1024))
    print('日语专题词条（去重）%d，新增元组 %d' % (len(topic_index), len(payload['jaTopicCorpus'])))
    print('英语考试词条（去重）%d，新增元组 %d' % (len(exam_index), len(payload['enExamCorpus'])))
    print('验证：重复 id %d，重复拼写 %d，缺中文释义 ja %d / en %d' % (
        report['validation']['duplicateIds'], report['validation']['duplicateSpellings'],
        len(no_zh_ja), len(no_zh_en)))


if __name__ == '__main__':
    main()
