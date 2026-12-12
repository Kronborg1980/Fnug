package dk.kronborg.fnug;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.BitmapFactory;
import android.os.Build;
import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.work.Constraints;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import java.util.concurrent.TimeUnit;
import org.json.JSONArray;
import org.json.JSONObject;

/** Henter Fnugs beskeder hvert kvarter og viser dem som Android-notifikationer. Opdaterer også widgetten. */
public class FnugWorker extends Worker {
    static final String CHANNEL = "fnug";

    public FnugWorker(@NonNull Context ctx, @NonNull WorkerParameters params) { super(ctx, params); }

    static void schedule(Context ctx) {
        Constraints c = new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build();
        PeriodicWorkRequest req = new PeriodicWorkRequest.Builder(FnugWorker.class, 15, TimeUnit.MINUTES).setConstraints(c).build();
        WorkManager.getInstance(ctx).enqueueUniquePeriodicWork("fnug-inbox", ExistingPeriodicWorkPolicy.KEEP, req);
    }

    @NonNull
    @Override
    public Result doWork() {
        Context ctx = getApplicationContext();
        try { check(ctx); } catch (Exception ignored) { }
        try { syncSteps(ctx); } catch (Exception ignored) { }
        try { FnugWidget.update(ctx); } catch (Exception ignored) { }
        return Result.success();
    }

    /** Skridt i baggrunden (hvis Health Connect tillader det) → widgetten og Fnug er opdateret, selvom appen er lukket */
    static void syncSteps(Context ctx) throws Exception {
        JSONObject h = HealthSync.todayBlocking(ctx);
        if (h == null || !h.has("steps")) return;
        SharedPreferences p = ctx.getSharedPreferences(FnugWidget.PREFS, 0);
        p.edit().putLong("steps", h.getLong("steps")).putString("stepsDate", h.getString("date")).apply();
        String url = p.getString("url", ""), token = p.getString("token", "");
        if (!url.isEmpty() && !url.equals("demo")) FnugWidget.http("POST", url.replaceAll("/+$", "") + "/health", "Bearer " + token, h.toString());
    }

    static void check(Context ctx) throws Exception {
        SharedPreferences p = ctx.getSharedPreferences(FnugWidget.PREFS, 0);
        String url = p.getString("url", ""), token = p.getString("token", "");
        if (url.isEmpty() || url.equals("demo")) return;
        long since = p.getLong("inboxSince", 0);
        boolean first = since == 0;
        JSONObject body = new JSONObject();
        body.put("since", since);
        String s = FnugWidget.http("POST", url.replaceAll("/+$", "") + "/inbox", "Bearer " + token, body.toString());
        if (s == null) return;
        JSONObject j = new JSONObject(s);
        JSONArray items = j.optJSONArray("items");
        long newest = since;
        if (items != null) {
            for (int i = 0; i < items.length(); i++) {
                JSONObject m = items.getJSONObject(i);
                newest = Math.max(newest, m.optLong("id"));
                // Første gang: vis kun det nyeste fra de sidste 30 min, så der ikke kommer en bunke gamle beskeder
                if (first && System.currentTimeMillis() - m.optLong("at") > 30 * 60000) continue;
                show(ctx, m);
            }
        }
        if (first && newest == 0) newest = j.optLong("now", System.currentTimeMillis());
        p.edit().putLong("inboxSince", newest).apply();
    }

    static void channel(Context ctx) {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Fnug", NotificationManager.IMPORTANCE_HIGH);
            ch.setDescription("Påmindelser, mails, aftaler, strøm og bil");
            ctx.getSystemService(NotificationManager.class).createNotificationChannel(ch);
        }
    }

    static PendingIntent openIntent(Context ctx, String hash, int code) {
        Intent i = new Intent(ctx, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        if (hash != null && !hash.isEmpty()) i.putExtra("hash", hash);
        return PendingIntent.getActivity(ctx, code, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    // Åbn en anden af Lasses apps (fx NeuroMatrix: neuromatrix://quick) – ellers falder vi tilbage til Fnug
    static PendingIntent targetIntent(Context ctx, String open, String hash, int code) {
        if (open != null && open.startsWith("neuromatrix://")) {
            Intent v = new Intent(Intent.ACTION_VIEW, android.net.Uri.parse(open))
                .setPackage("dk.kronborg.neuromatrix").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            if (v.resolveActivity(ctx.getPackageManager()) != null)
                return PendingIntent.getActivity(ctx, code, v, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        }
        return openIntent(ctx, hash, code);
    }

    static String hashOf(String url) {
        if (url == null) return "";
        int k = url.indexOf('#');
        return k >= 0 ? url.substring(k) : "";
    }

    static void show(Context ctx, JSONObject m) {
        if (Build.VERSION.SDK_INT >= 33 && ctx.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return;
        channel(ctx);
        String title = m.optString("title", "Fnug 🐹"), text = m.optString("body", "");
        String tag = m.optString("tag", "fnug");
        int id = tag.hashCode();
        String u = m.optString("url", ""), routine = u.contains("#rutine=") ? u.substring(u.indexOf("#rutine=") + 8) : "";
        WatchBridge.hop(ctx, title, text, tag.startsWith("cam") || tag.startsWith("news-break") ? "alert" : "happy", routine); // ⌚ Fnug hopper frem på uret
        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_fnug)
            .setLargeIcon(BitmapFactory.decodeResource(ctx.getResources(), R.drawable.fnug_normal))
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(text))
            .setColor(0xFFFFB38A)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(targetIntent(ctx, m.optString("open"), hashOf(m.optString("url")), id));
        JSONArray actions = m.optJSONArray("actions");
        if (actions != null) {
            for (int i = 0; i < Math.min(2, actions.length()); i++) {
                JSONObject a = actions.optJSONObject(i);
                if (a == null) continue;
                String target = "reply".equals(a.optString("action")) ? m.optString("replyUrl") : m.optString("url");
                b.addAction(0, a.optString("title", "Åbn"), "open".equals(a.optString("action")) ? targetIntent(ctx, m.optString("open"), hashOf(target), id + 1 + i) : openIntent(ctx, hashOf(target), id + 1 + i));
            }
        }
        // Svar Fnug med stemmen – også direkte fra Galaxy Watch
        b.addAction(FnugReply.action(ctx, title + (text.isEmpty() ? "" : ": " + text), id));
        NotificationManagerCompat.from(ctx).notify(tag, id, b.build());
    }
}
