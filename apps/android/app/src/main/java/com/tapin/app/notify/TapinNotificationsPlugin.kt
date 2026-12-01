package com.tapin.app.notify

import android.Manifest
import android.app.AlarmManager
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.ActivityCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.tapin.app.MainActivity
import com.tapin.app.data.NotificationTaskEntity
import com.tapin.app.data.WordFlowDatabase
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import org.json.JSONArray

/**
 * Web ↔ 原生通知桥：
 * - Web 预生成任务队列并通过 syncQueue 下发；
 * - 原生按计划展示四选项通知，作答写入 notification_reply；
 * - Web 前台恢复时通过 getReplies 取走回复并 ackReplies 确认。
 */
@CapacitorPlugin(name = "TapinNotifications")
class TapinNotificationsPlugin : Plugin() {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    private fun db(): WordFlowDatabase = WordFlowDatabase.get(context)

    @PluginMethod
    fun syncQueue(call: PluginCall) {
        val tasks = parseTasks(call.getArray("tasks"))
        val settings = call.getObject("settings")
        val enabled = settings?.optBoolean("enabled", true) ?: true
        if (settings != null) {
            NotificationScheduler.savePolicy(
                context,
                settings.optInt("intervalMin").takeIf { settings.has("intervalMin") },
                settings.optInt("startHour").takeIf { settings.has("startHour") },
                settings.optInt("endHour").takeIf { settings.has("endHour") },
                settings.optString("lang").takeIf { it.isNotBlank() }
            )
        }
        scope.launch {
            try {
                if (!enabled) {
                    NotificationScheduler.cancelAlarm(context)
                } else {
                    NotificationQueue.sync(context, db(), tasks)
                }
                call.resolve(statusObject())
            } catch (err: Exception) {
                call.reject("同步通知队列失败", err)
            }
        }
    }

    @PluginMethod
    fun status(call: PluginCall) {
        scope.launch {
            call.resolve(statusObject())
        }
    }

    @PluginMethod
    fun getReplies(call: PluginCall) {
        scope.launch {
            val array = JSArray()
            NotificationQueue.pendingReplies(db()).forEach { reply ->
                array.put(
                    JSObject().apply {
                        put("taskId", reply.taskId)
                        put("wordId", reply.wordId)
                        put("lang", reply.lang)
                        put("questionType", reply.questionType)
                        put("optionId", reply.optionId)
                        put("correctAnswerId", reply.correctAnswerId)
                        put("correct", reply.correct)
                        put("shownAt", reply.shownAt)
                        put("answeredAt", reply.answeredAt)
                    }
                )
            }
            call.resolve(JSObject().put("replies", array))
        }
    }

    @PluginMethod
    fun ackReplies(call: PluginCall) {
        val ids = ArrayList<String>()
        val array = call.getArray("taskIds")
        if (array != null) {
            for (index in 0 until array.length()) {
                val id = array.optString(index, "")
                if (id.isNotBlank()) ids.add(id)
            }
        }
        scope.launch {
            NotificationQueue.ackReplies(db(), ids)
            call.resolve(JSObject().put("acked", ids.size))
        }
    }

    @PluginMethod
    fun showNextNow(call: PluginCall) {
        scope.launch {
            // 投递失败不向 Web 抛异常，统一返回 shown=false，由页面提示原因。
            val task = runCatching { NotificationQueue.showNext(context, db(), force = true) }
                .onFailure { android.util.Log.w("TapinNotify", "手动投递通知失败", it) }
                .getOrNull()
            call.resolve(JSObject().put("shown", task != null))
        }
    }

    @PluginMethod
    fun showNow(call: PluginCall) {
        val title = call.getString("title")?.trim().orEmpty()
        if (title.isBlank()) {
            call.reject("title 不能为空")
            return
        }
        val body = call.getString("body")?.trim().orEmpty()
        val notificationId = readInt(call, "notificationId")
            ?: (System.currentTimeMillis() and 0xFFFFFFFFL).toInt()
        val route = normalizeRoute(call.getString("route"))
        // 权限缺失时如实返回 shown=false，由 Web 提示用户，不伪造成功。
        val shown = Notifier.showReminder(context, notificationId, title, body, route)
        call.resolve(JSObject().put("shown", shown))
    }

    @PluginMethod
    fun syncSchedules(call: PluginCall) {
        val array = call.getArray("items")
        if (array == null) {
            call.reject("缺少 items 参数")
            return
        }
        val items = parseReminders(array)
        scope.launch {
            try {
                // 全量镜像：先撤销全部旧闹钟，再持久化并逐个注册，
                // 保证同一日程不重复注册、已删除的日程不再触发。
                ReminderScheduler.cancelAll(context)
                ReminderStore.replaceAll(context, items)
                val synced = ReminderScheduler.scheduleAll(context, items)
                call.resolve(
                    JSObject()
                        .put("synced", synced)
                        .put("exactAlarm", ReminderScheduler.exactAlarmEnabled(context))
                )
            } catch (err: Exception) {
                call.reject("同步提醒日程失败", err)
            }
        }
    }

    @PluginMethod
    fun clearSchedules(call: PluginCall) {
        scope.launch {
            try {
                val cleared = ReminderStore.loadAll(context).size
                ReminderScheduler.cancelAll(context)
                ReminderStore.replaceAll(context, emptyList())
                call.resolve(JSObject().put("cleared", cleared))
            } catch (err: Exception) {
                call.reject("清除提醒日程失败", err)
            }
        }
    }

    @PluginMethod
    fun consumeLaunchRoute(call: PluginCall) {
        // 页面加载时 MainActivity 可能已完成跳转并清除路由，此时返回空串，避免重复跳转。
        val route = (activity as? MainActivity)?.takeLaunchRoute().orEmpty()
        call.resolve(JSObject().put("route", route))
    }

    /**
     * 确保系统闹钟存在：覆盖安装、强制停止或系统清理会撤销已注册的闹钟，
     * 此时队列仍有任务却不会再触发；前台恢复时调用本方法重新排程。
     */
    @PluginMethod
    fun ensureScheduled(call: PluginCall) {
        scope.launch {
            runCatching { NotificationQueue.scheduleNext(context, db()) }
                .onFailure { android.util.Log.w("TapinNotify", "重排通知闹钟失败", it) }
            call.resolve(statusObject())
        }
    }

    @PluginMethod
    fun pauseToday(call: PluginCall) {
        NotificationScheduler.pauseToday(context)
        call.resolve(JSObject().put("paused", true))
    }

    @PluginMethod
    fun resumeToday(call: PluginCall) {
        scope.launch {
            NotificationQueue.scheduleNext(context, db())
            call.resolve(statusObject())
        }
    }

    @PluginMethod
    fun requestPermission(call: PluginCall) {
        val activity = activity
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && activity != null) {
            val granted = ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) ==
                PackageManager.PERMISSION_GRANTED
            if (!granted) {
                ActivityCompat.requestPermissions(
                    activity,
                    arrayOf(Manifest.permission.POST_NOTIFICATIONS),
                    REQUEST_NOTIFICATIONS
                )
            }
        }
        scope.launch {
            call.resolve(statusObject())
        }
    }

    companion object {
        private const val REQUEST_NOTIFICATIONS = 9101
        private const val MAX_ROUTE_LENGTH = 512
    }

    private suspend fun statusObject(): JSObject {
        val alarm = context.getSystemService(AlarmManager::class.java)
        val exact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarm?.canScheduleExactAlarms() == true
        val permission = when {
            Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ->
                if (NotificationManagerCompat.from(context).areNotificationsEnabled()) "granted" else "denied"
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) !=
                PackageManager.PERMISSION_GRANTED -> "default"
            NotificationManagerCompat.from(context).areNotificationsEnabled() -> "granted"
            else -> "denied"
        }
        return JSObject().apply {
            put("background", true)
            put("permission", permission)
            put("exactAlarm", exact)
            put("pausedToday", NotificationScheduler.isPausedToday(context))
            put("queued", db().notificationTaskDao().queuedCount())
            // 队列尾部的计划时间：Web 补充队列时据此续排，避免新任务插到未展示任务之前。
            put("lastScheduledAt", db().notificationTaskDao().lastQueuedAt() ?: 0L)
            // 队列首条的计划时间：Web 据此显示真实的「下次推送」，而不是过期的本地策略时间。
            put("nextScheduledAt", db().notificationTaskDao().nextQueuedAt() ?: 0L)
            val wordIds = JSArray()
            db().notificationTaskDao().queuedWordIds().forEach { wordIds.put(it) }
            put("queuedWordIds", wordIds)
        }
    }

    private fun parseTasks(array: JSArray?): List<NotificationTaskEntity> {
        if (array == null) return emptyList()
        val tasks = ArrayList<NotificationTaskEntity>()
        for (index in 0 until array.length()) {
            val item = array.optJSONObject(index) ?: continue
            val id = item.optString("id", "")
            val wordId = item.optString("wordId", "")
            if (id.isBlank() || wordId.isBlank()) continue
            tasks.add(
                NotificationTaskEntity(
                    id = id,
                    wordId = wordId,
                    lang = item.optString("lang", "ja"),
                    type = item.optString("type", ""),
                    typeLabel = item.optString("typeLabel", ""),
                    prompt = item.optString("prompt", ""),
                    promptSub = item.optString("promptSub").takeIf { it.isNotBlank() },
                    question = item.optString("question", ""),
                    optionsJson = normalizeOptions(item.optJSONArray("options")),
                    answerId = item.optString("answerId", ""),
                    answerText = item.optString("answerText", ""),
                    hint = item.optString("hint").takeIf { it.isNotBlank() },
                    spelling = item.optString("spelling", ""),
                    kana = item.optString("kana").takeIf { it.isNotBlank() },
                    romaji = item.optString("romaji").takeIf { it.isNotBlank() },
                    definition = item.optString("definition", ""),
                    createdAt = item.optLong("createdAt", System.currentTimeMillis()),
                    scheduledAt = item.optLong("scheduledAt", System.currentTimeMillis())
                )
            )
        }
        return tasks
    }

    private fun normalizeOptions(array: JSONArray?): String {
        if (array == null) return "[]"
        val normalized = JSONArray()
        for (index in 0 until array.length()) {
            val option = array.optJSONObject(index) ?: continue
            val id = option.optString("id", "")
            val text = option.optString("text", "")
            if (id.isBlank() || text.isBlank()) continue
            normalized.put(org.json.JSONObject().put("id", id).put("text", text))
        }
        return normalized.toString()
    }

    /** 读取可选的整型参数：兼容 JS 侧可能传入的 Double / Long / 字符串数字。 */
    private fun readInt(call: PluginCall, key: String): Int? =
        (call.data.opt(key) as? Number)?.toInt()

    /** 只接受以 #/ 开头的站内路由，其余一律忽略，避免把任意脚本内容写进 WebView 跳转。 */
    private fun normalizeRoute(raw: String?): String {
        val route = raw?.trim().orEmpty()
        return if (route.startsWith("#/") && route.length <= MAX_ROUTE_LENGTH) route else ""
    }

    private fun parseReminders(array: JSArray): List<ReminderItem> {
        val items = ArrayList<ReminderItem>()
        for (index in 0 until array.length()) {
            val item = array.optJSONObject(index) ?: continue
            val scheduleId = item.optString("scheduleId", "").trim()
            val title = item.optString("title", "").trim()
            if (scheduleId.isBlank() || title.isBlank() || !item.has("notificationId")) {
                android.util.Log.w("TapinNotify", "跳过无效提醒日程，index=$index")
                continue
            }
            val weekdays = ArrayList<Int>()
            item.optJSONArray("weekdays")?.let { days ->
                for (dayIndex in 0 until days.length()) {
                    weekdays.add(days.optInt(dayIndex))
                }
            }
            val repeat = when (val raw = item.optString("repeat", "once").lowercase()) {
                "daily", "weekly", "once" -> raw
                else -> "once"
            }
            items.add(
                ReminderItem(
                    scheduleId = scheduleId,
                    notificationId = item.optInt("notificationId", 0),
                    notificationType = item.optString("notificationType", ""),
                    title = title,
                    body = item.optString("body", ""),
                    route = normalizeRoute(item.optString("route", "")),
                    triggerTime = item.optLong("triggerTime", 0L),
                    repeat = repeat,
                    hour = item.optInt("hour", 0).coerceIn(0, 23),
                    minute = item.optInt("minute", 0).coerceIn(0, 59),
                    weekdays = weekdays,
                    advanceMin = item.optInt("advanceMin", 0).coerceIn(0, 180)
                )
            )
        }
        return items
    }
}
