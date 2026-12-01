package com.tapin.app.notify.learning

/**
 * 原生通知学习模块的固定契约。
 *
 * 一轮学习始终复用同一条通知（固定 tag + id），所有交互通过显式广播回传到
 * [LearningNotificationActionReceiver]，再由 Intent extras 中的会话 / 题目 / 选项标识
 * 在数据库事务内校验，避免不同通知之间的状态串位。
 */
object LearningNotificationContract {
    /** 学习通知固定 tag：与普通提醒（tapin_reminder）及任何其他通知相互隔离。 */
    const val TAG = "tapin_learning"

    /** 学习通知固定 id：一轮学习只更新这一条通知，不新开第二条。 */
    const val NOTIFICATION_ID = 7301

    /** 单轮学习题目上限；队列不足时提前结束，不虚构题目。 */
    const val SESSION_SIZE = 5

    /** 单轮学习计划时长；普通通知与 Live Update 共用同一截止时间。 */
    const val PLAN_MS = 10 * 60 * 1000L

    /** 通知内「稍后」的重新提醒间隔。 */
    const val SNOOZE_MS = 10 * 60 * 1000L

    /** 会话引用题目超过该时长仍未处理，视为中断会话，未作答题目回队列。 */
    const val SESSION_STALE_MS = 24 * 60 * 60 * 1000L

    /** 手动结束 / 被清除时，未作答题目回队列后的最小间隔，避免立刻再次弹出。 */
    const val REQUEUE_DELAY_MS = 30 * 60 * 1000L

    const val ACTION_ANSWER = "com.tapin.app.learning.ACTION_ANSWER"
    const val ACTION_NEXT = "com.tapin.app.learning.ACTION_NEXT"
    const val ACTION_SKIP = "com.tapin.app.learning.ACTION_SKIP"
    const val ACTION_END = "com.tapin.app.learning.ACTION_END"
    const val ACTION_SNOOZE = "com.tapin.app.learning.ACTION_SNOOZE"
    const val ACTION_DISMISS = "com.tapin.app.learning.ACTION_DISMISS"
    const val ACTION_CLOSE = "com.tapin.app.learning.ACTION_CLOSE"
    const val ACTION_TIMEOUT = "com.tapin.app.learning.ACTION_TIMEOUT"

    const val EXTRA_SESSION_ID = "learning_session_id"
    const val EXTRA_TASK_ID = "learning_task_id"
    const val EXTRA_OPTION_ID = "learning_option_id"

    /** 请求码按用途固定分配；单个学习通知只需覆盖更新，不会跨通知冲突。 */
    const val REQ_OPEN = 7400
    const val REQ_OPTION_BASE = 7410
    const val REQ_NEXT = 7420
    const val REQ_END = 7421
    const val REQ_SNOOZE = 7422
    const val REQ_DISMISS = 7423
    const val REQ_CLOSE = 7424
    const val REQ_TIMEOUT = 7425
    const val REQ_SKIP = 7426
}
