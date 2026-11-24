package de.handyapps.lampen

import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothGatt
import android.bluetooth.BluetoothGattCallback
import android.bluetooth.BluetoothGattCharacteristic
import android.bluetooth.BluetoothGattDescriptor
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.bluetooth.BluetoothStatusCodes
import android.content.Context
import android.os.Build
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.withTimeout
import kotlinx.coroutines.withTimeoutOrNull
import java.util.UUID

/** Verbindet sich kurz per Bluetooth LE mit einem LED-Strip, schickt Befehle und trennt wieder. */
object Ble {

    // ---- Govee (z. B. H6125) ----
    private val GOVEE_SERVICE = UUID.fromString("00010203-0405-0607-0809-0a0b0c0d1910")
    private val GOVEE_CHAR = UUID.fromString("00010203-0405-0607-0809-0a0b0c0d2b11")

    private fun govee(vararg data: Int): ByteArray {
        val b = ByteArray(20)
        data.forEachIndexed { i, v -> b[i] = v.toByte() }
        var x = 0
        for (i in 0 until 19) x = x xor b[i].toInt()
        b[19] = x.toByte()
        return b
    }

    /** "Bin noch da"-Nachricht, die auch die Govee-App vor Befehlen schickt. */
    private fun goveeKeepAlive() = govee(0xAA, 0x01)

    private fun goveePowerCmd(on: Boolean) = govee(0x33, 0x01, if (on) 0x01 else 0x00)

    /** Govee-Strips verschlucken einzelne Befehle gern – deshalb jeweils doppelt senden. */
    fun goveePower(on: Boolean): List<ByteArray> =
        listOf(goveeKeepAlive(), goveePowerCmd(on), goveePowerCmd(on))

    /** An + Farbe + Helligkeit. Govee nutzt je nach Modell Modus 0x02 oder 0x0D – wir schicken beide. */
    fun goveeState(s: LightState): List<ByteArray> {
        if (!s.on) return goveePower(false)
        val c = s.effectiveRgb
        val r = (c shr 16) and 0xFF
        val g = (c shr 8) and 0xFF
        val b = c and 0xFF
        val bri = (s.brightness.coerceIn(1, 100) * 255 + 50) / 100
        val color02 = govee(0x33, 0x05, 0x02, r, g, b)
        val color0d = govee(0x33, 0x05, 0x0D, r, g, b)
        val brightness = govee(0x33, 0x04, bri)
        return listOf(
            goveeKeepAlive(),
            goveePowerCmd(true), goveePowerCmd(true),
            color02, color0d, color02,
            brightness, brightness,
        )
    }

    fun pickGovee(g: BluetoothGatt): BluetoothGattCharacteristic? =
        g.getService(GOVEE_SERVICE)?.getCharacteristic(GOVEE_CHAR)
            // Fallback: andere Govee-Firmware mit leicht abweichender Dienst-Nummer
            ?: g.services.flatMap { it.characteristics }.firstOrNull { it.uuid == GOVEE_CHAR }
            ?: g.services.filter { it.uuid.toString().startsWith("00010203-0405-0607-0809-0a0b0c0d") }
                .flatMap { it.characteristics }
                .firstOrNull { it.properties and (BluetoothGattCharacteristic.PROPERTY_WRITE or BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE) != 0 }

    // ---- Duoco / BLEDOB / ELK-BLEDOM-Controller ----
    private val ELK_CHARS = listOf(
        UUID.fromString("0000fff3-0000-1000-8000-00805f9b34fb"),
        UUID.fromString("0000ffe1-0000-1000-8000-00805f9b34fb"),
    )

    /** Es gibt zwei leicht unterschiedliche Varianten dieser Controller – wir schicken beide. */
    fun elkPower(on: Boolean): List<ByteArray> = if (on) {
        listOf(hex("7e0004f00001ff00ef"), hex("7e0404f00001ff00ef"))
    } else {
        listOf(hex("7e0004000000ff00ef"), hex("7e0404000000ff00ef"))
    }

    /** An + Farbe + Helligkeit (beide Varianten). */
    fun elkState(s: LightState): List<ByteArray> {
        if (!s.on) return elkPower(false)
        val c = s.effectiveRgb
        val r = ((c shr 16) and 0xFF).toByte()
        val g = ((c shr 8) and 0xFF).toByte()
        val b = (c and 0xFF).toByte()
        val bri = s.brightness.coerceIn(1, 100).toByte()
        fun bytes(vararg v: Int) = ByteArray(v.size) { v[it].toByte() }
        return elkPower(true) + listOf(
            bytes(0x7e, 0x00, 0x05, 0x03, 0, 0, 0, 0x00, 0xef).also { it[4] = r; it[5] = g; it[6] = b },
            bytes(0x7e, 0x07, 0x05, 0x03, 0, 0, 0, 0x10, 0xef).also { it[4] = r; it[5] = g; it[6] = b },
            bytes(0x7e, 0x00, 0x01, 0, 0x00, 0x00, 0x00, 0x00, 0xef).also { it[3] = bri },
            bytes(0x7e, 0x04, 0x01, 0, 0x01, 0xff, 0x00, 0x00, 0xef).also { it[3] = bri },
        )
    }

    fun pickElk(g: BluetoothGatt): BluetoothGattCharacteristic? =
        ELK_CHARS.firstNotNullOfOrNull { uuid ->
            g.services.firstNotNullOfOrNull { it.getCharacteristic(uuid) }
        }

    private fun hex(s: String): ByteArray {
        val clean = s.replace(" ", "")
        return ByteArray(clean.length / 2) { clean.substring(it * 2, it * 2 + 2).toInt(16).toByte() }
    }

    // ---- Verbindung ----

    private sealed class Ev {
        data class Conn(val status: Int, val state: Int) : Ev()
        data class Services(val status: Int) : Ev()
        data class Write(val status: Int) : Ev()
        data class Descriptor(val status: Int) : Ev()
    }

    /** Schickt [payloads] an das Gerät mit [mac]. Versucht es bei Fehlern ein zweites Mal. */
    suspend fun send(
        context: Context,
        mac: String,
        pick: (BluetoothGatt) -> BluetoothGattCharacteristic?,
        payloads: List<ByteArray>,
        log: ((String) -> Unit)? = null,
    ) {
        var last: Exception? = null
        repeat(2) { attempt ->
            log?.invoke("— Versuch ${attempt + 1} —")
            try {
                withTimeout(15000) { sendOnce(context, mac, pick, payloads, log) }
                return
            } catch (e: TimeoutCancellationException) {
                last = IllegalStateException("Zeitüberschreitung – ist der Strip in Reichweite und die Hersteller-App geschlossen?")
            } catch (e: IllegalStateException) {
                last = e
            }
            log?.invoke("Fehler: ${last?.message}")
            delay(600)
        }
        throw last ?: IllegalStateException("Unbekannter Fehler")
    }

    @SuppressLint("MissingPermission")
    private suspend fun sendOnce(
        context: Context,
        mac: String,
        pick: (BluetoothGatt) -> BluetoothGattCharacteristic?,
        payloads: List<ByteArray>,
        log: ((String) -> Unit)?,
    ) {
        val adapter = context.getSystemService(BluetoothManager::class.java)?.adapter
            ?: throw IllegalStateException("Kein Bluetooth vorhanden")
        if (!adapter.isEnabled) throw IllegalStateException("Bluetooth ist ausgeschaltet")
        if (!BluetoothAdapter.checkBluetoothAddress(mac)) throw IllegalStateException("Ungültige Adresse: $mac")

        val events = Channel<Ev>(Channel.UNLIMITED)
        val callback = object : BluetoothGattCallback() {
            override fun onConnectionStateChange(gatt: BluetoothGatt, status: Int, newState: Int) {
                events.trySend(Ev.Conn(status, newState))
            }

            override fun onServicesDiscovered(gatt: BluetoothGatt, status: Int) {
                events.trySend(Ev.Services(status))
            }

            override fun onCharacteristicWrite(
                gatt: BluetoothGatt,
                characteristic: BluetoothGattCharacteristic,
                status: Int,
            ) {
                events.trySend(Ev.Write(status))
            }

            override fun onDescriptorWrite(gatt: BluetoothGatt, descriptor: BluetoothGattDescriptor, status: Int) {
                events.trySend(Ev.Descriptor(status))
            }

            // Antworten des Geräts (nur fürs Diagnose-Protokoll)
            override fun onCharacteristicChanged(
                gatt: BluetoothGatt,
                characteristic: BluetoothGattCharacteristic,
                value: ByteArray,
            ) {
                log?.invoke("← Antwort ${hexOf(value)}")
            }

            @Deprecated("Für Android < 13")
            @Suppress("DEPRECATION")
            override fun onCharacteristicChanged(gatt: BluetoothGatt, characteristic: BluetoothGattCharacteristic) {
                if (Build.VERSION.SDK_INT < 33) log?.invoke("← Antwort ${hexOf(characteristic.value ?: ByteArray(0))}")
            }
        }

        val device: BluetoothDevice = adapter.getRemoteDevice(mac)
        val gatt = device.connectGatt(context.applicationContext, false, callback, BluetoothDevice.TRANSPORT_LE)
            ?: throw IllegalStateException("Verbindung konnte nicht gestartet werden")

        suspend fun next(): Ev {
            val e = events.receive()
            if (e is Ev.Conn && e.state == BluetoothProfile.STATE_DISCONNECTED) {
                throw IllegalStateException("Verbindung abgebrochen (Code ${e.status})")
            }
            return e
        }

        try {
            while (true) {
                val e = next()
                if (e is Ev.Conn && e.state == BluetoothProfile.STATE_CONNECTED) break
            }
            log?.invoke("Verbunden")
            delay(300)
            if (!gatt.discoverServices()) throw IllegalStateException("Dienste konnten nicht gelesen werden")
            while (true) {
                val e = next()
                if (e is Ev.Services) {
                    if (e.status != BluetoothGatt.GATT_SUCCESS) throw IllegalStateException("Dienste-Fehler ${e.status}")
                    break
                }
            }
            log?.let { l ->
                l("Dienste:")
                gatt.services.forEach { svc ->
                    l("• ${svc.uuid}")
                    svc.characteristics.forEach { c -> l("   – ${c.uuid} [${props(c.properties)}]") }
                }
            }
            val ch = pick(gatt) ?: throw IllegalStateException("Steuer-Kanal am Gerät nicht gefunden")
            log?.invoke("Steuer-Kanal: ${ch.uuid}")
            enableNotifications(gatt, ch, log) { timeout ->
                withTimeoutOrNull(timeout) {
                    while (next() !is Ev.Descriptor) {
                        // auf Bestätigung warten
                    }
                    true
                }
            }
            val withResponse = ch.properties and BluetoothGattCharacteristic.PROPERTY_WRITE != 0
            val type = if (withResponse) BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT
            else BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE

            for (p in payloads) {
                if (!write(gatt, ch, p, type)) throw IllegalStateException("Senden fehlgeschlagen")
                // Auf Bestätigung warten (bei "ohne Antwort" nur kurz).
                val ack: Int? = withTimeoutOrNull(if (withResponse) 2000L else 500L) {
                    var st = -1
                    while (true) {
                        val e = next()
                        if (e is Ev.Write) {
                            st = e.status
                            break
                        }
                    }
                    st
                }
                log?.invoke("Gesendet ${hexOf(p).take(16)}… → ${ack?.let { if (it == 0) "OK" else "Fehler $it" } ?: "keine Bestätigung"}")
                delay(150)
            }
            // Nicht sofort trennen: Befehle "ohne Antwort" sind sonst evtl. noch nicht beim Gerät angekommen.
            delay(if (log != null) 1500 else 700)
        } finally {
            try {
                gatt.disconnect()
            } catch (_: Exception) {
            }
            gatt.close()
            events.close()
        }
    }

    private fun hexOf(b: ByteArray) = b.joinToString("") { "%02x".format(it) }

    private val CCCD = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb")

    /** Schaltet Rückmeldungen vom Gerät ein (die Govee-App macht das auch, bevor sie Befehle schickt). */
    @SuppressLint("MissingPermission")
    @Suppress("DEPRECATION")
    private suspend fun enableNotifications(
        gatt: BluetoothGatt,
        ch: BluetoothGattCharacteristic,
        log: ((String) -> Unit)?,
        awaitDescriptor: suspend (Long) -> Boolean?,
    ) {
        val notifyChar = ch.service.characteristics.firstOrNull {
            it.properties and BluetoothGattCharacteristic.PROPERTY_NOTIFY != 0
        } ?: return
        val desc = notifyChar.getDescriptor(CCCD) ?: return
        if (!gatt.setCharacteristicNotification(notifyChar, true)) return
        val value = BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE
        val started = if (Build.VERSION.SDK_INT >= 33) {
            gatt.writeDescriptor(desc, value) == BluetoothStatusCodes.SUCCESS
        } else {
            desc.value = value
            gatt.writeDescriptor(desc)
        }
        if (started) awaitDescriptor(1500)
        log?.invoke("Rückmeldungen ${if (started) "eingeschaltet" else "nicht möglich"} (${notifyChar.uuid.toString().take(8)}…)")
    }

    private fun props(p: Int) = buildList {
        if (p and BluetoothGattCharacteristic.PROPERTY_READ != 0) add("lesen")
        if (p and BluetoothGattCharacteristic.PROPERTY_WRITE != 0) add("schreiben")
        if (p and BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE != 0) add("schreiben-o.-Antw.")
        if (p and BluetoothGattCharacteristic.PROPERTY_NOTIFY != 0) add("melden")
    }.joinToString(", ")

    /** Testet die Verbindung Schritt für Schritt und gibt ein Protokoll zurück (zum Fehlersuchen). */
    suspend fun diagnose(
        context: Context,
        mac: String,
        pick: (BluetoothGatt) -> BluetoothGattCharacteristic?,
        payloads: List<ByteArray>,
    ): String {
        val lines = mutableListOf("Gerät: $mac")
        val log: (String) -> Unit = { synchronized(lines) { lines.add(it) } }
        try {
            send(context, mac, pick, payloads, log)
            log("✅ Fertig – hat der Strip reagiert?")
        } catch (e: Exception) {
            log("❌ ${e.message}")
        }
        return synchronized(lines) { lines.joinToString("\n") }
    }

    @SuppressLint("MissingPermission")
    @Suppress("DEPRECATION")
    private fun write(gatt: BluetoothGatt, ch: BluetoothGattCharacteristic, value: ByteArray, type: Int): Boolean =
        if (Build.VERSION.SDK_INT >= 33) {
            gatt.writeCharacteristic(ch, value, type) == BluetoothStatusCodes.SUCCESS
        } else {
            ch.writeType = type
            ch.value = value
            gatt.writeCharacteristic(ch)
        }
}
