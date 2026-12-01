#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""TAPIN 真实词库构建器（日语 + 英语）

输入：tools/import/.cache/ 下的真实开源数据（见 source_registry.json）
输出：
  - tools/import/tapin.db         统一多语言词库数据库（SQLite）
  - data/corpus-ja.js             日语紧凑词条（前端加载）
  - data/corpus-en.js             英语紧凑词条（前端加载）
  - tools/import/corpus_stats.json 实际统计（报告以此为准）

幂等：词条使用稳定 ID（日 ja-jmdict-<seq>，英 en-<normalized>），重复运行
结果一致；数据库导入先删除同语言词典数据再写入，用户相关表不受影响。
"""
import csv
import json
import os
import re
import sqlite3
import tarfile
import zipfile
from datetime import datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
PROJ = os.path.abspath(os.path.join(HERE, '..', '..'))
CACHE = os.path.join(HERE, '.cache')
DB_PATH = os.path.join(HERE, 'tapin.db')
STATS_PATH = os.path.join(HERE, 'corpus_stats.json')
REGISTRY = os.path.join(HERE, 'source_registry.json')
WORDS_JA = os.path.join(PROJ, 'data', 'words-ja.js')
WORDS_EN = os.path.join(PROJ, 'data', 'words-en.js')
OUT_JA = os.path.join(PROJ, 'data', 'corpus-ja.js')
OUT_EN = os.path.join(PROJ, 'data', 'corpus-en.js')

LEVEL_JA = ['N5', 'N4', 'N3', 'N2', 'N1']
LEVEL_EN = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2']
MAX_JA_UNRATED = 50000
MAX_EN_UNRATED = 1000


def cache(name):
    return os.path.join(CACHE, name)


# ----------------------------------------------------------------- 日语工具
KANA_ROMAJI = {
    'あ': 'a', 'い': 'i', 'う': 'u', 'え': 'e', 'お': 'o',
    'か': 'ka', 'き': 'ki', 'く': 'ku', 'け': 'ke', 'こ': 'ko',
    'が': 'ga', 'ぎ': 'gi', 'ぐ': 'gu', 'げ': 'ge', 'ご': 'go',
    'さ': 'sa', 'し': 'shi', 'す': 'su', 'せ': 'se', 'そ': 'so',
    'ざ': 'za', 'じ': 'ji', 'ず': 'zu', 'ぜ': 'ze', 'ぞ': 'zo',
    'た': 'ta', 'ち': 'chi', 'つ': 'tsu', 'て': 'te', 'と': 'to',
    'だ': 'da', 'ぢ': 'ji', 'づ': 'zu', 'で': 'de', 'ど': 'do',
    'な': 'na', 'に': 'ni', 'ぬ': 'nu', 'ね': 'ne', 'の': 'no',
    'は': 'ha', 'ひ': 'hi', 'ふ': 'fu', 'へ': 'he', 'ほ': 'ho',
    'ば': 'ba', 'び': 'bi', 'ぶ': 'bu', 'べ': 'be', 'ぼ': 'bo',
    'ぱ': 'pa', 'ぴ': 'pi', 'ぷ': 'pu', 'ぺ': 'pe', 'ぽ': 'po',
    'ま': 'ma', 'み': 'mi', 'む': 'mu', 'め': 'me', 'も': 'mo',
    'や': 'ya', 'ゆ': 'yu', 'よ': 'yo',
    'ら': 'ra', 'り': 'ri', 'る': 'ru', 'れ': 're', 'ろ': 'ro',
    'わ': 'wa', 'ゐ': 'i', 'ゑ': 'e', 'を': 'o', 'ん': 'n', 'ゔ': 'vu',
    'ぁ': 'a', 'ぃ': 'i', 'ぅ': 'u', 'ぇ': 'e', 'ぉ': 'o',
    'ゃ': 'ya', 'ゅ': 'yu', 'ょ': 'yo', 'ゎ': 'wa', 'っ': '', 'ー': '-'
}
KANA_COMBO = {
    'きゃ': 'kya', 'きゅ': 'kyu', 'きょ': 'kyo',
    'しゃ': 'sha', 'しゅ': 'shu', 'しょ': 'sho',
    'ちゃ': 'cha', 'ちゅ': 'chu', 'ちょ': 'cho',
    'にゃ': 'nya', 'にゅ': 'nyu', 'にょ': 'nyo',
    'ひゃ': 'hya', 'ひゅ': 'hyu', 'ひょ': 'hyo',
    'みゃ': 'mya', 'みゅ': 'myu', 'みょ': 'myo',
    'りゃ': 'rya', 'りゅ': 'ryu', 'りょ': 'ryo',
    'ぎゃ': 'gya', 'ぎゅ': 'gyu', 'ぎょ': 'gyo',
    'じゃ': 'ja', 'じゅ': 'ju', 'じょ': 'jo',
    'びゃ': 'bya', 'びゅ': 'byu', 'びょ': 'byo',
    'ぴゃ': 'pya', 'ぴゅ': 'pyu', 'ぴょ': 'pyo',
    'ぢゃ': 'ja', 'ぢゅ': 'ju', 'ぢょ': 'jo',
    'てぃ': 'ti', 'でぃ': 'di', 'とぅ': 'tu', 'どぅ': 'du',
    'ふぁ': 'fa', 'ふぃ': 'fi', 'ふぇ': 'fe', 'ふぉ': 'fo',
    'うぃ': 'wi', 'うぇ': 'we', 'うぉ': 'wo', 'ゔぁ': 'va', 'ゔぃ': 'vi',
    'ゔぇ': 've', 'ゔぉ': 'vo'
}
VOWELS = 'aeiou'


def kata_to_hira(text):
    out = []
    for ch in text:
        o = ord(ch)
        if 0x30A1 <= o <= 0x30F6:
            out.append(chr(o - 0x60))
        else:
            out.append(ch)
    return ''.join(out)


def romanize(kana):
    """假名 → 平文式罗马音（机械转写，非词典标注）。"""
    s = kata_to_hira(kana or '')
    out = []
    i = 0
    double_next = False
    while i < len(s):
        two = s[i:i + 2]
        if two in KANA_COMBO:
            token = KANA_COMBO[two]
            i += 2
        else:
            ch = s[i]
            if ch == 'っ':
                double_next = True
                i += 1
                continue
            token = KANA_ROMAJI.get(ch, '')
            i += 1
        if not token:
            continue
        if token == '-':
            if out and out[-1][-1:] in VOWELS:
                out.append(out[-1][-1])
            continue
        if double_next:
            if token[0] not in VOWELS and token[0] != 'n':
                if token.startswith('ch'):
                    token = 't' + token
                else:
                    token = token[0] + token
            double_next = False
        out.append(token)
    return ''.join(out)


POS_JA = [
    (('adj-na',), '形容动词'), (('adj-i', 'adj-ix'), '形容词（い）'), (('adj-no', 'adj-pn', 'adj-f'), '形容词'),
    (('adv', 'adv-to', 'n-adv'), '副词'), (('aux-v', 'aux-adj', 'aux'), '助动词'),
    (('conj',), '接续词'), (('ctr',), '量词'), (('exp',), '惯用表达'),
    (('int',), '感叹词'), (('num',), '数词'), (('pn',), '代词'),
    (('pref',), '前缀'), (('suf',), '后缀'), (('prt',), '助词'), (('cop',), '系词'),
    (('v1', 'v1-s'), '动词（一段）'), (('vk',), '动词（カ变）'), (('vz',), '动词（ズ变）'),
    (('vs-i', 'vs-s'), '动词（サ变）'), (('vs',), '名词・サ变'),
    (('vi', 'vt'), '动词'),
    (('v5',), '动词（五段）'),
    (('adj',), '形容词'), (('n',), '名词'), (('unc',), '未分类'),
]


def pos_ja(tags):
    tags = tags or []
    for prefixes, label in POS_JA:
        for t in tags:
            for p in prefixes:
                if t == p or t.startswith(p):
                    return label
    for t in tags:
        if t.startswith('v5'):
            return '动词（五段）'
    return '未分类'


def flatten_links(value):
    out = []
    for item in value or []:
        if isinstance(item, list):
            out.extend([str(x) for x in item])
        elif item:
            out.append(str(item))
    return out


# ----------------------------------------------------------------- 英语工具
POS_EN = [
    ('n', 'noun'), ('v', 'verb'), ('j', 'adjective'), ('a', 'adjective'), ('s', 'adjective'),
    ('r', 'adverb'), ('d', 'adverb'), ('p', 'preposition'), ('c', 'conjunction'),
    ('m', 'numeral'), ('u', 'pronoun'), ('i', 'interjection'), ('x', 'other'),
]


def normalize_pos_en(raw):
    raw = (raw or '').lower().strip('. ')
    if not raw:
        return ''
    first = re.split(r'[./]', raw)[0]
    table = {
        'n': 'noun', 'v': 'verb', 'vt': 'verb', 'vi': 'verb', 'j': 'adjective', 'a': 'adjective',
        'ad': 'adverb', 'adv': 'adverb', 'r': 'adverb', 'prep': 'preposition',
        'pron': 'pronoun', 'conj': 'conjunction', 'num': 'numeral', 'art': 'article',
        'int': 'interjection', 'aux': 'auxiliary', 'abbr': 'abbreviation', 'pl': 'noun',
        'pref': 'prefix', 'suf': 'suffix', 'phr': 'phrase'
    }
    return table.get(first, table.get(raw, raw))


POS_PREFIX_RE = re.compile(r'^(?:\[[^\]]*\]\s*)?((?:[a-zA-Z]{1,5}\.)+)\s*')


def split_pos(line):
    """拆分 ECDICT 释义行的词性前缀，例如 'n. 银行, 堤' → ('n', '银行, 堤')。"""
    m = POS_PREFIX_RE.match(line or '')
    if not m:
        return '', (line or '').strip()
    return m.group(1).rstrip('.'), line[m.end():].strip()


def clean_fragment(text):
    t = re.sub(r'\s+', ' ', text or '').strip(' 。.;；,，、')
    t = re.sub(r'^(?:\[[^\]]*\]|【[^】]*】)\s*', '', t)
    t = re.sub(r'^[（(][^）)]*[）)]\s*', '', t)
    return t


# ----------------------------------------------------------------- 基础加载
def manual_spellings(path, fn):
    src = open(path, encoding='utf-8-sig').read()
    return set(re.findall(r"\b%s\('([^']+)'" % fn, src))


def load_jlpt():
    seq_level = {}
    for lv in LEVEL_JA:
        with open(cache('jlpt_%s' % lv.lower()), encoding='utf-8-sig', newline='') as f:
            for row in csv.DictReader(f):
                seq = (row.get('jmdict_seq') or '').strip()
                if not seq:
                    continue
                cur = seq_level.get(seq)
                if cur is None or LEVEL_JA.index(lv) < LEVEL_JA.index(cur):
                    seq_level[seq] = lv
    return seq_level


def load_examples():
    z = zipfile.ZipFile(cache('jmdict_examples.bin'))
    data = json.loads(z.read(z.namelist()[0]))
    out = {}
    for w in data['words']:
        ex = None
        for sense in w.get('sense', []):
            for e in sense.get('examples', []) or []:
                ex = e
                break
            if ex:
                break
        if not ex:
            continue
        jpn = ''
        trans = {}
        for s in ex.get('sentences', []):
            if s.get('lang') == 'jpn':
                jpn = s.get('text') or ''
            elif s.get('lang'):
                trans[s['lang']] = s.get('text') or ''
        if jpn:
            src = 'Tatoeba' if (ex.get('source') or {}).get('type') == 'tatoeba' else 'JMdict examples'
            out[w['id']] = [jpn, trans.get('eng', ''), trans.get('zho', ''), src]
    return out, data.get('version')


def load_jmdict(path, needed):
    with open(path, 'rb') as f:
        magic = f.read(2)
    if magic == b'\x1f\x8b':
        t = tarfile.open(path)
        raw = t.extractfile(t.getnames()[0]).read()
    else:
        z = zipfile.ZipFile(path)
        raw = z.read(z.namelist()[0])
    data = json.loads(raw)
    keep = {}
    for w in data['words']:
        if w['id'] in needed:
            keep[w['id']] = w
    return keep, data.get('version'), data.get('dictDate')


def load_common_entries():
    z = zipfile.ZipFile(cache('jmdict_common.bin'))
    data = json.loads(z.read(z.namelist()[0]))
    return data.get('words') or [], data.get('version')


def entry_freq_rank(e):
    best = 99
    for group in (e.get('kanji') or []) + (e.get('kana') or []):
        for tag in group.get('tags') or []:
            m = re.match(r'nf(\d\d)$', tag)
            if m:
                best = min(best, int(m.group(1)))
            elif tag in ('news1', 'ichi1', 'spec1', 'gai1'):
                best = min(best, 10)
    return best


def entry_spelling(e):
    kanji = e.get('kanji') or []
    kana = e.get('kana') or []
    if kanji:
        common = [k for k in kanji if k.get('common')] or kanji
        return common[0]['text']
    if kana:
        common = [k for k in kana if k.get('common')] or kana
        return common[0]['text']
    return ''


def entry_kana(e):
    kana = e.get('kana') or []
    if not kana:
        return ''
    common = [k for k in kana if k.get('common')] or kana
    return common[0]['text']


# 标准假名：平假名 / 片假名 / 长音 / 中点 / 叠字，不含 〜 与半角假名
KANA_TEXT_RE = re.compile(r'^[\u3041-\u309f\u30a1-\u30f6\u30fc\u30fb\u3005]+$')
# 检索专用(sk)、古语(ok)、不规则(ik)、义训(gikun)、罕见(rk) 假名不作为「读音」展示
KANA_SKIP_TAGS = {'sk', 'ok', 'ik', 'gikun', 'rk'}


def standard_kana(text, tags):
    """只保留规范读音：纯假名书写，且未被 JMdict 标为非标准形态。"""
    if not text or not KANA_TEXT_RE.match(text):
        return False
    return not (set(tags or []) & KANA_SKIP_TAGS)


# ----------------------------------------------------------------- ECDICT
class Ecdict(object):
    def __init__(self, path):
        self.conn = sqlite3.connect(path)
        self.cur = self.conn.cursor()
        self.cache = {}

    def row(self, word):
        key = word.lower()
        if key in self.cache:
            return self.cache[key]
        r = self.cur.execute(
            'select word, phonetic, definition, translation, pos, exchange, bnc, frq '
            'from stardict where word = ? limit 1', (word,)).fetchone()
        self.cache[key] = r
        return r

    def zh_of_gloss(self, gloss):
        t = re.sub(r'\([^)]*\)|（[^）]*）', '', gloss or '').strip()
        t = re.sub(r'^(to|a|an|the)\s+', '', t, flags=re.I).strip()
        if not t or ' ' in t:
            return ''
        r = self.row(t)
        if not r or not r[3]:
            return ''
        for line in r[3].split('\n'):
            _, text = split_pos(line)
            for frag in re.split(r'[,，;；、]', text):
                frag = clean_fragment(frag)
                if frag and len(frag) <= 16:
                    return frag
        return ''


def load_def_zh():
    """日语释义中文机翻缓存（tools/import/gen_def_zh.js 生成）。

    该缓存只保存“英文释义 → 中文参考译文”，词条仍完整保留 JMdict 英文原文；
    构建时优先使用机翻参考，缺失时回退 ECDICT 反查，避免把单词反查结果
    当成整条释义的权威翻译（例如把 日本語 反查成「日本人」）。
    """
    path = cache('def_zh.json')
    if not os.path.exists(path):
        return {}
    try:
        with open(path, encoding='utf-8') as f:
            return json.load(f)
    except (ValueError, OSError):
        return {}


def build_ja(ecdict):
    manual = manual_spellings(WORDS_JA, 'J')
    seq_level = load_jlpt()
    examples, ex_version = load_examples()
    full, jm_version, jm_date = load_jmdict(cache('jmdict_full.bin'), set(seq_level))
    common_words, common_version = load_common_entries()
    def_zh = load_def_zh()

    missing_seq = []
    words = []
    seen_ids = set()

    def make(entry, level, is_common):
        spelling = entry_spelling(entry)
        kana = entry_kana(entry)
        if not spelling or not kana:
            return None
        senses = []
        antonyms = []
        used_mt = False
        for sense in (entry.get('sense') or [])[:6]:
            glosses = [g.get('text') for g in sense.get('gloss') or [] if g.get('lang') == 'eng']
            glosses = [g for g in glosses if g]
            if not glosses:
                continue
            en = '; '.join(glosses[:3])
            key_en = re.sub(r'\s+', ' ', en).strip()[:160]
            zh = def_zh.get(key_en) or ''
            if zh:
                used_mt = True
            else:
                zh = ecdict.zh_of_gloss(glosses[0])
            senses.append([pos_ja(sense.get('partOfSpeech')), en, zh])
            antonyms.extend(flatten_links(sense.get('antonym')))
        if not senses:
            return None
        forms = [k['text'] for k in entry.get('kanji') or [] if k.get('text') != spelling][:4]
        readings = []
        for k in entry.get('kana') or []:
            t = k.get('text')
            if not t or t == kana or t in readings:
                continue
            if not standard_kana(t, k.get('tags')):
                continue
            readings.append(t)
        ex = examples.get(entry['id'])
        row = {
            'id': 'ja-jmdict-' + entry['id'],
            'spelling': spelling,
            'kana': kana,
            'romaji': romanize(kana),
            'level': level or '',
            'pos': senses[0][0],
            'senses': senses,
            'example': ex,
            'forms': forms,
            'readings': readings[:4],
            'antonyms': [x for x in dict.fromkeys(antonyms)][:4],
            'dicts': (['jlpt-' + level.lower()] if level else ['ja-unrated']),
            'zh': any(s[2] for s in senses),
            'zhSource': 'mt-assisted' if used_mt else ('ecdict-derived' if any(s[2] for s in senses) else '')
        }
        return row

    for seq, level in sorted(seq_level.items()):
        entry = full.get(seq)
        if not entry:
            missing_seq.append(seq)
            continue
        w = make(entry, level, True)
        if not w:
            continue
        if w['spelling'] in manual or w['kana'] in manual:
            continue
        if w['id'] in seen_ids:
            continue
        seen_ids.add(w['id'])
        words.append(w)

    # 未分级：common 词条中未被 JLPT 匹配的部分，按词频标记排序
    jlpt_ids = set(seq_level)
    candidates = []
    for e in common_words:
        if e['id'] in jlpt_ids:
            continue
        if entry_spelling(e) in manual or entry_kana(e) in manual:
            continue
        candidates.append((entry_freq_rank(e), e['id'], e))
    candidates.sort(key=lambda x: (x[0], x[1]))
    unrated = 0
    for rank, _, e in candidates:
        if unrated >= MAX_JA_UNRATED:
            break
        w = make(e, '', True)
        if not w or w['id'] in seen_ids:
            continue
        seen_ids.add(w['id'])
        words.append(w)
        unrated += 1

    words.sort(key=lambda w: (LEVEL_JA.index(w['level']) if w['level'] else 99, w['id']))
    return words, {
        'jmdict_version': jm_version, 'jmdict_date': jm_date,
        'examples_version': ex_version,
        'jlpt_rows': len(seq_level), 'jlpt_missing': len(missing_seq),
        'unrated': unrated, 'common_entries': len(common_words), 'common_version': common_version
    }


def build_en(ecdict):
    manual = {s.lower() for s in manual_spellings(WORDS_EN, 'E')}
    targets = {}
    with open(cache('cefr_wordlist'), encoding='utf-8-sig', newline='') as f:
        for row in csv.DictReader(f, delimiter=';'):
            head = (row.get('headword') or '').strip()
            level = (row.get('CEFR') or '').strip().upper()
            if not head or level not in LEVEL_EN:
                continue
            key = head.lower()
            rec = targets.setdefault(key, {'spelling': head, 'level': level, 'pos': set(), 'level_src': 'CEFR-J / Words CEFR Dataset'})
            if LEVEL_EN.index(level) < LEVEL_EN.index(rec['level']):
                rec['level'] = level
            if row.get('pos'):
                rec['pos'].add(row['pos'].strip())
    cefr_count = len(targets)
    c1c2_added = 0
    with open(cache('c1c2'), encoding='utf-8-sig', newline='') as f:
        for row in csv.DictReader(f):
            head = (row.get('headword') or '').strip()
            level = (row.get('CEFR') or '').strip().upper()
            if not head or level not in ('C1', 'C2'):
                continue
            key = head.lower()
            if key in targets:
                if LEVEL_EN.index(level) < LEVEL_EN.index(targets[key]['level']):
                    targets[key]['level'] = level
                continue
            targets[key] = {'spelling': head, 'level': level, 'pos': set([row.get('pos', '').strip()]),
                            'level_src': 'Octanove Vocabulary Profile C1/C2 (OLP / CEFR-J)'}
            c1c2_added += 1

    # EWN
    z = zipfile.ZipFile(cache('ewn_json.bin'))
    ewn_entries = {}
    for name in z.namelist():
        if not name.startswith('entries-'):
            continue
        d = json.loads(z.read(name))
        for lemma, rec in d.items():
            key = lemma.lower()
            if key in targets:
                ewn_entries.setdefault(key, []).append(rec)
    need_syn = set()
    for recs in ewn_entries.values():
        for rec in recs:
            for _, val in rec.items():
                for s in val.get('sense', []):
                    need_syn.add(s.get('synset'))
    ewn_syn = {}
    for name in z.namelist():
        if name.startswith('entries-'):
            continue
        d = json.loads(z.read(name))
        for sid, syn in d.items():
            if sid in need_syn:
                ewn_syn[sid] = syn

    def ewn_info(key):
        defs, syns, ants, exs, groups = [], [], [], [], []

        def as_text(v):
            if isinstance(v, dict):
                return v.get('text') or ''
            return str(v or '')

        for rec in ewn_entries.get(key, []):
            for _, val in rec.items():
                for sref in (val.get('sense') or [])[:5]:
                    syn = ewn_syn.get(sref.get('synset'))
                    if not syn:
                        continue
                    sense_def = ''
                    for d in syn.get('definition') or []:
                        d = as_text(d)
                        if d and d not in defs:
                            defs.append(d)
                        if d and not sense_def:
                            sense_def = d
                    sense_syns = []
                    for m in syn.get('members') or []:
                        m = as_text(m)
                        if m and m.lower() != key:
                            sense_syns.append(m)
                            if m not in syns:
                                syns.append(m)
                    if sense_def or sense_syns:
                        groups.append([sense_def, sense_syns[:4]])
                    for ex in syn.get('example') or []:
                        ex = as_text(ex)
                        if ex and ex not in exs:
                            exs.append(ex)
                    for aid in syn.get('antonym') or []:
                        a = ewn_syn.get(aid)
                        if a:
                            for m in a.get('members') or []:
                                m = as_text(m)
                                if m and m not in ants:
                                    ants.append(m)
        return defs[:4], syns[:6], ants[:4], exs, groups[:4]

    def make(key, rec):
        row = ecdict.row(rec['spelling']) or ecdict.row(key)
        phonetic = (row[1] if row else '') or ''
        ipa = ''
        if phonetic:
            ipa = phonetic if phonetic.startswith('/') else '/' + phonetic.strip() + '/'
        senses = []
        def_en = []
        exchange = (row[5] if row else '') or ''
        if row:
            for line in (row[3] or '').split('\n'):
                pos_raw, text = split_pos(line)
                if not text:
                    continue
                for frag in re.split(r'[,，;；、]', text):
                    frag = clean_fragment(frag)
                    if not frag or len(frag) > 24:
                        continue
                    senses.append([normalize_pos_en(pos_raw) or 'other', frag, ''])
            for line in (row[2] or '').split('\n'):
                _, text = split_pos(line)
                text = clean_fragment(text)
                if text:
                    def_en.append(text)
        ewn_defs, ewn_syn, ewn_ant, ewn_ex, ewn_groups = ewn_info(key)
        if not def_en:
            def_en = ewn_defs
        senses = senses[:6]
        if not senses:
            for d in (def_en or ewn_defs)[:4]:
                senses.append(['other', '', d])
        if not senses:
            return None
        pos = senses[0][0]
        forms = []
        exmap = {}
        for part in exchange.split('/'):
            if ':' in part:
                k, v = part.split(':', 1)
                exmap[k.strip()] = v.strip()
        if exmap.get('p') or exmap.get('d') or exmap.get('i') or exmap.get('3'):
            forms = [exmap.get('p', ''), exmap.get('d', ''), exmap.get('i', ''), exmap.get('3', '')]
        elif exmap.get('s'):
            forms = [exmap['s']]

        example = None
        if ewn_ex:
            pick = next((x for x in ewn_ex if rec['spelling'].lower() in x.lower()), None) or ewn_ex[0]
            if pick:
                example = [pick, '', '', 'Open English WordNet 2025']
        freq = min([v for v in ((row[6] if row else 0) or 0, (row[7] if row else 0) or 0) if v] or [0])
        return {
            'id': 'en-' + key.replace(' ', '-'),
            'spelling': rec['spelling'],
            'ipa': ipa,
            'level': rec['level'],
            'pos': pos,
            'senses': senses,
            'defEn': def_en[:4],
            'example': example,
            'forms': [f for f in forms if f],
            'synonyms': ewn_syn,
            'antonyms': ewn_ant,
            'senseGroups': ewn_groups,
            'freq': freq,
            'dicts': ['cefr-' + rec['level'].lower()],
            'levelSrc': rec['level_src']
        }

    words = []
    seen_ids = set()
    skipped_manual = 0
    no_zh = 0
    for key, rec in sorted(targets.items()):
        if key in manual:
            skipped_manual += 1
            continue
        w = make(key, rec)
        if not w or w['id'] in seen_ids:
            continue
        seen_ids.add(w['id'])
        if not any(s[1] for s in w['senses']):
            no_zh += 1
        words.append(w)

    # 英语未分级：ECDICT 高频词中未被 CEFR 覆盖的部分
    used = set(targets) | manual
    rows = ecdict.cur.execute(
        "select word, phonetic, definition, translation, pos, exchange, bnc, frq "
        "from stardict where bnc > 0 and bnc < 20000 and word not like '% %' "
        "and length(word) between 3 and 14 order by bnc limit 4000").fetchall()
    rows += ecdict.cur.execute(
        "select word, phonetic, definition, translation, pos, exchange, bnc, frq "
        "from stardict where frq > 0 and frq < 20000 and word not like '% %' "
        "and length(word) between 3 and 14 order by frq limit 4000").fetchall()
    unrated = 0
    added = set()
    for r in rows:
        if unrated >= MAX_EN_UNRATED:
            break
        word = r[0]
        key = word.lower()
        if key in used or key in added:
            continue
        if not re.match(r"^[a-z][a-z'\-]+$", key):
            continue
        if not r[3]:
            continue
        added.add(key)
        w = make(key, {'spelling': word, 'level': '', 'pos': set(), 'level_src': 'ECDICT 高频词（未匹配等级）'})
        if not w or w['id'] in seen_ids:
            continue
        seen_ids.add(w['id'])
        w['dicts'] = ['en-unrated']
        words.append(w)
        unrated += 1

    words.sort(key=lambda w: (LEVEL_EN.index(w['level']) if w['level'] else 99, w['id']))
    return words, {
        'cefr_rows': cefr_count, 'c1c2_added': c1c2_added,
        'skipped_manual': skipped_manual, 'no_zh': no_zh, 'unrated': unrated
    }


# ----------------------------------------------------------------- 导出
def tuple_ja(w):
    return [w['id'], w['spelling'], w['kana'], w['romaji'], w['level'], w['pos'],
            w['senses'], w['example'], w['forms'], w['readings'], w['antonyms'], w['dicts'],
            w.get('zhSource') or '']


def tuple_en(w):
    return [w['id'], w['spelling'], w['ipa'], w['level'], w['pos'], w['senses'],
            w['example'], w['forms'], w['synonyms'], w['antonyms'], w['freq'], w['dicts'],
            w.get('senseGroups') or []]


def write_js(path, var, rows, header):
    payload = json.dumps(rows, ensure_ascii=False, separators=(',', ':'))
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        f.write('/* %s\n * 自动生成，请勿手改：python tools/import/build_corpus.py\n */\n' % header)
        f.write('(function (W) {\n  \'use strict\';\n  W.%s = ' % var)
        f.write(payload)
        f.write(';\n})(window.WF = window.WF || {});\n')
    return os.path.getsize(path)


def stats_of(words, lang):
    def level_counts():
        out = {}
        for w in words:
            key = w['level'] or 'unrated'
            out[key] = out.get(key, 0) + 1
        return out

    def pct(n):
        return round(n / len(words) * 100, 1) if words else 0

    out = {
        'lang': lang,
        'total': len(words),
        'levels': level_counts(),
        'unrated': sum(1 for w in words if not w['level']),
        'multi_sense': sum(1 for w in words if len(w['senses']) > 1),
        'multi_pos': sum(1 for w in words if len(set(s[0] for s in w['senses'])) > 1),
    }
    if lang == 'ja':
        out.update({
            'zh_coverage': pct(sum(1 for w in words if any(s[2] for s in w['senses']))),
            'reading_coverage': pct(sum(1 for w in words if w['kana'])),
            'romaji_coverage': pct(sum(1 for w in words if w['romaji'])),
            'example_coverage': pct(sum(1 for w in words if w['example'])),
            'zh_example_coverage': pct(sum(1 for w in words if w['example'] and w['example'][2])),
            'audio_coverage': 0.0,
            'antonym_coverage': pct(sum(1 for w in words if w['antonyms']))
        })
    else:
        out.update({
            'zh_coverage': pct(sum(1 for w in words if any(s[1] for s in w['senses']))),
            'ipa_coverage': pct(sum(1 for w in words if w['ipa'])),
            'example_coverage': pct(sum(1 for w in words if w['example'])),
            'zh_example_coverage': pct(sum(1 for w in words if w['example'] and w['example'][2])),
            'audio_coverage': 0.0,
            'form_coverage': pct(sum(1 for w in words if w['forms'])),
            'synonym_coverage': pct(sum(1 for w in words if w['synonyms'])),
            'antonym_coverage': pct(sum(1 for w in words if w['antonyms']))
        })
    return out


# ----------------------------------------------------------------- 数据库
SCHEMA = '''
CREATE TABLE IF NOT EXISTS languages (code TEXT PRIMARY KEY, name TEXT, native TEXT);
CREATE TABLE IF NOT EXISTS words (
  id TEXT PRIMARY KEY, lang TEXT, spelling TEXT, normalized TEXT, kana TEXT, romaji TEXT,
  ipa TEXT, pos TEXT, level TEXT, freq_rank INTEGER, source_id TEXT, source_entry_id TEXT,
  zh_source TEXT, sense_count INTEGER, has_example INTEGER, license TEXT, def_en TEXT
);
CREATE TABLE IF NOT EXISTS word_senses (
  word_id TEXT, idx INTEGER, pos TEXT, def_en TEXT, def_zh TEXT, PRIMARY KEY (word_id, idx)
);
CREATE TABLE IF NOT EXISTS word_forms (word_id TEXT, form TEXT, kind TEXT);
CREATE TABLE IF NOT EXISTS pronunciations (word_id TEXT, accent TEXT, ipa TEXT, audio TEXT);
CREATE TABLE IF NOT EXISTS dictionaries (
  id TEXT PRIMARY KEY, lang TEXT, level TEXT, name TEXT, kind TEXT, source TEXT, license TEXT, version TEXT
);
CREATE TABLE IF NOT EXISTS dictionary_words (dict_id TEXT, word_id TEXT, PRIMARY KEY (dict_id, word_id));
CREATE TABLE IF NOT EXISTS examples (
  id TEXT PRIMARY KEY, word_id TEXT, text TEXT, trans_en TEXT, trans_zh TEXT, source TEXT, license TEXT
);
CREATE TABLE IF NOT EXISTS kanji (
  character TEXT PRIMARY KEY, grade INTEGER, stroke_count INTEGER, jlpt INTEGER, freq INTEGER, meanings TEXT
);
CREATE TABLE IF NOT EXISTS kanji_readings (character TEXT, kind TEXT, reading TEXT);
CREATE TABLE IF NOT EXISTS word_relations (word_id TEXT, related TEXT, kind TEXT);
CREATE TABLE IF NOT EXISTS source_registry (
  id TEXT PRIMARY KEY, name TEXT, repo TEXT, release TEXT, asset TEXT, license TEXT,
  attribution TEXT, sha256 TEXT, size INTEGER, downloaded_at TEXT
);
CREATE TABLE IF NOT EXISTS dataset_versions (
  id INTEGER PRIMARY KEY AUTOINCREMENT, lang TEXT, dataset TEXT, version TEXT,
  imported_at TEXT, stats_json TEXT
);
CREATE TABLE IF NOT EXISTS user_word_progress (
  word_id TEXT PRIMARY KEY, state TEXT, mastery INTEGER, attempts INTEGER, correct INTEGER,
  starred INTEGER, hidden INTEGER, last_studied_at INTEGER
);
CREATE TABLE IF NOT EXISTS word_review_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT, word_id TEXT, result INTEGER, ms INTEGER, at INTEGER, source TEXT
);
CREATE INDEX IF NOT EXISTS idx_words_lang_level ON words (lang, level);
CREATE INDEX IF NOT EXISTS idx_words_spelling ON words (spelling);
CREATE INDEX IF NOT EXISTS idx_words_kana ON words (kana);
CREATE INDEX IF NOT EXISTS idx_dw_dict ON dictionary_words (dict_id);
CREATE INDEX IF NOT EXISTS idx_examples_word ON examples (word_id);
'''

DICT_META = {
    'jlpt-n5': ('日语', 'N5', 'JLPT N5 基础', '分级'),
    'jlpt-n4': ('日语', 'N4', 'JLPT N4 进阶', '分级'),
    'jlpt-n3': ('日语', 'N3', 'JLPT N3 中级', '分级'),
    'jlpt-n2': ('日语', 'N2', 'JLPT N2 中高级', '分级'),
    'jlpt-n1': ('日语', 'N1', 'JLPT N1 高级', '分级'),
    'ja-unrated': ('日语', '', '日语未分级词库', '未分级'),
    'cefr-a1': ('英语', 'A1', 'CEFR A1 入门', '分级'),
    'cefr-a2': ('英语', 'A2', 'CEFR A2 基础', '分级'),
    'cefr-b1': ('英语', 'B1', 'CEFR B1 进阶', '分级'),
    'cefr-b2': ('英语', 'B2', 'CEFR B2 中高级', '分级'),
    'cefr-c1': ('英语', 'C1', 'CEFR C1 高级', '分级'),
    'cefr-c2': ('英语', 'C2', 'CEFR C2 精通', '分级'),
    'en-unrated': ('英语', '', '英语未分级词库', '未分级'),
}


def write_db(ja, en, ja_meta, en_meta, stats):
    conn = sqlite3.connect(DB_PATH)
    cur = conn.cursor()
    cur.executescript(SCHEMA)
    try:
        cur.execute('ALTER TABLE words ADD COLUMN def_en TEXT')
    except sqlite3.OperationalError:
        pass
    now = datetime.now(timezone.utc).isoformat()
    for lang, code in (('ja', '日本語'), ('en', 'English')):
        cur.execute('INSERT OR REPLACE INTO languages (code, name, native) VALUES (?, ?, ?)',
                    (lang, 'Japanese' if lang == 'ja' else 'English', code))

    # 清空词典内容（保留用户表、来源登记与版本日志）
    for lang in ('ja', 'en'):
        cur.execute('DELETE FROM word_senses WHERE word_id IN (SELECT id FROM words WHERE lang=?)', (lang,))
        cur.execute('DELETE FROM word_forms WHERE word_id IN (SELECT id FROM words WHERE lang=?)', (lang,))
        cur.execute('DELETE FROM pronunciations WHERE word_id IN (SELECT id FROM words WHERE lang=?)', (lang,))
        cur.execute('DELETE FROM examples WHERE word_id IN (SELECT id FROM words WHERE lang=?)', (lang,))
        cur.execute('DELETE FROM word_relations WHERE word_id IN (SELECT id FROM words WHERE lang=?)', (lang,))
        cur.execute('DELETE FROM dictionary_words WHERE word_id IN (SELECT id FROM words WHERE lang=?)', (lang,))
        cur.execute('DELETE FROM words WHERE lang=?', (lang,))
    cur.execute('DELETE FROM kanji')
    cur.execute('DELETE FROM kanji_readings')

    def insert_words(words, lang):
        for w in words:
            src_id = 'jmdict' if lang == 'ja' else 'cefr-ecdict-ewn'
            src_entry = w['id'].replace('ja-jmdict-', '') if lang == 'ja' else w['spelling']
            zh_source = 'ecdict-derived' if lang == 'ja' and any(s[2] for s in w['senses']) else (
                'ecdict' if lang == 'en' and any(s[1] for s in w['senses']) else '')
            cur.execute(
                'INSERT OR REPLACE INTO words (id, lang, spelling, normalized, kana, romaji, ipa, pos, level, '
                'freq_rank, source_id, source_entry_id, zh_source, sense_count, has_example, license, def_en) '
                'VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
                (w['id'], lang, w['spelling'], w['spelling'].lower(), w.get('kana') or '', w.get('romaji') or '',
                 w.get('ipa') or '', w['pos'], w['level'], w.get('freq') or 0, src_id, src_entry, zh_source,
                 len(w['senses']), 1 if w['example'] else 0,
                 'CC BY-SA 4.0' if lang == 'ja' else 'MIT / WordNet License / CEFR-J',
                 ' | '.join(w.get('defEn') or [])))
            for i, s in enumerate(w['senses']):
                if lang == 'ja':
                    pos, den, dzh = s
                else:
                    pos, dzh, den = s
                cur.execute('INSERT OR REPLACE INTO word_senses (word_id, idx, pos, def_en, def_zh) VALUES (?,?,?,?,?)',
                            (w['id'], i, pos, den or '', dzh or ''))
            for f in dict.fromkeys(w['forms']):
                cur.execute('INSERT INTO word_forms (word_id, form, kind) VALUES (?,?,?)', (w['id'], f, 'variant'))
            if lang == 'ja':
                cur.execute('INSERT INTO pronunciations (word_id, accent, ipa, audio) VALUES (?,?,?,?)',
                            (w['id'], 'ja', w['romaji'], ''))
            elif w.get('ipa'):
                cur.execute('INSERT INTO pronunciations (word_id, accent, ipa, audio) VALUES (?,?,?,?)',
                            (w['id'], 'en', w['ipa'], ''))
            if w['example']:
                ex = w['example']
                cur.execute('INSERT INTO examples (id, word_id, text, trans_en, trans_zh, source, license) '
                            'VALUES (?,?,?,?,?,?,?)',
                            ('ex-' + w['id'], w['id'], ex[0], ex[1] or '', ex[2] or '', ex[3] or '',
                             'CC BY-SA 4.0' if lang == 'ja' else 'Open English WordNet License'))
            for did in w['dicts']:
                cur.execute('INSERT OR IGNORE INTO dictionary_words (dict_id, word_id) VALUES (?,?)', (did, w['id']))
            for a in w['antonyms']:
                cur.execute('INSERT INTO word_relations (word_id, related, kind) VALUES (?,?,?)', (w['id'], a, 'antonym'))
            for s in w.get('synonyms') or []:
                cur.execute('INSERT INTO word_relations (word_id, related, kind) VALUES (?,?,?)', (w['id'], s, 'synonym'))

    insert_words(ja, 'ja')
    insert_words(en, 'en')

    for did, meta in DICT_META.items():
        lang, level, name, kind = meta
        cur.execute('INSERT OR REPLACE INTO dictionaries (id, lang, level, name, kind, source, license, version) '
                    'VALUES (?,?,?,?,?,?,?,?)',
                    (did, 'ja' if lang == '日语' else 'en', level, name, kind,
                     'JMdict / Yomitan JLPT / ECDICT' if lang == '日语' else 'CEFR-J / Octanove / ECDICT / Open English WordNet',
                     'CC BY-SA 4.0' if lang == '日语' else 'MIT + CEFR-J terms', '2026.11'))

    # 汉字（KANJIDIC2，仅作为补充数据库）
    z = zipfile.ZipFile(cache('kanjidic2.bin'))
    kd = json.loads(z.read(z.namelist()[0]))
    chars = kd.get('characters') or []
    for c in chars:
        literal = c.get('literal')
        if not literal:
            continue
        rm = c.get('readingMeaning') or {}
        groups = rm.get('groups') or []
        meanings = []
        for g in groups:
            for m in g.get('meanings') or []:
                if m.get('lang') == 'eng' and m.get('value'):
                    meanings.append(m['value'])
        misc = c.get('misc') or {}
        jlpt = misc.get('jlpt') or 0
        cur.execute('INSERT OR REPLACE INTO kanji (character, grade, stroke_count, jlpt, freq, meanings) '
                    'VALUES (?,?,?,?,?,?)',
                    (literal, c.get('grade') or 0, c.get('strokeCount') or 0, jlpt, misc.get('freq') or 0,
                     ', '.join(meanings[:6])))
        for g in groups:
            for r in g.get('readings') or []:
                if r.get('value'):
                    cur.execute('INSERT INTO kanji_readings (character, kind, reading) VALUES (?,?,?)',
                                (literal, r.get('type') or '', r['value']))

    # 来源登记
    registry = {}
    if os.path.exists(REGISTRY):
        registry = json.load(open(REGISTRY, encoding='utf-8'))
    for key, meta in registry.items():
        cur.execute('INSERT OR REPLACE INTO source_registry (id, name, repo, release, asset, license, attribution, sha256, size, downloaded_at) '
                    'VALUES (?,?,?,?,?,?,?,?,?,?)',
                    (key, meta.get('attribution') or key, meta.get('repo') or '', meta.get('release') or '',
                     meta.get('asset') or meta.get('path_in_repo') or '', meta.get('license') or '',
                     meta.get('attribution') or '', meta.get('sha256') or '', meta.get('size') or 0,
                     meta.get('downloaded_at') or ''))

    for lang, key in (('ja', 'ja'), ('en', 'en')):
        cur.execute('INSERT INTO dataset_versions (lang, dataset, version, imported_at, stats_json) VALUES (?,?,?,?,?)',
                    (lang, 'tapin-corpus', '2026.11', now, json.dumps(stats.get(key, {}), ensure_ascii=False)))

    conn.commit()
    conn.close()


def main():
    started = datetime.now(timezone.utc)
    ecdict = Ecdict(cache('ecdict.db'))
    print('[1/4] 构建日语词库 …')
    ja, ja_meta = build_ja(ecdict)
    print('     日语词条 %d' % len(ja))
    print('[2/4] 构建英语词库 …')
    en, en_meta = build_en(ecdict)
    print('     英语词条 %d' % len(en))

    ja_stats = stats_of(ja, 'ja')
    en_stats = stats_of(en, 'en')
    stats = {
        'generatedAt': started.isoformat(),
        'ja': dict(ja_stats, **ja_meta),
        'en': dict(en_stats, **en_meta)
    }

    print('[3/4] 导出前端语料 …')
    size_ja = write_js(OUT_JA, 'JA_CORPUS', [tuple_ja(w) for w in ja],
                       'TAPIN 日语真实词库（JMdict %s / Yomitan JLPT / ECDICT 反查 / Tatoeba 例句）' % ja_meta['jmdict_version'])
    size_en = write_js(OUT_EN, 'EN_CORPUS', [tuple_en(w) for w in en],
                       'TAPIN 英语真实词库（CEFR-J / Octanove / ECDICT / Open English WordNet 2025）')
    print('     corpus-ja.js %.1f MB, corpus-en.js %.1f MB' % (size_ja / 1048576, size_en / 1048576))

    print('[4/4] 写入 SQLite 与统计 …')
    write_db(ja, en, ja_meta, en_meta, stats)
    with open(STATS_PATH, 'w', encoding='utf-8') as f:
        json.dump(stats, f, ensure_ascii=False, indent=2)

    print(json.dumps(stats, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
