package de.handyapps.lampen

import android.Manifest
import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.service.quicksettings.TileService
import android.widget.Toast
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.withContext

/** Prozessweiter Bereich für Hintergrund-Aufgaben (Kachel, Widget, Verknüpfungen). */
val appScope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

data class Outcome(val device: Device, val ok: Boolean, val message: String = "") {
    val name get() = device.label
}

object Lights {

    fun hasBlePermission(context: Context): Boolean =
        Build.VERSION.SDK_INT < 31 ||
            context.checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED

    /** Schaltet alle eingerichteten Lampen gleichzeitig an oder aus (Farben bleiben, wie sie sind). */
    suspend fun setAll(context: Context, on: Boolean): List<Outcome> {
        val ctx = context.applicationContext
        val prefs = Prefs(ctx)
        val results = runAll(ctx, prefs.configured) { d, addr ->
            when (d) {
                Device.YEELIGHT -> Yeelight.setPower(addr, on)
                Device.GOVEE -> Ble.send(ctx, addr, Ble::pickGovee, Ble.goveePower(on))
                Device.DUOCO -> Ble.send(ctx, addr, Ble::pickElk, Ble.elkPower(on))
            }
        }
        results.filter { it.ok }.forEach { r ->
            prefs.setState(r.device, (prefs.state(r.device) ?: LightState()).copy(on = on))
        }
        prefs.lastOn = on
        refreshTile(ctx)
        return results
    }

    /** Setzt für jede angegebene Lampe Farbe/Weiß und Helligkeit (oder schaltet sie aus). */
    suspend fun apply(context: Context, states: Map<Device, LightState>): List<Outcome> {
        val ctx = context.applicationContext
        val prefs = Prefs(ctx)
        val devices = states.keys.filter { prefs.address(it) != null }
        val results = runAll(ctx, devices) { d, addr ->
            val s = states.getValue(d)
            when (d) {
                Device.YEELIGHT -> Yeelight.apply(addr, s)
                Device.GOVEE -> Ble.send(ctx, addr, Ble::pickGovee, Ble.goveeState(s))
                Device.DUOCO -> Ble.send(ctx, addr, Ble::pickElk, Ble.elkState(s))
            }
        }
        results.filter { it.ok }.forEach { prefs.setState(it.device, states.getValue(it.device)) }
        prefs.lastOn = prefs.configured.any { prefs.state(it)?.on == true }
        refreshTile(ctx)
        return results
    }

    private suspend fun runAll(
        ctx: Context,
        devices: List<Device>,
        action: suspend (Device, String) -> Unit,
    ): List<Outcome> = coroutineScope {
        val prefs = Prefs(ctx)
        val bleOk = hasBlePermission(ctx)
        devices.map { d ->
            async {
                val addr = prefs.address(d)
                when {
                    addr == null -> Outcome(d, false, "Nicht eingerichtet")
                    d.isBle && !bleOk -> Outcome(d, false, "Bluetooth-Berechtigung fehlt – App öffnen")
                    else -> try {
                        action(d, addr)
                        Outcome(d, true)
                    } catch (e: Exception) {
                        Outcome(d, false, e.message ?: e.javaClass.simpleName)
                    }
                }
            }
        }.awaitAll()
    }

    private fun refreshTile(ctx: Context) {
        TileService.requestListeningState(ctx, ComponentName(ctx, LightTileService::class.java))
    }

    /** Kurze Rückmeldung als Toast, z. B. nach Klick auf Widget oder Kachel. */
    suspend fun toastSummary(context: Context, okText: String, results: List<Outcome>) {
        val text = when {
            results.isEmpty() -> "Noch keine Lampen eingerichtet – bitte App öffnen"
            results.all { it.ok } -> okText
            else -> results.filter { !it.ok }.joinToString("\n") { "${it.name}: ${it.message}" }
        }
        withContext(Dispatchers.Main) {
            Toast.makeText(context.applicationContext, text, Toast.LENGTH_LONG).show()
        }
    }

    /** Für Kachel/Widget/Verknüpfung: schalten und Ergebnis anzeigen. */
    suspend fun setAllAndNotify(context: Context, on: Boolean) {
        val results = setAll(context, on)
        toastSummary(context, if (on) "Alle Lampen an" else "Alle Lampen aus", results)
    }

    suspend fun applySceneAndNotify(context: Context, name: String) {
        val scene = Prefs(context).scenes.firstOrNull { it.name == name }
        if (scene == null) {
            withContext(Dispatchers.Main) {
                Toast.makeText(context.applicationContext, "Szene „$name“ gibt es nicht mehr", Toast.LENGTH_LONG).show()
            }
            return
        }
        toastSummary(context, "Szene „$name“ aktiv", apply(context, scene.states))
    }
}
