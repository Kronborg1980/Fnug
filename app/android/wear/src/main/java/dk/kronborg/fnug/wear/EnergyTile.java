package dk.kronborg.fnug.wear;

import java.util.ArrayList;
import java.util.List;
import org.json.JSONObject;

/** Side 1: strøm og hus */
public class EnergyTile extends FnugTile {
    @Override String title() { return "⚡ Strøm og hus"; }

    @Override
    List<String[]> lines() {
        List<String[]> out = new ArrayList<>();
        JSONObject w = Data.get(this).optJSONObject("watch");
        if (w == null) { out.add(new String[]{"Ingen tal endnu"}); return out; }
        if (!w.isNull("ore")) out.add(new String[]{"Strøm nu: " + w.optInt("ore") + " øre", "billig".equals(w.optString("level")) ? "good" : "dyr".equals(w.optString("level")) ? "bad" : ""});
        if (!w.isNull("cheap")) out.add(new String[]{"Billigst: " + w.optString("cheap"), "accent"});
        if (!w.isNull("battery_pct")) { int b = w.optInt("battery_pct"); out.add(new String[]{"🔋 Husbatteri " + b + "%", b < 20 ? "bad" : b < 50 ? "warn" : "good"}); }
        if (!w.isNull("solar_kw")) out.add(new String[]{"☀️ Sol " + String.valueOf(w.optDouble("solar_kw")).replace(".", ",") + " kW"});
        if (!w.isNull("house_kw")) out.add(new String[]{"🏠 Huset bruger " + String.valueOf(w.optDouble("house_kw")).replace(".", ",") + " kW"});
        return out;
    }
}
