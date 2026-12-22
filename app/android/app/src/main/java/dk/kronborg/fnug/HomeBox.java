package dk.kronborg.fnug;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import androidx.core.app.NotificationCompat;
import java.net.InetAddress;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * 🏠 Hjemme-boks: en gammel telefon i opladeren derhjemme udfører Fnugs lys-planer på WiZ-pærerne, når ingen er hjemme.
 * Den spørger selv Fnug (ingen åbne porte i routeren) og sender kun tænd/sluk/styrke til pærer på eget wi-fi.
 */
public class HomeBox extends Service {
    static final String PREFS = "fnug.box", CHANNEL = "fnug-box";
    static volatile boolean running = false;
    private volatile Thread loop;
    private PowerManager.WakeLock wake;
    private WifiManager.WifiLock wifi;

    static boolean wanted(Context ctx) { return ctx.getSharedPreferences(PREFS, 0).getBoolean("on", false); }

    static void start(Context ctx) {
        if (!wanted(ctx)) return;
        try {
            Intent i = new Intent(ctx, HomeBox.class);
            if (Build.VERSION.SDK_INT >= 26) ctx.startForegroundService(i); else ctx.startService(i);
        } catch (Exception ignored) { } // Android kan sige nej i baggrunden – så starter den, næste gang appen åbnes
    }

    static void stop(Context ctx) {
        ctx.stopService(new Intent(ctx, HomeBox.class));
        new Thread(() -> { try { Thread.sleep(3000); if (!wanted(ctx)) post(ctx, new JSONObject().put("stop", true)); } // lad en runde, der er i gang, blive færdig
            catch (Exception ignored) { } }).start();
    }

    static String post(Context ctx, JSONObject body) throws Exception {
        SharedPreferences p = ctx.getSharedPreferences(FnugWidget.PREFS, 0);
        String url = p.getString("url", ""), token = p.getString("token", "");
        if (url.isEmpty() || url.equals("demo") || token.isEmpty()) return null;
        return FnugWidget.http("POST", url.replaceAll("/+$", "") + "/wiz/box", "Bearer " + token, body.toString());
    }

    @Override public IBinder onBind(Intent i) { return null; }

    @Override
    public int onStartCommand(Intent i, int flags, int id) {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Hjemme-boks", NotificationManager.IMPORTANCE_LOW);
            getSystemService(NotificationManager.class).createNotificationChannel(ch);
        }
        Notification n = new NotificationCompat.Builder(this, CHANNEL).setSmallIcon(R.drawable.ic_stat_fnug).setOngoing(true)
            .setContentTitle("Fnug passer lyset herhjemme").setContentText("Lad telefonen ligge i opladeren")
            .setContentIntent(FnugWorker.openIntent(this, "#lys", 7410)).build();
        try {
            if (Build.VERSION.SDK_INT >= 29) startForeground(7410, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE); else startForeground(7410, n);
        } catch (Exception e) { stopSelf(); return START_NOT_STICKY; }
        if (!wanted(this)) { stopSelf(); return START_NOT_STICKY; }
        if (loop == null) {
            running = true;
            try {
                wake = ((PowerManager) getSystemService(POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "fnug:box"); wake.acquire();
                wifi = ((WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE)).createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "fnug:box"); wifi.acquire();
            } catch (Exception ignored) { }
            loop = new Thread(this::work, "fnug-box"); loop.start();
        }
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        running = false;
        Thread t = loop; loop = null;
        if (t != null) t.interrupt();
        try { if (wake != null && wake.isHeld()) wake.release(); } catch (Exception ignored) { }
        try { if (wifi != null && wifi.isHeld()) wifi.release(); } catch (Exception ignored) { }
        super.onDestroy();
    }

    private void work() {
        WifiManager.MulticastLock lock = WizLan.lock(this);
        SharedPreferences done = getSharedPreferences("fnug.box.done", 0); // seneste ønske, der er udført, pr. pære
        Map<String, WizNet.Lamp> lamps = new HashMap<>();
        Set<String> ours = new HashSet<>();
        long full = 0; int wait = 5;
        try {
            while (loop == Thread.currentThread()) {
                try {
                    // Hele wi-fi'et hvert 5. minut (nye adresser) – ellers kun de kendte pærer
                    long now = System.currentTimeMillis();
                    boolean all = now - full > 5 * 60000 || !lamps.keySet().containsAll(ours);
                    java.util.List<InetAddress> to = new java.util.ArrayList<>();
                    if (all) { to = WizNet.everywhere(); full = now; } else for (WizNet.Lamp l : lamps.values()) to.add(InetAddress.getByName(l.ip));
                    Map<String, WizNet.Lamp> seen = WizNet.scan(to, all ? 2500 : 900);
                    JSONObject st = new JSONObject();
                    for (WizNet.Lamp l : seen.values()) { lamps.put(l.mac, l); if (l.known) { JSONObject x = new JSONObject().put("on", l.on); if (l.bri > 0) x.put("bri", l.bri); st.put(l.mac, x); } }
                    if (loop != Thread.currentThread()) break;
                    String s = post(this, new JSONObject().put("states", st));
                    if (s == null) wait = Math.min(300, wait * 2); // intet net: spørg sjældnere
                    else {
                        JSONObject j = new JSONObject(s);
                        wait = Math.max(20, Math.min(300, j.optInt("wait", 45)));
                        ours.clear(); JSONArray ids = j.optJSONArray("lamps");
                        for (int k = 0; ids != null && k < ids.length(); k++) ours.add(ids.getString(k));
                        JSONArray w = j.optJSONArray("wants");
                        for (int k = 0; w != null && k < w.length(); k++) {
                            JSONObject x = w.getJSONObject(k);
                            String mac = x.getString("id"); long t = x.getLong("t");
                            WizNet.Lamp l = lamps.get(mac);
                            if (l == null || done.getLong(mac, 0) >= t) continue;
                            String signed = x.optString("signed", ""), why = WizNet.send(l.ip, l.signed && !signed.isEmpty() ? signed : x.getString("msg"));
                            if ("sign".equals(why) && !signed.isEmpty()) why = WizNet.send(l.ip, signed);
                            if (why == null) done.edit().putLong(mac, t).apply(); // ellers prøver vi igen i næste runde
                        }
                    }
                } catch (InterruptedException e) { break; } catch (Exception ignored) { }
                Thread.sleep(wait * 1000L);
            }
        } catch (InterruptedException ignored) {
        } finally { WizLan.free(lock); }
    }

    /** Telefonen er genstartet, eller Fnug er opdateret */
    public static class Boot extends BroadcastReceiver {
        @Override public void onReceive(Context ctx, Intent i) { start(ctx); }
    }
}
