package com.tapin.app.notify.learning

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.tapin.app.data.WordFlowDatabase
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

/**
 * 通知内所有操作的唯一入口（选项 / 下一题 / 跳过 / 结束 / 稍后 / 清除 / 完成）。
 *
 * 使用显式广播 + FLAG_IMMUTABLE PendingIntent；会话、题目、选项标识全部通过 Intent
 * 回传并在事务内重新校验，过期广播不会串位或重复计分。
 */
class LearningNotificationActionReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return
        val sessionId = intent.getStringExtra(LearningNotificationContract.EXTRA_SESSION_ID)
        val taskId = intent.getStringExtra(LearningNotificationContract.EXTRA_TASK_ID)
        val optionId = intent.getStringExtra(LearningNotificationContract.EXTRA_OPTION_ID)
        val appContext = context.applicationContext

        when (action) {
            LearningNotificationContract.ACTION_CLOSE -> {
                LearningNotificationController.close(appContext)
                return
            }

            LearningNotificationContract.ACTION_ANSWER,
            LearningNotificationContract.ACTION_NEXT,
            LearningNotificationContract.ACTION_SKIP,
            LearningNotificationContract.ACTION_END,
            LearningNotificationContract.ACTION_SNOOZE,
            LearningNotificationContract.ACTION_DISMISS,
            LearningNotificationContract.ACTION_TIMEOUT -> Unit

            else -> return
        }

        val pending = goAsync()
        CoroutineScope(Dispatchers.IO).launch {
            try {
                val db = WordFlowDatabase.get(appContext)
                when (action) {
                    LearningNotificationContract.ACTION_ANSWER -> {
                        if (sessionId == null || taskId == null || optionId == null) return@launch
                        LearningNotificationController.answer(appContext, db, sessionId, taskId, optionId)
                    }

                    LearningNotificationContract.ACTION_NEXT -> {
                        if (sessionId == null) return@launch
                        LearningNotificationController.next(appContext, db, sessionId)
                    }

                    LearningNotificationContract.ACTION_SKIP -> {
                        if (sessionId == null || taskId == null) return@launch
                        LearningNotificationController.skip(appContext, db, sessionId, taskId)
                    }

                    LearningNotificationContract.ACTION_END -> {
                        if (sessionId == null) return@launch
                        LearningNotificationController.end(appContext, db, sessionId)
                    }

                    LearningNotificationContract.ACTION_SNOOZE ->
                        LearningNotificationController.snooze(appContext, db)

                    LearningNotificationContract.ACTION_DISMISS -> {
                        if (sessionId == null) return@launch
                        LearningNotificationController.dismiss(appContext, db, sessionId)
                    }

                    LearningNotificationContract.ACTION_TIMEOUT -> {
                        if (sessionId == null) return@launch
                        LearningNotificationController.timeout(appContext, db, sessionId)
                    }
                }
            } catch (err: Exception) {
                // 单次交互失败只记录日志，不能让广播接收器崩溃或阻塞后续通知。
                android.util.Log.w("TapinLearning", "通知学习交互失败：$action", err)
            } finally {
                pending.finish()
            }
        }
    }
}
