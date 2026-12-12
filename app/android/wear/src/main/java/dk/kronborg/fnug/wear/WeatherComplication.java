package dk.kronborg.fnug.wear;

import org.json.JSONObject;

/** Vejret fra Fnug (samme som widgetten) – til urskiver uden eget vejr */
public class WeatherComplication extends FnugComplication {
    @Override
    String[] values(boolean preview) {
        if (preview) return new String[]{"☁️", "1°", "☁️ 1° overskyet", null};
        JSONObject wx = Data.get(this).optJSONObject("weather");
        if (wx == null || Data.stale(this)) return new String[]{"🌡️", "–", "Vejr –", null};
        String t = wx.optInt("temp") + "°";
        return new String[]{wx.optString("icon", "🌡️"), t, wx.optString("icon", "") + " " + t + " " + wx.optString("text", ""), null};
    }
}
