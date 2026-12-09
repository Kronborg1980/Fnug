package dk.kronborg.fnug

import android.content.Context
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.ActiveCaloriesBurnedRecord
import androidx.health.connect.client.records.DistanceRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.request.AggregateRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import kotlin.math.roundToInt

/** Fælles læsning af skridt (bruges af appen og af baggrundsjobbet, så widgetten holdes opdateret). Kun læsning. */
object HealthSync {
    const val BACKGROUND = "android.permission.health.READ_HEALTH_DATA_IN_BACKGROUND"

    /** Skridt pr. kilde i dag (fx Samsung Health vs. telefonens egen tæller) – så man kan se, hvis den forkerte prioriteres */
    suspend fun sources(ctx: Context, hc: HealthConnectClient, start: Instant, end: Instant): JSONArray {
        val byPkg = mutableMapOf<String, Long>()
        var token: String? = null
        var pages = 0
        do {
            val r = hc.readRecords(ReadRecordsRequest(StepsRecord::class, TimeRangeFilter.between(start, end), pageSize = 1000, pageToken = token))
            r.records.forEach { byPkg.merge(it.metadata.dataOrigin.packageName, it.count, Long::plus) }
            token = r.pageToken
            pages++
        } while (token != null && pages < 10)
        val arr = JSONArray()
        byPkg.entries.sortedByDescending { it.value }.forEach { (pkg, steps) ->
            val label = try { ctx.packageManager.getApplicationLabel(ctx.packageManager.getApplicationInfo(pkg, 0)).toString() } catch (e: Exception) { pkg }
            arr.put(JSONObject().put("pkg", pkg).put("name", label).put("steps", steps))
        }
        return arr
    }

    /** Ur + telefon tæller de samme skridt. Er summen tydeligt højere end den bedste enkeltkilde, er det dobbelttælling → brug den bedste kilde. */
    @JvmStatic
    fun bestSteps(agg: Long, src: JSONArray): Long {
        if (src.length() < 2) return agg
        var best = 0L
        for (i in 0 until src.length()) best = maxOf(best, src.getJSONObject(i).optLong("steps", 0))
        return if (best > 0 && agg > best * 1.2) best else agg
    }

    /** Til baggrundsjobbet: læs dagens skridt (kræver baggrunds-tilladelse fra Health Connect). Returnerer null hvis ikke muligt. */
    @JvmStatic
    fun todayBlocking(ctx: Context): JSONObject? = runBlocking {
        try {
            if (HealthConnectClient.getSdkStatus(ctx) != HealthConnectClient.SDK_AVAILABLE) return@runBlocking null
            val hc = HealthConnectClient.getOrCreate(ctx)
            val g = hc.permissionController.getGrantedPermissions()
            if (BACKGROUND !in g || HealthPermission.getReadPermission(StepsRecord::class) !in g) return@runBlocking null
            val zone = ZoneId.systemDefault()
            val date = LocalDate.now(zone)
            val start = date.atStartOfDay(zone).toInstant()
            val now = Instant.now()
            val metrics = mutableSetOf<androidx.health.connect.client.aggregate.AggregateMetric<*>>(StepsRecord.COUNT_TOTAL)
            if (HealthPermission.getReadPermission(DistanceRecord::class) in g) metrics += DistanceRecord.DISTANCE_TOTAL
            if (HealthPermission.getReadPermission(ActiveCaloriesBurnedRecord::class) in g) metrics += ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL
            val a = hc.aggregate(AggregateRequest(metrics, TimeRangeFilter.between(start, now)))
            val o = JSONObject().put("date", date.toString()).put("partial", true)
            a[StepsRecord.COUNT_TOTAL]?.let { o.put("steps", it) }
            try { val src = sources(ctx, hc, start, now); if (o.has("steps")) o.put("steps", bestSteps(o.getLong("steps"), src)) } catch (_: Exception) { }
            a[DistanceRecord.DISTANCE_TOTAL]?.let { o.put("km", (it.inKilometers * 10).roundToInt() / 10.0) }
            a[ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL]?.let { o.put("activeKcal", it.inKilocalories.roundToInt()) }
            o
        } catch (e: Exception) { null }
    }
}
