package dk.kronborg.fnug.wear;

import android.app.Activity;
import android.app.NotificationManager;
import android.graphics.Color;
import android.graphics.ImageDecoder;
import android.graphics.drawable.AnimatedImageDrawable;
import android.graphics.drawable.Drawable;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.WindowManager;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

/** Fnug hopper frem og tilbage og viser beskeden. Tryk eller vent 10 sek for at lukke. */
public class HopActivity extends Activity {
    private final Handler h = new Handler(Looper.getMainLooper());

    @Override
    protected void onCreate(Bundle s) {
        super.onCreate(s);
        setShowWhenLocked(true);
        setTurnScreenOn(true);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        show();
    }

    @Override
    protected void onNewIntent(android.content.Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        show();
    }

    void show() {
        float dp = getResources().getDisplayMetrics().density;
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER);
        root.setBackgroundColor(Color.BLACK);
        root.setPadding((int) (22 * dp), (int) (14 * dp), (int) (22 * dp), (int) (14 * dp));

        ImageView fnug = new ImageView(this);
        try {
            Drawable d = ImageDecoder.decodeDrawable(ImageDecoder.createSource(getResources(), R.raw.fnug_hop));
            fnug.setImageDrawable(d);
            if (d instanceof AnimatedImageDrawable) { ((AnimatedImageDrawable) d).setRepeatCount(AnimatedImageDrawable.REPEAT_INFINITE); ((AnimatedImageDrawable) d).start(); }
        } catch (Exception e) { fnug.setImageResource(R.drawable.fnug_still); }
        root.addView(fnug, new LinearLayout.LayoutParams((int) (190 * dp), (int) (137 * dp)));

        TextView title = new TextView(this);
        title.setText(getIntent().getStringExtra("title"));
        title.setTextColor(0xFFFFC09A);
        title.setTextSize(15);
        title.setTypeface(android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.NORMAL));
        title.setGravity(Gravity.CENTER);
        title.setMaxLines(2);
        title.setEllipsize(TextUtils.TruncateAt.END);
        root.addView(title);

        TextView body = new TextView(this);
        body.setText(getIntent().getStringExtra("body"));
        body.setTextColor(0xE6FFFFFF);
        body.setTextSize(13);
        body.setGravity(Gravity.CENTER);
        body.setMaxLines(3);
        body.setEllipsize(TextUtils.TruncateAt.END);
        body.setPadding(0, (int) (4 * dp), 0, 0);
        root.addView(body);

        // Rutine der spørger "skal jeg?" → Kør direkte fra uret
        final String routine = getIntent().getStringExtra("routine");
        if (routine != null && !routine.isEmpty()) {
            TextView run = new TextView(this);
            run.setText("▶  Kør");
            run.setTextColor(0xFF13372E);
            run.setTextSize(15);
            run.setTypeface(android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.NORMAL));
            run.setGravity(Gravity.CENTER);
            android.graphics.drawable.GradientDrawable g = new android.graphics.drawable.GradientDrawable();
            g.setColor(0xFF7FD6C2); g.setCornerRadius(22 * dp);
            run.setBackground(g);
            run.setPadding((int) (22 * dp), (int) (8 * dp), (int) (22 * dp), (int) (8 * dp));
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
            lp.topMargin = (int) (8 * dp);
            run.setOnClickListener(v -> { RunActivity.allowGo = routine; startActivity(new android.content.Intent(this, RunActivity.class).putExtra("id", routine)); finish(); });
            root.addView(run, lp);
        }
        root.setOnClickListener(v -> finish());
        setContentView(root);

        try {
            Vibrator vib = getSystemService(Vibrator.class);
            if (vib != null) vib.vibrate(VibrationEffect.createWaveform(new long[]{0, 60, 90, 60}, -1));
        } catch (Exception ignored) { }
        h.removeCallbacksAndMessages(null);
        h.postDelayed(this::finish, routine != null && !routine.isEmpty() ? 30_000 : 10_000);
    }

    @Override
    protected void onDestroy() {
        h.removeCallbacksAndMessages(null);
        try { getSystemService(NotificationManager.class).cancel(FnugWearListener.NOTIF_ID); } catch (Exception ignored) { }
        super.onDestroy();
    }
}
