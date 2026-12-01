package com.tapin.app.notify.learning

import androidx.room.withTransaction
import com.tapin.app.data.LearningSessionEntity
import com.tapin.app.data.NotificationReplyEntity
import com.tapin.app.data.WordFlowDatabase
import java.util.UUID

/**
 * 通知学习仓储：所有状态迁移都在单个 Room 事务内完成。
 *
 * 数据来源严格限定为 Web 预写入的 notification_task（真实题库），
 * 原生只写 notification_reply 发件箱与会话表，不写 events / progress / 统计，
 * 正式学习记录仍由 Web 前台恢复时幂等合并。
 */
class LearningNotificationRepository(private val db: WordFlowDatabase) {

    private val sessionDao get() = db.learningSessionDao()
    private val taskDao get() = db.notificationTaskDao()
    private val replyDao get() = db.notificationReplyDao()

    suspend fun activeSession(): LearningSessionEntity? = sessionDao.active()

    /**
     * 开始新一轮，或恢复仍然有效的活跃会话。
     * @param force true 用于手动推送，忽略 scheduledAt 但不跳过权限与暂停检查。
     */
    suspend fun beginOrResume(now: Long, force: Boolean): LearningView? = db.withTransaction {
        val active = sessionDao.active()
        if (active != null) {
            // 计划时长已用完：先结束旧会话并返回摘要，不在同一时刻再开新会话。
            if (LearningNotificationState.isTimeUp(active, now)) {
                return@withTransaction finishLocked(active, now, CompletionReason.TIME_UP)
            }
            val resumed = resumeLocked(active, now)
            if (resumed != null) return@withTransaction resumed
        }

        var task = if (force) taskDao.nextQueued() else taskDao.nextDue(now)
        // 选项不足的任务无法在通知内作答：直接作废并跳过，绝不用占位选项伪造题目。
        var guard = 0
        while (task != null && LearningNotificationState.parseOptions(task.optionsJson).size < 2 && guard < 40) {
            taskDao.markExpired(task.id)
            guard++
            task = if (force) taskDao.nextQueued() else taskDao.nextDue(now)
        }
        if (task == null) return@withTransaction null

        // 目标题数必须在 markShown 之前统计：当前题也计入本轮。
        val target = minOf(LearningNotificationContract.SESSION_SIZE, taskDao.queuedCount()).coerceAtLeast(1)
        taskDao.markShown(task.id)
        val session = LearningSessionEntity(
            id = "ls-" + UUID.randomUUID().toString(),
            startedAt = now,
            status = "ACTIVE",
            state = LearningNotificationState.QUESTION_ACTIVE,
            targetCount = target,
            answeredCount = 0,
            correctCount = 0,
            currentTaskId = task.id,
            currentShownAt = now,
            updatedAt = now
        )
        sessionDao.insert(session)
        LearningView.Question(
            session = session,
            task = task,
            options = LearningNotificationState.parseOptions(task.optionsJson),
            index = 1
        )
    }

    /**
     * 进程重启 / 开机后的恢复：只恢复仍然有效的会话，不额外开新题。
     * 会话已失效时结束并回队未作答题目。
     */
    suspend fun resume(now: Long): LearningView? = db.withTransaction {
        val session = sessionDao.active() ?: return@withTransaction null
        resumeLocked(session, now)
    }

    /**
     * 提交答案。同一 taskId 已有回复时直接返回反馈视图，不重复计分。
     * sessionId / taskId / optionId 全部校验，过期广播不会污染当前题目。
     */
    suspend fun answer(sessionId: String, taskId: String, optionId: String, now: Long): LearningView.Feedback? =
        db.withTransaction {
            val session = sessionDao.byId(sessionId) ?: return@withTransaction null
            if (session.status != "ACTIVE" || session.currentTaskId != taskId) return@withTransaction null
            // 到时后旧通知的点击一律不再计分，并顺手收尾会话。
            if (LearningNotificationState.isTimeUp(session, now)) {
                finishLocked(session, now, CompletionReason.TIME_UP)
                return@withTransaction null
            }
            val task = taskDao.byId(taskId) ?: return@withTransaction null
            val options = LearningNotificationState.parseOptions(task.optionsJson)
            if (options.none { it.id == optionId }) return@withTransaction null

            val existing = replyDao.byId(taskId)
            if (existing != null) {
                val updated = if (session.state != LearningNotificationState.FEEDBACK) {
                    session.copy(state = LearningNotificationState.FEEDBACK, updatedAt = now)
                        .also { sessionDao.update(it) }
                } else {
                    session
                }
                return@withTransaction LearningView.Feedback(
                    session = updated,
                    task = task,
                    options = options,
                    chosenOptionId = existing.optionId,
                    correct = existing.correct,
                    answered = updated.answeredCount
                )
            }

            // 只允许作答当前展示中的题目；已取消或已切换的广播一律丢弃。
            if (session.state != LearningNotificationState.QUESTION_ACTIVE) return@withTransaction null
            if (task.status != "shown") return@withTransaction null

            val correct = optionId == task.answerId
            taskDao.markAnswered(taskId, now, optionId, correct)
            val inserted = replyDao.insert(
                NotificationReplyEntity(
                    taskId = taskId,
                    wordId = task.wordId,
                    lang = task.lang,
                    questionType = task.type,
                    optionId = optionId,
                    correctAnswerId = task.answerId,
                    correct = correct,
                    shownAt = session.currentShownAt.takeIf { it > 0 } ?: now,
                    answeredAt = now
                )
            )
            val counted = inserted != -1L
            val updated = session.copy(
                state = LearningNotificationState.FEEDBACK,
                answeredCount = session.answeredCount + if (counted) 1 else 0,
                correctCount = session.correctCount + if (counted && correct) 1 else 0,
                updatedAt = now
            )
            sessionDao.update(updated)
            LearningView.Feedback(
                session = updated,
                task = task,
                options = options,
                chosenOptionId = optionId,
                correct = correct,
                answered = updated.answeredCount
            )
        }

    /**
     * 切换下一题；达到目标或队列没有真实题目时结束本轮。
     * 重复点击（此时已处于作答态）只返回当前视图，不会多消耗题目。
     */
    suspend fun advance(sessionId: String, now: Long): LearningView? = db.withTransaction {
        val session = sessionDao.byId(sessionId) ?: return@withTransaction null
        if (session.status != "ACTIVE") return@withTransaction null
        if (LearningNotificationState.isTimeUp(session, now)) {
            finishLocked(session, now, CompletionReason.TIME_UP)
            return@withTransaction null
        }

        if (session.state != LearningNotificationState.FEEDBACK) {
            val current = session.currentTaskId?.let { taskDao.byId(it) } ?: return@withTransaction null
            val options = LearningNotificationState.parseOptions(current.optionsJson)
            return@withTransaction when (session.state) {
                LearningNotificationState.QUESTION_ACTIVE ->
                    LearningView.Question(session, current, options, LearningNotificationState.questionIndex(session))

                else -> {
                    val reply = replyDao.byId(current.id) ?: return@withTransaction null
                    LearningView.Feedback(session, current, options, reply.optionId, reply.correct, session.answeredCount)
                }
            }
        }

        if (session.answeredCount >= session.targetCount) {
            return@withTransaction finishLocked(session, now, CompletionReason.TARGET_REACHED)
        }

        var next = taskDao.nextQueued()
        var guard = 0
        while (next != null && LearningNotificationState.parseOptions(next.optionsJson).size < 2 && guard < 40) {
            taskDao.markExpired(next.id)
            guard++
            next = taskDao.nextQueued()
        }
        if (next == null) {
            return@withTransaction finishLocked(session, now, CompletionReason.NO_TASKS)
        }

        taskDao.markShown(next.id)
        val updated = session.copy(
            state = LearningNotificationState.QUESTION_ACTIVE,
            currentTaskId = next.id,
            currentShownAt = now,
            updatedAt = now
        )
        sessionDao.update(updated)
        LearningView.Question(
            session = updated,
            task = next,
            options = LearningNotificationState.parseOptions(next.optionsJson),
            index = updated.answeredCount + 1
        )
    }

    /**
     * 跳过当前题：不计分、不写回复，把当前题放回队列稍后再出现，然后切到下一题。
     * 只有当前展示中且仍是 QUESTION_ACTIVE 的会话允许跳过，过期广播直接丢弃。
     */
    suspend fun skip(sessionId: String, taskId: String, now: Long): LearningView? = db.withTransaction {
        val session = sessionDao.byId(sessionId) ?: return@withTransaction null
        if (session.status != "ACTIVE" || session.currentTaskId != taskId) return@withTransaction null
        if (LearningNotificationState.isTimeUp(session, now)) {
            finishLocked(session, now, CompletionReason.TIME_UP)
            return@withTransaction null
        }
        if (session.state != LearningNotificationState.QUESTION_ACTIVE) return@withTransaction null
        val current = taskDao.byId(taskId) ?: return@withTransaction null
        if (current.status != "shown") return@withTransaction null

        if (session.answeredCount >= session.targetCount) {
            return@withTransaction finishLocked(session, now, CompletionReason.TARGET_REACHED)
        }

        var next = taskDao.nextQueuedExcept(taskId)
        var guard = 0
        while (next != null && LearningNotificationState.parseOptions(next.optionsJson).size < 2 && guard < 40) {
            taskDao.markExpired(next.id)
            guard++
            next = taskDao.nextQueuedExcept(taskId)
        }
        if (next == null) {
            // 没有可跳的下一题：按正常收尾回队当前题，返回完成视图。
            return@withTransaction finishLocked(session, now, CompletionReason.NO_TASKS)
        }

        taskDao.requeue(taskId, now + LearningNotificationContract.REQUEUE_DELAY_MS)
        taskDao.markShown(next.id)
        val updated = session.copy(
            state = LearningNotificationState.QUESTION_ACTIVE,
            currentTaskId = next.id,
            currentShownAt = now,
            updatedAt = now
        )
        sessionDao.update(updated)
        LearningView.Question(
            session = updated,
            task = next,
            options = LearningNotificationState.parseOptions(next.optionsJson),
            index = updated.answeredCount + 1
        )
    }

    /** 手动结束 / 通知被清除：未作答题目回队列，已答结果保留。 */
    suspend fun end(sessionId: String, now: Long, reason: CompletionReason): LearningView.Completed? =
        db.withTransaction {
            val session = sessionDao.byId(sessionId) ?: return@withTransaction null
            if (session.status != "ACTIVE") return@withTransaction null
            finishLocked(session, now, reason)
        }

    /** 通知投递失败时回滚会话，避免任务永久停留在 shown 且用户看不到。 */
    suspend fun abort(sessionId: String, now: Long) {
        db.withTransaction {
            val session = sessionDao.byId(sessionId) ?: return@withTransaction
            if (session.status == "ACTIVE") finishLocked(session, now, CompletionReason.ABORTED)
        }
    }

    suspend fun pendingReplies(): List<NotificationReplyEntity> = replyDao.pending()

    suspend fun ackReplies(taskIds: List<String>) {
        if (taskIds.isEmpty()) return
        replyDao.ack(taskIds, System.currentTimeMillis())
    }

    /**
     * 事务内的统一收尾：引用题若仍在 shown 状态则回队列，然后结束会话。
     */
    private suspend fun finishLocked(
        session: LearningSessionEntity,
        now: Long,
        reason: CompletionReason
    ): LearningView.Completed {
        val current = session.currentTaskId?.let { taskDao.byId(it) }
        if (current != null && current.status == "shown") {
            taskDao.requeue(current.id, now + LearningNotificationContract.REQUEUE_DELAY_MS)
        }
        val updated = session.copy(
            status = "COMPLETED",
            state = LearningNotificationState.COMPLETED,
            endedAt = now,
            currentTaskId = null,
            updatedAt = now
        )
        sessionDao.update(updated)
        return LearningView.Completed(updated, reason)
    }

    /** 活跃会话的视图重建；返回 null 表示会话已失效并已收尾。 */
    private suspend fun resumeLocked(session: LearningSessionEntity, now: Long): LearningView? {
        if (LearningNotificationState.isTimeUp(session, now)) {
            finishLocked(session, now, CompletionReason.TIME_UP)
            return null
        }
        val task = session.currentTaskId?.let { taskDao.byId(it) }
        if (task == null || now - session.currentShownAt > LearningNotificationContract.SESSION_STALE_MS) {
            finishLocked(session, now, CompletionReason.STALE)
            return null
        }
        val options = LearningNotificationState.parseOptions(task.optionsJson)
        when (session.state) {
            LearningNotificationState.QUESTION_ACTIVE -> {
                if (task.status == "shown" && options.size >= 2) {
                    return LearningView.Question(
                        session = session,
                        task = task,
                        options = options,
                        index = LearningNotificationState.questionIndex(session)
                    )
                }
            }

            LearningNotificationState.FEEDBACK -> {
                // 作答后 task 已是 answered 状态，反馈必须从持久回复恢复。
                val reply = replyDao.byId(task.id)
                if (reply != null) {
                    return LearningView.Feedback(
                        session = session,
                        task = task,
                        options = options,
                        chosenOptionId = reply.optionId,
                        correct = reply.correct,
                        answered = session.answeredCount
                    )
                }
            }
        }
        finishLocked(session, now, CompletionReason.STALE)
        return null
    }
}
