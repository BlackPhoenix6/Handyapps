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

data class Outcome(val name: String, val ok: Boolean, val message: String = "")

object Lights {

    fun hasBlePermission(context: Context): Boolean =
        Build.VERSION.SDK_INT < 31 ||
            context.checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED

    /** Schaltet alle eingerichteten Lampen gleichzeitig an oder aus. */
    suspend fun setAll(context: Context, on: Boolean): List<Outcome> = coroutineScope {
        val ctx = context.applicationContext
        val prefs = Prefs(ctx)
        val bleOk = hasBlePermission(ctx)

        val jobs = buildList {
            prefs.yeelightIp?.let { ip ->
                add(async { attempt("Yeelight") { Yeelight.setPower(ip, on) } })
            }
            prefs.goveeMac?.let { mac ->
                add(async {
                    if (!bleOk) Outcome("Govee", false, "Bluetooth-Berechtigung fehlt – App öffnen")
                    else attempt("Govee") { Ble.send(ctx, mac, Ble::pickGovee, Ble.goveePower(on)) }
                })
            }
            prefs.duocoMac?.let { mac ->
                add(async {
                    if (!bleOk) Outcome("Duoco", false, "Bluetooth-Berechtigung fehlt – App öffnen")
                    else attempt("Duoco") { Ble.send(ctx, mac, Ble::pickElk, Ble.elkPower(on)) }
                })
            }
        }
        val results = jobs.awaitAll()
        prefs.lastOn = on
        TileService.requestListeningState(ctx, ComponentName(ctx, LightTileService::class.java))
        results
    }

    private suspend fun attempt(name: String, block: suspend () -> Unit): Outcome = try {
        block()
        Outcome(name, true)
    } catch (e: Exception) {
        Outcome(name, false, e.message ?: e.javaClass.simpleName)
    }

    /** Kurze Rückmeldung als Toast, z. B. nach Klick auf Widget oder Kachel. */
    suspend fun toastSummary(context: Context, on: Boolean, results: List<Outcome>) {
        val text = when {
            results.isEmpty() -> "Noch keine Lampen eingerichtet – bitte App öffnen"
            results.all { it.ok } -> if (on) "Alle Lampen an" else "Alle Lampen aus"
            else -> results.filter { !it.ok }.joinToString("\n") { "${it.name}: ${it.message}" }
        }
        withContext(Dispatchers.Main) {
            Toast.makeText(context.applicationContext, text, Toast.LENGTH_LONG).show()
        }
    }

    /** Für Kachel/Widget/Verknüpfung: schalten und Ergebnis anzeigen. */
    suspend fun setAllAndNotify(context: Context, on: Boolean) {
        val results = setAll(context, on)
        toastSummary(context, on, results)
    }
}
