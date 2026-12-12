package dk.kronborg.fnug.wear;

import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/** Side 2: vejret, aftaler og husk */
public class DayTile extends FnugTile {
    @Override String title() { return "📅 Din dag"; }

    @Override
    List<String[]> lines() {
        List<String[]> out = new ArrayList<>();
        JSONObject d = Data.get(this);
        JSONObject wx = d.optJSONObject("weather");
        if (wx != null) {
            String rain = wx.isNull("rain") ? "" : " · " + wx.optInt("rain") + "% regn";
            out.add(new String[]{wx.optString("icon", "") + " " + wx.optInt("temp") + "° (" + wx.optInt("min") + "–" + wx.optInt("max") + "°)" + rain, "accent"});
        }
        JSONObject w = d.optJSONObject("watch");
        JSONArray ev = w == null ? null : w.optJSONArray("events");
        if (ev == null || ev.length() == 0) out.add(new String[]{"Ingen flere aftaler i dag"});
        else for (int i = 0; i < Math.min(2, ev.length()); i++) { JSONObject e = ev.optJSONObject(i); out.add(new String[]{e.optString("t") + " " + e.optString("title")}); }
        JSONArray td = w == null ? null : w.optJSONArray("todos");
        if (td != null && td.length() > 0) out.add(new String[]{"📝 " + td.optString(0) + (td.length() > 1 ? " +" + (td.length() - 1) : ""), "warn"});
        // Hurtigt tjek: ulæste mails og pakker på én linje
        StringBuilder sb = new StringBuilder();
        JSONObject mail = Data.chip(this, "mail"), parcel = Data.chip(this, "parcel");
        if (mail != null) sb.append("📬 ").append(mail.optString("v"));
        if (parcel != null) { if (sb.length() > 0) sb.append("  ·  "); sb.append("📦 ").append(parcel.optString("v")); }
        if (sb.length() > 0) out.add(new String[]{sb.toString(), "accent"});
        return out;
    }
}
