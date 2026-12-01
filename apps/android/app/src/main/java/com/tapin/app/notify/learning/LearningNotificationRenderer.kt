package com.tapin.app.notify.learning

import android.app.Notification
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.view.View
import android.widget.RemoteViews
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.tapin.app.MainActivity
import com.tapin.app.R
import com.tapin.app.data.NotificationTaskEntity
import com.tapin.app.notify.Notifier

/**
 * 原生通知学习卡渲染。
 *
 * 使用 DecoratedCustomViewStyle + 自定义展开布局：折叠态沿用系统模板（标题 / 内容 / 副标题），
 * 展开态完全由 RemoteViews 承载 2×2 的 A/B/C/D 与自建按钮。
 * 不使用任何系统 Action —— 系统最多展示 3 个 Action，这是旧实现选项消失的根因。
 */
object LearningNotificationRenderer {

    private val OPTION_PAIRS = intArrayOf(
        R.id.notif_option_pair_0,
        R.id.notif_option_pair_1
    )
    private val OPTION_ROWS = intArrayOf(
        R.id.notif_option_row_0,
        R.id.notif_option_row_1,
        R.id.notif_option_row_2,
        R.id.notif_option_row_3
    )
    private val OPTION_BADGES = intArrayOf(
        R.id.notif_option_badge_0,
        R.id.notif_option_badge_1,
        R.id.notif_option_badge_2,
        R.id.notif_option_badge_3
    )
    private val OPTION_TEXTS = intArrayOf(
        R.id.notif_option_text_0,
        R.id.notif_option_text_1,
        R.id.notif_option_text_2,
        R.id.notif_option_text_3
    )
    private val LETTERS = arrayOf("A", "B", "C", "D")

    fun post(context: Context, view: LearningView): Boolean {
        if (!Notifier.canPost(context)) return false
        Notifier.ensureChannel(context)
        // 只清理升级前残留的旧答题通知；旧系统已无任何投递入口。
        Notifier.cancelLegacyMicro(context)
        return try {
            NotificationManagerCompat.from(context)
                .notify(LearningNotificationContract.TAG, LearningNotificationContract.NOTIFICATION_ID, build(context, view))
            true
        } catch (err: SecurityException) {
            android.util.Log.w("TapinLearning", "学习通知投递被系统拒绝", err)
            false
        } catch (err: Exception) {
            android.util.Log.w("TapinLearning", "学习通知构建失败", err)
            false
        }
    }

    fun cancel(context: Context) {
        runCatching {
            NotificationManagerCompat.from(context)
                .cancel(LearningNotificationContract.TAG, LearningNotificationContract.NOTIFICATION_ID)
        }
    }

    fun build(context: Context, view: LearningView): Notification {
        val card = card(context, view)
        return NotificationCompat.Builder(context, Notifier.CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_notif_small)
            .setColor(ContextCompat.getColor(context, R.color.notif_brand))
            .setContentTitle(context.getString(R.string.notif_learning_title))
            .setContentText(card.collapsed)
            .setSubText(card.subText)
            .setStyle(NotificationCompat.DecoratedCustomViewStyle())
            .setCustomBigContentView(card.views)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setShowWhen(false)
            .setOnlyAlertOnce(true)
            .setAutoCancel(false)
            .setContentIntent(openAppIntent(context))
            .setDeleteIntent(dismissIntent(context, view.session.id))
            .build()
    }

    /** 卡片渲染结果；测试与 build 共用同一份 RemoteViews 绑定逻辑。 */
    internal data class Card(val views: RemoteViews, val collapsed: String, val subText: String)

    internal fun card(
        context: Context,
        view: LearningView,
        now: Long = System.currentTimeMillis()
    ): Card {
        val views = RemoteViews(context.packageName, R.layout.notification_learning_expanded)
        val collapsed: String
        val subText: String

        when (view) {
            is LearningView.Question -> {
                val typeLabel = typeLabel(view.task)
                bindHeader(
                    context, views,
                    prompt = prompt(view.task),
                    meta = metaText(typeLabel, view.task.question),
                    progress = context.getString(
                        R.string.notif_learning_progress_remaining,
                        view.index,
                        view.session.targetCount,
                        LearningNotificationState.remainingMinutes(view.session, now)
                    )
                )
                bindOptions(context, views, view)
                views.setViewVisibility(R.id.notif_feedback, View.GONE)
                bindButtons(
                    context, views,
                    primaryText = context.getString(R.string.notif_learning_snooze),
                    primaryAction = LearningNotificationContract.ACTION_SNOOZE,
                    primaryRequest = LearningNotificationContract.REQ_SNOOZE,
                    sessionId = view.session.id,
                    taskId = view.task.id,
                    secondaryText = context.getString(R.string.notif_learning_skip),
                    secondaryAction = LearningNotificationContract.ACTION_SKIP,
                    secondaryRequest = LearningNotificationContract.REQ_SKIP,
                    tertiaryText = context.getString(R.string.notif_learning_end),
                    tertiaryAction = LearningNotificationContract.ACTION_END,
                    tertiaryRequest = LearningNotificationContract.REQ_END
                )
                collapsed = listOf(prompt(view.task), view.task.question)
                    .filter { it.isNotBlank() }
                    .joinToString(" · ")
                subText = listOf(typeLabel, context.getString(R.string.notif_learning_expand_hint))
                    .filter { it.isNotBlank() }
                    .joinToString(" · ")
            }

            is LearningView.Feedback -> {
                val typeLabel = typeLabel(view.task)
                bindHeader(
                    context, views,
                    prompt = prompt(view.task),
                    meta = metaText(typeLabel, view.task.question),
                    progress = context.getString(
                        R.string.notif_learning_progress_remaining,
                        view.answered,
                        view.session.targetCount,
                        LearningNotificationState.remainingMinutes(view.session, now)
                    )
                )
                hideOptions(views)
                bindFeedback(context, views, view)
                val finished = view.answered >= view.session.targetCount
                bindButtons(
                    context, views,
                    primaryText = context.getString(
                        if (finished) R.string.notif_learning_see_result else R.string.notif_learning_next
                    ),
                    primaryAction = LearningNotificationContract.ACTION_NEXT,
                    primaryRequest = LearningNotificationContract.REQ_NEXT,
                    sessionId = view.session.id,
                    taskId = view.task.id,
                    secondaryText = context.getString(R.string.notif_learning_end),
                    secondaryAction = LearningNotificationContract.ACTION_END,
                    secondaryRequest = LearningNotificationContract.REQ_END
                )
                collapsed = listOf(
                    context.getString(if (view.correct) R.string.notif_learning_correct else R.string.notif_learning_wrong),
                    prompt(view.task)
                ).joinToString(" · ")
                subText = typeLabel
            }

            is LearningView.Completed -> {
                val summary = if (view.session.answeredCount > 0) {
                    context.getString(
                        R.string.notif_learning_summary,
                        view.session.correctCount,
                        view.session.answeredCount
                    )
                } else {
                    context.getString(R.string.notif_learning_end)
                }
                bindHeader(
                    context, views,
                    prompt = context.getString(R.string.notif_learning_completed),
                    meta = summary,
                    progress = ""
                )
                hideOptions(views)
                views.setViewVisibility(R.id.notif_feedback, View.GONE)
                views.setViewVisibility(R.id.notif_progress, View.GONE)
                bindButtons(
                    context, views,
                    primaryText = context.getString(R.string.notif_learning_complete),
                    primaryAction = LearningNotificationContract.ACTION_CLOSE,
                    primaryRequest = LearningNotificationContract.REQ_CLOSE,
                    sessionId = view.session.id,
                    taskId = null
                )
                collapsed = context.getString(R.string.notif_learning_saved)
                subText = context.getString(R.string.notif_learning_completed)
            }
        }

        return Card(views, collapsed, subText)
    }

    private fun bindHeader(
        context: Context,
        views: RemoteViews,
        prompt: String,
        meta: String,
        progress: String
    ) {
        views.setTextViewText(R.id.notif_prompt, prompt)
        views.setTextViewText(R.id.notif_question, meta)
        if (progress.isBlank()) {
            views.setViewVisibility(R.id.notif_progress, View.GONE)
        } else {
            views.setViewVisibility(R.id.notif_progress, View.VISIBLE)
            views.setTextViewText(R.id.notif_progress, progress)
        }
    }

    /** 作答态绑定 2×2 四个独立点击区；每格 44dp，整格可点，不只点文字才生效。 */
    private fun bindOptions(context: Context, views: RemoteViews, view: LearningView.Question) {
        views.setViewVisibility(R.id.notif_options, View.VISIBLE)
        val shown = view.options.take(4)
        views.setViewVisibility(
            OPTION_PAIRS[0],
            if (shown.isNotEmpty()) View.VISIBLE else View.GONE
        )
        views.setViewVisibility(
            OPTION_PAIRS[1],
            if (shown.size > 2) View.VISIBLE else View.GONE
        )
        OPTION_ROWS.indices.forEach { index ->
            val option = shown.getOrNull(index)
            if (option == null) {
                views.setViewVisibility(OPTION_ROWS[index], View.GONE)
            } else {
                views.setViewVisibility(OPTION_ROWS[index], View.VISIBLE)
                views.setTextViewText(OPTION_BADGES[index], LETTERS[index])
                views.setTextViewText(OPTION_TEXTS[index], option.text)
                views.setOnClickPendingIntent(
                    OPTION_ROWS[index],
                    optionIntent(
                        context = context,
                        sessionId = view.session.id,
                        taskId = view.task.id,
                        optionId = option.id,
                        requestCode = LearningNotificationContract.REQ_OPTION_BASE + index
                    )
                )
            }
        }
    }

    private fun hideOptions(views: RemoteViews) {
        views.setViewVisibility(R.id.notif_options, View.GONE)
    }

    private fun bindFeedback(context: Context, views: RemoteViews, view: LearningView.Feedback) {
        views.setViewVisibility(R.id.notif_feedback, View.VISIBLE)
        views.setInt(
            R.id.notif_feedback,
            "setBackgroundResource",
            if (view.correct) R.drawable.notif_feedback_correct_bg else R.drawable.notif_feedback_wrong_bg
        )
        views.setTextViewText(
            R.id.notif_result,
            context.getString(
                if (view.correct) R.string.notif_learning_correct else R.string.notif_learning_wrong
            )
        )
        views.setTextColor(
            R.id.notif_result,
            ContextCompat.getColor(
                context,
                if (view.correct) R.color.notif_correct_ink else R.color.notif_wrong_ink
            )
        )

        val chosenLetter = letterOf(view.options, view.chosenOptionId)
        val chosenText = LearningNotificationState.optionText(view.options, view.chosenOptionId)
            .ifBlank { view.task.answerText }
        views.setTextViewText(
            R.id.notif_your_answer,
            context.getString(R.string.notif_learning_your_answer, chosenLetter, chosenText)
        )

        val correctLetter = letterOf(view.options, view.task.answerId)
        val correctText = LearningNotificationState.optionText(view.options, view.task.answerId)
            .ifBlank { view.task.answerText }
        views.setTextViewText(
            R.id.notif_correct_answer,
            context.getString(R.string.notif_learning_correct_answer, correctLetter, correctText)
        )
        views.setViewVisibility(R.id.notif_correct_answer, View.VISIBLE)

        val note = view.task.hint?.takeIf { it.isNotBlank() }
            ?: view.task.definition.takeIf { it.isNotBlank() }
                ?.let { context.getString(R.string.notif_learning_definition, it) }
        if (note.isNullOrBlank()) {
            views.setViewVisibility(R.id.notif_note, View.GONE)
        } else {
            views.setViewVisibility(R.id.notif_note, View.VISIBLE)
            views.setTextViewText(R.id.notif_note, note)
        }
    }

    private fun bindButtons(
        context: Context,
        views: RemoteViews,
        primaryText: String,
        primaryAction: String,
        primaryRequest: Int,
        sessionId: String,
        taskId: String?,
        secondaryText: String? = null,
        secondaryAction: String? = null,
        secondaryRequest: Int = 0,
        tertiaryText: String? = null,
        tertiaryAction: String? = null,
        tertiaryRequest: Int = 0
    ) {
        views.setTextViewText(R.id.notif_primary, primaryText)
        views.setOnClickPendingIntent(
            R.id.notif_primary,
            actionIntent(context, primaryAction, sessionId, taskId, null, primaryRequest)
        )
        bindSecondaryButton(context, views, R.id.notif_secondary, secondaryText, secondaryAction, secondaryRequest, sessionId, taskId)
        bindSecondaryButton(context, views, R.id.notif_tertiary, tertiaryText, tertiaryAction, tertiaryRequest, sessionId, taskId)
    }

    private fun bindSecondaryButton(
        context: Context,
        views: RemoteViews,
        viewId: Int,
        text: String?,
        action: String?,
        requestCode: Int,
        sessionId: String,
        taskId: String?
    ) {
        if (action == null || text.isNullOrBlank()) {
            views.setViewVisibility(viewId, View.GONE)
            return
        }
        views.setViewVisibility(viewId, View.VISIBLE)
        views.setTextViewText(viewId, text)
        views.setOnClickPendingIntent(
            viewId,
            actionIntent(context, action, sessionId, taskId, null, requestCode)
        )
    }

    private fun typeLabel(task: NotificationTaskEntity): String =
        task.typeLabel.ifBlank { task.type.uppercase() }

    private fun prompt(task: NotificationTaskEntity): String =
        task.prompt.ifBlank { task.spelling }.ifBlank { task.definition }

    private fun metaText(typeLabel: String, question: String): String =
        listOf(typeLabel, question).filter { it.isNotBlank() }.joinToString(" · ")

    private fun letterOf(options: List<LearningOption>, optionId: String): String {
        val index = options.indexOfFirst { it.id == optionId }
        return if (index in LETTERS.indices) LETTERS[index] else "?"
    }

    private fun optionIntent(
        context: Context,
        sessionId: String,
        taskId: String,
        optionId: String,
        requestCode: Int
    ): PendingIntent = broadcast(
        context,
        LearningNotificationContract.ACTION_ANSWER,
        sessionId,
        taskId,
        optionId,
        requestCode
    )

    private fun actionIntent(
        context: Context,
        action: String,
        sessionId: String,
        taskId: String?,
        optionId: String?,
        requestCode: Int
    ): PendingIntent = broadcast(context, action, sessionId, taskId, optionId, requestCode)

    private fun broadcast(
        context: Context,
        action: String,
        sessionId: String,
        taskId: String?,
        optionId: String?,
        requestCode: Int
    ): PendingIntent {
        val intent = Intent(context, LearningNotificationActionReceiver::class.java).apply {
            this.action = action
            putExtra(LearningNotificationContract.EXTRA_SESSION_ID, sessionId)
            if (taskId != null) putExtra(LearningNotificationContract.EXTRA_TASK_ID, taskId)
            if (optionId != null) putExtra(LearningNotificationContract.EXTRA_OPTION_ID, optionId)
        }
        return PendingIntent.getBroadcast(
            context,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    private fun dismissIntent(context: Context, sessionId: String): PendingIntent {
        val intent = Intent(context, LearningNotificationActionReceiver::class.java).apply {
            action = LearningNotificationContract.ACTION_DISMISS
            putExtra(LearningNotificationContract.EXTRA_SESSION_ID, sessionId)
        }
        return PendingIntent.getBroadcast(
            context,
            LearningNotificationContract.REQ_DISMISS,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    private fun openAppIntent(context: Context): PendingIntent {
        val intent = Intent(context, MainActivity::class.java).apply {
            putExtra(MainActivity.EXTRA_TAPIN_ROUTE, MainActivity.ROUTE_STUDY)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        }
        return PendingIntent.getActivity(
            context,
            LearningNotificationContract.REQ_OPEN,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }
}
