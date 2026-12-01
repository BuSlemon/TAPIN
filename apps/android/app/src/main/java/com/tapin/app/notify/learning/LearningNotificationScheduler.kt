package com.tapin.app.notify.learning

import android.content.Context
import com.tapin.app.data.NotificationTaskEntity
import com.tapin.app.data.WordFlowDatabase
import com.tapin.app.notify.Notifier
import com.tapin.app.notify.NotificationQueue
import com.tapin.app.notify.NotificationScheduler

/** 通知权限 / 渠道状态的统一入口，避免各处重复拼接判定逻辑。 */
enum class LearningNotificationPermission {
    GRANTED,
    APP_DISABLED,
    CHANNEL_DISABLED
}

object NotificationPermissionManager {
    fun canPost(context: Context): Boolean = Notifier.canPost(context)

    fun status(context: Context): LearningNotificationPermission {
        return when {
            !Notifier.canPost(context) && Notifier.isChannelBlocked(context) ->
                LearningNotificationPermission.CHANNEL_DISABLED

            !Notifier.canPost(context) -> LearningNotificationPermission.APP_DISABLED
            else -> LearningNotificationPermission.GRANTED
        }
    }
}

/**
 * 学习通知的统一触发入口：负责暂停、权限、过期清理，然后交给 Controller。
 * 旧的 NotificationQueue.showNext 会转调这里，保持只有一个答题链路。
 */
object LearningNotificationScheduler {
    private const val TAG = "TapinLearning"
    private const val PERMISSION_RETRY_MS = 60 * 60 * 1000L

    suspend fun fire(
        context: Context,
        db: WordFlowDatabase,
        force: Boolean = false
    ): NotificationTaskEntity? {
        val app = context.applicationContext
        if (NotificationScheduler.isPausedToday(app)) return null
        if (!NotificationPermissionManager.canPost(app)) {
            // 权限缺失时保留题目与队列，按小时探测，避免 30 秒空转耗电。
            runCatching {
                NotificationScheduler.scheduleAt(app, System.currentTimeMillis() + PERMISSION_RETRY_MS)
            }.onFailure { android.util.Log.w(TAG, "通知权限缺失时重排探测失败", it) }
            return null
        }
        val now = System.currentTimeMillis()
        db.notificationTaskDao().expireBefore(now - NotificationQueue.STALE_AFTER_MS)
        return LearningNotificationController.showNext(app, db, force)
    }
}

/** Web 与原生之间的回复同步边界：原生只暴露发件箱，正式统计仍由 Web 合并。 */
object LearningNotificationSync {
    suspend fun pendingReplies(db: WordFlowDatabase) = db.notificationReplyDao().pending()

    suspend fun ackReplies(db: WordFlowDatabase, taskIds: List<String>) {
        if (taskIds.isEmpty()) return
        db.notificationReplyDao().ack(taskIds, System.currentTimeMillis())
    }
}
