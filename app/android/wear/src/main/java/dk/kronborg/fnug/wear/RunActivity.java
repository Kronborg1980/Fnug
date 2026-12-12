package dk.kronborg.fnug.wear;

import android.app.Activity;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.view.Gravity;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import org.json.JSONArray;
import org.json.JSONObject;

/** Kør en af Lasses rutiner fra uret. Fra siden (tile): ét tryk mere på "Kør". Fra "skal jeg?"-beskeden: kører med det samme. */
public class RunActivity extends Activity {
    /** Sat af HopActivity lige før start: kun da må rutinen køre uden ekstra tryk (andre apps kan ikke sætte den) */
    static volatile String allowGo = null;
    private final Handler h = new Handler(Looper.getMainLooper());
    private float dp;
    private TextView status, btn;
    private boolean busy;

    @Override
    protected void onCreate(Bundle s) {
        super.onCreate(s);
        dp = getResources().getDisplayMetrics().density;
        String id = getIntent().getStringExtra("id");
        String icon = "✨", name = "Rutine";
        try { // navn og ikon fra telefonens seneste data
            JSONArray rs = Data.get(this).optJSONObject("watch").optJSONArray("routines");
            for (int i = 0; rs != null && i < rs.length(); i++) {
                JSONObject r = rs.optJSONObject(i);
                if (r != null && r.optString("id").equals(id)) { icon = r.optString("icon", icon); name = r.optString("name", name); }
            }
        } catch (Exception ignored) { }

        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        col.setGravity(Gravity.CENTER_HORIZONTAL);
        col.setPadding((int) (24 * dp), (int) (22 * dp), (int) (24 * dp), (int) (30 * dp));
        ImageView f = new ImageView(this);
        f.setImageResource(R.drawable.fnug_still);
        col.addView(f, new LinearLayout.LayoutParams((int) (64 * dp), (int) (64 * dp)));
        col.addView(text(icon + " " + name, 16, 0xFFFFC09A, true));
        status = text("", 13, 0xE6FFFFFF, false);
        col.addView(status);
        btn = text("▶  Kør", 15, 0xFF13372E, true);
        GradientDrawable g = new GradientDrawable();
        g.setColor(0xFF7FD6C2);
        g.setCornerRadius(22 * dp);
        btn.setBackground(g);
        btn.setPadding((int) (26 * dp), (int) (9 * dp), (int) (26 * dp), (int) (9 * dp));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        lp.topMargin = (int) (10 * dp);
        col.addView(btn, lp);
        ScrollView sv = new ScrollView(this);
        sv.setBackgroundColor(Color.BLACK);
        sv.addView(col);
        setContentView(sv);

        if (getSharedPreferences(Data.PREFS, 0).getString("url", "").isEmpty()) {
            status.setText("Åbn Fnug på telefonen én gang, så uret kan køre rutiner");
            btn.setText("Luk");
            btn.setOnClickListener(v -> finish());
            return;
        }
        btn.setOnClickListener(v -> run(id));
        if (id != null && id.equals(allowGo)) { allowGo = null; run(id); }
        else status.setText("Tryk Kør for at starte");
    }

    void run(String id) {
        if (busy) return;
        busy = true;
        status.setText("⏳ Et øjeblik…");
        btn.setText("…");
        new Thread(() -> {
            String msg;
            boolean ok;
            try {
                JSONObject r = post("/routines/run", new JSONObject().put("id", id));
                msg = r.optString("message", "Færdig");
                int nl = msg.indexOf('\n'); // første linje er navnet – det står allerede øverst
                if (nl > 0) msg = msg.substring(nl + 1);
                ok = true;
            } catch (Exception e) { msg = "Det gik ikke: " + e.getMessage(); ok = false; }
            final String m = msg; final boolean good = ok;
            h.post(() -> {
                status.setText(m);
                btn.setText(good ? "✓ Færdig" : "Luk");
                btn.setOnClickListener(v -> finish());
                try { Vibrator vib = getSystemService(Vibrator.class); if (vib != null) vib.vibrate(VibrationEffect.createOneShot(good ? 80 : 300, VibrationEffect.DEFAULT_AMPLITUDE)); } catch (Exception ignored) { }
                h.postDelayed(this::finish, 12_000);
            });
        }).start();
    }

    JSONObject post(String path, JSONObject body) throws Exception {
        SharedPreferences p = getSharedPreferences(Data.PREFS, 0);
        HttpURLConnection c = (HttpURLConnection) new URL(p.getString("url", "").replaceAll("/+$", "") + path).openConnection();
        c.setRequestMethod("POST");
        c.setConnectTimeout(15000);
        c.setReadTimeout(60000);
        c.setDoOutput(true);
        c.setRequestProperty("Content-Type", "application/json");
        c.setRequestProperty("Authorization", "Bearer " + p.getString("token", ""));
        try (OutputStream o = c.getOutputStream()) { o.write(body.toString().getBytes(StandardCharsets.UTF_8)); }
        int code = c.getResponseCode();
        InputStream in = code < 400 ? c.getInputStream() : c.getErrorStream();
        JSONObject j = new JSONObject(new String(in.readAllBytes(), StandardCharsets.UTF_8));
        if (code >= 400) throw new Exception(j.optString("error", "fejl " + code));
        return j;
    }

    TextView text(String s, int sp, int color, boolean bold) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(sp);
        t.setTextColor(color);
        t.setGravity(Gravity.CENTER);
        if (bold) t.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        t.setPadding(0, (int) (5 * dp), 0, 0);
        return t;
    }

    @Override
    protected void onDestroy() { h.removeCallbacksAndMessages(null); super.onDestroy(); }
}
