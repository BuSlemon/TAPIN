package com.tapin.app.data

import android.app.Application
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.tapin.app.notify.NotificationQueue
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/**
 * 原生通知队列：任务幂等、到期选择、过期清理。
 * 作答 / 回复消费由 LearningNotificationRepositoryTest 覆盖，旧 NotificationQueue.answer 已删除。
 * 使用内存库，避免与 Application 启动逻辑和其他测试相互干扰。
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = Application::class)
class NotificationQueueTest {

    private lateinit var db: WordFlowDatabase

    @Before
    fun setUp() {
        db = Room.inMemoryDatabaseBuilder(
            ApplicationProvider.getApplicationContext(),
            WordFlowDatabase::class.java
        ).allowMainThreadQueries().build()
    }

    @After
    fun tearDown() {
        db.close()
    }

    private fun task(id: String, scheduledAt: Long, wordId: String = "ja-1"): NotificationTaskEntity =
        NotificationTaskEntity(
            id = id,
            wordId = wordId,
            lang = "ja",
            type = "meaning",
            typeLabel = "单词选释义",
            prompt = "猫",
            question = "选择正确的释义",
            optionsJson = """[{"id":"A","text":"猫"},{"id":"B","text":"犬"}]""",
            answerId = "A",
            answerText = "猫",
            spelling = "猫",
            definition = "猫",
            createdAt = scheduledAt - 1000,
            scheduledAt = scheduledAt
        )

    @Test
    fun 任务入队幂等且按到期时间选择() = runBlocking {
        val now = System.currentTimeMillis()
        db.notificationTaskDao().insertAll(listOf(task("t1", now - 1000), task("t2", now - 500, "ja-2")))
        db.notificationTaskDao().insertAll(listOf(task("t1", now - 1000)))

        assertEquals(2, db.notificationTaskDao().queuedCount())
        val due = db.notificationTaskDao().nextDue(now)
        assertNotNull(due)
        assertEquals("t1", due!!.id)

        db.notificationTaskDao().markShown("t1")
        assertEquals("t2", db.notificationTaskDao().nextDue(now)!!.id)
    }

    @Test
    fun 超过一天未展示的任务同步时过期() = runBlocking {
        val now = System.currentTimeMillis()
        db.notificationTaskDao().insertAll(listOf(task("t1", now - 25 * 60 * 60 * 1000L)))

        NotificationQueue.sync(ApplicationProvider.getApplicationContext(), db, emptyList())

        assertEquals(0, db.notificationTaskDao().queuedCount())
    }

    @Test
    fun 超过展示时效的积压任务不再补推() = runBlocking {
        val now = System.currentTimeMillis()
        db.notificationTaskDao().insertAll(
            listOf(
                task("stale", now - 3 * 60 * 60 * 1000L),
                task("fresh", now - 10 * 60 * 1000L, "ja-2"),
                task("future", now + 30 * 60 * 1000L, "ja-3")
            )
        )

        // 与 NotificationQueue.showNext 相同的跳过口径：晚于计划 2 小时的任务作废。
        db.notificationTaskDao().expireBefore(now - NotificationQueue.STALE_AFTER_MS)

        assertEquals("fresh", db.notificationTaskDao().nextDue(now)!!.id)
        assertEquals(2, db.notificationTaskDao().queuedCount())
        assertEquals("expired", db.notificationTaskDao().byId("stale")!!.status)
    }
}
