package de.handyapps.lampen

import android.app.Activity
import android.os.Bundle
import kotlinx.coroutines.launch

/** Unsichtbare Activity für die App-Verknüpfungen ("Alle an", "Alle aus", Szenen). */
class ShortcutActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val ctx = applicationContext
        when (intent?.action) {
            LightReceiver.ACTION_ON -> appScope.launch { Lights.setAllAndNotify(ctx, true) }
            LightReceiver.ACTION_OFF -> appScope.launch { Lights.setAllAndNotify(ctx, false) }
            ACTION_SCENE -> intent.getStringExtra(EXTRA_SCENE)?.let { name ->
                appScope.launch { Lights.applySceneAndNotify(ctx, name) }
            }
        }
        finish()
    }

    companion object {
        const val ACTION_SCENE = "de.handyapps.lampen.SCENE"
        const val EXTRA_SCENE = "scene"
    }
}
