package com.tapin.app.data

/**
 * 启动种子词库（骨架阶段仅保留少量样例）。
 * 完整词库应与 Web 端 data/words-ja.js / data/words-en.js 同步迁移，
 * 迁移时保持 id 规则：ja-<romaji> / en-<spelling>，确保一词多辞书共享进度。
 */
object SeedWords {
    val JA = listOf(
        WordEntity(
            id = "ja-taberu", lang = "ja", spelling = "食べる", kana = "たべる", romaji = "taberu",
            pos = "动词", level = "N5", defZh = "吃，食用",
            exampleText = "朝ごはんを食べる。", exampleTrans = "吃早饭。",
            dicts = "jlpt-n5,topic-daily", synonyms = "食う", confusables = "飲む",
            forms = "食べます,食べない,食べて,食べた"
        ),
        WordEntity(
            id = "ja-nomu", lang = "ja", spelling = "飲む", kana = "のむ", romaji = "nomu",
            pos = "动词", level = "N5", defZh = "喝，饮用",
            exampleText = "水を飲む。", exampleTrans = "喝水。",
            dicts = "jlpt-n5,confusable-set", synonyms = "飲み込む", confusables = "食べる",
            forms = "飲みます,飲まない,飲んで,飲んだ"
        ),
        WordEntity(
            id = "ja-ikenai", lang = "ja", spelling = "行けない", kana = "いけない", romaji = "ikenai",
            pos = "动词", level = "N4", defZh = "不能去；不行",
            exampleText = "今日は行けない。", exampleTrans = "今天去不了。",
            dicts = "jlpt-n4", confusables = "行く",
            forms = "行けます,行けない,行けて,行けた"
        ),
        WordEntity(
            id = "ja-kencho", lang = "ja", spelling = "顕著", kana = "けんちょ", romaji = "kencho",
            pos = "形容动词", level = "N1", defZh = "显著，明显",
            exampleText = "効果は顕著に現れた。", exampleTrans = "效果显著地显现出来。",
            dicts = "jlpt-n1", synonyms = "明白", confusables = "顕微"
        )
    )

    val EN = listOf(
        WordEntity(
            id = "en-apple", lang = "en", spelling = "apple", ipa = "/ˈæp.əl/",
            pos = "noun", level = "A1", defZh = "苹果",
            exampleText = "She ate an apple.", exampleTrans = "她吃了一个苹果。",
            dicts = "cefr-a1,cet4", synonyms = "fruit", forms = "apples"
        ),
        WordEntity(
            id = "en-however", lang = "en", spelling = "however", ipa = "/haʊˈev.ər/",
            pos = "adverb", level = "B1", defZh = "然而，不过",
            exampleText = "However, the plan failed.", exampleTrans = "然而，计划失败了。",
            dicts = "cefr-b1,cet6", synonyms = "nevertheless", confusables = "moreover"
        ),
        WordEntity(
            id = "en-health", lang = "en", spelling = "health", ipa = "/helθ/",
            pos = "noun", level = "A2", defZh = "健康",
            exampleText = "Health is important.", exampleTrans = "健康很重要。",
            dicts = "cefr-a2,cet4", synonyms = "wellness", confusables = "healthy", forms = "healths"
        ),
        WordEntity(
            id = "en-reliable", lang = "en", spelling = "reliable", ipa = "/rɪˈlaɪ.ə.bəl/",
            pos = "adjective", level = "B2", defZh = "可靠的",
            exampleText = "He is a reliable friend.", exampleTrans = "他是个可靠的朋友。",
            dicts = "cefr-b2,cet6", synonyms = "dependable", confusables = "reliant"
        )
    )

    val ALL = JA + EN
}
