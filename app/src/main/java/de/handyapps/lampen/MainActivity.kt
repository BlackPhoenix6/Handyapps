package de.handyapps.lampen

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.bluetooth.BluetoothManager
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.widget.Button
import android.widget.EditText
import android.widget.TextView
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

class MainActivity : Activity() {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private lateinit var prefs: Prefs

    private lateinit var status: TextView
    private lateinit var yeelightIp: EditText
    private lateinit var goveeMac: EditText
    private lateinit var duocoMac: EditText
    private lateinit var btnOn: Button
    private lateinit var btnOff: Button
    private lateinit var btnSearch: Button

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)
        prefs = Prefs(this)

        status = findViewById(R.id.status)
        yeelightIp = findViewById(R.id.yeelight_ip)
        goveeMac = findViewById(R.id.govee_mac)
        duocoMac = findViewById(R.id.duoco_mac)
        btnOn = findViewById(R.id.btn_on)
        btnOff = findViewById(R.id.btn_off)
        btnSearch = findViewById(R.id.btn_search)

        yeelightIp.setText(prefs.yeelightIp ?: "")
        goveeMac.setText(prefs.goveeMac ?: "")
        duocoMac.setText(prefs.duocoMac ?: "")

        btnOn.setOnClickListener { switchAll(true) }
        btnOff.setOnClickListener { switchAll(false) }
        btnSearch.setOnClickListener { search() }
        findViewById<Button>(R.id.btn_save).setOnClickListener {
            save()
            status.text = "Gespeichert."
        }

        requestBlePermissions()
        if (!prefs.hasAnyDevice) {
            status.text = "Noch keine Lampen eingerichtet. Tippe auf „Geräte suchen“."
        }
    }

    override fun onDestroy() {
        scope.cancel()
        super.onDestroy()
    }

    private fun save() {
        prefs.yeelightIp = yeelightIp.text.toString()
        prefs.goveeMac = goveeMac.text.toString()
        prefs.duocoMac = duocoMac.text.toString()
    }

    private fun setBusy(busy: Boolean) {
        btnOn.isEnabled = !busy
        btnOff.isEnabled = !busy
        btnSearch.isEnabled = !busy
    }

    private fun switchAll(on: Boolean) {
        save()
        if (!Lights.hasBlePermission(this)) requestBlePermissions()
        setBusy(true)
        status.text = if (on) "Schalte alle Lampen an …" else "Schalte alle Lampen aus …"
        scope.launch {
            val results = Lights.setAll(this@MainActivity, on)
            status.text = if (results.isEmpty()) {
                "Keine Lampen eingetragen."
            } else {
                results.joinToString("\n") { r ->
                    if (r.ok) "✅ ${r.name}" else "❌ ${r.name}: ${r.message}"
                }
            }
            setBusy(false)
        }
    }

    // ---------------- Gerätesuche ----------------

    private fun requestBlePermissions() {
        val perms = if (Build.VERSION.SDK_INT >= 31) {
            arrayOf(Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT)
        } else {
            arrayOf(Manifest.permission.ACCESS_FINE_LOCATION)
        }
        val missing = perms.filter { checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED }
        if (missing.isNotEmpty()) requestPermissions(missing.toTypedArray(), 1)
    }

    private fun canScan(): Boolean {
        val perm = if (Build.VERSION.SDK_INT >= 31) Manifest.permission.BLUETOOTH_SCAN
        else Manifest.permission.ACCESS_FINE_LOCATION
        return checkSelfPermission(perm) == PackageManager.PERMISSION_GRANTED
    }

    private fun search() {
        setBusy(true)
        status.text = "Suche Lampen … (ca. 10 Sekunden)\nBitte Govee- und Duoco-App vorher ganz schließen."
        scope.launch {
            val lines = mutableListOf<String>()

            val ip = Yeelight.discover(this@MainActivity)
            if (ip != null) {
                yeelightIp.setText(ip)
                lines += "✅ Yeelight gefunden: $ip"
            } else {
                lines += "❌ Keine Yeelight gefunden – LAN-Steuerung in der Yeelight-App einschalten " +
                    "(oder IP aus Xiaomi Home eintragen)."
            }

            if (!canScan()) {
                requestBlePermissions()
                lines += "❌ Bluetooth-Berechtigung fehlt – bitte erlauben und erneut suchen."
            } else {
                val found = scanBle(8000)
                val govee = found.entries.firstOrNull { isGovee(it.value) }
                val duoco = found.entries.firstOrNull { isDuoco(it.value) }
                if (govee != null) {
                    goveeMac.setText(govee.key)
                    lines += "✅ Govee gefunden: ${govee.value}"
                } else {
                    lines += "❌ Kein Govee-Strip gefunden."
                }
                if (duoco != null) {
                    duocoMac.setText(duoco.key)
                    lines += "✅ Duoco gefunden: ${duoco.value}"
                } else {
                    lines += "❌ Kein Duoco-Strip gefunden."
                }
                val others = found.filterKeys { it != govee?.key && it != duoco?.key }
                if (others.isNotEmpty() && (govee == null || duoco == null)) {
                    lines += "\nAndere Bluetooth-Geräte in der Nähe:"
                    others.entries.take(8).forEach { lines += "• ${it.value}  (${it.key})" }
                }
            }
            save()
            status.text = lines.joinToString("\n")
            setBusy(false)
        }
    }

    private fun isGovee(name: String) =
        name.contains("H6125", true) || name.startsWith("ihoment", true) ||
            name.startsWith("Govee", true) || name.startsWith("GBK_", true)

    private fun isDuoco(name: String) =
        name.startsWith("BLEDOB", true) || name.startsWith("BLEDOM", true) ||
            name.startsWith("ELK-", true) || name.startsWith("MELK", true) || name.startsWith("Duoco", true)

    /** Sucht Bluetooth-Geräte mit Namen; Ergebnis: MAC-Adresse -> Name. */
    @SuppressLint("MissingPermission")
    private suspend fun scanBle(millis: Long): Map<String, String> {
        val adapter = getSystemService(BluetoothManager::class.java)?.adapter
        if (adapter == null || !adapter.isEnabled) return emptyMap()
        val scanner = adapter.bluetoothLeScanner ?: return emptyMap()
        val found = LinkedHashMap<String, String>()
        val cb = object : ScanCallback() {
            override fun onScanResult(callbackType: Int, result: ScanResult) {
                val name = result.scanRecord?.deviceName ?: result.device.name ?: return
                synchronized(found) { found[result.device.address] = name }
            }
        }
        val settings = ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build()
        scanner.startScan(null, settings, cb)
        try {
            delay(millis)
        } finally {
            scanner.stopScan(cb)
        }
        return synchronized(found) { LinkedHashMap(found) }
    }
}
