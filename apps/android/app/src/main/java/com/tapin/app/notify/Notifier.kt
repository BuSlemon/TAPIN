package com.tapin.app.notify

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.tapin.app.MainActivity
import com.tapin.app.R

/**
 * 系统通知基础设施：统一渠道、权限检查与普通提醒投递。
 *
 * 通知答题已迁移到 [com.tapin.app.notify.learning] 的原生 RemoteViews 学习卡，
 * 本文件不再包含题目通知、结果通知或答题 Action。
 */
object Notifier {
    /** 统一通知渠道：普通提醒与原生学习卡共用。 */
    const val CHANNEL_ID = "tapin_reminder"

    /** 旧版本微学习独立渠道。已被统一渠道取代，启动时清理。 */
    private const val LEGACY_CHANNEL_ID = "micro_learning_v2"

    /** 提醒通知统一 tag，与 notificationId 共同确定唯一通知。 */
    const val REMINDER_TAG = "tapin_reminder"

    /** 旧版答题通知的 tag / id，仅用于升级后清理残留，不再投递。 */
    private const val LEGACY_MICRO_TAG = "tapin_micro"
    private const val LEGACY_MICRO_ID = 4001

    private const val REMINDER_OPEN_REQUEST = 900_000
    private const val TAG = "TapinNotify"

    /** 创建统一通知渠道；渠道已存在时不重复创建，但每次都会清理旧微学习渠道。 */
    fun ensureChannel(context: Context) {
        val manager = context.getSystemService(NotificationManager::class.java) ?: return
        runCatching { manager.deleteNotificationChannel(LEGACY_CHANNEL_ID) }
        if (manager.getNotificationChannel(CHANNEL_ID) != null) return
        val channel = NotificationChannel(
            CHANNEL_ID,
            context.getString(R.string.notif_channel_reminder),
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = context.getString(R.string.notif_channel_reminder_desc)
            setShowBadge(true)
        }
        manager.createNotificationChannel(channel)
    }

    /**
     * 通知是否真正可送达：系统通知权限、应用级开关、以及统一渠道本身都必须是开启状态。
     * 渠道被用户在系统设置里关闭时，notify() 不会抛异常但通知会被静默丢弃，必须提前识别。
     */
    fun canPost(context: Context): Boolean {
        // POST_NOTIFICATIONS 仅 Android 13+ 存在；低版本直接看系统通知开关。
        if (
            android.os.Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(
                context,
                android.Manifest.permission.POST_NOTIFICATIONS
            ) != PackageManager.PERMISSION_GRANTED
        ) {
            return false
        }
        if (!NotificationManagerCompat.from(context).areNotificationsEnabled()) return false
        return !isChannelBlocked(context)
    }

    /** 统一渠道是否被系统设置为“关闭”。渠道尚未创建时视为可用。 */
    fun isChannelBlocked(context: Context): Boolean {
        val manager = context.getSystemService(NotificationManager::class.java) ?: return false
        val channel = manager.getNotificationChannel(CHANNEL_ID) ?: return false
        return channel.importance == NotificationManager.IMPORTANCE_NONE
    }

    /**
     * 立即发布一条真实提醒通知（任意内容，不依赖微学习队列）。
     * 点击通知打开 MainActivity，路由以 tapin_route extra 交给启动流程处理。
     * @return 是否真正发出；无通知权限或系统拒绝时返回 false，由调用方如实反馈。
     */
    fun showReminder(
        context: Context,
        notificationId: Int,
        title: String,
        body: String,
        route: String
    ): Boolean {
        if (!canPost(context)) return false
        ensureChannel(context)

        val builder = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_notif_small)
            .setColor(ContextCompat.getColor(context, R.color.notif_brand))
            .setContentTitle(title)
            .setContentText(body)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setAutoCancel(true)
            .setContentIntent(openAppIntent(context, REMINDER_OPEN_REQUEST + notificationId, route))
        if (body.isNotBlank()) {
            builder.setStyle(NotificationCompat.BigTextStyle().bigText(body))
        }

        return post(context, REMINDER_TAG, notificationId, builder.build())
    }

    /**
     * 清除升级前旧版本可能残留的答题通知。
     * 新系统不再向该 tag/id 投递任何内容，这里只做一次性清理。
     */
    fun cancelLegacyMicro(context: Context) {
        NotificationManagerCompat.from(context).cancel(LEGACY_MICRO_TAG, LEGACY_MICRO_ID)
    }

    /** 统一投递入口：提醒与学习卡共用，投递方式与「通知测试」保持一致。 */
    private fun post(context: Context, tag: String, id: Int, notification: Notification): Boolean {
        return try {
            NotificationManagerCompat.from(context).notify(tag, id, notification)
            true
        } catch (err: SecurityException) {
            android.util.Log.w(TAG, "通知投递被系统拒绝", err)
            false
        } catch (err: Exception) {
            android.util.Log.w(TAG, "通知构建/投递失败", err)
            false
        }
    }

    private fun openAppIntent(context: Context, requestCode: Int, route: String): PendingIntent {
        val intent = Intent(context, MainActivity::class.java).apply {
            putExtra(MainActivity.EXTRA_TAPIN_ROUTE, route)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        }
        return PendingIntent.getActivity(
            context,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }
}
