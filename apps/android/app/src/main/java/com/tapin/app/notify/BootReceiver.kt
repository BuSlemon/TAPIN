package com.tapin.app.notify

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log
import com.tapin.app.data.WordFlowDatabase
import com.tapin.app.notify.learning.LearningNotificationController
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

/** 开机 / 应用更新 / 时间或时区变化后恢复通知调度与提醒日程 */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return
        if (action !in SUPPORTED_ACTIONS) return
        val appContext = context.applicationContext

        // 提醒日程按当前时间重新对齐：设备重启、手动改时间或时区变化后都重新计算下一次触发。
        runCatching { ReminderScheduler.realign(appContext) }
            .onFailure { Log.w(TAG, "重新对齐提醒日程失败", it) }

        // 微学习队列仅在开机与包更新时恢复；时间变化由已注册的闹钟自行校正。
        if (
            action == Intent.ACTION_BOOT_COMPLETED ||
            action == ACTION_QUICKBOOT ||
            action == Intent.ACTION_MY_PACKAGE_REPLACED
        ) {
            NotificationScheduler.enablePeriodicFallback(appContext)
            val pending = goAsync()
            CoroutineScope(Dispatchers.IO).launch {
                try {
                    val db = WordFlowDatabase.get(appContext)
                    // 先恢复仍在进行的原生通知学习会话；恢复逻辑内部会根据会话状态
                    // 决定重排队列闹钟，避免会话进行中重复安排推送。
                    LearningNotificationController.restore(appContext, db)
                } finally {
                    pending.finish()
                }
            }
        }
    }

    companion object {
        private const val TAG = "TapinNotify"

        /** 部分厂商的快速开机广播。 */
        private const val ACTION_QUICKBOOT = "android.intent.action.QUICKBOOT_POWERON"

        private val SUPPORTED_ACTIONS = setOf(
            Intent.ACTION_BOOT_COMPLETED,
            ACTION_QUICKBOOT,
            Intent.ACTION_TIME_CHANGED,
            Intent.ACTION_TIMEZONE_CHANGED,
            Intent.ACTION_MY_PACKAGE_REPLACED
        )
    }
}
