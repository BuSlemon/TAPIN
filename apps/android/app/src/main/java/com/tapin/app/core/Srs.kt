package com.tapin.app.core

/**
 * 掌握度与复习调度：权威规则来自 packages/contracts/domain-contract.v1.json（mastery / srs.schedule）。
 * 与 Web 端 js/store.js:recordAnswer、js/srs.js:schedule 逐行一致，不再维护第二套阈值。
 */
object Srs {
    const val MASTERED_AT = 85
    const val MASTERED_STREAK = 2
    const val CORRECT_NEW = 18
    const val CORRECT_REVIEW = 10
    const val CORRECT_WITH_HINT = 4
    const val WRONG_PENALTY = 8
    const val SKIP_DELTA = 0

    data class Snapshot(
        val mastery: Int,
        val state: String,
        val streak: Int,
        val formalAttempts: Int,
        val formalCorrect: Int,
        val formalWrong: Int,
        val notifAttempts: Int,
        val notifCorrect: Int,
        val notifWrong: Int
    )

    /**
     * 正式作答：跳过只记一次接触；答对按新词/复习/提示分别加分；答错扣分。
     * 状态只会从 new 进入 learning，达到掌握度与连击阈值后进入 mastered（不回退）。
     */
    fun applyFormal(
        snap: Snapshot,
        correct: Boolean,
        hintUsed: Boolean,
        isNew: Boolean,
        skipped: Boolean = false
    ): Snapshot {
        val attempts = snap.formalAttempts + 1
        if (skipped) {
            return snap.copy(formalAttempts = attempts)
        }
        var mastery = snap.mastery
        var streak = snap.streak
        var formalCorrect = snap.formalCorrect
        var formalWrong = snap.formalWrong
        if (correct) {
            formalCorrect += 1
            streak += 1
            val gain = when {
                hintUsed -> CORRECT_WITH_HINT
                isNew -> CORRECT_NEW
                else -> CORRECT_REVIEW
            }
            mastery = (mastery + gain).coerceIn(0, 100)
        } else {
            formalWrong += 1
            streak = 0
            mastery = (mastery - WRONG_PENALTY).coerceIn(0, 100)
        }
        var state = snap.state
        if (state == "new") state = "learning"
        if (mastery >= MASTERED_AT && streak >= MASTERED_STREAK) state = "mastered"
        return snap.copy(
            mastery = mastery,
            state = state,
            streak = streak,
            formalAttempts = attempts,
            formalCorrect = formalCorrect,
            formalWrong = formalWrong
        )
    }

    /**
     * 通知栏微学习：只累计通知侧证据，不改变正式掌握度、连击与状态。
     * 与 Web 端 js/notify.js 一致，通知栏答题不能直接推动掌握。
     */
    fun applyNotif(snap: Snapshot, correct: Boolean): Snapshot = snap.copy(
        notifAttempts = snap.notifAttempts + 1,
        notifCorrect = snap.notifCorrect + if (correct) 1 else 0,
        notifWrong = snap.notifWrong + if (correct) 0 else 1
    )

    /** 复习间隔（天）：掌握度阶梯 + 答错减档 + 连击加成，与契约 srs.schedule 一致。 */
    fun intervalDays(mastery: Int, formalWrong: Int, streak: Int): Int {
        var interval = when {
            mastery < 25 -> 1
            mastery < 45 -> 2
            mastery < 65 -> 4
            mastery < 82 -> 7
            else -> 14
        }
        if (formalWrong > 0 && mastery < 60) interval = maxOf(1, interval - 1)
        if (streak >= 3) interval += 2
        return interval
    }
}
