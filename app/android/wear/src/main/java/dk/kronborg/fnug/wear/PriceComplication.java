package dk.kronborg.fnug.wear;

import org.json.JSONObject;

public class PriceComplication extends FnugComplication {
    @Override
    String[] values(boolean preview) {
        String[] v = fromChip(this, "price", "Øre/kWh", "øre", preview, "187");
        // Ring på urskiven: billig = lille grøn, normal = halv gul, dyr = næsten fuld rød
        String tone = "";
        if (preview) tone = "";
        else { JSONObject c = Data.chip(this, "price"); if (c != null && !Data.stale(this)) tone = c.optString("tone", ""); }
        if (!"–".equals(v[1])) v[3] = "good".equals(tone) ? "28" : "bad".equals(tone) ? "92" : "60";
        return v;
    }
}
