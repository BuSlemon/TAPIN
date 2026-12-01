package com.tapin.liveprototype

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log

/**
 * 原型操作入口：验证标准 Notification.Action 能触发、更新同一条通知。
 */
class PrototypeReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val app = context.applicationContext
        when (intent.action) {
            ProtoNotifier.ACTION_ANSWER -> {
                val option = intent.getIntExtra(ProtoNotifier.EXTRA_OPTION, -1)
                val accepted = ProtoStore.select(option)
                Log.i("LiveProto", "收到答案 option=$option accepted=$accepted phase=${ProtoStore.phase}")
                ProtoStore.updateStatus(
                    if (accepted) "收到答案 ${'A' + option}（首次生效）" else "忽略重复/过期答案"
                )
                ProtoNotifier.refresh(app)
            }
            ProtoNotifier.ACTION_NEXT -> {
                val advanced = ProtoStore.next()
                Log.i("LiveProto", "下一题 advanced=$advanced index=${ProtoStore.questionIndex}")
                ProtoStore.updateStatus(if (advanced) "已进入下一题" else "当前状态不允许下一题")
                ProtoNotifier.refresh(app)
            }
            ProtoNotifier.ACTION_END -> {
                ProtoStore.markCompleted()
                ProtoNotifier.cancel(app)
                ProtoStore.updateStatus("学习已结束，通知已取消")
                Log.i("LiveProto", "结束学习")
            }
            ProtoNotifier.ACTION_DISMISS -> {
                ProtoStore.markCompleted()
                ProtoStore.updateStatus("用户左滑移除，已记录，不重发")
                Log.i("LiveProto", "通知被移除")
            }
        }
    }
}
