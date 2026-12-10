package com.platform.agent.ui.data

import android.content.Context
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Index
import androidx.room.Insert
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.Upsert
import kotlinx.coroutines.flow.Flow

@Entity(tableName = "monitor_snapshots", indices = [Index("timestampMs")])
data class MonitorSnapshotEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val timestampMs: Long,
    val cpuPercent: Float?,
    val ramUsedPercent: Float?,
    val batteryPercent: Int?,
    val batteryTempC: Float?,
    val storageUsedPercent: Float?,
    val thermalStatus: Int?,
    val netRxBps: Long?,
    val netTxBps: Long?,
    val appRxBps: Long?,
    val appTxBps: Long?,
    val appMemoryBytes: Long?,
)

@Entity(tableName = "monitor_alerts", indices = [Index("timestampMs")])
data class MonitorAlertEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val timestampMs: Long,
    val severity: String,      // WARNING or CRITICAL
    val metric: String,
    val message: String,
    val recommendation: String,
)

/** Monitoring preferences, such as whether a health summary may be shared. */
@Entity(tableName = "monitor_preferences")
data class MonitorPreferenceEntity(
    @PrimaryKey val key: String,
    val value: String,
)

@Dao
interface MonitorDao {

    @Insert
    suspend fun insertSnapshot(snapshot: MonitorSnapshotEntity)

    @Query("SELECT * FROM monitor_snapshots WHERE timestampMs >= :since ORDER BY timestampMs ASC")
    fun snapshotsSince(since: Long): Flow<List<MonitorSnapshotEntity>>

    @Query("DELETE FROM monitor_snapshots WHERE timestampMs < :before")
    suspend fun pruneSnapshots(before: Long): Int

    @Insert
    suspend fun insertAlert(alert: MonitorAlertEntity)

    @Query("SELECT * FROM monitor_alerts ORDER BY timestampMs DESC LIMIT :limit")
    fun recentAlerts(limit: Int): Flow<List<MonitorAlertEntity>>

    @Query("DELETE FROM monitor_alerts WHERE timestampMs < :before")
    suspend fun pruneAlerts(before: Long): Int

    @Upsert
    suspend fun setPreference(preference: MonitorPreferenceEntity)

    @Query("SELECT value FROM monitor_preferences WHERE key = :key")
    suspend fun preference(key: String): String?
}

/** Schema version 1. Add a Migration for every change once a release has shipped. */
@Database(
    entities = [
        MonitorSnapshotEntity::class,
        MonitorAlertEntity::class,
        MonitorPreferenceEntity::class,
    ],
    version = 1,
    exportSchema = false,
)
abstract class MonitorDatabase : RoomDatabase() {

    abstract fun monitorDao(): MonitorDao

    companion object {
        @Volatile
        private var instance: MonitorDatabase? = null

        fun get(context: Context): MonitorDatabase =
            instance ?: synchronized(this) {
                instance ?: Room.databaseBuilder(
                    context.applicationContext,
                    MonitorDatabase::class.java,
                    "monitor.db",
                ).build().also { instance = it }
            }
    }
}
