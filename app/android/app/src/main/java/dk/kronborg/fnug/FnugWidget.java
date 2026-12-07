package dk.kronborg.fnug;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.view.View;
import android.widget.RemoteViews;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Calendar;
import org.json.JSONObject;

/** Fnug på hjemmeskærmen: ur, dato, vejr og det vigtigste lige nu. */
public class FnugWidget extends AppWidgetProvider {
    static final String PREFS = "fnug_widget";
    static final String ACTION_REFRESH = "dk.kronborg.fnug.REFRESH";

    @Override
    public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
        refresh(ctx, goAsync());
    }

    @Override
    public void onReceive(Context ctx, Intent intent) {
        super.onReceive(ctx, intent);
        if (ACTION_REFRESH.equals(intent.getAction())) refresh(ctx, goAsync());
    }

    static void refresh(Context ctx, PendingResult pr) {
        final Context app = ctx.getApplicationContext();
        new Thread(() -> {
            try { update(app); } catch (Exception ignored) { }
            finally { if (pr != null) pr.finish(); }
        }).start();
    }

    static void update(Context ctx) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
        ComponentName cn = new ComponentName(ctx, FnugWidget.class);
        if (mgr.getAppWidgetIds(cn).length == 0) return;
        SharedPreferences p = ctx.getSharedPreferences(PREFS, 0);
        String url = p.getString("url", ""), token = p.getString("token", "");

        // Vis sidste kendte data med det samme, hent nyt bagefter
        render(ctx, mgr, cn, parse(p.getString("last", null)), url.isEmpty());
        if (url.isEmpty() || url.equals("demo")) return;
        try {
            HttpURLConnection c = (HttpURLConnection) new URL(url.replaceAll("/+$", "") + "/widget").openConnection();
            c.setRequestMethod("POST");
            c.setConnectTimeout(9000);
            c.setReadTimeout(12000);
            c.setDoOutput(true);
            c.setRequestProperty("Authorization", "Bearer " + token);
            c.setRequestProperty("Content-Type", "application/json");
            JSONObject body = new JSONObject();
            String lat = p.getString("lat", null), lon = p.getString("lon", null);
            if (lat != null && lon != null) { body.put("lat", Double.parseDouble(lat)); body.put("lon", Double.parseDouble(lon)); }
            try (OutputStream os = c.getOutputStream()) { os.write(body.toString().getBytes(StandardCharsets.UTF_8)); }
            if (c.getResponseCode() != 200) return;
            StringBuilder sb = new StringBuilder();
            try (BufferedReader r = new BufferedReader(new InputStreamReader(c.getInputStream(), StandardCharsets.UTF_8))) {
                String line; while ((line = r.readLine()) != null) sb.append(line);
            }
            p.edit().putString("last", sb.toString()).apply();
            render(ctx, mgr, cn, parse(sb.toString()), false);
        } catch (Exception ignored) { }
    }

    static JSONObject parse(String s) {
        try { return s == null ? null : new JSONObject(s); } catch (Exception e) { return null; }
    }

    static void render(Context ctx, AppWidgetManager mgr, ComponentName cn, JSONObject d, boolean notSetUp) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.fnug_widget);
        int hour = Calendar.getInstance().get(Calendar.HOUR_OF_DAY);
        String mood = d != null ? d.optString("mood", "normal") : ((hour >= 23 || hour < 6) ? "sleepy" : "normal");
        int img = R.drawable.fnug_normal;
        if ("happy".equals(mood)) img = R.drawable.fnug_happy;
        else if ("sleepy".equals(mood)) img = R.drawable.fnug_sleepy;
        else if ("alert".equals(mood)) img = R.drawable.fnug_alert;
        v.setImageViewResource(R.id.fnug, img);

        String line = notSetUp ? "Åbn Fnug og log ind, så hjælper jeg dig 🐹" : "Hej! Jeg henter din dag… 🐹";
        String line2 = "";
        String weather = "";
        if (d != null) {
            line = d.optString("line", line);
            line2 = d.optString("line2", "");
            JSONObject w = d.optJSONObject("weather");
            if (w != null) weather = w.optString("icon", "") + " " + w.optInt("temp") + "°";
        }
        v.setTextViewText(R.id.bubble, line);
        v.setTextViewText(R.id.weather, weather);
        v.setViewVisibility(R.id.weather, weather.isEmpty() ? View.GONE : View.VISIBLE);
        v.setTextViewText(R.id.line2, line2);
        v.setViewVisibility(R.id.line2, line2.isEmpty() ? View.GONE : View.VISIBLE);

        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        Intent open = new Intent(ctx, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        v.setOnClickPendingIntent(R.id.root, PendingIntent.getActivity(ctx, 1, open, flags));
        Intent refresh = new Intent(ctx, FnugWidget.class).setAction(ACTION_REFRESH);
        v.setOnClickPendingIntent(R.id.fnug, PendingIntent.getBroadcast(ctx, 2, refresh, flags));
        Intent clock = new Intent(android.provider.AlarmClock.ACTION_SHOW_ALARMS).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        v.setOnClickPendingIntent(R.id.clock, PendingIntent.getActivity(ctx, 3, clock, flags));
        mgr.updateAppWidget(cn, v);
    }
}
