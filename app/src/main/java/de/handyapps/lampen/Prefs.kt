package de.handyapps.lampen

import android.content.Context

/** Gespeicherte Geräte-Adressen und der zuletzt geschaltete Zustand. */
class Prefs(context: Context) {
    private val sp = context.applicationContext.getSharedPreferences("lampen", Context.MODE_PRIVATE)

    var yeelightIp: String?
        get() = sp.getString("yeelight_ip", null)?.takeIf { it.isNotBlank() }
        set(v) = sp.edit().putString("yeelight_ip", v?.trim()).apply()

    var goveeMac: String?
        get() = sp.getString("govee_mac", null)?.takeIf { it.isNotBlank() }
        set(v) = sp.edit().putString("govee_mac", v?.trim()?.uppercase()).apply()

    var duocoMac: String?
        get() = sp.getString("duoco_mac", null)?.takeIf { it.isNotBlank() }
        set(v) = sp.edit().putString("duoco_mac", v?.trim()?.uppercase()).apply()

    var lastOn: Boolean
        get() = sp.getBoolean("last_on", false)
        set(v) = sp.edit().putBoolean("last_on", v).apply()

    val hasAnyDevice: Boolean
        get() = yeelightIp != null || goveeMac != null || duocoMac != null
}
