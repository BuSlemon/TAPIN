package com.tapin.app.notify.learning

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.tapin.app.R
import com.tapin.app.notify.Notifier
import java.util.concurrent.atomic.AtomicLong

/**
 * Android 16 Live Updates 展示层。
 *
 * 只负责「展示」：能力检测、promotion 请求、标准样式构建、同一条通知更新与降级。
 * 所有答题判定、进度与会话状态均来自 [LearningView]（统一业务层），本文件不持有任何题目状态。
 *
 * 硬性限制（已在真机原型验证）：
 * 1. Live Update 不允许 RemoteViews / customContentView，只能使用系统标准样式；
 * 2. 标准 Notification.Action 在系统 UI 中最多稳定展示 3 个，四个独立选项无法同时呈现，
 *    因此这里不提供 A/B/C/D 答案按钮，完整四选项答题仍由普通 RemoteViews 通知承担。
 */
object LearningLiveUpdateRenderer {

    const val TAG = "tapin_learning_live"
    const val NOTIFICATION_ID = 7302
    const val CHANNEL_ID = "tapin_learning_live"

    private const val REQ_OPEN = 7730
    private const val REQ_NEXT = 7731
    private const val REQ_END = 7732
    private const val REQ_DISMISS = 7733

    private val generation = AtomicLong(0L)

    /** 一旦系统未把通知提升为 Live Update，本次进程内不再重复尝试，直接降级到普通通知。 */
    @Volatile
    private var promotionDenied = false

    fun isAvailable(context: Context): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.BAKLAVA) return false
        if (!Notifier.canPost(context)) return false
        val manager = context.getSystemService(NotificationManager::class.java) ?: return false
        return runCatching { manager.canPostPromotedNotifications() }.getOrDefault(false)
    }

    /**
     * 发布或更新唯一一条 Live Update。
     * @return 本次发布代号；null 表示未发布（完成态、能力不足、已降级或异常）。
     */
    fun post(context: Context, view: LearningView): Long? {
        if (view is LearningView.Completed) {
            cancel(context)
            return null
        }
        if (promotionDenied || !isAvailable(context)) {
            cancel(context)
            return null
        }
        return runCatching {
            ensureChannel(context)
            NotificationManagerCompat.from(context)
                .notify(TAG, NOTIFICATION_ID, build(context, view))
            generation.incrementAndGet()
        }.getOrNull()
    }

    fun cancel(context: Context) {
        runCatching {
            NotificationManagerCompat.from(context).cancel(TAG, NOTIFICATION_ID)
        }
    }

    /** 系统是否真的把当前这条通知提升为 Live Update（而不是仅接受了请求）。 */
    fun isPromoted(context: Context): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.BAKLAVA) return false
        return runCatching {
            val active = context.getSystemService(NotificationManager::class.java)
                ?.activeNotifications
                ?.firstOrNull { it.tag == TAG && it.id == NOTIFICATION_ID }
                ?: return false
            active.notification.flags and Notification.FLAG_PROMOTED_ONGOING != 0
        }.getOrDefault(false)
    }

    /** 延迟复查失败时调用：记录降级并撤掉这条未被提升的静默卡，避免与普通通知重复。 */
    fun fallback(context: Context) {
        promotionDenied = true
        cancel(context)
    }

    /** 发布代号用于避免旧的复查任务取消掉更新的通知。 */
    fun isCurrent(gen: Long): Boolean = generation.get() == gen

    private fun ensureChannel(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = context.getSystemService(NotificationManager::class.java) ?: return
        if (manager.getNotificationChannel(CHANNEL_ID) != null) return
        val channel = NotificationChannel(
            CHANNEL_ID,
            context.getString(R.string.notif_live_channel_name),
            NotificationManager.IMPORTANCE_LOW
        ).apply {
            description = context.getString(R.string.notif_live_channel_desc)
            setSound(null, null)
            enableVibration(false)
            setShowBadge(false)
        }
        manager.createNotificationChannel(channel)
    }

    private fun build(context: Context, view: LearningView): Notification {
        val session = view.session
        val now = System.currentTimeMillis()
        val remaining = LearningNotificationState.remainingMinutes(session, now)
        val deadline = LearningNotificationState.deadline(session)
        val progress = when (view) {
            is LearningView.Question -> context.getString(
                R.string.notif_live_progress, view.index, session.targetCount
            )
            is LearningView.Feedback -> context.getString(
                R.string.notif_live_progress, view.answered, session.targetCount
            )
            is LearningView.Completed -> ""
        }
        val remainingText = context.getString(R.string.notif_live_remaining, remaining)
        val shortProgress = when (view) {
            is LearningView.Question -> context.getString(
                R.string.notif_live_short_progress, view.index, session.targetCount
            )
            is LearningView.Feedback -> context.getString(
                R.string.notif_live_short_progress, view.answered, session.targetCount
            )
            is LearningView.Completed -> ""
        }

        val builder = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_notif_small)
            .setContentTitle(context.getString(R.string.notif_live_title))
            .setSubText(progress)
            .setShortCriticalText(shortProgress)
            .setCategory(NotificationCompat.CATEGORY_PROGRESS)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setShowWhen(true)
            .setWhen(deadline)
            .setUsesChronometer(true)
            .setChronometerCountDown(true)
            .setRequestPromotedOngoing(true)
            .setContentIntent(openIntent(context))
            .setDeleteIntent(actionIntent(context, LearningNotificationContract.ACTION_DISMISS, session.id, null, REQ_DISMISS))

        when (view) {
            is LearningView.Question -> {
                builder.setContentText("$progress · $remainingText")
                builder.setStyle(
                    NotificationCompat.BigTextStyle().bigText(optionBody(context, view, remainingText))
                )
                // 四选项无法在标准 Action 中同时呈现，这里只保留「结束本轮」，
                // 完整答题引导用户回到普通通知，不虚构不可用的选项按钮。
                builder.addAction(0, context.getString(R.string.notif_learning_end), endIntent(context, session.id))
            }

            is LearningView.Feedback -> {
                val verdict = context.getString(
                    if (view.correct) R.string.notif_learning_correct else R.string.notif_learning_wrong
                )
                builder.setContentText("$verdict · $remainingText")
                builder.setStyle(
                    NotificationCompat.BigTextStyle().bigText(feedbackBody(context, view, remainingText))
                )
                val finished = view.answered >= session.targetCount
                builder.addAction(
                    0,
                    context.getString(
                        if (finished) R.string.notif_learning_see_result else R.string.notif_learning_next
                    ),
                    nextIntent(context, session.id, view.task.id)
                )
                builder.addAction(
                    0,
                    context.getString(R.string.notif_learning_end),
                    endIntent(context, session.id)
                )
            }

            is LearningView.Completed -> Unit
        }

        return builder.build()
    }

    private fun optionBody(
        context: Context,
        view: LearningView.Question,
        remainingText: String
    ): String {
        val head = listOf(view.task.prompt, view.task.question)
            .filter { it.isNotBlank() }
            .joinToString("\n")
        val options = view.options.mapIndexed { index, option ->
            "${('A' + index)}. ${option.text}"
        }.joinToString("\n")
        return listOf(
            head,
            options,
            remainingText,
            context.getString(R.string.notif_live_hint)
        ).filter { it.isNotBlank() }.joinToString("\n\n")
    }

    private fun feedbackBody(
        context: Context,
        view: LearningView.Feedback,
        remainingText: String
    ): String {
        val letters = "ABCD"
        val chosenIndex = view.options.indexOfFirst { it.id == view.chosenOptionId }
        val correctIndex = view.options.indexOfFirst { it.id == view.task.answerId }
        val chosen = if (chosenIndex in letters.indices) {
            "${letters[chosenIndex]}. ${view.options[chosenIndex].text}"
        } else {
            view.task.answerText
        }
        val correct = if (correctIndex in letters.indices) {
            "${letters[correctIndex]}. ${view.options[correctIndex].text}"
        } else {
            view.task.answerText
        }
        val verdict = context.getString(
            if (view.correct) R.string.notif_learning_correct else R.string.notif_learning_wrong
        )
        val note = view.task.hint?.takeIf { it.isNotBlank() }?.let {
            context.getString(R.string.notif_learning_definition, it)
        }
        return listOf(
            verdict,
            context.getString(R.string.notif_live_your_answer, chosen),
            context.getString(R.string.notif_live_correct_answer, correct),
            note.orEmpty(),
            remainingText
        ).filter { it.isNotBlank() }.joinToString("\n")
    }

    private fun openIntent(context: Context): PendingIntent {
        val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)
            ?: Intent(context, com.tapin.app.MainActivity::class.java)
        return PendingIntent.getActivity(
            context,
            REQ_OPEN,
            launch.apply { addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP) },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    private fun nextIntent(context: Context, sessionId: String, taskId: String): PendingIntent =
        actionIntent(context, LearningNotificationContract.ACTION_NEXT, sessionId, taskId, REQ_NEXT)

    private fun endIntent(context: Context, sessionId: String): PendingIntent =
        actionIntent(context, LearningNotificationContract.ACTION_END, sessionId, null, REQ_END)

    private fun actionIntent(
        context: Context,
        action: String,
        sessionId: String,
        taskId: String?,
        requestCode: Int
    ): PendingIntent {
        val intent = Intent(context, LearningNotificationActionReceiver::class.java).apply {
            this.action = action
            putExtra(LearningNotificationContract.EXTRA_SESSION_ID, sessionId)
            if (taskId != null) putExtra(LearningNotificationContract.EXTRA_TASK_ID, taskId)
        }
        return PendingIntent.getBroadcast(
            context,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }
}
