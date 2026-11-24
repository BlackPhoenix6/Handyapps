package de.handyapps.lampen

import android.app.Activity
import android.os.Bundle
import kotlinx.coroutines.launch

/** Unsichtbare Activity für die App-Verknüpfungen "Alle an" / "Alle aus". */
class ShortcutActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val on = intent?.action == LightReceiver.ACTION_ON
        val ctx = applicationContext
        appScope.launch { Lights.setAllAndNotify(ctx, on) }
        finish()
    }
}
