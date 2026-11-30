package com.tapin.app.notify

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.util.Log
import java.util.Calendar

/**
 * 提醒日程的系统级排程。
 * 使用 AlarmManager + 显式广播（[ReminderReceiver]），不依赖 WebView 是否存活；
 * 触发后由接收器计算并注册下一次，删除 / 变更以全量镜像方式覆盖。
 */
object ReminderScheduler {
    const val ACTION_FIRE = "com.tapin.app.REMINDER_FIRE"
    const val EXTRA_SCHEDULE_ID = "schedule_id"
    const val EXTRA_TRIGGER_AT = "trigger_at"

    private const val TAG = "TapinNotify"
    private const val REPEAT_ONCE = "once"
    private const val REPEAT_WEEKLY = "weekly"
    private const val WEEK_SCAN_DAYS = 7

    /** API<31 无精确闹钟开关，视为允许；API>=31 读取系统授权状态。 */
    fun exactAlarmEnabled(context: Context): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return true
        val alarm = context.getSystemService(AlarmManager::class.java) ?: return false
        return alarm.canScheduleExactAlarms()
    }

    /**
     * 计算严格大于 [fromMillis] 的下一次触发时间（本地时区）。
     * once 使用原 [ReminderItem.triggerTime]（已含提前量），已过期返回 0；
     * daily / weekly 按 hour/minute 重算，并前移 [ReminderItem.advanceMin]。
     */
    fun nextTrigger(item: ReminderItem, fromMillis: Long): Long {
        return when (item.repeat.lowercase()) {
            REPEAT_ONCE -> if (item.triggerTime > fromMillis) item.triggerTime else 0L
            REPEAT_WEEKLY -> nextWeekly(item, fromMillis)
            else -> nextDaily(item, fromMillis)
        }
    }

    /** 按当前时间计算并注册闹钟，同时回写 nextTriggerAt。 */
    fun schedule(context: Context, item: ReminderItem): Boolean {
        val now = System.currentTimeMillis()
        // Web 下发的 triggerTime 是当前权威值（含提前量）；仍有效时直接沿用，
        // 过期或被系统清空后才按 hour/minute 重算。
        val next = if (item.triggerTime > now) item.triggerTime else nextTrigger(item, now)
        if (next <= 0L) return false
        val registered = scheduleAt(context, item.notificationId, item.scheduleId, next)
        if (registered) {
            ReminderStore.updateNextTrigger(context, item.scheduleId, next)
        }
        return registered
    }

    /** 在指定时间注册闹钟；requestCode 取 notificationId，与通知 id 一一对应。 */
    fun scheduleAt(
        context: Context,
        notificationId: Int,
        scheduleId: String,
        triggerAt: Long
    ): Boolean {
        if (triggerAt <= 0L) return false
        val alarm = context.getSystemService(AlarmManager::class.java) ?: return false
        val pending = firePendingIntent(context, notificationId, scheduleId, triggerAt)
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && alarm.canScheduleExactAlarms()) {
                alarm.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pending)
            } else {
                alarm.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pending)
            }
            true
        } catch (err: SecurityException) {
            // 精确闹钟授权可能在检查与注册之间被撤销，降级为非精确闹钟，提醒仍会送达。
            Log.w(TAG, "提醒闹钟注册被系统拒绝，降级为非精确闹钟", err)
            runCatching { alarm.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pending) }
                .onFailure { Log.w(TAG, "提醒闹钟降级注册失败", it) }
                .isSuccess
        }
    }

    /** 逐个注册，返回实际成功注册的数量。 */
    fun scheduleAll(context: Context, items: List<ReminderItem>): Int =
        items.count { schedule(context, it) }

    /** 取消所有已持久化日程对应的闹钟（含本次镜像中即将被删除的旧日程）。 */
    fun cancelAll(context: Context) {
        ReminderStore.loadAll(context).forEach { cancelAt(context, it.notificationId) }
    }

    /** 开机 / 应用更新 / 时间或时区变化后，以当前时间为基准重新对齐全部提醒。 */
    fun realign(context: Context): Int {
        cancelAll(context)
        return scheduleAll(context, ReminderStore.loadAll(context))
    }

    private fun cancelAt(context: Context, notificationId: Int) {
        val alarm = context.getSystemService(AlarmManager::class.java) ?: return
        // 额外字段不参与 PendingIntent 匹配，FLAG_NO_CREATE 可避免取消时新建无意义实例。
        val existing = PendingIntent.getBroadcast(
            context,
            notificationId,
            fireIntent(context, "", 0L),
            PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE
        ) ?: return
        alarm.cancel(existing)
        existing.cancel()
    }

    private fun fireIntent(context: Context, scheduleId: String, triggerAt: Long): Intent =
        Intent(context, ReminderReceiver::class.java).apply {
            action = ACTION_FIRE
            putExtra(EXTRA_SCHEDULE_ID, scheduleId)
            putExtra(EXTRA_TRIGGER_AT, triggerAt)
        }

    private fun firePendingIntent(
        context: Context,
        notificationId: Int,
        scheduleId: String,
        triggerAt: Long
    ): PendingIntent = PendingIntent.getBroadcast(
        context,
        notificationId,
        fireIntent(context, scheduleId, triggerAt),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )

    private fun nextDaily(item: ReminderItem, fromMillis: Long): Long {
        val advance = item.advanceMin.coerceIn(0, 180)
        // 提前量把时间前移后可能落到前一天，因此多扫描两天。
        for (offset in 0..2) {
            val candidate = Calendar.getInstance().apply {
                timeInMillis = fromMillis
                add(Calendar.DAY_OF_YEAR, offset)
                set(Calendar.HOUR_OF_DAY, item.hour.coerceIn(0, 23))
                set(Calendar.MINUTE, item.minute.coerceIn(0, 59))
                set(Calendar.SECOND, 0)
                set(Calendar.MILLISECOND, 0)
                add(Calendar.MINUTE, -advance)
            }
            if (candidate.timeInMillis > fromMillis) return candidate.timeInMillis
        }
        return 0L
    }

    private fun nextWeekly(item: ReminderItem, fromMillis: Long): Long {
        val days = item.weekdays.filter { it in 0..6 }.toSet()
        if (days.isEmpty()) return nextDaily(item, fromMillis)
        val advance = item.advanceMin.coerceIn(0, 180)
        // 扫描 8 天可覆盖「仅指定今天且时间已过」与提前量跨日的情形。
        for (offset in 0..WEEK_SCAN_DAYS + 1) {
            val candidate = Calendar.getInstance().apply {
                timeInMillis = fromMillis
                add(Calendar.DAY_OF_YEAR, offset)
                set(Calendar.HOUR_OF_DAY, item.hour.coerceIn(0, 23))
                set(Calendar.MINUTE, item.minute.coerceIn(0, 59))
                set(Calendar.SECOND, 0)
                set(Calendar.MILLISECOND, 0)
            }
            // 星期按计划当天判断，提前量只改变时刻，不改变归属的星期。
            val dayIndex = candidate.get(Calendar.DAY_OF_WEEK) - Calendar.SUNDAY
            if (dayIndex !in days) continue
            candidate.add(Calendar.MINUTE, -advance)
            if (candidate.timeInMillis > fromMillis) {
                return candidate.timeInMillis
            }
        }
        return 0L
    }
}
