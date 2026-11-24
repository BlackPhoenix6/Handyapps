package de.handyapps.lampen

import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import kotlinx.coroutines.launch

/** Kachel im Kontrollzentrum: ein Tipp schaltet alle Lampen um. */
class LightTileService : TileService() {

    override fun onStartListening() {
        super.onStartListening()
        updateTile(Prefs(this).lastOn)
    }

    override fun onClick() {
        super.onClick()
        val target = !Prefs(this).lastOn
        updateTile(target)
        val ctx = applicationContext
        appScope.launch { Lights.setAllAndNotify(ctx, target) }
    }

    private fun updateTile(on: Boolean) {
        val tile = qsTile ?: return
        tile.state = if (on) Tile.STATE_ACTIVE else Tile.STATE_INACTIVE
        tile.label = getString(R.string.tile_label)
        tile.subtitle = if (on) "An" else "Aus"
        tile.updateTile()
    }
}
