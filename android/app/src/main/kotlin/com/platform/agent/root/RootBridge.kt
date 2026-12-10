package com.platform.agent.root

import com.platform.agent.ksu.KernelSuBridge
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.TimeUnit

object RootBridge {
    /**
     * Allowlisted root command prefixes / exact forms.
     * Blocks shell metacharacters and arbitrary interpolation.
     * Expand deliberately — never accept free-form operator input without review.
     */
    private val ALLOWED_PREFIXES = listOf(
        "id",
        "getenforce",
        "getprop ",
        "uname ",
        "cat /proc/",
        "ls /data/adb",
        "ls /system",
        "df ",
        "uptime",
        "whoami",
        "pm list ",
        "dumpsys package ",
        "dumpsys battery",
        "dumpsys window",
        "settings get ",
        "ip addr",
        "ip route",
        "stat ",
    )

    private val FORBIDDEN_CHARS = setOf(';', '&', '|', '`', '$', '(', ')', '<', '>', '\n', '\r', '\t')

    fun isCommandAllowed(cmd: String): Boolean {
        val c = cmd.trim()
        if (c.isEmpty() || c.length > 512) return false
        if (c.any { it in FORBIDDEN_CHARS }) return false
        // Reject path traversal and multi-command tricks
        if (".." in c || c.contains("&&") || c.contains("||")) return false
        return ALLOWED_PREFIXES.any { prefix ->
            c == prefix.trim() || c.startsWith(prefix)
        }
    }

    private val SU_CANDIDATES = listOf(
        "/data/adb/ksu/bin/su", "/data/adb/ksu/bin/ksu",
        "/data/adb/magisk/su", "/system/xbin/su", "/system/bin/su", "/sbin/su", "/su/bin/su", "su"
    )

    fun fullReadiness(): JSONObject {
        val ksu = KernelSuBridge.probe()
        val magiskInstalled = File("/data/adb/magisk").isDirectory || File("/data/adb/magisk.db").isFile
        val suProbes = JSONArray()
        var bestSu: String? = null
        var rootOk = false
        var idOut = ""
        for (cand in SU_CANDIDATES) {
            val path = resolveSu(cand) ?: continue
            val works = canExecId(path)
            val id = if (works) runSu(path, "id") else ""
            suProbes.put(JSONObject().put("path", path).put("works", works).put("id", id.take(200)))
            if (works && bestSu == null) { bestSu = path; rootOk = true; idOut = id }
        }
        val which = when {
            bestSu?.contains("/ksu/") == true -> "kernelsu"
            bestSu?.contains("magisk") == true -> "magisk"
            bestSu != null -> "su"
            else -> "none"
        }
        return JSONObject()
            .put("ok", true)
            .put("root_available", rootOk)
            .put("root_provider", which)
            .put("su_path", bestSu ?: JSONObject.NULL)
            .put("id", idOut.ifEmpty { JSONObject.NULL })
            .put("uid0", rootOk)
            .put("selinux", shell("getenforce 2>/dev/null || echo unknown").trim())
            .put("device", JSONObject()
                .put("model", prop("ro.product.model"))
                .put("device", prop("ro.product.device"))
                .put("manufacturer", prop("ro.product.manufacturer"))
                .put("android", prop("ro.build.version.release"))
                .put("sdk", prop("ro.build.version.sdk"))
                .put("fingerprint", prop("ro.build.fingerprint"))
                .put("kernel", shell("uname -r").trim())
                .put("slot", prop("ro.boot.slot_suffix").ifEmpty { prop("ro.boot.slot") })
                .put("verified_boot", prop("ro.boot.verifiedbootstate"))
                .put("flash_locked", prop("ro.boot.flash.locked"))
            )
            .put("kernelsu", JSONObject().put("installed", ksu.installed).put("available", ksu.available).put("version", ksu.versionHint ?: JSONObject.NULL).put("su", ksu.suPath ?: JSONObject.NULL).put("modules", ksu.moduleCount))
            .put("magisk", JSONObject().put("installed", magiskInstalled))
            .put("su_candidates", suProbes)
            .put("job", KernelSuBridge.currentJobProgress())
            .put("operator_hint", when {
                rootOk -> "Root ready via $which. Use root_shell / ksu_exec."
                ksu.installed || magiskInstalled -> "Root tools on disk but su not usable — grant Superuser to the agent, then re-probe."
                else -> "No root. Install KernelSU/Magisk on device first."
            })
    }

    fun bestSuPath(): String? {
        for (cand in SU_CANDIDATES) {
            val path = resolveSu(cand) ?: continue
            if (canExecId(path)) return path
        }
        return null
    }

    fun execRoot(cmd: String, timeoutSec: Long = 30L): JSONObject {
        if (!isCommandAllowed(cmd)) {
            return JSONObject()
                .put("ok", false)
                .put("error", "command_not_allowlisted")
                .put("hint", "Root commands must match the enterprise allowlist")
        }
        val su = bestSuPath() ?: return JSONObject().put("ok", false).put("error", "root_unavailable").put("hint", "Install KernelSU/Magisk and grant Superuser")
        return try {
            val p = ProcessBuilder(su, "-c", cmd).redirectErrorStream(true).start()
            if (!p.waitFor(timeoutSec, TimeUnit.SECONDS)) { p.destroyForcibly(); return JSONObject().put("ok",false).put("error","timeout").put("su",su) }
            val out = p.inputStream.bufferedReader().readText()
            JSONObject().put("ok", p.exitValue()==0).put("exit_code", p.exitValue()).put("stdout", out.take(512_000)).put("su", su)
        } catch (ex: Exception) { JSONObject().put("ok",false).put("error",ex.message?:"exec_failed").put("su",su) }
    }

    private fun resolveSu(cand: String): String? {
        if (cand == "su") {
            val pathEnv = System.getenv("PATH") ?: "/system/bin:/system/xbin:/sbin"
            for (dir in pathEnv.split(':')) { val f = File(dir,"su"); if (f.isFile) return f.absolutePath }
            return null
        }
        val f = File(cand); return if (f.isFile) f.absolutePath else null
    }
    private fun canExecId(path: String): Boolean = try {
        val p = ProcessBuilder(path,"-c","id").redirectErrorStream(true).start()
        if (!p.waitFor(4,TimeUnit.SECONDS)) { p.destroyForcibly(); false } else {
            val out = p.inputStream.bufferedReader().readText(); p.exitValue()==0 && out.contains("uid=0")
        }
    } catch (_: Exception) { false }
    private fun runSu(path: String, cmd: String): String = try {
        val p = ProcessBuilder(path,"-c",cmd).redirectErrorStream(true).start(); p.waitFor(4,TimeUnit.SECONDS); p.inputStream.bufferedReader().readText().trim()
    } catch (_: Exception) { "" }
    private fun prop(key: String) = shell("getprop ${key.replace(Regex("[^A-Za-z0-9._-]"),"")}").trim()
    private fun shell(cmd: String): String = try {
        val p = ProcessBuilder("/system/bin/sh","-c",cmd).redirectErrorStream(true).start(); p.waitFor(3,TimeUnit.SECONDS); p.inputStream.bufferedReader().readText()
    } catch (_: Exception) { "" }
}
