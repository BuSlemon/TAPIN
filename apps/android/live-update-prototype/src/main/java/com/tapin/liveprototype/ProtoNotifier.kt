package com.tapin.liveprototype

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.service.notification.StatusBarNotification
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat

/**
 * 独立原型通知构建器：只使用系统允许的标准样式与标准 Action。
 * 不使用 RemoteViews / customContentView / DecoratedCustomViewStyle。
 */
object ProtoNotifier {
    const val TAG = "tapin_live_proto"
    const val ID = 7901
    const val CHANNEL_ID = "live_proto"

    const val ACTION_ANSWER = "com.tapin.liveprototype.action.ANSWER"
    const val ACTION_NEXT = "com.tapin.liveprototype.action.NEXT"
    const val ACTION_END = "com.tapin.liveprototype.action.END"
    const val ACTION_DISMISS = "com.tapin.liveprototype.action.DISMISS"
    const val EXTRA_OPTION = "option"

    private const val REQ_ANSWER_BASE = 7600
    private const val REQ_NEXT = 7700
    private const val REQ_END = 7701
    private const val REQ_DISMISS = 7702
    private const val REQ_OPEN = 7703

    enum class Variant { FOUR_ACTIONS, TWO_ACTIONS }

    var lastVariant: Variant = Variant.TWO_ACTIONS
        private set

    fun ensureChannel(context: Context) {
        val nm = context.getSystemService(NotificationManager::class.java)
        if (nm.getNotificationChannel(CHANNEL_ID) == null) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "Live Update 原型",
                NotificationManager.IMPORTANCE_DEFAULT
            ).apply {
                description = "独立原型：验证 Android 16 Live Updates"
                setSound(null, null)
                enableVibration(false)
                setShowBadge(false)
            }
            nm.createNotificationChannel(channel)
        }
    }

    fun canPostPromoted(context: Context): Boolean {
        if (Build.VERSION.SDK_INT < 36) return false
        return context.getSystemService(NotificationManager::class.java)
            .canPostPromotedNotifications()
    }

    fun hasPromotedPermission(context: Context): Boolean {
        if (Build.VERSION.SDK_INT < 36) return false
        return context.checkSelfPermission("android.permission.POST_PROMOTED_NOTIFICATIONS") ==
            PackageManager.PERMISSION_GRANTED
    }

    fun post(context: Context, variant: Variant): String {
        ensureChannel(context)
        lastVariant = variant
        val notification = build(context, variant)
        val promotable = if (Build.VERSION.SDK_INT >= 36) {
            notification.hasPromotableCharacteristics()
        } else {
            false
        }
        return try {
            NotificationManagerCompat.from(context).notify(TAG, ID, notification)
            val active = activeNotification(context)
            val flags = active?.notification?.flags ?: 0
            val promoted = Build.VERSION.SDK_INT >= 36 &&
                (flags and Notification.FLAG_PROMOTED_ONGOING) != 0
            val result = "已发布：promotable=$promotable promoted=$promoted flags=0x${Integer.toHexString(flags)}"
            Log.i("LiveProto", result)
            ProtoStore.updateStatus(result)
            result
        } catch (t: Throwable) {
            val result = "发布失败：${t.javaClass.simpleName} ${t.message}"
            Log.e("LiveProto", result, t)
            ProtoStore.updateStatus(result)
            result
        }
    }

    fun refresh(context: Context): String = post(context, lastVariant)

    fun cancel(context: Context) {
        NotificationManagerCompat.from(context).cancel(TAG, ID)
        Log.i("LiveProto", "已取消通知")
    }

    fun activeNotification(context: Context): StatusBarNotification? {
        val nm = context.getSystemService(NotificationManager::class.java)
        return nm.activeNotifications.firstOrNull { it.tag == TAG && it.id == ID }
    }

    fun diagnostics(context: Context): String {
        val sb = StringBuilder()
        sb.appendLine("SDK ${Build.VERSION.SDK_INT} · ${Build.MANUFACTURER} ${Build.MODEL}")
        val notifPermission = if (Build.VERSION.SDK_INT < 33) {
            true
        } else {
            context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) ==
                PackageManager.PERMISSION_GRANTED
        }
        sb.appendLine("POST_NOTIFICATIONS：$notifPermission")
        if (Build.VERSION.SDK_INT >= 36) {
            sb.appendLine("POST_PROMOTED_NOTIFICATIONS：${hasPromotedPermission(context)}")
            sb.appendLine("canPostPromotedNotifications：${canPostPromoted(context)}")
            val active = activeNotification(context)
            if (active == null) {
                sb.appendLine("活动通知：无")
            } else {
                val flags = active.notification.flags
                val promoted = (flags and Notification.FLAG_PROMOTED_ONGOING) != 0
                sb.appendLine("活动通知：promoted=$promoted flags=0x${Integer.toHexString(flags)}")
                sb.appendLine(
                    "hasPromotableCharacteristics：${active.notification.hasPromotableCharacteristics()}"
                )
            }
        } else {
            sb.appendLine("当前系统不支持 Live Updates（需 Android 16 / SDK 36）")
        }
        return sb.toString().trim()
    }

    private fun build(context: Context, variant: Variant): Notification {
        val store = ProtoStore
        val progress = "${store.questionIndex + 1}/${ProtoStore.SESSION_SIZE}"
        val question = "下列哪个单词表示“坚持”？"
        val options = listOf("A. insist", "B. resist", "C. persist", "D. assist")
        val minutes = store.remainingMinutes()

        val title: String
        val contentText: String
        val bigText: String
        when (store.phase) {
            ProtoStore.Phase.QUESTION -> {
                title = "TAPIN 学习进行中"
                contentText = "第 $progress 题 · $question"
                bigText = buildString {
                    appendLine("第 $progress 题")
                    appendLine(question)
                    appendLine(options.joinToString("   "))
                    append("剩余约 $minutes 分钟 · 进度 $progress")
                }
            }
            ProtoStore.Phase.FEEDBACK -> {
                val selected = store.selectedOption ?: -1
                val letter = ('A' + selected)
                val correct = selected == ProtoStore.CORRECT_OPTION
                title = if (correct) "回答正确 · $letter" else "回答错误 · $letter"
                contentText = if (correct) "persist = 坚持，继续保持" else "正确答案是 C. persist"
                bigText = buildString {
                    appendLine("你选择了 $letter. ${options.getOrNull(selected)?.removePrefix("$letter. ") ?: ""}")
                    appendLine(if (correct) "判定：正确" else "判定：错误 · 正确答案 C. persist")
                    append("剩余约 $minutes 分钟 · 进度 $progress")
                }
            }
            ProtoStore.Phase.COMPLETED -> {
                title = "本轮学习完成"
                contentText = "已完成 $progress 题"
                bigText = "本轮学习已结束。此原型通知不会继续接受答案。"
            }
        }

        val builder = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.stat_notify_chat)
            .setContentTitle(title)
            .setContentText(contentText)
            .setStyle(NotificationCompat.BigTextStyle().bigText(bigText))
            .setOngoing(store.phase != ProtoStore.Phase.COMPLETED)
            .setOnlyAlertOnce(true)
            .setAutoCancel(false)
            .setShowWhen(true)
            .setWhen(System.currentTimeMillis() + store.remainingMs())
            .setUsesChronometer(true)
            .setChronometerCountDown(true)
            .setShortCriticalText(progress)
            .setRequestPromotedOngoing(true)
            .setCategory(NotificationCompat.CATEGORY_PROGRESS)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setContentIntent(openPendingIntent(context))
            .setDeleteIntent(broadcast(context, ACTION_DISMISS, -1, REQ_DISMISS))

        when (store.phase) {
            ProtoStore.Phase.QUESTION -> {
                when (variant) {
                    Variant.FOUR_ACTIONS -> options.forEachIndexed { index, label ->
                        builder.addAction(
                            0,
                            label,
                            broadcast(context, ACTION_ANSWER, index, REQ_ANSWER_BASE + index)
                        )
                    }
                    Variant.TWO_ACTIONS -> {
                        builder.addAction(0, "下一题", broadcast(context, ACTION_NEXT, -1, REQ_NEXT))
                        builder.addAction(0, "结束", broadcast(context, ACTION_END, -1, REQ_END))
                    }
                }
            }
            ProtoStore.Phase.FEEDBACK -> {
                builder.addAction(0, "下一题", broadcast(context, ACTION_NEXT, -1, REQ_NEXT))
                builder.addAction(0, "结束", broadcast(context, ACTION_END, -1, REQ_END))
            }
            ProtoStore.Phase.COMPLETED -> {
                builder.addAction(0, "关闭", broadcast(context, ACTION_END, -1, REQ_END))
            }
        }
        return builder.build()
    }

    private fun broadcast(context: Context, action: String, option: Int, requestCode: Int): PendingIntent {
        val intent = Intent(context, PrototypeReceiver::class.java).apply {
            this.action = action
            putExtra(EXTRA_OPTION, option)
        }
        return PendingIntent.getBroadcast(
            context,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    private fun openPendingIntent(context: Context): PendingIntent {
        val intent = Intent(context, MainActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP)
        }
        return PendingIntent.getActivity(
            context,
            REQ_OPEN,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }
}
