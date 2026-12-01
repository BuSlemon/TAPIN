package com.tapin.app.notify

import android.content.Context
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject

/**
 * 一条由 Web 注册的原生提醒日程。
 * 字段与 TapinNotifications.syncSchedules 的 items 一一对应；
 * lastTriggeredAt / nextTriggerAt 由原生回写，用于防重复弹窗与续排。
 */
data class ReminderItem(
    val scheduleId: String,
    val notificationId: Int,
    val notificationType: String,
    val title: String,
    val body: String,
    /** 站内路由，必须以 #/ 开头；空串表示仅打开应用。 */
    val route: String,
    /** 首次触发时间；repeat=once 时即唯一触发时间。 */
    val triggerTime: Long,
    /** daily / weekly / once。 */
    val repeat: String,
    val hour: Int,
    val minute: Int,
    /** 0 = 周日 … 6 = 周六（与 JS Date.getDay() 一致）；weekly 且为空时按 daily 处理。 */
    val weekdays: List<Int>,
    /** 提前提醒分钟数；daily / weekly 续排时按计划时间前移。 */
    val advanceMin: Int = 0,
    /** 最近一次触发对应的计划时间，用于同一日程防重复弹窗。 */
    val lastTriggeredAt: Long = 0L,
    /** 原生计算出的下一次触发时间，0 表示不再触发。 */
    val nextTriggerAt: Long = 0L
) {
    fun toJson(): JSONObject = JSONObject().apply {
        put("scheduleId", scheduleId)
        put("notificationId", notificationId)
        put("notificationType", notificationType)
        put("title", title)
        put("body", body)
        put("route", route)
        put("triggerTime", triggerTime)
        put("repeat", repeat)
        put("hour", hour)
        put("minute", minute)
        put("weekdays", JSONArray().apply { weekdays.forEach { put(it) } })
        put("advanceMin", advanceMin)
        put("lastTriggeredAt", lastTriggeredAt)
        put("nextTriggerAt", nextTriggerAt)
    }

    companion object {
        /** 缺少 scheduleId 等无效数据返回 null，由调用方跳过，避免脏数据进入调度。 */
        fun fromJson(json: JSONObject): ReminderItem? {
            val scheduleId = json.optString("scheduleId", "")
            if (scheduleId.isBlank()) return null
            val weekdays = ArrayList<Int>()
            val days = json.optJSONArray("weekdays")
            if (days != null) {
                for (index in 0 until days.length()) weekdays.add(days.optInt(index))
            }
            return ReminderItem(
                scheduleId = scheduleId,
                notificationId = json.optInt("notificationId", 0),
                notificationType = json.optString("notificationType", ""),
                title = json.optString("title", ""),
                body = json.optString("body", ""),
                route = json.optString("route", ""),
                triggerTime = json.optLong("triggerTime", 0L),
                repeat = json.optString("repeat", "once"),
                hour = json.optInt("hour", 0),
                minute = json.optInt("minute", 0),
                weekdays = weekdays,
                advanceMin = json.optInt("advanceMin", 0),
                lastTriggeredAt = json.optLong("lastTriggeredAt", 0L),
                nextTriggerAt = json.optLong("nextTriggerAt", 0L)
            )
        }
    }
}

/**
 * 提醒日程的本地持久化（SharedPreferences + org.json）。
 * 独立于微学习队列存储，供广播接收器在应用被划掉甚至重启后读取。
 */
object ReminderStore {
    private const val TAG = "TapinNotify"
    private const val PREFS = "wordflow.reminders"
    private const val KEY_ITEMS = "items"

    private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    @Synchronized
    fun loadAll(context: Context): List<ReminderItem> {
        val raw = prefs(context).getString(KEY_ITEMS, null) ?: return emptyList()
        return try {
            val array = JSONArray(raw)
            (0 until array.length()).mapNotNull { index ->
                array.optJSONObject(index)?.let { ReminderItem.fromJson(it) }
            }
        } catch (err: Exception) {
            Log.w(TAG, "提醒日程解析失败，按空列表处理", err)
            emptyList()
        }
    }

    @Synchronized
    fun replaceAll(context: Context, items: List<ReminderItem>) {
        val array = JSONArray()
        items.forEach { array.put(it.toJson()) }
        // 广播接收器触发后进程可能很快被回收，使用 commit 保证立即落盘。
        val saved = prefs(context).edit().putString(KEY_ITEMS, array.toString()).commit()
        if (!saved) Log.w(TAG, "提醒日程持久化失败")
    }

    @Synchronized
    fun load(context: Context, scheduleId: String): ReminderItem? =
        loadAll(context).firstOrNull { it.scheduleId == scheduleId }

    /**
     * 回写下一次触发时间。
     * @param lastTriggeredAt 传 null 表示保持原有值不变。
     */
    @Synchronized
    fun updateNextTrigger(
        context: Context,
        scheduleId: String,
        nextTriggerAt: Long,
        lastTriggeredAt: Long? = null
    ) {
        val items = loadAll(context)
        var changed = false
        val updated = items.map { item ->
            if (item.scheduleId != scheduleId) {
                item
            } else {
                changed = true
                item.copy(
                    nextTriggerAt = nextTriggerAt,
                    lastTriggeredAt = lastTriggeredAt ?: item.lastTriggeredAt
                )
            }
        }
        if (changed) replaceAll(context, updated)
    }
}
