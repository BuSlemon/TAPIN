package com.tapin.app.speech

import android.os.Bundle
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.util.Locale

/**
 * 原生 TTS 桥：Android WebView 不提供 speechSynthesis，
 * Web 侧注入兼容层后由本插件真正发声。
 *
 * 只暴露最小能力：语言探测、朗读、停止，以及 start/boundary/done/error 事件。
 * boundary 来自系统 onRangeStart（真实字符位置），不伪造时间轴。
 */
@CapacitorPlugin(name = "TapinSpeech")
class TapinSpeechPlugin : Plugin() {

    private var tts: TextToSpeech? = null
    private var ready = false

    @Volatile
    private var initError: String? = null

    private val waiters = mutableListOf<(TextToSpeech?) -> Unit>()

    override fun load() {
        tts = TextToSpeech(context) { status ->
            val engine = tts
            if (status == TextToSpeech.SUCCESS && engine != null) {
                engine.setOnUtteranceProgressListener(progress)
                ready = true
            } else {
                initError = "系统语音引擎不可用（status=$status）"
            }
            val result = if (ready) engine else null
            waiters.forEach { it(result) }
            waiters.clear()
        }
    }

    override fun handleOnDestroy() {
        tts?.stop()
        tts?.shutdown()
        tts = null
        ready = false
        super.handleOnDestroy()
    }

    /** 返回设备真实支持的语言（BCP-47）。无对应语音时 Web 不会生成听力题。 */
    @PluginMethod
    fun languages(call: PluginCall) {
        whenReady { engine ->
            if (engine == null) {
                call.reject(initError ?: "TTS_NOT_READY", "系统语音引擎未就绪")
                return@whenReady
            }
            val supported = JSArray()
            LANGUAGES.forEach { (tag, locale) ->
                if (engine.isLanguageAvailable(locale) >= TextToSpeech.LANG_AVAILABLE) {
                    supported.put(tag)
                }
            }
            call.resolve(JSObject().put("languages", supported))
        }
    }

    @PluginMethod
    fun speak(call: PluginCall) {
        val text = call.getString("text")
        val utteranceId = call.getString("utteranceId")
        if (text.isNullOrBlank() || utteranceId.isNullOrBlank()) {
            call.reject("TTS_INVALID_ARGS", "缺少 text 或 utteranceId")
            return
        }
        val lang = call.getString("lang") ?: "en-US"
        val rate = call.getFloat("rate") ?: 0.92f
        val pitch = call.getFloat("pitch") ?: 1f

        whenReady { engine ->
            if (engine == null) {
                call.reject(initError ?: "TTS_NOT_READY", "系统语音引擎未就绪")
                return@whenReady
            }
            val locale = Locale.forLanguageTag(lang)
            val availability = engine.setLanguage(locale)
            if (availability == TextToSpeech.LANG_MISSING_DATA || availability == TextToSpeech.LANG_NOT_SUPPORTED) {
                call.reject("TTS_LANG_UNSUPPORTED", "系统缺少该语言的语音数据：$lang")
                return@whenReady
            }
            engine.setSpeechRate(rate.coerceIn(0.3f, 2.0f))
            engine.setPitch(pitch.coerceIn(0.5f, 2.0f))
            val params = Bundle().apply { putString(TextToSpeech.Engine.KEY_PARAM_UTTERANCE_ID, utteranceId) }
            val result = engine.speak(text, TextToSpeech.QUEUE_FLUSH, params, utteranceId)
            if (result == TextToSpeech.SUCCESS) {
                call.resolve(JSObject().put("started", true))
            } else {
                call.reject("TTS_SPEAK_FAILED", "系统语音引擎拒绝朗读")
            }
        }
    }

    @PluginMethod
    fun stop(call: PluginCall) {
        whenReady { engine ->
            engine?.stop()
            call.resolve(JSObject().put("stopped", true))
        }
    }

    private fun whenReady(block: (TextToSpeech?) -> Unit) {
        val engine = tts
        if (ready && engine != null) {
            block(engine)
            return
        }
        if (initError != null) {
            block(null)
            return
        }
        waiters.add(block)
    }

    private val progress = object : UtteranceProgressListener() {
        override fun onStart(utteranceId: String?) {
            emit("start", utteranceId)
        }

        override fun onDone(utteranceId: String?) {
            emit("done", utteranceId)
        }

        @Deprecated("Deprecated in Java")
        override fun onError(utteranceId: String?) {
            emit("error", utteranceId, "error")
        }

        override fun onError(utteranceId: String?, errorCode: Int) {
            emit("error", utteranceId, "error-$errorCode")
        }

        override fun onRangeStart(utteranceId: String?, start: Int, end: Int, frame: Int) {
            val payload = JSObject().apply {
                put("utteranceId", utteranceId)
                put("charIndex", start)
                put("charLength", (end - start).coerceAtLeast(0))
            }
            notifyListeners("boundary", payload)
        }
    }

    private fun emit(event: String, utteranceId: String?, message: String? = null) {
        val payload = JSObject().apply {
            put("utteranceId", utteranceId)
            if (message != null) put("message", message)
        }
        notifyListeners(event, payload)
    }

    companion object {
        private val LANGUAGES = listOf(
            "ja-JP" to Locale.JAPANESE,
            "en-US" to Locale.US
        )
    }
}
