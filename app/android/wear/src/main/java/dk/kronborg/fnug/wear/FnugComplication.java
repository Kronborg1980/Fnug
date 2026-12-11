package dk.kronborg.fnug.wear;

import android.app.PendingIntent;
import android.content.Intent;
import androidx.wear.watchface.complications.data.ComplicationData;
import androidx.wear.watchface.complications.data.ComplicationType;
import androidx.wear.watchface.complications.data.LongTextComplicationData;
import androidx.wear.watchface.complications.data.PlainComplicationText;
import androidx.wear.watchface.complications.data.RangedValueComplicationData;
import androidx.wear.watchface.complications.data.ShortTextComplicationData;
import androidx.wear.watchface.complications.datasource.ComplicationDataSourceService;
import androidx.wear.watchface.complications.datasource.ComplicationRequest;
import org.json.JSONObject;

/** Fælles kode for Fnugs felter på urskiven. Hvert felt siger bare: titel, tekst, lang tekst (og evt. en værdi 0–100). */
public abstract class FnugComplication extends ComplicationDataSourceService {
    /** {titel, kort tekst, lang tekst, værdi 0-100 eller null} */
    abstract String[] values(boolean preview);

    static PlainComplicationText t(String s) { return new PlainComplicationText.Builder(s == null ? "" : s).build(); }

    static String[] fromChip(android.content.Context ctx, String kind, String title, String unit, boolean preview, String demo) {
        if (preview) return new String[]{title, demo, title + " " + demo + (unit.isEmpty() ? "" : " " + unit), null};
        JSONObject c = Data.chip(ctx, kind);
        if (c == null || Data.stale(ctx)) return new String[]{title, "–", title + " –", null};
        String v = c.optString("v", c.optString("t"));
        String shortV = unit.isEmpty() ? v : v.replace(" " + unit, "").replace(unit, "").trim();
        return new String[]{title, shortV, c.optString("l", title) + " " + v, null};
    }

    ComplicationData build(ComplicationType type, String[] v) {
        PendingIntent tap = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE);
        PlainComplicationText desc = t(v[2]);
        if (type == ComplicationType.LONG_TEXT)
            return new LongTextComplicationData.Builder(t(v[2]), desc).setTapAction(tap).build();
        if (type == ComplicationType.RANGED_VALUE && v[3] != null) {
            float val = 0; try { val = Float.parseFloat(v[3]); } catch (Exception ignored) { }
            return new RangedValueComplicationData.Builder(val, 0f, 100f, desc).setText(t(v[1])).setTitle(t(v[0])).setTapAction(tap).build();
        }
        return new ShortTextComplicationData.Builder(t(v[1]), desc).setTitle(t(v[0])).setTapAction(tap).build();
    }

    @Override
    public void onComplicationRequest(ComplicationRequest request, ComplicationRequestListener listener) {
        try { listener.onComplicationData(build(request.getComplicationType(), values(false))); } catch (Exception ignored) { }
    }

    @Override
    public ComplicationData getPreviewData(ComplicationType type) {
        return build(type, values(true));
    }
}
