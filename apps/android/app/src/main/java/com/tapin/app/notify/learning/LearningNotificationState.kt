package com.tapin.app.notify.learning

import com.tapin.app.data.LearningSessionEntity
import com.tapin.app.data.NotificationTaskEntity
import org.json.JSONArray

/** Web 预生成的选项原样使用，不在原生侧重新出题。 */
data class LearningOption(val id: String, val text: String)

/** 通知卡片渲染所需的不可变视图模型。 */
sealed class LearningView {
    abstract val session: LearningSessionEntity

    /** 作答态：展示题目与 A/B/C/D。 */
    data class Question(
        override val session: LearningSessionEntity,
        val task: NotificationTaskEntity,
        val options: List<LearningOption>,
        val index: Int
    ) : LearningView()

    /** 反馈态：展示用户选择、正误、正确答案与解析。 */
    data class Feedback(
        override val session: LearningSessionEntity,
        val task: NotificationTaskEntity,
        val options: List<LearningOption>,
        val chosenOptionId: String,
        val correct: Boolean,
        val answered: Int
    ) : LearningView()

    /** 完成态：展示本轮摘要；点击「完成」关闭通知。 */
    data class Completed(
        override val session: LearningSessionEntity,
        val reason: CompletionReason
    ) : LearningView()

    val currentTask: NotificationTaskEntity?
        get() = when (this) {
            is Question -> task
            is Feedback -> task
            is Completed -> null
        }
}

/** 会话结束原因；只影响日志与摘要语气，不影响落库。 */
enum class CompletionReason {
    TARGET_REACHED,
    NO_TASKS,
    USER_ENDED,
    DISMISSED,
    ABORTED,
    STALE,
    TIME_UP
}

/**
 * 通知学习状态机。
 *
 * IDLE 与 COMPLETED 持久化在会话表；QUESTION_ACTIVE / FEEDBACK 持久化；
 * ANSWER_SUBMITTED / NEXT_QUESTION 只在数据库事务内部作为过渡态存在，
 * 不写入磁盘，避免进程被杀后停留在无法恢复的中间状态。
 */
object LearningNotificationState {
    const val IDLE = "IDLE"
    const val QUESTION_ACTIVE = "QUESTION_ACTIVE"
    const val ANSWER_SUBMITTED = "ANSWER_SUBMITTED"
    const val FEEDBACK = "FEEDBACK"
    const val NEXT_QUESTION = "NEXT_QUESTION"
    const val COMPLETED = "COMPLETED"

    /** 解析 Web 下发格式：[{id, text}]；非法项直接丢弃，不生成占位选项。 */
    fun parseOptions(raw: String): List<LearningOption> {
        return try {
            val array = JSONArray(raw.ifBlank { "[]" })
            (0 until array.length()).mapNotNull { index ->
                val item = array.optJSONObject(index) ?: return@mapNotNull null
                val id = item.optString("id")
                val text = item.optString("text")
                if (id.isBlank() || text.isBlank()) null else LearningOption(id, text)
            }
        } catch (_: Exception) {
            emptyList()
        }
    }

    fun optionText(options: List<LearningOption>, optionId: String): String =
        options.firstOrNull { it.id == optionId }?.text.orEmpty()

    /** 作答态进度从 1 开始；反馈态使用已作答数量。 */
    fun questionIndex(session: LearningSessionEntity): Int =
        (session.answeredCount + 1).coerceAtMost(session.targetCount)

    fun isAnswerable(session: LearningSessionEntity): Boolean =
        session.status == "ACTIVE" && session.state == QUESTION_ACTIVE

    fun isFeedback(session: LearningSessionEntity): Boolean =
        session.status == "ACTIVE" && session.state == FEEDBACK

    /** 本轮学习截止时间：计划时长由统一业务层给出，通知层只读不判断。 */
    fun deadline(session: LearningSessionEntity): Long =
        session.startedAt + LearningNotificationContract.PLAN_MS

    fun remainingMs(session: LearningSessionEntity, now: Long): Long =
        (deadline(session) - now).coerceAtLeast(0)

    /** 剩余分钟向上取整；已结束或过期返回 0。 */
    fun remainingMinutes(session: LearningSessionEntity, now: Long): Int {
        val remaining = remainingMs(session, now)
        return ((remaining + 59_999L) / 60_000L).toInt()
    }

    fun isTimeUp(session: LearningSessionEntity, now: Long): Boolean =
        session.status == "ACTIVE" && now >= deadline(session)
}
