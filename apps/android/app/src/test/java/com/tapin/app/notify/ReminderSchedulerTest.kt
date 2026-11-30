package com.tapin.app.notify

import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Test
import java.util.Calendar
import java.util.TimeZone

/** 提醒日程下次触发时间的边界测试（纯时间计算，不依赖 Android 运行时）。 */
class ReminderSchedulerTest {
    private lateinit var originalTimeZone: TimeZone

    @Before
    fun setUp() {
        originalTimeZone = TimeZone.getDefault()
        TimeZone.setDefault(TimeZone.getTimeZone("Asia/Shanghai"))
    }

    @After
    fun tearDown() {
        TimeZone.setDefault(originalTimeZone)
    }

    @Test
    fun daily_usesTodayWhenTimeStillAhead() {
        val from = at(2026, 11, 23, 8, 0)
        assertEquals(at(2026, 11, 23, 9, 30), ReminderScheduler.nextTrigger(daily(9, 30), from))
    }

    @Test
    fun daily_rollsToTomorrowWhenTimePassed() {
        val from = at(2026, 11, 23, 10, 0)
        assertEquals(at(2026, 11, 24, 9, 30), ReminderScheduler.nextTrigger(daily(9, 30), from))
    }

    @Test
    fun daily_isStrictlyAfterFrom() {
        val from = at(2026, 11, 23, 9, 30)
        assertEquals(at(2026, 11, 24, 9, 30), ReminderScheduler.nextTrigger(daily(9, 30), from))
    }

    @Test
    fun weekly_picksNextAllowedWeekday() {
        // 2026-11-23 为周一；weekdays 采用与 JS Date.getDay() 一致的 0=周日 … 6=周六。
        val from = at(2026, 11, 23, 8, 0)
        val wednesday = ReminderItem(
            scheduleId = "s1",
            notificationId = 1,
            notificationType = "review",
            title = "复习提醒",
            body = "",
            route = "#/review",
            triggerTime = 0L,
            repeat = "weekly",
            hour = 7,
            minute = 5,
            weekdays = listOf(3)
        )
        assertEquals(at(2026, 11, 25, 7, 5), ReminderScheduler.nextTrigger(wednesday, from))
    }

    @Test
    fun weekly_sameWeekdayRollsToNextWeek() {
        val from = at(2026, 11, 23, 10, 0)
        val monday = ReminderItem(
            scheduleId = "s2",
            notificationId = 2,
            notificationType = "study",
            title = "学习提醒",
            body = "",
            route = "#/learn",
            triggerTime = 0L,
            repeat = "weekly",
            hour = 9,
            minute = 0,
            weekdays = listOf(1)
        )
        assertEquals(at(2026, 11, 30, 9, 0), ReminderScheduler.nextTrigger(monday, from))
    }

    @Test
    fun weekly_withoutWeekdaysFallsBackToDaily() {
        val from = at(2026, 11, 23, 8, 0)
        val item = daily(9, 30).copy(repeat = "weekly", weekdays = emptyList())
        assertEquals(at(2026, 11, 23, 9, 30), ReminderScheduler.nextTrigger(item, from))
    }

    @Test
    fun once_returnsTriggerTimeUntilExpired() {
        val item = daily(0, 0).copy(repeat = "once", triggerTime = at(2026, 11, 23, 12, 0))
        assertEquals(at(2026, 11, 23, 12, 0), ReminderScheduler.nextTrigger(item, at(2026, 11, 23, 11, 0)))
        assertEquals(0L, ReminderScheduler.nextTrigger(item, at(2026, 11, 23, 12, 0)))
    }

    @Test
    fun unknownRepeatFallsBackToDaily() {
        val item = daily(9, 30).copy(repeat = "monthly")
        assertEquals(at(2026, 11, 24, 9, 30), ReminderScheduler.nextTrigger(item, at(2026, 11, 23, 10, 0)))
    }

    private fun daily(hour: Int, minute: Int) = ReminderItem(
        scheduleId = "daily",
        notificationId = 9,
        notificationType = "custom",
        title = "提醒",
        body = "",
        route = "#/review",
        triggerTime = 0L,
        repeat = "daily",
        hour = hour,
        minute = minute,
        weekdays = emptyList()
    )

    private fun at(year: Int, month: Int, day: Int, hour: Int, minute: Int): Long =
        Calendar.getInstance().apply {
            clear()
            set(year, month - 1, day, hour, minute, 0)
        }.timeInMillis
}
