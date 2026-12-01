package com.tapin.app.notify.learning

import android.Manifest
import android.app.Application
import android.app.NotificationManager
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.tapin.app.data.NotificationTaskEntity
import com.tapin.app.data.WordFlowDatabase
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/**
 * 通知学习控制器：固定 tag/id 的单条通知贯穿「出题 -> 作答 -> 下一题 -> 结束 -> 关闭」，
 * 所有操作都不需要 Activity。
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = Application::class)
class LearningNotificationControllerTest {

    private lateinit var app: Application
    private lateinit var db: WordFlowDatabase
    private lateinit var manager: NotificationManager

    private val now = System.currentTimeMillis()
    private val fourOptions =
        """[{"id":"A","text":"猫"},{"id":"B","text":"犬"},{"id":"C","text":"鸟"},{"id":"D","text":"鱼"}]"""

    @Before
    fun setUp() {
        app = ApplicationProvider.getApplicationContext()
        shadowOf(app).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
        db = Room.inMemoryDatabaseBuilder(app, WordFlowDatabase::class.java)
            .allowMainThreadQueries()
            .build()
        manager = app.getSystemService(NotificationManager::class.java)
    }

    @After
    fun tearDown() {
        db.close()
    }

    private fun task(id: String, scheduledAt: Long): NotificationTaskEntity = NotificationTaskEntity(
        id = id,
        wordId = "ja-$id",
        lang = "ja",
        type = "meaning",
        typeLabel = "单词选释义",
        prompt = "猫",
        question = "选择正确的释义",
        optionsJson = fourOptions,
        answerId = "A",
        answerText = "猫",
        spelling = "猫",
        definition = "猫",
        createdAt = scheduledAt - 1000,
        scheduledAt = scheduledAt
    )

    private suspend fun seed(vararg tasks: NotificationTaskEntity) {
        db.notificationTaskDao().insertAll(tasks.toList())
    }

    private fun learningNotification() = shadowOf(manager).getNotification(
        LearningNotificationContract.TAG,
        LearningNotificationContract.NOTIFICATION_ID
    )

    @Test
    fun 一条学习通知贯穿整轮学习且不打开页面() = runBlocking {
        seed(task("t1", now - 2000), task("t2", now - 1000))

        val first = LearningNotificationController.showNext(app, db)
        assertNotNull(first)
        assertEquals(1, shadowOf(manager).size())
        assertNotNull(learningNotification())
        assertEquals("shown", db.notificationTaskDao().byId("t1")!!.status)

        val session = db.learningSessionDao().active()!!
        LearningNotificationController.answer(app, db, session.id, first!!.id, "B")
        assertEquals(1, shadowOf(manager).size())
        assertEquals(1, db.notificationReplyDao().pending().size)
        assertEquals(LearningNotificationState.FEEDBACK, db.learningSessionDao().byId(session.id)!!.state)

        LearningNotificationController.next(app, db, session.id)
        assertEquals(1, shadowOf(manager).size())
        val advanced = db.learningSessionDao().byId(session.id)!!
        assertEquals("t2", advanced.currentTaskId)
        assertEquals(LearningNotificationState.QUESTION_ACTIVE, advanced.state)

        LearningNotificationController.end(app, db, session.id)
        assertEquals(1, shadowOf(manager).size())
        assertEquals("COMPLETED", db.learningSessionDao().byId(session.id)!!.status)

        LearningNotificationController.close(app)
        assertEquals(0, shadowOf(manager).size())
    }

    @Test
    fun 跳过更新同一条通知并切换题目() = runBlocking {
        seed(task("t1", now - 2000), task("t2", now - 1000))
        val first = LearningNotificationController.showNext(app, db)!!
        val session = db.learningSessionDao().active()!!

        LearningNotificationController.skip(app, db, session.id, first.id)

        assertEquals(1, shadowOf(manager).size())
        assertNotNull(learningNotification())
        val advanced = db.learningSessionDao().byId(session.id)!!
        assertEquals("t2", advanced.currentTaskId)
        assertEquals(LearningNotificationState.QUESTION_ACTIVE, advanced.state)
        assertEquals(0, advanced.answeredCount)
        assertEquals("queued", db.notificationTaskDao().byId("t1")!!.status)
        assertEquals(0, db.notificationReplyDao().pending().size)
    }

    @Test
    fun 稍后撤下通知但保留会话() = runBlocking {
        seed(task("t1", now - 1000))
        LearningNotificationController.showNext(app, db)
        val session = db.learningSessionDao().active()!!

        LearningNotificationController.snooze(app, db)

        assertEquals(0, shadowOf(manager).size())
        assertEquals(session.id, db.learningSessionDao().active()!!.id)
        assertEquals(0, db.learningSessionDao().active()!!.answeredCount)
    }

    @Test
    fun 快速重复点击同一选项只保留一条回复() = runBlocking {
        seed(task("t1", now - 2000), task("t2", now - 1000))
        val first = LearningNotificationController.showNext(app, db)!!
        val session = db.learningSessionDao().active()!!

        repeat(3) {
            LearningNotificationController.answer(app, db, session.id, first.id, "A")
        }

        assertEquals(1, db.notificationReplyDao().pending().size)
        assertEquals(1, db.learningSessionDao().byId(session.id)!!.answeredCount)
        assertEquals(1, shadowOf(manager).size())
    }

    @Test
    fun 无通知权限时不消耗题目且不创建会话() = runBlocking {
        shadowOf(app).denyPermissions(Manifest.permission.POST_NOTIFICATIONS)
        seed(task("t1", now - 1000))

        assertNull(LearningNotificationController.showNext(app, db))
        assertNull(db.learningSessionDao().active())
        assertEquals("queued", db.notificationTaskDao().byId("t1")!!.status)
        assertEquals(0, shadowOf(manager).size())
    }
}
