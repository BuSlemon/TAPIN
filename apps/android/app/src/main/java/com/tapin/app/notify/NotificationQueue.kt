package com.tapin.app.notify

import android.content.Context
import com.tapin.app.data.NotificationReplyEntity
import com.tapin.app.data.NotificationTaskEntity
import com.tapin.app.data.WordFlowDatabase
import com.tapin.app.notify.learning.LearningNotificationScheduler
import com.tapin.app.notify.learning.LearningNotificationSync

/**
 * 原生通知队列：任务由 Web 预生成写入，原生只负责按计划展示与记录回复。
 * 原生不写 events / progress / 统计，避免与 Web 双写；作答结果由 Web 前台恢复时幂等合并。
 * 所有通知内答题都经由 [LearningNotificationScheduler] 的原生学习卡，旧版系统 Action 已移除。
 */
object NotificationQueue {

    /** 超过 24 小时仍未展示的任务视为过期，不再补推。 */
    private const val EXPIRE_AFTER_MS = 24 * 60 * 60 * 1000L

    /** 展示时效：晚于计划 2 小时的提醒直接作废，避免长时间锁屏后解锁时连续轰炸积压任务。 */
    internal const val STALE_AFTER_MS = 2 * 60 * 60 * 1000L

    /** 已完成任务保留 7 天后清理，便于排查。 */
    private const val KEEP_FINISHED_MS = 7 * 24 * 60 * 60 * 1000L

    /** 连续处理历史任务时至少间隔 30 秒，避免积压任务一次性轰炸。 */
    private const val MIN_GAP_MS = 30_000L

    /** 写入/替换队列并重排下一次闹钟。任务按 taskId 幂等，重复写入忽略。 */
    suspend fun sync(context: Context, db: WordFlowDatabase, tasks: List<NotificationTaskEntity>) {
        val now = System.currentTimeMillis()
        db.notificationTaskDao().expireBefore(now - EXPIRE_AFTER_MS)
        db.notificationTaskDao().deleteFinishedBefore(now - KEEP_FINISHED_MS)
        db.notificationReplyDao().deleteConsumedBefore(now - KEEP_FINISHED_MS)
        if (tasks.isNotEmpty()) db.notificationTaskDao().insertAll(tasks)
        scheduleNext(context, db)
    }

    /** 按最早一条未展示任务安排闹钟；没有任务时只取消闹钟，不伪造推送。 */
    suspend fun scheduleNext(context: Context, db: WordFlowDatabase) {
        if (NotificationScheduler.isPausedToday(context)) return
        val next = db.notificationTaskDao().nextQueued()
        if (next == null) {
            NotificationScheduler.cancelAlarm(context)
            return
        }
        val at = maxOf(next.scheduledAt, System.currentTimeMillis() + MIN_GAP_MS)
        NotificationScheduler.scheduleAt(context, at)
    }

    /**
     * 展示下一条任务：统一委托给原生通知学习模块。
     * 旧入口保留，保证既有闹钟 / WorkManager / 手动推送链路不中断。
     */
    suspend fun showNext(context: Context, db: WordFlowDatabase, force: Boolean = false): NotificationTaskEntity? =
        LearningNotificationScheduler.fire(context, db, force)

    suspend fun pendingReplies(db: WordFlowDatabase): List<NotificationReplyEntity> =
        LearningNotificationSync.pendingReplies(db)

    suspend fun ackReplies(db: WordFlowDatabase, taskIds: List<String>) {
        LearningNotificationSync.ackReplies(db, taskIds)
    }
}
