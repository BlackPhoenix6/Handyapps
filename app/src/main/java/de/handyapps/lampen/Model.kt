package de.handyapps.lampen

import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.ln
import kotlin.math.pow
import kotlin.math.roundToInt

enum class Device(val label: String, val isBle: Boolean) {
    YEELIGHT("Yeelight", false),
    GOVEE("Govee", true),
    DUOCO("Duoco", true),
}

/**
 * Zustand einer Lampe.
 * @param rgb Farbe als 0xRRGGBB
 * @param brightness Helligkeit 1–100
 * @param ct Farbtemperatur in Kelvin für Weiß (0 = Farbe statt Weiß)
 */
data class LightState(
    val on: Boolean = true,
    val rgb: Int = 0xFFFFFF,
    val brightness: Int = 100,
    val ct: Int = 0,
) {
    val isWhite get() = ct > 0

    /** Die tatsächlich anzuzeigende/zu sendende RGB-Farbe (bei Weiß aus der Farbtemperatur berechnet). */
    val effectiveRgb get() = if (isWhite) ctToRgb(ct) else rgb and 0xFFFFFF

    fun toJson() = JSONObject().put("on", on).put("rgb", rgb).put("bri", brightness).put("ct", ct)

    companion object {
        fun fromJson(o: JSONObject) = LightState(
            on = o.optBoolean("on", true),
            rgb = o.optInt("rgb", 0xFFFFFF),
            brightness = o.optInt("bri", 100).coerceIn(1, 100),
            ct = o.optInt("ct", 0),
        )
    }
}

data class Scene(val name: String, val states: Map<Device, LightState>) {
    fun toJson(): JSONObject {
        val s = JSONObject()
        states.forEach { (d, st) -> s.put(d.name, st.toJson()) }
        return JSONObject().put("name", name).put("states", s)
    }

    companion object {
        fun fromJson(o: JSONObject): Scene {
            val s = o.optJSONObject("states") ?: JSONObject()
            val map = Device.entries.mapNotNull { d -> s.optJSONObject(d.name)?.let { d to LightState.fromJson(it) } }.toMap()
            return Scene(o.optString("name", "Szene"), map)
        }

        fun listFromJson(text: String?): List<Scene> = try {
            val arr = JSONArray(text ?: "[]")
            (0 until arr.length()).map { fromJson(arr.getJSONObject(it)) }
        } catch (_: Exception) {
            emptyList()
        }

        fun listToJson(list: List<Scene>) = JSONArray().apply { list.forEach { put(it.toJson()) } }.toString()
    }
}

/** Näherung: Farbtemperatur (Kelvin) -> RGB, für die LED-Strips ohne echtes Weiß. */
fun ctToRgb(kelvin: Int): Int {
    val t = kelvin.coerceIn(1000, 40000) / 100.0
    val r = if (t <= 66) 255.0 else 329.698727446 * (t - 60).pow(-0.1332047592)
    val g = if (t <= 66) 99.4708025861 * ln(t) - 161.1195681661 else 288.1221695283 * (t - 60).pow(-0.0755148492)
    val b = when {
        t >= 66 -> 255.0
        t <= 19 -> 0.0
        else -> 138.5177312231 * ln(t - 10) - 305.0447927307
    }
    fun c(v: Double) = v.roundToInt().coerceIn(0, 255)
    return (c(r) shl 16) or (c(g) shl 8) or c(b)
}
