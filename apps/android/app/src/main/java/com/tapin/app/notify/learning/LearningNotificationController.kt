package com.tapin.app.notify.learning

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import com.tapin.app.data.NotificationTaskEntity
import com.tapin.app.data.WordFlowDatabase
import com.tapin.app.notify.NotificationQueue
import com.tapin.app.notify.NotificationScheduler
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/**
 * 原生通知学习控制器：把「渲染」与「事务状态迁移」串起来。
 *
 * 所有入口都可以在无 Activity 的情况下执行；通知中的操作不会打开 APP，
 * 也不会读写 APP 内页面的临时状态。
 */
object LearningNotificationController {
    private const val TAG = "TapinLearning"
    private const val PERMISSION_RETRY_MS = 60 * 60 * 1000L
    private const val LIVE_PROMOTION_VERIFY_MS = 4_000L

    /**
     * 串行化所有「读会话状态 → 事务 → 渲染」流程。
     * 进程被回收后，Application.onCreate 的恢复与通知广播的处理会并发进入，
     * 若不加锁，恢复协程可能用旧题目状态覆盖刚写入的反馈态。
     */
    private val lock = Mutex()

    /** 闹钟 / 手动推送触发一轮学习，或恢复正在进行的会话。 */
    suspend fun showNext(
        context: Context,
        db: WordFlowDatabase,
        force: Boolean = false
    ): NotificationTaskEntity? = lock.withLock {
        val repo = LearningNotificationRepository(db)
        val now = System.currentTimeMillis()
        val view = repo.beginOrResume(now, force)
        if (view == null) {
            scheduleIfIdle(context, db)
            return null
        }
        val posted = LearningNotificationRenderer.post(context, view)
        if (!posted) {
            // 投递失败：回滚会话并把题目放回队列，避免任务永久停留在 shown。
            repo.abort(view.session.id, now)
            runCatching { NotificationScheduler.scheduleAt(context, now + PERMISSION_RETRY_MS) }
            return null
        }
        syncLive(context, view)
        scheduleEndAlarm(context, view)
        scheduleIfIdle(context, db)
        return view.currentTask
    }

    /** 点击 A/B/C/D：立即锁定本题并进入反馈态。 */
    suspend fun answer(
        context: Context,
        db: WordFlowDatabase,
        sessionId: String,
        taskId: String,
        optionId: String
    ) = lock.withLock {
        val now = System.currentTimeMillis()
        val view = LearningNotificationRepository(db).answer(sessionId, taskId, optionId, now)
        if (view == null) {
            // 过期广播（会话已结束 / 已切题 / 重复点击）：不改变状态，只重建当前界面。
            refreshLocked(context, db)
            return
        }
        postOrRetry(context, view, now)
        scheduleIfIdle(context, db)
    }

    /** 点击「下一题」或「查看结果」。 */
    suspend fun next(context: Context, db: WordFlowDatabase, sessionId: String) = lock.withLock {
        val now = System.currentTimeMillis()
        val view = LearningNotificationRepository(db).advance(sessionId, now)
        if (view == null) {
            refreshLocked(context, db)
            return
        }
        postOrRetry(context, view, now)
        scheduleIfIdle(context, db)
    }

    /** 点击「跳过」：当前题不计分并回队列，直接切到下一题。 */
    suspend fun skip(context: Context, db: WordFlowDatabase, sessionId: String, taskId: String) = lock.withLock {
        val now = System.currentTimeMillis()
        val view = LearningNotificationRepository(db).skip(sessionId, taskId, now)
        if (view == null) {
            // 会话已结束 / 已切题 / 处于反馈态：忽略旧通知的跳过，只重建当前界面。
            refreshLocked(context, db)
            return
        }
        postOrRetry(context, view, now)
        scheduleIfIdle(context, db)
    }

    /** 点击「结束本轮」：保存已答结果，未作答题目回队列，并展示本轮摘要。 */
    suspend fun end(context: Context, db: WordFlowDatabase, sessionId: String) = lock.withLock {
        val now = System.currentTimeMillis()
        val view = LearningNotificationRepository(db)
            .end(sessionId, now, CompletionReason.USER_ENDED) ?: return
        LearningNotificationRenderer.post(context, view)
        LearningLiveUpdateRenderer.cancel(context)
        cancelEndAlarm(context)
        scheduleIfIdle(context, db)
    }

    /** 到时自动结束：不生成摘要，直接撤掉两轨通知，保留已答记录。 */
    suspend fun timeout(context: Context, db: WordFlowDatabase, sessionId: String) = lock.withLock {
        val view = LearningNotificationRepository(db)
            .end(sessionId, System.currentTimeMillis(), CompletionReason.TIME_UP)
        // 旧会话的迟到闹钟不能误删当前新会话的通知。
        if (view == null) return
        LearningNotificationRenderer.cancel(context)
        LearningLiveUpdateRenderer.cancel(context)
        cancelEndAlarm(context)
        scheduleIfIdle(context, db)
    }

    /** 用户清除通知：等价于结束本轮，但不再重建摘要通知。 */
    suspend fun dismiss(context: Context, db: WordFlowDatabase, sessionId: String) = lock.withLock {
        val now = System.currentTimeMillis()
        LearningNotificationRepository(db).end(sessionId, now, CompletionReason.DISMISSED)
        LearningLiveUpdateRenderer.cancel(context)
        cancelEndAlarm(context)
        scheduleIfIdle(context, db)
    }

    /** 「稍后」：保留会话，关闭当前通知，10 分钟后恢复同一条学习卡。 */
    suspend fun snooze(context: Context, db: WordFlowDatabase) {
        LearningNotificationRenderer.cancel(context)
        LearningLiveUpdateRenderer.cancel(context)
        cancelEndAlarm(context)
        runCatching {
            NotificationScheduler.scheduleAt(context, System.currentTimeMillis() + LearningNotificationContract.SNOOZE_MS)
        }.onFailure { android.util.Log.w(TAG, "稍后提醒重排失败", it) }
    }

    /** 完成态点击「完成」：只关闭通知，不改动任何学习数据。 */
    fun close(context: Context) {
        LearningNotificationRenderer.cancel(context)
        LearningLiveUpdateRenderer.cancel(context)
        cancelEndAlarm(context)
    }

    /** 进程重启 / 开机 / APP 冷启动后恢复仍然有效的会话。 */
    suspend fun restore(context: Context, db: WordFlowDatabase) = lock.withLock {
        if (!NotificationPermissionManager.canPost(context)) {
            // 无权限时保留会话与队列，按小时探测，待用户授权后恢复同一条学习卡。
            runCatching {
                NotificationScheduler.scheduleAt(context, System.currentTimeMillis() + PERMISSION_RETRY_MS)
            }.onFailure { android.util.Log.w(TAG, "恢复学习通知时重排权限探测失败", it) }
            return
        }
        val view = LearningNotificationRepository(db).resume(System.currentTimeMillis()) ?: run {
            LearningNotificationRenderer.cancel(context)
            LearningLiveUpdateRenderer.cancel(context)
            cancelEndAlarm(context)
            scheduleIfIdle(context, db)
            return
        }
        LearningNotificationRenderer.post(context, view)
        syncLive(context, view)
        scheduleEndAlarm(context, view)
        scheduleIfIdle(context, db)
    }

    /**
     * 暂停今日：结束活跃会话并回队未作答题目。
     * 由旧的「暂停今日」入口调用，保持原有行为不被删除。
     */
    fun pauseAsync(context: Context) {
        LearningNotificationRenderer.cancel(context)
        LearningLiveUpdateRenderer.cancel(context)
        cancelEndAlarm(context)
        val app = context.applicationContext
        CoroutineScope(Dispatchers.IO).launch {
            runCatching {
                lock.withLock {
                    val db = WordFlowDatabase.get(app)
                    val session = db.learningSessionDao().active() ?: return@withLock
                    LearningNotificationRepository(db).end(
                        session.id,
                        System.currentTimeMillis(),
                        CompletionReason.USER_ENDED
                    )
                }
            }.onFailure { android.util.Log.w(TAG, "暂停今日时结束学习会话失败", it) }
        }
    }

    /** 仅在已持有 [lock] 时调用，避免 Mutex 不可重入导致死锁。 */
    private suspend fun refreshLocked(context: Context, db: WordFlowDatabase) {
        val view = LearningNotificationRepository(db).resume(System.currentTimeMillis())
        if (view != null) {
            LearningNotificationRenderer.post(context, view)
            syncLive(context, view)
            scheduleEndAlarm(context, view)
        } else {
            // 会话已被收尾（过期 / 到时 / 无题）：旧通知不能继续留成可点击入口。
            LearningNotificationRenderer.cancel(context)
            LearningLiveUpdateRenderer.cancel(context)
            cancelEndAlarm(context)
        }
        scheduleIfIdle(context, db)
    }

    private fun postOrRetry(context: Context, view: LearningView, now: Long) {
        if (LearningNotificationRenderer.post(context, view)) {
            syncLive(context, view)
            scheduleEndAlarm(context, view)
            return
        }
        // 已落库但通知投递失败：保留会话，按小时重试恢复，不重复计分。
        runCatching { NotificationScheduler.scheduleAt(context, now + PERMISSION_RETRY_MS) }
    }

    /**
     * 同步 Live Update 展示层。任何异常都只影响这条状态卡，
     * 普通通知与学习记录不受影响（降级到普通通知）。
     */
    private fun syncLive(context: Context, view: LearningView) {
        val gen = runCatching { LearningLiveUpdateRenderer.post(context, view) }.getOrNull()
        if (gen == null) return
        CoroutineScope(Dispatchers.IO).launch {
            // 系统提升不是同步的：延迟复查，未真正获得 Live Update 时自动降级。
            delay(LIVE_PROMOTION_VERIFY_MS)
            if (!LearningLiveUpdateRenderer.isCurrent(gen)) return@launch
            if (LearningLiveUpdateRenderer.isPromoted(context)) {
                android.util.Log.i(TAG, "Live Update 已提升")
            } else {
                android.util.Log.i(TAG, "Live Update 未获系统提升，降级为普通通知")
                LearningLiveUpdateRenderer.fallback(context)
            }
        }
    }

    /** 用独立闹钟在计划时长结束时收尾，进程被回收也不会留下过期学习卡。 */
    private fun scheduleEndAlarm(context: Context, view: LearningView) {
        if (view is LearningView.Completed) {
            cancelEndAlarm(context)
            return
        }
        val deadline = LearningNotificationState.deadline(view.session)
        if (deadline <= System.currentTimeMillis()) return
        val manager = context.getSystemService(AlarmManager::class.java) ?: return
        runCatching {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !manager.canScheduleExactAlarms()) {
                manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, deadline, endAlarmIntent(context, view.session.id))
            } else {
                manager.setExactAndAllowWhileIdle(
                    AlarmManager.RTC_WAKEUP,
                    deadline,
                    endAlarmIntent(context, view.session.id)
                )
            }
        }.onFailure { android.util.Log.w(TAG, "学习到时闹钟安排失败", it) }
    }

    private fun cancelEndAlarm(context: Context) {
        runCatching {
            val manager = context.getSystemService(AlarmManager::class.java) ?: return
            val intent = Intent(context, LearningNotificationActionReceiver::class.java).apply {
                action = LearningNotificationContract.ACTION_TIMEOUT
            }
            val pending = PendingIntent.getBroadcast(
                context,
                LearningNotificationContract.REQ_TIMEOUT,
                intent,
                PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE
            ) ?: return
            manager.cancel(pending)
            pending.cancel()
        }
    }

    private fun endAlarmIntent(context: Context, sessionId: String): PendingIntent {
        val intent = Intent(context, LearningNotificationActionReceiver::class.java).apply {
            action = LearningNotificationContract.ACTION_TIMEOUT
            putExtra(LearningNotificationContract.EXTRA_SESSION_ID, sessionId)
        }
        return PendingIntent.getBroadcast(
            context,
            LearningNotificationContract.REQ_TIMEOUT,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    /**
     * 会话进行中不能再安排队列推送：否则 nextQueued 的 scheduledAt 已过期，
     * 会形成每 30 秒重复唤醒的闹钟循环。会话结束后才恢复正常队列调度。
     */
    private suspend fun scheduleIfIdle(context: Context, db: WordFlowDatabase) {
        runCatching {
            if (db.learningSessionDao().active() != null) {
                NotificationScheduler.cancelAlarm(context)
            } else {
                NotificationQueue.scheduleNext(context, db)
            }
        }.onFailure { android.util.Log.w(TAG, "重排学习通知失败", it) }
    }
}
