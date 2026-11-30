package com.tapin.app.data

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase

@Database(
    entities = [
        WordEntity::class,
        ProgressEntity::class,
        PlanEntity::class,
        SettlementEntity::class,
        DailyStatEntity::class,
        SessionEntity::class,
        EventEntity::class,
        SyncOutboxEntity::class,
        SyncCursorEntity::class,
        NotificationTaskEntity::class,
        NotificationReplyEntity::class,
        LearningSessionEntity::class
    ],
    version = 4,
    exportSchema = true
)
abstract class WordFlowDatabase : RoomDatabase() {
    abstract fun wordDao(): WordDao
    abstract fun progressDao(): ProgressDao
    abstract fun planDao(): PlanDao
    abstract fun settlementDao(): SettlementDao
    abstract fun dailyStatDao(): DailyStatDao
    abstract fun sessionDao(): SessionDao
    abstract fun eventDao(): EventDao
    abstract fun syncOutboxDao(): SyncOutboxDao
    abstract fun syncCursorDao(): SyncCursorDao
    abstract fun notificationTaskDao(): NotificationTaskDao
    abstract fun notificationReplyDao(): NotificationReplyDao
    abstract fun learningSessionDao(): LearningSessionDao

    companion object {
        /**
         * v1 → v2：新增会话、事件、发件箱与同步游标四张表。
         * 只建新表与索引，不修改、不删除任何既有业务数据。
         * 建表语句必须与 Room 生成的 v2 schema 完全一致（列顺序、类型、可空性、索引名）。
         */
        val MIGRATION_1_2 = object : Migration(1, 2) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL(
                    "CREATE TABLE IF NOT EXISTS `sessions` (" +
                        "`id` TEXT NOT NULL, `lang` TEXT NOT NULL, `kind` TEXT NOT NULL, " +
                        "`dictId` TEXT NOT NULL, `startedAt` INTEGER NOT NULL, `finishedAt` INTEGER, " +
                        "`status` TEXT NOT NULL, `questionCount` INTEGER NOT NULL, " +
                        "`correctCount` INTEGER NOT NULL, `wrongCount` INTEGER NOT NULL, " +
                        "`maxCombo` INTEGER NOT NULL, PRIMARY KEY(`id`))"
                )
                db.execSQL("CREATE INDEX IF NOT EXISTS `index_sessions_lang` ON `sessions` (`lang`)")
                db.execSQL("CREATE INDEX IF NOT EXISTS `index_sessions_finishedAt` ON `sessions` (`finishedAt`)")

                db.execSQL(
                    "CREATE TABLE IF NOT EXISTS `events` (" +
                        "`id` TEXT NOT NULL, `eventType` TEXT NOT NULL, `schemaVersion` INTEGER NOT NULL, " +
                        "`userId` TEXT NOT NULL, `deviceId` TEXT NOT NULL, `sessionId` TEXT NOT NULL, " +
                        "`wordId` TEXT NOT NULL, `lang` TEXT NOT NULL, `kind` TEXT NOT NULL, " +
                        "`type` TEXT NOT NULL, `correct` INTEGER, `skipped` INTEGER NOT NULL, " +
                        "`hintUsed` INTEGER NOT NULL, `timeMs` INTEGER NOT NULL, " +
                        "`masteryBefore` INTEGER NOT NULL, `masteryAfter` INTEGER NOT NULL, " +
                        "`dueAt` INTEGER NOT NULL, `occurredAt` INTEGER NOT NULL, `at` INTEGER NOT NULL, " +
                        "`source` TEXT NOT NULL, `idempotencyKey` TEXT NOT NULL, " +
                        "`questionId` TEXT NOT NULL, PRIMARY KEY(`id`))"
                )
                db.execSQL("CREATE INDEX IF NOT EXISTS `index_events_sessionId` ON `events` (`sessionId`)")
                db.execSQL("CREATE INDEX IF NOT EXISTS `index_events_wordId` ON `events` (`wordId`)")
                db.execSQL("CREATE INDEX IF NOT EXISTS `index_events_lang` ON `events` (`lang`)")
                db.execSQL("CREATE INDEX IF NOT EXISTS `index_events_at` ON `events` (`at`)")
                db.execSQL("CREATE INDEX IF NOT EXISTS `index_events_source` ON `events` (`source`)")
                db.execSQL("CREATE INDEX IF NOT EXISTS `index_events_eventType` ON `events` (`eventType`)")
                db.execSQL("CREATE INDEX IF NOT EXISTS `index_events_deviceId` ON `events` (`deviceId`)")
                db.execSQL(
                    "CREATE UNIQUE INDEX IF NOT EXISTS `index_events_idempotencyKey` " +
                        "ON `events` (`idempotencyKey`)"
                )

                db.execSQL(
                    "CREATE TABLE IF NOT EXISTS `sync_outbox` (" +
                        "`eventId` TEXT NOT NULL, `idempotencyKey` TEXT NOT NULL, `type` TEXT NOT NULL, " +
                        "`createdAt` INTEGER NOT NULL, `sentAt` INTEGER, `attempts` INTEGER NOT NULL, " +
                        "`lastError` TEXT, PRIMARY KEY(`eventId`))"
                )
                db.execSQL(
                    "CREATE UNIQUE INDEX IF NOT EXISTS `index_sync_outbox_idempotencyKey` " +
                        "ON `sync_outbox` (`idempotencyKey`)"
                )
                db.execSQL(
                    "CREATE INDEX IF NOT EXISTS `index_sync_outbox_createdAt` ON `sync_outbox` (`createdAt`)"
                )
                db.execSQL("CREATE INDEX IF NOT EXISTS `index_sync_outbox_sentAt` ON `sync_outbox` (`sentAt`)")

                db.execSQL(
                    "CREATE TABLE IF NOT EXISTS `sync_cursor` (" +
                        "`id` TEXT NOT NULL, `cursor` TEXT NOT NULL, `updatedAt` INTEGER NOT NULL, " +
                        "PRIMARY KEY(`id`))"
                )
            }
        }

        /**
         * v2 → v3：新增通知任务与通知回复两张表（阶段 4）。
         * 只建新表与索引，不修改、不删除任何既有业务数据。
         */
        val MIGRATION_2_3 = object : Migration(2, 3) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL(
                    "CREATE TABLE IF NOT EXISTS `notification_task` (" +
                        "`id` TEXT NOT NULL, `wordId` TEXT NOT NULL, `lang` TEXT NOT NULL, " +
                        "`type` TEXT NOT NULL, `typeLabel` TEXT NOT NULL, `prompt` TEXT NOT NULL, " +
                        "`promptSub` TEXT, `question` TEXT NOT NULL, `optionsJson` TEXT NOT NULL, " +
                        "`answerId` TEXT NOT NULL, `answerText` TEXT NOT NULL, `hint` TEXT, " +
                        "`spelling` TEXT NOT NULL, `kana` TEXT, `romaji` TEXT, `definition` TEXT NOT NULL, " +
                        "`createdAt` INTEGER NOT NULL, `scheduledAt` INTEGER NOT NULL, " +
                        "`status` TEXT NOT NULL, `answeredAt` INTEGER, `answerOptionId` TEXT, " +
                        "`correct` INTEGER, PRIMARY KEY(`id`))"
                )
                db.execSQL("CREATE INDEX IF NOT EXISTS `index_notification_task_status` ON `notification_task` (`status`)")
                db.execSQL(
                    "CREATE INDEX IF NOT EXISTS `index_notification_task_scheduledAt` " +
                        "ON `notification_task` (`scheduledAt`)"
                )
                db.execSQL("CREATE INDEX IF NOT EXISTS `index_notification_task_wordId` ON `notification_task` (`wordId`)")

                db.execSQL(
                    "CREATE TABLE IF NOT EXISTS `notification_reply` (" +
                        "`taskId` TEXT NOT NULL, `wordId` TEXT NOT NULL, `lang` TEXT NOT NULL, " +
                        "`questionType` TEXT NOT NULL, `optionId` TEXT NOT NULL, " +
                        "`correctAnswerId` TEXT NOT NULL, `correct` INTEGER NOT NULL, " +
                        "`shownAt` INTEGER NOT NULL, `answeredAt` INTEGER NOT NULL, `consumedAt` INTEGER, " +
                        "PRIMARY KEY(`taskId`))"
                )
                db.execSQL(
                    "CREATE INDEX IF NOT EXISTS `index_notification_reply_consumedAt` " +
                        "ON `notification_reply` (`consumedAt`)"
                )
                db.execSQL(
                    "CREATE INDEX IF NOT EXISTS `index_notification_reply_answeredAt` " +
                        "ON `notification_reply` (`answeredAt`)"
                )
            }
        }

        /**
         * v3 → v4：新增原生通知学习会话表。
         * 只建新表与索引，不修改、不删除任何既有业务数据。
         */
        val MIGRATION_3_4 = object : Migration(3, 4) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL(
                    "CREATE TABLE IF NOT EXISTS `notification_session` (" +
                        "`id` TEXT NOT NULL, `startedAt` INTEGER NOT NULL, `endedAt` INTEGER, " +
                        "`status` TEXT NOT NULL, `state` TEXT NOT NULL, `targetCount` INTEGER NOT NULL, " +
                        "`answeredCount` INTEGER NOT NULL, `correctCount` INTEGER NOT NULL, " +
                        "`currentTaskId` TEXT, `currentShownAt` INTEGER NOT NULL, " +
                        "`updatedAt` INTEGER NOT NULL, PRIMARY KEY(`id`))"
                )
                db.execSQL(
                    "CREATE INDEX IF NOT EXISTS `index_notification_session_status` " +
                        "ON `notification_session` (`status`)"
                )
                db.execSQL(
                    "CREATE INDEX IF NOT EXISTS `index_notification_session_startedAt` " +
                        "ON `notification_session` (`startedAt`)"
                )
            }
        }

        @Volatile
        private var instance: WordFlowDatabase? = null

        fun get(context: Context): WordFlowDatabase {
            return instance ?: synchronized(this) {
                instance ?: Room.databaseBuilder(
                    context.applicationContext,
                    WordFlowDatabase::class.java,
                    "wordflow.db"
                ).addMigrations(MIGRATION_1_2, MIGRATION_2_3, MIGRATION_3_4).build().also { instance = it }
            }
        }
    }
}
