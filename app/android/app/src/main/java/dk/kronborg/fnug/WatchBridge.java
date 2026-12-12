package dk.kronborg.fnug;

import android.content.Context;
import com.google.android.gms.tasks.Tasks;
import com.google.android.gms.wearable.CapabilityClient;
import com.google.android.gms.wearable.CapabilityInfo;
import com.google.android.gms.wearable.Node;
import com.google.android.gms.wearable.PutDataMapRequest;
import com.google.android.gms.wearable.Wearable;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.TimeUnit;
import org.json.JSONObject;

/** ⌚ Snakker med Fnug-appen på uret (hvis den er installeret). Alt kører i baggrunden og fejler stille. */
public final class WatchBridge {
    private WatchBridge() { }

    /** Fnug hopper frem på uret med beskeden */
    public static void hop(Context ctx, String title, String body, String mood) { hop(ctx, title, body, mood, ""); }

    /** routine = id på en rutine, der spørger "skal jeg?" – så kan den køres direkte fra uret */
    public static void hop(Context ctx, String title, String body, String mood, String routine) {
        final Context app = ctx.getApplicationContext();
        new Thread(() -> {
            try {
                CapabilityInfo info = Tasks.await(Wearable.getCapabilityClient(app).getCapability("fnug_watch", CapabilityClient.FILTER_REACHABLE), 5, TimeUnit.SECONDS);
                byte[] data = new JSONObject().put("title", title).put("body", body == null ? "" : body).put("mood", mood == null ? "happy" : mood).put("routine", routine == null ? "" : routine).toString().getBytes(StandardCharsets.UTF_8);
                for (Node n : info.getNodes()) Tasks.await(Wearable.getMessageClient(app).sendMessage(n.getId(), "/fnug/hop", data), 5, TimeUnit.SECONDS);
            } catch (Exception ignored) { }
        }).start();
    }

    /** Adresse + app-kode, så uret selv kan snakke med Fnug (kun mellem Lasses egne parrede enheder) */
    public static void cfg(Context ctx, String url, String token) {
        final Context app = ctx.getApplicationContext();
        new Thread(() -> {
            try {
                PutDataMapRequest r = PutDataMapRequest.create("/fnug/cfg");
                r.getDataMap().putString("url", url);
                r.getDataMap().putString("token", token);
                r.getDataMap().putLong("t", System.currentTimeMillis()); // tvinger en ændring, så uret altid får den
                Tasks.await(Wearable.getDataClient(app).putDataItem(r.asPutDataRequest().setUrgent()), 8, TimeUnit.SECONDS);
            } catch (Exception ignored) { }
        }).start();
    }

    /** Widget-data til urskivens felter (kun når det har ændret sig) */
    public static void widget(Context ctx, String json) {
        final Context app = ctx.getApplicationContext();
        new Thread(() -> {
            try {
                PutDataMapRequest r = PutDataMapRequest.create("/fnug/widget");
                r.getDataMap().putString("json", json);
                Tasks.await(Wearable.getDataClient(app).putDataItem(r.asPutDataRequest().setUrgent()), 8, TimeUnit.SECONDS);
            } catch (Exception ignored) { }
        }).start();
    }
}
