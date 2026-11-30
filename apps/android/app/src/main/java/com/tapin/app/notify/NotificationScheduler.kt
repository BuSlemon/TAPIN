package com.tapin.app.notify

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import com.tapin.app.notify.learning.LearningNotificationController
import java.time.LocalDate
import java.util.Calendar
import java.util.concurrent.TimeUnit

/**
 * 通知调度：
 *  - AlarmManager 精确闹钟负责按用户设定的间隔推送；
 *  - WorkManager 周期任务作为兜底（设备重启 / 精确闹钟不可用时）；
 *  - 支持 9:00–22:00 时间窗、暂停今日、稍后提醒。
 */
object NotificationScheduler {
    const val PREFS = "wordflow.prefs"
    const val REQ_MICRO = 1001
    private const val KEY_PAUSED_DAY = "paused_day"
    private const val KEY_INTERVAL_MIN = "interval_min"
    private const val KEY_START_HOUR = "start_hour"
    private const val KEY_END_HOUR = "end_hour"
    private const val KEY_LANG = "active_lang"

    fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun activeLang(context: Context): String = prefs(context).getString(KEY_LANG, "ja") ?: "ja"

    fun intervalMinutes(context: Context): Int = prefs(context).getInt(KEY_INTERVAL_MIN, 60)

    fun startHour(context: Context): Int = prefs(context).getInt(KEY_START_HOUR, 9)

    fun endHour(context: Context): Int = prefs(context).getInt(KEY_END_HOUR, 22)

    fun isPausedToday(context: Context): Boolean =
        prefs(context).getString(KEY_PAUSED_DAY, "") == LocalDate.now().toString()

    fun pauseToday(context: Context) {
        prefs(context).edit().putString(KEY_PAUSED_DAY, LocalDate.now().toString()).apply()
        cancel(context)
        // 暂停今日同时收尾学习会话：未作答题目回队列，避免活跃会话悬挂。
        LearningNotificationController.pauseAsync(context)
    }

    fun resumeToday(context: Context) {
        prefs(context).edit().remove(KEY_PAUSED_DAY).apply()
        scheduleNext(context)
    }

    /** 保存 Web 下发的通知策略（时段 / 间隔 / 语言）。 */
    fun savePolicy(context: Context, intervalMin: Int?, startHour: Int?, endHour: Int?, lang: String?) {
        val editor = prefs(context).edit()
        intervalMin?.let { editor.putInt(KEY_INTERVAL_MIN, it.coerceIn(5, 480)) }
        startHour?.let { editor.putInt(KEY_START_HOUR, it.coerceIn(0, 23)) }
        endHour?.let { editor.putInt(KEY_END_HOUR, it.coerceIn(1, 24)) }
        lang?.let { editor.putString(KEY_LANG, it) }
        editor.apply()
    }

    fun scheduleNext(context: Context, delayMs: Long = -1L) {
        if (isPausedToday(context)) return
        val delay = if (delayMs > 0) delayMs else intervalMinutes(context) * 60_000L
        scheduleAt(context, nextAllowedTime(context, System.currentTimeMillis() + delay))
    }

    fun scheduleAt(context: Context, atMillis: Long) {
        val alarm = context.getSystemService(AlarmManager::class.java) ?: return
        val pending = PendingIntent.getBroadcast(
            context,
            REQ_MICRO,
            Intent(context, MicroLearningReceiver::class.java).setAction(MicroLearningReceiver.ACTION_SHOW),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && alarm.canScheduleExactAlarms()) {
            alarm.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, atMillis, pending)
        } else {
            alarm.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, atMillis, pending)
        }
    }

    fun cancel(context: Context) {
        cancelAlarm(context)
        Notifier.cancelLegacyMicro(context)
    }

    /** 只取消下一次闹钟，保留当前已展示通知。 */
    fun cancelAlarm(context: Context) {
        val alarm = context.getSystemService(AlarmManager::class.java) ?: return
        val pending = PendingIntent.getBroadcast(
            context,
            REQ_MICRO,
            Intent(context, MicroLearningReceiver::class.java).setAction(MicroLearningReceiver.ACTION_SHOW),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        alarm.cancel(pending)
    }

    /** 兜底周期任务：AlarmManager 被系统限制时仍能推送 */
    fun enablePeriodicFallback(context: Context) {
        val request = PeriodicWorkRequestBuilder<MicroLearningWorker>(60, TimeUnit.MINUTES)
            .setInitialDelay(intervalMinutes(context).toLong(), TimeUnit.MINUTES)
            .build()
        WorkManager.getInstance(context).enqueueUniquePeriodicWork(
            "micro_learning",
            ExistingPeriodicWorkPolicy.UPDATE,
            request
        )
    }

    private fun nextAllowedTime(context: Context, proposed: Long): Long {
        val start = startHour(context)
        val end = endHour(context)
        val calendar = Calendar.getInstance().apply { timeInMillis = proposed }
        val hour = calendar.get(Calendar.HOUR_OF_DAY)
        if (hour in start until end) return proposed
        val target = Calendar.getInstance().apply {
            timeInMillis = proposed
            if (hour >= end) add(Calendar.DAY_OF_YEAR, 1)
            set(Calendar.HOUR_OF_DAY, start)
            set(Calendar.MINUTE, 0)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }
        return target.timeInMillis
    }
}
