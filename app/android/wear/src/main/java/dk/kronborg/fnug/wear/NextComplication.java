package dk.kronborg.fnug.wear;

import org.json.JSONObject;

public class NextComplication extends FnugComplication {
    @Override
    String[] values(boolean preview) {
        if (preview) return new String[]{"📅", "17:00", "📅 17:00 Tandlæge", null};
        JSONObject c = Data.chip(this, "cal");
        String t = c == null ? "📅 Ingen aftaler" : c.optString("t", "📅 Kalender");
        if (t.trim().equals("📅 Kalender")) t = "📅 Ingen aftaler i dag";
        String time = t.replaceAll(".*?(\\d{1,2}:\\d{2}).*", "$1");
        return new String[]{"📅", time.matches("\\d{1,2}:\\d{2}") ? time : "–", t, null};
    }
}
