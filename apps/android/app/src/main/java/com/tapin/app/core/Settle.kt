package com.tapin.app.core

/**
 * 结算规则：权威来源 packages/contracts/domain-contract.v1.json 的 settle 章节，
 * 与 Web 端 js/store.js:settleFormal / submitExtra 一致。
 */
object Settle {
    /** 结算经验：正式成绩 ×1.2 四舍五入，Full Combo 额外 +50 */
    fun bonusExp(formalScore: Double, fullCombo: Boolean): Int =
        Math.round(formalScore * 1.2).toInt() + if (fullCombo) 50 else 0

    /** EXTRA 通关 +1 分（上限 101）；答错/跳过保留原成绩，与契约 settle.extraFinal 一致 */
    fun extraFinal(formalScore: Double, correct: Boolean?): Pair<Double, String> {
        val finalScore = if (correct == true) minOf(101.0, formalScore + 1.0) else formalScore
        return finalScore to Grade.bandFor(finalScore).grade
    }
}
