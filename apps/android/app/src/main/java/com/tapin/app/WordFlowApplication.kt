package com.tapin.app

import android.app.Application
import com.tapin.app.data.WordFlowDatabase
import com.tapin.app.notify.NotificationScheduler
import com.tapin.app.notify.Notifier
import com.tapin.app.notify.learning.LearningNotificationController
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

/**
 * 壳模式启动：不再写入种子词、不再由原生出题。
 * 通知任务由 Web 预生成，这里只恢复通知渠道、兜底任务与下一次闹钟。
 */
class WordFlowApplication : Application() {
    private val scope = CoroutineScope(Dispatchers.IO)

    override fun onCreate() {
        super.onCreate()
        Notifier.ensureChannel(this)
        NotificationScheduler.enablePeriodicFallback(this)
        scope.launch {
            // 进程被回收后再次冷启动：恢复仍有效的学习卡或重排队列，二者只做其一。
            LearningNotificationController.restore(this@WordFlowApplication, WordFlowDatabase.get(this@WordFlowApplication))
        }
    }
}
