package com.tapin.app.data

import android.content.Context
import java.util.UUID

/**
 * 设备标识：首次访问时生成 UUID 并持久化到 SharedPreferences（wordflow.prefs）。
 * 事件信封的 deviceId 必须稳定，否则同一设备的幂等与同步游标无法对齐。
 */
object DeviceIdentity {
    private const val PREFS = "wordflow.prefs"
    private const val KEY = "deviceId"

    fun get(context: Context): String {
        val prefs = context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val existing = prefs.getString(KEY, null)
        if (!existing.isNullOrBlank()) return existing
        val created = UUID.randomUUID().toString()
        prefs.edit().putString(KEY, created).apply()
        return created
    }
}
