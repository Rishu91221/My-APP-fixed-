package com.platform.agent.modules

import android.content.Context
import org.json.JSONObject

interface ImplantModule {
    val commandName: String
    /** Destructive or shell-level commands. Dispatch requires a fresh confirmation token when true. */
    val sensitive: Boolean get() = false
    fun execute(context: Context, params: JSONObject): JSONObject
}
