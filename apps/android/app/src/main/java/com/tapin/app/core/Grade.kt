package com.tapin.app.core

/**
 * 评分与评级内核（与 Web 端 js/grade.js 同一套阈值，唯一真实来源）。
 * 正式成绩 = 加权正确率：跳过 0；答对但用过提示 ×0.6。
 */
object Grade {
    const val HINT_FACTOR = 0.6

    data class Band(val grade: String, val min: Double, val tone: String, val note: String)

    val THRESHOLDS = listOf(
        Band("SSS+", 101.0, "rainbow", "EXTRA STAGE 突破"),
        Band("SSS", 100.0, "gold", "完美掌握"),
        Band("SS", 99.0, "gold", "极其稳定"),
        Band("S+", 98.0, "cyan", "高度稳定"),
        Band("S", 97.0, "cyan", "稳定掌握"),
        Band("S-", 95.0, "cyan", "接近稳定"),
        Band("A+", 92.0, "violet", "掌握良好"),
        Band("A", 88.0, "violet", "基本掌握"),
        Band("A-", 84.0, "violet", "掌握一般"),
        Band("B+", 78.0, "blue", "仍有薄弱"),
        Band("B", 70.0, "blue", "需要复习"),
        Band("C", 60.0, "dim", "基础不稳"),
        Band("D", 0.0, "dim", "重新学习")
    )

    data class ItemScore(val difficulty: Double, val correct: Boolean, val skipped: Boolean, val hintUsed: Boolean)

    data class Result(val score: Double, val grade: String, val earned: Double, val total: Double)

    fun bandFor(score: Double): Band = THRESHOLDS.first { score >= it.min }

    fun toneFor(grade: String): String = THRESHOLDS.firstOrNull { it.grade == grade }?.tone ?: "dim"

    fun round2(value: Double): Double = Math.round(value * 100.0) / 100.0

    fun compute(items: List<ItemScore>): Result {
        if (items.isEmpty()) return Result(0.0, "D", 0.0, 0.0)
        var earned = 0.0
        var total = 0.0
        items.forEach { it ->
            val factor = when {
                it.skipped -> 0.0
                it.correct && it.hintUsed -> HINT_FACTOR
                it.correct -> 1.0
                else -> 0.0
            }
            earned += it.difficulty * factor
            total += it.difficulty
        }
        val score = if (total == 0.0) 0.0 else round2(earned / total * 100.0)
        return Result(score, bandFor(score).grade, round2(earned), round2(total))
    }

    /** EXTRA STAGE 解锁：全部提交、零错、零跳过、零提示、百分制 100，且设置未关闭 EXTRA */
    fun extraEligible(
        kind: String,
        allSubmitted: Boolean,
        wrong: Int,
        skipped: Int,
        hints: Int,
        score: Double,
        extraStageEnabled: Boolean = true
    ): Boolean =
        extraStageEnabled && kind != "review" && allSubmitted && wrong == 0 && skipped == 0 && hints == 0 && score >= 100.0
}
