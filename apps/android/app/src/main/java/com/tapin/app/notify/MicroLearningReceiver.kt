package com.tapin.app.notify

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.tapin.app.data.WordFlowDatabase
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

/**
 * 学习计划闹钟的触发入口：只负责 ACTION_SHOW，把展示交给原生学习卡。
 *
 * 旧版通知的作答 / 稍后 / 暂停 Action 已全部移除；答题交互统一由
 * [com.tapin.app.notify.learning.LearningNotificationActionReceiver] 承接。
 * 类名保留是为了兼容升级前已经注册的闹钟 PendingIntent。
 */
class MicroLearningReceiver : BroadcastReceiver() {

    companion object {
        const val ACTION_SHOW = "com.tapin.app.SHOW_MICRO"
    }

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != ACTION_SHOW) return
        val appContext = context.applicationContext
        val db = WordFlowDatabase.get(appContext)
        val pending = goAsync()
        CoroutineScope(Dispatchers.IO).launch {
            try {
                NotificationQueue.showNext(appContext, db)
            } catch (err: Exception) {
                // 单次触发失败只记录日志，不能让广播接收器崩溃或阻塞后续计划。
                android.util.Log.w("TapinNotify", "学习计划触发失败", err)
            } finally {
                pending.finish()
            }
        }
    }
}
