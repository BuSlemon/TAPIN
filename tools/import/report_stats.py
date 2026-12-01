import json
import os
import sqlite3

db = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'tapin.db')
c = sqlite3.connect(db)
q = lambda s: c.execute(s).fetchall()

out = {}
out['file_size_mb'] = round(os.path.getsize(db) / 1048576, 1)
out['words'] = q("select lang, level, count(*) from words group by lang, level order by lang, level")
out['multi_sense'] = q("select lang, sum(sense_count>1), sum(sense_count) from words group by lang")
out['zh'] = q("select lang, sum(case when zh_source<>'' then 1 else 0 end), sum(zh_source='ecdict-derived') from words group by lang")
out['example'] = q("select lang, count(*) from examples group by lang" ) if False else q(
    "select w.lang, count(distinct e.word_id) from examples e join words w on w.id=e.word_id group by w.lang")
out['ipa_en'] = q("select sum(case when ipa<>'' then 1 else 0 end), count(*) from words where lang='en'")
out['forms_en'] = q("select count(distinct w.id) from words w join word_forms f on f.word_id=w.id where w.lang='en'")
out['syn_en'] = q("select count(distinct w.id) from words w join word_relations r on r.word_id=w.id where w.lang='en' and r.kind='synonym'")
out['ant_ja'] = q("select count(distinct word_id) from word_relations where kind='antonym'")
out['kanji'] = q("select count(*) from kanji")
out['dict_words'] = q("select d.id, d.name, count(dw.word_id) from dictionaries d left join dictionary_words dw on dw.dict_id=d.id group by d.id order by d.id")
out['sources'] = q("select id, repo, release, license, sha256 from source_registry order by id")
out['versions'] = q("select lang, dataset, version, imported_at from dataset_versions")
out['senses'] = q("select count(*) from word_senses")
print(json.dumps(out, ensure_ascii=False, indent=2))
