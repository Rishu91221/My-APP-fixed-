package com.platform.agent

import android.Manifest
import android.content.pm.PackageManager
import android.os.Bundle
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import com.google.zxing.BinaryBitmap
import com.google.zxing.MultiFormatReader
import com.google.zxing.NotFoundException
import com.google.zxing.PlanarYUVLuminanceSource
import com.google.zxing.common.HybridBinarizer
import com.platform.agent.core.ConfigStore
import com.platform.agent.core.DeviceAuth
import com.platform.agent.core.Logx
import org.json.JSONObject
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

class QrProvisionActivity : AppCompatActivity() {
    private lateinit var previewView: PreviewView
    private lateinit var analysisExecutor: ExecutorService
    @Volatile private var done = false

    private val permissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) startCamera() else {
            toast("Camera permission is needed to scan the enrollment code")
            finish()
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        analysisExecutor = Executors.newSingleThreadExecutor()
        previewView = PreviewView(this)
        setContentView(previewView)
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
            startCamera()
        } else {
            permissionLauncher.launch(Manifest.permission.CAMERA)
        }
    }

    private fun startCamera() {
        val future = ProcessCameraProvider.getInstance(this)
        future.addListener({
            val provider = future.get()
            val preview = Preview.Builder().build().also { it.setSurfaceProvider(previewView.surfaceProvider) }
            val analysis = ImageAnalysis.Builder().setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST).build()
            analysis.setAnalyzer(analysisExecutor) { image ->
                try {
                    if (!done) decodeFrame(image)
                } finally {
                    image.close()
                }
            }
            provider.unbindAll()
            provider.bindToLifecycle(this, CameraSelector.DEFAULT_BACK_CAMERA, preview, analysis)
        }, ContextCompat.getMainExecutor(this))
    }

    private fun decodeFrame(image: ImageProxy) {
        val plane = image.planes[0]
        val buffer = plane.buffer
        val data = ByteArray(buffer.remaining())
        buffer.get(data)
        val source = PlanarYUVLuminanceSource(data, plane.rowStride, image.height, 0, 0, image.width, image.height, false)
        val text = try {
            MultiFormatReader().decode(BinaryBitmap(HybridBinarizer(source))).text
        } catch (_: NotFoundException) {
            return
        }
        if (done) return
        done = true
        runOnUiThread { onScanned(text) }
    }

    private fun onScanned(payload: String) {
        try {
            val json = JSONObject(payload)
            val deviceId = json.getString("device_id").lowercase()
            val hmacKeyHex = json.getString("hmac_key_hex")
            val pskHex = json.getString("x3dh_psk_hex")
            val operatorPubHex = json.getString("operator_pub_hex")
            require(UUID_REGEX.matches(deviceId)) { "device id is not a UUID" }
            require(hmacKeyHex.length == 64 && pskHex.length == 64 && operatorPubHex.length == 64) {
                "key material has the wrong length"
            }
            val serverUrl = json.getString("server_url").trim().trimEnd('/')
            require(serverUrl.startsWith("https://")) { "server_url must be https" }
            
            val pending = com.platform.agent.service.TaskQueueStore.drainAll(this)
            ConfigStore.setServerUrl(this, serverUrl)
            DeviceAuth.provision(this, deviceId, hmacKeyHex, pskHex, operatorPubHex)
            
            for (i in 0 until pending.length()) {
                pending.optJSONObject(i)?.let { com.platform.agent.service.TaskQueueStore.enqueue(this, it) }
            }
            toast("Device enrolled")
            setResult(RESULT_OK)
            finish()
        } catch (e: Exception) {
            // FIX: We now log the exact error instead of hiding it
            Logx.e("QrProvision", "Enrollment failed", e)
            done = false
            toast("Error: ${e.message ?: "Invalid QR"}")
        }
    }

    private fun toast(message: String) {
        Toast.makeText(this, message, Toast.LENGTH_SHORT).show()
    }

    override fun onDestroy() {
        super.onDestroy()
        analysisExecutor.shutdown()
    }

    companion object {
        private val UUID_REGEX = Regex("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")
    }
}
