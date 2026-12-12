package dk.kronborg.fnug;

import android.annotation.SuppressLint;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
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
import org.json.JSONObject;

/**
 * "Når jeg kommer hjem / tager hjemmefra" til Fnugs egne Hvis → Så-regler.
 * Én geofence om hjemmet. Placeringen forlader aldrig telefonen – kun "kom hjem"/"tog afsted" sendes til Fnug.
 */
@CapacitorPlugin(name = "HomeFence")
public class HomeFence extends Plugin {
    static final String PREFS = "fnug.homefence";

    @PluginMethod
    public void set(PluginCall call) {
        Context ctx = getContext();
        SharedPreferences.Editor e = ctx.getSharedPreferences(PREFS, 0).edit();
        e.putBoolean("on", call.getBoolean("on", false));
        if (call.hasOption("lat")) e.putString("lat", String.valueOf(call.getDouble("lat")));
        if (call.hasOption("lon")) e.putString("lon", String.valueOf(call.getDouble("lon")));
        e.apply();
        JSObject r = new JSObject();
        r.put("active", register(ctx));
        r.put("background", StoreFence.hasBackground(ctx));
        call.resolve(r);
    }

    static PendingIntent pi(Context ctx) {
        Intent i = new Intent(ctx, Receiver.class).setAction("dk.kronborg.fnug.HOME");
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
        return PendingIntent.getBroadcast(ctx, 7302, i, flags);
    }

    @SuppressLint("MissingPermission")
    static boolean register(Context ctx) {
        GeofencingClient gc = LocationServices.getGeofencingClient(ctx);
        gc.removeGeofences(pi(ctx));
        SharedPreferences p = ctx.getSharedPreferences(PREFS, 0);
        if (!p.getBoolean("on", false) || !StoreFence.hasBackground(ctx)) return false;
        double lat, lon;
        try { lat = Double.parseDouble(p.getString("lat", "")); lon = Double.parseDouble(p.getString("lon", "")); } catch (Exception e) { return false; }
        Geofence g = new Geofence.Builder()
            .setRequestId("home")
            .setCircularRegion(lat, lon, 150f)
            .setExpirationDuration(Geofence.NEVER_EXPIRE)
            .setTransitionTypes(Geofence.GEOFENCE_TRANSITION_ENTER | Geofence.GEOFENCE_TRANSITION_EXIT)
            .setNotificationResponsiveness(60 * 1000)
            .build();
        GeofencingRequest req = new GeofencingRequest.Builder().setInitialTrigger(0).addGeofence(g).build();
        try { gc.addGeofences(req, pi(ctx)); return true; } catch (Exception e) { return false; }
    }

    public static class Receiver extends BroadcastReceiver {
        @Override
        public void onReceive(Context ctx, Intent intent) {
            String a = intent.getAction();
            if (Intent.ACTION_BOOT_COMPLETED.equals(a) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(a)) { register(ctx); return; }
            GeofencingEvent ev = GeofencingEvent.fromIntent(intent);
            if (ev == null || ev.hasError()) return;
            int t = ev.getGeofenceTransition();
            final String event = t == Geofence.GEOFENCE_TRANSITION_ENTER ? "home_enter" : t == Geofence.GEOFENCE_TRANSITION_EXIT ? "home_leave" : null;
            if (event == null) return;
            SharedPreferences w = ctx.getSharedPreferences(FnugWidget.PREFS, 0);
            final String url = w.getString("url", ""), token = w.getString("token", "");
            if (url.isEmpty() || token.isEmpty()) return;
            final PendingResult pr = goAsync();
            new Thread(() -> {
                try {
                    JSONObject b = new JSONObject();
                    b.put("event", event);
                    FnugWidget.http("POST", url.replaceAll("/+$", "") + "/routines/event", "Bearer " + token, b.toString());
                } catch (Exception ignored) {
                } finally { pr.finish(); }
            }).start();
        }
    }
}
