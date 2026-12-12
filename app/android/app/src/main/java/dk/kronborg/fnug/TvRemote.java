package dk.kronborg.fnug;

import android.content.Context;
import android.hardware.ConsumerIrManager;
import android.net.wifi.WifiManager;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.net.DatagramPacket;
import java.net.InetAddress;
import java.net.MulticastSocket;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import java.util.Set;

/**
 * 📺 Fnug som fjernbetjening.
 * - IR: telefonens IR-sender (ConsumerIrManager). Mønstrene laves i appen ud fra tv-mærket.
 * - Find tv: SSDP på det lokale Wi-Fi, så Fnug selv kan se mærket (Samsung/LG/Sony/Philips/Roku …).
 * Intet forlader huset: hverken søgning eller IR går gennem internettet.
 */
@CapacitorPlugin(name = "TvRemote")
public class TvRemote extends Plugin {

    @PluginMethod
    public void info(PluginCall call) {
        ConsumerIrManager ir = (ConsumerIrManager) getContext().getSystemService(Context.CONSUMER_IR_SERVICE);
        JSObject r = new JSObject();
        r.put("ir", ir != null && ir.hasIrEmitter());
        call.resolve(r);
    }

    @PluginMethod
    public void sendIr(PluginCall call) {
        ConsumerIrManager ir = (ConsumerIrManager) getContext().getSystemService(Context.CONSUMER_IR_SERVICE);
        if (ir == null || !ir.hasIrEmitter()) { call.reject("Telefonen har ingen IR-sender"); return; }
        try {
            int freq = call.getInt("freq", 38000);
            JSArray p = call.getArray("pattern");
            int[] pattern = new int[p.length()];
            long total = 0;
            for (int i = 0; i < pattern.length; i++) { pattern[i] = Math.max(1, Math.min(200000, p.getInt(i))); total += pattern[i]; }
            if (pattern.length == 0 || pattern.length > 1024 || total > 2_000_000) { call.reject("Ugyldigt signal"); return; }
            ir.transmit(Math.max(20000, Math.min(60000, freq)), pattern);
            call.resolve();
        } catch (Exception e) { call.reject("IR fejlede: " + e.getMessage()); }
    }

    /** Leder ~2,5 sek. efter smart-tv'er og -bokse på Wi-Fi'et (SSDP). */
    @PluginMethod
    public void scan(PluginCall call) {
        new Thread(() -> {
            JSArray found = new JSArray();
            WifiManager wm = (WifiManager) getContext().getApplicationContext().getSystemService(Context.WIFI_SERVICE);
            WifiManager.MulticastLock lock = wm == null ? null : wm.createMulticastLock("fnug-tv");
            try {
                if (lock != null) { lock.setReferenceCounted(false); lock.acquire(); }
                MulticastSocket s = new MulticastSocket();
                s.setSoTimeout(600);
                InetAddress group = InetAddress.getByName("239.255.255.250");
                String[] targets = { "ssdp:all", "urn:dial-multiscreen-org:service:dial:1", "roku:ecp", "urn:samsung.com:device:RemoteControlReceiver:1", "urn:lge-com:service:webos-second-screen:1" };
                for (String st : targets) {
                    byte[] q = ("M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: \"ssdp:discover\"\r\nMX: 2\r\nST: " + st + "\r\n\r\n").getBytes(StandardCharsets.US_ASCII);
                    s.send(new DatagramPacket(q, q.length, group, 1900));
                }
                Set<String> seen = new HashSet<>();
                long end = System.currentTimeMillis() + 2500;
                byte[] buf = new byte[2048];
                while (System.currentTimeMillis() < end && found.length() < 40) {
                    DatagramPacket pk = new DatagramPacket(buf, buf.length);
                    try { s.receive(pk); } catch (SocketTimeoutException t) { continue; }
                    String ip = pk.getAddress().getHostAddress();
                    String txt = new String(pk.getData(), 0, pk.getLength(), StandardCharsets.UTF_8);
                    String server = header(txt, "SERVER"), st = header(txt, "ST"), usn = header(txt, "USN");
                    String key = ip + "|" + server + "|" + st;
                    if (!seen.add(key)) continue;
                    JSObject d = new JSObject();
                    d.put("ip", ip); d.put("server", server); d.put("st", st); d.put("usn", usn);
                    found.put(d);
                }
                s.close();
            } catch (Exception ignored) {
            } finally { if (lock != null) try { lock.release(); } catch (Exception ignored) { } }
            JSObject r = new JSObject();
            r.put("devices", found);
            call.resolve(r);
        }).start();
    }

    static String header(String txt, String name) {
        for (String line : txt.split("\r\n")) {
            int i = line.indexOf(':');
            if (i > 0 && line.substring(0, i).trim().equalsIgnoreCase(name)) return line.substring(i + 1).trim();
        }
        return "";
    }
}
