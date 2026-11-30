#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""JLPT 知识抽取器（构建期）

输入：
  - tools/jlpt/parsed/*.json      题目结构（含题干/选项/正确答案，仅内部使用）
  - data/corpus-ja.js             现有日语通用词库（JA_CORPUS）
  - data/corpus-index.js          日语专题词库补充词条（CORPUS_EXTRAS.jaTopicCorpus）
  - tools/import/tapin.db         词条中文释义
  - tools/import/.cache/jmdict_full.bin  JMdict 全量（补词头/读音/词性）
  - tools/import/ecdict.db        ECDICT（英文释义 → 中文）
  - tools/jlpt/.cache/grammar-bank.json  语法库（由 dump_grammar.js 导出）

输出：
  - tools/jlpt/extracted/vocabulary.json  词汇候选（含证据、置信度、是否已在词库）
  - tools/jlpt/extracted/grammar.json     语法出现记录与待审核候选
  - tools/jlpt/extracted/summary.json     抽取统计

原则：
  - 题干、全部选项、正确答案、解析文本都参与抽取；错项词同样有价值。
  - 用 janome 还原基本形，用 JMdict 校验读音/词性，不覆盖现有词条释义。
  - 新词只有取得词典依据才进入 B 级，否则 C 级仅进审核队列。
  - 原始题干文本不写入任何公开产物，只保留统计与证据指针。
"""
import argparse
import collections
import glob
import hashlib
import json
import os
import re
import sqlite3
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
PROJ = os.path.abspath(os.path.join(HERE, '..', '..'))
CACHE = os.path.join(HERE, '.cache')
PARSED = os.path.join(HERE, 'parsed')
OUTDIR = os.path.join(HERE, 'extracted')
DATA = os.path.join(PROJ, 'data')

sys.path.insert(0, os.path.join(PROJ, 'tools', 'import'))
import build_corpus as bc  # noqa: E402


def now_iso():
    from datetime import datetime, timezone
    return datetime.now(timezone.utc).isoformat(timespec='seconds')


def save_json(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    os.replace(tmp, path)


# ------------------------------------------------------------------ 现有词库
def load_js_array(path, name):
    src = open(path, encoding='utf-8').read()
    m = re.search(r'W\.%s\s*=\s*(\[.*?\]);\s*\n?\}\)\(window\.WF' % name, src, re.S)
    if not m:
        m = re.search(r'W\.%s\s*=\s*(\[.*\]);' % name, src, re.S)
    return json.loads(m.group(1))


def load_extras():
    src = open(os.path.join(DATA, 'corpus-index.js'), encoding='utf-8').read()
    m = re.search(r'W\.CORPUS_EXTRAS\s*=\s*(\{.*\});', src, re.S)
    return json.loads(m.group(1))


def hira(text):
    return bc.kata_to_hira(text or '')


def norm_kana(text):
    """读音归一：片假名转平假名，去掉长音与中点，便于宽松比对。"""
    t = hira(text or '')
    return re.sub(r'[ー・\s]', '', t)


class Existing(object):
    def __init__(self):
        rows = load_js_array(os.path.join(DATA, 'corpus-ja.js'), 'JA_CORPUS')
        extras = load_extras()
        rows = rows + extras.get('jaTopicCorpus') or []
        self.by_id = {}
        self.by_spelling = collections.defaultdict(list)
        self.by_kana = collections.defaultdict(list)
        self.zh = {}
        for r in rows:
            w = {
                'id': r[0], 'spelling': r[1], 'kana': r[2], 'romaji': r[3],
                'level': r[4] or '', 'pos': r[5] or '',
                'senses': r[6] or [], 'source': 'corpus'
            }
            if w['id'] in self.by_id:
                continue
            self.by_id[w['id']] = w
            self.by_spelling[w['spelling']].append(w)
            if w['kana']:
                self.by_kana[norm_kana(w['kana'])].append(w)
        self._load_zh()

    def _load_zh(self):
        p = os.path.join(PROJ, 'tools', 'import', 'tapin.db')
        if not os.path.exists(p):
            return
        conn = sqlite3.connect(p)
        try:
            for wid, def_zh in conn.execute(
                    "select word_id, def_zh from word_senses where idx=0 and def_zh is not null and def_zh != ''"):
                self.zh[wid] = def_zh
        finally:
            conn.close()

    def zh_of(self, w):
        if w['id'] in self.zh:
            return self.zh[w['id']]
        for s in w.get('senses') or []:
            if len(s) > 2 and s[2]:
                return s[2]
        return ''


# ------------------------------------------------------------------ 分词
from janome.tokenizer import Tokenizer  # noqa: E402

TOKENIZER = Tokenizer()
READ_CACHE = {}


def dict_reading(base):
    if base in READ_CACHE:
        return READ_CACHE[base]
    read = ''
    try:
        toks = list(TOKENIZER.tokenize(base))
        if len(toks) == 1:
            r = toks[0].reading
            if r and r != '*':
                read = hira(r)
    except Exception:
        read = ''
    READ_CACHE[base] = read
    return read


SKIP_NOUN_SUB = {'代名詞', '数詞', '非自立', '接続詞的', '固有名詞', '接尾'}
POS_MAJOR = {'名詞', '動詞', '形容詞', '副詞', '連体詞', '接続詞', '感動詞'}
SKIP_AUX_VERB = {'れる', 'られる', 'せる', 'させる', 'ない', 'ぬ', 'たい', 'そう', 'よう', 'らしい'}
JA_CHAR = re.compile(r'[぀-ヿ一-鿿々]')


def map_pos(tok):
    pos = tok.part_of_speech.split(',')
    major = pos[0]
    sub = pos[1] if len(pos) > 1 else ''
    base = tok.base_form if tok.base_form and tok.base_form != '*' else tok.surface
    if major == '名詞':
        if sub in SKIP_NOUN_SUB:
            return ''
        if sub == 'サ変接続':
            return '名词・サ变'
        if sub == '形容動詞語幹':
            return '形容动词'
        return '名词'
    if major == '動詞':
        if sub == '非自立':
            return ''
        if base in SKIP_AUX_VERB:
            return ''
        infl = tok.infl_type or ''
        if infl.startswith('五段'):
            return '动词（五段）'
        if infl.startswith('一段'):
            return '动词（一段）'
        if infl == 'カ変・クル':
            return '动词（カ变）'
        if infl == 'サ変・スル':
            return '动词（サ变）'
        return '动词'
    if major == '形容詞':
        if sub == '非自立':
            return ''
        if base in SKIP_AUX_VERB:
            return ''
        return '形容词（い）'
    if major == '副詞':
        return '副词'
    if major == '連体詞':
        return '形容词'
    if major == '接続詞':
        return '接续词'
    if major == '感動詞':
        return '感叹词'
    return ''


def raw_tokens(text):
    """保留助词在内的原始词序列，用于固定搭配识别。"""
    out = []
    for tok in TOKENIZER.tokenize(text or ''):
        surface = tok.surface
        if not surface or not surface.strip():
            continue
        pos = tok.part_of_speech.split(',')
        out.append({'surface': surface,
                    'major': pos[0],
                    'sub': pos[1] if len(pos) > 1 else '',
                    'base': tok.base_form if tok.base_form and tok.base_form != '*' else surface})
    return out


def tokenize(text):
    out = []
    for tok in TOKENIZER.tokenize(text or ''):
        surface = tok.surface
        if not surface or not surface.strip():
            continue
        base = tok.base_form if tok.base_form and tok.base_form != '*' else surface
        pos = map_pos(tok)
        if not pos:
            continue
        if not JA_CHAR.search(surface) or surface.strip() in ('ー', '・', '〜', '～', '…', '−'):
            continue
        if re.fullmatch(r'[0-9０-９]+', surface):
            continue
        if len(surface) == 1 and re.fullmatch(r'[ぁ-ゖァ-ヺ]', surface):
            continue
        out.append({
            'surface': surface, 'base': base, 'pos': pos,
            'infl': tok.infl_form if tok.infl_form and tok.infl_form != '*' else '',
            'infl_type': tok.infl_type if tok.infl_type and tok.infl_type != '*' else '',
            'reading': dict_reading(base),
        })
    return out


# ------------------------------------------------------------------ 语法库
def load_grammar_bank():
    path = os.path.join(CACHE, 'grammar-bank.json')
    if not os.path.exists(path):
        import subprocess
        js = os.path.join(HERE, 'dump_grammar.js')
        if not os.path.exists(js):
            return []
        subprocess.run(['node', js], check=True, cwd=PROJ,
                       stdout=subprocess.DEVNULL)
    if not os.path.exists(path):
        return []
    data = json.load(open(path, encoding='utf-8'))
    return data.get('bank') or []


# ------------------------------------------------------------------ 词条解析
def pick(cands, kana, pos):
    """从同形条目中选择最匹配的一条。返回 (word, note_bits)。"""
    notes = []
    exact = [c for c in cands if norm_kana(c['kana']) == kana] if kana else []
    if exact:
        pool = exact
    else:
        pool = cands
        if kana:
            notes.append('reading-mismatch')
    pos_ok = [c for c in pool if c['pos'] == pos]
    if pos_ok:
        return pos_ok[0], notes
    if len(pool) > 1:
        notes.append('pos-mismatch')
    return pool[0], notes


class JmdictIndex(object):
    """按需加载 JMdict 全量，只索引缺失词。"""

    def __init__(self, wanted):
        self.index = {}
        self.loaded = False
        self.wanted = set(wanted)
        self.version = ''

    def load(self):
        if self.loaded or not self.wanted:
            self.loaded = True
            return
        path = bc.cache('jmdict_full.bin')
        if not os.path.exists(path):
            self.loaded = True
            return
        import tarfile
        import zipfile
        with open(path, 'rb') as f:
            magic = f.read(2)
        if magic == b'\x1f\x8b':
            t = tarfile.open(path)
            raw = t.extractfile(t.getnames()[0]).read()
        else:
            z = zipfile.ZipFile(path)
            raw = z.read(z.namelist()[0])
        data = json.loads(raw)
        self.version = data.get('version') or ''
        for w in data['words']:
            texts = []
            for g in w.get('kanji') or []:
                texts.append(g.get('text') or '')
            for g in w.get('kana') or []:
                texts.append(g.get('text') or '')
            hit = None
            for t in texts:
                if t in self.wanted:
                    hit = t
                    break
            if hit:
                self.index.setdefault(hit, []).append(w)
        self.loaded = True

    def find(self, spelling, kana):
        self.load()
        for key in [spelling, kana]:
            if not key:
                continue
            for w in self.index.get(key, []):
                return w
        return None


def make_new_word(entry, spelling, kana, pos, level):
    """用 JMdict 词条构造新词候选（不修改现有词库）。"""
    senses = []
    for sense in (entry.get('sense') or [])[:4]:
        glosses = [g.get('text') for g in sense.get('gloss') or [] if g.get('lang') == 'eng']
        glosses = [g for g in glosses if g]
        if not glosses:
            continue
        senses.append({
            'pos': bc.pos_ja(sense.get('partOfSpeech')),
            'def_en': '; '.join(glosses[:3]),
            'gloss': glosses[0],
            'def_zh': '',
        })
    return {
        'id': 'ja-jmdict-%s' % entry.get('id'),
        'spelling': spelling or bc.entry_spelling(entry),
        'kana': kana or bc.entry_kana(entry),
        'romaji': bc.romanize(kana or bc.entry_kana(entry)),
        'pos': pos or (senses[0]['pos'] if senses else '未分类'),
        'level': level or '',
        'senses': senses,
        'source': 'jmdict',
    }


# ------------------------------------------------------------------ 主流程
TYPE_ROLE_SECTIONS = {'v': '文字・語彙', 'g': '文法', 'r': '読解', 'l': '聴解'}
LEVEL_ORDER = {'N5': 0, 'N4': 1, 'N3': 2, 'N2': 3, 'N1': 4}
# 文章の文法常考连接词；其余候选需含语法标记，避免把普通词形片段当语法点
CONNECTIVES = {'しかし', 'しかしながら', 'ところが', 'ところで', 'また', 'つまり', 'たとえば',
               '一方', 'そして', 'それで', 'だから', 'だが', 'そのため', 'したがって',
               'さらに', 'ところが', 'それとも', 'なお', 'ただし', 'つまりは'}
GRAMMAR_MARKERS = ('て', 'で', 'に', 'を', 'が', 'は', 'も', 'と', 'から', 'まで', 'ので', 'のに',
                   'ば', 'たら', 'なら', 'ながら', 'より', 'ほど', 'こそ', 'さえ', 'しか', 'とか',
                   'って', 'んだ', 'です', 'ます', 'わけ', 'はず', 'べき', 'よう', 'そう', 'らしい',
                   'ない', 'なる', 'する', 'ある', 'いる', 'くれる', 'もらう', 'あげる')


def grammar_candidate_ok(qtype, cand):
    if not cand or len(cand) < 3:
        return False
    if cand in CONNECTIVES:
        return True
    if qtype == 'text_grammar':
        return any(m in cand for m in GRAMMAR_MARKERS)
    return any(m in cand for m in GRAMMAR_MARKERS)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--only', help='只处理指定材料 ID 前缀')
    args = ap.parse_args()

    existing = Existing()
    bank = load_grammar_bank()
    bank_items = []
    for g in bank:
        pats = [p for p in (g.get('patterns') or []) if p and len(p) >= 1]
        bank_items.append((g, pats))
    bank_items.sort(key=lambda x: -int(x[0].get('priority') or 0))

    files = sorted(glob.glob(os.path.join(PARSED, '*.json')))
    if args.only:
        files = [f for f in files if os.path.basename(f).startswith(args.only)]

    acc = {}            # key -> aggregate
    colloc = {}
    grammar_hits = {}
    grammar_candidates = {}
    questions_total = 0
    questions_with_answer = 0
    by_level = collections.Counter()
    by_type = collections.Counter()
    roles = collections.Counter()
    skipped = collections.Counter()

    def bump(key, info, q, role, surface, infl):
        a = acc.get(key)
        if a is None:
            a = {
                'spelling': info['spelling'], 'kana': info['kana'],
                'pos': info['pos'], 'romaji': info.get('romaji') or '',
                'base': key[0], 'reading': info['kana'],
                'word_id': info.get('word_id') or '',
                'existing': bool(info.get('word_id')),
                'senses': info.get('senses') or [],
                'zh': info.get('zh') or '',
                'level_guess': info.get('level') or '',
                'levels': set(), 'types': set(), 'materials': set(),
                'roles': collections.Counter(), 'count': 0,
                'qids': set(), 'surfaces': collections.Counter(),
                'infl': collections.Counter(), 'confidence': 'A',
                'flags': set(), 'first_seen': q['_parsed_at'],
                'last_seen': q['_parsed_at'],
            }
            acc[key] = a
        if q['id'] not in a['qids']:
            a['qids'].add(q['id'])
        a['levels'].add(q['level'])
        a['types'].add(q['type'])
        a['materials'].add(q['material_id'])
        a['roles'][role] += 1
        a['count'] += 1
        if surface:
            a['surfaces'][surface] += 1
        if infl:
            a['infl'][infl] += 1
        a['last_seen'] = max(a['last_seen'], q['_parsed_at'])

    for path in files:
        d = json.load(open(path, encoding='utf-8'))
        parsed_at = d.get('parsed_at') or now_iso()
        material_confidence = 'A' if d.get('year') == 2018 else 'C'
        for q in d.get('questions') or []:
            q = dict(q)
            q['_parsed_at'] = parsed_at
            questions_total += 1
            by_level[q['level']] += 1
            by_type[q['type']] += 1
            if q.get('answer'):
                questions_with_answer += 1

            stem = (q.get('stem') or '').strip()
            options = [o for o in q.get('options') or [] if o]
            answer_idx = q.get('answer')
            answer_text = options[answer_idx - 1] if isinstance(answer_idx, int) and 0 < answer_idx <= len(options) else ''

            # 听力等图片选项题型：没有可分析文本，直接跳过（不伪造）
            if not stem and not options:
                skipped['no-text'] += 1
                continue
            if q['type'] == 'listening' and not options:
                skipped['listening-image-options'] += 1
                continue
            if stem and len(stem) > 900:
                stem = stem[:900]
                skipped['stem-truncated'] += 1

            contexts = []
            if stem:
                contexts.append(('stem', stem))
            for i, opt in enumerate(options):
                contexts.append(('answer' if i + 1 == answer_idx else 'option', opt))

            for role, text in contexts:
                roles[role] += 1
                toks = tokenize(text)
                for t in toks:
                    pos = t['pos']
                    key = (t['base'], t['reading'], pos)
                    cands = existing.by_spelling.get(t['base'])
                    info = None
                    if cands:
                        w, notes = pick(cands, t['reading'], pos)
                        info = {
                            'spelling': w['spelling'], 'kana': w['kana'], 'pos': w['pos'],
                            'romaji': w['romaji'], 'word_id': w['id'],
                            'senses': w['senses'], 'zh': existing.zh_of(w),
                            'level': w['level'],
                        }
                        if notes:
                            key_flags = set(notes)
                        else:
                            key_flags = set()
                    else:
                        # 假名写法命中（如「あした」对应「明日」）
                        kcands = existing.by_kana.get(norm_kana(t['base'])) if re.fullmatch(r'[ぁ-ゖー・]+', t['base']) else None
                        if kcands:
                            w = sorted(kcands, key=lambda c: (
                                0 if c['spelling'] == t['base'] else 1,
                                LEVEL_ORDER.get(c['level'], 9),
                                0 if c['pos'] == pos else 1,
                                len(c['spelling'])))[0]
                            info = {
                                'spelling': w['spelling'], 'kana': w['kana'], 'pos': w['pos'],
                                'romaji': w['romaji'], 'word_id': w['id'],
                                'senses': w['senses'], 'zh': existing.zh_of(w),
                                'level': w['level'],
                            }
                            key_flags = {'kana-form'}
                        else:
                            info = {
                                'spelling': t['base'], 'kana': t['reading'], 'pos': pos,
                                'romaji': bc.romanize(t['reading']), 'senses': [],
                                'zh': '', 'level': q['level'],
                            }
                            key_flags = {'missing'}
                    if info is not None:
                        bump(key, info, q, role, t['surface'], t['infl'])
                        if key_flags:
                            acc[key]['flags'].update(key_flags)
                        if material_confidence == 'C':
                            acc[key]['flags'].add('ocr-or-unaudited')

                # 固定搭配候选：名词 + を/が/に/で/と + 动词（仅题干，跨题去重）
                if role == 'stem':
                    seq = raw_tokens(stem)
                    for i in range(len(seq) - 2):
                        a, p, v = seq[i], seq[i + 1], seq[i + 2]
                        if (a['major'] == '名詞' and a['sub'] not in ('代名詞', '数詞', '非自立')
                                and len(a['base']) >= 2
                                and p['major'] == '助詞' and p['surface'] in ('を', 'が', 'に', 'で', 'と', 'から')
                                and v['major'] == '動詞' and v['sub'] != '非自立'):
                            ck = (a['base'], p['surface'], v['base'])
                            c = colloc.get(ck)
                            if c is None:
                                c = {'noun': a['base'], 'particle': p['surface'],
                                     'verb': v['base'], 'qids': set(), 'materials': set(),
                                     'surfaces': set(), 'levels': set()}
                                colloc[ck] = c
                            c['qids'].add(q['id'])
                            c['materials'].add(q['material_id'])
                            c['levels'].add(q['level'])
                            c['surfaces'].add(a['surface'] + p['surface'] + v['surface'])

            # 语法：扫描题干与正确选项（不扫描错误选项，避免把干扰形式当语法）
            gtexts = []
            if stem:
                gtexts.append(stem)
            if answer_text:
                gtexts.append(answer_text)
            seen_ids = set()
            joined = ''.join(gtexts)
            for g, pats in bank_items:
                for pat in pats:
                    # 单字助词不作为「语法考点」统计（避免每个句子都命中）
                    if len(pat) < 2:
                        continue
                    if pat and pat in joined and g['id'] not in seen_ids:
                        seen_ids.add(g['id'])
                        gh = grammar_hits.get(g['id'])
                        if gh is None:
                            gh = {'grammar_id': g['id'], 'name': g.get('name'),
                                  'patterns': pats, 'level': g.get('level'),
                                  'question_ids': [], 'materials': set(),
                                  'levels': set(), 'types': set(), 'count': 0}
                            grammar_hits[g['id']] = gh
                        if q['id'] not in gh['question_ids']:
                            gh['question_ids'].append(q['id'])
                            gh['count'] += 1
                        gh['materials'].add(q['material_id'])
                        gh['levels'].add(q['level'])
                        gh['types'].add(q['type'])
                        break
            # 文法选择题：正确选项通常就是被考查的语法点；库中未收录时进入待审核
            if q['type'] in ('grammar_fill', 'text_grammar') and answer_text:
                cand = re.sub(r'^[～〜~]|[～〜~]$', '', answer_text.strip())
                matched = any(pat and len(pat) >= 2 and pat in cand for _, pats in bank_items for pat in pats)
                if not matched and grammar_candidate_ok(q['type'], cand):
                    gc = grammar_candidates.get(cand)
                    if gc is None:
                        gc = {'pattern': cand, 'question_ids': [], 'materials': set(),
                              'levels': set(), 'types': set()}
                        grammar_candidates[cand] = gc
                    gc['question_ids'].append(q['id'])
                    gc['materials'].add(q['material_id'])
                    gc['levels'].add(q['level'])
                    gc['types'].add(q['type'])

    # ---------------- 缺失词补全（JMdict / ECDICT）
    missing = {k: v for k, v in acc.items() if v['flags'] & {'missing'} or not v['existing']}
    jm = JmdictIndex({k[0] for k in missing} | {k[1] for k in missing if k[1]})
    ecdict = None
    if missing:
        p = bc.cache('ecdict.db')
        if os.path.exists(p):
            ecdict = bc.Ecdict(p)
    new_words = {}
    for key, a in missing.items():
        entry = jm.find(key[0], key[1])
        if entry:
            cand = make_new_word(entry, key[0], key[1], key[2], a['level_guess'])
            cand['source'] = 'jmdict'
            cand['word_id'] = ''
            a['word_id'] = cand['id']
            a['spelling'] = cand['spelling']
            a['kana'] = cand['kana']
            a['romaji'] = cand['romaji']
            a['senses'] = cand['senses']
            a['zh'] = ''
            for s in cand['senses']:
                if ecdict and s['gloss']:
                    s['def_zh'] = ecdict.zh_of_gloss(s['gloss'])
                    if s['def_zh']:
                        a['zh'] = a['zh'] or s['def_zh']
            a['flags'].add('new-word')
            a['confidence'] = 'B' if a['zh'] else 'C'
            new_words[a['word_id']] = {
                'id': a['word_id'], 'spelling': a['spelling'], 'kana': a['kana'],
                'romaji': a['romaji'], 'pos': a['pos'], 'level': a['level_guess'],
                'level_source': 'exam-context',
                'senses': cand['senses'], 'zh': a['zh'],
                'source': 'JMdict 3.6.2 + ECDICT 反查（%s）' % (jm.version or ''),
                'license': 'CC BY-SA 4.0 (JMdict) / MIT (ECDICT)',
                'confidence': a['confidence'],
            }
        else:
            wid = 'ja-exam-' + hashlib.sha1(('%s|%s' % (key[0], key[1])).encode('utf-8')).hexdigest()[:12]
            a['word_id'] = wid
            a['flags'].add('no-dictionary-entry')
            a['confidence'] = 'C'
            new_words[wid] = {
                'id': wid, 'spelling': a['spelling'], 'kana': a['kana'],
                'romaji': a['romaji'], 'pos': a['pos'], 'level': a['level_guess'],
                'level_source': 'exam-context', 'senses': [], 'zh': '',
                'source': 'JLPT 样题语境（待词典核验）', 'license': '',
                'confidence': 'C',
            }

    # 置信度收敛：A 仅限「现有词库 + 官方答案表 + 非 OCR」；新词最高 B
    for key, a in acc.items():
        if not a['existing']:
            a['confidence'] = a['confidence'] if a['confidence'] in ('B', 'C') else 'B'
        elif 'ocr-or-unaudited' in a['flags'] or 'reading-mismatch' in a['flags'] or 'pos-mismatch' in a['flags'] or 'kana-form' in a['flags']:
            a['confidence'] = 'B'
        elif not a['zh']:
            a['confidence'] = 'B'
        else:
            a['confidence'] = 'A'

    vocab_rows = []
    for key, a in sorted(acc.items(), key=lambda kv: (-kv[1]['count'], kv[0][0])):
        vocab_rows.append({
            'key': '%s|%s|%s' % key,
            'word_id': a['word_id'],
            'spelling': a['spelling'],
            'kana': a['kana'],
            'romaji': a['romaji'],
            'pos': a['pos'],
            'base': a['base'],
            'reading': a['reading'],
            'zh': a['zh'],
            'senses': a['senses'],
            'level_guess': a['level_guess'],
            'levels': sorted(a['levels']),
            'types': sorted(a['types']),
            'materials': sorted(a['materials']),
            'roles': dict(a['roles']),
            'count': a['count'],
            'questions': len(a['qids']),
            'question_ids': sorted(a['qids'])[:20],
            'surfaces': a['surfaces'].most_common(6),
            'inflections': a['infl'].most_common(6),
            'confidence': a['confidence'],
            'flags': sorted(a['flags']),
            'existing': a['existing'],
            'first_seen': a['first_seen'],
            'last_seen': a['last_seen'],
        })

    grammar_rows = []
    for gid, gh in sorted(grammar_hits.items(), key=lambda kv: -kv[1]['count']):
        grammar_rows.append({
            'grammar_id': gid, 'name': gh['name'], 'patterns': gh['patterns'],
            'level': gh['level'], 'count': gh['count'],
            'questions': len(gh['question_ids']),
            'question_ids': gh['question_ids'][:30],
            'materials': sorted(gh['materials']),
            'levels': sorted(gh['levels']), 'types': sorted(gh['types']),
        })
    cand_rows = [
        {'pattern': c['pattern'], 'count': len(c['question_ids']),
         'question_ids': c['question_ids'][:10], 'materials': sorted(c['materials']),
         'levels': sorted(c['levels']), 'types': sorted(c['types']),
         'review_status': 'pending', 'confidence': 'C'}
        for c in grammar_candidates.values()
    ]
    cand_rows.sort(key=lambda x: -x['count'])

    colloc_rows = [
        {'noun': c['noun'], 'particle': c['particle'], 'verb': c['verb'],
         'count': len(c['qids']), 'levels': sorted(c['levels']),
         'materials': sorted(c['materials']), 'surfaces': sorted(c['surfaces'])[:5],
         'review_status': 'pending', 'confidence': 'C', 'kind': 'collocation'}
        for c in colloc.values() if len(c['qids']) >= 2
    ]
    colloc_rows.sort(key=lambda x: -x['count'])

    summary = {
        'generated_at': now_iso(),
        'materials': len(files),
        'questions': questions_total,
        'questions_with_answer': questions_with_answer,
        'by_level': dict(by_level),
        'by_type': dict(by_type),
        'roles': dict(roles),
        'skipped': dict(skipped),
        'unique_words': len(vocab_rows),
        'existing_words': sum(1 for v in vocab_rows if v['existing']),
        'new_words': len(new_words),
        'new_words_with_zh': sum(1 for w in new_words.values() if w['zh']),
        'missing_rate': round(1.0 - (sum(1 for v in vocab_rows if v['existing']) / max(1, len(vocab_rows))), 4),
        'confidence': dict(collections.Counter(v['confidence'] for v in vocab_rows)),
        'grammar_bank': len(bank),
        'grammar_matched': len(grammar_rows),
        'grammar_candidates': len(cand_rows),
        'collocations': len(colloc_rows),
        'jmdict_version': jm.version,
    }

    save_json(os.path.join(OUTDIR, 'vocabulary.json'),
              {'generated_at': summary['generated_at'], 'words': vocab_rows})
    save_json(os.path.join(OUTDIR, 'grammar.json'),
              {'generated_at': summary['generated_at'], 'bank_size': len(bank),
               'occurrences': grammar_rows, 'candidates': cand_rows,
               'collocations': colloc_rows})
    save_json(os.path.join(OUTDIR, 'new-words.json'),
              {'generated_at': summary['generated_at'], 'words': sorted(new_words.values(), key=lambda w: w['spelling'])})
    save_json(os.path.join(OUTDIR, 'summary.json'), summary)
    print(json.dumps(summary, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()
