package dk.kronborg.fnug;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import androidx.core.app.NotificationCompat;
import java.util.Calendar;
import org.json.JSONObject;

/**
 * 📷 Kamera-vagt: læser KUN notifikationer fra Eufy- og Aqara-appen (alt andet ignoreres med det samme)
 * og laver en Fnug-besked med det samme – evt. kun om natten. Hændelsen logges også i Fnug,
 * så man kan spørge "hvad skete der i nat?". Billeder sendes aldrig videre.
 */
public class CamWatch extends NotificationListenerService {
    static final String PREFS = "fnug.cam";
    static final String CHANNEL = "fnug-cam";

    static String camApp(String pkg) {
        if (pkg == null) return null;
        String p = pkg.toLowerCase();
        if (p.startsWith("com.oceanwing") || p.contains("eufy")) return "Eufy";
        if (p.startsWith("com.lumiunited") || p.contains("aqara")) return "Aqara";
        return null;
    }

    static boolean enabled(Context ctx) {
        String s = Settings.Secure.getString(ctx.getContentResolver(), "enabled_notification_listeners");
        return s != null && s.contains(new ComponentName(ctx, CamWatch.class).flattenToString());
    }

    // "off" | "always" | "night" (22–07)
    static boolean shouldAlert(String mode, int hour) {
        if ("always".equals(mode)) return true;
        if ("night".equals(mode)) return hour >= 22 || hour < 7;
        return false;
    }

    static boolean looksLikeMotion(String t) {
        String s = t.toLowerCase();
        return s.matches(".*(bevæg|motion|person|menneske|human|someone|registr|detect|ringe|ring|pakke|package|dyr|animal|pet|bil|vehicle|lyd|sound|baby|græd|cry|besøg|visitor|doorbell|dørklokke|alarm).*");
    }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        String app = camApp(sbn.getPackageName());
        if (app == null) return; // alt andet end kamera-apps rører vi ikke
        Notification n = sbn.getNotification();
        if (n == null || (n.flags & Notification.FLAG_ONGOING_EVENT) != 0) return;
        Bundle ex = n.extras;
        String title = ex == null ? "" : String.valueOf(ex.getCharSequence(Notification.EXTRA_TITLE, ""));
        String text = ex == null ? "" : String.valueOf(ex.getCharSequence(Notification.EXTRA_TEXT, ""));
        if (!looksLikeMotion(title + " " + text)) return;

        Context ctx = getApplicationContext();
        SharedPreferences p = ctx.getSharedPreferences(PREFS, 0);
        String mode = p.getString("mode", "always");
        // Højst én Fnug-besked pr. kamera hvert 2. minut
        String key = "last:" + app + ":" + title;
        long now = System.currentTimeMillis();
        boolean cool = now - p.getLong(key, 0) > 120_000;
        if (cool) p.edit().putLong(key, now).apply();

        if (cool && shouldAlert(mode, Calendar.getInstance().get(Calendar.HOUR_OF_DAY))) {
            Bitmap pic = null;
            try { Object o = ex.get(Notification.EXTRA_PICTURE); if (o instanceof Bitmap) pic = (Bitmap) o; } catch (Exception ignored) {}
            show(ctx, app, title, text, pic);
        }
        // Log i Fnug (kun tekst – aldrig billeder)
        if (cool) {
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
    }

    static void show(Context ctx, String app, String title, String text, Bitmap pic) {
        if (Build.VERSION.SDK_INT >= 33 && ctx.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Kamera", NotificationManager.IMPORTANCE_HIGH);
            ch.setDescription("Bevægelse på Eufy- og Aqara-kameraer");
            ctx.getSystemService(NotificationManager.class).createNotificationChannel(ch);
        }
        String head = "📷 " + (title.isEmpty() ? app : title);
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
