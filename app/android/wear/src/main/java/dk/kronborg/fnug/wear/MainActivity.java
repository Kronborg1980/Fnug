package dk.kronborg.fnug.wear;

import android.app.Activity;
import android.graphics.Color;
import android.graphics.ImageDecoder;
import android.graphics.Typeface;
import android.graphics.drawable.AnimatedImageDrawable;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.view.Gravity;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import org.json.JSONArray;
import org.json.JSONObject;

/** Fnug-appen på uret: Fnug hopper, og under står det samme som i widgetten på telefonen. */
public class MainActivity extends Activity {
    float dp;

    @Override
    protected void onResume() {
        super.onResume();
        dp = getResources().getDisplayMetrics().density;
        ScrollView sv = new ScrollView(this);
        sv.setBackgroundColor(Color.BLACK);
        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        col.setGravity(Gravity.CENTER_HORIZONTAL);
        col.setPadding((int) (20 * dp), (int) (16 * dp), (int) (20 * dp), (int) (40 * dp));
        sv.addView(col);

        ImageView fnug = new ImageView(this);
        try {
            Drawable d = ImageDecoder.decodeDrawable(ImageDecoder.createSource(getResources(), R.raw.fnug_hop));
            fnug.setImageDrawable(d);
            if (d instanceof AnimatedImageDrawable) { ((AnimatedImageDrawable) d).setRepeatCount(AnimatedImageDrawable.REPEAT_INFINITE); ((AnimatedImageDrawable) d).start(); }
        } catch (Exception e) { fnug.setImageResource(R.drawable.fnug_still); }
        col.addView(fnug, new LinearLayout.LayoutParams((int) (170 * dp), (int) (123 * dp)));

        TextView talk = text("🎤  Snak med Fnug", 14, 0xFF1A1426, true);
        GradientDrawable tb = new GradientDrawable();
        tb.setColor(0xFFFFC09A);
        tb.setCornerRadius(22 * dp);
        talk.setBackground(tb);
        talk.setPadding((int) (16 * dp), (int) (9 * dp), (int) (16 * dp), (int) (9 * dp));
        talk.setOnClickListener(v -> startActivity(new android.content.Intent(this, TalkActivity.class)));
        LinearLayout.LayoutParams tlp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        tlp.bottomMargin = (int) (8 * dp);
        col.addView(talk, tlp);

        TextView line = text(Data.line(this), 15, 0xFFFFFFFF, true);
        line.setGravity(Gravity.CENTER);
        col.addView(line);

        JSONObject d = Data.get(this);
        JSONArray cs = d.optJSONArray("chips");
        if (cs == null || cs.length() == 0) {
            TextView t = text("Åbn Fnug på telefonen, så kommer dine tal herover 🐹", 13, 0xB3FFFFFF, false);
            t.setGravity(Gravity.CENTER);
            col.addView(t);
        } else {
            for (int i = 0; i < cs.length(); i++) {
                JSONObject c = cs.optJSONObject(i);
                if (c == null) continue;
                LinearLayout row = new LinearLayout(this);
                row.setOrientation(LinearLayout.VERTICAL);
                GradientDrawable bg = new GradientDrawable();
                bg.setColor(0x1FFFFFFF);
                bg.setCornerRadius(16 * dp);
                row.setBackground(bg);
                row.setPadding((int) (14 * dp), (int) (8 * dp), (int) (14 * dp), (int) (9 * dp));
                if (c.has("v")) {
                    row.addView(text(c.optString("l"), 11, 0xA6FFFFFF, true));
                    row.addView(text(c.optString("v"), 17, tone(c.optString("tone")), true));
                } else row.addView(text(c.optString("t"), 14, 0xF2FFFFFF, true));
                LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
                lp.topMargin = (int) (6 * dp);
                col.addView(row, lp);
            }
        }
        long at = Data.at(this);
        if (at > 0) {
            long min = (System.currentTimeMillis() - at) / 60000;
            TextView upd = text(min < 1 ? "Opdateret lige nu" : min < 60 ? "Opdateret for " + min + " min siden" : "Opdateret for " + (min / 60) + " t siden", 11, 0x80FFFFFF, false);
            upd.setGravity(Gravity.CENTER);
            upd.setPadding(0, (int) (10 * dp), 0, 0);
            col.addView(upd);
        }
        setContentView(sv);
    }

    TextView text(String s, int sp, int color, boolean medium) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(sp);
        t.setTextColor(color);
        if (medium) t.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        t.setPadding(0, (int) (2 * dp), 0, 0);
        return t;
    }

    static int tone(String t) {
        switch (t) {
            case "good": return 0xFF8BEAB4;
            case "warn": return 0xFFFFD58A;
            case "bad": return 0xFFFF9A8F;
            case "accent": return 0xFFFFC09A;
            default: return 0xFFFFFFFF;
        }
    }
}
