package dk.kronborg.fnug;

import android.content.Context;
import android.net.wifi.WifiManager;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Map;

/** 💡 Bro fra lys-siden til WiZ-pærerne på wi-fi'et, og kontakten til hjemme-boksen. */
@CapacitorPlugin(name = "WizLan")
public class WizLan extends Plugin {

    @PluginMethod
    public void scan(PluginCall call) {
        final int ms = Math.max(600, Math.min(6000, call.getInt("ms", 1800)));
        new Thread(() -> {
            WifiManager.MulticastLock lock = lock(getContext());
            JSArray out = new JSArray();
            try {
                Map<String, WizNet.Lamp> m = WizNet.scan(WizNet.everywhere(), ms);
                for (WizNet.Lamp l : m.values()) {
                    JSObject d = new JSObject();
                    d.put("id", l.mac); d.put("ip", l.ip); d.put("on", l.on); d.put("known", l.known); d.put("signed", l.signed);
                    if (l.bri > 0) d.put("bri", l.bri);
                    out.put(d);
                }
            } finally { free(lock); }
            JSObject r = new JSObject();
            r.put("lamps", out);
            call.resolve(r);
        }).start();
    }

    /** Svar: { ok } eller { ok:false, why: sign|key|silent|no } */
    @PluginMethod
    public void send(PluginCall call) {
        final String ip = call.getString("ip", ""), msg = call.getString("msg", "");
        new Thread(() -> {
            String why = WizNet.send(ip, msg);
            JSObject r = new JSObject();
            r.put("ok", why == null);
            if (why != null) r.put("why", why);
            call.resolve(r);
        }).start();
    }

    @PluginMethod
    public void box(PluginCall call) {
        Context ctx = getContext();
        if (call.hasOption("on")) {
            boolean on = call.getBoolean("on", false);
            ctx.getSharedPreferences(HomeBox.PREFS, 0).edit().putBoolean("on", on).apply();
            if (on) HomeBox.start(ctx); else HomeBox.stop(ctx);
        }
        JSObject r = new JSObject();
        r.put("on", HomeBox.wanted(ctx));
        r.put("running", HomeBox.running);
        call.resolve(r);
    }

    static WifiManager.MulticastLock lock(Context ctx) {
        try {
            WifiManager wm = (WifiManager) ctx.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
            if (wm == null) return null;
            WifiManager.MulticastLock l = wm.createMulticastLock("fnug-wiz");
            l.setReferenceCounted(false); l.acquire();
            return l;
        } catch (Exception e) { return null; }
    }
    static void free(WifiManager.MulticastLock l) { if (l != null) try { l.release(); } catch (Exception ignored) { } }
}
