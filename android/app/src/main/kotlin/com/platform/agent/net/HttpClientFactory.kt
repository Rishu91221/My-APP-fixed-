package com.platform.agent.net

import com.platform.agent.core.Const
import okhttp3.ConnectionPool
import okhttp3.OkHttpClient
import java.util.concurrent.TimeUnit

object HttpClientFactory {
    private val pool = ConnectionPool(8, 5, TimeUnit.MINUTES)

    private val client: OkHttpClient by lazy {
        OkHttpClient.Builder()
            .connectionPool(pool)
            .connectTimeout(Const.CONNECT_TIMEOUT_SEC, TimeUnit.SECONDS)
            .readTimeout(Const.READ_TIMEOUT_SEC, TimeUnit.SECONDS)
            .writeTimeout(Const.WRITE_TIMEOUT_SEC, TimeUnit.SECONDS)
            .retryOnConnectionFailure(true)
            .build()
    }

    fun sharedClient(): OkHttpClient = client
}
