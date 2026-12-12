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

    static void save(Context ctx, String json) {
        ctx.getSharedPreferences(PREFS, 0).edit().putString("widget", json).putLong("at", System.currentTimeMillis()).apply();
        for (Class<?> c : new Class<?>[]{PriceComplication.class, BatteryComplication.class, HouseComplication.class, MailComplication.class, NextComplication.class, LineComplication.class, WeatherComplication.class}) {
            try { ComplicationDataSourceUpdateRequester.create(ctx, new ComponentName(ctx, c)).requestUpdateAll(); } catch (Exception ignored) { }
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
