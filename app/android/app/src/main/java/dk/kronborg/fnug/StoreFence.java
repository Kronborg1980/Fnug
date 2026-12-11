package dk.kronborg.fnug;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.location.Geofence;
import com.google.android.gms.location.GeofencingClient;
import com.google.android.gms.location.GeofencingEvent;
import com.google.android.gms.location.GeofencingRequest;
import com.google.android.gms.location.LocationServices;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * "Du er ved Netto – husk mælk": geofences omkring butikker i nærheden.
 * Kun aktiv når indkøbslisten har noget på, og Lasse selv har slået det til.
 * Placeringen forlader aldrig telefonen – Android fortæller blot appen at man er ved en butik.
 */
@CapacitorPlugin(name = "StoreFence")
public class StoreFence extends Plugin {
    static final String PREFS = "fnug.storefence";

    @PluginMethod
    public void sync(PluginCall call) {
        Context ctx = getContext();
        SharedPreferences.Editor e = ctx.getSharedPreferences(PREFS, 0).edit();
        e.putBoolean("on", call.getBoolean("on", false));
        JSArray stores = call.getArray("stores");
        JSArray items = call.getArray("items");
        if (stores != null) e.putString("stores", stores.toString());
        if (items != null) e.putString("items", items.toString());
        e.apply();
        int n = register(ctx);
        JSObject r = new JSObject();
        r.put("active", n);
        r.put("background", hasBackground(ctx));
        call.resolve(r);
    }

    @PluginMethod
    public void status(PluginCall call) {
        JSObject r = new JSObject();
        r.put("fine", getContext().checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED);
        r.put("background", hasBackground(getContext()));
        call.resolve(r);
    }

    /** Baggrundsplacering skal (Android 11+) slås til i Indstillinger → "Tillad altid". */
    @PluginMethod
    public void openSettings(PluginCall call) {
        Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getContext().getPackageName(), null))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
        call.resolve();
    }

    static boolean hasBackground(Context ctx) {
        if (Build.VERSION.SDK_INT < 29) return ctx.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
        return ctx.checkSelfPermission(Manifest.permission.ACCESS_BACKGROUND_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    static PendingIntent pi(Context ctx) {
        Intent i = new Intent(ctx, Receiver.class).setAction("dk.kronborg.fnug.FENCE");
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
        return PendingIntent.getBroadcast(ctx, 7301, i, flags);
    }

    static JSONArray arr(SharedPreferences p, String k) {
        try { return new JSONArray(p.getString(k, "[]")); } catch (Exception e) { return new JSONArray(); }
    }

    @SuppressLint("MissingPermission")
    static int register(Context ctx) {
        GeofencingClient gc = LocationServices.getGeofencingClient(ctx);
        gc.removeGeofences(pi(ctx));
        SharedPreferences p = ctx.getSharedPreferences(PREFS, 0);
        if (!p.getBoolean("on", false) || arr(p, "items").length() == 0 || !hasBackground(ctx)) return 0;
        JSONArray stores = arr(p, "stores");
        List<Geofence> list = new ArrayList<>();
        for (int i = 0; i < stores.length() && list.size() < 90; i++) {
            JSONObject s = stores.optJSONObject(i);
            if (s == null) continue;
            list.add(new Geofence.Builder()
                .setRequestId(s.optString("id", "s" + i))
                .setCircularRegion(s.optDouble("lat"), s.optDouble("lon"), 120f)
                .setExpirationDuration(Geofence.NEVER_EXPIRE)
                .setTransitionTypes(Geofence.GEOFENCE_TRANSITION_DWELL)
                .setLoiteringDelay(90 * 1000) // kører man bare forbi, sker der intet
                .build());
        }
        if (list.isEmpty()) return 0;
        GeofencingRequest req = new GeofencingRequest.Builder()
            .setInitialTrigger(GeofencingRequest.INITIAL_TRIGGER_DWELL).addGeofences(list).build();
        try { gc.addGeofences(req, pi(ctx)); } catch (Exception e) { return 0; }
        return list.size();
    }

    public static class Receiver extends BroadcastReceiver {
        @Override
        public void onReceive(Context ctx, Intent intent) {
            String a = intent.getAction();
            if (Intent.ACTION_BOOT_COMPLETED.equals(a) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(a)) { register(ctx); return; }
            GeofencingEvent ev = GeofencingEvent.fromIntent(intent);
            if (ev == null || ev.hasError() || ev.getTriggeringGeofences() == null || ev.getTriggeringGeofences().isEmpty()) return;
            SharedPreferences p = ctx.getSharedPreferences(PREFS, 0);
            JSONArray items = arr(p, "items");
            if (!p.getBoolean("on", false) || items.length() == 0) return;
            // Højst én besked hver 2. time
            long last = p.getLong("lastAt", 0);
            if (System.currentTimeMillis() - last < 2 * 3600 * 1000L) return;
            String id = ev.getTriggeringGeofences().get(0).getRequestId(), name = "butikken";
            JSONArray stores = arr(p, "stores");
            for (int i = 0; i < stores.length(); i++) {
                JSONObject s = stores.optJSONObject(i);
                if (s != null && id.equals(s.optString("id"))) { name = s.optString("name", name); break; }
            }
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < Math.min(8, items.length()); i++) { if (i > 0) sb.append(", "); sb.append(items.optString(i)); }
            if (items.length() > 8) sb.append(" …");
            p.edit().putLong("lastAt", System.currentTimeMillis()).apply();
            try {
                JSONObject m = new JSONObject();
                m.put("title", "🛒 Du er ved " + name);
                m.put("body", "Husk: " + sb);
                m.put("tag", "storefence");
                m.put("url", "./#w=shop");
                FnugWorker.show(ctx, m);
            } catch (Exception ignored) {}
        }
    }
}
