package com.tapin.app.data

/**
 * 事件类型常量：与 packages/contracts/data-contract.v1.json 的 eventTypes 一一对应。
 * eventType 表示「发生了什么」；题型只能写入 events.type，两者禁止混用。
 */
object EventTypes {
    const val ANSWER_SUBMITTED = "ANSWER_SUBMITTED"
    const val EXTRA_ANSWER_SUBMITTED = "EXTRA_ANSWER_SUBMITTED"
    const val NOTIFICATION_ANSWERED = "NOTIFICATION_ANSWERED"
    const val AI_TRAINING_ANSWERED = "AI_TRAINING_ANSWERED"

    val ALL = listOf(
        ANSWER_SUBMITTED,
        EXTRA_ANSWER_SUBMITTED,
        NOTIFICATION_ANSWERED,
        AI_TRAINING_ANSWERED
    )
}
