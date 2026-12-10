package com.platform.agent.ui.arcade.bridge

import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.asSharedFlow
import org.godotengine.godot.Godot
import org.godotengine.godot.plugin.GodotPlugin
import org.godotengine.godot.plugin.UsedByGodot

/**
 * Two-way bridge between Kotlin and the Godot game.
 *  - getConfig(): returns the saved skin and sound setting as JSON.
 *  - reportResult(json): called when a run ends. The result is delivered through ArcadeResultChannel.
 * GDScript reaches it with Engine.get_singleton("MyAppBridge").
 */
class MyAppBridgePlugin(godot: Godot) : GodotPlugin(godot) {

    override fun getPluginName(): String = "MyAppBridge"

    @UsedByGodot
    fun getConfig(): String = ArcadeResultChannel.config

    @UsedByGodot
    fun reportResult(json: String) {
        ArcadeResultChannel.post(json)
    }
}

object ArcadeResultChannel {

    private val _results = MutableSharedFlow<String>(extraBufferCapacity = 32, replay = 0)
    val results: SharedFlow<String> = _results.asSharedFlow()

    /** Set by GameActivity before the game starts. */
    @Volatile
    var config: String = "{}"

    fun post(json: String) {
        _results.tryEmit(json)
    }
}
