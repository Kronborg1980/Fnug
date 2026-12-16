package dk.kronborg.fnug;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import java.util.Calendar;
import org.json.JSONObject;

/**
 * 📷 Kamera-vagt. Play Protect blokerer apps uden for Play Butik, der læser notifikationer,
 * så MacroDroid (fra Play Butik) læser Eufy/Aqara-beskeden og sender den hertil som en intent
 * med en hemmelig nøgle. Fnug viser beskeden med det samme (evt. kun om natten) og logger teksten.
 */
public class CamWatch {
    static final String PREFS = "fnug.cam";
    static final String CHANNEL = "fnug-cam";

    static String key(Context ctx) {
        SharedPreferences p = ctx.getSharedPreferences(PREFS, 0);
        String k = p.getString("key", "");
        if (k.isEmpty()) {
            java.security.SecureRandom r = new java.security.SecureRandom();
            StringBuilder sb = new StringBuilder();
            String a = "abcdefghjkmnpqrstuvwxyz23456789";
            for (int i = 0; i < 10; i++) sb.append(a.charAt(r.nextInt(a.length())));
            k = sb.toString();
            p.edit().putString("key", k).apply();
        }
        return k;
    }

    static String camApp(String s) {
        if (s == null) return "Kamera";
        String p = s.toLowerCase();
        if (p.contains("oceanwing") || p.contains("eufy")) return "Eufy";
        if (p.contains("lumiunited") || p.contains("aqara")) return "Aqara";
        return "Kamera";
    }

    // "off" | "always" | "night" (22–07)
    static boolean shouldAlert(String mode, int hour) {
        if ("always".equals(mode)) return true;
        if ("night".equals(mode)) return hour >= 22 || hour < 7;
        return false;
    }

    // Alt fra kamera-apps giver besked – undtagen drift/reklame (batteri, offline, opdatering …)
    static boolean looksLikeMotion(String t) {
        String s = t.toLowerCase().trim();
        if (s.isEmpty()) return false;
        return !s.matches("(?s).*(batteri|battery|offline|online igen|back online|opdater|update|firmware|wi-?fi|lav strøm|low power|forbindelse|disconnect|lagerplads|storage|sd-kort|sd card|abonnement|subscription|tilbud|offer|sale|rabat|black friday|log ind|login|adgangskode|password).*");
    }

    public static class Receiver extends BroadcastReceiver {
        @Override
        public void onReceive(Context c, Intent in) {
            Context ctx = c.getApplicationContext();
            String k = in.getStringExtra("k");
            if (k == null || !java.security.MessageDigest.isEqual(k.getBytes(java.nio.charset.StandardCharsets.UTF_8), key(ctx).getBytes(java.nio.charset.StandardCharsets.UTF_8))) return; // forkert/manglende nøgle → ignorér
            String app = camApp(in.getStringExtra("app"));
            String title = String.valueOf(in.getStringExtra("title") == null ? "" : in.getStringExtra("title")).trim();
            String text = String.valueOf(in.getStringExtra("text") == null ? "" : in.getStringExtra("text")).trim();
            if (title.startsWith("[") && title.endsWith("]")) title = ""; // MacroDroid-tekst der ikke blev udfyldt
            ctx.getSharedPreferences(PREFS, 0).edit().putLong("lastAny", System.currentTimeMillis()).apply();
            if (!looksLikeMotion(title + " " + text)) return;
            handle(ctx, app, title, text);
        }
    }

    static void handle(Context ctx, String app, String title, String text) {
        SharedPreferences p = ctx.getSharedPreferences(PREFS, 0);
        String mode = p.getString("mode", "always");
        long now = System.currentTimeMillis();
        p.edit().putLong("lastAny", now).apply();
        // Højst én Fnug-besked pr. kamera hvert 2. minut
        String ck = "last:" + app + ":" + title;
        if (now - p.getLong(ck, 0) < 120_000) return;
        p.edit().putLong(ck, now).apply();
        if (shouldAlert(mode, Calendar.getInstance().get(Calendar.HOUR_OF_DAY))) show(ctx, app, title, text, null);
        final String t = title, x = text;
        new Thread(() -> {
            try {
                SharedPreferences w = ctx.getSharedPreferences(FnugWidget.PREFS, 0);
                String url = w.getString("url", ""), token = w.getString("token", "");
                if (url.isEmpty() || url.equals("demo")) return;
                JSONObject b = new JSONObject().put("app", app).put("title", t).put("text", x).put("at", now);
                FnugWidget.http("POST", url.replaceAll("/+$", "") + "/cam/event", "Bearer " + token, b.toString());
            } catch (Exception ignored) {}
        }).start();
    }

    static void show(Context ctx, String app, String title, String text, Bitmap pic) {
        if (Build.VERSION.SDK_INT >= 33 && ctx.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Kamera", NotificationManager.IMPORTANCE_HIGH);
            ch.setDescription("Bevægelse på Eufy- og Aqara-kameraer");
            ctx.getSystemService(NotificationManager.class).createNotificationChannel(ch);
        }
        String head = "📷 " + (title.isEmpty() ? app : title);
        WatchBridge.hop(ctx, head, text, "alert");
        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_fnug)
            .setLargeIcon(BitmapFactory.decodeResource(ctx.getResources(), R.drawable.fnug_normal))
            .setContentTitle(head)
            .setContentText(text)
            .setColor(0xFFFFB38A)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setAutoCancel(true)
            .setContentIntent(FnugWorker.openIntent(ctx, "#w=cam", ("cam" + app).hashCode()));
        if (pic != null) b.setStyle(new NotificationCompat.BigPictureStyle().bigPicture(pic).setSummaryText(text));
        else b.setStyle(new NotificationCompat.BigTextStyle().bigText(text));
        ctx.getSystemService(NotificationManager.class).notify(("cam:" + app + title).hashCode(), b.build());
    }
}
