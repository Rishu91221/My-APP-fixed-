package com.platform.agent.net

import android.content.Context
import com.platform.agent.core.Clock
import com.platform.agent.core.Const
import com.platform.agent.core.CryptoLayer
import com.platform.agent.core.DeviceAuth
import com.platform.agent.core.Logx
import com.platform.agent.core.Routes
import com.platform.agent.crypto.ArtifactCipher
import org.json.JSONObject
import java.io.File
import java.io.FileInputStream
import java.util.UUID

object ChunkedUploader {
    /** Files at or below this size upload as a single object (total_chunks = 1). */
    private const val SINGLE_OBJECT_MAX_BYTES = 1 * 1024 * 1024

    fun uploadFile(
        context: Context,
        file: File,
        mimeType: String,
        chunkSize: Int = Const.DEFAULT_CHUNK_SIZE_BYTES
    ): JSONObject {
        if (!file.exists() || !file.isFile) {
            return JSONObject().put("ok", false).put("error", "file_not_found").put("path", file.absolutePath)
        }

        val totalBytes = file.length()
        val single = totalBytes <= SINGLE_OBJECT_MAX_BYTES
        val safeChunkSize = if (single) {
            totalBytes.coerceAtLeast(1L).toInt()
        } else {
            chunkSize.coerceIn(1024, Const.MAX_CHUNK_SIZE_BYTES)
        }
        val totalChunks = ((totalBytes + safeChunkSize - 1) / safeChunkSize).coerceAtLeast(1L).toInt()
        val fileSha256 = ArtifactCipher.sha256File(file)
        val transferId = UUID.randomUUID().toString()

        return try {
            FileInputStream(file).use { input ->
                val buffer = ByteArray(safeChunkSize)
                var chunkIndex = 0
                var uploadedBytes = 0L

                while (true) {
                    val read = input.read(buffer)
                    if (read <= 0) break
                    val actualSlice = if (read == buffer.size) buffer else buffer.copyOf(read)
                    val chunkPayload = JSONObject()
                        .put("transfer_id", transferId)
                        .put("device_id", DeviceAuth.deviceId(context))
                        .put("file_name", file.name)
                        .put("file_sha256", fileSha256)
                        .put("total_bytes", totalBytes)
                        .put("chunk_index", chunkIndex)
                        .put("total_chunks", totalChunks)
                        .put("data_b64", CryptoLayer.b64Encode(actualSlice))
                        .put("mime_type", mimeType)
                        .put("filename", file.name)
                        .put("ts", Clock.wallMillis())

                    val resp = HttpClient.postJson(context, Routes.chunkUpload(context), chunkPayload.toString())
                    if (resp == null) {
                        Logx.w("ChunkedUploader", "Chunk $chunkIndex/$totalChunks failed for ${file.name}")
                        return JSONObject()
                            .put("ok", false)
                            .put("error", "chunk_upload_failed")
                            .put("transfer_id", transferId)
                            .put("failed_chunk", chunkIndex)
                    }
                    uploadedBytes += read
                    chunkIndex += 1
                }

                JSONObject()
                    .put("ok", true)
                    .put("transfer_id", transferId)
                    .put("file_name", file.name)
                    .put("sha256", fileSha256)
                    .put("bytes_uploaded", uploadedBytes)
                    .put("chunks_sent", chunkIndex)
                    .put("single_object", single)
            }
        } catch (ex: Exception) {
            Logx.e("ChunkedUploader", "Upload error for ${file.absolutePath}", ex)
            JSONObject().put("ok", false).put("error", ex.message ?: "upload_exception")
        }
    }
}
