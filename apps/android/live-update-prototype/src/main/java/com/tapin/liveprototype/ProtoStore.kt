package com.tapin.liveprototype

/**
 * 原型内存状态：只服务于独立验证，不代表 TAPIN 正式业务层。
 */
object ProtoStore {
    const val SESSION_SIZE = 5
    const val PLAN_MS = 10 * 60 * 1000L
    const val CORRECT_OPTION = 2 // C. persist

    enum class Phase { QUESTION, FEEDBACK, COMPLETED }

    var questionIndex: Int = 0
        private set
    var phase: Phase = Phase.QUESTION
        private set
    var selectedOption: Int? = null
        private set
    var startedAt: Long = System.currentTimeMillis()
        private set
    var lastStatus: String = "尚未发布通知"
        private set
    var onChanged: (() -> Unit)? = null

    fun reset() {
        questionIndex = 0
        phase = Phase.QUESTION
        selectedOption = null
        startedAt = System.currentTimeMillis()
        lastStatus = "尚未发布通知"
        notifyChanged()
    }

    fun select(option: Int): Boolean {
        if (phase != Phase.QUESTION || option !in 0..3) return false
        selectedOption = option
        phase = Phase.FEEDBACK
        notifyChanged()
        return true
    }

    fun next(): Boolean {
        if (phase != Phase.FEEDBACK) return false
        if (questionIndex >= SESSION_SIZE - 1) {
            phase = Phase.COMPLETED
        } else {
            questionIndex += 1
            selectedOption = null
            phase = Phase.QUESTION
        }
        notifyChanged()
        return true
    }

    fun markCompleted() {
        phase = Phase.COMPLETED
        notifyChanged()
    }

    fun updateStatus(text: String) {
        lastStatus = text
        notifyChanged()
    }

    fun remainingMs(): Long = (startedAt + PLAN_MS - System.currentTimeMillis()).coerceAtLeast(0L)

    fun remainingMinutes(): Long {
        val ms = remainingMs()
        return if (ms <= 0) 0 else (ms + 59_999) / 60_000
    }

    private fun notifyChanged() {
        onChanged?.invoke()
    }
}
