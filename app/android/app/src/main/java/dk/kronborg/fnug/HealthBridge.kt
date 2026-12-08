package dk.kronborg.fnug

import android.content.Intent
import androidx.activity.result.ActivityResult
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.ActiveCaloriesBurnedRecord
import androidx.health.connect.client.records.DistanceRecord
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.RestingHeartRateRecord
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.request.AggregateRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import kotlin.math.roundToInt

/** Skridt, træning, kalorier og søvn fra Health Connect (fx fra Galaxy Watch via Samsung Health). Kun læsning. */
@CapacitorPlugin(name = "HealthBridge")
class HealthBridge : Plugin() {
    private val perms = setOf(
        HealthPermission.getReadPermission(StepsRecord::class),
        HealthPermission.getReadPermission(DistanceRecord::class),
        HealthPermission.getReadPermission(ActiveCaloriesBurnedRecord::class),
        HealthPermission.getReadPermission(ExerciseSessionRecord::class),
        HealthPermission.getReadPermission(SleepSessionRecord::class),
        HealthPermission.getReadPermission(RestingHeartRateRecord::class),
        HealthSync.BACKGROUND, // så widgetten kan opdatere skridt, selvom appen er lukket
    )

    private fun sdk() = HealthConnectClient.getSdkStatus(context)
    private fun client() = HealthConnectClient.getOrCreate(context)

    @PluginMethod
    fun status(call: PluginCall) {
        val s = sdk()
        if (s != HealthConnectClient.SDK_AVAILABLE) {
            call.resolve(JSObject().put("available", false).put("granted", 0)); return
        }
        CoroutineScope(Dispatchers.IO).launch {
            try {
                val g = client().permissionController.getGrantedPermissions()
                call.resolve(JSObject().put("available", true).put("granted", g.intersect(perms).size).put("total", perms.size))
            } catch (e: Exception) { call.reject(e.message ?: "fejl") }
        }
    }

    @PluginMethod
    fun connect(call: PluginCall) {
        if (sdk() != HealthConnectClient.SDK_AVAILABLE) { openStore(); call.resolve(JSObject().put("ok", false).put("install", true)); return }
        val intent = PermissionController.createRequestPermissionResultContract().createIntent(context, perms)
        startActivityForResult(call, intent, "permResult")
    }

    @ActivityCallback
    private fun permResult(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        CoroutineScope(Dispatchers.IO).launch {
            try {
                val g = client().permissionController.getGrantedPermissions()
                call.resolve(JSObject().put("ok", g.contains(HealthPermission.getReadPermission(StepsRecord::class))).put("granted", g.intersect(perms).size))
            } catch (e: Exception) { call.reject(e.message ?: "fejl") }
        }
    }

    @PluginMethod
    fun today(call: PluginCall) {
        if (sdk() != HealthConnectClient.SDK_AVAILABLE) { call.reject("Health Connect mangler"); return }
        CoroutineScope(Dispatchers.IO).launch {
            try {
                val hc = client()
                val g = hc.permissionController.getGrantedPermissions()
                fun has(p: String) = p in g
                val zone = ZoneId.systemDefault()
                val date = LocalDate.now(zone)
                val start = date.atStartOfDay(zone).toInstant()
                val now = Instant.now()
                val o = JSObject().put("date", date.toString())
                val metrics = mutableSetOf<androidx.health.connect.client.aggregate.AggregateMetric<*>>()
                if (has(HealthPermission.getReadPermission(StepsRecord::class))) metrics += StepsRecord.COUNT_TOTAL
                if (has(HealthPermission.getReadPermission(DistanceRecord::class))) metrics += DistanceRecord.DISTANCE_TOTAL
                if (has(HealthPermission.getReadPermission(ActiveCaloriesBurnedRecord::class))) metrics += ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL
                if (has(HealthPermission.getReadPermission(RestingHeartRateRecord::class))) metrics += RestingHeartRateRecord.BPM_AVG
                if (metrics.isNotEmpty()) {
                    val a = hc.aggregate(AggregateRequest(metrics, TimeRangeFilter.between(start, now)))
                    a[StepsRecord.COUNT_TOTAL]?.let { o.put("steps", it) }
                    a[DistanceRecord.DISTANCE_TOTAL]?.let { o.put("km", (it.inKilometers * 10).roundToInt() / 10.0) }
                    a[ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL]?.let { o.put("activeKcal", it.inKilocalories.roundToInt()) }
                    a[RestingHeartRateRecord.BPM_AVG]?.let { o.put("hrRest", it) }
                }
                if (has(HealthPermission.getReadPermission(StepsRecord::class))) {
                    try {
                        val src = HealthSync.sources(context, hc, start, now)
                        val arr = JSArray()
                        for (i in 0 until src.length()) arr.put(JSObject(src.getJSONObject(i).toString()))
                        o.put("sources", arr)
                    } catch (e: Exception) { }
                }
                o.put("background", has(HealthSync.BACKGROUND))
                if (has(HealthPermission.getReadPermission(ExerciseSessionRecord::class))) {
                    val ex = hc.readRecords(ReadRecordsRequest(ExerciseSessionRecord::class, TimeRangeFilter.between(start, now))).records
                    val arr = JSArray()
                    ex.forEach { e ->
                        arr.put(JSObject().put("title", e.title ?: "").put("type", e.exerciseType)
                            .put("min", Duration.between(e.startTime, e.endTime).toMinutes())
                            .put("start", e.startTime.atZone(zone).toLocalTime().toString().take(5)))
                    }
                    o.put("exercise", arr)
                }
                if (has(HealthPermission.getReadPermission(SleepSessionRecord::class))) {
                    val sFrom = date.minusDays(1).atTime(16, 0).atZone(zone).toInstant()
                    val ss = hc.readRecords(ReadRecordsRequest(SleepSessionRecord::class, TimeRangeFilter.between(sFrom, now))).records
                    val min = ss.sumOf { Duration.between(it.startTime, it.endTime).toMinutes() }
                    if (min > 0) o.put("sleepMin", min)
                }
                // Gem til widgetten
                o.optLong("steps", -1).takeIf { it >= 0 }?.let {
                    context.getSharedPreferences(FnugWidget.PREFS, 0).edit()
                        .putLong("steps", it).putString("stepsDate", date.toString()).apply()
                }
                call.resolve(o)
            } catch (e: Exception) { call.reject(e.message ?: "fejl") }
        }
    }

    @PluginMethod
    fun openSettings(call: PluginCall) {
        try {
            val i = Intent(HealthConnectClient.ACTION_HEALTH_CONNECT_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(i)
        } catch (e: Exception) { openStore() }
        call.resolve()
    }

    private fun openStore() {
        try {
            context.startActivity(Intent(Intent.ACTION_VIEW, android.net.Uri.parse("market://details?id=com.google.android.apps.healthdata")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (_: Exception) { }
    }
}
