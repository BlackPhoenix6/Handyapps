package de.handyapps.lampen

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.content.pm.ShortcutInfo
import android.content.pm.ShortcutManager
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.Icon
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.style.ForegroundColorSpan
import android.view.Gravity
import android.view.View
import android.widget.LinearLayout
import android.widget.RadioGroup
import android.widget.SeekBar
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
    private lateinit var btnApply: Button
    private lateinit var target: RadioGroup
    private lateinit var preview: View
    private lateinit var hue: SeekBar
    private lateinit var bright: SeekBar
    private lateinit var brightLabel: TextView
    private lateinit var current: TextView
    private lateinit var scenesBox: LinearLayout

    // Aktuell gewählte Farbe in der Oberfläche
    private var selRgb = ctToRgb(2700)
    private var selCt = 2700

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
        btnApply = findViewById(R.id.btn_apply)
        target = findViewById(R.id.target)
        preview = findViewById(R.id.preview)
        hue = findViewById(R.id.hue)
        bright = findViewById(R.id.bright)
        brightLabel = findViewById(R.id.bright_label)
        current = findViewById(R.id.current)
        scenesBox = findViewById(R.id.scenes)
        setupColorControls()

        yeelightIp.setText(prefs.yeelightIp ?: "")
        goveeMac.setText(prefs.goveeMac ?: "")
        duocoMac.setText(prefs.duocoMac ?: "")

        btnOn.setOnClickListener { switchAll(true) }
        btnOff.setOnClickListener { switchAll(false) }
        btnSearch.setOnClickListener { search() }
        findViewById<Button>(R.id.btn_diag_govee).setOnClickListener {
            diagnose(Device.GOVEE) { mac -> Ble.diagnose(this, mac, Ble::pickGovee, Ble.goveePower(true)) }
        }
        findViewById<Button>(R.id.btn_diag_duoco).setOnClickListener {
            diagnose(Device.DUOCO) { mac -> Ble.diagnose(this, mac, Ble::pickElk, Ble.elkPower(true)) }
        }
        findViewById<Button>(R.id.btn_save).setOnClickListener {
            save()
            status.text = "Gespeichert."
        }

        btnApply.setOnClickListener { applyColor() }
        findViewById<Button>(R.id.btn_save_scene).setOnClickListener { saveSceneDialog() }

        refreshCurrent()
        refreshScenes()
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
        btnApply.isEnabled = !busy
        for (i in 0 until scenesBox.childCount) scenesBox.getChildAt(i).isEnabled = !busy
    }

    private fun showResults(results: List<Outcome>) {
        status.text = if (results.isEmpty()) {
            "Keine Lampen eingetragen."
        } else {
            results.joinToString("\n") { r ->
                if (r.ok) "✅ ${r.name}" else "❌ ${r.name}: ${r.message}"
            }
        }
        refreshCurrent()
    }

    private fun switchAll(on: Boolean) {
        save()
        if (!Lights.hasBlePermission(this)) requestBlePermissions()
        setBusy(true)
        status.text = if (on) "Schalte alle Lampen an …" else "Schalte alle Lampen aus …"
        scope.launch {
            showResults(Lights.setAll(this@MainActivity, on))
            setBusy(false)
        }
    }

    /** Testet eine Bluetooth-Lampe Schritt für Schritt und zeigt das Protokoll an. */
    private fun diagnose(d: Device, run: suspend (String) -> String) {
        save()
        val mac = prefs.address(d)
        if (mac == null) {
            status.text = "Für ${d.label} ist keine Bluetooth-Adresse eingetragen. Tippe auf „Geräte suchen“ oder trag sie von Hand ein."
            return
        }
        if (!Lights.hasBlePermission(this)) {
            requestBlePermissions()
            status.text = "Bitte zuerst die Bluetooth-Berechtigung erlauben."
            return
        }
        setBusy(true)
        status.text = "Teste ${d.label} … (bis zu 30 Sekunden)\nHersteller-App bitte vorher ganz schließen."
        scope.launch {
            status.text = "Diagnose ${d.label} (Version ${packageManager.getPackageInfo(packageName, 0).versionName})\n" + run(mac)
            setBusy(false)
        }
    }

    // ---------------- Farbe & Helligkeit ----------------

    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()

    private fun rounded(color: Int, radius: Int = 12, stroke: Boolean = false) = GradientDrawable().apply {
        setColor(color or 0xFF000000.toInt())
        cornerRadius = dp(radius).toFloat()
        if (stroke) setStroke(dp(3), 0xFF888888.toInt())
    }

    private class Swatch(val label: String, val rgb: Int, val ct: Int = 0)

    private val swatches1 = listOf(
        Swatch("Rot", 0xFF0000), Swatch("Orange", 0xFF6A00), Swatch("Gelb", 0xFFD000),
        Swatch("Grün", 0x00FF00), Swatch("Türkis", 0x00FFC8), Swatch("Blau", 0x0000FF),
    )
    private val swatches2 = listOf(
        Swatch("Lila", 0x8000FF), Swatch("Pink", 0xFF00A0),
        Swatch("Warm", 0, 2700), Swatch("Neutral", 0, 4000), Swatch("Kalt", 0, 6500),
    )

    private fun setupColorControls() {
        fun fill(box: LinearLayout, list: List<Swatch>) {
            list.forEach { sw ->
                val shown = if (sw.ct > 0) ctToRgb(sw.ct) else sw.rgb
                val v = TextView(this).apply {
                    text = if (sw.ct > 0) sw.label else ""
                    textSize = 11f
                    gravity = Gravity.CENTER
                    setTextColor(Color.BLACK)
                    background = rounded(shown)
                    contentDescription = sw.label
                    setOnClickListener {
                        selRgb = shown
                        selCt = sw.ct
                        updatePreview()
                    }
                }
                box.addView(v, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.MATCH_PARENT, 1f).apply {
                    marginStart = dp(3)
                    marginEnd = dp(3)
                })
            }
        }
        fill(findViewById(R.id.swatches1), swatches1)
        fill(findViewById(R.id.swatches2), swatches2)

        // Regenbogen als Hintergrund des Farbton-Reglers
        hue.background = GradientDrawable(
            GradientDrawable.Orientation.LEFT_RIGHT,
            IntArray(7) { Color.HSVToColor(floatArrayOf(it * 60f, 1f, 1f)) },
        ).apply { cornerRadius = dp(8).toFloat() }
        hue.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(sb: SeekBar, p: Int, fromUser: Boolean) {
                if (!fromUser) return
                selRgb = Color.HSVToColor(floatArrayOf(p.toFloat(), 1f, 1f)) and 0xFFFFFF
                selCt = 0
                updatePreview()
            }
            override fun onStartTrackingTouch(sb: SeekBar) {}
            override fun onStopTrackingTouch(sb: SeekBar) {}
        })
        bright.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(sb: SeekBar, p: Int, fromUser: Boolean) = updatePreview()
            override fun onStartTrackingTouch(sb: SeekBar) {}
            override fun onStopTrackingTouch(sb: SeekBar) {}
        })
        target.setOnCheckedChangeListener { _, _ ->
            // Bei Einzel-Auswahl die zuletzt gesetzte Farbe dieser Lampe laden
            selectedDevices().singleOrNull()?.let { d -> prefs.state(d)?.let { loadIntoControls(it) } }
            updatePreview()
        }
        updatePreview()
    }

    private fun loadIntoControls(s: LightState) {
        selCt = s.ct
        selRgb = s.effectiveRgb
        bright.progress = s.brightness.coerceIn(1, 100) - 1
        if (!s.isWhite) {
            val hsv = FloatArray(3)
            Color.colorToHSV(s.rgb or 0xFF000000.toInt(), hsv)
            hue.progress = hsv[0].toInt()
        }
    }

    private fun brightness() = bright.progress + 1

    private fun updatePreview() {
        brightLabel.text = "Helligkeit: ${brightness()} %"
        preview.background = rounded(selRgb, 16)
        preview.alpha = 0.35f + 0.65f * brightness() / 100f
    }

    private fun selectedDevices(): List<Device> = when (target.checkedRadioButtonId) {
        R.id.target_yeelight -> listOf(Device.YEELIGHT)
        R.id.target_govee -> listOf(Device.GOVEE)
        R.id.target_duoco -> listOf(Device.DUOCO)
        else -> Device.entries
    }

    private fun applyColor() {
        save()
        if (!Lights.hasBlePermission(this)) requestBlePermissions()
        val state = LightState(on = true, rgb = selRgb, brightness = brightness(), ct = selCt)
        val devices = selectedDevices().filter { prefs.address(it) != null }
        if (devices.isEmpty()) {
            status.text = "Diese Lampe ist noch nicht eingerichtet (siehe „Geräte“ unten)."
            return
        }
        setBusy(true)
        status.text = "Stelle Farbe ein …"
        scope.launch {
            showResults(Lights.apply(this@MainActivity, devices.associateWith { state }))
            setBusy(false)
        }
    }

    private fun describe(s: LightState): String = when {
        !s.on -> "aus"
        s.isWhite -> "Weiß ${s.ct} K · ${s.brightness} %"
        else -> "Farbe · ${s.brightness} %"
    }

    /** Zeigt den zuletzt gesetzten Zustand jeder Lampe mit Farbpunkt. */
    private fun refreshCurrent() {
        val sb = SpannableStringBuilder()
        prefs.configured.forEach { d ->
            val s = prefs.state(d)
            if (sb.isNotEmpty()) sb.append("\n")
            val start = sb.length
            sb.append("●")
            val dotColor = if (s != null && s.on) s.effectiveRgb or 0xFF000000.toInt() else Color.GRAY
            sb.setSpan(ForegroundColorSpan(dotColor), start, start + 1, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            sb.append("  ${d.label}: ${s?.let { describe(it) } ?: "unbekannt"}")
        }
        current.text = sb
    }

    // ---------------- Szenen ----------------

    private fun refreshScenes() {
        scenesBox.removeAllViews()
        val scenes = prefs.scenes
        scenes.forEach { scene ->
            val first = scene.states.values.firstOrNull { it.on }
            val b = Button(this).apply {
                text = scene.name
                isAllCaps = false
                textSize = 17f
                if (first != null) {
                    background = rounded(first.effectiveRgb, 14)
                    setTextColor(Color.BLACK)
                }
                setOnClickListener { applyScene(scene) }
                setOnLongClickListener {
                    confirmDeleteScene(scene)
                    true
                }
            }
            scenesBox.addView(b, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(56)).apply {
                topMargin = dp(6)
            })
        }
        if (scenes.isEmpty()) {
            scenesBox.addView(TextView(this).apply {
                text = "Noch keine Szenen gespeichert."
                alpha = 0.7f
            })
        }
        updateShortcuts(scenes)
    }

    private fun applyScene(scene: Scene) {
        if (!Lights.hasBlePermission(this)) requestBlePermissions()
        setBusy(true)
        status.text = "Aktiviere „${scene.name}“ …"
        scope.launch {
            showResults(Lights.apply(this@MainActivity, scene.states))
            setBusy(false)
        }
    }

    private fun saveSceneDialog() {
        val states = prefs.configured.mapNotNull { d -> prefs.state(d)?.let { d to it } }.toMap()
        if (states.isEmpty()) {
            status.text = "Stell zuerst Farben ein (oder schalte die Lampen an/aus) – dann kannst du das als Szene speichern."
            return
        }
        val input = EditText(this).apply {
            hint = "z. B. Gemütlich, Party, Lesen"
            setSingleLine()
        }
        val pad = dp(20)
        val box = LinearLayout(this).apply {
            setPadding(pad, dp(8), pad, 0)
            addView(input, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT))
        }
        AlertDialog.Builder(this)
            .setTitle("Szene speichern")
            .setMessage(states.entries.joinToString("\n") { "${it.key.label}: ${describe(it.value)}" })
            .setView(box)
            .setPositiveButton("Speichern") { _, _ ->
                val name = input.text.toString().trim().ifEmpty { "Szene ${prefs.scenes.size + 1}" }
                // Gleichnamige Szene wird überschrieben
                prefs.scenes = prefs.scenes.filter { it.name != name } + Scene(name, states)
                refreshScenes()
                status.text = "Szene „$name“ gespeichert."
            }
            .setNegativeButton("Abbrechen", null)
            .show()
    }

    private fun confirmDeleteScene(scene: Scene) {
        AlertDialog.Builder(this)
            .setTitle("Szene löschen?")
            .setMessage("„${scene.name}“ wirklich löschen?")
            .setPositiveButton("Löschen") { _, _ ->
                prefs.scenes = prefs.scenes.filter { it.name != scene.name }
                refreshScenes()
            }
            .setNegativeButton("Abbrechen", null)
            .show()
    }

    /** Szenen zusätzlich als Verknüpfungen am App-Icon anbieten. */
    private fun updateShortcuts(scenes: List<Scene>) {
        try {
            val sm = getSystemService(ShortcutManager::class.java) ?: return
            // Zwei Plätze sind schon durch "Alle an/aus" belegt.
            val max = (sm.maxShortcutCountPerActivity - 2).coerceAtLeast(0)
            val list = scenes.take(max).mapIndexed { i, scene ->
                ShortcutInfo.Builder(this, "scene_$i")
                    .setShortLabel(scene.name.take(20))
                    .setLongLabel("Szene: ${scene.name}".take(40))
                    .setIcon(Icon.createWithResource(this, R.mipmap.ic_launcher))
                    .setIntent(
                        Intent(this, ShortcutActivity::class.java)
                            .setAction(ShortcutActivity.ACTION_SCENE)
                            .putExtra(ShortcutActivity.EXTRA_SCENE, scene.name)
                    )
                    .build()
            }
            sm.setDynamicShortcuts(list)
        } catch (_: Exception) {
            // Verknüpfungen sind nur ein Extra – Fehler hier ignorieren.
        }
    }

    // ---------------- Gerätesuche ----------------

    private fun requestBlePermissions() {
        val perms = if (Build.VERSION.SDK_INT >= 31) {
            arrayOf(Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT)
        } else {
            arrayOf(
                Manifest.permission.ACCESS_FINE_LOCATION,
                Manifest.permission.ACCESS_COARSE_LOCATION,
            )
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
            refreshCurrent()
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
