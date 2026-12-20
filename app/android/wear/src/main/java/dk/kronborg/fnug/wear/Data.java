package dk.kronborg.fnug.wear;

import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import androidx.wear.watchface.complications.datasource.ComplicationDataSourceUpdateRequester;
import org.json.JSONArray;
import org.json.JSONObject;

/** Det seneste widget-data fra telefonen (samme som hjemmeskærms-widgetten). */
final class Data {
    static final String PREFS = "fnug.wear";

    /** Den del af data, som en komplikation viser – så kun dem der faktisk har ændret sig tegnes igen (sparer strøm). */
    static String part(String json, String key) {
        try {
            JSONObject o = new JSONObject(json);
            if (key.equals("line")) return o.optString("line", "");
            if (key.equals("wx")) return String.valueOf(o.opt("weather")) + o.optString("outfit", "");
            org.json.JSONArray ch = o.optJSONArray("chips");
            for (int i = 0; ch != null && i < ch.length(); i++) { JSONObject c = ch.optJSONObject(i); if (c != null && key.equals(c.optString("k"))) return c.toString(); }
            return "";
        } catch (Exception e) { return json; }
    }

    static void save(Context ctx, String json) {
        SharedPreferences p = ctx.getSharedPreferences(PREFS, 0);
        String old = p.getString("widget", "");
        boolean wasStale = stale(ctx);
        p.edit().putString("widget", json).putLong("at", System.currentTimeMillis()).apply();
        Object[][] map = { {PriceComplication.class, "price"}, {BatteryComplication.class, "battery"}, {HouseComplication.class, "house"}, {MailComplication.class, "mail"}, {NextComplication.class, "cal"}, {LineComplication.class, "line"}, {WeatherComplication.class, "wx"} };
        for (Object[] m : map) {
            if (!wasStale && part(old, (String) m[1]).equals(part(json, (String) m[1]))) continue; // uændret → ingen gentegning
            try { ComplicationDataSourceUpdateRequester.create(ctx, new ComponentName(ctx, (Class<?>) m[0])).requestUpdateAll(); } catch (Exception ignored) { }
        }
        // Siderne (tiles) skal også tegnes igen
        try {
            androidx.wear.tiles.TileService.getUpdater(ctx).requestUpdate(EnergyTile.class);
            androidx.wear.tiles.TileService.getUpdater(ctx).requestUpdate(DayTile.class);
        } catch (Exception ignored) { }
    }

    static JSONObject get(Context ctx) {
        SharedPreferences p = ctx.getSharedPreferences(PREFS, 0);
        try { return new JSONObject(p.getString("widget", "{}")); } catch (Exception e) { return new JSONObject(); }
    }

    /** Data ældre end 3 timer vises som "–", så urskiven aldrig viser gamle tal som om de var nye. */
    static boolean stale(Context ctx) {
        return System.currentTimeMillis() - ctx.getSharedPreferences(PREFS, 0).getLong("at", 0) > 3 * 3600_000L;
    }

    static long at(Context ctx) { return ctx.getSharedPreferences(PREFS, 0).getLong("at", 0); }

    /** Finder et felt (chip) fra serveren: {k, t, v, l, tone} */
    static JSONObject chip(Context ctx, String kind) {
        JSONArray cs = get(ctx).optJSONArray("chips");
        if (cs == null) return null;
        for (int i = 0; i < cs.length(); i++) {
            JSONObject c = cs.optJSONObject(i);
            if (c != null && kind.equals(c.optString("k"))) return c;
        }
        return null;
    }

    static String line(Context ctx) {
        String l = get(ctx).optString("line", "");
        return l.isEmpty() ? "Hej! Jeg er Fnug 🐹" : l;
    }
}
