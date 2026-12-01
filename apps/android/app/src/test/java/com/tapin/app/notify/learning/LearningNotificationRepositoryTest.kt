package com.tapin.app.notify.learning

import android.app.Application
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.tapin.app.data.NotificationTaskEntity
import com.tapin.app.data.WordFlowDatabase
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/**
 * 通知内答题的事务语义：真实队列取题、锁定、幂等计分、切题、收尾与恢复。
 * 所有用例都直接打真实 Room 事务，不经过通知渲染层。
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = Application::class)
class LearningNotificationRepositoryTest {

    private lateinit var db: WordFlowDatabase
    private lateinit var repo: LearningNotificationRepository

    private val now = 1_800_000_000_000L
    private val fourOptions =
        """[{"id":"A","text":"猫"},{"id":"B","text":"犬"},{"id":"C","text":"鸟"},{"id":"D","text":"鱼"}]"""

    @Before
    fun setUp() {
        db = Room.inMemoryDatabaseBuilder(
            ApplicationProvider.getApplicationContext(),
            WordFlowDatabase::class.java
        ).allowMainThreadQueries().build()
        repo = LearningNotificationRepository(db)
    }

    @After
    fun tearDown() {
        db.close()
    }

    private fun task(
        id: String,
        scheduledAt: Long,
        optionsJson: String = fourOptions,
        answerId: String = "A"
    ): NotificationTaskEntity = NotificationTaskEntity(
        id = id,
        wordId = "ja-$id",
        lang = "ja",
        type = "meaning",
        typeLabel = "单词选释义",
        prompt = "猫",
        question = "选择正确的释义",
        optionsJson = optionsJson,
        answerId = answerId,
        answerText = "猫",
        hint = "常用寒暄语",
        spelling = "猫",
        definition = "猫",
        createdAt = scheduledAt - 1000,
        scheduledAt = scheduledAt
    )

    private suspend fun seed(vararg tasks: NotificationTaskEntity) {
        db.notificationTaskDao().insertAll(tasks.toList())
    }

    @Test
    fun 开始一轮使用真实队列并计算目标题数() = runBlocking {
        seed(task("t1", now - 3000), task("t2", now - 2000), task("t3", now - 1000))

        val view = repo.beginOrResume(now, force = false) as LearningView.Question

        assertEquals("t1", view.task.id)
        assertEquals(3, view.session.targetCount)
        assertEquals(1, view.index)
        assertEquals(4, view.options.size)
        assertEquals("shown", db.notificationTaskDao().byId("t1")!!.status)
        assertEquals(2, db.notificationTaskDao().queuedCount())
        assertNotNull(db.learningSessionDao().active())
    }

    @Test
    fun 恢复活跃会话不会额外消耗题目() = runBlocking {
        seed(task("t1", now - 3000), task("t2", now - 2000), task("t3", now - 1000))

        val first = repo.beginOrResume(now, force = false) as LearningView.Question
        val second = repo.beginOrResume(now + 1000, force = false) as LearningView.Question

        assertEquals(first.session.id, second.session.id)
        assertEquals(first.task.id, second.task.id)
        assertEquals(2, db.notificationTaskDao().queuedCount())
        assertEquals("queued", db.notificationTaskDao().byId("t2")!!.status)
    }

    @Test
    fun 手动推送忽略计划时间但仍使用真实题目() = runBlocking {
        seed(task("future", now + 60 * 60 * 1000L))

        assertNull(repo.beginOrResume(now, force = false))
        val view = repo.beginOrResume(now, force = true) as LearningView.Question
        assertEquals("future", view.task.id)
    }

    @Test
    fun 答对写入回复并计分且不写正式统计() = runBlocking {
        seed(task("t1", now - 2000), task("t2", now - 1000))
        val question = repo.beginOrResume(now, force = false) as LearningView.Question

        val feedback = repo.answer(question.session.id, "t1", "A", now + 500)!!

        assertTrue(feedback.correct)
        assertEquals("A", feedback.chosenOptionId)
        assertEquals(1, feedback.answered)
        val session = db.learningSessionDao().byId(question.session.id)!!
        assertEquals(LearningNotificationState.FEEDBACK, session.state)
        assertEquals(1, session.answeredCount)
        assertEquals(1, session.correctCount)
        val reply = db.notificationReplyDao().byId("t1")!!
        assertEquals("A", reply.optionId)
        assertEquals("A", reply.correctAnswerId)
        assertTrue(reply.correct)
        assertEquals("answered", db.notificationTaskDao().byId("t1")!!.status)
        // 原生只写通知回复，正式统计仍由 Web 前台幂等合并。
        assertEquals(0, db.eventDao().countOfType("NOTIFICATION_ANSWERED"))
        assertTrue(db.progressDao().byLang("ja").isEmpty())
    }

    @Test
    fun 答错记录回复但正确计数不变() = runBlocking {
        seed(task("t1", now - 2000), task("t2", now - 1000))
        val question = repo.beginOrResume(now, force = false) as LearningView.Question

        val feedback = repo.answer(question.session.id, "t1", "B", now + 500)!!

        assertFalse(feedback.correct)
        assertEquals("B", feedback.chosenOptionId)
        val session = db.learningSessionDao().byId(question.session.id)!!
        assertEquals(1, session.answeredCount)
        assertEquals(0, session.correctCount)
        val reply = db.notificationReplyDao().byId("t1")!!
        assertEquals("B", reply.optionId)
        assertEquals("A", reply.correctAnswerId)
        assertFalse(reply.correct)
    }

    @Test
    fun 重复点击不重复计分且保留首次答案() = runBlocking {
        seed(task("t1", now - 2000), task("t2", now - 1000))
        val question = repo.beginOrResume(now, force = false) as LearningView.Question

        repo.answer(question.session.id, "t1", "A", now + 500)
        val second = repo.answer(question.session.id, "t1", "B", now + 600)!!

        assertEquals("A", second.chosenOptionId)
        assertTrue(second.correct)
        assertEquals(1, db.notificationReplyDao().pending().size)
        val session = db.learningSessionDao().byId(question.session.id)!!
        assertEquals(1, session.answeredCount)
        assertEquals(1, session.correctCount)
        assertEquals("A", db.notificationTaskDao().byId("t1")!!.answerOptionId)
    }

    @Test
    fun 过期或无效广播不改变任何状态() = runBlocking {
        seed(task("t1", now - 2000), task("t2", now - 1000))
        val question = repo.beginOrResume(now, force = false) as LearningView.Question

        assertNull(repo.answer("ls-unknown", "t1", "A", now + 100))
        assertNull(repo.answer(question.session.id, "t2", "A", now + 200))
        assertNull(repo.answer(question.session.id, "t1", "Z", now + 300))

        val session = db.learningSessionDao().byId(question.session.id)!!
        assertEquals(LearningNotificationState.QUESTION_ACTIVE, session.state)
        assertEquals(0, session.answeredCount)
        assertTrue(db.notificationReplyDao().pending().isEmpty())
        assertEquals("shown", db.notificationTaskDao().byId("t1")!!.status)

        repo.end(question.session.id, now + 400, CompletionReason.USER_ENDED)
        assertNull(repo.answer(question.session.id, "t1", "A", now + 500))
        assertTrue(db.notificationReplyDao().pending().isEmpty())
    }

    @Test
    fun 下一题推进并重置临时状态() = runBlocking {
        seed(task("t1", now - 3000), task("t2", now - 2000), task("t3", now - 1000))
        val question = repo.beginOrResume(now, force = false) as LearningView.Question
        repo.answer(question.session.id, "t1", "A", now + 500)

        val next = repo.advance(question.session.id, now + 1000) as LearningView.Question
        assertEquals("t2", next.task.id)
        assertEquals(2, next.index)
        val session = db.learningSessionDao().byId(question.session.id)!!
        assertEquals(LearningNotificationState.QUESTION_ACTIVE, session.state)
        assertEquals("t2", session.currentTaskId)
        assertEquals(1, session.answeredCount)
        assertEquals("shown", db.notificationTaskDao().byId("t2")!!.status)

        // 作答前重复点「下一题」只返回当前题，不会多消耗后面的题目。
        val repeated = repo.advance(question.session.id, now + 1100) as LearningView.Question
        assertEquals("t2", repeated.task.id)
        assertEquals(1, db.notificationTaskDao().queuedCount())
    }

    @Test
    fun 跳过当前题不计分不写回复并切换下一题() = runBlocking {
        seed(task("t1", now - 3000), task("t2", now - 2000), task("t3", now - 1000))
        val question = repo.beginOrResume(now, force = false) as LearningView.Question

        val next = repo.skip(question.session.id, "t1", now + 500) as LearningView.Question

        assertEquals("t2", next.task.id)
        assertEquals(1, next.index)
        val session = db.learningSessionDao().byId(question.session.id)!!
        assertEquals(LearningNotificationState.QUESTION_ACTIVE, session.state)
        assertEquals(0, session.answeredCount)
        assertEquals(0, session.correctCount)
        assertEquals("t2", session.currentTaskId)
        // 跳过的题回队列稍后再出现，不写回复、不计分、不写正式统计。
        val skipped = db.notificationTaskDao().byId("t1")!!
        assertEquals("queued", skipped.status)
        assertEquals(now + 500 + LearningNotificationContract.REQUEUE_DELAY_MS, skipped.scheduledAt)
        assertTrue(db.notificationReplyDao().pending().isEmpty())
        assertEquals(0, db.eventDao().countOfType("NOTIFICATION_ANSWERED"))
        assertTrue(db.progressDao().byLang("ja").isEmpty())
    }

    @Test
    fun 没有下一题时跳转会收尾并回队当前题() = runBlocking {
        seed(task("only", now - 1000))
        val question = repo.beginOrResume(now, force = false) as LearningView.Question

        val completed = repo.skip(question.session.id, "only", now + 500) as LearningView.Completed

        assertEquals(CompletionReason.NO_TASKS, completed.reason)
        assertEquals("queued", db.notificationTaskDao().byId("only")!!.status)
        assertEquals("COMPLETED", db.learningSessionDao().byId(question.session.id)!!.status)
        assertTrue(db.notificationReplyDao().pending().isEmpty())
    }

    @Test
    fun 旧会话或反馈态的跳过广播被拒绝() = runBlocking {
        seed(task("t1", now - 2000), task("t2", now - 1000))
        val question = repo.beginOrResume(now, force = false) as LearningView.Question

        assertNull(repo.skip("ls-unknown", "t1", now + 100))
        assertNull(repo.skip(question.session.id, "t2", now + 200))
        repo.answer(question.session.id, "t1", "A", now + 300)
        assertNull(repo.skip(question.session.id, "t1", now + 400))

        val session = db.learningSessionDao().byId(question.session.id)!!
        assertEquals(LearningNotificationState.FEEDBACK, session.state)
        assertEquals(1, session.answeredCount)
        assertEquals("answered", db.notificationTaskDao().byId("t1")!!.status)
    }

    @Test
    fun 达到目标后结束本轮() = runBlocking {
        seed(task("only", now - 1000))
        val question = repo.beginOrResume(now, force = false) as LearningView.Question
        assertEquals(1, question.session.targetCount)
        repo.answer(question.session.id, "only", "A", now + 500)

        val completed = repo.advance(question.session.id, now + 1000) as LearningView.Completed

        assertEquals(CompletionReason.TARGET_REACHED, completed.reason)
        val session = db.learningSessionDao().byId(question.session.id)!!
        assertEquals("COMPLETED", session.status)
        assertEquals(LearningNotificationState.COMPLETED, session.state)
        assertNull(session.currentTaskId)
        assertNull(db.learningSessionDao().active())
        // 已作答题目的结果必须保留，不能因为收尾被回滚或清理。
        assertEquals("answered", db.notificationTaskDao().byId("only")!!.status)
        assertEquals(1, db.notificationReplyDao().pending().size)
    }

    @Test
    fun 手动结束回队未作答题目且保留已答结果() = runBlocking {
        seed(task("t1", now - 2000), task("t2", now - 1000))
        val question = repo.beginOrResume(now, force = false) as LearningView.Question
        repo.answer(question.session.id, "t1", "A", now + 500)
        repo.advance(question.session.id, now + 600)

        val completed = repo.end(question.session.id, now + 1000, CompletionReason.USER_ENDED)!!

        assertEquals(CompletionReason.USER_ENDED, completed.reason)
        val requeued = db.notificationTaskDao().byId("t2")!!
        assertEquals("queued", requeued.status)
        assertEquals(now + 1000 + LearningNotificationContract.REQUEUE_DELAY_MS, requeued.scheduledAt)
        assertEquals("answered", db.notificationTaskDao().byId("t1")!!.status)
        assertEquals(1, db.notificationReplyDao().pending().size)
        assertNull(db.learningSessionDao().active())
    }

    @Test
    fun 进程重启后可恢复反馈态() = runBlocking {
        seed(task("t1", now - 2000), task("t2", now - 1000))
        val question = repo.beginOrResume(now, force = false) as LearningView.Question
        repo.answer(question.session.id, "t1", "B", now + 500)

        val restored = LearningNotificationRepository(db)
            .resume(now + 1000) as LearningView.Feedback

        assertEquals(question.session.id, restored.session.id)
        assertEquals("t1", restored.task.id)
        assertEquals("B", restored.chosenOptionId)
        assertFalse(restored.correct)
        assertEquals(1, restored.answered)
        assertEquals(1, db.notificationReplyDao().pending().size)
    }

    @Test
    fun 会话过期自动收尾并回队未作答题目() = runBlocking {
        seed(task("t1", now - 2000), task("t2", now - 1000))
        val question = repo.beginOrResume(now, force = false) as LearningView.Question

        val staleAt = now + LearningNotificationContract.SESSION_STALE_MS + 1
        assertNull(repo.resume(staleAt))

        val session = db.learningSessionDao().byId(question.session.id)!!
        assertEquals("COMPLETED", session.status)
        assertEquals("queued", db.notificationTaskDao().byId("t1")!!.status)
        assertEquals(staleAt + LearningNotificationContract.REQUEUE_DELAY_MS, db.notificationTaskDao().byId("t1")!!.scheduledAt)
        assertTrue(db.notificationReplyDao().pending().isEmpty())
    }

    @Test
    fun 到时后旧通知提交答案被拒绝且会话收尾() = runBlocking {
        seed(task("t1", now - 2000), task("t2", now - 1000))
        val question = repo.beginOrResume(now, force = false) as LearningView.Question

        val late = now + LearningNotificationContract.PLAN_MS + 1
        assertNull(repo.answer(question.session.id, "t1", "A", late))

        val session = db.learningSessionDao().byId(question.session.id)!!
        assertEquals("COMPLETED", session.status)
        assertEquals(0, session.answeredCount)
        assertTrue(db.notificationReplyDao().pending().isEmpty())
        assertNull(db.learningSessionDao().active())
    }

    @Test
    fun 到时恢复结束旧会话且不再展示过期题目() = runBlocking {
        seed(task("t1", now - 2000), task("t2", now - 1000))
        val question = repo.beginOrResume(now, force = false) as LearningView.Question

        val late = now + LearningNotificationContract.PLAN_MS + 1
        assertNull(repo.resume(late))
        val session = db.learningSessionDao().byId(question.session.id)!!
        assertEquals("COMPLETED", session.status)
        assertNull(db.learningSessionDao().active())
        assertEquals("queued", db.notificationTaskDao().byId("t1")!!.status)
    }

    @Test
    fun 到时再次进入返回完成摘要而不是新题() = runBlocking {
        seed(task("t1", now - 2000), task("t2", now - 1000))
        val question = repo.beginOrResume(now, force = false) as LearningView.Question

        val late = now + LearningNotificationContract.PLAN_MS + 1
        val view = repo.beginOrResume(late, force = true)

        assertTrue(view is LearningView.Completed)
        assertEquals(CompletionReason.TIME_UP, (view as LearningView.Completed).reason)
        assertEquals("COMPLETED", db.learningSessionDao().byId(question.session.id)!!.status)
    }

    @Test
    fun 选项不足的任务直接作废并继续取下一题() = runBlocking {
        seed(task("bad", now - 2000, optionsJson = "[]"), task("good", now - 1000))

        val view = repo.beginOrResume(now, force = false) as LearningView.Question

        assertEquals("good", view.task.id)
        assertEquals("expired", db.notificationTaskDao().byId("bad")!!.status)
        assertEquals(1, view.session.targetCount)
    }

    @Test
    fun 没有可用题目时不创建会话() = runBlocking {
        assertNull(repo.beginOrResume(now, force = false))
        assertNull(repo.beginOrResume(now, force = true))
        assertNull(db.learningSessionDao().active())
    }

    @Test
    fun 通知投递失败回滚会话并回队题目() = runBlocking {
        seed(task("t1", now - 2000), task("t2", now - 1000))
        val question = repo.beginOrResume(now, force = false) as LearningView.Question

        repo.abort(question.session.id, now + 500)

        val session = db.learningSessionDao().byId(question.session.id)!!
        assertEquals("COMPLETED", session.status)
        assertEquals("queued", db.notificationTaskDao().byId("t1")!!.status)
        assertNull(db.learningSessionDao().active())
    }

    @Test
    fun 选项解析丢弃非法项且不使用占位选项() {
        assertEquals(2, LearningNotificationState.parseOptions("""[{"id":"A","text":"猫"},{"id":"B","text":"犬"}]""").size)
        assertEquals(1, LearningNotificationState.parseOptions("""[{"id":"A","text":"猫"},{"id":"","text":"犬"},"坏数据"]""").size)
        assertTrue(LearningNotificationState.parseOptions("").isEmpty())
        assertTrue(LearningNotificationState.parseOptions("not-json").isEmpty())
    }
}
