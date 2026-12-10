package com.platform.agent.ksu

import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference
import java.util.zip.ZipFile

object KernelSuBridge {
    private val KSU_ROOT = File("/data/adb/ksu")
    private val KSU_BIN = File("/data/adb/ksu/bin")
    private val KSU_MODULES = File("/data/adb/modules")
    private val KSU_MODULE_UPDATE = File("/data/adb/modules_update")
    private val WORK_DIR = File("/data/local/tmp/platform_ksu")
    private val SU_CANDIDATES = listOf(
        "/data/adb/ksu/bin/su", "/data/adb/ksu/bin/ksu",
        "/system/xbin/su", "/system/bin/su", "/sbin/su", "su"
    )
    private val jobProgress = AtomicReference(
        JSONObject().put("phase", "idle").put("percent", 0).put("message", "idle").put("stages", JSONArray())
    )

    fun currentJobProgress(): JSONObject = JSONObject(jobProgress.get().toString())

    private fun setProgress(phase: String, percent: Int, message: String) {
        val prev = jobProgress.get()
        val stages = prev.optJSONArray("stages") ?: JSONArray()
        stages.put(JSONObject().put("ts", System.currentTimeMillis()).put("phase", phase).put("percent", percent).put("message", message))
        jobProgress.set(JSONObject().put("phase", phase).put("percent", percent.coerceIn(0,100)).put("message", message).put("stages", stages).put("updated_at", System.currentTimeMillis()))
    }

    fun resetProgress(job: String) {
        jobProgress.set(JSONObject().put("phase","starting").put("percent",0).put("message",job).put("job",job).put("stages",JSONArray()).put("updated_at",System.currentTimeMillis()))
    }

    data class Status(val installed:Boolean,val available:Boolean,val versionHint:String?,val binDir:String?,val suPath:String?,val moduleCount:Int,val lkmHint:Boolean,val paths:List<String>,val detail:String)

    fun probe(): Status {
        val paths = mutableListOf<String>()
        if (KSU_ROOT.isDirectory) paths += KSU_ROOT.absolutePath
        if (KSU_BIN.isDirectory) paths += KSU_BIN.absolutePath
        if (KSU_MODULES.isDirectory) paths += KSU_MODULES.absolutePath
        val suPath = findSu()
        val version = listOf(File("/data/adb/ksu/version"), File("/data/adb/ksu/.version")).firstOrNull { it.isFile }?.readText()?.trim()?.take(64)
        val installed = KSU_ROOT.isDirectory || KSU_BIN.isDirectory || suPath?.contains("/ksu/") == true
        val available = suPath != null && canExecId(suPath)
        return Status(installed, available, version, if (KSU_BIN.isDirectory) KSU_BIN.absolutePath else null, suPath, listModules().length(), File("/data/adb/ksu/.lkm").exists(), paths,
            when { available -> "KernelSU userspace ready"; installed -> "KernelSU paths present but su not usable"; else -> "KernelSU not detected" })
    }

    fun statusJson(): JSONObject {
        val s = probe()
        return JSONObject()
            .put("ok", true)
            .put("ksu_installed", s.installed)
            .put("ksu_available", s.available)
            .put("ksu_version", s.versionHint ?: JSONObject.NULL)
            .put("ksu_bin", s.binDir ?: JSONObject.NULL)
            .put("ksu_su", s.suPath ?: JSONObject.NULL)
            .put("ksu_module_count", s.moduleCount)
            .put("ksu_lkm_hint", s.lkmHint)
            .put("model", getprop("ro.product.model"))
            .put("device", getprop("ro.product.device"))
            .put("kernel_release", shellNoRoot("uname -r").trim())
            .put("slot", getprop("ro.boot.slot_suffix").ifEmpty { getprop("ro.boot.slot") })
            .put("verified_boot", getprop("ro.boot.verifiedbootstate"))
            .put("selinux", shellNoRoot("getenforce 2>/dev/null || echo unknown").trim())
            .put("job", currentJobProgress())
            .put("detail", s.detail)
    }

    fun findSu(): String? {
        for (c in SU_CANDIDATES) {
            if (c == "su") {
                val pathEnv = System.getenv("PATH") ?: "/system/bin:/system/xbin:/sbin"
                for (dir in pathEnv.split(':')) {
                    val f = File(dir, "su")
                    if (f.isFile) return f.absolutePath
                }
            } else {
                val f = File(c)
                if (f.isFile) return f.absolutePath
            }
        }
        return null
    }

    private fun canExecId(suPath: String): Boolean {
        return try {
            val p = ProcessBuilder(suPath, "-c", "id").redirectErrorStream(true).start()
            if (!p.waitFor(4, TimeUnit.SECONDS)) {
                p.destroyForcibly()
                false
            } else {
                val out = p.inputStream.bufferedReader().readText()
                p.exitValue() == 0 && out.contains("uid=0")
            }
        } catch (_: Exception) {
            false
        }
    }

    fun listModules(): JSONArray {
        val arr = JSONArray()
        for (rootDir in listOf(KSU_MODULES, KSU_MODULE_UPDATE)) {
            if (!rootDir.isDirectory) continue
            rootDir.listFiles()?.forEach { dir ->
                if (!dir.isDirectory) return@forEach
                var name = dir.name; var version = ""; var author = ""; var description = ""
                val prop = File(dir, "module.prop")
                if (prop.isFile) prop.readLines().forEach { line ->
                    val i = line.indexOf('='); if (i <= 0) return@forEach
                    when (line.substring(0, i).trim()) {
                        "name" -> name = line.substring(i+1).trim()
                        "version" -> version = line.substring(i+1).trim()
                        "author" -> author = line.substring(i+1).trim()
                        "description" -> description = line.substring(i+1).trim()
                    }
                }
                arr.put(JSONObject().put("id", dir.name).put("name", name).put("version", version).put("author", author).put("description", description).put("enabled", !File(dir, "disable").exists()).put("path", dir.absolutePath))
            }
        }
        return arr
    }

    fun execRoot(cmd: String, timeoutSec: Long = 20L): JSONObject {
        val su = findSu() ?: return JSONObject().put("ok", false).put("error", "no_su_binary")
        return try {
            val p = ProcessBuilder(su, "-c", cmd).redirectErrorStream(true).start()
            if (!p.waitFor(timeoutSec, TimeUnit.SECONDS)) { p.destroyForcibly(); return JSONObject().put("ok", false).put("error", "timeout").put("su", su) }
            val out = p.inputStream.bufferedReader().readText()
            JSONObject().put("ok", p.exitValue()==0).put("exit_code", p.exitValue()).put("stdout", out.take(512_000)).put("su", su).put("via_ksu", su.contains("/ksu/"))
        } catch (ex: Exception) { JSONObject().put("ok", false).put("error", ex.message ?: "exec_failed").put("su", su) }
    }

    fun downloadAndInstallModule(url: String, moduleIdHint: String? = null, maxBytes: Long = 80L*1024*1024): JSONObject {
        resetProgress("ksu_module_install"); setProgress("validate", 2, "Validating URL")
        if (!url.startsWith("http://") && !url.startsWith("https://")) { setProgress("failed",100,"bad url"); return JSONObject().put("ok",false).put("error","invalid_url").put("job", currentJobProgress()) }
        if (!probe().available) { setProgress("failed",100,"no root"); return JSONObject().put("ok",false).put("error","ksu_or_root_unavailable").put("job", currentJobProgress()) }
        WORK_DIR.mkdirs()
        val dest = File(WORK_DIR, "module_${System.currentTimeMillis()}.zip")
        setProgress("download", 5, "Downloading"); val dl = downloadToFile(url, dest, maxBytes)
        if (!dl.optBoolean("ok")) { setProgress("failed",100,dl.optString("error")); return dl.put("job", currentJobProgress()) }
        setProgress("inspect", 55, "Inspecting zip")
        val moduleId = try { resolveModuleId(dest, moduleIdHint) } catch (ex: Exception) {
            setProgress("failed",100,ex.message ?: "bad zip"); return JSONObject().put("ok",false).put("error","invalid_module_zip").put("job", currentJobProgress())
        }
        setProgress("install", 70, "Installing $moduleId")
        val targetDir = "/data/adb/modules_update/$moduleId"
        val cmd = "mkdir -p '/data/adb/modules_update' && rm -rf '$targetDir' && mkdir -p '$targetDir' && cd '$targetDir' && unzip -o '${dest.absolutePath}' && rm -f disable remove update"
        val inst = execRoot(cmd, 60)
        if (!inst.optBoolean("ok")) { setProgress("failed",100,"install failed"); return JSONObject().put("ok",false).put("error","install_failed").put("stdout",inst.optString("stdout")).put("job", currentJobProgress()) }
        setProgress("complete",100,"Installed $moduleId (reboot may be required)")
        return JSONObject().put("ok",true).put("module_id",moduleId).put("path",targetDir).put("reboot_recommended",true).put("job", currentJobProgress())
    }

    fun downloadAndRunPayload(url: String, action: String = "exec", args: String = "", maxBytes: Long = 80L*1024*1024, timeoutSec: Long = 120L): JSONObject {
        resetProgress("ksu_payload_run"); setProgress("validate",2,"Validating")
        if (!url.startsWith("http://") && !url.startsWith("https://")) { setProgress("failed",100,"bad url"); return JSONObject().put("ok",false).put("error","invalid_url").put("job", currentJobProgress()) }
        WORK_DIR.mkdirs()
        val dest = File(WORK_DIR, "payload_${System.currentTimeMillis()}.bin")
        setProgress("download",5,"Downloading"); val dl = downloadToFile(url, dest, maxBytes)
        if (!dl.optBoolean("ok")) { setProgress("failed",100,dl.optString("error")); return dl.put("job", currentJobProgress()) }
        val runPath = "/data/local/tmp/platform_payload_${System.currentTimeMillis()}"
        execRoot("cp '${dest.absolutePath}' '$runPath' && chmod 755 '$runPath'", 15)
        if (action == "save_only") { setProgress("complete",100,"saved"); return JSONObject().put("ok",true).put("path",runPath).put("job", currentJobProgress()) }
        setProgress("exec",80,"Executing")
        var r = execRoot("$runPath $args", timeoutSec)
        if (!r.optBoolean("ok")) r = execRoot("sh '$runPath' $args", timeoutSec)
        setProgress(if (r.optBoolean("ok")) "complete" else "failed", 100, "done")
        return r.put("path", runPath).put("job", currentJobProgress())
    }

    private fun downloadToFile(url: String, dest: File, maxBytes: Long): JSONObject {
        return try {
            val conn = (URL(url).openConnection() as HttpURLConnection).apply { instanceFollowRedirects=true; connectTimeout=20000; readTimeout=120000; setRequestProperty("User-Agent","PlatformAgent-KSU/1.0") }
            conn.connect()
            if (conn.responseCode !in 200..299) return JSONObject().put("ok",false).put("error","http_${conn.responseCode}")
            val total = conn.contentLengthLong
            if (total > maxBytes) return JSONObject().put("ok",false).put("error","too_large")
            BufferedInputStream(conn.inputStream).use { input ->
                FileOutputStream(dest).use { out ->
                    val buf = ByteArray(65536); var readTotal=0L
                    while (true) {
                        val n = input.read(buf); if (n<0) break; readTotal += n
                        if (readTotal > maxBytes) { dest.delete(); return JSONObject().put("ok",false).put("error","too_large") }
                        out.write(buf,0,n)
                        if (total>0) setProgress("download", 5+((readTotal*45)/total).toInt(), "Downloaded $readTotal/$total")
                    }
                }
            }
            JSONObject().put("ok",true).put("path",dest.absolutePath).put("bytes",dest.length())
        } catch (ex: Exception) {
            JSONObject().put("ok",false).put("error",ex.message?:"download_exception")
        }
    }

    private fun resolveModuleId(zip: File, hint: String?): String {
        ZipFile(zip).use { zf ->
            val prop = zf.getEntry("module.prop") ?: zf.entries().asSequence().firstOrNull { it.name.endsWith("module.prop") } ?: throw IllegalArgumentException("module.prop missing")
            var id = hint
            zf.getInputStream(prop).bufferedReader().useLines { lines -> lines.forEach { if (it.startsWith("id=")) id = it.removePrefix("id=").trim() } }
            return id?.takeIf { it.matches(Regex("^[A-Za-z0-9._-]+$")) } ?: throw IllegalArgumentException("invalid module id")
        }
    }

    private fun getprop(key: String) = shellNoRoot("getprop ${key.replace(Regex("[^A-Za-z0-9._-]"),"")}").trim()
    private fun shellNoRoot(cmd: String): String = try {
        val p = ProcessBuilder("/system/bin/sh","-c",cmd).redirectErrorStream(true).start(); p.waitFor(3,TimeUnit.SECONDS); p.inputStream.bufferedReader().readText()
    } catch (_: Exception) { "" }
}
