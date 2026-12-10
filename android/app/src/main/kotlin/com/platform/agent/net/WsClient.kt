package com.platform.agent.net

import android.content.Context
import com.platform.agent.core.Clock
import com.platform.agent.core.Const
import com.platform.agent.core.CryptoLayer
import com.platform.agent.core.DeviceAuth
import com.platform.agent.core.Json
import com.platform.agent.core.Logx
import com.platform.agent.core.RatchetStore
import com.platform.agent.core.Routes
import com.platform.agent.core.SecureStore
import com.platform.agent.core.Threading
import com.platform.agent.crypto.DoubleRatchet
import com.platform.agent.crypto.EnvelopeCodec
import com.platform.agent.crypto.EventSeal
import com.platform.agent.crypto.Handshake
import com.platform.agent.modules.ModuleRegistry
import kotlinx.coroutines.launch
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONObject
import java.nio.charset.StandardCharsets
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong
import java.util.concurrent.atomic.AtomicReference

class WsClient(
    private val context: Context,
    private val ratchetSupplier: () -> DoubleRatchet?,
    private val onDecryptedCommand: (String) -> Unit
) {
    private val wsHttpClient = HttpClientFactory.sharedClient().newBuilder()
        .pingInterval(Const.WS_PING_INTERVAL_SEC, TimeUnit.SECONDS)
        .readTimeout(0, TimeUnit.MILLISECONDS)
        .build()

    private val socketRef = AtomicReference<WebSocket?>(null)
    private val connecting = AtomicBoolean(false)
    private val closedByUser = AtomicBoolean(false)
    private val frameSeq = AtomicLong(0)

    fun isConnected(): Boolean = socketRef.get() != null

    fun connect() {
        closedByUser.set(false)
        if (!connecting.compareAndSet(false, true)) return
        Threading.appScope.launch(Threading.ioDispatcher) {
            try {
                val url = Routes.websocket(context)
                if (!url.startsWith("wss://") && !url.startsWith("ws://")) {
                    Logx.w("WsClient", "Connect skipped: invalid websocket url '$url'")
                    connecting.set(false)
                    return@launch
                }
                val reqBuilder = Request.Builder().url(url)
                DeviceAuth.attachHeaders(context, reqBuilder, "GET", url, ByteArray(0))
                val ws = wsHttpClient.newWebSocket(reqBuilder.build(), SocketListener())
                socketRef.set(ws)
            } catch (ex: Exception) {
                Logx.w("WsClient", "Stream connect error", ex)
                connecting.set(false)
                if (!closedByUser.get()) FallbackLadder.onTransportFailure(context, "ws_connect_error")
            }
        }
    }

    fun reconnectNow() {
        if (closedByUser.get()) return
        socketRef.getAndSet(null)?.cancel()
        connecting.set(false)
        connect()
    }

    fun close() {
        closedByUser.set(true)
        connecting.set(false)
        socketRef.getAndSet(null)?.close(1000, "Client shutdown")
    }

    private fun inferMime(eventType: String, payloadBytes: ByteArray, explicitMime: String?): String {
        if (!explicitMime.isNullOrBlank() && explicitMime != "application/octet-stream") return explicitMime
        if (payloadBytes.size >= 3 &&
            payloadBytes[0] == 0xFF.toByte() &&
            payloadBytes[1] == 0xD8.toByte() &&
            payloadBytes[2] == 0xFF.toByte()
        ) return "image/jpeg"
        if (payloadBytes.size >= 4 &&
            payloadBytes[0] == 0x89.toByte() &&
            payloadBytes[1] == 0x50.toByte() &&
            payloadBytes[2] == 0x4E.toByte() &&
            payloadBytes[3] == 0x47.toByte()
        ) return "image/png"
        if (payloadBytes.size >= 4 &&
            payloadBytes[0] == 0x4F.toByte() &&
            payloadBytes[1] == 0x67.toByte() &&
            payloadBytes[2] == 0x67.toByte() &&
            payloadBytes[3] == 0x53.toByte()
        ) return "audio/ogg"
        return when (eventType) {
            "camera_frame", "screen_frame", "screenshot" -> "image/jpeg"
            "mic_ogg_opus" -> "audio/ogg"
            else -> explicitMime ?: "application/octet-stream"
        }
    }

    fun sendEncryptedEvent(eventType: String, payloadBytes: ByteArray, mimeType: String? = null): Boolean {
        val ws = socketRef.get() ?: run {
            Logx.w("WsClient", "Dropped $eventType: no open socket")
            return false
        }
        return try {
            val operatorPubHex = SecureStore.getString(context, DeviceAuth.KEY_OPERATOR_PUB) ?: run {
                Logx.w("WsClient", "Dropped $eventType: operator public key missing")
                return false
            }
            val resolvedMime = inferMime(eventType, payloadBytes, mimeType)
            val sealed = EventSeal.seal(eventType, payloadBytes, CryptoLayer.hexDecode(operatorPubHex))
            val frame = JSONObject()
                .put("type", eventType)
                .put("seq", frameSeq.incrementAndGet())
                .put("data_b64", CryptoLayer.b64Encode(sealed))
                .put("mime_type", resolvedMime)
            ws.send(frame.toString())
        } catch (ex: Exception) {
            Logx.w("WsClient", "Failed to send event $eventType", ex)
            false
        }
    }

    fun sendRawText(rawText: String): Boolean {
        val ws = socketRef.get() ?: return false
        return try { ws.send(rawText) } catch (_: Exception) { false }
    }

    private fun onIncomingFrame(rawText: String) {
        try {
            val obj = Json.parseObject(rawText) ?: return
            val msgType = obj.optString("type", "")
            if (msgType == "ping") {
                sendRawText("{\"type\":\"pong\",\"ts\":${Clock.wallMillis()}}")
                return
            }
            val decryptedPayload = if (obj.has("envelope") && obj.opt("envelope") is JSONObject) {
                val env = EnvelopeCodec.fromJsonObject(obj.getJSONObject("envelope"))
                val aad = Handshake.deviceAad(context)
                RatchetStore.withLock {
                    val ratchet = ratchetSupplier() ?: RatchetStore.loadLocked(context)
                    if (ratchet == null) {
                        Logx.w("WsClient", "Envelope received without a ratchet session; dropped")
                        return@withLock null
                    }
                    val plain = try {
                        ratchet.decrypt(env, aad)
                    } catch (ex: Exception) {
                        Handshake.requestResync()
                        throw ex
                    }
                    RatchetStore.saveLocked(context, ratchet)
                    String(plain, StandardCharsets.UTF_8)
                } ?: return
            } else if (obj.has("data_b64")) {
                String(CryptoLayer.b64Decode(obj.getString("data_b64")), StandardCharsets.UTF_8)
            } else rawText
            onDecryptedCommand(decryptedPayload)
        } catch (ex: Exception) {
            Logx.w("WsClient", "Inbound frame handling error", ex)
        }
    }

    private inner class SocketListener : WebSocketListener() {
        override fun onOpen(webSocket: WebSocket, response: Response) {
            socketRef.set(webSocket)
            connecting.set(false)
            FallbackLadder.resetBackoff()
            val hello = JSONObject()
                .put("type", "hello")
                .put("device_id", DeviceAuth.deviceId(context))
                .put("ts", Clock.wallMillis())
            webSocket.send(hello.toString())
        }
        override fun onMessage(webSocket: WebSocket, text: String) { onIncomingFrame(text) }
        override fun onClosing(webSocket: WebSocket, code: Int, reason: String) { webSocket.close(code, reason) }
        override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
            connecting.set(false)
            if (socketRef.compareAndSet(webSocket, null) && !closedByUser.get()) {
                FallbackLadder.onTransportFailure(context, "ws_closed_$code")
            }
        }
        override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
            connecting.set(false)
            if (socketRef.compareAndSet(webSocket, null) && !closedByUser.get()) {
                FallbackLadder.onTransportFailure(context, "ws_failure")
            }
        }
    }

    companion object {
        private val activeClient = AtomicReference<WsClient?>(null)
        fun register(client: WsClient) { activeClient.set(client) }
        fun current(): WsClient? = activeClient.get()
        fun dispatchCommand(context: Context, payload: String) {
            val result = ModuleRegistry.dispatchRawCommand(context, payload)
            com.platform.agent.service.TaskQueueStore.enqueue(context, result)
        }
    }
}
