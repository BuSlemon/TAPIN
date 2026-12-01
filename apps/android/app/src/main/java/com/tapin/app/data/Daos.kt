package com.tapin.app.data

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Update
import androidx.room.Upsert
import kotlinx.coroutines.flow.Flow

@Dao
interface WordDao {
    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insertAll(words: List<WordEntity>)

    @Query("SELECT COUNT(*) FROM words")
    suspend fun count(): Int

    @Query("SELECT * FROM words WHERE id = :id LIMIT 1")
    suspend fun byId(id: String): WordEntity?

    @Query("SELECT * FROM words WHERE lang = :lang ORDER BY level, spelling")
    suspend fun byLang(lang: String): List<WordEntity>

    @Query("SELECT * FROM words WHERE lang = :lang AND (',' || dicts || ',') LIKE ('%,' || :dictId || ',%') ORDER BY level, spelling")
    suspend fun byDict(lang: String, dictId: String): List<WordEntity>

    @Query("SELECT DISTINCT lang FROM words")
    suspend fun langs(): List<String>
}

@Dao
interface ProgressDao {
    @Query("SELECT * FROM progress WHERE wordId = :wordId LIMIT 1")
    suspend fun byId(wordId: String): ProgressEntity?

    @Query("SELECT * FROM progress WHERE lang = :lang")
    suspend fun byLang(lang: String): List<ProgressEntity>

    @Query("SELECT * FROM progress WHERE hidden = 1")
    suspend fun hidden(): List<ProgressEntity>

    @Upsert
    suspend fun upsert(progress: ProgressEntity)
}

@Dao
interface PlanDao {
    @Query("SELECT * FROM plans WHERE lang = :lang LIMIT 1")
    suspend fun byLang(lang: String): PlanEntity?

    @Query("SELECT * FROM plans")
    fun observeAll(): Flow<List<PlanEntity>>

    @Upsert
    suspend fun upsert(plan: PlanEntity)
}

@Dao
interface SettlementDao {
    @Query("SELECT * FROM settlements WHERE id = :id LIMIT 1")
    suspend fun byId(id: String): SettlementEntity?

    @Query("SELECT * FROM settlements WHERE settled = 1 ORDER BY createdAt DESC LIMIT 30")
    suspend fun recent(): List<SettlementEntity>

    @Query("SELECT * FROM settlements WHERE lang = :lang AND kind = :kind AND settled = 1 ORDER BY createdAt DESC LIMIT 1")
    suspend fun lastOfKind(lang: String, kind: String): SettlementEntity?

    @Query("SELECT COUNT(*) FROM settlements WHERE settled = 1 AND fullCombo = 1")
    suspend fun fullComboCount(): Int

    @Query("SELECT COALESCE(SUM(expGained), 0) FROM settlements WHERE settled = 1 AND lang = :lang")
    suspend fun totalExp(lang: String): Int

    @Upsert
    suspend fun upsert(settlement: SettlementEntity)
}

@Dao
interface DailyStatDao {
    @Query("SELECT * FROM daily_stats WHERE day = :day AND lang = :lang LIMIT 1")
    suspend fun byDay(day: String, lang: String): DailyStatEntity?

    @Query("SELECT * FROM daily_stats WHERE lang = :lang ORDER BY day DESC LIMIT 7")
    suspend fun recent(lang: String): List<DailyStatEntity>

    @Upsert
    suspend fun upsert(stat: DailyStatEntity)
}

@Dao
interface SessionDao {
    @Query("SELECT * FROM sessions WHERE id = :id LIMIT 1")
    suspend fun byId(id: String): SessionEntity?

    @Query("SELECT * FROM sessions WHERE lang = :lang ORDER BY startedAt DESC LIMIT 20")
    suspend fun recent(lang: String): List<SessionEntity>

    @Upsert
    suspend fun upsert(session: SessionEntity)
}

@Dao
interface EventDao {
    /** 幂等键唯一：重复写入返回 -1，调用方据此跳过 Outbox 入队。 */
    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insert(event: EventEntity): Long

    @Query("SELECT * FROM events WHERE idempotencyKey = :key LIMIT 1")
    suspend fun byKey(key: String): EventEntity?

    @Query("SELECT COUNT(*) FROM events WHERE eventType = :eventType")
    suspend fun countOfType(eventType: String): Int
}

@Dao
interface SyncOutboxDao {
    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insert(row: SyncOutboxEntity): Long

    @Query("SELECT COUNT(*) FROM sync_outbox")
    suspend fun count(): Int

    @Query("SELECT * FROM sync_outbox ORDER BY createdAt LIMIT :limit")
    suspend fun pending(limit: Int): List<SyncOutboxEntity>
}

@Dao
interface SyncCursorDao {
    @Query("SELECT * FROM sync_cursor WHERE id = :id LIMIT 1")
    suspend fun byId(id: String): SyncCursorEntity?

    @Upsert
    suspend fun upsert(row: SyncCursorEntity)
}

@Dao
interface NotificationTaskDao {
    @Query("SELECT * FROM notification_task WHERE id = :id LIMIT 1")
    suspend fun byId(id: String): NotificationTaskEntity?

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insertAll(tasks: List<NotificationTaskEntity>)

    @Query("SELECT * FROM notification_task WHERE status = 'queued' ORDER BY scheduledAt LIMIT :limit")
    suspend fun queued(limit: Int): List<NotificationTaskEntity>

    @Query("SELECT * FROM notification_task WHERE status = 'queued' ORDER BY scheduledAt LIMIT 1")
    suspend fun nextQueued(): NotificationTaskEntity?

    /** 跳过当前题时取下一题，必须排除刚回队的当前题，避免原题再次弹出。 */
    @Query("SELECT * FROM notification_task WHERE status = 'queued' AND id != :excludeId ORDER BY scheduledAt LIMIT 1")
    suspend fun nextQueuedExcept(excludeId: String): NotificationTaskEntity?

    @Query("SELECT * FROM notification_task WHERE status = 'queued' AND scheduledAt <= :now ORDER BY scheduledAt LIMIT 1")
    suspend fun nextDue(now: Long): NotificationTaskEntity?

    @Query("SELECT COUNT(*) FROM notification_task WHERE status = 'queued'")
    suspend fun queuedCount(): Int

    @Query("SELECT wordId FROM notification_task WHERE status = 'queued' ORDER BY scheduledAt")
    suspend fun queuedWordIds(): List<String>

    @Query("SELECT MAX(scheduledAt) FROM notification_task WHERE status = 'queued'")
    suspend fun lastQueuedAt(): Long?

    @Query("SELECT MIN(scheduledAt) FROM notification_task WHERE status = 'queued'")
    suspend fun nextQueuedAt(): Long?

    @Query("UPDATE notification_task SET status = 'shown' WHERE id = :id")
    suspend fun markShown(id: String)

    @Query(
        "UPDATE notification_task SET status = 'answered', answeredAt = :at, " +
            "answerOptionId = :optionId, correct = :correct WHERE id = :id"
    )
    suspend fun markAnswered(id: String, at: Long, optionId: String, correct: Boolean)

    @Query("UPDATE notification_task SET status = 'expired' WHERE status = 'queued' AND scheduledAt < :before")
    suspend fun expireBefore(before: Long)

    @Query("DELETE FROM notification_task WHERE status IN ('answered', 'expired') AND scheduledAt < :before")
    suspend fun deleteFinishedBefore(before: Long)

    @Query("UPDATE notification_task SET scheduledAt = :scheduledAt WHERE id = :id AND status = 'queued'")
    suspend fun reschedule(id: String, scheduledAt: Long)

    @Query("UPDATE notification_task SET status = 'queued', scheduledAt = :scheduledAt WHERE id = :id AND status = 'shown'")
    suspend fun requeue(id: String, scheduledAt: Long)

    @Query("UPDATE notification_task SET status = 'expired' WHERE id = :id AND status = 'queued'")
    suspend fun markExpired(id: String)
}

@Dao
interface LearningSessionDao {
    @Query("SELECT * FROM notification_session WHERE status = 'ACTIVE' ORDER BY startedAt DESC LIMIT 1")
    suspend fun active(): LearningSessionEntity?

    @Query("SELECT * FROM notification_session WHERE id = :id LIMIT 1")
    suspend fun byId(id: String): LearningSessionEntity?

    @Query("SELECT * FROM notification_session ORDER BY startedAt DESC LIMIT 1")
    suspend fun latest(): LearningSessionEntity?

    @Insert(onConflict = OnConflictStrategy.ABORT)
    suspend fun insert(session: LearningSessionEntity)

    @Update
    suspend fun update(session: LearningSessionEntity)
}

@Dao
interface NotificationReplyDao {
    /** 幂等：同一 taskId 已存在时返回 -1。 */
    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insert(reply: NotificationReplyEntity): Long

    @Query("SELECT * FROM notification_reply WHERE taskId = :taskId LIMIT 1")
    suspend fun byId(taskId: String): NotificationReplyEntity?

    @Query("SELECT * FROM notification_reply WHERE consumedAt IS NULL ORDER BY answeredAt")
    suspend fun pending(): List<NotificationReplyEntity>

    @Query("UPDATE notification_reply SET consumedAt = :at WHERE taskId IN (:taskIds) AND consumedAt IS NULL")
    suspend fun ack(taskIds: List<String>, at: Long)

    @Query("DELETE FROM notification_reply WHERE consumedAt IS NOT NULL AND consumedAt < :before")
    suspend fun deleteConsumedBefore(before: Long)
}
