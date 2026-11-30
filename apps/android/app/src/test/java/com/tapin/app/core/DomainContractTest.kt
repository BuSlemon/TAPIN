package com.tapin.app.core

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/**
 * Android 领域契约测试：直接读取 packages/contracts/domain-contract.v1.json，
 * 校验评分、SRS 调度、掌握度与结算规则与 Web 权威实现一致。
 * 契约文件只增不改；破坏性变更必须先升 v2 并更新本测试。
 */
class DomainContractTest {

    private val contract: JSONObject by lazy {
        JSONObject(contractFile().readText(Charsets.UTF_8))
    }

    private fun contractFile(): File {
        var dir: File? = File(System.getProperty("user.dir")).absoluteFile
        while (dir != null) {
            val current = dir ?: break
            val sharedPath = File(current, "packages/contracts/domain-contract.v1.json")
            if (sharedPath.isFile) return sharedPath
            // 兼容在 packages/core 内单独运行测试的场景（阶段 2 旧路径）
            val corePath = File(current, "packages/core/contracts/domain-contract.v1.json")
            if (corePath.isFile) return corePath
            val localPath = File(current, "contracts/domain-contract.v1.json")
            if (localPath.isFile) return localPath
            dir = current.parentFile
        }
        throw IllegalStateException(
            "找不到领域契约 packages/contracts/domain-contract.v1.json（user.dir=${System.getProperty("user.dir")}）"
        )
    }

    private fun scoring(): JSONObject = contract.getJSONObject("scoring")

    private fun snapshot(
        mastery: Int,
        state: String = "learning",
        streak: Int = 0,
        formalWrong: Int = 0
    ) = Srs.Snapshot(
        mastery = mastery,
        state = state,
        streak = streak,
        formalAttempts = 0,
        formalCorrect = 0,
        formalWrong = formalWrong,
        notifAttempts = 0,
        notifCorrect = 0,
        notifWrong = 0
    )

    @Test
    fun 评分阈值与契约一致() {
        val rows = scoring().getJSONArray("thresholds")
        assertEquals(Grade.THRESHOLDS.size, rows.length())
        assertEquals(scoring().getDouble("hintFactor"), Grade.HINT_FACTOR, 0.000_001)
        for (i in 0 until rows.length()) {
            val row = rows.getJSONObject(i)
            val band = Grade.THRESHOLDS.first { it.grade == row.getString("grade") }
            assertEquals(row.getDouble("min"), band.min, 0.000_001)
            assertEquals(row.getString("grade"), Grade.bandFor(row.getDouble("min")).grade)
        }
    }

    @Test
    fun 评级边界与契约向量一致() {
        val rows = scoring().getJSONArray("gradeFor")
        for (i in 0 until rows.length()) {
            val row = rows.getJSONObject(i)
            assertEquals(
                "gradeFor(${row.getDouble("score")})",
                row.getString("grade"),
                Grade.bandFor(row.getDouble("score")).grade
            )
        }
    }

    @Test
    fun 加权正确率与契约向量一致() {
        val rows = scoring().getJSONArray("compute")
        for (i in 0 until rows.length()) {
            val row = rows.getJSONObject(i)
            val expected = row.getJSONObject("expected")
            val items = row.getJSONArray("items")
            val parsed = ArrayList<Grade.ItemScore>()
            for (j in 0 until items.length()) {
                val item = items.getJSONObject(j)
                if (!item.optBoolean("submitted", false)) continue
                parsed.add(
                    Grade.ItemScore(
                        difficulty = item.getJSONObject("question").getDouble("difficulty"),
                        correct = item.optBoolean("correct", false),
                        skipped = item.optBoolean("skipped", false),
                        hintUsed = item.optBoolean("hintUsed", false)
                    )
                )
            }
            val result = Grade.compute(parsed)
            val name = row.getString("name")
            assertEquals("$name.score", expected.getDouble("score"), result.score, 0.000_001)
            assertEquals("$name.grade", expected.getString("grade"), result.grade)
            assertEquals("$name.earned", expected.getDouble("earned"), result.earned, 0.000_001)
            assertEquals("$name.total", expected.getDouble("total"), result.total, 0.000_001)
        }
    }

    @Test
    fun EXTRA资格与契约向量一致() {
        val rows = scoring().getJSONArray("extraEligible")
        for (i in 0 until rows.length()) {
            val row = rows.getJSONObject(i)
            val flags = row.getJSONObject("flags")
            val actual = Grade.extraEligible(
                kind = row.getString("kind"),
                allSubmitted = flags.getBoolean("allSubmitted"),
                wrong = flags.getInt("wrongCount"),
                skipped = flags.getInt("skipCount"),
                hints = flags.getInt("hintCount"),
                score = row.getDouble("score"),
                extraStageEnabled = row.getBoolean("extraStageEnabled")
            )
            assertEquals(row.getString("name"), row.getBoolean("expected"), actual)
        }
    }

    @Test
    fun 复习间隔阶梯与契约向量一致() {
        val rows = contract.getJSONObject("srs").getJSONArray("schedule")
        for (i in 0 until rows.length()) {
            val row = rows.getJSONObject(i)
            val days = Srs.intervalDays(
                mastery = row.getDouble("mastery").toInt(),
                formalWrong = row.getInt("formalWrong"),
                streak = row.getInt("streak")
            )
            assertEquals(row.getString("name"), row.getInt("days"), days)
        }
    }

    @Test
    fun 掌握度常量与契约一致() {
        val row = contract.getJSONObject("mastery")
        assertEquals(row.getInt("correctNew"), Srs.CORRECT_NEW)
        assertEquals(row.getInt("correctReview"), Srs.CORRECT_REVIEW)
        assertEquals(row.getInt("correctWithHint"), Srs.CORRECT_WITH_HINT)
        assertEquals(row.getInt("wrongPenalty"), Srs.WRONG_PENALTY)
        assertEquals(row.getInt("skipDelta"), Srs.SKIP_DELTA)
        assertEquals(row.getInt("masteredAt"), Srs.MASTERED_AT)
        assertEquals(row.getInt("masteredStreak"), Srs.MASTERED_STREAK)
    }

    @Test
    fun 正式作答掌握度演进() {
        val newCorrect = Srs.applyFormal(snapshot(0, "new"), correct = true, hintUsed = false, isNew = true)
        assertEquals(Srs.CORRECT_NEW, newCorrect.mastery)
        assertEquals("learning", newCorrect.state)
        assertEquals(1, newCorrect.streak)
        assertEquals(1, newCorrect.formalCorrect)

        val reviewCorrect = Srs.applyFormal(snapshot(50), correct = true, hintUsed = false, isNew = false)
        assertEquals(50 + Srs.CORRECT_REVIEW, reviewCorrect.mastery)

        val hinted = Srs.applyFormal(snapshot(50), correct = true, hintUsed = true, isNew = true)
        assertEquals(50 + Srs.CORRECT_WITH_HINT, hinted.mastery)

        val wrong = Srs.applyFormal(snapshot(50, streak = 2), correct = false, hintUsed = false, isNew = false)
        assertEquals(50 - Srs.WRONG_PENALTY, wrong.mastery)
        assertEquals(0, wrong.streak)
        assertEquals(1, wrong.formalWrong)

        val skipped = Srs.applyFormal(snapshot(50, streak = 3), correct = false, hintUsed = false, isNew = true, skipped = true)
        assertEquals(50, skipped.mastery)
        assertEquals(3, skipped.streak)
        assertEquals(1, skipped.formalAttempts)
        assertEquals(0, skipped.formalWrong)
    }

    @Test
    fun 掌握判定与掌握度上限() {
        val mastered = Srs.applyFormal(snapshot(80, streak = 1), correct = true, hintUsed = false, isNew = false)
        assertEquals(90, mastered.mastery)
        assertEquals(2, mastered.streak)
        assertEquals("mastered", mastered.state)

        val capped = Srs.applyFormal(snapshot(95), correct = true, hintUsed = false, isNew = true)
        assertEquals(100, capped.mastery)
    }

    @Test
    fun 通知栏作答不改变正式掌握度() {
        val before = snapshot(50, streak = 2, formalWrong = 1)
        val after = Srs.applyNotif(before, correct = true)
        assertEquals(before.mastery, after.mastery)
        assertEquals(before.streak, after.streak)
        assertEquals(before.state, after.state)
        assertEquals(1, after.notifAttempts)
        assertEquals(1, after.notifCorrect)

        val wrong = Srs.applyNotif(before, correct = false)
        assertEquals(1, wrong.notifWrong)
        assertEquals(0, wrong.notifCorrect)
    }

    @Test
    fun 结算加成与契约向量一致() {
        val rows = contract.getJSONObject("settle").getJSONArray("bonus")
        for (i in 0 until rows.length()) {
            val row = rows.getJSONObject(i)
            assertEquals(
                "bonus(${row.getDouble("formalScore")}, ${row.getBoolean("fullCombo")})",
                row.getInt("expected"),
                Settle.bonusExp(row.getDouble("formalScore"), row.getBoolean("fullCombo"))
            )
        }
    }

    @Test
    fun EXTRA最终分与契约向量一致() {
        val rows = contract.getJSONObject("settle").getJSONArray("extraFinal")
        for (i in 0 until rows.length()) {
            val row = rows.getJSONObject(i)
            val correct = if (row.isNull("correct")) null else row.getBoolean("correct")
            val (score, grade) = Settle.extraFinal(row.getDouble("formalScore"), correct)
            assertEquals(row.getDouble("score"), score, 0.000_001)
            assertEquals(row.getString("grade"), grade)
        }
    }

    @Test
    fun 契约版本与冻结信息可用() {
        assertEquals(1, contract.getInt("version"))
        assertTrue(contract.getString("frozenAt").isNotBlank())
        assertFalse(contract.getString("policy").isBlank())
    }
}
