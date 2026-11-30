package com.tapin.app.notify

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import com.tapin.app.data.WordFlowDatabase

/** WorkManager 兜底：AlarmManager 被系统限制时，仍按队列推送一条到期任务。 */
class MicroLearningWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val context = applicationContext
        if (NotificationScheduler.isPausedToday(context)) return Result.success()
        NotificationQueue.showNext(context, WordFlowDatabase.get(context))
        return Result.success()
    }
}
