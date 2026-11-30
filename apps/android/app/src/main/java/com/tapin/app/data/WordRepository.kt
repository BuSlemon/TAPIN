package com.tapin.app.data

import androidx.room.withTransaction
import com.tapin.app.core.Grade
import com.tapin.app.core.Questions
import com.tapin.app.core.Settle
import com.tapin.app.core.Srs
import java.time.LocalDate
import java.util.UUID

data class QueueItem(val word: WordEntity, val kind: String)

data class AnswerResult(
    val word: WordEntity,
    val question: Questions.Question,
    val correct: Boolean,
    val skipped: Boolean = false,
    val hinted: Boolean = false,
    val timeMs: Long = 0
)

data class PracticeQuestion(val word: WordEntity, val question: Questions.Question)

/**
 * 数据仓库：每日队列、作答落库、结算、EXTRA STAGE、通知微学习。
 * 正式学习与通知微学习共用同一 progress 表，但通知侧只累计证据，不改变正式掌握度。
 *
 * 阶段 3 起所有答题同时写入 events + sync_outbox（只入队不发送），
 * 事件与业务数据在同一个 Room 事务内提交；幂等由 events.idempotencyKey 唯一索引保证。
 */
class WordRepository(private val db: WordFlowDatabase, private val deviceId: String) {

    companion object {
        private val LEVEL_ORDER = mapOf(
            "ja" to listOf("N5", "N4", "N3", "N2", "N1"),
            "en" to listOf("A1", "A2", "B1", "B2", "C1", "C2")
        )
        private const val EVENT_SCHEMA_VERSION = 1
        private const val LOCAL_USER_ID = "local-user"
        fun today(): String = LocalDate.now().toString()
    }

    private val wordDao = db.wordDao()
    private val progressDao = db.progressDao()
    private val planDao = db.planDao()
    private val settlementDao = db.settlementDao()
    private val statDao = db.dailyStatDao()
    private val sessionDao = db.sessionDao()
    private val eventDao = db.eventDao()
    private val outboxDao = db.syncOutboxDao()

    suspend fun ensureSeeded() {
        if (wordDao.count() > 0) return
        wordDao.insertAll(SeedWords.ALL)
        planDao.upsert(PlanEntity("ja", "jlpt-n5", 10, 5, "sequential"))
        planDao.upsert(PlanEntity("en", "cefr-a1", 10, 5, "sequential"))
    }

    suspend fun plan(lang: String): PlanEntity =
        planDao.byLang(lang)
            ?: PlanEntity(lang, if (lang == "ja") "jlpt-n5" else "cefr-a1")

    suspend fun savePlan(plan: PlanEntity) = planDao.upsert(plan.copy(updatedAt = System.currentTimeMillis()))

    suspend fun languages(): List<String> = wordDao.langs().ifEmpty { listOf("ja", "en") }

    /** 构建每日队列：新词 + 到期复习；隐藏词永不进入正式队列 */
    suspend fun queue(lang: String): List<QueueItem> {
        val plan = plan(lang)
        val all = wordDao.byDict(lang, plan.dictId).ifEmpty { wordDao.byLang(lang) }
        val progress = progressDao.byLang(lang).associateBy { it.wordId }
        val now = System.currentTimeMillis()

        val visible = all.filter { progress[it.id]?.hidden != true }
        val newWords = visible.filter {
            val p = progress[it.id]
            p == null || (p.state == "new" && p.formalAttempts == 0)
        }.take(plan.dailyNew)

        val reviews = visible.filter {
            val p = progress[it.id]
            p != null && p.state != "new" && p.dueAt in 1..now
        }.take(plan.dailyReview)

        val ordered = if (plan.order == "random") (newWords + reviews).shuffled() else newWords + reviews
        val kindOf = newWords.associateBy({ it.id }, { "new" })
        return ordered.map { QueueItem(it, kindOf[it.id] ?: "review") }
    }

    suspend fun buildQuestion(word: WordEntity, lang: String): Questions.Question? {
        val pool = wordDao.byLang(lang)
        // 骨架阶段未接入 TTS：不生成听力题（与计划书「无可靠音频不得生成听力题」一致）
        return Questions.build(
            word, pool,
            forced = listOf("meaning", "reverse", "cloze", "context", "spelling", "synonym", "confusable", "form")
        )
    }

    /** 开始正式会话：先落库会话，答题事件才能挂到真实 sessionId 上。 */
    suspend fun startSession(id: String, lang: String, kind: String, dictId: String, questionCount: Int) {
        sessionDao.upsert(
            SessionEntity(
                id = id,
                lang = lang,
                kind = kind,
                dictId = dictId,
                startedAt = System.currentTimeMillis(),
                status = "active",
                questionCount = questionCount
            )
        )
    }

    /** 正式作答：更新掌握度与复习到期时间；跳过只记接触，不改掌握度/连击 */
    suspend fun answer(
        sessionId: String,
        lang: String,
        word: WordEntity,
        question: Questions.Question,
        correct: Boolean,
        hinted: Boolean,
        isNew: Boolean,
        skipped: Boolean = false,
        attempt: Int = 1,
        timeMs: Long = 0
    ) {
        val p = progressDao.byId(word.id)
        val snapshot = Srs.Snapshot(
            mastery = p?.mastery ?: 0,
            state = p?.state ?: "new",
            streak = p?.streak ?: 0,
            formalAttempts = p?.formalAttempts ?: 0,
            formalCorrect = p?.formalCorrect ?: 0,
            formalWrong = p?.formalWrong ?: 0,
            notifAttempts = p?.notifAttempts ?: 0,
            notifCorrect = p?.notifCorrect ?: 0,
            notifWrong = p?.notifWrong ?: 0
        )
        val next = Srs.applyFormal(snapshot, correct, hinted, isNew, skipped)
        val interval = Srs.intervalDays(next.mastery, next.formalWrong, next.streak)
        val now = System.currentTimeMillis()
        val dueAt = now + interval * 86_400_000L
        val questionId = "${question.type}-${word.id}"
        val event = EventEntity(
            id = "ev-" + UUID.randomUUID().toString(),
            eventType = EventTypes.ANSWER_SUBMITTED,
            schemaVersion = EVENT_SCHEMA_VERSION,
            userId = LOCAL_USER_ID,
            deviceId = deviceId,
            sessionId = sessionId,
            wordId = word.id,
            lang = lang,
            kind = if (isNew) "new" else "review",
            type = question.type,
            correct = correct,
            skipped = skipped,
            hintUsed = hinted,
            timeMs = timeMs,
            masteryBefore = snapshot.mastery,
            masteryAfter = next.mastery,
            dueAt = dueAt,
            occurredAt = now,
            at = now,
            source = "review",
            idempotencyKey = "$sessionId:$questionId:$attempt",
            questionId = questionId
        )
        db.withTransaction {
            progressDao.upsert(
                (p ?: ProgressEntity(word.id, lang)).copy(
                    state = next.state,
                    mastery = next.mastery,
                    streak = next.streak,
                    formalAttempts = next.formalAttempts,
                    formalCorrect = next.formalCorrect,
                    formalWrong = next.formalWrong,
                    dueAt = dueAt,
                    lastStudiedAt = now
                )
            )
            touchDaily(lang) { stat ->
                stat.copy(
                    correct = stat.correct + if (correct && !skipped) 1 else 0,
                    wrong = stat.wrong + if (!correct && !skipped) 1 else 0,
                    skipped = stat.skipped + if (skipped) 1 else 0,
                    hints = stat.hints + if (hinted) 1 else 0
                )
            }
            appendEvent(event)
        }
    }

    /** 结算：幂等由 sessionId 去重（同一会话只结算一次），并回写会话终态 */
    suspend fun settle(
        lang: String,
        sessionId: String,
        kind: String,
        dictId: String,
        results: List<AnswerResult>,
        elapsedMs: Long
    ): SettlementEntity {
        val submitted = results
        val grade = Grade.compute(submitted.map {
            Grade.ItemScore(it.question.difficulty, it.correct, it.skipped, it.hinted)
        })
        val correct = submitted.count { it.correct && !it.skipped }
        val wrong = submitted.count { !it.correct && !it.skipped }
        val skipped = submitted.count { it.skipped }
        val hints = submitted.count { it.hinted }
        val total = submitted.size
        val maxCombo = maxCombo(results)
        val fullCombo = total > 0 && correct == total
        val exp = Settle.bonusExp(grade.score, fullCombo)
        val extraEligible = Grade.extraEligible(kind, true, wrong, skipped, hints, grade.score)

        val settlement = SettlementEntity(
            id = "st-$sessionId",
            sessionId = sessionId,
            lang = lang,
            date = today(),
            kind = kind,
            dictId = dictId,
            formalScore = grade.score,
            formalGrade = grade.grade,
            finalScore = grade.score,
            finalGrade = grade.grade,
            correctCount = correct,
            totalCount = total,
            wrongCount = wrong,
            skipped = skipped,
            hintCount = hints,
            maxCombo = maxCombo,
            fullCombo = fullCombo,
            elapsedMs = elapsedMs,
            expGained = exp,
            extraEligible = extraEligible,
            settled = true
        )
        val now = System.currentTimeMillis()
        db.withTransaction {
            settlementDao.upsert(settlement)
            touchDaily(lang) { stat ->
                stat.copy(
                    maxCombo = maxOf(stat.maxCombo, maxCombo),
                    fullCombos = stat.fullCombos + if (fullCombo) 1 else 0
                )
            }
            val session = sessionDao.byId(sessionId)
            if (session != null) {
                sessionDao.upsert(
                    session.copy(
                        status = "settled",
                        finishedAt = now,
                        questionCount = total,
                        correctCount = correct,
                        wrongCount = wrong,
                        maxCombo = maxCombo
                    )
                )
            }
        }
        return settlement
    }

    private fun maxCombo(results: List<AnswerResult>): Int {
        var best = 0
        var current = 0
        results.forEach {
            if (it.correct && !it.skipped) {
                current++
                best = maxOf(best, current)
            } else current = 0
        }
        return best
    }

    /** EXTRA STAGE：同语言更高等级词，强制更难题型 */
    suspend fun pickExtra(settlement: SettlementEntity): PracticeQuestion? {
        val order = LEVEL_ORDER[settlement.lang] ?: emptyList()
        val all = wordDao.byLang(settlement.lang)
        val progress = progressDao.byLang(settlement.lang).associateBy { it.wordId }
        val candidates = all.filter { progress[it.id]?.hidden != true }
            .sortedByDescending { order.indexOf(it.level) }
        for (word in candidates) {
            val question = Questions.build(
                word,
                all,
                forced = listOf("spelling", "confusable", "context", "synonym")
            )
            if (question != null) return PracticeQuestion(word, question)
        }
        return null
    }

    /** EXTRA 追加作答：同一结算会话只允许提交一次（幂等键 extra:{settlementId}）。 */
    suspend fun submitExtra(
        settlementId: String,
        correct: Boolean,
        extra: PracticeQuestion? = null
    ): SettlementEntity? {
        val settlement = settlementDao.byId(settlementId) ?: return null
        if (settlement.extraSettled) return null
        val (finalScore, finalGrade) = Settle.extraFinal(settlement.formalScore, correct)
        val updated = settlement.copy(
            extraSettled = true,
            extraWordId = extra?.word?.id ?: settlement.extraWordId,
            extraCorrect = correct,
            finalScore = finalScore,
            finalGrade = finalGrade,
            expGained = settlement.expGained + if (correct) 60 else 0
        )
        val now = System.currentTimeMillis()
        val extraProgress = extra?.let { progressDao.byId(it.word.id) }
        val event = if (extra != null) {
            EventEntity(
                id = "ev-extra-${settlement.id}",
                eventType = EventTypes.EXTRA_ANSWER_SUBMITTED,
                schemaVersion = EVENT_SCHEMA_VERSION,
                userId = LOCAL_USER_ID,
                deviceId = deviceId,
                sessionId = settlement.sessionId,
                wordId = extra.word.id,
                lang = settlement.lang,
                kind = "extra",
                type = extra.question.type,
                correct = correct,
                skipped = false,
                hintUsed = false,
                timeMs = 0,
                masteryBefore = extraProgress?.mastery ?: 0,
                masteryAfter = extraProgress?.mastery ?: 0,
                dueAt = extraProgress?.dueAt ?: 0,
                occurredAt = now,
                at = now,
                source = "extra",
                idempotencyKey = "extra:${settlement.id}",
                questionId = "${extra.question.type}-${extra.word.id}"
            )
        } else {
            null
        }
        db.withTransaction {
            settlementDao.upsert(updated)
            if (event != null) appendEvent(event)
        }
        return updated
    }

    /** 通知栏词池：优先未掌握词，只生成四选项题 */
    suspend fun notifQuestion(lang: String): PracticeQuestion? {
        val all = wordDao.byLang(lang)
        val progress = progressDao.byLang(lang).associateBy { it.wordId }
        val pool = all.filter { progress[it.id]?.hidden != true }
            .shuffled()
            .sortedBy { progress[it.id]?.mastery ?: 0 }
        for (word in pool) {
            val question = Questions.build(word, all, forced = listOf("meaning", "reverse"))
            if (question != null && question.mode == "choice") {
                touchDaily(lang) { it.copy(notifPushed = it.notifPushed + 1) }
                return PracticeQuestion(word, question)
            }
        }
        return null
    }

    suspend fun recentSettlements(): List<SettlementEntity> = settlementDao.recent()

    suspend fun todayStat(lang: String): DailyStatEntity =
        statDao.byDay(today(), lang) ?: DailyStatEntity("${today()}-$lang", today(), lang)

    suspend fun recentStats(lang: String): List<DailyStatEntity> = statDao.recent(lang)

    suspend fun totalExp(lang: String): Int = settlementDao.totalExp(lang)

    suspend fun fullComboCount(): Int = settlementDao.fullComboCount()

    suspend fun progressOf(wordId: String): ProgressEntity? = progressDao.byId(wordId)

    /**
     * 只追加事件并入队 Outbox；命中幂等键（insert 返回 -1）时不重复入队。
     * 必须在调用方事务内执行，保证业务数据与事件同生共死。
     */
    private suspend fun appendEvent(event: EventEntity) {
        val inserted = eventDao.insert(event)
        if (inserted == -1L) return
        outboxDao.insert(
            SyncOutboxEntity(
                eventId = event.id,
                idempotencyKey = event.idempotencyKey,
                type = event.eventType,
                createdAt = event.occurredAt
            )
        )
    }

    private suspend fun touchDaily(lang: String, transform: (DailyStatEntity) -> DailyStatEntity) {
        val day = today()
        val stat = statDao.byDay(day, lang) ?: DailyStatEntity("$day-$lang", day, lang)
        statDao.upsert(transform(stat))
    }
}
