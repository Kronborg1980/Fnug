package dk.kronborg.fnug.wear;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Intent;
import androidx.core.app.NotificationCompat;
import com.google.android.gms.wearable.DataEvent;
import com.google.android.gms.wearable.DataEventBuffer;
import com.google.android.gms.wearable.DataMapItem;
import com.google.android.gms.wearable.MessageEvent;
import com.google.android.gms.wearable.WearableListenerService;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

/**
 * Telefonen sender:
 *  /fnug/hop    – en besked: Fnug hopper frem på skærmen (fuldskærm, også når uret sover)
 *  /fnug/widget – det seneste widget-data til urskivens felter
 */
public class FnugWearListener extends WearableListenerService {
    static final String CHANNEL = "fnug-hop";
    static final int NOTIF_ID = 4711;

    @Override
    public void onMessageReceived(MessageEvent ev) {
        if (!"/fnug/hop".equals(ev.getPath())) return;
        try {
            JSONObject j = new JSONObject(new String(ev.getData(), StandardCharsets.UTF_8));
            hop(j.optString("title", "Fnug"), j.optString("body", ""), j.optString("mood", "happy"), j.optString("routine", ""));
        } catch (Exception ignored) { }
    }

    @Override
    public void onDataChanged(DataEventBuffer events) {
        for (DataEvent e : events) {
            if (e.getType() != DataEvent.TYPE_CHANGED) continue;
            String path = e.getDataItem().getUri().getPath();
            if ("/fnug/cfg".equals(path)) { // adresse og app-kode, så uret selv kan snakke med Fnug
                com.google.android.gms.wearable.DataMap m = DataMapItem.fromDataItem(e.getDataItem()).getDataMap();
                getSharedPreferences(Data.PREFS, 0).edit().putString("url", m.getString("url", "")).putString("token", m.getString("token", "")).apply();
                continue;
            }
            if (!"/fnug/widget".equals(path)) continue;
            String json = DataMapItem.fromDataItem(e.getDataItem()).getDataMap().getString("json", "{}");
            Data.save(this, json);
        }
    }

    void hop(String title, String body, String mood, String routine) {
        Intent i = new Intent(this, HopActivity.class)
            .putExtra("title", title).putExtra("body", body).putExtra("mood", mood).putExtra("routine", routine)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(this, 1, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        NotificationManager nm = getSystemService(NotificationManager.class);
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Fnug hopper frem", NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription("Fnug viser sig på skærmen ved nye beskeder");
        ch.enableVibration(true);
        nm.createNotificationChannel(ch);
        // Fuldskærm: tænder skærmen og viser Fnug. Selve beskeden ligger stadig fra telefonen, så denne forsvinder igen.
        NotificationCompat.Builder b = new NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_fnug)
            .setContentTitle(title)
            .setContentText(body)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setFullScreenIntent(pi, true)
            .setContentIntent(pi)
            .setAutoCancel(true)
            .setTimeoutAfter(15_000)
            .setLocalOnly(true);
        try { nm.notify(NOTIF_ID, b.build()); } catch (SecurityException ignored) { }
    }
}
