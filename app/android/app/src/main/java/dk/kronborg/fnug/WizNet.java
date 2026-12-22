package dk.kronborg.fnug;

import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 💡 WiZ på husets eget wi-fi (UDP 38899). Ren Java uden Android, så den kan testes mod en falsk pære.
 * Sender kun til private adresser, og kun "setPilot" (tænd/sluk/styrke) – beskeden laves på Fnugs server.
 */
final class WizNet {
    static final int PORT = 38899;
    // register:false = pæren svarer med sin adresse, men sender os ikke løbende beskeder
    static final String HELLO = "{\"method\":\"registration\",\"params\":{\"phoneMac\":\"AAAAAAAAAAAA\",\"register\":false,\"phoneIp\":\"1.2.3.4\",\"id\":\"1\"}}";
    static final String ASK = "{\"method\":\"getPilot\",\"params\":{}}";
    private static final Pattern MAC = Pattern.compile("\"mac\"\\s*:\\s*\"([0-9a-fA-F]{12})\"");
    private static final Pattern STATE = Pattern.compile("\"state\"\\s*:\\s*(true|false)");
    private static final Pattern DIM = Pattern.compile("\"dimming\"\\s*:\\s*(\\d{1,3})");
    private static final Pattern CODE = Pattern.compile("\"code\"\\s*:\\s*(-?\\d+)");

    static final class Lamp {
        String mac, ip; boolean on, known, signed; int bri = -1;
    }

    private WizNet() { }

    /** Hele wi-fi'et: 255.255.255.255 + hvert netkorts egen broadcast-adresse */
    static List<InetAddress> everywhere() {
        List<InetAddress> out = new ArrayList<>();
        try { out.add(InetAddress.getByName("255.255.255.255")); } catch (Exception ignored) { }
        try {
            for (NetworkInterface n : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!n.isUp() || n.isLoopback()) continue;
                for (InterfaceAddress a : n.getInterfaceAddresses())
                    if (a.getBroadcast() != null && a.getAddress().isSiteLocalAddress() && !out.contains(a.getBroadcast())) out.add(a.getBroadcast());
            }
        } catch (Exception ignored) { }
        return out;
    }

    /** Råb op på wi-fi'et, og spørg hver pære, der svarer, om den er tændt. Nøgle: mac */
    static Map<String, Lamp> scan(List<InetAddress> to, int ms) {
        Map<String, Lamp> found = new LinkedHashMap<>();
        try (DatagramSocket s = new DatagramSocket()) {
            s.setBroadcast(true); s.setSoTimeout(200);
            byte[] hello = HELLO.getBytes(StandardCharsets.UTF_8), ask = ASK.getBytes(StandardCharsets.UTF_8);
            long start = System.currentTimeMillis(), nextHello = 0;
            while (System.currentTimeMillis() - start < ms) {
                long now = System.currentTimeMillis();
                if (now >= nextHello) { // en pakke kan gå tabt på wi-fi – råb igen
                    nextHello = now + 700;
                    for (InetAddress a : to) try { s.send(new DatagramPacket(hello, hello.length, a, PORT)); } catch (Exception ignored) { }
                    for (Lamp l : found.values()) if (!l.known) try { s.send(new DatagramPacket(ask, ask.length, InetAddress.getByName(l.ip), PORT)); } catch (Exception ignored) { }
                }
                DatagramPacket p = new DatagramPacket(new byte[2048], 2048);
                try { s.receive(p); } catch (SocketTimeoutException t) { continue; }
                String txt = text(p);
                Matcher m = MAC.matcher(txt);
                if (!m.find()) continue;
                String mac = m.group(1).toLowerCase(java.util.Locale.ROOT);
                Lamp l = found.get(mac);
                boolean first = l == null;
                if (first) { l = new Lamp(); l.mac = mac; found.put(mac, l); }
                l.ip = p.getAddress().getHostAddress();
                read(l, txt);
                if (first && !l.known) s.send(new DatagramPacket(ask, ask.length, p.getAddress(), PORT));
            }
        } catch (Exception ignored) { }
        return found;
    }

    private static void read(Lamp l, String txt) {
        if (txt.contains("\"hmac\"")) l.signed = true; // nyere software: kræver måske signerede beskeder
        Matcher st = STATE.matcher(txt);
        if (!st.find()) return;
        l.on = "true".equals(st.group(1)); l.known = true;
        Matcher d = DIM.matcher(txt);
        l.bri = d.find() ? Math.max(1, Math.min(100, Integer.parseInt(d.group(1)))) : -1;
    }

    /** null = gik godt. Ellers "sign" (kræver nøglen), "key" (forkert nøgle), "silent" (svarer ikke) eller "no". */
    static String send(String ip, String msg) {
        try {
            if (msg == null || msg.length() > 600 || !msg.startsWith("{\"method\":\"setPilot\"")) return "no";
            if (ip == null || !ip.matches("\\d{1,3}(\\.\\d{1,3}){3}")) return "no";
            InetAddress a = InetAddress.getByName(ip);
            if (!a.isSiteLocalAddress() && !a.isLoopbackAddress()) return "no"; // aldrig ud på internettet
            byte[] b = msg.getBytes(StandardCharsets.UTF_8);
            try (DatagramSocket s = new DatagramSocket()) {
                s.setSoTimeout(700);
                for (int i = 0; i < 4; i++) { // samme besked igen er ufarlig: "tænd" to gange er stadig tændt
                    s.send(new DatagramPacket(b, b.length, a, PORT));
                    DatagramPacket p = new DatagramPacket(new byte[2048], 2048);
                    try { s.receive(p); } catch (SocketTimeoutException t) { continue; }
                    if (!p.getAddress().equals(a)) continue;
                    String txt = text(p);
                    Matcher c = CODE.matcher(txt);
                    if (txt.contains("\"error\"") && c.find()) return "-32602".equals(c.group(1)) ? "sign" : "-32605".equals(c.group(1)) ? "key" : "no";
                    return null;
                }
            }
        } catch (Exception e) { return "silent"; }
        return "silent";
    }

    private static String text(DatagramPacket p) { return new String(p.getData(), 0, p.getLength(), StandardCharsets.UTF_8); }
}
