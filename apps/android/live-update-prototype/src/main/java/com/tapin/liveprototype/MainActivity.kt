package com.tapin.liveprototype

import android.Manifest
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.ViewGroup
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

/**
 * 独立验证入口。所有按钮都直接操作原型通知，不接入 TAPIN 主工程。
 */
class MainActivity : Activity() {
    private lateinit var statusView: TextView
    private lateinit var diagnosticsView: TextView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        ProtoStore.reset()
        ProtoStore.onChanged = {
            runOnUiThread { refreshStatus() }
        }

        val content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(24), dp(20), dp(24))
        }

        val title = TextView(this).apply {
            text = "Android 16 Live Updates 独立原型"
            textSize = 20f
        }
        content.addView(title)

        val hint = TextView(this).apply {
            text = "仅使用系统标准通知样式与标准 Notification.Action；不使用 RemoteViews。" +
                "发布后请展开通知抽屉观察样式、状态芯片与 Action 数量。"
            textSize = 13f
            setPadding(0, dp(8), 0, dp(12))
        }
        content.addView(hint)

        diagnosticsView = TextView(this).apply {
            textSize = 13f
            setPadding(0, 0, 0, dp(12))
        }
        content.addView(diagnosticsView)

        statusView = TextView(this).apply {
            textSize = 14f
            setPadding(0, 0, 0, dp(12))
        }
        content.addView(statusView)

        addButton(content, "请求通知权限") { requestNotificationPermission() }
        addButton(content, "发布变体 A：四个答案 Action") {
            ProtoStore.reset()
            ProtoNotifier.post(this, ProtoNotifier.Variant.FOUR_ACTIONS)
            refreshStatus()
        }
        addButton(content, "发布变体 B：下一题 / 结束（2 个 Action）") {
            ProtoStore.reset()
            ProtoNotifier.post(this, ProtoNotifier.Variant.TWO_ACTIONS)
            refreshStatus()
        }
        addButton(content, "模拟答对（C）并更新同一条通知") {
            ProtoStore.select(ProtoStore.CORRECT_OPTION)
            ProtoNotifier.refresh(this)
            refreshStatus()
        }
        addButton(content, "下一题") {
            ProtoStore.next()
            ProtoNotifier.refresh(this)
            refreshStatus()
        }
        addButton(content, "结束并取消通知") {
            ProtoStore.markCompleted()
            ProtoNotifier.cancel(this)
            ProtoStore.updateStatus("学习已结束，通知已取消")
            refreshStatus()
        }
        addButton(content, "打开 Live Updates 系统设置") { openPromotedSettings() }
        addButton(content, "刷新诊断") { refreshStatus() }

        setContentView(
            ScrollView(this).apply {
                addView(
                    content,
                    ViewGroup.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT
                    )
                )
            }
        )

        requestNotificationPermission()
    }

    override fun onResume() {
        super.onResume()
        refreshStatus()
    }

    override fun onDestroy() {
        ProtoStore.onChanged = null
        super.onDestroy()
    }

    private fun addButton(parent: LinearLayout, label: String, action: () -> Unit) {
        val button = Button(this).apply {
            text = label
            setOnClickListener { action() }
        }
        parent.addView(
            button,
            LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = dp(8) }
        )
    }

    private fun refreshStatus() {
        diagnosticsView.text = ProtoNotifier.diagnostics(this)
        val phase = when (ProtoStore.phase) {
            ProtoStore.Phase.QUESTION -> "答题中"
            ProtoStore.Phase.FEEDBACK -> "反馈中"
            ProtoStore.Phase.COMPLETED -> "已结束"
        }
        val selected = ProtoStore.selectedOption?.let { ('A' + it).toString() } ?: "—"
        statusView.text = buildString {
            appendLine("状态：$phase · 第 ${ProtoStore.questionIndex + 1}/${ProtoStore.SESSION_SIZE} 题 · 已选 $selected")
            append("最近结果：${ProtoStore.lastStatus}")
        }
    }

    private fun requestNotificationPermission() {
        if (Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 100)
        } else {
            refreshStatus()
        }
    }

    private fun openPromotedSettings() {
        val promoted = Intent("android.settings.MANAGE_APP_PROMOTED_NOTIFICATIONS").apply {
            data = Uri.parse("package:$packageName")
        }
        try {
            startActivity(promoted)
        } catch (_: ActivityNotFoundException) {
            startActivity(
                Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
                    putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
                }
            )
        }
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()
}
