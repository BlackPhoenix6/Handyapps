package de.handyapps.lampen

import android.content.Context
import android.net.wifi.WifiManager
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.Socket
import java.net.SocketTimeoutException

/**
 * Yeelight-Steuerung über das lokale WLAN (Port 55443).
 * Voraussetzung: In der Yeelight-App ist für die Lampe "LAN-Steuerung" eingeschaltet.
 */
object Yeelight {
    private const val PORT = 55443

    suspend fun setPower(ip: String, on: Boolean) =
        session(ip, listOf(cmd("set_power", "\"${if (on) "on" else "off"}\"", "\"smooth\"", "300")))

    /** Schaltet die Lampe in den gewünschten Zustand (Farbe oder Weiß, Helligkeit). */
    suspend fun apply(ip: String, s: LightState) {
        if (!s.on) return setPower(ip, false)
        val mode = if (s.isWhite) 1 else 2
        val cmds = mutableListOf(cmd("set_power", "\"on\"", "\"smooth\"", "300", "$mode"))
        cmds += if (s.isWhite) {
            cmd("set_ct_abx", "${s.ct.coerceIn(1700, 6500)}", "\"smooth\"", "300")
        } else {
            // Reines Schwarz kennt die Lampe nicht.
            cmd("set_rgb", "${(s.rgb and 0xFFFFFF).coerceAtLeast(1)}", "\"smooth\"", "300")
        }
        cmds += cmd("set_bright", "${s.brightness.coerceIn(1, 100)}", "\"smooth\"", "300")
        session(ip, cmds)
    }

    private fun cmd(method: String, vararg params: String) = method to params.joinToString(",")

    /** Öffnet eine Verbindung und schickt die Befehle nacheinander, jeweils mit Antwort. */
    private suspend fun session(ip: String, cmds: List<Pair<String, String>>) = withContext(Dispatchers.IO) {
        Socket().use { socket ->
            try {
                socket.connect(InetSocketAddress(ip, PORT), 3000)
            } catch (e: Exception) {
                throw IllegalStateException(
                    "Nicht erreichbar ($ip). Ist LAN-Steuerung in der Yeelight-App an und das Handy im selben WLAN?"
                )
            }
            socket.soTimeout = 3000
            val out = socket.getOutputStream()
            val reader = BufferedReader(InputStreamReader(socket.getInputStream()))
            cmds.forEachIndexed { i, (method, params) ->
                val id = i + 1
                out.write("{\"id\":$id,\"method\":\"$method\",\"params\":[$params]}\r\n".toByteArray())
                out.flush()
                // Die Lampe kann vor der Antwort noch Status-Meldungen schicken.
                var answered = false
                for (n in 0 until 6) {
                    val line = reader.readLine() ?: throw IllegalStateException("Keine Antwort von der Lampe")
                    if (line.contains("\"id\":$id")) {
                        if (line.contains("\"error\"")) throw IllegalStateException("Lampe meldet Fehler bei $method: $line")
                        answered = true
                        break
                    }
                }
                if (!answered) throw IllegalStateException("Keine Antwort auf $method")
            }
        }
    }

    /** Sucht eine Yeelight im WLAN und gibt ihre IP-Adresse zurück (oder null). */
    suspend fun discover(context: Context): String? = withContext(Dispatchers.IO) {
        val wifi = context.applicationContext.getSystemService(WifiManager::class.java)
        val lock = wifi?.createMulticastLock("lampen-yeelight")?.apply {
            setReferenceCounted(false)
            acquire()
        }
        try {
            DatagramSocket().use { sock ->
                sock.soTimeout = 1500
                val msg = ("M-SEARCH * HTTP/1.1\r\n" +
                    "HOST: 239.255.255.250:1982\r\n" +
                    "MAN: \"ssdp:discover\"\r\n" +
                    "ST: wifi_bulb\r\n").toByteArray()
                val group = InetAddress.getByName("239.255.255.250")
                repeat(3) {
                    sock.send(DatagramPacket(msg, msg.size, group, 1982))
                    val buf = ByteArray(4096)
                    val packet = DatagramPacket(buf, buf.size)
                    try {
                        sock.receive(packet)
                        val text = String(buf, 0, packet.length)
                        Regex("yeelight://([0-9.]+):").find(text)?.let { return@withContext it.groupValues[1] }
                    } catch (_: SocketTimeoutException) {
                    }
                }
                null
            }
        } catch (_: Exception) {
            null
        } finally {
            lock?.release()
        }
    }
}
