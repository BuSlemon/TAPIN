package com.tapin.app.core

import com.tapin.app.data.WordEntity
import kotlin.random.Random

/**
 * 题型引擎骨架：10 种题型，全部由真实词条数据生成，数据不足自动降级。
 * 与 Web 端 js/questions.js 保持同一套字段约定（mode / inputMode / options / accept）。
 */
object Questions {

    data class Option(val id: String, val text: String)

    data class Question(
        val type: String,
        val typeLabel: String,
        val difficulty: Double,
        val wordId: String,
        val lang: String,
        val mode: String,
        val promptKind: String,
        val prompt: String,
        val promptSub: String? = null,
        val question: String,
        val options: List<Option> = emptyList(),
        val answerId: String? = null,
        val answerText: String,
        val accept: List<String> = emptyList(),
        val hint: String? = null,
        val audio: Boolean = false,
        val audioText: String? = null,
        val example: Boolean = false
    ) {
        val isInput: Boolean get() = mode == "input"
    }

    val TYPES = listOf(
        "meaning" to "单词选释义",
        "reverse" to "释义选单词",
        "listen-word" to "听音选词",
        "listen-meaning" to "听音选义",
        "cloze" to "例句填空",
        "context" to "语境理解",
        "spelling" to "拼写挑战",
        "synonym" to "近义辨析",
        "confusable" to "易混辨析",
        "form" to "词形变化"
    )

    private fun difficulty(type: String): Double = when (type) {
        "listen-word" -> 1.1
        "listen-meaning" -> 1.15
        "cloze" -> 1.15
        "context", "synonym", "confusable" -> 1.1
        "spelling" -> 1.25
        "form" -> 1.05
        else -> 1.0
    }

    private fun normalize(text: String?): String =
        (text ?: "").trim().lowercase().replace(Regex("\\s+"), " ")

    fun firstDef(word: WordEntity): String = word.defZh

    /** 组装四选项；不足 4 个唯一项返回 null，绝不生成伪题 */
    private fun assemble(correct: String, distractors: List<String>): List<Option>? {
        val seen = HashSet<String>()
        val texts = ArrayList<String>()
        fun push(text: String?) {
            val value = text?.trim().orEmpty()
            if (value.isEmpty()) return
            val key = normalize(value)
            if (seen.add(key)) texts.add(value)
        }
        push(correct)
        distractors.forEach { push(it) }
        if (texts.size < 4) return null
        val shuffled = texts.shuffled(Random.Default).take(4)
        return shuffled.mapIndexed { index, text ->
            Option(letter(index), text)
        }.let { options ->
            // 正确答案必须存在；若被 take(4) 截掉则重新放回首位
            if (options.none { normalize(it.text) == normalize(correct) }) {
                options.dropLast(1) + Option(letter(3), correct)
            } else options
        }
    }

    private fun letter(index: Int): String = listOf("A", "B", "C", "D")[index]

    private fun answerOf(options: List<Option>, correct: String): String =
        options.first { normalize(it.text) == normalize(correct) }.id

    fun availability(word: WordEntity): Map<String, Boolean> {
        val hasExample = word.exampleText?.isNotBlank() == true
        val hasCloze = hasExample && word.exampleText!!.contains(word.spelling)
        val hasKana = word.lang == "en" || !word.kana.isNullOrBlank()
        return mapOf(
            "meaning" to true,
            "reverse" to true,
            "listen-word" to true,
            "listen-meaning" to true,
            "cloze" to hasCloze,
            "context" to hasCloze,
            "spelling" to hasKana,
            "synonym" to word.synonyms.isNotBlank(),
            "confusable" to word.confusables.isNotBlank(),
            "form" to word.forms.isNotBlank()
        )
    }

    /**
     * 生成一题。forceTypes 优先（EXTRA STAGE 使用更难题型）。
     * 无法构造时不返回伪题，交由调用方降级。
     */
    fun build(
        word: WordEntity,
        pool: List<WordEntity>,
        forced: List<String> = emptyList()
    ): Question? {
        val available = availability(word)
        val candidates = (if (forced.isNotEmpty()) forced else TYPES.map { it.first })
            .filter { available[it] == true }
            .ifEmpty { listOf("meaning") }
        val type = candidates.random(Random.Default)
        val near = pool.filter { it.lang == word.lang && it.id != word.id }
            .shuffled(Random.Default)
            .take(24)

        return when (type) {
            "meaning", "reverse" -> choiceMeaning(type, word, near)
            "listen-word", "listen-meaning" -> listen(type, word, near)
            "cloze", "context" -> cloze(type, word, near)
            "spelling" -> spelling(word)
            "synonym" -> synonym(word, near)
            "confusable" -> confusable(word, near)
            "form" -> form(word, near)
            else -> null
        }
    }

    private fun choiceMeaning(type: String, word: WordEntity, near: List<WordEntity>): Question? {
        return if (type == "meaning") {
            val options = assemble(word.defZh, near.map { it.defZh }) ?: return null
            Question(
                type = type, typeLabel = "单词选释义", difficulty = difficulty(type),
                wordId = word.id, lang = word.lang, mode = "choice",
                promptKind = "word", prompt = word.spelling,
                promptSub = word.kana ?: word.ipa,
                question = "选择正确的释义",
                options = options, answerId = answerOf(options, word.defZh),
                answerText = word.defZh,
                hint = word.kana?.let { "读音：$it" } ?: word.ipa?.let { "音标：$it" }
            )
        } else {
            val options = assemble(word.spelling, near.map { it.spelling }) ?: return null
            Question(
                type = type, typeLabel = "释义选单词", difficulty = difficulty(type),
                wordId = word.id, lang = word.lang, mode = "choice",
                promptKind = "text", prompt = word.defZh, promptSub = word.pos,
                question = "选择对应的单词",
                options = options, answerId = answerOf(options, word.spelling),
                answerText = word.spelling,
                hint = "首字母：${word.spelling.take(1)} · 共 ${word.spelling.length} 个字符"
            )
        }
    }

    private fun listen(type: String, word: WordEntity, near: List<WordEntity>): Question? {
        val spoken = if (word.lang == "ja") word.kana ?: word.spelling else word.spelling
        return if (type == "listen-word") {
            val options = assemble(word.spelling, near.map { it.spelling }) ?: return null
            Question(
                type = type, typeLabel = "听音选词", difficulty = difficulty(type),
                wordId = word.id, lang = word.lang, mode = "choice",
                promptKind = "audio", prompt = "♪",
                promptSub = if (word.lang == "ja") "日语发音" else "英语发音",
                question = "听到的是哪个单词？",
                options = options, answerId = answerOf(options, word.spelling),
                answerText = word.spelling,
                hint = "共 ${word.spelling.length} 个字符",
                audio = true, audioText = spoken
            )
        } else {
            val options = assemble(word.defZh, near.map { it.defZh }) ?: return null
            Question(
                type = type, typeLabel = "听音选义", difficulty = difficulty(type),
                wordId = word.id, lang = word.lang, mode = "choice",
                promptKind = "audio", prompt = "♪",
                promptSub = if (word.lang == "ja") "日语发音" else "英语发音",
                question = "听到的单词是什么意思？",
                options = options, answerId = answerOf(options, word.defZh),
                answerText = word.defZh,
                hint = "首字母：${spoken.take(1)}",
                audio = true, audioText = spoken
            )
        }
    }

    private fun cloze(type: String, word: WordEntity, near: List<WordEntity>): Question? {
        val example = word.exampleText ?: return null
        val index = example.indexOf(word.spelling)
        if (index < 0) return null
        val blank = example.replaceRange(index, index + word.spelling.length, "＿＿＿＿")
        return if (type == "context") {
            val options = assemble(word.defZh, near.map { it.defZh }) ?: return null
            Question(
                type = type, typeLabel = "语境理解", difficulty = difficulty(type),
                wordId = word.id, lang = word.lang, mode = "choice",
                promptKind = "sentence", prompt = example,
                promptSub = word.exampleTrans,
                question = "根据语境，划线部分最接近的含义是？",
                options = options, answerId = answerOf(options, word.defZh),
                answerText = word.defZh, hint = word.exampleTrans, example = true
            )
        } else {
            val poolSpell = near.map { it.spelling }.filter { !example.contains(it) }
            val options = assemble(word.spelling, poolSpell) ?: return null
            Question(
                type = type, typeLabel = "例句填空", difficulty = difficulty(type),
                wordId = word.id, lang = word.lang, mode = "choice",
                promptKind = "cloze", prompt = blank, promptSub = "填入最合适的单词",
                question = "例句填空",
                options = options, answerId = answerOf(options, word.spelling),
                answerText = word.spelling,
                hint = word.exampleTrans, example = true
            )
        }
    }

    private fun spelling(word: WordEntity): Question? {
        return if (word.lang == "en") {
            Question(
                type = "spelling", typeLabel = "拼写挑战", difficulty = difficulty("spelling"),
                wordId = word.id, lang = word.lang, mode = "input",
                promptKind = "text", prompt = word.defZh,
                promptSub = "${word.pos} · ${word.spelling.length} 个字母",
                question = "拼出这个单词",
                answerText = word.spelling,
                accept = listOf(normalize(word.spelling)),
                hint = "首字母：${word.spelling.take(1)}"
            )
        } else {
            val kana = word.kana ?: return null
            Question(
                type = "spelling", typeLabel = "拼写挑战", difficulty = difficulty("spelling"),
                wordId = word.id, lang = word.lang, mode = "input",
                promptKind = "word", prompt = word.spelling, promptSub = word.pos,
                question = "写出这个单词的假名读音",
                answerText = kana,
                accept = listOfNotNull(normalize(kana), word.romaji?.let { normalize(it) }),
                hint = "首字：${kana.take(1)} · 共 ${kana.length} 个假名"
            )
        }
    }

    private fun synonym(word: WordEntity, near: List<WordEntity>): Question? {
        val syn = word.synonyms.split(",").firstOrNull { it.isNotBlank() } ?: return null
        val options = assemble(syn.trim(), near.map { it.spelling }) ?: return null
        return Question(
            type = "synonym", typeLabel = "近义辨析", difficulty = difficulty("synonym"),
            wordId = word.id, lang = word.lang, mode = "choice",
            promptKind = "word", prompt = word.spelling, promptSub = word.kana ?: word.ipa,
            question = "与它意思最接近的是？",
            options = options, answerId = answerOf(options, syn.trim()),
            answerText = syn.trim(), hint = "词性：${word.pos}"
        )
    }

    private fun confusable(word: WordEntity, near: List<WordEntity>): Question? {
        val conf = word.confusables.split(",").firstOrNull { it.isNotBlank() }?.trim() ?: return null
        val options = assemble(conf, listOf(word.spelling) + near.map { it.spelling }) ?: return null
        return Question(
            type = "confusable", typeLabel = "易混辨析", difficulty = difficulty("confusable"),
            wordId = word.id, lang = word.lang, mode = "choice",
            promptKind = "word", prompt = word.spelling, promptSub = word.kana ?: word.ipa,
            question = "以下哪个词最容易与它混淆？",
            options = options, answerId = answerOf(options, conf),
            answerText = conf, hint = "参考释义：${word.defZh}"
        )
    }

    private fun form(word: WordEntity, near: List<WordEntity>): Question? {
        val forms = word.forms.split(",").map { it.trim() }.filter { it.isNotEmpty() }
        if (forms.size < 2) return null
        val correct = forms[1]
        val options = assemble(correct, near.flatMap { it.forms.split(",") } + forms.drop(2)) ?: return null
        return Question(
            type = "form", typeLabel = "词形变化", difficulty = difficulty("form"),
            wordId = word.id, lang = word.lang, mode = "choice",
            promptKind = "word", prompt = word.spelling, promptSub = word.pos,
            question = "以下哪个是它的变化形式？",
            options = options, answerId = answerOf(options, correct),
            answerText = correct, hint = "参考：${forms[0]}"
        )
    }

    fun checkInput(question: Question, input: String): Boolean {
        val norm = normalize(input)
        if (norm.isEmpty()) return false
        val accept = question.accept.ifEmpty { listOf(normalize(question.answerText)) }
        return accept.contains(norm)
    }
}
