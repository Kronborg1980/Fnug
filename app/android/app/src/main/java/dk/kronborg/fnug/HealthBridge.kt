package dk.kronborg.fnug

import android.content.Intent
import androidx.activity.result.ActivityResult
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.ActiveCaloriesBurnedRecord
import androidx.health.connect.client.records.DistanceRecord
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.HeartRateRecord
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
        HealthPermission.getReadPermission(HeartRateRecord::class),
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
                        o.optLong("steps", -1).takeIf { it >= 0 }?.let { o.put("steps", HealthSync.bestSteps(it, src)) }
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
                    // Nattens søvn: sessioner der slutter i dag (fra i går kl. 16)
                    val sFrom = date.minusDays(1).atTime(16, 0).atZone(zone).toInstant()
                    val ss = hc.readRecords(ReadRecordsRequest(SleepSessionRecord::class, TimeRangeFilter.between(sFrom, now))).records
                    val min = ss.sumOf { Duration.between(it.startTime, it.endTime).toMinutes() }
                    if (min > 0) {
                        o.put("sleepMin", min)
                        val main = ss.maxByOrNull { Duration.between(it.startTime, it.endTime) }!!
                        val st = mutableMapOf<Int, Long>()
                        ss.forEach { s -> s.stages.forEach { g -> st.merge(g.stage, Duration.between(g.startTime, g.endTime).toMinutes(), Long::plus) } }
                        o.put("sleep", JSObject()
                            .put("start", main.startTime.atZone(zone).toLocalTime().toString().take(5))
                            .put("end", main.endTime.atZone(zone).toLocalTime().toString().take(5))
                            .put("deep", st[SleepSessionRecord.STAGE_TYPE_DEEP] ?: 0)
                            .put("rem", st[SleepSessionRecord.STAGE_TYPE_REM] ?: 0)
                            .put("light", (st[SleepSessionRecord.STAGE_TYPE_LIGHT] ?: 0) + (st[SleepSessionRecord.STAGE_TYPE_SLEEPING] ?: 0))
                            .put("awake", (st[SleepSessionRecord.STAGE_TYPE_AWAKE] ?: 0) + (st[SleepSessionRecord.STAGE_TYPE_AWAKE_IN_BED] ?: 0)))
                    }
                }
                if (has(HealthPermission.getReadPermission(HeartRateRecord::class))) {
                    try {
                        val a = hc.aggregate(AggregateRequest(setOf(HeartRateRecord.BPM_AVG, HeartRateRecord.BPM_MIN, HeartRateRecord.BPM_MAX), TimeRangeFilter.between(start, now)))
                        val hr = JSObject()
                        a[HeartRateRecord.BPM_AVG]?.let { hr.put("avg", it) }
                        a[HeartRateRecord.BPM_MIN]?.let { hr.put("min", it) }
                        a[HeartRateRecord.BPM_MAX]?.let { hr.put("max", it) }
                        // Seneste måling (de sidste 3 timer)
                        val recent = hc.readRecords(ReadRecordsRequest(HeartRateRecord::class, TimeRangeFilter.between(now.minus(Duration.ofHours(3)), now), ascendingOrder = false, pageSize = 5)).records
                        recent.flatMap { it.samples }.maxByOrNull { it.time }?.let {
                            hr.put("latest", it.beatsPerMinute).put("latestAt", it.time.atZone(zone).toLocalTime().toString().take(5))
                        }
                        if (hr.length() > 0) o.put("hr", hr)
                    } catch (e: Exception) { o.put("hrErr", e.message ?: e.javaClass.simpleName) }
                }
                o.put("missing", perms.size - g.intersect(perms).size)
                // Gem til widgetten
                o.optLong("steps", -1).takeIf { it >= 0 }?.let {
                    context.getSharedPreferences(FnugWidget.PREFS, 0).edit()
                        .putLong("steps", it).putString("stepsDate", date.toString()).apply()
                }
                call.resolve(o)
            } catch (e: Exception) { call.reject(e.message ?: "fejl") }
        }
    }

    /** Fejlfinding: hvad ligger der faktisk i Health Connect de sidste 7 dage, og fra hvilken app? */
    @PluginMethod
    fun probe(call: PluginCall) {
        if (sdk() != HealthConnectClient.SDK_AVAILABLE) { call.resolve(JSObject().put("available", false)); return }
        CoroutineScope(Dispatchers.IO).launch {
            val o = JSObject().put("available", true)
            val hc = client()
            val now = Instant.now()
            val from = now.minus(Duration.ofDays(7))
            val zone = ZoneId.systemDefault()
            fun fmt(t: Instant) = t.atZone(zone).let { "%02d/%02d %02d:%02d".format(it.dayOfMonth, it.monthValue, it.hour, it.minute) }
            try {
                val g = hc.permissionController.getGrantedPermissions()
                o.put("canHr", HealthPermission.getReadPermission(HeartRateRecord::class) in g)
                o.put("canSleep", HealthPermission.getReadPermission(SleepSessionRecord::class) in g)
            } catch (e: Exception) { o.put("permErr", e.message) }
            try {
                val r = hc.readRecords(ReadRecordsRequest(HeartRateRecord::class, TimeRangeFilter.between(from, now), ascendingOrder = false, pageSize = 500)).records
                val by = JSObject(); r.groupBy { it.metadata.dataOrigin.packageName }.forEach { (k, v) -> by.put(k, v.size) }
                o.put("hr7", r.size).put("hrBy", by)
                r.firstOrNull()?.let { o.put("hrLast", fmt(it.endTime)) }
            } catch (e: Exception) { o.put("hrErr", e.message ?: e.javaClass.simpleName) }
            try {
                val r = hc.readRecords(ReadRecordsRequest(SleepSessionRecord::class, TimeRangeFilter.between(now.minus(Duration.ofDays(14)), now), ascendingOrder = false, pageSize = 50)).records
                val by = JSObject(); r.groupBy { it.metadata.dataOrigin.packageName }.forEach { (k, v) -> by.put(k, v.size) }
                o.put("sleep14", r.size).put("sleepBy", by)
                r.firstOrNull()?.let { o.put("sleepLast", fmt(it.endTime)) }
            } catch (e: Exception) { o.put("sleepErr", e.message ?: e.javaClass.simpleName) }
            o.put("shealth", try { context.packageManager.getPackageInfo("com.sec.android.app.shealth", 0); true } catch (e: Exception) { false })
            call.resolve(o)
        }
    }

    /** Åbn Health Connect-adgangen for en bestemt app (fx Samsung Health), så den kan få lov at SKRIVE puls og søvn */
    @PluginMethod
    fun openAppPerms(call: PluginCall) {
        val pkg = call.getString("pkg", "com.sec.android.app.shealth")
        val tries = listOf(
            Intent("android.health.connect.action.MANAGE_HEALTH_PERMISSIONS").putExtra(Intent.EXTRA_PACKAGE_NAME, pkg),
            Intent("androidx.health.ACTION_MANAGE_HEALTH_PERMISSIONS").putExtra(Intent.EXTRA_PACKAGE_NAME, pkg),
            Intent(HealthConnectClient.ACTION_HEALTH_CONNECT_SETTINGS),
        )
        for (i in tries) {
            try { context.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); call.resolve(JSObject().put("ok", true)); return } catch (_: Exception) { }
        }
        call.resolve(JSObject().put("ok", false))
    }

    /** Åbn Samsung Health – den synkroniserer til Health Connect, når den åbnes */
    @PluginMethod
    fun openSamsungHealth(call: PluginCall) {
        val i = context.packageManager.getLaunchIntentForPackage("com.sec.android.app.shealth")
        if (i != null) { context.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); call.resolve(JSObject().put("ok", true)) }
        else call.resolve(JSObject().put("ok", false))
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
