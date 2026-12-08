package dk.kronborg.fnug;

import android.Manifest;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.BitmapFactory;
import android.os.Build;
import android.os.Bundle;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.app.Person;
import androidx.core.app.RemoteInput;
import androidx.core.graphics.drawable.IconCompat;
import org.json.JSONArray;
import org.json.JSONObject;

/** "🎙️ Svar Fnug" fra en notifikation – virker også på uret (tal ind) – og Fnug svarer som en lille chat. */
public class FnugReply extends BroadcastReceiver {
    static final String KEY = "fnug_reply";
    static final String TAG = "fnug-chat";
    static final int ID = 4242;

    /** Knappen der lægges på Fnugs notifikationer. context = hvad beskeden handlede om. */
    static NotificationCompat.Action action(Context ctx, String context, int code) {
        RemoteInput ri = new RemoteInput.Builder(KEY).setLabel("Sig noget til Fnug…").build();
        Intent i = new Intent(ctx, FnugReply.class).putExtra("ctx", context == null ? "" : context);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
        PendingIntent pi = PendingIntent.getBroadcast(ctx, 9000 + (code & 0xFFF), i, flags);
        return new NotificationCompat.Action.Builder(R.drawable.ic_stat_fnug, "🎙️ Svar Fnug", pi)
            .addRemoteInput(ri).setAllowGeneratedReplies(true)
            .setSemanticAction(NotificationCompat.Action.SEMANTIC_ACTION_REPLY).build();
    }

    @Override
    public void onReceive(Context ctx, Intent intent) {
        Bundle in = RemoteInput.getResultsFromIntent(intent);
        CharSequence said = in != null ? in.getCharSequence(KEY) : null;
        if (said == null || said.toString().trim().isEmpty()) return;
        String text = said.toString().trim(), about = intent.getStringExtra("ctx");
        PendingResult pr = goAsync();
        showChat(ctx, text, "…", null); // vis med det samme, at Fnug tænker
        new Thread(() -> {
            String reply;
            try {
                SharedPreferences p = ctx.getSharedPreferences(FnugWidget.PREFS, 0);
                String url = p.getString("url", ""), token = p.getString("token", "");
                // Kort samtale-historik, så man kan svare frem og tilbage på uret
                JSONArray hist = new JSONArray(p.getString("watchChat", "[]"));
                if (System.currentTimeMillis() - p.getLong("watchChatAt", 0) > 30 * 60000) hist = new JSONArray();
                String first = hist.length() == 0 && about != null && !about.isEmpty() ? "(Jeg svarer på din besked: \"" + about + "\") " : "";
                hist.put(new JSONObject().put("role", "user").put("parts", new JSONArray().put(new JSONObject().put("text", first + text))));
                JSONObject body = new JSONObject().put("messages", hist).put("source", "watch").put("device", PhoneData.snapshot(ctx));
                String s = FnugWidget.http("POST", url.replaceAll("/+$", "") + "/chat", "Bearer " + token, body.toString());
                JSONObject j = s == null ? null : new JSONObject(s);
                reply = j == null ? "Jeg kunne ikke nå serveren lige nu 😿" : j.optString("reply", j.optString("error", "Hmm, prøv igen"));
                JSONArray pend = j == null ? null : j.optJSONArray("pending");
                if (pend != null && pend.length() > 0) reply += "\n\n👉 Åbn Fnug på telefonen for at godkende.";
                hist.put(new JSONObject().put("role", "model").put("parts", new JSONArray().put(new JSONObject().put("text", reply))));
                while (hist.length() > 10) hist.remove(0);
                p.edit().putString("watchChat", hist.toString()).putLong("watchChatAt", System.currentTimeMillis()).apply();
            } catch (Exception e) {
                reply = "Ups, noget gik galt: " + e.getMessage();
            }
            showChat(ctx, text, reply, null);
            pr.finish();
        }).start();
    }

    /** Samtale-notifikation (MessagingStyle) – vises som chat på Galaxy Watch */
    static void showChat(Context ctx, String mine, String fnug, String unused) {
        if (Build.VERSION.SDK_INT >= 33 && ctx.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return;
        FnugWorker.channel(ctx);
        Person me = new Person.Builder().setName("Mig").build();
        Person bot = new Person.Builder().setName("Fnug").setIcon(IconCompat.createWithResource(ctx, R.drawable.fnug_happy_0)).build();
        long now = System.currentTimeMillis();
        NotificationCompat.MessagingStyle st = new NotificationCompat.MessagingStyle(me)
            .addMessage(mine, now - 1, me)
            .addMessage(fnug, now, bot);
        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, FnugWorker.CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_fnug)
            .setLargeIcon(BitmapFactory.decodeResource(ctx.getResources(), R.drawable.fnug_normal))
            .setStyle(st)
            .setColor(0xFFFFB38A)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setOnlyAlertOnce("…".equals(fnug))
            .setAutoCancel(true)
            .setContentIntent(FnugWorker.openIntent(ctx, "#chat", ID))
            .addAction(action(ctx, "", ID));
        NotificationManagerCompat.from(ctx).notify(TAG, ID, b.build());
    }
}
