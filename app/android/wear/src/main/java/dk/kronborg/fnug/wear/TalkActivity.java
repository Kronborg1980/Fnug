package dk.kronborg.fnug.wear;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.ImageDecoder;
import android.graphics.Typeface;
import android.graphics.drawable.AnimatedImageDrawable;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.WindowManager;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * 🎤 Snak med Fnug fra uret. Åbner og lytter med det samme (tryk på Fnug på urskiven).
 * Hold mikrofon-knappen nede for at sige mere – slip, så svarer Fnug (tekst + tale).
 * Ting der ændrer noget (lys, bil …) skal stadig godkendes på telefonen.
 */
public class TalkActivity extends Activity implements RecognitionListener {
    private final Handler h = new Handler(Looper.getMainLooper());
    private SpeechRecognizer sr;
    private TextToSpeech tts;
    private boolean ttsOk;
    private TextView status, you, reply, mic;
    private JSONArray history = new JSONArray();
    private boolean busy;
    private float dp;

    @Override
    protected void onCreate(Bundle s) {
        super.onCreate(s);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        dp = getResources().getDisplayMetrics().density;
        ScrollView sv = new ScrollView(this);
        sv.setBackgroundColor(Color.BLACK);
        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        col.setGravity(Gravity.CENTER_HORIZONTAL);
        col.setPadding((int) (22 * dp), (int) (14 * dp), (int) (22 * dp), (int) (34 * dp));
        sv.addView(col);

        ImageView fnug = new ImageView(this);
        try {
            Drawable d = ImageDecoder.decodeDrawable(ImageDecoder.createSource(getResources(), R.raw.fnug_hop));
            fnug.setImageDrawable(d);
            if (d instanceof AnimatedImageDrawable) { ((AnimatedImageDrawable) d).setRepeatCount(AnimatedImageDrawable.REPEAT_INFINITE); ((AnimatedImageDrawable) d).start(); }
        } catch (Exception e) { fnug.setImageResource(R.drawable.fnug_still); }
        col.addView(fnug, new LinearLayout.LayoutParams((int) (140 * dp), (int) (100 * dp)));

        status = text("", 13, 0xFFFFC09A, true);
        you = text("", 12, 0x99FFFFFF, false);
        reply = text("", 15, 0xFFFFFFFF, true);
        col.addView(status); col.addView(you); col.addView(reply);

        mic = text("🎤  Hold for at snakke", 14, 0xFF1A1426, true);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(0xFFFFC09A);
        bg.setCornerRadius(24 * dp);
        mic.setBackground(bg);
        mic.setPadding((int) (16 * dp), (int) (10 * dp), (int) (16 * dp), (int) (10 * dp));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        lp.topMargin = (int) (12 * dp);
        col.addView(mic, lp);
        // Hold nede = lyt, slip = send
        mic.setOnTouchListener((v, e) -> {
            if (e.getAction() == MotionEvent.ACTION_DOWN) { startListening(); return true; }
            if (e.getAction() == MotionEvent.ACTION_UP || e.getAction() == MotionEvent.ACTION_CANCEL) { if (sr != null) sr.stopListening(); return true; }
            return false;
        });
        setContentView(sv);

        tts = new TextToSpeech(this, st -> {
            if (st == TextToSpeech.SUCCESS) ttsOk = tts.setLanguage(new Locale("da", "DK")) >= TextToSpeech.LANG_AVAILABLE;
        });

        if (cfgUrl().isEmpty()) { status.setText("Åbn Fnug på telefonen én gang, så uret kan snakke med Fnug"); return; }
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, 1);
        } else startListening();
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] p, int[] r) {
        if (r.length > 0 && r[0] == PackageManager.PERMISSION_GRANTED) startListening();
        else { status.setText("Uret skal have lov til mikrofonen – prøver Googles tale i stedet"); fallbackIntent(); }
    }

    TextView text(String s, int sp, int color, boolean medium) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(sp);
        t.setTextColor(color);
        t.setGravity(Gravity.CENTER);
        if (medium) t.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        t.setPadding(0, (int) (4 * dp), 0, 0);
        return t;
    }

    String cfgUrl() { return getSharedPreferences(Data.PREFS, 0).getString("url", ""); }

    void startListening() {
        if (busy) return;
        if (tts != null) tts.stop();
        if (!SpeechRecognizer.isRecognitionAvailable(this)) { fallbackIntent(); return; }
        if (sr == null) { sr = SpeechRecognizer.createSpeechRecognizer(this); sr.setRecognitionListener(this); }
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "da-DK")
            .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        status.setText("🎤 Jeg lytter …");
        sr.startListening(i);
    }

    // Hvis uret ikke har tale indbygget i appen: brug systemets tale-vindue
    void fallbackIntent() {
        try {
            startActivityForResult(new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "da-DK")
                .putExtra(RecognizerIntent.EXTRA_PROMPT, "Hvad kan Fnug hjælpe med?"), 7);
        } catch (Exception e) { status.setText("Uret har ingen talegenkendelse – brug telefonen"); }
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        if (req == 7 && res == RESULT_OK && data != null) {
            ArrayList<String> r = data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
            if (r != null && !r.isEmpty()) ask(r.get(0));
        }
    }

    // ---- RecognitionListener ----
    @Override public void onReadyForSpeech(Bundle b) { status.setText("🎤 Jeg lytter …"); }
    @Override public void onBeginningOfSpeech() { }
    @Override public void onRmsChanged(float v) { }
    @Override public void onBufferReceived(byte[] b) { }
    @Override public void onEndOfSpeech() { status.setText("…"); }
    @Override public void onError(int e) {
        status.setText(e == SpeechRecognizer.ERROR_NO_MATCH || e == SpeechRecognizer.ERROR_SPEECH_TIMEOUT ? "Jeg hørte ikke noget – hold knappen og prøv igen" : "Tale-fejl (" + e + ") – prøv igen");
    }
    @Override public void onPartialResults(Bundle b) {
        ArrayList<String> r = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        if (r != null && !r.isEmpty()) you.setText("“" + r.get(0) + "”");
    }
    @Override public void onResults(Bundle b) {
        ArrayList<String> r = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        if (r != null && !r.isEmpty()) ask(r.get(0)); else onError(SpeechRecognizer.ERROR_NO_MATCH);
    }
    @Override public void onEvent(int t, Bundle b) { }

    void ask(String q) {
        busy = true;
        you.setText("“" + q + "”");
        status.setText("🐹 Fnug tænker …");
        reply.setText("");
        new Thread(() -> {
            String answer;
            try {
                history.put(new JSONObject().put("role", "user").put("parts", new JSONArray().put(new JSONObject().put("text", q))));
                SharedPreferences p = getSharedPreferences(Data.PREFS, 0);
                JSONObject body = new JSONObject().put("messages", history).put("source", "watch");
                URL u = new URL(p.getString("url", "").replaceAll("/+$", "") + "/chat");
                HttpURLConnection c = (HttpURLConnection) u.openConnection();
                c.setRequestMethod("POST");
                c.setConnectTimeout(15000);
                c.setReadTimeout(60000);
                c.setDoOutput(true);
                c.setRequestProperty("Content-Type", "application/json");
                c.setRequestProperty("Authorization", "Bearer " + p.getString("token", ""));
                try (OutputStream o = c.getOutputStream()) { o.write(body.toString().getBytes(StandardCharsets.UTF_8)); }
                int code = c.getResponseCode();
                InputStream in = code < 400 ? c.getInputStream() : c.getErrorStream();
                String txt = new String(in.readAllBytes(), StandardCharsets.UTF_8);
                JSONObject j = new JSONObject(txt);
                if (code >= 400) throw new Exception(j.optString("error", "fejl " + code));
                answer = j.optString("reply", "");
                if (j.has("messages")) history = j.getJSONArray("messages");
                JSONArray pend = j.optJSONArray("pending");
                if (pend != null && pend.length() > 0) answer += (answer.isEmpty() ? "" : "\n") + "📱 Godkend på telefonen";
                if (answer.isEmpty()) answer = "Det er klaret 🐹";
            } catch (Exception e) {
                answer = "Kunne ikke nå Fnug: " + e.getMessage();
            }
            final String a = answer;
            h.post(() -> {
                busy = false;
                status.setText("");
                reply.setText(a);
                if (ttsOk) tts.speak(a.replaceAll("[\\p{So}\\p{Cn}]", ""), TextToSpeech.QUEUE_FLUSH, null, "fnug");
            });
        }).start();
    }

    @Override
    protected void onDestroy() {
        if (sr != null) sr.destroy();
        if (tts != null) tts.shutdown();
        super.onDestroy();
    }
}
