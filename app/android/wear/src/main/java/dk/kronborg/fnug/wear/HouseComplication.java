package dk.kronborg.fnug.wear;

public class HouseComplication extends FnugComplication {
    @Override
    String[] values(boolean preview) { return fromChip(this, "house", "🏠", "kW", preview, "0,87"); }
}
