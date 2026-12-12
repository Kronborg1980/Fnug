package dk.kronborg.fnug.wear;

public class BatteryComplication extends FnugComplication {
    @Override
    String[] values(boolean preview) {
        String[] v = fromChip(this, "battery", "Husbatt.", "", preview, "80%");
        String num = v[1].replace("%", "").trim();
        v[3] = num.matches("\\d{1,3}") ? num : null; // til ring-visning
        return v;
    }
}
