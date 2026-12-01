package com.tapin.app.data

import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

/**
 * 词条：一词多辞书共享唯一 id 与进度（dicts 为逗号分隔的辞书 id）。
 * 数据字段与 Web 端 data/words-*.js 对齐，便于迁移词库。
 */
@Entity(tableName = "words")
data class WordEntity(
    @PrimaryKey val id: String,
    val lang: String,
    val spelling: String,
    val kana: String? = null,
    val romaji: String? = null,
    val ipa: String? = null,
    val pos: String,
    val level: String,
    val defZh: String,
    val exampleText: String? = null,
    val exampleTrans: String? = null,
    val dicts: String = "",
    val synonyms: String = "",
    val antonyms: String = "",
    val confusables: String = "",
    val forms: String = ""
)

@Entity(tableName = "progress")
data class ProgressEntity(
    @PrimaryKey val wordId: String,
    val lang: String,
    val state: String = "new",
    val mastery: Int = 0,
    val formalAttempts: Int = 0,
    val formalCorrect: Int = 0,
    val formalWrong: Int = 0,
    val notifAttempts: Int = 0,
    val notifCorrect: Int = 0,
    val notifWrong: Int = 0,
    val streak: Int = 0,
    val subjective: Int = 0,
    val starred: Boolean = false,
    val hidden: Boolean = false,
    val wrongTypes: String = "",
    val dueAt: Long = 0,
    val avgMs: Long = 0,
    val lastStudiedAt: Long = 0
)

@Entity(tableName = "plans")
data class PlanEntity(
    @PrimaryKey val lang: String,
    val dictId: String,
    val dailyNew: Int = 10,
    val dailyReview: Int = 5,
    val order: String = "sequential",
    val updatedAt: Long = System.currentTimeMillis()
)

@Entity(tableName = "settlements")
data class SettlementEntity(
    @PrimaryKey val id: String,
    val sessionId: String,
    val lang: String,
    val date: String,
    val kind: String,
    val dictId: String,
    val formalScore: Double,
    val formalGrade: String,
    val finalScore: Double,
    val finalGrade: String,
    val correctCount: Int,
    val totalCount: Int,
    val wrongCount: Int,
    val skipped: Int,
    val hintCount: Int,
    val maxCombo: Int,
    val fullCombo: Boolean,
    val elapsedMs: Long,
    val expGained: Int,
    val extraEligible: Boolean = false,
    val extraWordId: String? = null,
    val extraCorrect: Boolean? = null,
    val extraSettled: Boolean = false,
    val settled: Boolean = false,
    val createdAt: Long = System.currentTimeMillis()
)

/**
 * 学习会话：阶段 3 新增，字段与 Web Dexie v3 sessions 对齐（见 data-contract.v1.json）。
 * 结算只更新本会话的终态，不覆盖历史会话与学习记录。
 */
@Entity(
    tableName = "sessions",
    indices = [Index("lang"), Index("finishedAt")]
)
data class SessionEntity(
    @PrimaryKey val id: String,
    val lang: String,
    val kind: String,
    val dictId: String,
    val startedAt: Long,
    val finishedAt: Long? = null,
    val status: String = "active",
    val questionCount: Int = 0,
    val correctCount: Int = 0,
    val wrongCount: Int = 0,
    val maxCombo: Int = 0
)

/**
 * 答题事件：只追加，不覆盖、不删除。
 * eventType 表示事件类型；type 仅表示题型，两者不得混用。
 * occurredAt 为规范时间字段，同时写入 at 兼容既有统计路径。
 */
@Entity(
    tableName = "events",
    indices = [
        Index("sessionId"),
        Index("wordId"),
        Index("lang"),
        Index("at"),
        Index("source"),
        Index("eventType"),
        Index("deviceId"),
        Index(value = ["idempotencyKey"], unique = true)
    ]
)
data class EventEntity(
    @PrimaryKey val id: String,
    val eventType: String,
    val schemaVersion: Int = 1,
    val userId: String = "local-user",
    val deviceId: String,
    val sessionId: String,
    val wordId: String,
    val lang: String,
    val kind: String = "",
    val type: String = "",
    val correct: Boolean? = null,
    val skipped: Boolean = false,
    val hintUsed: Boolean = false,
    val timeMs: Long = 0,
    val masteryBefore: Int = 0,
    val masteryAfter: Int = 0,
    val dueAt: Long = 0,
    val occurredAt: Long,
    val at: Long,
    val source: String,
    val idempotencyKey: String,
    val questionId: String = ""
)

/** 同步发件箱：阶段 3 只入队，阶段 6 才真正发送。 */
@Entity(
    tableName = "sync_outbox",
    indices = [
        Index("createdAt"),
        Index("sentAt"),
        Index(value = ["idempotencyKey"], unique = true)
    ]
)
data class SyncOutboxEntity(
    @PrimaryKey val eventId: String,
    val idempotencyKey: String,
    val type: String,
    val createdAt: Long,
    val sentAt: Long? = null,
    val attempts: Int = 0,
    val lastError: String? = null
)

/** 同步游标：阶段 6 由远端拉取游标写入，阶段 3 仅建表。 */
@Entity(tableName = "sync_cursor")
data class SyncCursorEntity(
    @PrimaryKey val id: String,
    val cursor: String,
    val updatedAt: Long
)

/**
 * 通知任务：阶段 4 由 Web 预生成并写入，原生只负责按计划展示。
 * 题目选项以 JSON 保存，避免在原生重复实现题型逻辑。
 */
@Entity(
    tableName = "notification_task",
    indices = [Index("status"), Index("scheduledAt"), Index("wordId")]
)
data class NotificationTaskEntity(
    @PrimaryKey val id: String,
    val wordId: String,
    val lang: String,
    val type: String,
    val typeLabel: String = "",
    val prompt: String = "",
    val promptSub: String? = null,
    val question: String = "",
    val optionsJson: String = "[]",
    val answerId: String = "",
    val answerText: String = "",
    val hint: String? = null,
    val spelling: String = "",
    val kana: String? = null,
    val romaji: String? = null,
    val definition: String = "",
    val createdAt: Long,
    val scheduledAt: Long,
    val status: String = "queued",
    val answeredAt: Long? = null,
    val answerOptionId: String? = null,
    val correct: Boolean? = null
)

/**
 * 通知作答回复：taskId 主键天然保证一题一回复。
 * 原生只写本表，不写 events / progress / 统计；由 Web 前台恢复时幂等合并。
 */
@Entity(
    tableName = "notification_reply",
    indices = [Index("consumedAt"), Index("answeredAt")]
)
data class NotificationReplyEntity(
    @PrimaryKey val taskId: String,
    val wordId: String,
    val lang: String,
    val questionType: String = "",
    val optionId: String = "",
    val correctAnswerId: String = "",
    val correct: Boolean,
    val shownAt: Long = 0,
    val answeredAt: Long,
    val consumedAt: Long? = null
)

/**
 * 原生通知学习会话：一条活跃通知对应一个会话。
 * 状态机：QUESTION_ACTIVE -> FEEDBACK -> (QUESTION_ACTIVE | COMPLETED)，
 * ANSWER_SUBMITTED / NEXT_QUESTION 作为事务内过渡态存在，不单独持久化。
 */
@Entity(
    tableName = "notification_session",
    indices = [Index("status"), Index("startedAt")]
)
data class LearningSessionEntity(
    @PrimaryKey val id: String,
    val startedAt: Long,
    val endedAt: Long? = null,
    val status: String = "ACTIVE",
    val state: String = "QUESTION_ACTIVE",
    val targetCount: Int,
    val answeredCount: Int = 0,
    val correctCount: Int = 0,
    val currentTaskId: String? = null,
    val currentShownAt: Long = 0,
    val updatedAt: Long
)

@Entity(tableName = "daily_stats")
data class DailyStatEntity(
    @PrimaryKey val id: String,
    val day: String,
    val lang: String,
    val correct: Int = 0,
    val wrong: Int = 0,
    val skipped: Int = 0,
    val hints: Int = 0,
    val maxCombo: Int = 0,
    val fullCombos: Int = 0,
    val notifPushed: Int = 0,
    val notifAnswered: Int = 0,
    val notifCorrect: Int = 0
)
