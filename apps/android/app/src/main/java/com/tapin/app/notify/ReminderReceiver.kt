package com.tapin.app.notify

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log

/**
 * 提醒闹钟触发入口。
 * 发布真实系统通知（渠道 tapin_reminder），随后按日程计算并注册下一次触发；
 * repeat=once 触发后不再续排。全部操作同步完成，不依赖 WebView 与页面打开。
 */
class ReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != ReminderScheduler.ACTION_FIRE) return
        val appContext = context.applicationContext
        val scheduleId = intent.getStringExtra(ReminderScheduler.EXTRA_SCHEDULE_ID) ?: return
        val item = ReminderStore.load(appContext, scheduleId) ?: return
        val triggerAt = intent.getLongExtra(ReminderScheduler.EXTRA_TRIGGER_AT, 0L)
            .takeIf { it > 0L } ?: item.nextTriggerAt
        if (triggerAt <= 0L) return

        val now = System.currentTimeMillis()
        if (triggerAt > now + EARLY_TOLERANCE_MS) {
            // 闹钟异常提前触发：不提前打扰，按原计划时间重新注册。
            ReminderScheduler.scheduleAt(appContext, item.notificationId, scheduleId, triggerAt)
            return
        }

        // 防重复：同一 scheduleId 已处理过本次计划时间则只续排，不重复弹窗。
        if (item.lastTriggeredAt < triggerAt) {
            val shown = Notifier.showReminder(
                appContext,
                item.notificationId,
                item.title,
                item.body,
                item.route
            )
            if (!shown) {
                // 通知权限被关闭或系统拒绝：如实记录，不伪造成功；下一次日程仍继续。
                Log.w(TAG, "提醒通知未投递（通知权限缺失或被拒绝）, scheduleId=$scheduleId")
            }
        }

        val next = ReminderScheduler.nextTrigger(item, maxOf(now, triggerAt))
        ReminderStore.updateNextTrigger(appContext, scheduleId, next, lastTriggeredAt = triggerAt)
        if (next > 0L) {
            ReminderScheduler.scheduleAt(appContext, item.notificationId, scheduleId, next)
        }
    }

    companion object {
        private const val TAG = "TapinNotify"
        private const val EARLY_TOLERANCE_MS = 60_000L
    }
}
