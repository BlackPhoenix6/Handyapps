package de.handyapps.lampen

import android.content.Context
import org.json.JSONObject

/** Gespeicherte Geräte-Adressen, letzter Zustand je Lampe und Szenen. */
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

    fun address(d: Device): String? = when (d) {
        Device.YEELIGHT -> yeelightIp
        Device.GOVEE -> goveeMac
        Device.DUOCO -> duocoMac
    }

    val configured: List<Device> get() = Device.entries.filter { address(it) != null }

    val hasAnyDevice: Boolean get() = configured.isNotEmpty()

    /** Zuletzt erfolgreich gesendeter Zustand einer Lampe (oder null). */
    fun state(d: Device): LightState? =
        sp.getString("state_${d.name}", null)?.let {
            try {
                LightState.fromJson(JSONObject(it))
            } catch (_: Exception) {
                null
            }
        }

    fun setState(d: Device, s: LightState) {
        sp.edit().putString("state_${d.name}", s.toJson().toString()).apply()
    }

    var scenes: List<Scene>
        get() = Scene.listFromJson(sp.getString("scenes", null))
        set(v) = sp.edit().putString("scenes", Scene.listToJson(v)).apply()
}
