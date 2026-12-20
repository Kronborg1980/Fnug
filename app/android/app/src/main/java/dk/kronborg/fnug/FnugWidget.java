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

    // Widgetten er gjort større/mindre → tegn igen med det antal felter, der er plads til
    @Override
    public void onAppWidgetOptionsChanged(Context ctx, AppWidgetManager mgr, int id, android.os.Bundle o) {
        update(ctx);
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
        // Bynavn til vejret ("7° Hjørring") – fast by fra appen, ellers telefonens egen opslag (kun når placeringen skifter)
        if ("city".equals(p.getString("wxMode", "auto")) && !p.getString("cityName", "").isEmpty()) {
            p.edit().putString("place", p.getString("cityName", "")).apply();
        } else if (loc != null && !wxKey.equals(p.getString("placeKey", ""))) {
            try {
                java.util.List<android.location.Address> a = new android.location.Geocoder(ctx, new java.util.Locale("da", "DK")).getFromLocation(loc[0], loc[1], 1);
                if (a != null && !a.isEmpty()) {
                    android.location.Address ad = a.get(0);
                    String town = ad.getLocality() != null ? ad.getLocality() : ad.getSubAdminArea() != null ? ad.getSubAdminArea() : "";
                    p.edit().putString("place", town).putString("placeKey", wxKey).apply();
                }
            } catch (Exception ignored) { }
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
                if (s != null) {
                    if (!s.equals(p.getString("last", null))) { // urskiven får de samme tal – kun med det samme, hvis noget vigtigt er ændret
                        String imp = WatchBridge.important(s);
                        WatchBridge.widget(ctx, s, !imp.equals(p.getString("lastImp", "")));
                        p.edit().putString("lastImp", imp).apply();
                    }
                    String cfgKey = Integer.toHexString((url + "|" + token).hashCode()) + "-" + (System.currentTimeMillis() / 86400000L); // også én gang i døgnet, så et nyt ur får den
                    if (!cfgKey.equals(p.getString("watchCfg", ""))) { // uret skal kunne snakke med Fnug
                        WatchBridge.cfg(ctx, url, token);
                        p.edit().putString("watchCfg", cfgKey).apply();
                    }
                    p.edit().putString("last", s).apply(); d = parse(s);
                }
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

    static int toneColor(String tone) {
        if ("good".equals(tone)) return 0xFF8BEAB4;
        if ("warn".equals(tone)) return 0xFFFFD58A;
        if ("bad".equals(tone)) return 0xFFFF9A8F;
        if ("accent".equals(tone)) return 0xFFFFC09A;
        return 0xFFFFFFFF;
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
        if (android.os.Build.VERSION.SDK_INT >= 31) {
            // Android vælger selv den udgave der passer til widgettens rigtige størrelse (ingen gæt, intet der bliver klippet)
            java.util.Map<android.util.SizeF, RemoteViews> sizes = new java.util.HashMap<>();
            sizes.put(new android.util.SizeF(180f, 120f), build(ctx, mgr, cn, d, wx, notSetUp, 3, 1));
            sizes.put(new android.util.SizeF(180f, 262f), build(ctx, mgr, cn, d, wx, notSetUp, 6, 1));
            sizes.put(new android.util.SizeF(180f, 320f), build(ctx, mgr, cn, d, wx, notSetUp, 6, 2));
            mgr.updateAppWidget(cn, new RemoteViews(sizes));
            return;
        }
        int maxTiles = 6, bubbleLines = 2;
        try {
            int[] wids = mgr.getAppWidgetIds(cn);
            if (wids.length > 0) {
                android.os.Bundle o = mgr.getAppWidgetOptions(wids[0]);
                int hMax = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0), hMin = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0);
                int h = hMin > 0 && hMax > 0 ? Math.min(hMin, hMax) : Math.max(hMin, hMax);
                if (h > 0 && h < 262) maxTiles = 3;
                if (h > 0 && h < 320) bubbleLines = 1;
            }
        } catch (Exception ignored) { }
        mgr.updateAppWidget(cn, build(ctx, mgr, cn, d, wx, notSetUp, maxTiles, bubbleLines));
    }

    static RemoteViews build(Context ctx, AppWidgetManager mgr, ComponentName cn, JSONObject d, JSONObject wx, boolean notSetUp, int maxTiles, int bubbleLines) {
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
            String place = ctx.getSharedPreferences(PREFS, 0).getString("place", "");
            v.setTextViewText(R.id.place, place);
            v.setViewVisibility(R.id.place, place.isEmpty() ? View.GONE : View.VISIBLE);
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
        // Felter (tiles): {kind, etiket, værdi, tone}. Linjer: {kind, tekst} – fx næste aftale.
        java.util.List<String[]> tiles = new java.util.ArrayList<>();
        java.util.List<String[]> lines = new java.util.ArrayList<>();
        int missed = PhoneData.missedToday(ctx);
        if (!alarmTxt.isEmpty()) lines.add(new String[]{"alarm", alarmTxt});
        SharedPreferences sp = ctx.getSharedPreferences(PREFS, 0);
        String today = new java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.ROOT).format(new java.util.Date());
        String[] stepsTile = null;
        if (today.equals(sp.getString("stepsDate", "")) && sp.getLong("steps", -1) >= 0)
            stepsTile = new String[]{"health", "👟 Skridt", String.format(java.util.Locale.GERMANY, "%,d", sp.getLong("steps", 0)), sp.getLong("steps", 0) >= 8000 ? "good" : ""};
        java.util.List<String[]> server = new java.util.ArrayList<>();
        if (d != null) {
            line = d.optString("line", line);
            JSONArray cs = d.optJSONArray("chips");
            if (cs != null) for (int i = 0; i < cs.length(); i++) {
                JSONObject c = cs.optJSONObject(i);
                if (c == null) continue;
                String k = c.optString("k");
                if (c.has("v")) server.add(new String[]{k, c.optString("l"), c.optString("v"), c.optString("tone")});
                else if ("update".equals(k) || "date".equals(k)) lines.add(0, new String[]{k, c.optString("t")});
                else lines.add(new String[]{k, c.optString("t")});
            }
        }
        // Rækkefølge: strøm, batteri, huset, skridt, mail, … (højst 6)
        String[] order = {"price", "battery", "house", "health", "mail", "calls", "todo", "shop"};
        v.setInt(R.id.bubble, "setMaxLines", bubbleLines);
        if (missed > 0) server.add(new String[]{"calls", "📞 Opkald", missed + " mistet", "bad"});
        if (stepsTile != null) server.add(stepsTile);
        for (String k : order) for (String[] t : server) if (k.equals(t[0]) && tiles.size() < maxTiles) tiles.add(t);
        for (String[] t : server) if (!java.util.Arrays.asList(order).contains(t[0]) && tiles.size() < maxTiles) tiles.add(t);
        v.setTextViewText(R.id.bubble, line);

        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        Intent open = new Intent(ctx, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent openApp = PendingIntent.getActivity(ctx, 1, open, flags);
        Intent talk = new Intent(ctx, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP).putExtra("hash", "#snak");
        v.setOnClickPendingIntent(R.id.fnug, openApp);                                     // tryk på Fnug = åbn appen
        v.setOnClickPendingIntent(R.id.talk, PendingIntent.getActivity(ctx, 2, talk, flags)); // 🎤 = snak med Fnug
        v.setOnClickPendingIntent(R.id.bubble, openApp); // tryk på teksten = åbn appen

        int[] tIds = {R.id.t0, R.id.t1, R.id.t2, R.id.t3, R.id.t4, R.id.t5};
        int[] tl = {R.id.tl0, R.id.tl1, R.id.tl2, R.id.tl3, R.id.tl4, R.id.tl5};
        int[] tv = {R.id.tv0, R.id.tv1, R.id.tv2, R.id.tv3, R.id.tv4, R.id.tv5};
        // 4 felter → 2+2 ser pænere ud end 3+1; 5 → 3+2
        int perRow = tiles.size() == 4 ? 2 : 3;
        v.setViewVisibility(R.id.trow0, tiles.isEmpty() ? View.GONE : View.VISIBLE);
        v.setViewVisibility(R.id.trow1, tiles.size() > perRow ? View.VISIBLE : View.GONE);
        // Tomme pladser i en række er usynlige (ikke væk), så felterne står i samme gitter
        for (int i = 0; i < 6; i++) v.setViewVisibility(tIds[i], perRow == 2 && i % 3 == 2 ? View.GONE : View.INVISIBLE);
        for (int i = 0; i < tiles.size(); i++) {
            int row = i / perRow, col = i % perRow, slot = row * 3 + col;
            String[] t = tiles.get(i);
            v.setViewVisibility(tIds[slot], View.VISIBLE);
            v.setTextViewText(tl[slot], t[1]);
            v.setTextViewText(tv[slot], t[2]);
            v.setTextColor(tv[slot], toneColor(t[3]));
            Intent ci = new Intent(ctx, MainActivity.class)
                .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP)
                .putExtra("hash", "#w=" + t[0])
                .setData(android.net.Uri.parse("fnug://w/t" + slot + "/" + t[0]));
            v.setOnClickPendingIntent(tIds[slot], PendingIntent.getActivity(ctx, 100 + slot, ci, flags));
        }
        // Undertekst: næste aftale / vækkeur / fødselsdag (tryk = den første)
        StringBuilder sub = new StringBuilder();
        for (int i = 0; i < Math.min(2, lines.size()); i++) { if (i > 0) sub.append("   ·   "); sub.append(lines.get(i)[1]); }
        v.setViewVisibility(R.id.sub, sub.length() > 0 ? View.VISIBLE : View.GONE);
        v.setTextViewText(R.id.sub, sub.toString());
        if (!lines.isEmpty()) {
            String k = lines.get(0)[0];
            Intent ci = new Intent(ctx, MainActivity.class)
                .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP)
                .putExtra("hash", "#w=" + (k.isEmpty() ? "app" : k))
                .setData(android.net.Uri.parse("fnug://w/sub/" + k));
            v.setOnClickPendingIntent(R.id.sub, PendingIntent.getActivity(ctx, 120, ci, flags));
        }
        Intent clock = new Intent(android.provider.AlarmClock.ACTION_SHOW_ALARMS).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        v.setOnClickPendingIntent(R.id.clockbox, PendingIntent.getActivity(ctx, 3, clock, flags));
        return v;
    }
}
