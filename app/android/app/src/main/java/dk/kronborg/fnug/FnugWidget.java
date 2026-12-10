package dk.kronborg.fnug;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.Manifest;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.location.Location;
import android.location.LocationManager;
import android.text.SpannableStringBuilder;
import android.text.Spanned;
import android.text.style.ForegroundColorSpan;
import android.text.style.RelativeSizeSpan;
import android.text.style.StyleSpan;
import android.view.View;
import android.widget.RemoteViews;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Calendar;
import org.json.JSONArray;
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
        if (ACTION_REFRESH.equals(intent.getAction()) || android.app.AlarmManager.ACTION_NEXT_ALARM_CLOCK_CHANGED.equals(intent.getAction())) refresh(ctx, goAsync());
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
        boolean setUp = !url.isEmpty() && !url.equals("demo");

        // 1) Vis det vi har med det samme
        render(ctx, mgr, cn, parse(p.getString("last", null)), parse(p.getString("wx", null)), !setUp);

        // 2) Vejr direkte fra Open-Meteo (virker også uden login)
        double[] loc = location(ctx, p);
        JSONObject wx = parse(p.getString("wx", null));
        long wxAge = System.currentTimeMillis() - p.getLong("wxAt", 0);
        String wxKey = loc == null ? "" : loc[0] + "," + loc[1];
        if (loc != null && (wx == null || wxAge > 20 * 60000 || !wxKey.equals(p.getString("wxKey", "")))) {
            String s = http("GET", "https://api.open-meteo.com/v1/forecast?latitude=" + loc[0] + "&longitude=" + loc[1]
                + "&current=temperature_2m,weather_code,is_day&timezone=auto", null, null);
            if (s != null) { p.edit().putString("wx", s).putString("wxKey", wxKey).putLong("wxAt", System.currentTimeMillis()).apply(); wx = parse(s); }
        }

        // 3) Fnugs besked fra workeren
        JSONObject d = parse(p.getString("last", null));
        if (setUp) {
            try {
                JSONObject body = new JSONObject();
                if (loc != null) { body.put("lat", loc[0]); body.put("lon", loc[1]); }
                try { // så workeren kan sige "🎁 Ny app" i boblen
                    android.content.pm.PackageInfo pi = ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0);
                    body.put("appCode", android.os.Build.VERSION.SDK_INT >= 28 ? pi.getLongVersionCode() : pi.versionCode);
                } catch (Exception ignored) { }
                String s = http("POST", url.replaceAll("/+$", "") + "/widget", "Bearer " + token, body.toString());
                if (s != null) { p.edit().putString("last", s).apply(); d = parse(s); }
            } catch (Exception ignored) { }
        }
        render(ctx, mgr, cn, d, wx, !setUp);
    }

    /** Hvor skal vejret være fra? "city" = en fast by valgt i appen, ellers telefonens placering. */
    static double[] location(Context ctx, SharedPreferences p) {
        if ("city".equals(p.getString("wxMode", "auto"))) {
            try { return new double[]{Double.parseDouble(p.getString("cityLat", "")), Double.parseDouble(p.getString("cityLon", ""))}; }
            catch (Exception ignored) { /* ingen by gemt → brug placering */ }
        }
        try {
            if (ctx.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED) {
                LocationManager lm = (LocationManager) ctx.getSystemService(Context.LOCATION_SERVICE);
                Location best = null;
                for (String prov : lm.getProviders(true)) {
                    Location l = lm.getLastKnownLocation(prov);
                    if (l != null && (best == null || l.getTime() > best.getTime())) best = l;
                }
                // Ingen gemt placering (eller ældre end 3 timer)? Bed om en frisk (venter højst 8 sek – vi er i en baggrundstråd)
                if ((best == null || System.currentTimeMillis() - best.getTime() > 3 * 3600000L) && android.os.Build.VERSION.SDK_INT >= 30) {
                    String prov = lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER) ? LocationManager.NETWORK_PROVIDER
                        : lm.isProviderEnabled(LocationManager.GPS_PROVIDER) ? LocationManager.GPS_PROVIDER : null;
                    if (prov != null) {
                        final Location[] got = new Location[1];
                        final java.util.concurrent.CountDownLatch latch = new java.util.concurrent.CountDownLatch(1);
                        lm.getCurrentLocation(prov, null, ctx.getMainExecutor(), (l) -> { got[0] = l; latch.countDown(); });
                        latch.await(8, java.util.concurrent.TimeUnit.SECONDS);
                        if (got[0] != null) best = got[0];
                    }
                }
                if (best != null) {
                    double lat = Math.round(best.getLatitude() * 100) / 100.0, lon = Math.round(best.getLongitude() * 100) / 100.0;
                    p.edit().putString("lat", String.valueOf(lat)).putString("lon", String.valueOf(lon)).apply();
                }
            }
        } catch (Exception ignored) { }
        String lat = p.getString("lat", null), lon = p.getString("lon", null);
        if (lat == null || lon == null) return null;
        try { return new double[]{Double.parseDouble(lat), Double.parseDouble(lon)}; } catch (Exception e) { return null; }
    }

    static String http(String method, String u, String auth, String body) {
        try {
            HttpURLConnection c = (HttpURLConnection) new URL(u).openConnection();
            c.setRequestMethod(method);
            c.setConnectTimeout(9000);
            c.setReadTimeout(12000);
            if (auth != null) c.setRequestProperty("Authorization", auth);
            if (body != null) {
                c.setDoOutput(true);
                c.setRequestProperty("Content-Type", "application/json");
                try (OutputStream os = c.getOutputStream()) { os.write(body.getBytes(StandardCharsets.UTF_8)); }
            }
            if (c.getResponseCode() != 200) return null;
            StringBuilder sb = new StringBuilder();
            try (BufferedReader r = new BufferedReader(new InputStreamReader(c.getInputStream(), StandardCharsets.UTF_8))) {
                String line; while ((line = r.readLine()) != null) sb.append(line);
            }
            return sb.toString();
        } catch (Exception e) { return null; }
    }

    static int wxIcon(int code, boolean day) {
        if (code == 0) return day ? R.drawable.wx_sun : R.drawable.wx_moon;
        if (code == 1 || code == 2) return day ? R.drawable.wx_partly_day : R.drawable.wx_partly_night;
        if (code == 3) return R.drawable.wx_cloud;
        if (code == 45 || code == 48) return R.drawable.wx_fog;
        if ((code >= 71 && code <= 77) || code == 85 || code == 86) return R.drawable.wx_snow;
        if (code >= 95) return R.drawable.wx_thunder;
        if (code >= 51) return R.drawable.wx_rain;
        return R.drawable.wx_cloud;
    }

    static JSONObject parse(String s) {
        try { return s == null ? null : new JSONObject(s); } catch (Exception e) { return null; }
    }

    /** Samme regler som appen: nat → nattøj, sne/kulde → vintertøj, regn → paraply, sol og lunt → solbriller */
    static String outfitFor(JSONObject cur, int hour) {
        if (hour >= 21 || hour < 6) return "night";
        if (cur == null) return "";
        int c = cur.optInt("weather_code", 3);
        double t = cur.optDouble("temperature_2m", 10);
        boolean day = cur.optInt("is_day", 1) == 1;
        boolean rain = (c >= 51 && c <= 67) || (c >= 80 && c <= 82) || c >= 95;
        boolean snow = (c >= 71 && c <= 77) || c == 85 || c == 86;
        if (snow) return "winter";
        if (rain) return "rain";
        if (t <= 3) return "winter";
        if (day && c <= 1 && t >= 13) return "sun";
        return "";
    }

    static void render(Context ctx, AppWidgetManager mgr, ComponentName cn, JSONObject d, JSONObject wx, boolean notSetUp) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.fnug_widget);
        int hour = Calendar.getInstance().get(Calendar.HOUR_OF_DAY);
        String mood = d != null ? d.optString("mood", "normal") : ((hour >= 23 || hour < 6) ? "sleepy" : "normal");
        // Vejr
        JSONObject cur = wx != null ? wx.optJSONObject("current") : null;
        if (cur == null && d != null && d.optJSONObject("weather") != null) {
            // Reserve: vejret som workeren fandt (bruger den sidst kendte placering)
            JSONObject ww = d.optJSONObject("weather");
            try { cur = new JSONObject().put("temperature_2m", ww.optDouble("temp", 0)).put("weather_code", ww.optInt("code", 3)).put("is_day", ww.optInt("is_day", 1)); } catch (Exception ignored) { }
        }

        // Animeret Fnug: 10 billeder pr. stemning og tøj (paraply, vintertøj, solbriller, nattøj)
        if (!"happy".equals(mood) && !"sleepy".equals(mood) && !"alert".equals(mood)) mood = "normal";
        // Workeren bestemmer tøjet (samme som appen); egen regel kun hvis workeren ikke svarede
        String outfit = d != null && d.has("outfit") ? d.optString("outfit", "") : outfitFor(cur, hour);
        if (hour >= 21 || hour < 6) outfit = "night";
        if ("sleepy".equals(mood) && !"night".equals(outfit)) outfit = "";
        int[] ids = {R.id.f0, R.id.f1, R.id.f2, R.id.f3, R.id.f4, R.id.f5, R.id.f6, R.id.f7, R.id.f8, R.id.f9};
        for (int k = 0; k < ids.length; k++) {
            int res = outfit.isEmpty() ? 0 : ctx.getResources().getIdentifier("fnug_" + mood + "_" + outfit + "_" + k, "drawable", ctx.getPackageName());
            if (res == 0) res = ctx.getResources().getIdentifier("fnug_" + mood + "_" + k, "drawable", ctx.getPackageName());
            if (res != 0) v.setImageViewResource(ids[k], res);
        }
        if (cur != null) {
            v.setImageViewResource(R.id.wxicon, wxIcon(cur.optInt("weather_code", 3), cur.optInt("is_day", 1) == 1));
            v.setTextViewText(R.id.temp, Math.round(cur.optDouble("temperature_2m", 0)) + "°");
            v.setViewVisibility(R.id.wxicon, View.VISIBLE);
            v.setViewVisibility(R.id.temp, View.VISIBLE);
        }

        // Næste alarm (inden for 24 timer) fra telefonens ur-app → skrives i boblen
        String alarmTxt = "";
        try {
            android.app.AlarmManager am = (android.app.AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
            android.app.AlarmManager.AlarmClockInfo next = am != null ? am.getNextAlarmClock() : null;
            if (next != null && next.getTriggerTime() - System.currentTimeMillis() < 24 * 3600000L) {
                java.util.Date at = new java.util.Date(next.getTriggerTime());
                String t = new java.text.SimpleDateFormat("HH:mm", java.util.Locale.ROOT).format(at);
                String dayNow = new java.text.SimpleDateFormat("yyyyMMdd", java.util.Locale.ROOT).format(new java.util.Date());
                String dayAt = new java.text.SimpleDateFormat("yyyyMMdd", java.util.Locale.ROOT).format(at);
                alarmTxt = "⏰ Vækker " + (dayNow.equals(dayAt) ? "kl. " : "i morgen kl. ") + t;
            }
        } catch (Exception ignored) { }
        v.setViewVisibility(R.id.alarm, View.GONE);

        // Boble: hovedlinje + små knapper (hver åbner Fnug med et spørgsmål om hvad du vil)
        String line = notSetUp ? "Åbn Fnug-appen og log ind, så hjælper jeg dig 🐹" : "Jeg henter din dag… 🐹";
        java.util.List<String[]> chips = new java.util.ArrayList<>();
        int missed = PhoneData.missedToday(ctx);
        if (missed > 0) chips.add(new String[]{"calls", "📞 " + missed + " ubesvaret" + (missed > 1 ? "e" : "")});
        if (!alarmTxt.isEmpty()) chips.add(new String[]{"alarm", alarmTxt.replace("Vækker ", "")});
        SharedPreferences sp = ctx.getSharedPreferences(PREFS, 0);
        String today = new java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.ROOT).format(new java.util.Date());
        if (today.equals(sp.getString("stepsDate", "")) && sp.getLong("steps", -1) >= 0)
            chips.add(new String[]{"health", "👟 " + String.format(java.util.Locale.GERMANY, "%,d", sp.getLong("steps", 0))});
        if (d != null) {
            line = d.optString("line", line);
            JSONArray cs = d.optJSONArray("chips");
            if (cs != null) {
                for (int i = 0; i < cs.length(); i++) { JSONObject c = cs.optJSONObject(i); if (c != null) chips.add(new String[]{c.optString("k"), c.optString("t")}); }
            } else {
                for (String b : d.optString("line2", "").split("  ·  ")) if (!b.trim().isEmpty()) chips.add(new String[]{"", b.trim()});
            }
        }
        v.setTextViewText(R.id.bubble, line);

        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        Intent open = new Intent(ctx, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent openApp = PendingIntent.getActivity(ctx, 1, open, flags);
        v.setOnClickPendingIntent(R.id.fnug, openApp);   // tryk på Fnug = åbn appen
        v.setOnClickPendingIntent(R.id.bubble, openApp); // tryk på teksten = åbn appen

        int[] chipIds = {R.id.c0, R.id.c1, R.id.c2, R.id.c3, R.id.c4, R.id.c5, R.id.c6, R.id.c7, R.id.c8};
        int[] rows = {R.id.row0, R.id.row1, R.id.row2};
        for (int r = 0; r < rows.length; r++) v.setViewVisibility(rows[r], View.GONE);
        for (int i = 0; i < chipIds.length; i++) {
            if (i < chips.size()) {
                String[] c = chips.get(i);
                v.setTextViewText(chipIds[i], c[1]);
                v.setViewVisibility(chipIds[i], View.VISIBLE);
                v.setViewVisibility(rows[i / 3], View.VISIBLE);
                Intent ci = new Intent(ctx, MainActivity.class)
                    .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP)
                    .putExtra("hash", "#w=" + (c[0].isEmpty() ? "app" : c[0]))
                    .setData(android.net.Uri.parse("fnug://w/" + i + "/" + c[0])); // unik pr. knap
                v.setOnClickPendingIntent(chipIds[i], PendingIntent.getActivity(ctx, 100 + i, ci, flags));
            } else v.setViewVisibility(chipIds[i], View.GONE);
        }
        Intent clock = new Intent(android.provider.AlarmClock.ACTION_SHOW_ALARMS).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        v.setOnClickPendingIntent(R.id.clockbox, PendingIntent.getActivity(ctx, 3, clock, flags));
        mgr.updateAppWidget(cn, v);
    }
}
