package com.tapin.app.data

import android.content.Context
import android.database.sqlite.SQLiteDatabase
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.tapin.app.core.Questions
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.File

/**
 * Room v1 → v4 迁移测试（Robolectric 真机 SQLite 语义）。
 * 手工创建 v1 库并写入真实业务数据，再用 WordFlowDatabase 打开触发
 * MIGRATION_1_2 + MIGRATION_2_3 + MIGRATION_3_4，
 * 验证：旧数据零丢失、新表可写、事件幂等与 Outbox 只入队一次。
 *
 * 说明：这里必须使用系统默认 Application，而不是 WordFlowApplication，
 * 否则其 onCreate 会启动 WorkManager 与后台种子协程，干扰测试数据库连接。
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = android.app.Application::class)
class MigrationTest {

    private lateinit var context: Context
    private val dbName = "migration-test.db"
    private var room: WordFlowDatabase? = null

    @Before
    fun setUp() {
        context = ApplicationProvider.getApplicationContext()
        val file = context.getDatabasePath(dbName)
        file.parentFile?.mkdirs()
        listOf(file, File(file.path + "-wal"), File(file.path + "-shm")).forEach {
            if (it.exists()) it.delete()
        }
    }

    @After
    fun tearDown() {
        room?.close()
        room = null
    }

    private fun createV1Database() {
        val file = context.getDatabasePath(dbName)
        val db = SQLiteDatabase.openOrCreateDatabase(file, null)
        db.execSQL(
            "CREATE TABLE IF NOT EXISTS `words` (`id` TEXT NOT NULL, `lang` TEXT NOT NULL, " +
                "`spelling` TEXT NOT NULL, `kana` TEXT, `romaji` TEXT, `ipa` TEXT, " +
                "`pos` TEXT NOT NULL, `level` TEXT NOT NULL, `defZh` TEXT NOT NULL, " +
                "`exampleText` TEXT, `exampleTrans` TEXT, `dicts` TEXT NOT NULL, " +
                "`synonyms` TEXT NOT NULL, `antonyms` TEXT NOT NULL, " +
                "`confusables` TEXT NOT NULL, `forms` TEXT NOT NULL, PRIMARY KEY(`id`))"
        )
        db.execSQL(
            "CREATE TABLE IF NOT EXISTS `progress` (`wordId` TEXT NOT NULL, `lang` TEXT NOT NULL, " +
                "`state` TEXT NOT NULL, `mastery` INTEGER NOT NULL, `formalAttempts` INTEGER NOT NULL, " +
                "`formalCorrect` INTEGER NOT NULL, `formalWrong` INTEGER NOT NULL, " +
                "`notifAttempts` INTEGER NOT NULL, `notifCorrect` INTEGER NOT NULL, " +
                "`notifWrong` INTEGER NOT NULL, `streak` INTEGER NOT NULL, `subjective` INTEGER NOT NULL, " +
                "`starred` INTEGER NOT NULL, `hidden` INTEGER NOT NULL, `wrongTypes` TEXT NOT NULL, " +
                "`dueAt` INTEGER NOT NULL, `avgMs` INTEGER NOT NULL, " +
                "`lastStudiedAt` INTEGER NOT NULL, PRIMARY KEY(`wordId`))"
        )
        db.execSQL(
            "CREATE TABLE IF NOT EXISTS `plans` (`lang` TEXT NOT NULL, `dictId` TEXT NOT NULL, " +
                "`dailyNew` INTEGER NOT NULL, `dailyReview` INTEGER NOT NULL, " +
                "`order` TEXT NOT NULL, `updatedAt` INTEGER NOT NULL, PRIMARY KEY(`lang`))"
        )
        db.execSQL(
            "CREATE TABLE IF NOT EXISTS `settlements` (`id` TEXT NOT NULL, `sessionId` TEXT NOT NULL, " +
                "`lang` TEXT NOT NULL, `date` TEXT NOT NULL, `kind` TEXT NOT NULL, `dictId` TEXT NOT NULL, " +
                "`formalScore` REAL NOT NULL, `formalGrade` TEXT NOT NULL, `finalScore` REAL NOT NULL, " +
                "`finalGrade` TEXT NOT NULL, `correctCount` INTEGER NOT NULL, `totalCount` INTEGER NOT NULL, " +
                "`wrongCount` INTEGER NOT NULL, `skipped` INTEGER NOT NULL, `hintCount` INTEGER NOT NULL, " +
                "`maxCombo` INTEGER NOT NULL, `fullCombo` INTEGER NOT NULL, `elapsedMs` INTEGER NOT NULL, " +
                "`expGained` INTEGER NOT NULL, `extraEligible` INTEGER NOT NULL, `extraWordId` TEXT, " +
                "`extraCorrect` INTEGER, `extraSettled` INTEGER NOT NULL, `settled` INTEGER NOT NULL, " +
                "`createdAt` INTEGER NOT NULL, PRIMARY KEY(`id`))"
        )
        db.execSQL(
            "CREATE TABLE IF NOT EXISTS `daily_stats` (`id` TEXT NOT NULL, `day` TEXT NOT NULL, " +
                "`lang` TEXT NOT NULL, `correct` INTEGER NOT NULL, `wrong` INTEGER NOT NULL, " +
                "`skipped` INTEGER NOT NULL, `hints` INTEGER NOT NULL, `maxCombo` INTEGER NOT NULL, " +
                "`fullCombos` INTEGER NOT NULL, `notifPushed` INTEGER NOT NULL, " +
                "`notifAnswered` INTEGER NOT NULL, `notifCorrect` INTEGER NOT NULL, PRIMARY KEY(`id`))"
        )

        db.execSQL(
            "INSERT INTO words (id, lang, spelling, kana, romaji, ipa, pos, level, defZh, " +
                "exampleText, exampleTrans, dicts, synonyms, antonyms, confusables, forms) VALUES " +
                "('w1', 'ja', '猫', 'ねこ', 'neko', NULL, '名詞', 'N5', '猫', " +
                "'猫が好きです。', '喜欢猫。', 'jlpt-n5', '', '', '', ''), " +
                "('w2', 'ja', '犬', 'いぬ', 'inu', NULL, '名詞', 'N5', '狗', " +
                "'犬が走る。', '狗在跑。', 'jlpt-n5', '', '', '', ''), " +
                "('w3', 'ja', '鳥', 'とり', 'tori', NULL, '名詞', 'N5', '鸟', " +
                "'鳥が飛ぶ。', '鸟在飞。', 'jlpt-n5', '', '', '', ''), " +
                "('w4', 'ja', '魚', 'さかな', 'sakana', NULL, '名詞', 'N5', '鱼', " +
                "'魚を食べる。', '吃鱼。', 'jlpt-n5', '', '', '', '')"
        )
        db.execSQL(
            "INSERT INTO progress (wordId, lang, state, mastery, formalAttempts, formalCorrect, " +
                "formalWrong, notifAttempts, notifCorrect, notifWrong, streak, subjective, starred, " +
                "hidden, wrongTypes, dueAt, avgMs, lastStudiedAt) VALUES " +
                "('w1', 'ja', 'review', 42, 7, 5, 2, 3, 2, 1, 4, 0, 1, 0, 'meaning', 1000, 2200, 500)"
        )
        db.execSQL(
            "INSERT INTO plans (lang, dictId, dailyNew, dailyReview, `order`, updatedAt) VALUES " +
                "('ja', 'jlpt-n5', 12, 6, 'sequential', 900)"
        )
        db.execSQL(
            "INSERT INTO settlements (id, sessionId, lang, date, kind, dictId, formalScore, formalGrade, " +
                "finalScore, finalGrade, correctCount, totalCount, wrongCount, skipped, hintCount, maxCombo, " +
                "fullCombo, elapsedMs, expGained, extraEligible, extraWordId, extraCorrect, extraSettled, " +
                "settled, createdAt) VALUES " +
                "('st-old', 's-old', 'ja', '2026-11-01', 'formal', 'jlpt-n5', 97.5, 'S', 97.5, 'S', " +
                "9, 10, 1, 0, 0, 6, 0, 32000, 120, 1, NULL, NULL, 0, 1, 800)"
        )
        db.execSQL(
            "INSERT INTO daily_stats (id, day, lang, correct, wrong, skipped, hints, maxCombo, " +
                "fullCombos, notifPushed, notifAnswered, notifCorrect) VALUES " +
                "('2026-11-01-ja', '2026-11-01', 'ja', 9, 1, 0, 0, 6, 0, 4, 3, 2)"
        )
        db.version = 1
        db.close()
    }

    private fun openLatest(): WordFlowDatabase {
        val opened = Room.databaseBuilder(context, WordFlowDatabase::class.java, dbName)
            .addMigrations(
                WordFlowDatabase.MIGRATION_1_2,
                WordFlowDatabase.MIGRATION_2_3,
                WordFlowDatabase.MIGRATION_3_4
            )
            .allowMainThreadQueries()
            .build()
        room = opened
        return opened
    }

    @Test
    fun v1到v4迁移保留全部既有数据并创建新表() {
        createV1Database()
        val db = openLatest()

        runBlocking {
            assertEquals(4, db.wordDao().count())
            val progress = db.progressDao().byId("w1")
            assertNotNull(progress)
            assertEquals(42, progress!!.mastery)
            assertEquals("review", progress.state)
            assertEquals(1000L, progress.dueAt)
            assertEquals(2, progress.formalWrong)
            assertEquals(true, progress.starred)

            val plan = db.planDao().byLang("ja")
            assertEquals("jlpt-n5", plan?.dictId)
            assertEquals(12, plan?.dailyNew)

            val settlement = db.settlementDao().byId("st-old")
            assertEquals(97.5, settlement?.formalScore ?: 0.0, 0.001)
            assertEquals("S", settlement?.formalGrade)
            assertEquals(120, settlement?.expGained)

            val stat = db.dailyStatDao().byDay("2026-11-01", "ja")
            assertEquals(9, stat?.correct)
            assertEquals(6, stat?.maxCombo)

            // 新表已创建且为空
            assertEquals(0, db.eventDao().countOfType(EventTypes.ANSWER_SUBMITTED))
            assertEquals(0, db.syncOutboxDao().count())
            assertEquals(0, db.notificationTaskDao().queuedCount())
            assertNull(db.notificationReplyDao().pending().firstOrNull())
            assertNull(db.sessionDao().byId("s-old"))
            assertNull(db.syncCursorDao().byId("remote"))

            // v4 新增的原生通知学习会话表可写、可查询、可按状态收尾
            assertNull(db.learningSessionDao().active())
            db.learningSessionDao().insert(
                LearningSessionEntity(
                    id = "ls-migration",
                    startedAt = 1_000,
                    targetCount = 5,
                    updatedAt = 1_000
                )
            )
            assertEquals("ls-migration", db.learningSessionDao().active()?.id)
            db.learningSessionDao().update(
                LearningSessionEntity(
                    id = "ls-migration",
                    startedAt = 1_000,
                    endedAt = 2_000,
                    status = "COMPLETED",
                    state = "COMPLETED",
                    targetCount = 5,
                    updatedAt = 2_000
                )
            )
            assertNull(db.learningSessionDao().active())
        }
    }

    @Test
    fun 迁移后答题事件与Outbox写入幂等() {
        createV1Database()
        val db = openLatest()
        val repo = WordRepository(db, "test-device")

        runBlocking {
            repo.startSession("s-1", "ja", "formal", "jlpt-n5", 2)
            val session = db.sessionDao().byId("s-1")
            assertEquals("active", session?.status)
            assertEquals(2, session?.questionCount)

            val word = db.wordDao().byId("w1")!!
            val question = Questions.build(word, db.wordDao().byLang("ja"), forced = listOf("meaning"))
            assertNotNull(question)

            repo.answer(
                sessionId = "s-1",
                lang = "ja",
                word = word,
                question = question!!,
                correct = true,
                hinted = false,
                isNew = true,
                attempt = 1
            )
            assertEquals(1, db.eventDao().countOfType(EventTypes.ANSWER_SUBMITTED))
            assertEquals(1, db.syncOutboxDao().count())
            val event = db.eventDao().byKey("s-1:${question.type}-w1:1")
            assertNotNull(event)
            assertEquals("test-device", event?.deviceId)
            assertEquals(event?.occurredAt, event?.at)
            assertEquals("local-user", event?.userId)
            assertEquals(1, event?.schemaVersion)

            // 同一幂等键重复提交：事件不重复、Outbox 不重复
            repo.answer(
                sessionId = "s-1",
                lang = "ja",
                word = word,
                question = question,
                correct = true,
                hinted = false,
                isNew = true,
                attempt = 1
            )
            assertEquals(1, db.eventDao().countOfType(EventTypes.ANSWER_SUBMITTED))
            assertEquals(1, db.syncOutboxDao().count())
        }
    }

    @Test
    fun EXTRA追加作答只写一次事件() {
        createV1Database()
        val db = openLatest()
        val repo = WordRepository(db, "test-device")

        runBlocking {
            val settlement = SettlementEntity(
                id = "st-extra",
                sessionId = "s-extra",
                lang = "ja",
                date = "2026-11-22",
                kind = "formal",
                dictId = "jlpt-n5",
                formalScore = 99.0,
                formalGrade = "SS",
                finalScore = 99.0,
                finalGrade = "SS",
                correctCount = 10,
                totalCount = 10,
                wrongCount = 0,
                skipped = 0,
                hintCount = 0,
                maxCombo = 10,
                fullCombo = true,
                elapsedMs = 30000,
                expGained = 200,
                extraEligible = true,
                settled = true
            )
            db.settlementDao().upsert(settlement)

            val word = db.wordDao().byId("w2")!!
            val question = Questions.build(word, db.wordDao().byLang("ja"), forced = listOf("meaning"))!!
            val practice = PracticeQuestion(word, question)

            val first = repo.submitExtra("st-extra", true, practice)
            assertNotNull(first)
            assertEquals(true, first?.extraSettled)
            assertEquals(1, db.eventDao().countOfType(EventTypes.EXTRA_ANSWER_SUBMITTED))

            // 二次提交被结算状态与幂等键共同拦截
            val second = repo.submitExtra("st-extra", true, practice)
            assertNull(second)
            assertEquals(1, db.eventDao().countOfType(EventTypes.EXTRA_ANSWER_SUBMITTED))
            assertEquals(1, db.syncOutboxDao().count())
        }
    }
}
