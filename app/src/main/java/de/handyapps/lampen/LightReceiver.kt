package de.handyapps.lampen

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull

/** Empfängt die Klicks vom Widget. */
class LightReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val on = when (intent.action) {
            ACTION_ON -> true
            ACTION_OFF -> false
            else -> return
        }
        val pending = goAsync()
        val ctx = context.applicationContext
        appScope.launch {
            try {
                withTimeoutOrNull(25_000) { Lights.setAllAndNotify(ctx, on) }
            } finally {
                pending.finish()
            }
        }
    }

    companion object {
        const val ACTION_ON = "de.handyapps.lampen.ON"
        const val ACTION_OFF = "de.handyapps.lampen.OFF"
    }
}
