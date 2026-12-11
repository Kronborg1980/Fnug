package dk.kronborg.fnug.wear;

public class PriceComplication extends FnugComplication {
    @Override
    String[] values(boolean preview) { return fromChip(this, "price", "⚡", "øre", preview, "187"); }
}
