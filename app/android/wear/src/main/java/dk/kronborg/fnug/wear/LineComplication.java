package dk.kronborg.fnug.wear;

public class LineComplication extends FnugComplication {
    @Override
    String[] values(boolean preview) {
        String l = preview ? "Billigst strøm 03–05 ⚡" : Data.line(this);
        return new String[]{"🐹", l.length() > 14 ? l.substring(0, 13) + "…" : l, l, null};
    }
}
