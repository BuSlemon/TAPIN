package com.tapin.app

import android.Manifest
import android.content.Intent
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.util.Log
import android.view.View
import android.view.WindowManager
import android.webkit.WebSettings
import android.webkit.WebView
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import com.getcapacitor.BridgeActivity
import com.getcapacitor.WebViewListener
import com.tapin.app.notify.TapinNotificationsPlugin
import com.tapin.app.speech.TapinSpeechPlugin
import org.json.JSONObject
import kotlin.math.roundToInt

/**
 * Capacitor 壳入口：加载 apps/web 构建产物（WebView），复用 Web 全部页面与业务。
 * 原 Compose 原型界面与音频原型已于阶段 7 清理，壳内仅保留桥接、通知与数据层。
 */
class MainActivity : BridgeActivity() {
    /** 通知点击携带、尚待 WebView 消费的站内路由。 */
    @Volatile
    private var pendingRoute: String = ""

    private var webViewLoaded = false

    /** 最近一次系统栏 / 键盘 Insets，单位 dp（等同 WebView 内 CSS px）。 */
    private var insetTop = 0
    private var insetBottom = 0
    private var insetIme = 0

    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(TapinNotificationsPlugin::class.java)
        registerPlugin(TapinSpeechPlugin::class.java)
        super.onCreate(savedInstanceState)
        invalidateStaleAssets()
        captureLaunchIntent(intent)
        bridge.addWebViewListener(object : WebViewListener() {
            override fun onPageLoaded(webView: WebView) {
                webViewLoaded = true
                pushSafeArea()
                dispatchPendingRoute()
            }
        })
        hardenWebView()
        applySystemBars()
        observeInsets()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 9001)
        }
    }

    /** 应用已在前台时点击通知：接收新意图并立即消费路由。 */
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        captureLaunchIntent(intent)
        if (webViewLoaded) dispatchPendingRoute()
    }

    /**
     * 插件 consumeLaunchRoute 读取并清除待跳转路由。
     * 若页面加载时已由本页面完成跳转，则返回空串，避免重复跳转。
     */
    @Synchronized
    fun takeLaunchRoute(): String {
        val route = pendingRoute
        pendingRoute = ""
        return route
    }

    private fun captureLaunchIntent(intent: Intent?) {
        val raw = intent?.getStringExtra(EXTRA_TAPIN_ROUTE)?.trim().orEmpty()
        if (raw.isEmpty()) return
        // 仅接受站内 #/ 路由并限制长度与换行，防止外部 intent 注入任意脚本内容。
        val valid = raw.startsWith("#/") &&
            raw.length <= MAX_ROUTE_LENGTH &&
            !raw.contains('\n') &&
            !raw.contains('\r')
        if (!valid) {
            Log.w(TAG, "忽略非法的 tapin_route")
            return
        }
        synchronized(this) { pendingRoute = raw }
    }

    private fun dispatchPendingRoute() {
        val route = takeLaunchRoute()
        if (route.isEmpty()) return
        // 以 JSON 字符串形式赋值，避免任何路径拼接。
        val script = "window.location.hash=" + JSONObject.quote(route)
        bridge.webView.post { bridge.webView.evaluateJavascript(script, null) }
    }

    /**
     * 覆盖安装后 WebView 可能仍持有旧 index.html 与旧 assets，导致运行旧界面。
     * 每次安装/更新首次启动时清理一次缓存，确保加载当前 APK 内的前端构建产物。
     */
    private fun invalidateStaleAssets() {
        val lastUpdate = try {
            packageManager.getPackageInfo(packageName, 0).lastUpdateTime
        } catch (err: Exception) {
            Log.w(TAG, "读取安装时间失败，跳过缓存清理", err)
            return
        }
        val prefs = getSharedPreferences(PREFS_ASSETS, MODE_PRIVATE)
        if (prefs.getLong(KEY_ASSETS_STAMP, 0L) == lastUpdate) return
        prefs.edit().putLong(KEY_ASSETS_STAMP, lastUpdate).apply()
        bridge.webView.clearCache(true)
        bridge.webView.clearHistory()
        Log.i(TAG, "检测到安装/更新，已清理 WebView 旧资产缓存")
    }

    /** 去浏览器化：关闭缩放、长按菜单、文本选择菜单、回弹与滚动条，按应用内页面呈现。 */
    private fun hardenWebView() {
        val webView: WebView = bridge.webView
        webView.settings.apply {
            setSupportZoom(false)
            builtInZoomControls = false
            displayZoomControls = false
            // 设计体系为固定浅色，禁止系统深色模式对 WebView 反向染色。
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                isAlgorithmicDarkeningAllowed = false
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                @Suppress("DEPRECATION")
                forceDark = WebSettings.FORCE_DARK_OFF
            }
        }
        webView.setBackgroundColor(Color.parseColor("#F5F2FC"))
        webView.overScrollMode = View.OVER_SCROLL_NEVER
        webView.isVerticalScrollBarEnabled = false
        webView.isHorizontalScrollBarEnabled = false
        webView.isLongClickable = false
        webView.setOnLongClickListener { true }
        webView.isHapticFeedbackEnabled = false
    }

    /**
     * 真正的 Edge-to-Edge：内容绘制到状态栏 / 导航栏下方，系统栏完全透明，
     * 由 Web 页面自身背景填充，不再出现独立黑色或异色状态栏条。
     * 图标明暗跟随设计体系（固定浅色底 → 深色图标），并允许内容延伸进刘海区域。
     * 系统栏占位通过 observeInsets() 以 CSS 变量交给 Web，不使用隐藏状态栏的伪全屏。
     */
    private fun applySystemBars() {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        @Suppress("DEPRECATION")
        run {
            window.statusBarColor = Color.TRANSPARENT
            window.navigationBarColor = Color.TRANSPARENT
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            // 关闭系统为透明导航栏自动加的半透明遮罩，否则底部仍会出现一条灰色带。
            window.isNavigationBarContrastEnforced = false
            window.isStatusBarContrastEnforced = false
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            window.attributes = window.attributes.apply {
                layoutInDisplayCutoutMode =
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            }
        }
        WindowCompat.getInsetsController(window, window.decorView).apply {
            isAppearanceLightStatusBars = true
            isAppearanceLightNavigationBars = true
        }
    }

    /**
     * 监听系统栏与输入法 Insets，换算为 dp 后注入 Web。
     * dp 与 WebView 内 CSS px 一致（WebView 以 device-width 为视口）。
     * 只改 CSS 变量，不改变 WebView 尺寸，避免页面重排与滚动位置跳动。
     */
    private fun observeInsets() {
        val webView: WebView = bridge.webView
        ViewCompat.setOnApplyWindowInsetsListener(webView) { _, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
            )
            val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
            val density = resources.displayMetrics.density
            val nextTop = (bars.top / density).roundToInt()
            val nextBottom = (bars.bottom / density).roundToInt()
            // 键盘高度需扣掉已被系统栏占用的部分，避免重复叠加底部留白。
            val nextIme = (((ime.bottom - bars.bottom).coerceAtLeast(0)) / density).roundToInt()
            if (nextTop != insetTop || nextBottom != insetBottom || nextIme != insetIme) {
                insetTop = nextTop
                insetBottom = nextBottom
                insetIme = nextIme
                pushSafeArea()
            }
            insets
        }
        ViewCompat.requestApplyInsets(webView)
    }

    /** 把当前 Insets 写入 Web 根元素 CSS 变量；页面未加载完成时跳过，由 onPageLoaded 补发。 */
    private fun pushSafeArea() {
        if (!webViewLoaded) return
        val script = buildString {
            append("(function(r){")
            append("r.style.setProperty('--tapin-inset-top','").append(insetTop).append("px');")
            append("r.style.setProperty('--tapin-inset-bottom','").append(insetBottom).append("px');")
            append("r.style.setProperty('--tapin-inset-ime','").append(insetIme).append("px');")
            append("})(document.documentElement);")
        }
        bridge.webView.post { bridge.webView.evaluateJavascript(script, null) }
    }

    companion object {
        /** 通知点击携带的站内路由 extra，例如 #/review。 */
        const val EXTRA_TAPIN_ROUTE = "tapin_route"

        /** 题目通知点击进入的学习页路由。 */
        const val ROUTE_STUDY = "#/study"

        /** 复习提醒进入的复习页路由。 */
        const val ROUTE_REVIEW = "#/review"
        private const val TAG = "TapinNotify"
        private const val MAX_ROUTE_LENGTH = 512
        private const val PREFS_ASSETS = "tapin_assets"
        private const val KEY_ASSETS_STAMP = "last_update_time"
    }
}
