package com.tapin.app.notify.learning

import android.app.Application
import android.app.Notification
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.TextView
import androidx.test.core.app.ApplicationProvider
import com.tapin.app.R
import com.tapin.app.data.LearningSessionEntity
import com.tapin.app.data.NotificationTaskEntity
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/**
 * 原生通知学习卡渲染：四选项始终可见、反馈态隐藏选项、完成态收尾。
 * 直接应用 RemoteViews，按 360dp 宽度与 252dp 展开上限做布局测量。
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = Application::class)
class LearningNotificationRendererTest {

    private lateinit var context: Application

    private val now = 1_800_000_000_000L
    private val fourOptions =
        """[{"id":"A","text":"猫"},{"id":"B","text":"犬"},{"id":"C","text":"鸟"},{"id":"D","text":"鱼"}]"""

    @Before
    fun setUp() {
        context = ApplicationProvider.getApplicationContext()
    }

    private fun session(
        state: String = LearningNotificationState.QUESTION_ACTIVE,
        status: String = "ACTIVE",
        target: Int = 3,
        answered: Int = 0,
        correct: Int = 0,
        currentTaskId: String? = "t1"
    ) = LearningSessionEntity(
        id = "ls-test",
        startedAt = now,
        status = status,
        state = state,
        targetCount = target,
        answeredCount = answered,
        correctCount = correct,
        currentTaskId = currentTaskId,
        currentShownAt = now,
        updatedAt = now
    )

    private fun task(
        optionsJson: String = fourOptions,
        answerId: String = "A",
        hint: String? = "常用寒暄语",
        definition: String = "猫",
        prompt: String = "猫",
        question: String = "选择正确的释义"
    ) = NotificationTaskEntity(
        id = "t1",
        wordId = "ja-1",
        lang = "ja",
        type = "meaning",
        typeLabel = "单词选释义",
        prompt = prompt,
        question = question,
        optionsJson = optionsJson,
        answerId = answerId,
        answerText = "猫",
        hint = hint,
        spelling = "猫",
        definition = definition,
        createdAt = now - 1000,
        scheduledAt = now - 1000
    )

    private fun render(view: LearningView): View =
        LearningNotificationRenderer.card(context, view, now).views.apply(context, FrameLayout(context))

    private fun View.textOf(id: Int): String = findViewById<TextView>(id).text.toString()

    private fun measure(view: View): Int {
        val width = (360 * context.resources.displayMetrics.density).toInt()
        view.measure(
            View.MeasureSpec.makeMeasureSpec(width, View.MeasureSpec.EXACTLY),
            View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED)
        )
        view.layout(0, 0, view.measuredWidth, view.measuredHeight)
        return view.measuredHeight
    }

    @Test
    fun 作答态完整展示四个选项且可整行点击() {
        val options = LearningNotificationState.parseOptions(fourOptions)
        val applied = render(LearningView.Question(session(), task(), options, 1))

        assertEquals(View.VISIBLE, applied.findViewById<View>(R.id.notif_options).visibility)
        assertEquals(View.GONE, applied.findViewById<View>(R.id.notif_feedback).visibility)
        val rows = intArrayOf(
            R.id.notif_option_row_0,
            R.id.notif_option_row_1,
            R.id.notif_option_row_2,
            R.id.notif_option_row_3
        )
        val badges = intArrayOf(
            R.id.notif_option_badge_0,
            R.id.notif_option_badge_1,
            R.id.notif_option_badge_2,
            R.id.notif_option_badge_3
        )
        val labels = intArrayOf(
            R.id.notif_option_text_0,
            R.id.notif_option_text_1,
            R.id.notif_option_text_2,
            R.id.notif_option_text_3
        )
        val texts = arrayOf("猫", "犬", "鸟", "鱼")
        rows.indices.forEach { index ->
            val row = applied.findViewById<View>(rows[index])
            assertEquals(View.VISIBLE, row.visibility)
            assertTrue("选项 ${index + 1} 必须整行可点击", row.hasOnClickListeners())
            assertEquals(listOf("A", "B", "C", "D")[index], applied.textOf(badges[index]))
            assertEquals(texts[index], applied.textOf(labels[index]))
        }

        assertEquals("第 1/3 题 · 剩余约 10 分钟", applied.textOf(R.id.notif_progress))
        assertEquals(context.getString(R.string.notif_learning_snooze), applied.textOf(R.id.notif_primary))
        assertEquals(context.getString(R.string.notif_learning_skip), applied.textOf(R.id.notif_secondary))
        assertEquals(context.getString(R.string.notif_learning_end), applied.textOf(R.id.notif_tertiary))
        assertTrue(applied.findViewById<View>(R.id.notif_primary).hasOnClickListeners())
        assertTrue(applied.findViewById<View>(R.id.notif_secondary).hasOnClickListeners())
        assertTrue(applied.findViewById<View>(R.id.notif_tertiary).hasOnClickListeners())
        assertEquals("猫", applied.textOf(R.id.notif_prompt))
        assertEquals("单词选释义 · 选择正确的释义", applied.textOf(R.id.notif_question))
        assertEquals(context.getString(R.string.notif_learning_brand), applied.textOf(R.id.notif_brand))
    }

    @Test
    fun 四选项采用两行两列等宽布局() {
        val options = LearningNotificationState.parseOptions(fourOptions)
        val applied = render(LearningView.Question(session(), task(), options, 1))
        measure(applied)

        val pair0 = applied.findViewById<View>(R.id.notif_option_pair_0)
        val pair1 = applied.findViewById<View>(R.id.notif_option_pair_1)
        val row0 = applied.findViewById<View>(R.id.notif_option_row_0)
        val row1 = applied.findViewById<View>(R.id.notif_option_row_1)
        val row2 = applied.findViewById<View>(R.id.notif_option_row_2)
        val row3 = applied.findViewById<View>(R.id.notif_option_row_3)
        assertEquals(View.VISIBLE, pair0.visibility)
        assertEquals(View.VISIBLE, pair1.visibility)
        assertEquals(row0.width, row1.width)
        assertEquals(row2.width, row3.width)
        assertEquals(row0.width, row2.width)
        assertTrue("第二行必须在第一行之下", pair1.top >= pair0.bottom)
    }

    @Test
    fun 折叠态展示提醒标题与展开提示() {
        val options = LearningNotificationState.parseOptions(fourOptions)
        val card = LearningNotificationRenderer.card(
            context,
            LearningView.Question(session(), task(), options, 1)
        )

        assertTrue(card.collapsed.contains("猫"))
        assertTrue(card.collapsed.contains("选择正确的释义"))
        assertTrue(card.subText.contains(context.getString(R.string.notif_learning_expand_hint)))
    }

    @Test
    fun 长题目不会把四个选项挤出可视区域() {
        val options = LearningNotificationState.parseOptions(fourOptions)
        val longTask = task(
            prompt = "猫".repeat(80),
            question = "请从下列四项中选择与题干最匹配的释义".repeat(4)
        )
        val applied = render(LearningView.Question(session(), longTask, options, 1))

        val height = measure(applied)
        val maxHeight = (252 * context.resources.displayMetrics.density).toInt()
        assertTrue("展开高度 $height px 超过系统 252dp 上限", height <= maxHeight)

        val optionsView = applied.findViewById<View>(R.id.notif_options)
        assertEquals(View.VISIBLE, optionsView.visibility)
        assertTrue("选项区必须完整落在通知可视范围内", optionsView.bottom <= height)
        val lastRow = applied.findViewById<View>(R.id.notif_option_row_3)
        assertEquals(View.VISIBLE, lastRow.visibility)
        assertEquals((44 * context.resources.displayMetrics.density).toInt(), lastRow.height)
    }

    @Test
    fun 选项不足四项时隐藏多余行而不生成占位选项() {
        val three = """[{"id":"A","text":"猫"},{"id":"B","text":"犬"},{"id":"C","text":"鸟"}]"""
        val applied = render(
            LearningView.Question(session(), task(optionsJson = three), LearningNotificationState.parseOptions(three), 1)
        )

        assertEquals(View.VISIBLE, applied.findViewById<View>(R.id.notif_option_pair_1).visibility)
        assertEquals(View.VISIBLE, applied.findViewById<View>(R.id.notif_option_row_2).visibility)
        assertEquals(View.GONE, applied.findViewById<View>(R.id.notif_option_row_3).visibility)
    }

    @Test
    fun 仅两项时隐藏第二行网格() {
        val two = """[{"id":"A","text":"猫"},{"id":"B","text":"犬"}]"""
        val applied = render(
            LearningView.Question(session(), task(optionsJson = two), LearningNotificationState.parseOptions(two), 1)
        )

        assertEquals(View.VISIBLE, applied.findViewById<View>(R.id.notif_option_pair_0).visibility)
        assertEquals(View.GONE, applied.findViewById<View>(R.id.notif_option_pair_1).visibility)
    }

    @Test
    fun 反馈态隐藏选项并展示选择与解析() {
        val options = LearningNotificationState.parseOptions(fourOptions)
        val applied = render(
            LearningView.Feedback(
                session = session(state = LearningNotificationState.FEEDBACK, answered = 1, correct = 1),
                task = task(),
                options = options,
                chosenOptionId = "A",
                correct = true,
                answered = 1
            )
        )

        assertEquals(View.GONE, applied.findViewById<View>(R.id.notif_options).visibility)
        assertEquals(View.VISIBLE, applied.findViewById<View>(R.id.notif_feedback).visibility)
        assertEquals(context.getString(R.string.notif_learning_correct), applied.textOf(R.id.notif_result))
        assertEquals("你的答案 A · 猫", applied.textOf(R.id.notif_your_answer))
        assertEquals("正确答案 A · 猫", applied.textOf(R.id.notif_correct_answer))
        assertEquals("常用寒暄语", applied.textOf(R.id.notif_note))
        assertEquals(context.getString(R.string.notif_learning_next), applied.textOf(R.id.notif_primary))
        assertEquals(context.getString(R.string.notif_learning_end), applied.textOf(R.id.notif_secondary))
        assertEquals(View.GONE, applied.findViewById<View>(R.id.notif_tertiary).visibility)
        assertEquals(View.VISIBLE, applied.findViewById<View>(R.id.notif_progress).visibility)
        assertEquals("第 1/3 题 · 剩余约 10 分钟", applied.textOf(R.id.notif_progress))

        val height = measure(applied)
        assertTrue(height <= (252 * context.resources.displayMetrics.density).toInt())
    }

    @Test
    fun 错误反馈展示正确答案与定义兜底() {
        val options = LearningNotificationState.parseOptions(fourOptions)
        val applied = render(
            LearningView.Feedback(
                session = session(state = LearningNotificationState.FEEDBACK, answered = 1),
                task = task(hint = null, definition = "猫科动物"),
                options = options,
                chosenOptionId = "B",
                correct = false,
                answered = 1
            )
        )

        assertEquals(context.getString(R.string.notif_learning_wrong), applied.textOf(R.id.notif_result))
        assertEquals("你的答案 B · 犬", applied.textOf(R.id.notif_your_answer))
        assertEquals("正确答案 A · 猫", applied.textOf(R.id.notif_correct_answer))
        assertEquals("释义：猫科动物", applied.textOf(R.id.notif_note))
        assertEquals(View.VISIBLE, applied.findViewById<View>(R.id.notif_note).visibility)
    }

    @Test
    fun 答满目标后按钮变为查看结果() {
        val options = LearningNotificationState.parseOptions(fourOptions)
        val applied = render(
            LearningView.Feedback(
                session = session(state = LearningNotificationState.FEEDBACK, target = 3, answered = 3, correct = 2),
                task = task(),
                options = options,
                chosenOptionId = "A",
                correct = true,
                answered = 3
            )
        )

        assertEquals(context.getString(R.string.notif_learning_see_result), applied.textOf(R.id.notif_primary))
        assertEquals("第 3/3 题 · 剩余约 10 分钟", applied.textOf(R.id.notif_progress))
    }

    @Test
    fun 完成态只保留摘要与完成按钮() {
        val completed = LearningView.Completed(
            session = session(
                state = LearningNotificationState.COMPLETED,
                status = "COMPLETED",
                target = 3,
                answered = 2,
                correct = 1,
                currentTaskId = null
            ),
            reason = CompletionReason.TARGET_REACHED
        )
        val applied = render(completed)

        assertEquals(View.GONE, applied.findViewById<View>(R.id.notif_options).visibility)
        assertEquals(View.GONE, applied.findViewById<View>(R.id.notif_feedback).visibility)
        assertEquals(View.GONE, applied.findViewById<View>(R.id.notif_progress).visibility)
        assertEquals(context.getString(R.string.notif_learning_completed), applied.textOf(R.id.notif_prompt))
        assertEquals("答对 1 / 2", applied.textOf(R.id.notif_question))
        assertEquals(context.getString(R.string.notif_learning_complete), applied.textOf(R.id.notif_primary))
        assertEquals(View.GONE, applied.findViewById<View>(R.id.notif_secondary).visibility)
        assertEquals(View.GONE, applied.findViewById<View>(R.id.notif_tertiary).visibility)

        val card = LearningNotificationRenderer.card(context, completed)
        assertEquals(context.getString(R.string.notif_learning_saved), card.collapsed)
    }

    @Test
    fun 通知元数据保持学习渠道与不可自动取消() {
        val options = LearningNotificationState.parseOptions(fourOptions)
        val notification = LearningNotificationRenderer.build(
            context,
            LearningView.Question(session(), task(), options, 1)
        )

        assertEquals(
            context.getString(R.string.notif_learning_title),
            notification.extras.getString(Notification.EXTRA_TITLE)
        )
        assertEquals(Notification.PRIORITY_HIGH, notification.priority)
        assertEquals(Notification.CATEGORY_REMINDER, notification.category)
        assertEquals(0, notification.flags and Notification.FLAG_AUTO_CANCEL)
        val deleteIntent = notification.deleteIntent
        assertNotNull(deleteIntent)
        assertNotNull(notification.contentIntent)
    }

    @Test
    fun 深浅色主题下通知色板均可解析() {
        val ids = intArrayOf(
            R.color.notif_info_bg,
            R.color.notif_action_bg,
            R.color.notif_ink,
            R.color.notif_ink_2,
            R.color.notif_ink_3,
            R.color.notif_brand,
            R.color.notif_on_brand,
            R.color.notif_correct_ink,
            R.color.notif_wrong_ink,
            R.color.notif_option_bg,
            R.color.notif_option_line
        )
        ids.forEach { id ->
            val color = androidx.core.content.ContextCompat.getColor(context, id)
            assertTrue("颜色资源 $id 必须可用", color != 0)
        }
        assertFalse(context.resources.configuration.uiMode.toString().isBlank())
    }
}
