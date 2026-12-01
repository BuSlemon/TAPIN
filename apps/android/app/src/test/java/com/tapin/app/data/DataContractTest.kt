package com.tapin.app.data

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/**
 * 数据契约测试：读取 packages/contracts/data-contract.v1.json，
 * 与 Room 导出的 v3 schema（app/schemas/.../3.json）逐项核对表名、主键、必需列与索引。
 *
 * 契约只增不改；破坏性变更必须先升 v2 并同步更新两端契约测试。
 */
class DataContractTest {

    private val contract: JSONObject by lazy {
        JSONObject(findUp("packages/contracts/data-contract.v1.json")!!.readText(Charsets.UTF_8))
    }

    private val roomSchema: JSONObject by lazy {
        val file = findUp("schemas/com.tapin.app.data.WordFlowDatabase/3.json")
            ?: findUp("app/schemas/com.tapin.app.data.WordFlowDatabase/3.json")
            ?: findUp("apps/android/app/schemas/com.tapin.app.data.WordFlowDatabase/3.json")
            ?: throw IllegalStateException(
                "找不到 Room 导出的 v3 schema（user.dir=${System.getProperty("user.dir")}），请先执行 :app:kspDebugKotlin"
            )
        JSONObject(file.readText(Charsets.UTF_8))
    }

    private fun findUp(relative: String): File? {
        var dir: File? = File(System.getProperty("user.dir")).absoluteFile
        while (dir != null) {
            val candidate = File(dir!!, relative)
            if (candidate.isFile) return candidate
            dir = dir!!.parentFile
        }
        return null
    }

    private fun roomEntities(): Map<String, JSONObject> {
        val entities = roomSchema.getJSONObject("database").getJSONArray("entities")
        val result = LinkedHashMap<String, JSONObject>()
        for (i in 0 until entities.length()) {
            val entity = entities.getJSONObject(i)
            result[entity.getString("tableName")] = entity
        }
        return result
    }

    private fun columnNames(entity: JSONObject): Set<String> {
        val fields = entity.getJSONArray("fields")
        val names = LinkedHashSet<String>()
        for (i in 0 until fields.length()) names.add(fields.getJSONObject(i).getString("columnName"))
        return names
    }

    private fun indexColumns(index: JSONObject): List<String> {
        val columns = index.getJSONArray("columnNames")
        return (0 until columns.length()).map { columns.getString(it) }
    }

    private fun parseIndexKey(raw: String): List<String> {
        val trimmed = raw.removePrefix("&")
        return if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
            trimmed.substring(1, trimmed.length - 1).split("+")
        } else {
            listOf(trimmed)
        }
    }

    @Test
    fun 契约版本与冻结信息可用() {
        assertEquals(1, contract.getInt("version"))
        assertTrue(contract.getString("frozenAt").isNotBlank())
        assertTrue(contract.getJSONObject("policy").getString("events").isNotBlank())
    }

    @Test
    fun 事件类型常量与契约完全一致() {
        val types = contract.getJSONObject("eventTypes")
        val declared = LinkedHashSet<String>()
        types.keys().forEach { declared.add(it) }
        assertEquals("事件类型必须与 EventTypes.ALL 完全一致", EventTypes.ALL.toSet(), declared)
        val answer = types.getJSONObject(EventTypes.ANSWER_SUBMITTED)
        assertTrue("正式答题必须归属会话", answer.getBoolean("requiresSession"))
        assertTrue(
            "EXTRA 必须归属会话",
            types.getJSONObject(EventTypes.EXTRA_ANSWER_SUBMITTED).getBoolean("requiresSession")
        )
    }

    @Test
    fun 事件信封必需字段全部落库() {
        val required = contract.getJSONObject("eventEnvelope").getJSONArray("required")
        val events = roomEntities()["events"]
        assertNotNull("Room schema 缺少 events 表", events)
        val columns = columnNames(events!!)
        for (i in 0 until required.length()) {
            val field = required.getString(i)
            assertTrue("events 缺少信封必需列 $field", columns.contains(field))
        }
        val alias = contract.getJSONObject("eventEnvelope").getString("occurredAtAlias")
        assertTrue("events 缺少 occurredAt 兼容列 $alias", columns.contains(alias))
    }

    @Test
    fun 各实体表名主键列与索引符合契约() {
        val entities = contract.getJSONObject("entities")
        val room = roomEntities()
        entities.keys().forEach { name ->
            val android = entities.getJSONObject(name).getJSONObject("android")
            val table = android.getString("table")
            val entity = room[table]
            assertNotNull("Room schema 缺少契约实体 $name（表 $table）", entity)
            entity!!

            val pk = entity.getJSONObject("primaryKey").getJSONArray("columnNames")
            assertEquals("$table 主键数量", 1, pk.length())
            assertEquals("$table 主键", android.getString("primaryKey"), pk.getString(0))

            val columns = columnNames(entity)
            val required = android.getJSONArray("requiredColumns")
            for (i in 0 until required.length()) {
                val column = required.getString(i)
                assertTrue("$table 缺少必需列 $column", columns.contains(column))
            }

            val indices = entity.optJSONArray("indices") ?: JSONArray()
            val actual = (0 until indices.length()).map { indexColumns(indices.getJSONObject(it)) }
            val expected = android.optJSONArray("indexes") ?: JSONArray()
            for (i in 0 until expected.length()) {
                val wanted = parseIndexKey(expected.getString(i))
                assertTrue("$table 缺少索引 $wanted，实际 $actual", actual.contains(wanted))
            }

            val uniqueExpected = android.optJSONArray("uniqueIndexes") ?: JSONArray()
            val actualUnique = (0 until indices.length())
                .map { indices.getJSONObject(it) }
                .filter { it.getBoolean("unique") }
                .map { indexColumns(it) }
            for (i in 0 until uniqueExpected.length()) {
                val wanted = parseIndexKey(uniqueExpected.getJSONArray(i).getString(0))
                assertTrue("$table 缺少唯一索引 $wanted，实际 $actualUnique", actualUnique.contains(wanted))
            }
        }
    }

    @Test
    fun Room版本与契约声明的表集合一致() {
        val room = roomEntities().keys
        val declared = LinkedHashSet<String>()
        val entities = contract.getJSONObject("entities")
        entities.keys().forEach { declared.add(entities.getJSONObject(it).getJSONObject("android").getString("table")) }
        // 契约只覆盖跨端共享表；words / plans / daily_stats 属于 Android 本地扩展，允许额外存在。
        assertTrue("Room schema 缺少契约声明的表", room.containsAll(declared))
        assertEquals(3, roomSchema.getJSONObject("database").getInt("version"))
    }
}
